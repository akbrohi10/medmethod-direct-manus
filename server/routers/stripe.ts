/**
 * Stripe router — handles key management (admin) and payment processing (public).
 *
 * Payment flow:
 *   1. publicProcedure: getPublishableKey — returns the active publishable key (safe for frontend)
 *   2. publicProcedure: createDepositIntent — creates a $50 PaymentIntent, saves customer + PM, returns client_secret
 *   3. publicProcedure: scheduleRemainingCharge — saves appointment date, creates a $149 PaymentIntent
 *      with a future_usage setup so it can be charged off-session on the appointment date
 *
 * Admin:
 *   4. adminProcedure: getSettings — returns all keys (redacted for display)
 *   5. adminProcedure: updateSettings — saves keys/mode
 *   6. adminProcedure: listPayments — returns all payment records
 */

import Stripe from "stripe";
import { TRPCError } from "@trpc/server";
import { z } from "zod";
import {
  createPayment,
  getAllPayments,
  getPaymentById,
  getPaypalSettings,
  getStripeSettings,
  updatePayment,
  upsertStripeSettings,
} from "../db";
import { publicProcedure, router, superAdminOrAdminProcedure } from "../_core/trpc";
import { sendPaymentEmailSafely } from "../emailService";
import { formatUsdFromCents, STANDARD_CONSULTATION_PRICING } from "../referralCredits";
import { createWl2OneTimePaymentRecord, WL2_ONE_TIME_PAYMENT } from "../wl2OneTimePayment";
import { cancelScheduledPayment, collectStripeBalance, schedulePaymentBalance } from "../scheduledPaymentOperations";
import { isScheduledPaymentCancelled } from "../scheduledPaymentState";

// ─── Helpers ────────────────────────────────────────────────────────────────

async function getStripeClient(): Promise<Stripe | null> {
  const settings = await getStripeSettings();
  if (!settings) return null;

  const secretKey =
    settings.mode === "live"
      ? settings.liveSecretKey
      : settings.testSecretKey;

  if (!secretKey) return null;

  return new Stripe(secretKey, { apiVersion: "2026-06-24.dahlia" });
}

/**
 * Get a Stripe client for a specific mode (test or live).
 * Used when we need to charge using the same mode the payment was created in,
 * regardless of the current global mode setting.
 */
export async function getStripeClientForMode(mode: "test" | "live"): Promise<Stripe | null> {
  const settings = await getStripeSettings();
  if (!settings) return null;

  const secretKey = mode === "live" ? settings.liveSecretKey : settings.testSecretKey;
  if (!secretKey) return null;

  return new Stripe(secretKey, { apiVersion: "2026-06-24.dahlia" });
}

function redactKey(key: string | null | undefined): string {
  if (!key) return "";
  if (key.length <= 8) return "****";
  return key.slice(0, 7) + "..." + key.slice(-4);
}

// ─── Router ─────────────────────────────────────────────────────────────────

export const stripeRouter = router({
  /**
   * Returns the active publishable key for the current mode.
   * Safe to expose to the frontend.
   */
  getPublishableKey: publicProcedure.query(async () => {
    const settings = await getStripeSettings();
    if (!settings) return { publishableKey: null, mode: "test" as const };

    const publishableKey =
      settings.mode === "live"
        ? settings.livePublishableKey
        : settings.testPublishableKey;

    return {
      publishableKey: publishableKey ?? null,
      mode: settings.mode,
    };
  }),

  /**
   * Admin: get current settings (keys are redacted for display).
   */
  getSettings: superAdminOrAdminProcedure.query(async () => {
    const settings = await getStripeSettings();
    if (!settings) {
      return {
        mode: "test" as const,
        testPublishableKey: "",
        testSecretKey: "",
        livePublishableKey: "",
        liveSecretKey: "",
        configured: false,
      };
    }
    return {
      mode: settings.mode,
      testPublishableKey: settings.testPublishableKey ?? "",
      testSecretKey: redactKey(settings.testSecretKey),
      livePublishableKey: settings.livePublishableKey ?? "",
      liveSecretKey: redactKey(settings.liveSecretKey),
      configured: true,
    };
  }),

  /**
   * Admin: save/update Stripe keys and mode.
   * Only updates fields that are provided (non-empty strings).
   */
  updateSettings: superAdminOrAdminProcedure
    .input(
      z.object({
        mode: z.enum(["test", "live"]).optional(),
        testPublishableKey: z.string().optional(),
        testSecretKey: z.string().optional(),
        livePublishableKey: z.string().optional(),
        liveSecretKey: z.string().optional(),
      })
    )
    .mutation(async ({ input }) => {
      const update: Record<string, string | "test" | "live"> = {};
      if (input.mode) update.mode = input.mode;
      if (input.testPublishableKey) update.testPublishableKey = input.testPublishableKey;
      // Only save secret keys if they look like real keys (not redacted display values)
      if (input.testSecretKey && !input.testSecretKey.includes("...")) {
        update.testSecretKey = input.testSecretKey;
      }
      if (input.livePublishableKey) update.livePublishableKey = input.livePublishableKey;
      if (input.liveSecretKey && !input.liveSecretKey.includes("...")) {
        update.liveSecretKey = input.liveSecretKey;
      }
      await upsertStripeSettings(update);
      return { success: true };
    }),

  /**
   * Public: create a $50 deposit PaymentIntent.
   * Returns the client_secret so the frontend can confirm the payment with Stripe.js.
   * Also creates a Stripe Customer and saves the payment record to the DB.
   */
  createDepositIntent: publicProcedure
    .input(
      z.object({
        patientName: z.string(),
        patientEmail: z.string().email(),
        patientPhone: z.string().optional(),
        landingPage: z.string().optional(),
        affiliateCode: z.string().optional(),
      })
    )
    .mutation(async ({ input }) => {
      const stripe = await getStripeClient();
      if (!stripe) {
        throw new Error("Stripe is not configured. Please contact support.");
      }

      // Create a Stripe Customer so we can charge them again later
      const customer = await stripe.customers.create({
        name: input.patientName,
        email: input.patientEmail,
        phone: input.patientPhone,
        metadata: {
          source: "medmethod-direct",
          landingPage: input.landingPage ?? "hrt2",
          ...(input.affiliateCode ? { affiliate_code: input.affiliateCode } : {}),
        },
      });

      // Create a $50 PaymentIntent with setup_future_usage so the payment method
      // is saved for the future $149 charge
      const paymentIntent = await stripe.paymentIntents.create({
        amount: STANDARD_CONSULTATION_PRICING.depositAmount,
        currency: "usd",
        customer: customer.id,
        setup_future_usage: "off_session",
        description: "MedMethod Direct — $50 deposit (HRT consultation)",
        metadata: {
          source: "medmethod-direct",
          landingPage: input.landingPage ?? "hrt2",
          patientName: input.patientName,
          patientEmail: input.patientEmail,
          consultation_total_amount: formatUsdFromCents(STANDARD_CONSULTATION_PRICING.consultationTotalAmount),
          deposit_amount: formatUsdFromCents(STANDARD_CONSULTATION_PRICING.depositAmount),
          remaining_amount: formatUsdFromCents(STANDARD_CONSULTATION_PRICING.remainingAmount),
          ...(input.affiliateCode ? { affiliate_code: input.affiliateCode } : {}),
        },
      });

      // Save the payment record to our DB with status 'pending' until Stripe confirms.
      // Tag with the active Stripe mode so the admin dashboard can filter by environment.
      const activeSettings = await getStripeSettings();
      const paymentId = await createPayment({
        patientName: input.patientName,
        patientEmail: input.patientEmail,
        patientPhone: input.patientPhone ?? null,
        consultationTotalAmount: STANDARD_CONSULTATION_PRICING.consultationTotalAmount,
        depositAmount: STANDARD_CONSULTATION_PRICING.depositAmount,
        remainingAmount: STANDARD_CONSULTATION_PRICING.remainingAmount,
        referralCreditAmount: STANDARD_CONSULTATION_PRICING.referralCreditAmount,
        stripeCustomerId: customer.id,
        depositPaymentIntentId: paymentIntent.id,
        status: "pending",
        landingPage: input.landingPage ?? "hrt2",
        stripeMode: activeSettings?.mode ?? "test",
      });

      return {
        clientSecret: paymentIntent.client_secret,
        paymentId,
        customerId: customer.id,
      };
    }),

  /**
   * Public: confirm deposit was successful and save the payment method for later.
   * Called after Stripe.js confirms the payment on the frontend.
   */
  confirmDeposit: publicProcedure
    .input(
      z.object({
        paymentId: z.number(),
        paymentIntentId: z.string(),
      })
    )
    .mutation(async ({ input }) => {
      const stripe = await getStripeClient();
      if (!stripe) throw new Error("Stripe not configured");

      // Retrieve the confirmed PaymentIntent to get the payment method
      const pi = await stripe.paymentIntents.retrieve(input.paymentIntentId);

      if (pi.status !== "succeeded") {
        throw new Error(`Payment not confirmed. Status: ${pi.status}`);
      }

      const paymentMethodId =
        typeof pi.payment_method === "string"
          ? pi.payment_method
          : pi.payment_method?.id ?? null;

      // Save the payment method to our DB record
      await updatePayment(input.paymentId, {
        stripePaymentMethodId: paymentMethodId ?? undefined,
        status: "deposit_paid",
      });

      await sendPaymentEmailSafely({
        paymentId: input.paymentId,
        templateKey: "deposit_paid",
        chargedAmount: pi.amount,
        transactionId: pi.id,
      });

      return { success: true, ...(pi.livemode === true && pi.id === input.paymentIntentId ? { metaLeadLivePayment: true } : {}) };
    }),

  /**
   * Public: create a one-time $15 PaymentIntent for the /lp/WL2 refundable hold.
   * This intentionally does not save a payment method or create a future balance.
   */
  createWl2OneTimeIntent: publicProcedure
    .input(
      z.object({
        patientName: z.string(),
        patientEmail: z.string().email(),
        patientPhone: z.string().optional(),
      })
    )
    .mutation(async ({ input }) => {
      const stripe = await getStripeClient();
      if (!stripe) throw new Error("Stripe is not configured. Please contact support.");

      const paymentIntent = await stripe.paymentIntents.create({
        amount: 1500,
        currency: "usd",
        receipt_email: input.patientEmail,
        description: "MedMethod Direct — WL2 $15 refundable appointment hold",
        metadata: {
          source: "medmethod-direct",
          landingPage: "/lp/WL2",
          paymentType: "one_time_refundable_hold",
          patientName: input.patientName,
          patientEmail: input.patientEmail,
        },
      });

      const activeSettings = await getStripeSettings();
      const paymentId = await createPayment(createWl2OneTimePaymentRecord({
        patientName: input.patientName,
        patientEmail: input.patientEmail,
        patientPhone: input.patientPhone,
        paymentProvider: "stripe",
        stripeMode: activeSettings?.mode ?? "test",
        paymentIntentId: paymentIntent.id,
      }));

      return { clientSecret: paymentIntent.client_secret, paymentId };
    }),

  /** Confirms the successful WL2 $15 charge and finalizes it with no later charge. */
  confirmWl2OneTimePayment: publicProcedure
    .input(z.object({ paymentId: z.number(), paymentIntentId: z.string() }))
    .mutation(async ({ input }) => {
      const payment = await getPaymentById(input.paymentId);
      if (!payment || payment.landingPage !== "/lp/WL2" || payment.paymentProvider !== "stripe") {
        throw new TRPCError({ code: "NOT_FOUND", message: "WL2 payment not found" });
      }
      if (payment.depositPaymentIntentId !== input.paymentIntentId) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "Payment intent does not match this WL2 payment" });
      }

      const stripe = await getStripeClientForMode(payment.stripeMode ?? "test");
      if (!stripe) throw new Error("Stripe not configured");
      const intent = await stripe.paymentIntents.retrieve(input.paymentIntentId);
      if (intent.status !== "succeeded") {
        throw new Error(`Payment not confirmed. Status: ${intent.status}`);
      }

      const paymentMethodId =
        typeof intent.payment_method === "string"
          ? intent.payment_method
          : intent.payment_method?.id ?? null;

      await updatePayment(input.paymentId, {
        stripePaymentMethodId: paymentMethodId ?? undefined,
        remainingAmount: WL2_ONE_TIME_PAYMENT.remainingAmountCents,
        status: WL2_ONE_TIME_PAYMENT.finalStatus,
      });

      return { success: true, ...(intent.livemode === true && intent.id === input.paymentIntentId && payment.stripeMode === "live" ? { metaLeadLivePayment: true } : {}) };
    }),

  /**
   * Public: schedule the $149 remaining charge on the appointment date.
   * Saves the appointment date to the DB, creates a $149 PaymentIntent,
   * and schedules a Heartbeat cron job to confirm it off-session on that date.
   *
   * The cron fires at 09:00 UTC on the appointment date.
   * The callback at /api/scheduled/charge-remaining handles the actual charge.
   *
   * This is a publicProcedure because it is called from the frontend after
   * the patient books their appointment in the GHL calendar iframe (Option B).
   * The paymentId is validated against the DB to ensure it exists and belongs
   * to a real deposit_paid payment before scheduling.
   */
  scheduleRemainingCharge: publicProcedure
    .input(
      z.object({
        paymentId: z.number(),
        appointmentDate: z.number(), // UTC timestamp in ms
      })
    )
    .mutation(async ({ input }) => {
      const payment = await getPaymentById(input.paymentId);
      if (!payment || payment.paymentProvider !== "stripe") throw new TRPCError({ code: "NOT_FOUND", message: "Stripe payment not found" });
      return schedulePaymentBalance(input.paymentId, input.appointmentDate);
    }),

  /** Admin-only: stop future collection, not a refund or appointment cancellation. */
  cancelScheduledPayment: superAdminOrAdminProcedure
    .input(z.object({ paymentId: z.number().int().positive() }))
    .mutation(({ input }) => cancelScheduledPayment(input.paymentId)),

  /** Explicit admin action: prepare the correct provider and activate a new date.
   * Public booking callbacks cannot clear an admin cancellation.
   */
  rescheduleCancelledPayment: superAdminOrAdminProcedure
    .input(z.object({ paymentId: z.number().int().positive(), appointmentDate: z.number().int().positive() }))
    .mutation(({ input }) => schedulePaymentBalance(input.paymentId, input.appointmentDate, true)),

  /**
   * Admin: immediately charge the $149 remaining balance now (off-session).
   * Also saves the appointment date if provided.
   * After a successful charge, marks the payment as fully_paid and cancels
   * any pending Heartbeat cron job so the patient is not double-charged.
   */
  chargeNow: superAdminOrAdminProcedure
    .input(
      z.object({
        paymentId: z.number(),
        appointmentDate: z.number().optional(), // UTC timestamp in ms (optional)
      })
    )
    .mutation(({ input }) => collectStripeBalance(input.paymentId, false, input.appointmentDate)),

  /** Admin retries never resurrect an admin-cancelled payment. Unknown outcomes
   * keep their durable claims and are reported as conflicts, not retried blindly.
   */
  retryFailed: superAdminOrAdminProcedure.mutation(async () => {
    const failed = (await getAllPayments()).filter((p) => p.paymentProvider === "stripe" && p.status === "failed" && !isScheduledPaymentCancelled(p));
    const results: Array<{ paymentId: number; status: string; error?: string }> = [];
    for (const payment of failed) {
      try {
        await collectStripeBalance(payment.id);
        results.push({ paymentId: payment.id, status: "fully_paid" });
      } catch (error) {
        results.push({ paymentId: payment.id, status: "failed", error: error instanceof Error ? error.message : String(error) });
      }
    }
    return { attempted: failed.length, charged: results.filter((r) => r.status === "fully_paid").length, results };
  }),

  /**
   * Admin: manually trigger the sweep cron to charge all due payments immediately.
   * Calls the internal sweep handler directly (bypasses HTTP auth).
   */
  triggerSweep: superAdminOrAdminProcedure.mutation(async () => {
    // Import and call the sweep handler logic directly
    const { runSweep } = await import("../scheduledChargeHandler");
    const result = await runSweep();
    return result;
  }),

  /**
   * Admin: list all payment records, filtered by the currently active Stripe mode.
   * Test mode shows only test payments; Live mode shows only real payments.
   */
  listPayments: superAdminOrAdminProcedure.query(async () => {
    // Determine active provider and mode, then filter payments accordingly.
    // PayPal settings take priority if PayPal is the active provider.
    const paypalSettings = await getPaypalSettings();
    const activeProvider = (paypalSettings?.activeProvider ?? "stripe") as "stripe" | "paypal";

    if (activeProvider === "paypal") {
      const ppMode = (paypalSettings?.mode ?? "sandbox") as "sandbox" | "live";
      return getAllPayments({ provider: "paypal", mode: ppMode });
    }

    // Stripe path
    const stripeSettings = await getStripeSettings();
    const stripeMode = (stripeSettings?.mode ?? "test") as "test" | "live";
    return getAllPayments({ provider: "stripe", mode: stripeMode });
  }),

  /**
   * Public: create a $5 TEST Stripe PaymentIntent (for live integration testing only).
   */
  createTestIntent: publicProcedure.mutation(async () => {
    const stripe = await getStripeClient();
    if (!stripe) throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Stripe is not configured." });

    const paymentIntent = await stripe.paymentIntents.create({
      amount: 500, // $5 in cents
      currency: "usd",
      description: "MedMethod Direct — $5 live payment test",
      metadata: { source: "test-payment-page" },
    });

    return { clientSecret: paymentIntent.client_secret };
  }),
});
