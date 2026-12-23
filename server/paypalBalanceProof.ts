import type { Payment } from "../drizzle/schema";
import type { PayPalMode } from "./routers/paypal";
import { isCollectionClaimed } from "./scheduledPaymentState";
import { isHomepagePayPalDemoPayment } from "../shared/homepagePayPalDemo";

export type PayPalBalanceOutcome = "paid" | "declined" | "pending" | "unknown" | "not_attempted" | "cancelled";
export type PayPalBalanceFetch = typeof fetch;
export type PayPalProof = {
  paymentId: number; mode: PayPalMode; outcome: PayPalBalanceOutcome;
  depositStatus: "paid" | "unverified"; depositAmount: number; balanceAmount: number;
  outstandingAmount: number; orderId: string | null; captureId: string | null;
  checkedAt: number; attemptedAt: number | null; retryAllowed: boolean; message?: string;
};
type Client = { baseUrl: string; token: string };
type Amount = { currency_code?: string; value?: string };
type Capture = { id?: string; status?: string; amount?: Amount; create_time?: string; update_time?: string; supplementary_data?: { related_ids?: { order_id?: string } } };
type Order = { id?: string; status?: string; create_time?: string; purchase_units?: Array<{ custom_id?: string; amount?: Amount; payments?: { captures?: Capture[] } }> };
export const centsString = (cents: number) => (cents / 100).toFixed(2);
const matchesAmount = (amount: Amount | undefined, cents: number) => Number.isSafeInteger(cents) && cents > 0 && amount?.currency_code === "USD" && amount.value === centsString(cents);
const timestamp = (value?: string) => { const parsed = value ? Date.parse(value) : NaN; return Number.isFinite(parsed) ? parsed : null; };
async function getJson(client: Client, path: string, fetchImpl: PayPalBalanceFetch): Promise<unknown> {
  try {
    const response = await fetchImpl(`${client.baseUrl}${path}`, { headers: { Authorization: `Bearer ${client.token}`, "Content-Type": "application/json" }, signal: AbortSignal.timeout(15000) });
    return response.ok ? await response.json() : null;
  } catch { return null; }
}

/** A failed native-capture GET never falls back to a stale embedded capture. */
export async function verifyPayPalOrder(client: Client, orderId: string, paymentId: number, amount: number, fetchImpl: PayPalBalanceFetch = fetch) {
  const unknown = { state: "unknown" as PayPalBalanceOutcome, captureId: null as string | null, attemptedAt: null as number | null };
  if (!Number.isSafeInteger(amount) || amount <= 0) return unknown;
  const body = await getJson(client, `/v2/checkout/orders/${encodeURIComponent(orderId)}`, fetchImpl);
  if (!body || typeof body !== "object") return unknown;
  const order = body as Order;
  if (order.id !== orderId || order.purchase_units?.length !== 1) return unknown;
  const unit = order.purchase_units[0];
  if (unit.custom_id !== String(paymentId) || !matchesAmount(unit.amount, amount)) return unknown;
  const captures = unit.payments?.captures;
  if (!captures?.length) return { ...unknown, state: order.status === "COMPLETED" ? "unknown" as const : "pending" as const, attemptedAt: timestamp(order.create_time) };
  if (captures.length !== 1 || typeof captures[0].id !== "string" || !captures[0].id || !matchesAmount(captures[0].amount, amount)) return unknown;
  const captureId = captures[0].id;
  const nativeBody = await getJson(client, `/v2/payments/captures/${encodeURIComponent(captureId)}`, fetchImpl);
  if (!nativeBody || typeof nativeBody !== "object") return { ...unknown, captureId };
  const native = nativeBody as Capture;
  if (native.id !== captureId || !matchesAmount(native.amount, amount) || (native.supplementary_data?.related_ids?.order_id && native.supplementary_data.related_ids.order_id !== orderId)) return { ...unknown, captureId };
  const attemptedAt = timestamp(native.create_time) ?? timestamp(captures[0].create_time) ?? timestamp(order.create_time);
  const state: PayPalBalanceOutcome = native.status === "COMPLETED" && order.status === "COMPLETED" ? "paid" : native.status === "DECLINED" ? "declined" : native.status === "PENDING" ? "pending" : "unknown";
  return { state, captureId, attemptedAt };
}

export async function verifyPayPalBalance(payment: Payment, client: Client | null, options: { now?: number; fetchImpl?: PayPalBalanceFetch } = {}): Promise<PayPalProof> {
  const mode = (payment.paypalMode ?? "sandbox") as PayPalMode;
  const base = { paymentId: payment.id, mode, depositAmount: payment.depositAmount, balanceAmount: payment.remainingAmount, outstandingAmount: Math.max(0, payment.remainingAmount), checkedAt: options.now ?? Date.now(), attemptedAt: null, orderId: payment.paypalRemainingOrderId ?? null, captureId: null, retryAllowed: false };
  if (payment.paymentProvider !== "paypal" || isHomepagePayPalDemoPayment(payment) || !["sandbox", "live"].includes(mode) || !Number.isSafeInteger(payment.remainingAmount) || payment.remainingAmount <= 0)
    return { ...base, outcome: "unknown", depositStatus: "unverified", message: "This record is not eligible for PayPal balance collection." };
  if (payment.scheduledChargePaymentCronTaskUid?.startsWith("cancelled-by-admin-"))
    return { ...base, outcome: "cancelled", depositStatus: "unverified", message: "Future collection is cancelled." };
  const expectedBase = mode === "live" ? "https://api-m.paypal.com" : "https://api-m.sandbox.paypal.com";
  if (!client || client.baseUrl !== expectedBase) return { ...base, outcome: "unknown", depositStatus: "unverified", message: "PayPal verification is unavailable for this payment's environment." };
  const fetchImpl = options.fetchImpl ?? fetch;
  const deposit = payment.paypalOrderId ? await verifyPayPalOrder(client, payment.paypalOrderId, payment.id, payment.depositAmount, fetchImpl) : null;
  const depositStatus = deposit?.state === "paid" ? "paid" as const : "unverified" as const;
  if (!payment.paypalRemainingOrderId) return { ...base, outcome: "not_attempted", depositStatus };
  const balance = await verifyPayPalOrder(client, payment.paypalRemainingOrderId, payment.id, payment.remainingAmount, fetchImpl);
  const retryAllowed = balance.state === "declined" && depositStatus === "paid" && !!payment.paypalVaultToken && !isCollectionClaimed(payment) && !payment.scheduledChargePaymentCronTaskUid?.startsWith("scheduling-balance-") && ["fully_paid", "deposit_paid", "failed"].includes(payment.status);
  return { ...base, outcome: balance.state, depositStatus, outstandingAmount: balance.state === "paid" ? 0 : base.outstandingAmount, captureId: balance.captureId, attemptedAt: balance.attemptedAt, retryAllowed,
    message: balance.state === "declined" ? "PayPal declined the balance; it remains unpaid." : balance.state === "paid" ? undefined : "The balance is not confirmed paid. Reconcile PayPal before any further charge." };
}
