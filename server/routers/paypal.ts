/**
 * PayPal tRPC Router — Vault-enabled
 *
 * Flow:
 *   1. createSetupToken  — creates a PayPal setup token to vault the payment method
 *   2. createOrder       — creates a $50 PayPal order using the vaulted payment method
 *   3. captureOrder      — captures the approved order, saves vault token, marks deposit_paid
 *   4. scheduleRemainingCharge — saves appointment date; sweep cron charges on that date
 *   5. chargeNow         — admin: immediately charges $149 using the vault token
 *   6. getSettings       — returns PayPal settings (keys masked) + active provider
 *   7. updateSettings    — saves PayPal credentials + active provider toggle
 *
 * PayPal webhook for GHL is handled by server/paypalPaymentWebhook.ts
 * Webhook URL: https://medmethoddirect.com/api/webhooks/paypal-payment
 */
import { TRPCError } from "@trpc/server";
import { z } from "zod";
import {
  createPayment,
  getAllPayments,
  getPaymentById,
  getPaypalSettings,
  updatePayment,
  upsertPaypalSettings,
} from "../db";
import { publicProcedure, router, superAdminOrAdminProcedure } from "../_core/trpc";
import { sendPaymentEmailSafely } from "../emailService";
import { formatUsdFromCents, resolveReferralCredit, STANDARD_CONSULTATION_PRICING } from "../referralCredits";
import { createWl2OneTimePaymentRecord, WL2_ONE_TIME_PAYMENT } from "../wl2OneTimePayment";
import { HOMEPAGE_PAYPAL_DEMO_SOURCE, isHomepagePayPalDemoPayment } from "../../shared/homepagePayPalDemo";
import { CONSULTATION_APPLE_PAY_SOURCES, isConsultationApplePaySource } from "../../shared/consultationApplePay";
import { assertRemainingCollectionAllowed, isScheduledPaymentCancelled } from "../scheduledPaymentState";
import { claimBalanceCollection, completeBalanceCollection, requireBalanceClaim, releaseRejectedBalanceClaim, schedulePaymentBalance } from "../scheduledPaymentOperations";
import { compareAndSetPaymentState } from "../db";
import { retryDeclinedPayPalBalance, balanceMode } from "../paypalBalanceCollector";
import { verifyPayPalBalance, verifyPayPalOrder } from "../paypalBalanceProof";

// ─── PayPal REST API helpers ──────────────────────────────────────────────────

export type PayPalMode = "sandbox" | "live";
type PayPalVaultPaymentSource = "card" | "apple_pay";

function getPayPalBaseUrl(mode: PayPalMode): string {
  return mode === "live"
    ? "https://api-m.paypal.com"
    : "https://api-m.sandbox.paypal.com";
}

async function getPayPalAccessToken(
  clientId: string,
  clientSecret: string,
  mode: PayPalMode
): Promise<string> {
  const base = getPayPalBaseUrl(mode);
  const credentials = Buffer.from(`${clientId}:${clientSecret}`).toString("base64");
  const res = await fetch(`${base}/v1/oauth2/token`, {
    method: "POST",
    headers: {
      Authorization: `Basic ${credentials}`,
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: "grant_type=client_credentials",
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`PayPal auth failed (${res.status}): ${text}`);
  }
  const data = (await res.json()) as { access_token: string };
  return data.access_token;
}

export async function getPayPalClient(mode: PayPalMode): Promise<{
  baseUrl: string;
  token: string;
  clientId: string;
} | null> {
  const settings = await getPaypalSettings();
  if (!settings) return null;

  const clientId =
    mode === "live" ? settings.liveClientId : settings.sandboxClientId;
  const clientSecret =
    mode === "live" ? settings.liveClientSecret : settings.sandboxClientSecret;

  if (!clientId || !clientSecret) return null;

  try {
    const token = await getPayPalAccessToken(clientId, clientSecret, mode);
    return { baseUrl: getPayPalBaseUrl(mode), token, clientId };
  } catch {
    return null;
  }
}

/**
 * Charge $149 via PayPal Vault token (server-side, no customer interaction needed).
 * Used by both chargeNow and the sweep cron.
 */
export async function chargePayPalVault(
  paymentId: number,
  vaultToken: string,
  mode: PayPalMode,
  vaultPaymentSource: PayPalVaultPaymentSource = "card",
  dueThrough?: number,
): Promise<{ success: boolean; captureId?: string; error?: string }> {
  const payment = await getPaymentById(paymentId);
  if (!payment) return { success: false, error: "Payment record not found" };
  if (isHomepagePayPalDemoPayment(payment)) return { success: false, error: "Homepage Sandbox tests cannot charge a future balance" };
  if (payment.paymentProvider !== "paypal") return { success: false, error: "Payment is not a PayPal payment" };
  try { assertRemainingCollectionAllowed(payment); }
  catch (error) { return { success: false, error: error instanceof Error ? error.message : String(error) }; }
  if (payment.paypalRemainingOrderId) return { success: false, error: "A balance order already exists. Verify PayPal and use the explicit declined-balance retry; no new charge was attempted." };
  if (!payment.paypalVaultToken) return { success: false, error: "No saved PayPal payment method on file" };
  // Record mode, vault token and source are authoritative; callers cannot change environments.
  if (dueThrough !== undefined && (!payment.appointmentDate || payment.appointmentDate > dueThrough || payment.status !== "deposit_paid")) return { success: false, error: "Scheduled payment is no longer due" };
  const client = await getPayPalClient((payment.paypalMode ?? mode) as PayPalMode);
  if (!client) return { success: false, error: `PayPal ${payment.paypalMode ?? mode} credentials not configured` };
  const { payment: claimedPayment, claim } = await claimBalanceCollection(paymentId);
  const freshPayment = await requireBalanceClaim(paymentId, claim);
  if (dueThrough !== undefined && (!freshPayment.appointmentDate || freshPayment.appointmentDate > dueThrough || freshPayment.status !== "deposit_paid")) {
    await releaseRejectedBalanceClaim(claimedPayment, claim, false);
    return { success: false, error: "Scheduled payment is no longer due" };
  }
  if (freshPayment.paypalRemainingOrderId || balanceMode(freshPayment) !== balanceMode(payment) || freshPayment.paymentProvider !== "paypal" || freshPayment.remainingAmount !== payment.remainingAmount) return { success: false, error: "Payment changed before the charge. Reconcile before retrying." };
  if (!freshPayment.paypalVaultToken) {
    await releaseRejectedBalanceClaim(claimedPayment, claim);
    return { success: false, error: "Saved PayPal payment method was removed before charging" };
  }
  vaultToken = freshPayment.paypalVaultToken;
  vaultPaymentSource = freshPayment.paypalVaultPaymentSource ?? "card";
  const remainingAmountUsd = formatUsdFromCents(freshPayment.remainingAmount);

  // Create order using saved payment method (vault token)
  const createRes = await fetch(`${client.baseUrl}/v2/checkout/orders`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${client.token}`,
      "Content-Type": "application/json",
      // The original attempt remains stable; only a verified manual decline
      // retry gets a fresh identity in the separate guarded collector.
      "PayPal-Request-Id": `remaining-balance-${paymentId}`,
    },
    signal: AbortSignal.timeout(20000),
    body: JSON.stringify({
      intent: "CAPTURE",
      purchase_units: [
        {
          amount: { currency_code: "USD", value: remainingAmountUsd },
          description: `MedMethod Direct — $${remainingAmountUsd} remaining balance${payment.referralCode ? ` (${payment.referralCode})` : ""}`,
          custom_id: String(paymentId),
        },
      ],
      payment_source: vaultPaymentSource === "apple_pay"
        ? {
          // Saved Apple Pay methods are not card vaults. PayPal documents this
          // separate source and recurring stored-credential shape for the later charge.
          apple_pay: {
            vault_id: vaultToken,
            stored_credentials: {
              payment_initiator: "MERCHANT",
              payment_type: "RECURRING",
              usage: "SUBSEQUENT",
            },
          },
        }
        : {
          // Advanced Card Fields vault — card saved during inline checkout.
          card: {
            vault_id: vaultToken,
            stored_credentials: {
              payment_initiator: "MERCHANT",
              payment_type: "UNSCHEDULED",
              usage: "SUBSEQUENT",
            },
          },
        },
    }),
  });

  if (!createRes.ok) {
    // An explicit validation/card rejection did not create an order. Server errors
    // and network timeouts retain the durable claim because the outcome is unknown.
    if (createRes.status === 400 || createRes.status === 422) await releaseRejectedBalanceClaim(claimedPayment, claim);
    return { success: false, error: "PayPal did not confirm the balance order. Verify the outcome before retrying." };
  }

  const order = (await createRes.json()) as { id: string; status: string; purchase_units?: Array<{ payments?: { captures?: unknown[] } }> };
  if (!order.id) return { success: false, error: "PayPal did not return a balance order ID; reconcile the unknown provider outcome before retrying" };
  const afterCreate = await getPaymentById(paymentId);
  if (!afterCreate || (afterCreate.scheduledChargePaymentCronTaskUid !== claim && !isScheduledPaymentCancelled(afterCreate)) || afterCreate.paymentProvider !== "paypal" || balanceMode(afterCreate) !== balanceMode(freshPayment) || afterCreate.remainingAmount !== freshPayment.remainingAmount || !await compareAndSetPaymentState(afterCreate, { paypalRemainingOrderId: order.id })) {
    return { success: false, error: "PayPal returned an order but payment state changed; reconcile before retrying" };
  }

  // CAPTURE-intent creation can already charge or decline. Never capture again
  // when a native capture exists, even if the enclosing status is misleading.
  if (order.status !== "COMPLETED" && !order.purchase_units?.some(unit => unit.payments?.captures?.length)) {
    await requireBalanceClaim(paymentId, claim);
    if (order.status !== "APPROVED") return { success: false, error: "PayPal has not approved this order. Reconcile before retrying." };
    const captureRes = await fetch(`${client.baseUrl}/v2/checkout/orders/${encodeURIComponent(order.id)}/capture`, {
      method: "POST", headers: { Authorization: `Bearer ${client.token}`, "Content-Type": "application/json", "PayPal-Request-Id": `capture-remaining-${paymentId}` }, signal: AbortSignal.timeout(20000),
    });
    // Regardless of the HTTP status, authoritative GET evidence decides the
    // result. A timeout throws with the persisted order and claim retained.
    await captureRes.text();
  }
  const verified = await verifyPayPalOrder(client, order.id, paymentId, freshPayment.remainingAmount);
  if (verified.state === "declined") {
    await releaseRejectedBalanceClaim(claimedPayment, claim);
    return { success: false, error: "PayPal declined the balance. It remains unpaid and can only be retried manually after verification." };
  }
  if (verified.state === "pending") return { success: false, error: "PayPal capture status: PENDING" };
  if (verified.state !== "paid" || !verified.captureId) return { success: false, error: "The native balance capture is not confirmed paid. Reconcile the existing attempt before any retry." };
  await completeBalanceCollection(paymentId, claim, { paypalRemainingOrderId: order.id });
  await sendPaymentEmailSafely({
    paymentId,
    templateKey: "balance_paid",
    chargedAmount: freshPayment.remainingAmount,
    transactionId: verified.captureId,
  });
  return { success: true, captureId: verified.captureId };
}

// ─── Router ───────────────────────────────────────────────────────────────────

export const paypalRouter = router({
  /**
   * Get PayPal settings (keys masked) + active provider.
   */
  getSettings: superAdminOrAdminProcedure.query(async () => {
    const settings = await getPaypalSettings();
    const mask = (key: string | null | undefined) =>
      key ? `${key.slice(0, 6)}...${key.slice(-4)}` : null;
    return {
      mode: settings?.mode ?? "sandbox",
      activeProvider: settings?.activeProvider ?? "stripe",
      sandboxClientId: settings?.sandboxClientId ?? null,
      sandboxClientIdMasked: mask(settings?.sandboxClientId),
      sandboxClientSecretMasked: mask(settings?.sandboxClientSecret),
      liveClientId: settings?.liveClientId ?? null,
      liveClientIdMasked: mask(settings?.liveClientId),
      liveClientSecretMasked: mask(settings?.liveClientSecret),
      sandboxWebhookIdMasked: mask(settings?.sandboxWebhookId),
      liveWebhookIdMasked: mask(settings?.liveWebhookId),
      hasSandboxKeys: !!(settings?.sandboxClientId && settings?.sandboxClientSecret),
      hasLiveKeys: !!(settings?.liveClientId && settings?.liveClientSecret),
    };
  }),

  /**
   * Save PayPal credentials and active provider.
   */
  updateSettings: superAdminOrAdminProcedure
    .input(
      z.object({
        mode: z.enum(["sandbox", "live"]).optional(),
        activeProvider: z.enum(["stripe", "paypal"]).optional(),
        sandboxClientId: z.string().optional(),
        sandboxClientSecret: z.string().optional(),
        liveClientId: z.string().optional(),
        liveClientSecret: z.string().optional(),
        sandboxWebhookId: z.string().optional(),
        liveWebhookId: z.string().optional(),
      })
    )
    .mutation(async ({ input }) => {
      await upsertPaypalSettings(input);
      return { success: true };
    }),

  /**
   * Public: get the active client ID + vault intent for the current mode.
   * Used by the frontend PayPal SDK to initialize the button.
   */
  getPublicClientId: publicProcedure
    .input(z.object({ homepageDemo: z.literal(true).optional() }).strict().optional())
    .query(async ({ input }) => {
    const homepageDemo = input?.homepageDemo === true;
    const settings = await getPaypalSettings();
    if (!settings) return { clientId: null, mode: "sandbox" as PayPalMode, activeProvider: homepageDemo ? "paypal" : "stripe" };
    const mode = homepageDemo ? "sandbox" : settings.mode ?? "sandbox";
    const clientId = homepageDemo && !settings.sandboxClientSecret ? null :
      mode === "live" ? settings.liveClientId : settings.sandboxClientId;
    return {
      clientId: clientId ?? null,
      mode,
      activeProvider: homepageDemo ? "paypal" : settings.activeProvider ?? "stripe",
      applePayVaultWebhookConfigured: mode === "live"
        ? !!settings.liveWebhookId
        : !!settings.sandboxWebhookId,
    };
  }),

  /**
   * Public: create a $50 PayPal order with vault intent.
   * Returns orderId and paymentId. The frontend PayPal button uses orderId.
   */
  createOrder: publicProcedure
    .input(
      z.object({
        patientName: z.string(),
        patientEmail: z.string().email(),
        patientPhone: z.string(),
        landingPage: z.string().optional(),
        homepageDemo: z.literal(true).optional(),
      })
    )
    .mutation(async ({ input }) => {
      const homepageDemo = input.homepageDemo === true;
      if (homepageDemo && input.landingPage !== "/") {
        throw new TRPCError({ code: "BAD_REQUEST", message: "Sandbox override is only available for the homepage" });
      }
      if (!homepageDemo && input.landingPage === HOMEPAGE_PAYPAL_DEMO_SOURCE) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "Invalid homepage payment source" });
      }
      const settings = await getPaypalSettings();
      if (!settings) throw new TRPCError({ code: "PRECONDITION_FAILED", message: "PayPal not configured" });

      const mode = homepageDemo ? "sandbox" : settings.mode ?? "sandbox";
      const client = await getPayPalClient(mode);
      if (!client) throw new TRPCError({ code: "PRECONDITION_FAILED", message: `PayPal ${mode} credentials not configured` });

      // Create a payment record first so we have an ID to embed in the order
      const paymentId = await createPayment({
        patientName: input.patientName,
        patientEmail: input.patientEmail,
        patientPhone: input.patientPhone,
        landingPage: homepageDemo ? HOMEPAGE_PAYPAL_DEMO_SOURCE : input.landingPage ?? "",
        status: "pending",
        consultationTotalAmount: STANDARD_CONSULTATION_PRICING.consultationTotalAmount,
        depositAmount: STANDARD_CONSULTATION_PRICING.depositAmount,
        remainingAmount: STANDARD_CONSULTATION_PRICING.remainingAmount,
        referralCreditAmount: STANDARD_CONSULTATION_PRICING.referralCreditAmount,
        paymentProvider: "paypal",
        paypalMode: mode,
        stripeMode: "test", // not used for PayPal, but column is NOT NULL
      });

      // Create PayPal order using Advanced Card Fields (inline card form, no popup).
      // payment_source.card with vault intent stores the card for the $149 follow-up charge.
      const res = await fetch(`${client.baseUrl}/v2/checkout/orders`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${client.token}`,
          "Content-Type": "application/json",
          "PayPal-Request-Id": `create-${paymentId}-${Date.now()}`,
          "Prefer": "return=representation",
        },
        body: JSON.stringify({
          intent: "CAPTURE",
          purchase_units: [
            {
              amount: { currency_code: "USD", value: formatUsdFromCents(STANDARD_CONSULTATION_PRICING.depositAmount) },
              description: "MedMethod Direct — $50 consultation deposit",
              custom_id: String(paymentId),
            },
          ],
          payment_source: {
            card: {
              attributes: {
                ...(!homepageDemo ? { vault: { store_in_vault: "ON_SUCCESS" } } : {}),
                verification: {
                  method: "SCA_WHEN_REQUIRED",
                },
              },
              experience_context: {
                return_url: homepageDemo ? "https://medmethoddirect.com/?prefill=demo" : "https://medmethoddirect.com/thank-you",
                cancel_url: homepageDemo ? "https://medmethoddirect.com/?prefill=demo" : "https://medmethoddirect.com",
              },
            },
          },
        }),
      });

      if (!res.ok) {
        const text = await res.text();
        throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: `PayPal order creation failed: ${text}` });
      }

      const order = (await res.json()) as { id: string };
      await updatePayment(paymentId, { paypalOrderId: order.id });

      return { orderId: order.id, paymentId };
    }),

  /**
   * Public: capture an approved PayPal order, extract vault token, mark deposit_paid.
   */
  captureOrder: publicProcedure
    .input(
      z.object({
        orderId: z.string(),
        paymentId: z.number(),
        homepageDemo: z.literal(true).optional(),
      })
    )
    .mutation(async ({ input }) => {
      const payment = await getPaymentById(input.paymentId);
      if (!payment || payment.paymentProvider !== "paypal" || payment.paypalOrderId !== input.orderId) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "Payment order does not match the checkout record" });
      }
      const homepageDemo = isHomepagePayPalDemoPayment(payment);
      if ((input.homepageDemo && !homepageDemo) || (homepageDemo && payment.paypalMode !== "sandbox")) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "Sandbox payment mode does not match the checkout record" });
      }
      if (homepageDemo && payment.status === "deposit_paid") return { success: true, captureId: null, hasVaultToken: false, homepageDemo: true };
      const settings = await getPaypalSettings();
      if (!settings) throw new TRPCError({ code: "PRECONDITION_FAILED", message: "PayPal not configured" });

      const mode = (payment.paypalMode ?? settings.mode ?? "sandbox") as PayPalMode;
      const client = await getPayPalClient(mode);
      if (!client) throw new TRPCError({ code: "PRECONDITION_FAILED", message: "PayPal credentials not configured" });

      const res = await fetch(
        `${client.baseUrl}/v2/checkout/orders/${input.orderId}/capture`,
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${client.token}`,
            "Content-Type": "application/json",
            ...(homepageDemo ? { "PayPal-Request-Id": `homepage-sandbox-capture-${input.paymentId}`, Prefer: "return=representation" } : {}),
          },
        }
      );

      if (!res.ok) {
        const text = await res.text();
        throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: `PayPal capture failed: ${text}` });
      }

      const capture = (await res.json()) as {
        status: string;
        id: string;
        payment_source?: {
          // PayPal wallet flow (legacy)
          paypal?: {
            attributes?: {
              vault?: {
                id?: string;
                customer?: { id?: string };
              };
            };
          };
          // Advanced Card Fields flow
          card?: {
            attributes?: {
              vault?: {
                id?: string;
                customer?: { id?: string };
              };
            };
          };
        };
        purchase_units?: Array<{
          custom_id?: string;
          payments?: { captures?: Array<{ id: string; status: string; amount?: { currency_code: string; value: string } }> };
        }>;
      };

      if (capture.status !== "COMPLETED") {
        throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: `PayPal capture status: ${capture.status}` });
      }

      if (homepageDemo) {
        const units = capture.purchase_units;
        const captures = units?.[0]?.payments?.captures;
        const nativeCapture = captures?.[0];
        if (capture.id !== input.orderId || units?.length !== 1 || units[0].custom_id !== String(payment.id) || captures?.length !== 1 || !nativeCapture?.id || nativeCapture.status !== "COMPLETED" || nativeCapture.amount?.currency_code !== "USD" || nativeCapture.amount.value !== formatUsdFromCents(payment.depositAmount)) {
          throw new TRPCError({ code: "BAD_REQUEST", message: "Sandbox capture could not be verified for this deposit. Do not make another payment." });
        }
        await updatePayment(input.paymentId, { status: "deposit_paid" });
        return { success: true, captureId: nativeCapture.id, hasVaultToken: false, homepageDemo: true };
      }

      // Log the full payment_source for debugging vault token extraction
      console.log("[PayPal captureOrder] payment_source:", JSON.stringify(capture.payment_source, null, 2));

      // Extract vault token — works for both card (Advanced Card Fields) and paypal (wallet) flows
      // PayPal Advanced Card Fields returns vault id at: payment_source.card.attributes.vault.id
      const vaultToken =
        capture.payment_source?.card?.attributes?.vault?.id ??
        capture.payment_source?.paypal?.attributes?.vault?.id ??
        null;
      const customerId =
        capture.payment_source?.card?.attributes?.vault?.customer?.id ??
        capture.payment_source?.paypal?.attributes?.vault?.customer?.id ??
        null;

      console.log("[PayPal captureOrder] vaultToken:", vaultToken, "customerId:", customerId);

      await updatePayment(input.paymentId, {
        status: "deposit_paid",
        paypalOrderId: input.orderId,
        ...(vaultToken ? { paypalVaultToken: vaultToken } : {}),
        ...(vaultToken ? { paypalVaultPaymentSource: "card" as const } : {}),
        ...(customerId ? { paypalCustomerId: customerId } : {}),
      });

      const paidPayment = await getPaymentById(input.paymentId);
      await sendPaymentEmailSafely({
        paymentId: input.paymentId,
        templateKey: "deposit_paid",
        chargedAmount: paidPayment?.depositAmount ?? 5000,
        transactionId: capture.id,
      });

      return { success: true, captureId: capture.id, hasVaultToken: !!vaultToken, ...(mode === "live" && capture.id === input.orderId ? { metaLeadLivePayment: true } : {}) };
    }),

  /**
   * Shared consultation: create the $50 Apple Pay deposit with explicit saved-method
   * consent and server-validated pricing for the disclosed appointment-day balance.
   */
  createApplePayOrder: publicProcedure
    .input(z.object({
      patientName: z.string(),
      patientEmail: z.string().email(),
      patientPhone: z.string(),
      landingPage: z.enum(CONSULTATION_APPLE_PAY_SOURCES),
      saveForFuture: z.literal(true),
      referralCode: z.string().optional(),
      expectedRemainingAmountCents: z.number().int().nonnegative().optional(),
    }).strict())
    .mutation(async ({ input }) => {
      const referral = input.referralCode === undefined ? null : resolveReferralCredit(input.referralCode, input.landingPage);
      if (referral && !referral.applied) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "This referral code is not valid for this visit." });
      }
      const pricing = referral ?? STANDARD_CONSULTATION_PRICING;
      if (input.expectedRemainingAmountCents !== undefined && input.expectedRemainingAmountCents !== pricing.remainingAmount) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "The disclosed remaining balance has changed. Review the amount and consent again." });
      }
      const settings = await getPaypalSettings();
      if (!settings || settings.activeProvider !== "paypal") {
        throw new TRPCError({ code: "PRECONDITION_FAILED", message: "PayPal is not the active payment method." });
      }
      const mode = settings.mode;
      if (mode !== "sandbox" && mode !== "live") {
        throw new TRPCError({ code: "PRECONDITION_FAILED", message: "PayPal payment environment is not configured." });
      }
      if (!(mode === "live" ? settings.liveWebhookId : settings.sandboxWebhookId)) {
        throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Apple Pay saved-method verification is not configured for this environment." });
      }
      const client = await getPayPalClient(mode);
      if (!client) throw new TRPCError({ code: "PRECONDITION_FAILED", message: `PayPal ${mode} credentials not configured` });

      const paymentId = await createPayment({
        patientName: input.patientName,
        patientEmail: input.patientEmail,
        patientPhone: input.patientPhone,
        landingPage: input.landingPage,
        status: "pending",
        consultationTotalAmount: pricing.consultationTotalAmount,
        depositAmount: pricing.depositAmount,
        remainingAmount: pricing.remainingAmount,
        referralCode: referral?.code ?? null,
        referralCreditAmount: pricing.referralCreditAmount,
        paymentProvider: "paypal",
        paypalMode: mode,
        paypalVaultPaymentSource: "apple_pay",
        paypalApplePayConsentAt: new Date(),
        stripeMode: "test",
      });

      const res = await fetch(`${client.baseUrl}/v2/checkout/orders`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${client.token}`,
          "Content-Type": "application/json",
          "PayPal-Request-Id": `${input.landingPage === "/" ? "homepage" : "masterclass"}-apple-pay-${paymentId}`,
          Prefer: "return=representation",
        },
        signal: AbortSignal.timeout(20000),
        body: JSON.stringify({
          intent: "CAPTURE",
          purchase_units: [{
            amount: { currency_code: "USD", value: formatUsdFromCents(pricing.depositAmount) },
            description: "MedMethod Direct — $50 consultation deposit",
            custom_id: String(paymentId),
          }],
          payment_source: {
            apple_pay: {
              stored_credentials: {
                payment_initiator: "CUSTOMER",
                payment_type: "RECURRING",
              },
              attributes: { vault: { store_in_vault: "ON_SUCCESS" } },
            },
          },
        }),
      }).catch(() => {
        throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "PayPal did not confirm the Apple Pay order. Check the outcome before retrying." });
      });
      if (!res.ok) {
        throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "PayPal did not confirm the Apple Pay order. Check the outcome before retrying." });
      }
      const order = (await res.json().catch(() => null)) as { id?: string } | null;
      if (!order || typeof order.id !== "string" || !order.id) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "PayPal did not return an Apple Pay order ID." });
      await updatePayment(paymentId, { paypalOrderId: order.id });
      return { orderId: order.id, paymentId };
    }),

  /** Captures the buyer-present Apple Pay deposit and records its distinct vault source. */
  captureApplePayOrder: publicProcedure
    .input(z.object({ orderId: z.string().min(1), paymentId: z.number().int().positive() }).strict())
    .mutation(async ({ input }) => {
      const payment = await getPaymentById(input.paymentId);
      if (!payment || payment.paymentProvider !== "paypal" || !isConsultationApplePaySource(payment.landingPage) || payment.paypalOrderId !== input.orderId || (payment.paypalVaultPaymentSource != null && payment.paypalVaultPaymentSource !== "apple_pay")) {
        throw new TRPCError({ code: "NOT_FOUND", message: "Apple Pay appointment payment was not found." });
      }
      if (payment.landingPage !== "/masterclass" && (payment.paypalVaultPaymentSource !== "apple_pay" || !payment.paypalApplePayConsentAt)) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "Apple Pay saved-method consent does not match the checkout record." });
      }
      const mode = payment.paypalMode;
      if ((mode !== "sandbox" && mode !== "live") || payment.depositAmount !== STANDARD_CONSULTATION_PRICING.depositAmount) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "Apple Pay deposit environment or amount does not match the checkout record." });
      }
      if (payment.status !== "pending" || isScheduledPaymentCancelled(payment)) {
        throw new TRPCError({ code: "CONFLICT", message: "This deposit cannot be captured again. Check the existing payment before making another payment." });
      }
      const client = await getPayPalClient(mode);
      if (!client) throw new TRPCError({ code: "PRECONDITION_FAILED", message: `PayPal ${mode} credentials not configured` });
      const res = await fetch(`${client.baseUrl}/v2/checkout/orders/${encodeURIComponent(input.orderId)}/capture`, {
        method: "POST",
        headers: { Authorization: `Bearer ${client.token}`, "Content-Type": "application/json", "PayPal-Request-Id": `apple-pay-capture-${payment.id}-${input.orderId}`, Prefer: "return=representation" },
        signal: AbortSignal.timeout(20000),
      }).catch(() => {
        throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "PayPal did not confirm the deposit. Check the existing payment before retrying." });
      });
      if (!res.ok) {
        throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "PayPal did not confirm the deposit. Check the existing payment before retrying." });
      }
      const capture = (await res.json().catch(() => null)) as {
        status: string;
        id: string;
        payment_source?: { apple_pay?: { attributes?: { vault?: { id?: string; status?: string; customer?: { id?: string } } } } };
      } | null;
      if (!capture || capture.id !== input.orderId || capture.status !== "COMPLETED") {
        throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "PayPal has not confirmed this deposit. Check the existing payment before retrying." });
      }
      const verified = await verifyPayPalOrder(client, input.orderId, payment.id, payment.depositAmount);
      if (verified.state !== "paid" || !verified.captureId) {
        throw new TRPCError({ code: "CONFLICT", message: "The native PayPal deposit capture is not confirmed paid. Check the existing payment before retrying." });
      }
      const freshPayment = await getPaymentById(payment.id);
      if (!freshPayment || freshPayment.status !== "pending" || freshPayment.paymentProvider !== "paypal" || freshPayment.paypalOrderId !== input.orderId || freshPayment.paypalMode !== mode || freshPayment.landingPage !== payment.landingPage || freshPayment.depositAmount !== payment.depositAmount || freshPayment.remainingAmount !== payment.remainingAmount || freshPayment.consultationTotalAmount !== payment.consultationTotalAmount || freshPayment.referralCode !== payment.referralCode || freshPayment.referralCreditAmount !== payment.referralCreditAmount || freshPayment.paypalVaultPaymentSource !== payment.paypalVaultPaymentSource || freshPayment.paypalVaultToken !== payment.paypalVaultToken || freshPayment.paypalCustomerId !== payment.paypalCustomerId || freshPayment.paypalApplePayVaultStatus !== payment.paypalApplePayVaultStatus || freshPayment.paypalApplePayConsentAt?.getTime() !== payment.paypalApplePayConsentAt?.getTime() || isScheduledPaymentCancelled(freshPayment)) {
        throw new TRPCError({ code: "CONFLICT", message: "PayPal confirmed the deposit but the payment record changed. Reconcile before retrying." });
      }

      const vault = capture.payment_source?.apple_pay?.attributes?.vault;
      const vaultIsReady = vault?.status === "VAULTED" && !!vault.id;
      const hasVaultToken = vaultIsReady || (payment.paypalApplePayVaultStatus === "vaulted" && !!payment.paypalVaultToken);
      if (!await compareAndSetPaymentState(payment, {
        status: "deposit_paid",
        paypalOrderId: input.orderId,
        paypalVaultPaymentSource: "apple_pay",
        paypalApplePayConsentAt: payment.paypalApplePayConsentAt ?? new Date(),
        paypalApplePayVaultStatus: hasVaultToken ? "vaulted" : "pending",
        ...(vaultIsReady ? { paypalVaultToken: vault.id! } : {}),
        ...(vault?.customer?.id ? { paypalCustomerId: vault.customer.id } : {}),
      })) {
        throw new TRPCError({ code: "CONFLICT", message: "PayPal confirmed the deposit but the payment record changed. Reconcile before retrying." });
      }
      await sendPaymentEmailSafely({
        paymentId: input.paymentId,
        templateKey: "deposit_paid",
        chargedAmount: payment.depositAmount,
        transactionId: verified.captureId,
      });
      return { success: true, captureId: verified.captureId, hasVaultToken, vaultStatus: vault?.status ?? null, ...(mode === "live" ? { metaLeadLivePayment: true } : {}) };
    }),

  /** Creates a one-time $15 WL2 PayPal order with no vault or later balance. */
  createWl2OneTimeOrder: publicProcedure
    .input(
      z.object({
        patientName: z.string(),
        patientEmail: z.string().email(),
        patientPhone: z.string(),
      })
    )
    .mutation(async ({ input }) => {
      const settings = await getPaypalSettings();
      if (!settings) throw new TRPCError({ code: "PRECONDITION_FAILED", message: "PayPal not configured" });

      const mode = settings.mode ?? "sandbox";
      const client = await getPayPalClient(mode);
      if (!client) throw new TRPCError({ code: "PRECONDITION_FAILED", message: `PayPal ${mode} credentials not configured` });

      const paymentId = await createPayment(createWl2OneTimePaymentRecord({
        patientName: input.patientName,
        patientEmail: input.patientEmail,
        patientPhone: input.patientPhone,
        paymentProvider: "paypal",
        stripeMode: "test",
        paypalMode: mode,
      }));

      const res = await fetch(`${client.baseUrl}/v2/checkout/orders`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${client.token}`,
          "Content-Type": "application/json",
          "PayPal-Request-Id": `wl2-one-time-${paymentId}-${Date.now()}`,
          Prefer: "return=representation",
        },
        body: JSON.stringify({
          intent: "CAPTURE",
          purchase_units: [
            {
              amount: { currency_code: "USD", value: "15.00" },
              description: "MedMethod Direct — $15 refundable WL2 appointment hold",
              custom_id: String(paymentId),
            },
          ],
          payment_source: {
            card: {
              attributes: {
                verification: { method: "SCA_WHEN_REQUIRED" },
              },
            },
          },
        }),
      });

      if (!res.ok) {
        const text = await res.text();
        throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: `PayPal order creation failed: ${text}` });
      }

      const order = (await res.json()) as { id: string };
      await updatePayment(paymentId, { paypalOrderId: order.id });
      return { orderId: order.id, paymentId };
    }),

  /** Captures a completed WL2 $15 PayPal order and marks the record fully paid. */
  captureWl2OneTimeOrder: publicProcedure
    .input(z.object({ orderId: z.string(), paymentId: z.number() }))
    .mutation(async ({ input }) => {
      const payment = await getPaymentById(input.paymentId);
      if (!payment || payment.landingPage !== "/lp/WL2" || payment.paymentProvider !== "paypal") {
        throw new TRPCError({ code: "NOT_FOUND", message: "WL2 payment not found" });
      }
      if (payment.paypalOrderId !== input.orderId) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "PayPal order does not match this WL2 payment" });
      }

      const mode = payment.paypalMode ?? "sandbox";
      const client = await getPayPalClient(mode);
      if (!client) throw new TRPCError({ code: "PRECONDITION_FAILED", message: "PayPal credentials not configured" });

      const res = await fetch(`${client.baseUrl}/v2/checkout/orders/${input.orderId}/capture`, {
        method: "POST",
        headers: { Authorization: `Bearer ${client.token}`, "Content-Type": "application/json" },
      });
      if (!res.ok) {
        const text = await res.text();
        throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: `PayPal capture failed: ${text}` });
      }

      const capture = (await res.json()) as {
        status: string;
        id: string;
      };
      if (capture.status !== "COMPLETED") {
        throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: `PayPal capture status: ${capture.status}` });
      }

      await updatePayment(input.paymentId, {
        paypalOrderId: input.orderId,
        remainingAmount: WL2_ONE_TIME_PAYMENT.remainingAmountCents,
        status: WL2_ONE_TIME_PAYMENT.finalStatus,
      });

      return { success: true, captureId: capture.id, ...(mode === "live" && capture.id === input.orderId ? { metaLeadLivePayment: true } : {}) };
    }),

  /**
   * Public: schedule the $149 remaining charge on the appointment date.
   * The global sweep cron will pick this up and charge via vault token.
   */
  scheduleRemainingCharge: publicProcedure
    .input(
      z.object({
        paymentId: z.number(),
        appointmentDate: z.number(), // UTC ms
      })
    )
    .mutation(async ({ input }) => {
      const payment = await getPaymentById(input.paymentId);
      if (!payment || payment.paymentProvider !== "paypal") throw new TRPCError({ code: "NOT_FOUND", message: "PayPal payment not found" });
      if (isHomepagePayPalDemoPayment(payment)) throw new TRPCError({ code: "BAD_REQUEST", message: "Homepage Sandbox tests cannot schedule appointments or future charges" });
      assertRemainingCollectionAllowed(payment);
      if (payment.appointmentDate) return { success: true, alreadyScheduled: true };
      return schedulePaymentBalance(input.paymentId, input.appointmentDate);
    }),

  /** Admin: read-only authoritative verification of the persisted PayPal balance. */
  verifyBalance: superAdminOrAdminProcedure
    .input(z.object({ paymentId: z.number() }).strict())
    .query(async ({ input }) => {
      const payment = await getPaymentById(input.paymentId);
      if (!payment || payment.paymentProvider !== "paypal") throw new TRPCError({ code: "NOT_FOUND", message: "Payment not found" });
      const client = await getPayPalClient(balanceMode(payment));
      return verifyPayPalBalance(payment, client);
    }),

  /** Admin: explicitly retry only an independently verified PayPal decline. */
  retryDeclinedBalance: superAdminOrAdminProcedure
    .input(z.object({ paymentId: z.number(), expectedOrderId: z.string().min(1), expectedAmount: z.number().int().positive() }).strict())
    .mutation(async ({ input }) => {
      const payment = await getPaymentById(input.paymentId);
      if (!payment || payment.paymentProvider !== "paypal") throw new TRPCError({ code: "NOT_FOUND", message: "Payment not found" });
      const client = await getPayPalClient(balanceMode(payment));
      const result = await retryDeclinedPayPalBalance(payment, client, input.expectedOrderId, input.expectedAmount);
      if (!result.success) throw new TRPCError({ code: "CONFLICT", message: result.error });
      return result;
    }),

  /** Admin: immediately charge the persisted remaining balance via the stored vault token. */
  chargeNow: superAdminOrAdminProcedure
    .input(
      z.object({
        paymentId: z.number(),
        appointmentDate: z.number().optional(),
      })
    )
    .mutation(async ({ input }) => {
      const payment = await getPaymentById(input.paymentId);
      if (!payment) throw new TRPCError({ code: "NOT_FOUND", message: "Payment not found" });
      if (payment.paymentProvider !== "paypal") {
        throw new TRPCError({ code: "BAD_REQUEST", message: "Payment is not a PayPal payment" });
      }
      if (payment.status === "fully_paid") {
        throw new TRPCError({ code: "CONFLICT", message: "Payment is already fully paid" });
      }
      if (!payment.paypalVaultToken) {
        throw new TRPCError({
          code: "PRECONDITION_FAILED",
          message: "No saved PayPal payment method on file. The customer must complete a new checkout to save their payment method before automatic charging is available.",
        });
      }

      assertRemainingCollectionAllowed(payment);
      const mode = (payment.paypalMode ?? "sandbox") as PayPalMode;
      if (input.appointmentDate) {
        await updatePayment(input.paymentId, { appointmentDate: input.appointmentDate });
      }

      const result = await chargePayPalVault(input.paymentId, payment.paypalVaultToken, mode, payment.paypalVaultPaymentSource ?? "card");
      if (!result.success) {
        throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: result.error ?? "PayPal charge failed" });
      }

      return { success: true, captureId: result.captureId, amount: payment.remainingAmount / 100 };
    }),

  /**
   * Admin: retry all Failed PayPal payments that have a vault token saved.
   * Re-attempts the persisted remaining balance using chargePayPalVault.
   */
  retryFailed: superAdminOrAdminProcedure.mutation(async () => {
    const all = await getAllPayments();
    const failedWithVault = all.filter(
      (p) => p.paymentProvider === "paypal" && p.status === "failed" && !!p.paypalVaultToken && !isScheduledPaymentCancelled(p)
    );

    const results: Array<{ paymentId: number; status: string; error?: string }> = [];

    for (const payment of failedWithVault) {
      const mode = (payment.paypalMode ?? "sandbox") as PayPalMode;
      try {
        // Do not reset status before acquiring the durable claim. The shared
        // collector accepts failed records but refuses cancelled/in-flight ones.
        const result = await chargePayPalVault(payment.id, payment.paypalVaultToken!, mode, payment.paypalVaultPaymentSource ?? "card");
        results.push({ paymentId: payment.id, status: result.success ? "fully_paid" : "failed", ...(result.error ? { error: result.error } : {}) });
      } catch (error) {
        results.push({ paymentId: payment.id, status: "failed", error: error instanceof Error ? error.message : String(error) });
      }
    }

    return {
      attempted: failedWithVault.length,
      charged: results.filter((r) => r.status === "fully_paid").length,
      results,
    };
  }),

  /**
   * Admin: list all PayPal payment records for the current mode.
   */
  listPayments: superAdminOrAdminProcedure.query(async () => {
    const settings = await getPaypalSettings();
    const mode = settings?.mode ?? "sandbox";
    const all = await getAllPayments();
    return all.filter(
      (p) =>
        p.paymentProvider === "paypal" &&
        (p.paypalMode ?? "sandbox") === mode
    );
  }),

  /**
   * Public: create a $5 TEST PayPal order (for live integration testing only).
   * Uses the same vault flow as the real $50 order.
   */
  createTestOrder: publicProcedure.mutation(async () => {
    const settings = await getPaypalSettings();
    if (!settings) throw new TRPCError({ code: "PRECONDITION_FAILED", message: "PayPal not configured" });

    const mode = settings.mode ?? "sandbox";
    const client = await getPayPalClient(mode);
    if (!client) throw new TRPCError({ code: "PRECONDITION_FAILED", message: `PayPal ${mode} credentials not configured` });

    const res = await fetch(`${client.baseUrl}/v2/checkout/orders`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${client.token}`,
        "Content-Type": "application/json",
        "PayPal-Request-Id": `test-${Date.now()}`,
        "Prefer": "return=representation",
      },
      body: JSON.stringify({
        intent: "CAPTURE",
        purchase_units: [
          {
            amount: { currency_code: "USD", value: "5.00" },
            description: "MedMethod Direct — $5 live payment test",
          },
        ],
        payment_source: {
          card: {
            attributes: {
              vault: { store_in_vault: "ON_SUCCESS" },
              verification: { method: "SCA_WHEN_REQUIRED" },
            },
            experience_context: {
              return_url: "https://medmethoddirect.com/test-payment",
              cancel_url: "https://medmethoddirect.com/test-payment",
            },
          },
        },
      }),
    });

    if (!res.ok) {
      const text = await res.text();
      throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: `PayPal test order failed: ${text}` });
    }

    const order = (await res.json()) as { id: string };
    return { orderId: order.id, mode };
  }),

  /**
   * Public: capture the $5 test PayPal order.
   */
  captureTestOrder: publicProcedure
    .input(z.object({ orderId: z.string() }))
    .mutation(async ({ input }) => {
      const settings = await getPaypalSettings();
      if (!settings) throw new TRPCError({ code: "PRECONDITION_FAILED", message: "PayPal not configured" });

      const mode = settings.mode ?? "sandbox";
      const client = await getPayPalClient(mode);
      if (!client) throw new TRPCError({ code: "PRECONDITION_FAILED", message: "PayPal credentials not configured" });

      const res = await fetch(`${client.baseUrl}/v2/checkout/orders/${input.orderId}/capture`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${client.token}`,
          "Content-Type": "application/json",
        },
      });

      if (!res.ok) {
        const text = await res.text();
        throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: `PayPal test capture failed: ${text}` });
      }

      const capture = (await res.json()) as { status: string; id: string };
      if (capture.status !== "COMPLETED") {
        throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: `PayPal capture status: ${capture.status}` });
      }

      return { success: true, captureId: capture.id };
    }),
});
