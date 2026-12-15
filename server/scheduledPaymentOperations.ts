import Stripe from "stripe";
import { randomUUID } from "node:crypto";
import { TRPCError } from "@trpc/server";
import type { Payment, InsertPayment } from "../drizzle/schema";
import { compareAndSetPaymentState, getPaymentById, getStripeSettings } from "./db";
import { sendPaymentEmailSafely } from "./emailService";
import { isHomepagePayPalDemoPayment } from "../shared/homepagePayPalDemo";
import { formatUsdFromCents } from "./referralCredits";
import {
  ADMIN_CANCELLED_PREFIX, ADMIN_CANCEL_PENDING_PREFIX, COLLECTION_CLAIM_PREFIX,
  SCHEDULING_CLAIM_PREFIX, assertRemainingCollectionAllowed,
  isCollectionClaimed, isScheduledPaymentCancelled,
} from "./scheduledPaymentState";

const conflict = (message: string): never => { throw new TRPCError({ code: "CONFLICT", message }); };
const marker = (prefix: string) => `${prefix}${randomUUID()}`; // longest is 65 characters

function balanceMetadata(payment: Payment) {
  return {
    source: "medmethod-direct", paymentId: String(payment.id),
    patientName: payment.patientName ?? "", patientEmail: payment.patientEmail ?? "",
    referral_code: payment.referralCode ?? "",
    referral_credit_amount: formatUsdFromCents(payment.referralCreditAmount),
    consultation_total_amount: formatUsdFromCents(payment.consultationTotalAmount),
    remaining_amount: formatUsdFromCents(payment.remainingAmount),
    stripeMode: payment.stripeMode ?? "test",
  };
}

async function getPayment(paymentId: number): Promise<Payment> {
  const payment = await getPaymentById(paymentId);
  if (!payment) throw new TRPCError({ code: "NOT_FOUND", message: "Payment record not found" });
  return payment;
}

export async function stripeForPayment(payment: Payment): Promise<Stripe> {
  const settings = await getStripeSettings();
  const mode = payment.stripeMode ?? "test";
  const key = mode === "live" ? settings?.liveSecretKey : settings?.testSecretKey;
  if (!key) throw new TRPCError({ code: "PRECONDITION_FAILED", message: `Stripe not configured for ${mode} mode` });
  return new Stripe(key, { apiVersion: "2026-06-24.dahlia" });
}

/** Re-read immediately before each collection request, including PayPal capture. */
export async function requireBalanceClaim(paymentId: number, claim: string): Promise<Payment> {
  const fresh = await getPayment(paymentId);
  if (fresh.scheduledChargePaymentCronTaskUid !== claim || fresh.status === "fully_paid" || fresh.remainingAmount <= 0) {
    conflict("Balance collection was cancelled or changed before the provider request.");
  }
  return fresh;
}

export async function claimBalanceCollection(paymentId: number): Promise<{ payment: Payment; claim: string }> {
  const payment = await getPayment(paymentId);
  assertRemainingCollectionAllowed(payment);
  const claim = marker(COLLECTION_CLAIM_PREFIX);
  if (!await compareAndSetPaymentState(payment, { scheduledChargePaymentCronTaskUid: claim })) {
    conflict("Payment changed before balance collection. Refresh and try again.");
  }
  return { payment, claim };
}

/** Provider completion must still be recorded if cancellation arrived in flight;
 * never erase that cancellation. A cancelled pending marker means outcome unknown.
 */
export async function completeBalanceCollection(paymentId: number, claim: string, data: Partial<InsertPayment>): Promise<void> {
  const fresh = await getPayment(paymentId);
  if (fresh.scheduledChargePaymentCronTaskUid !== claim && !isScheduledPaymentCancelled(fresh)) {
    conflict("Provider completed but payment state changed. Reconcile the provider transaction before retrying.");
  }
  if (!await compareAndSetPaymentState(fresh, {
    ...data, status: "fully_paid",
    scheduledChargePaymentCronTaskUid: isScheduledPaymentCancelled(fresh)
      ? fresh.scheduledChargePaymentCronTaskUid : `cancelled-by-charge-${Date.now()}`,
  })) conflict("Provider completed but payment state changed. Reconcile the provider transaction before retrying.");
}

/** Retain claims on timeouts/processing/unknown errors: automatically retrying
 * could collect twice. A confirmed provider rejection may be released explicitly.
 */
export async function releaseRejectedBalanceClaim(payment: Payment, claim: string, rejected = true): Promise<void> {
  const fresh = await getPayment(payment.id);
  if (fresh.scheduledChargePaymentCronTaskUid === claim) {
    await compareAndSetPaymentState(fresh, {
      ...(rejected ? { status: "failed" as const } : {}), scheduledChargePaymentCronTaskUid: payment.scheduledChargePaymentCronTaskUid,
    });
  }
}

export async function cancelScheduledPayment(paymentId: number): Promise<{ success: true; alreadyCancelled?: boolean }> {
  const payment = await getPayment(paymentId);
  if (payment.status === "fully_paid" || payment.scheduledChargePaymentCronTaskUid?.startsWith("cancelled-by-charge-")) {
    conflict("This payment is already paid in full. Cancellation does not refund payments.");
  }
  if (payment.remainingAmount <= 0 || (payment.status !== "deposit_paid" && payment.status !== "failed")) {
    throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Only an unpaid remaining balance with a paid deposit can be cancelled." });
  }
  const pending = payment.scheduledChargePaymentCronTaskUid?.startsWith(ADMIN_CANCEL_PENDING_PREFIX);
  const rescheduling = payment.scheduledChargePaymentCronTaskUid?.startsWith(`${ADMIN_CANCELLED_PREFIX}rescheduling-`);
  if (isScheduledPaymentCancelled(payment) && !pending && !rescheduling) return { success: true, alreadyCancelled: true };

  // Persist the stop instruction BEFORE any provider cleanup. Never roll it back.
  const cancellation = `${ADMIN_CANCEL_PENDING_PREFIX}${Date.now()}`;
  if (!await compareAndSetPaymentState(payment, { scheduledChargePaymentCronTaskUid: cancellation })) {
    conflict("Payment changed while cancelling. Refresh and try again.");
  }
  const stopped = { ...payment, scheduledChargePaymentCronTaskUid: cancellation };
  if (payment.paymentProvider === "paypal") {
    if (isCollectionClaimed(payment) || pending) {
      conflict("PayPal balance collection is in progress or its outcome is unknown. Future collection is blocked, but the current charge may be too late to stop. Reconcile PayPal before rescheduling.");
    }
    // PayPal uses our sweep; there is no future provider order to cancel.
  } else if (payment.scheduledChargePaymentIntentId) {
    if (payment.scheduledChargePaymentIntentId === payment.depositPaymentIntentId) {
      conflict("Scheduled intent matches the deposit. Future collection is blocked; the deposit was not cancelled. Reconcile this record before rescheduling.");
    }
    try {
      const stripe = await stripeForPayment(payment);
      const intent = await stripe.paymentIntents.retrieve(payment.scheduledChargePaymentIntentId);
      if (intent.status !== "canceled") {
        if (!["requires_payment_method", "requires_confirmation", "requires_action"].includes(intent.status)) {
          conflict(`Stripe balance intent is ${intent.status}; the charge may be too late to stop. Future collection is blocked. Reconcile Stripe before rescheduling.`);
        }
        const cancelled = await stripe.paymentIntents.cancel(intent.id);
        if (cancelled.status !== "canceled") conflict(`Stripe did not confirm cancellation (status: ${cancelled.status}). Future collection remains blocked.`);
      }
    } catch (error) {
      if (error instanceof TRPCError) throw error;
      throw new TRPCError({ code: "CONFLICT", message: "Future collection is blocked, but Stripe cancellation could not be verified. Reconcile Stripe or retry cancellation; no refund or appointment cancellation was performed.", cause: error });
    }
  } else if (isCollectionClaimed(payment) || pending) {
    conflict("Balance collection is in progress or its outcome is unknown. Future collection is blocked, but the current charge may be too late to stop. Reconcile the provider before rescheduling.");
  }
  if (!await compareAndSetPaymentState(stopped, { scheduledChargePaymentCronTaskUid: `${ADMIN_CANCELLED_PREFIX}${Date.now()}` })) {
    conflict("Payment changed during cancellation. Future collection remains blocked; refresh to inspect its current state.");
  }
  return { success: true };
}

/** Scheduling creates only an UNCONFIRMED Stripe intent or a PayPal sweep marker.
 * Explicit admin rescheduling keeps a cancelled marker until provider preparation
 * and final CAS both succeed. Public callbacks can never clear a cancellation.
 */
export async function schedulePaymentBalance(paymentId: number, appointmentDate: number, rescheduleCancelled = false) {
  if (!Number.isSafeInteger(appointmentDate) || appointmentDate <= 0 || (rescheduleCancelled && appointmentDate <= Date.now())) {
    throw new TRPCError({ code: "BAD_REQUEST", message: "Choose a valid future appointment date to reschedule the payment." });
  }
  const payment = await getPayment(paymentId);
  if (isHomepagePayPalDemoPayment(payment)) throw new TRPCError({ code: "BAD_REQUEST", message: "Homepage Sandbox tests cannot schedule appointments or future charges" });
  if (rescheduleCancelled) {
    if (!isScheduledPaymentCancelled(payment) || payment.scheduledChargePaymentCronTaskUid?.startsWith(ADMIN_CANCEL_PENDING_PREFIX)
      || payment.scheduledChargePaymentCronTaskUid?.startsWith(`${ADMIN_CANCELLED_PREFIX}rescheduling-`)) {
      conflict("Only a verified admin-cancelled payment can be rescheduled. Resolve any pending provider outcome first.");
    }
    assertRemainingCollectionAllowed({ ...payment, scheduledChargePaymentCronTaskUid: null });
  } else {
    assertRemainingCollectionAllowed(payment);
    if (payment.status !== "deposit_paid") throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Public scheduling requires a deposit-paid payment." });
    if (payment.appointmentDate) conflict("This payment already has an appointment scheduled.");
  }
  const scheduling = rescheduleCancelled
    ? `${ADMIN_CANCELLED_PREFIX}rescheduling-${Date.now()}` : marker(SCHEDULING_CLAIM_PREFIX);
  if (!await compareAndSetPaymentState(payment, { scheduledChargePaymentCronTaskUid: scheduling })) conflict("Payment changed before scheduling. Refresh and try again.");
  const prepared = { ...payment, scheduledChargePaymentCronTaskUid: scheduling };
  let createdIntent: string | undefined;
  try {
    if (payment.paymentProvider === "paypal") {
      if (!payment.paypalVaultToken && rescheduleCancelled) throw new TRPCError({ code: "PRECONDITION_FAILED", message: "No saved PayPal payment method is available." });
    } else {
      const stripe = await stripeForPayment(payment);
      if (!payment.stripeCustomerId) throw new TRPCError({ code: "PRECONDITION_FAILED", message: "No Stripe customer found for this payment." });
      let pm = payment.stripePaymentMethodId;
      if (!pm && payment.depositPaymentIntentId) {
        const deposit = await stripe.paymentIntents.retrieve(payment.depositPaymentIntentId);
        pm = typeof deposit.payment_method === "string" ? deposit.payment_method : deposit.payment_method?.id ?? null;
      }
      if (!pm) pm = (await stripe.paymentMethods.list({ customer: payment.stripeCustomerId, type: "card", limit: 1 })).data[0]?.id ?? null;
      if (!pm) throw new TRPCError({ code: "PRECONDITION_FAILED", message: "No saved Stripe payment method found." });
      await requireBalanceClaim(paymentId, scheduling);
      const intent = await stripe.paymentIntents.create({
        amount: payment.remainingAmount, currency: "usd", customer: payment.stripeCustomerId,
        payment_method: pm, confirm: false,
        description: `MedMethod Direct — $${(payment.remainingAmount / 100).toFixed(2)} remaining balance (consultation)`,
        metadata: { ...balanceMetadata(payment), appointmentDate: String(appointmentDate) },
      }, { idempotencyKey: `schedule-balance-${paymentId}-${scheduling}` });
      createdIntent = intent.id;
      if (!intent.id || !["requires_payment_method", "requires_confirmation", "requires_action"].includes(intent.status)) {
        conflict(`Stripe did not return an unconfirmed scheduled intent (status: ${intent.status}). The new schedule was not activated.`);
      }
      prepared.stripePaymentMethodId = pm;
    }
    await requireBalanceClaim(paymentId, scheduling);
    if (!await compareAndSetPaymentState({ ...prepared, stripePaymentMethodId: payment.stripePaymentMethodId }, {
      appointmentDate, ...(createdIntent ? { scheduledChargePaymentIntentId: createdIntent, stripePaymentMethodId: prepared.stripePaymentMethodId } : {}),
      ...(rescheduleCancelled ? { status: "deposit_paid" as const } : {}),
      scheduledChargePaymentCronTaskUid: `balance-sweep-${paymentId}-${Date.now()}`,
    })) conflict("Payment changed during scheduling. The new schedule was not activated.");
    return { success: true as const, ...(createdIntent ? { scheduledPaymentIntentId: createdIntent } : {}), remainingAmount: payment.remainingAmount };
  } catch (error) {
    // Preserve a newer cancellation; only restore our own scheduling marker.
    const fresh = await getPayment(paymentId);
    if (fresh.scheduledChargePaymentCronTaskUid === scheduling) {
      await compareAndSetPaymentState(fresh, { scheduledChargePaymentCronTaskUid: payment.scheduledChargePaymentCronTaskUid });
    }
    if (createdIntent) {
      try { await (await stripeForPayment(payment)).paymentIntents.cancel(createdIntent); } catch { /* Unconfirmed orphan cannot be swept; cancellation still wins. */ }
    }
    throw error;
  }
}

export async function collectStripeBalance(paymentId: number, scheduled = false, appointmentDate?: number, dueThrough?: number) {
  const initial = await getPayment(paymentId);
  assertRemainingCollectionAllowed(initial);
  if (initial.paymentProvider !== "stripe") throw new TRPCError({ code: "BAD_REQUEST", message: "This is not a Stripe payment." });
  if (scheduled && dueThrough !== undefined && (!initial.appointmentDate || initial.appointmentDate > dueThrough || initial.status !== "deposit_paid")) {
    conflict("This scheduled payment is no longer due. The balance was not collected.");
  }
  const stripe = await stripeForPayment(initial);
  if (!initial.stripeCustomerId) throw new TRPCError({ code: "PRECONDITION_FAILED", message: "No Stripe customer found." });
  let pm = initial.stripePaymentMethodId;
  if (!pm && initial.depositPaymentIntentId) {
    const deposit = await stripe.paymentIntents.retrieve(initial.depositPaymentIntentId);
    pm = typeof deposit.payment_method === "string" ? deposit.payment_method : deposit.payment_method?.id ?? null;
  }
  if (!pm) pm = (await stripe.paymentMethods.list({ customer: initial.stripeCustomerId, type: "card", limit: 1 })).data[0]?.id ?? null;
  if (!pm) throw new TRPCError({ code: "PRECONDITION_FAILED", message: "No saved Stripe payment method found." });
  if (scheduled && dueThrough !== undefined) {
    const fresh = await getPayment(paymentId);
    if (!fresh.appointmentDate || fresh.appointmentDate > dueThrough || fresh.status !== "deposit_paid") conflict("This scheduled payment is no longer due. The balance was not collected.");
  }
  const { payment, claim } = await claimBalanceCollection(paymentId);
  await requireBalanceClaim(paymentId, claim);
  if (scheduled && dueThrough !== undefined && (!payment.appointmentDate || payment.appointmentDate > dueThrough || payment.status !== "deposit_paid")) {
    await releaseRejectedBalanceClaim(payment, claim, false);
    conflict("This scheduled payment is no longer due. The balance was not collected.");
  }
  // Reuse an existing balance PI even for Charge Now; never confirm the deposit.
  const existing = payment.scheduledChargePaymentIntentId;
  if (existing === payment.depositPaymentIntentId && existing) {
    await releaseRejectedBalanceClaim(payment, claim);
    conflict("Scheduled intent matches the deposit. The deposit was not charged again.");
  }
  if (scheduled && !existing) {
    await releaseRejectedBalanceClaim(payment, claim);
    conflict("No scheduled balance intent exists.");
  }
  let intent: Stripe.PaymentIntent;
  try {
    if (existing) {
      const current = await stripe.paymentIntents.retrieve(existing);
      if (current.amount !== payment.remainingAmount) {
        await releaseRejectedBalanceClaim(payment, claim);
        conflict("Stripe intent amount does not match the persisted remaining balance.");
      }
      if (current.status === "succeeded") intent = current;
      else {
        if (!["requires_payment_method", "requires_confirmation"].includes(current.status)) {
          conflict(`Stripe balance intent is ${current.status}; reconcile it before retrying.`);
        }
        await requireBalanceClaim(paymentId, claim);
        intent = await stripe.paymentIntents.confirm(existing, { payment_method: pm, off_session: true }, { idempotencyKey: `collect-balance-${paymentId}-${existing}` });
      }
    } else {
      await requireBalanceClaim(paymentId, claim);
      intent = await stripe.paymentIntents.create({
        amount: payment.remainingAmount, currency: "usd", customer: payment.stripeCustomerId!,
        payment_method: pm, confirm: true, off_session: true,
        description: `MedMethod Direct — $${(payment.remainingAmount / 100).toFixed(2)} remaining balance (consultation, charged by admin)`,
        metadata: { ...balanceMetadata(payment), triggeredBy: "admin_charge_now" },
      }, { idempotencyKey: `collect-balance-${paymentId}-${payment.scheduledChargePaymentCronTaskUid ?? "initial"}` });
    }
  } catch (error) {
    // Only an explicit card rejection is safe to automatically retry. Network
    // errors/processing preserve the claim and require provider reconciliation.
    if (error instanceof Stripe.errors.StripeCardError) await releaseRejectedBalanceClaim(payment, claim);
    throw error;
  }
  if (intent.status !== "succeeded") conflict(`Stripe charge status is ${intent.status}. The outcome is not confirmed; reconcile Stripe before retrying.`);
  await completeBalanceCollection(paymentId, claim, {
    scheduledChargePaymentIntentId: intent.id, stripePaymentMethodId: pm,
    ...(appointmentDate ? { appointmentDate } : {}),
  });
  await sendPaymentEmailSafely({ paymentId, templateKey: "balance_paid", chargedAmount: payment.remainingAmount, transactionId: intent.id });
  return { success: true as const, chargedPaymentIntentId: intent.id, amount: payment.remainingAmount / 100 };
}
