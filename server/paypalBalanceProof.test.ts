import { describe, expect, it, vi } from "vitest";
import type { Payment } from "../drizzle/schema";
import { verifyPayPalBalance } from "./paypalBalanceProof";

// Synthetic QA record only: 4830008 is not a production lookup. Every GET is injected.
const client = { baseUrl: "https://api-m.sandbox.paypal.com", token: "mock-token" };
const now = 1_900_000_000_000;
function payment(overrides: Partial<Payment> = {}): Payment {
  return { id: 4830008, paymentProvider: "paypal", status: "deposit_paid", paypalMode: "sandbox",
    depositAmount: 5000, remainingAmount: 9900, paypalOrderId: "DEPOSIT", paypalRemainingOrderId: "BALANCE",
    paypalVaultToken: "VAULT-MOCK", scheduledChargePaymentCronTaskUid: "balance-sweep-qa", updatedAt: new Date(now - 1000), ...overrides } as Payment;
}
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
function order(id: string, amount: string, status = "COMPLETED", captureStatus = "COMPLETED") {
  return { id, status, purchase_units: [{ custom_id: "4830008", amount: { currency_code: "USD", value: amount },
    payments: { captures: [{ id: `${id}-NATIVE`, status: captureStatus, amount: { currency_code: "USD", value: amount } }] } }] };
}
function provider(options: { balance?: any; native?: any; deposit?: any; balanceHttp?: number; nativeHttp?: number; throwNative?: boolean } = {}) {
  const deposit = options.deposit ?? order("DEPOSIT", "50.00");
  const balance = options.balance ?? order("BALANCE", "99.00", "COMPLETED", "DECLINED");
  return vi.fn(async (url: string, init?: RequestInit) => {
    expect(init?.method ?? "GET").toBe("GET");
    expect(init?.headers).toMatchObject({ Authorization: "Bearer mock-token" });
    if (url === `${client.baseUrl}/v2/checkout/orders/DEPOSIT`) return json(deposit);
    if (url === `${client.baseUrl}/v2/payments/captures/DEPOSIT-NATIVE`) return json(deposit.purchase_units[0].payments.captures[0]);
    if (url === `${client.baseUrl}/v2/checkout/orders/BALANCE`) return json(balance, options.balanceHttp);
    if (url === `${client.baseUrl}/v2/payments/captures/BALANCE-NATIVE`) {
      if (options.throwNative) throw new Error("mock timeout");
      return json(options.native ?? balance.purchase_units[0].payments.captures[0], options.nativeHttp);
    }
    throw new Error(`Unexpected mocked GET: ${url}`);
  });
}
const verify = (row: Payment, fetchImpl: ReturnType<typeof provider>) => verifyPayPalBalance(row, client, { now, fetchImpl: fetchImpl as typeof fetch });

describe("PayPal balance proof from actual domain helper", () => {
  it("top-level COMPLETED plus native DECLINED is unpaid and explicitly retryable", async () => {
    const fetchImpl = provider();
    await expect(verify(payment(), fetchImpl)).resolves.toMatchObject({ outcome: "declined", depositStatus: "paid", retryAllowed: true,
      paymentId: 4830008, outstandingAmount: 9900, balanceAmount: 9900, captureId: "BALANCE-NATIVE", checkedAt: now });
    expect(fetchImpl).toHaveBeenCalledTimes(4);
  });
  it("legacy false fully_paid remains read-only and uses actual provider decline, not local status", async () => {
    const row = payment({ status: "fully_paid", scheduledChargePaymentCronTaskUid: "cancelled-by-charge-legacy" });
    const snapshot = structuredClone(row);
    await expect(verify(row, provider())).resolves.toMatchObject({ outcome: "declined", depositStatus: "paid", retryAllowed: true, outstandingAmount: 9900 });
    expect(row).toEqual(snapshot);
  });
  it("only matching native COMPLETED evidence is paid and never retryable", async () => {
    await expect(verify(payment(), provider({ balance: order("BALANCE", "99.00") }))).resolves.toMatchObject({ outcome: "paid", retryAllowed: false, captureId: "BALANCE-NATIVE" });
  });
  it("native capture GET overrides embedded COMPLETED with authoritative DECLINED", async () => {
    await expect(verify(payment(), provider({ balance: order("BALANCE", "99.00"), native: { id: "BALANCE-NATIVE", status: "DECLINED", amount: { currency_code: "USD", value: "99.00" } } })))
      .resolves.toMatchObject({ outcome: "declined", retryAllowed: true });
  });
  it.each(["PENDING", "REFUNDED", "PARTIALLY_REFUNDED", "UNKNOWN"])("native %s cannot count as payment or enable retry", async (status) => {
    const result = await verify(payment(), provider({ balance: order("BALANCE", "99.00", "COMPLETED", status) }));
    expect(result.outcome).not.toBe("paid"); expect(result.retryAllowed).toBe(false);
  });
  it.each([
    ["wrong order", (o: any) => { o.id = "OTHER"; }],
    ["wrong custom ID", (o: any) => { o.purchase_units[0].custom_id = "4830009"; }],
    ["wrong unit amount", (o: any) => { o.purchase_units[0].amount.value = "149.00"; }],
    ["non-USD unit", (o: any) => { o.purchase_units[0].amount.currency_code = "EUR"; }],
    ["missing units", (o: any) => { delete o.purchase_units; }],
    ["multiple units", (o: any) => { o.purchase_units.push(structuredClone(o.purchase_units[0])); }],
    ["missing captures", (o: any) => { delete o.purchase_units[0].payments; }],
    ["multiple captures", (o: any) => { o.purchase_units[0].payments.captures.push(structuredClone(o.purchase_units[0].payments.captures[0])); }],
    ["missing native ID", (o: any) => { delete o.purchase_units[0].payments.captures[0].id; }],
  ] as const)("%s fails closed", async (_name, change) => {
    const balance = order("BALANCE", "99.00"); change(balance);
    const result = await verify(payment(), provider({ balance }));
    expect(result.outcome).toBe("unknown"); expect(result.retryAllowed).toBe(false);
  });
  it.each([
    { id: "OTHER-NATIVE", status: "COMPLETED", amount: { currency_code: "USD", value: "99.00" } },
    { id: "BALANCE-NATIVE", status: "COMPLETED", amount: { currency_code: "EUR", value: "99.00" } },
    { id: "BALANCE-NATIVE", status: "COMPLETED", amount: { currency_code: "USD", value: "149.00" } },
  ])("native identity/currency/amount mismatch fails closed: %j", async (native) => {
    await expect(verify(payment(), provider({ native }))).resolves.toMatchObject({ outcome: "unknown", retryAllowed: false });
  });
  it("unverified deposit never authorizes retry", async () => {
    await expect(verify(payment(), provider({ deposit: order("DEPOSIT", "50.00", "COMPLETED", "DECLINED") }))).resolves.toMatchObject({ outcome: "declined", depositStatus: "unverified", retryAllowed: false });
  });
  it.each(["cancelled-by-admin-1", "cancelled-by-admin-pending-1", "cancelled-by-admin-rescheduling-1"])("%s blocks proof retry without provider calls", async (marker) => {
    const fetchImpl = provider();
    await expect(verify(payment({ scheduledChargePaymentCronTaskUid: marker }), fetchImpl)).resolves.toMatchObject({ outcome: "cancelled", retryAllowed: false });
    expect(fetchImpl).not.toHaveBeenCalled();
  });
  it.each(["sandbox", "live"] as const)("retains recorded %s mode", async (paypalMode) => {
    await expect(verify(payment({ paypalMode }), provider())).resolves.toMatchObject({ mode: paypalMode });
  });
  it("no linked balance is not attempted; unavailable client is never retryable", async () => {
    await expect(verify(payment({ paypalRemainingOrderId: null }), provider())).resolves.toMatchObject({ outcome: "not_attempted", retryAllowed: false });
    await expect(verifyPayPalBalance(payment(), null, { now })).resolves.toMatchObject({ outcome: "unknown", retryAllowed: false });
  });
  it.each([0, -1, 1.5, Number.MAX_SAFE_INTEGER + 1])("invalid stored cents %s fail closed without GET", async (remainingAmount) => {
    const fetchImpl = provider(); await expect(verify(payment({ remainingAmount }), fetchImpl)).resolves.toMatchObject({ outcome: "unknown", retryAllowed: false }); expect(fetchImpl).not.toHaveBeenCalled();
  });
  it.each(["FAILED", "DENIED"])("native %s is unknown, not a retryable decline", async (status) => {
    await expect(verify(payment(), provider({ balance: order("BALANCE", "99.00", "COMPLETED", status) }))).resolves.toMatchObject({ outcome: "unknown", retryAllowed: false });
  });
  it("failed order GET stays unknown", async () => {
    await expect(verify(payment(), provider({ balanceHttp: 503 }))).resolves.toMatchObject({ outcome: "unknown", retryAllowed: false });
  });
  // Safety regressions deliberately assert fail-closed behavior, not current unsafe fallback behavior.
  it.each([{ nativeHttp: 503 }, { throwNative: true }])("unavailable native GET cannot fall back to embedded paid evidence: %j", async (options) => {
    await expect(verify(payment(), provider({ ...options, balance: order("BALANCE", "99.00") }))).resolves.toMatchObject({ outcome: "unknown", retryAllowed: false });
  });
  it("missing provider order ID is not identity proof", async () => {
    const balance: any = order("BALANCE", "99.00"); delete balance.id;
    await expect(verify(payment(), provider({ balance }))).resolves.toMatchObject({ outcome: "unknown", retryAllowed: false });
  });
  it.each(["collecting-balance-qa", "scheduling-balance-qa"])("%s must never advertise retry eligibility", async (marker) => {
    await expect(verify(payment({ scheduledChargePaymentCronTaskUid: marker }), provider())).resolves.toMatchObject({ retryAllowed: false });
  });
});
