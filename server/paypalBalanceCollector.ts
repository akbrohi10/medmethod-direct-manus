import { randomUUID } from "node:crypto";
import type { Payment } from "../drizzle/schema";
import { compareAndSetPaymentState, getPaymentById } from "./db";
import { sendPaymentEmailSafely } from "./emailService";
import { isCollectionClaimed, isScheduledPaymentCancelled } from "./scheduledPaymentState";
import { centsString, verifyPayPalBalance, verifyPayPalOrder } from "./paypalBalanceProof";
import type { PayPalMode } from "./routers/paypal";

type Client = { baseUrl: string; token: string };
export type BalanceCollectResult = { success: true; captureId: string; amount: number } | { success: false; error: string };
const fail = (error: string): BalanceCollectResult => ({ success: false, error });
const safeJson = async (response: Response): Promise<any> => { try { return await response.json(); } catch { return null; } };
export function balanceMode(payment: Payment): PayPalMode { return (payment.paypalMode ?? "sandbox") as PayPalMode; }

/** Called only by the authenticated, explicitly amount-confirmed admin mutation. */
export async function retryDeclinedPayPalBalance(payment: Payment, client: Client | null, expectedOrderId: string, expectedAmount: number, options: { fetchImpl?: typeof fetch; now?: number } = {}): Promise<BalanceCollectResult> {
  const fetchImpl = options.fetchImpl ?? fetch;
  if (!client || payment.paymentProvider !== "paypal" || !payment.paypalVaultToken) return fail("PayPal verification or the saved payment method is unavailable. No charge was attempted.");
  if (payment.paypalRemainingOrderId !== expectedOrderId || payment.remainingAmount !== expectedAmount || !Number.isSafeInteger(expectedAmount) || expectedAmount <= 0) return fail("Payment amount or order changed. Refresh and verify again.");
  if (isCollectionClaimed(payment) || payment.scheduledChargePaymentCronTaskUid?.startsWith("scheduling-balance-") || isScheduledPaymentCancelled(payment) || !["fully_paid", "deposit_paid", "failed"].includes(payment.status)) return fail("Collection is cancelled, unavailable or already in progress.");
  // A legacy cancelled-by-charge marker is not owner cancellation. Only this
  // independently proven decline path may replace it, atomically with failed.
  const proof = await verifyPayPalBalance(payment, client, { fetchImpl, now: options.now });
  if (!proof.retryAllowed || proof.outcome !== "declined") return fail("PayPal did not confirm a retryable decline. No charge was attempted.");
  const attempt = randomUUID();
  const claim = `collecting-balance-${attempt}`;
  if (!await compareAndSetPaymentState(payment, { status: "failed", scheduledChargePaymentCronTaskUid: claim })) return fail("Payment changed before retry. Refresh and verify again.");
  const currentClaim = async (orderId: string, allowCancellation = false) => {
    const fresh = await getPaymentById(payment.id);
    return fresh && fresh.status === "failed" && (fresh.scheduledChargePaymentCronTaskUid === claim || (allowCancellation && isScheduledPaymentCancelled(fresh))) && fresh.paypalRemainingOrderId === orderId && fresh.remainingAmount === expectedAmount && fresh.depositAmount === payment.depositAmount && fresh.paypalOrderId === payment.paypalOrderId && fresh.paymentProvider === "paypal" && balanceMode(fresh) === balanceMode(payment) && fresh.paypalVaultToken === payment.paypalVaultToken && fresh.paypalVaultPaymentSource === payment.paypalVaultPaymentSource ? fresh : null;
  };
  const reconcile = async (orderId: string): Promise<BalanceCollectResult> => {
    const state = await verifyPayPalOrder(client, orderId, payment.id, expectedAmount, fetchImpl);
    const fresh = await currentClaim(orderId, true);
    if (!fresh) return fail("Payment changed during the attempt. Reconcile PayPal before retrying.");
    if (state.state === "declined") {
      if (fresh.scheduledChargePaymentCronTaskUid === claim) await compareAndSetPaymentState(fresh, { status: "failed", scheduledChargePaymentCronTaskUid: `declined-balance-${attempt}` });
      return fail("PayPal declined the remaining balance. It remains unpaid. Verify again before another manual retry.");
    }
    if (state.state !== "paid" || !state.captureId) return fail("PayPal's outcome is pending or uncertain. The attempt remains blocked; reconcile before retrying.");
    if (!await compareAndSetPaymentState(fresh, { status: "fully_paid", scheduledChargePaymentCronTaskUid: isScheduledPaymentCancelled(fresh) ? fresh.scheduledChargePaymentCronTaskUid : `cancelled-by-charge-${options.now ?? Date.now()}` })) return fail("PayPal confirmed payment but the record changed. Reconcile before retrying.");
    await sendPaymentEmailSafely({ paymentId: payment.id, templateKey: "balance_paid", chargedAmount: expectedAmount, transactionId: state.captureId });
    return { success: true, captureId: state.captureId, amount: expectedAmount / 100 };
  };
  try {
    const previous = await verifyPayPalOrder(client, expectedOrderId, payment.id, expectedAmount, fetchImpl);
    if (previous.state !== "declined") {
      const current = await currentClaim(expectedOrderId, true);
      if (current && previous.state === "paid") await compareAndSetPaymentState(current, { status: "fully_paid", scheduledChargePaymentCronTaskUid: isScheduledPaymentCancelled(current) ? current.scheduledChargePaymentCronTaskUid : `cancelled-by-charge-${options.now ?? Date.now()}` });
      return fail("The previous capture is no longer a confirmed decline. No new charge was attempted; verify PayPal again.");
    }
    const fresh = await currentClaim(expectedOrderId);
    if (!fresh) return fail("Payment changed before retry. No charge was attempted.");
    const source = fresh.paypalVaultPaymentSource === "apple_pay" ? { apple_pay: { vault_id: fresh.paypalVaultToken, stored_credentials: { payment_initiator: "MERCHANT", payment_type: "RECURRING", usage: "SUBSEQUENT" } } } : { card: { vault_id: fresh.paypalVaultToken, stored_credentials: { payment_initiator: "MERCHANT", payment_type: "UNSCHEDULED", usage: "SUBSEQUENT" } } };
    const response = await fetchImpl(`${client.baseUrl}/v2/checkout/orders`, {
      method: "POST", headers: { Authorization: `Bearer ${client.token}`, "Content-Type": "application/json", "PayPal-Request-Id": `retry-balance-${payment.id}-${attempt}`, Prefer: "return=representation" }, signal: AbortSignal.timeout(20000),
      body: JSON.stringify({ intent: "CAPTURE", purchase_units: [{ amount: { currency_code: "USD", value: centsString(expectedAmount) }, description: `MedMethod Direct remaining balance — retry of ${expectedOrderId}`, custom_id: String(payment.id) }], payment_source: source }),
    });
    const order = await safeJson(response);
    // Missing ID / transport / server failures cannot prove no charge occurred.
    if (!response.ok || typeof order?.id !== "string" || !order.id) return fail("PayPal did not return a confirmed order. The attempt remains blocked; reconcile before retrying.");
    const afterCreate = await currentClaim(expectedOrderId, true);
    if (!afterCreate || !await compareAndSetPaymentState(afterCreate, { paypalRemainingOrderId: order.id })) return fail("PayPal returned an order but the record changed. Reconcile before retrying.");
    // CAPTURE-intent create can already collect. Never capture an order twice.
    const native = order.purchase_units?.[0]?.payments?.captures;
    if (order.status === "COMPLETED" || native?.length) return reconcile(order.id);
    if (order.status !== "APPROVED") return fail("PayPal's order is not approved. The attempt remains blocked; reconcile before retrying.");
    if (!await currentClaim(order.id)) return fail("Payment changed before capture. Reconcile before retrying.");
    const captured = await fetchImpl(`${client.baseUrl}/v2/checkout/orders/${encodeURIComponent(order.id)}/capture`, { method: "POST", headers: { Authorization: `Bearer ${client.token}`, "Content-Type": "application/json", "PayPal-Request-Id": `retry-capture-${payment.id}-${attempt}` }, signal: AbortSignal.timeout(20000) });
    // Even an HTTP error can contain an order already captured elsewhere. GET
    // is authoritative; do not issue another financial request in either case.
    await safeJson(captured);
    return reconcile(order.id);
  } catch { return fail("PayPal retry outcome is uncertain. The attempt remains blocked; reconcile before retrying."); }
}
