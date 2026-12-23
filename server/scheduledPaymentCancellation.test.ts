import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Payment } from "../drizzle/schema";

// DB, SDK, cron, mail and network boundaries are mocked before any backend import.
// No test invokes runSweep or connects to a database/provider.
const mocks = vi.hoisted(() => ({
  rows: new Map<number, any>(),
  getPaymentById: vi.fn(), getAllPayments: vi.fn(), compareAndSetPaymentState: vi.fn(), updatePayment: vi.fn(),
  getStripeSettings: vi.fn(), getPaypalSettings: vi.fn(),
  stripeConstructor: vi.fn(), retrieve: vi.fn(), cancel: vi.fn(), create: vi.fn(), confirm: vi.fn(), list: vi.fn(),
  mail: vi.fn(), heartbeat: vi.fn(), getDb: vi.fn(), fetch: vi.fn(),
}));
vi.mock("./db", () => ({
  getPaymentById: mocks.getPaymentById, getAllPayments: mocks.getAllPayments,
  compareAndSetPaymentState: mocks.compareAndSetPaymentState, updatePayment: mocks.updatePayment,
  getStripeSettings: mocks.getStripeSettings, getPaypalSettings: mocks.getPaypalSettings,
  createPayment: vi.fn(), upsertStripeSettings: vi.fn(), upsertPaypalSettings: vi.fn(), getDb: mocks.getDb,
}));
vi.mock("stripe", () => {
  class StripeCardError extends Error {}
  const Stripe = Object.assign(function (key: string) {
    mocks.stripeConstructor(key);
    return { paymentIntents: { retrieve: mocks.retrieve, cancel: mocks.cancel, create: mocks.create, confirm: mocks.confirm }, paymentMethods: { list: mocks.list } };
  }, { errors: { StripeCardError } });
  return { default: Stripe };
});
vi.mock("./emailService", () => ({ sendPaymentEmailSafely: mocks.mail }));
vi.mock("./_core/heartbeat", () => ({ createHeartbeatJob: mocks.heartbeat, listHeartbeatJobs: mocks.heartbeat }));
vi.mock("./_core/sdk", () => ({ sdk: { authenticateRequest: vi.fn() } }));

import { stripeRouter } from "./routers/stripe";
import { chargePayPalVault, paypalRouter } from "./routers/paypal";
import { cancelScheduledPayment, collectStripeBalance, schedulePaymentBalance } from "./scheduledPaymentOperations";
import { ADMIN_CANCELLED_PREFIX, ADMIN_CANCEL_PENDING_PREFIX, COLLECTION_CLAIM_PREFIX, assertRemainingCollectionAllowed } from "./scheduledPaymentState";
import { collectDuePayment } from "./scheduledChargeHandler";
import { ghlBookingWebhookHandler } from "./ghlWebhookHandler";
import { readFileSync } from "node:fs";

const adminContext = { req: { headers: {} }, res: {}, user: { role: "admin" } } as never;
const stripeAdmin = stripeRouter.createCaller(adminContext);
const paypalAdmin = paypalRouter.createCaller(adminContext);
const publicStripe = stripeRouter.createCaller({ req: { headers: {} }, res: {}, user: null } as never);
const publicPaypal = paypalRouter.createCaller({ req: { headers: {} }, res: {}, user: null } as never);
const future = () => Date.now() + 7 * 24 * 60 * 60 * 1000;
function put(overrides: Partial<Payment> = {}) {
  const row = {
    id: 42, patientName: "QA Fixture", patientEmail: "qa@example.invalid", patientPhone: null,
    paymentProvider: "stripe", status: "deposit_paid", stripeMode: "test", paypalMode: "sandbox",
    depositAmount: 5000, remainingAmount: 9900, consultationTotalAmount: 14900, referralCreditAmount: 5000,
    appointmentDate: future(), stripeCustomerId: "cus_mock", stripePaymentMethodId: "pm_mock",
    depositPaymentIntentId: "pi_deposit", scheduledChargePaymentIntentId: "pi_balance",
    scheduledChargePaymentCronTaskUid: "old-cron", paypalOrderId: "ORDER-DEPOSIT",
    paypalVaultToken: "VAULT-MOCK", paypalVaultPaymentSource: "card", paypalRemainingOrderId: null,
    createdAt: new Date(), updatedAt: new Date(), ...overrides,
  } as Payment;
  mocks.rows.set(row.id, row);
  return structuredClone(row);
}
const row = () => mocks.rows.get(42) as Payment;
function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => { resolve = done; });
  return { promise, resolve };
}
async function waitFor(call: () => boolean) {
  for (let attempt = 0; attempt < 30 && !call(); attempt++) await Promise.resolve();
  expect(call()).toBe(true);
}
const json = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status });

function paypalCompletedOrder(id = "ORDER-BALANCE", amount = "99.00") {
  return { id, status: "COMPLETED", purchase_units: [{ custom_id: "42", amount: { currency_code: "USD", value: amount },
    payments: { captures: [{ id: `${id}-NATIVE`, status: "COMPLETED", amount: { currency_code: "USD", value: amount } }] } }] };
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.rows.clear();
  mocks.getDb.mockImplementation(() => { throw new Error("Live DB forbidden in these tests"); });
  mocks.getPaymentById.mockImplementation(async (id: number) => structuredClone(mocks.rows.get(id) ?? null));
  mocks.getAllPayments.mockImplementation(async () => structuredClone([...mocks.rows.values()]));
  mocks.compareAndSetPaymentState.mockImplementation(async (expected: Payment, data: Partial<Payment>) => {
    const current = mocks.rows.get(expected.id);
    const fields = ["status", "remainingAmount", "scheduledChargePaymentCronTaskUid", "scheduledChargePaymentIntentId", "appointmentDate"] as const;
    if (!current || fields.some((field) => (current[field] ?? null) !== (expected[field] ?? null))) return false;
    mocks.rows.set(expected.id, { ...current, ...data });
    return true;
  });
  mocks.getStripeSettings.mockResolvedValue({ mode: "live", testSecretKey: "mock-test-key", liveSecretKey: "mock-live-key" });
  mocks.getPaypalSettings.mockResolvedValue({ mode: "live", sandboxClientId: "mock-sandbox", sandboxClientSecret: "mock-secret", liveClientId: "mock-live", liveClientSecret: "mock-secret" });
  mocks.retrieve.mockImplementation(async (id: string) => ({ id, amount: 9900, status: "requires_confirmation", payment_method: "pm_mock" }));
  mocks.cancel.mockImplementation(async (id: string) => ({ id, status: "canceled" }));
  mocks.create.mockResolvedValue({ id: "pi_new_balance", status: "requires_confirmation" });
  mocks.confirm.mockResolvedValue({ id: "pi_balance", status: "succeeded" });
  mocks.list.mockResolvedValue({ data: [{ id: "pm_recovered" }] });
  mocks.fetch.mockImplementation(async (url: string) => {
    if (url.endsWith("/v1/oauth2/token")) return json({ access_token: "mock-token" });
    if (url.endsWith("/v2/checkout/orders")) return json(paypalCompletedOrder(), 201);
    if (url.endsWith("/v2/checkout/orders/ORDER-DEPOSIT")) return json(paypalCompletedOrder("ORDER-DEPOSIT", "50.00"));
    if (url.endsWith("/v2/payments/captures/ORDER-DEPOSIT-NATIVE")) return json(paypalCompletedOrder("ORDER-DEPOSIT", "50.00").purchase_units[0].payments.captures[0]);
    if (url.endsWith("/v2/checkout/orders/ORDER-BALANCE")) return json(paypalCompletedOrder());
    if (url.endsWith("/v2/payments/captures/ORDER-BALANCE-NATIVE")) return json(paypalCompletedOrder().purchase_units[0].payments.captures[0]);
    throw new Error(`Unconfigured mocked network request: ${url}`);
  });
  vi.stubGlobal("fetch", mocks.fetch);
});
afterEach(() => { vi.unstubAllGlobals(); });

describe("admin cancellation contract", () => {
  it("is admin-only for cancellation and rescheduling", async () => {
    put();
    await expect(publicStripe.cancelScheduledPayment({ paymentId: 42 })).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(publicStripe.rescheduleCancelledPayment({ paymentId: 42, appointmentDate: future() })).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect(mocks.compareAndSetPaymentState).not.toHaveBeenCalled();
    expect(mocks.retrieve).not.toHaveBeenCalled();
  });
  it("rejects invalid ids at the boundary and a missing payment", async () => {
    await expect(stripeAdmin.cancelScheduledPayment({ paymentId: -1 })).rejects.toMatchObject({ code: "BAD_REQUEST" });
    await expect(stripeAdmin.cancelScheduledPayment({ paymentId: 42 })).rejects.toMatchObject({ code: "NOT_FOUND" });
  });
  it("cancels only the scheduled Stripe balance intent, in the record's mode, durably before provider work", async () => {
    const original = put();
    mocks.retrieve.mockImplementation(async (id: string) => {
      expect(row().scheduledChargePaymentCronTaskUid).toMatch(/^cancelled-by-admin-pending-/);
      return { id, status: "requires_confirmation" };
    });
    await expect(stripeAdmin.cancelScheduledPayment({ paymentId: 42 })).resolves.toEqual({ success: true });
    expect(mocks.stripeConstructor).toHaveBeenCalledWith("mock-test-key");
    expect(mocks.cancel).toHaveBeenCalledTimes(1);
    expect(mocks.cancel).toHaveBeenCalledWith("pi_balance");
    expect(row()).toMatchObject({ status: original.status, depositAmount: original.depositAmount, remainingAmount: 9900, appointmentDate: original.appointmentDate, depositPaymentIntentId: "pi_deposit" });
    expect(row().scheduledChargePaymentCronTaskUid).toMatch(/^cancelled-by-admin-\d+$/);
    expect(row().scheduledChargePaymentCronTaskUid!.length).toBeLessThanOrEqual(65);
    expect(mocks.mail).not.toHaveBeenCalled();
    expect(mocks.heartbeat).not.toHaveBeenCalled();
  });
  it("is idempotent after verified cancellation without contacting a provider", async () => {
    put({ scheduledChargePaymentCronTaskUid: "cancelled-by-admin-123" });
    await expect(stripeAdmin.cancelScheduledPayment({ paymentId: 42 })).resolves.toEqual({ success: true, alreadyCancelled: true });
    expect(mocks.retrieve).not.toHaveBeenCalled();
    expect(mocks.compareAndSetPaymentState).not.toHaveBeenCalled();
  });
  it.each(["deposit_paid", "failed"] as const)("cancels PayPal %s balance even with no cron UID; never creates/refunds an order", async (status) => {
    const original = put({ paymentProvider: "paypal", status, scheduledChargePaymentCronTaskUid: null, scheduledChargePaymentIntentId: null });
    await expect(stripeAdmin.cancelScheduledPayment({ paymentId: 42 })).resolves.toEqual({ success: true });
    expect(row()).toMatchObject({ status, depositAmount: 5000, remainingAmount: 9900, appointmentDate: original.appointmentDate });
    expect(mocks.fetch).not.toHaveBeenCalled();
    expect(mocks.retrieve).not.toHaveBeenCalled();
  });
  it("cancels an unscheduled positive balance without any provider call", async () => {
    put({ scheduledChargePaymentIntentId: null, scheduledChargePaymentCronTaskUid: null, appointmentDate: null });
    await expect(cancelScheduledPayment(42)).resolves.toEqual({ success: true });
    expect(mocks.retrieve).not.toHaveBeenCalled();
  });
  it.each([{ status: "fully_paid" }, { scheduledChargePaymentCronTaskUid: "cancelled-by-charge-123" }])("refuses paid-in-full/paid sentinel without conflating it with admin cancellation", async (override) => {
    put(override as Partial<Payment>);
    await expect(cancelScheduledPayment(42)).rejects.toMatchObject({ code: "CONFLICT" });
    expect(mocks.compareAndSetPaymentState).not.toHaveBeenCalled();
    expect(mocks.cancel).not.toHaveBeenCalled();
  });
  it.each([{ remainingAmount: 0 }, { status: "pending" }])("refuses a zero balance or unpaid deposit", async (override) => {
    put(override as Partial<Payment>);
    await expect(cancelScheduledPayment(42)).rejects.toMatchObject({ code: "PRECONDITION_FAILED" });
    expect(mocks.compareAndSetPaymentState).not.toHaveBeenCalled();
  });
  it("never cancels a scheduled intent that equals the deposit intent", async () => {
    put({ scheduledChargePaymentIntentId: "pi_deposit" });
    await expect(cancelScheduledPayment(42)).rejects.toMatchObject({ code: "CONFLICT" });
    expect(mocks.cancel).not.toHaveBeenCalled();
    expect(row().scheduledChargePaymentCronTaskUid).toMatch(/^cancelled-by-admin-pending-/);
  });
  it.each(["processing", "succeeded", "requires_capture"])("reports an honest Stripe %s conflict and preserves cancellation", async (status) => {
    put();
    mocks.retrieve.mockResolvedValue({ id: "pi_balance", status });
    await expect(cancelScheduledPayment(42)).rejects.toMatchObject({ code: "CONFLICT" });
    expect(row().status).toBe("deposit_paid");
    expect(row().scheduledChargePaymentCronTaskUid).toMatch(/^cancelled-by-admin-pending-/);
    expect(mocks.cancel).not.toHaveBeenCalled();
    await expect(stripeAdmin.rescheduleCancelledPayment({ paymentId: 42, appointmentDate: future() })).rejects.toMatchObject({ code: "CONFLICT" });
  });
  it("retains cancellation on unknown provider failure; repeated pending cancellation verifies rather than claiming idempotent success", async () => {
    put();
    mocks.cancel.mockRejectedValueOnce(new Error("mock network timeout"));
    await expect(cancelScheduledPayment(42)).rejects.toMatchObject({ code: "CONFLICT" });
    expect(row().scheduledChargePaymentCronTaskUid).toMatch(/^cancelled-by-admin-pending-/);
    await expect(cancelScheduledPayment(42)).resolves.toEqual({ success: true });
    expect(mocks.cancel).toHaveBeenCalledTimes(2);
  });
  it("accepts provider already-canceled, but not an unconfirmed cancel response", async () => {
    put();
    mocks.retrieve.mockResolvedValueOnce({ id: "pi_balance", status: "canceled" });
    await expect(cancelScheduledPayment(42)).resolves.toEqual({ success: true });
    expect(mocks.cancel).not.toHaveBeenCalled();
    put();
    mocks.cancel.mockResolvedValueOnce({ id: "pi_balance", status: "processing" });
    await expect(cancelScheduledPayment(42)).rejects.toMatchObject({ code: "CONFLICT" });
    expect(row().scheduledChargePaymentCronTaskUid).toMatch(/^cancelled-by-admin-pending-/);
  });
  it("does not call a provider if the cancellation CAS loses", async () => {
    put();
    mocks.compareAndSetPaymentState.mockResolvedValueOnce(false);
    await expect(cancelScheduledPayment(42)).rejects.toMatchObject({ code: "CONFLICT" });
    expect(mocks.retrieve).not.toHaveBeenCalled();
  });
});

describe("explicit admin rescheduling", () => {
  it("creates an unconfirmed $99 Stripe intent and only then replaces cancellation", async () => {
    put({ status: "failed", scheduledChargePaymentCronTaskUid: "cancelled-by-admin-123" });
    const date = future();
    mocks.create.mockImplementation(async () => {
      expect(row().scheduledChargePaymentCronTaskUid).toMatch(/^cancelled-by-admin-rescheduling-/);
      return { id: "pi_new_balance", status: "requires_confirmation" };
    });
    await expect(stripeAdmin.rescheduleCancelledPayment({ paymentId: 42, appointmentDate: date })).resolves.toMatchObject({ success: true, remainingAmount: 9900, scheduledPaymentIntentId: "pi_new_balance" });
    expect(mocks.create).toHaveBeenCalledWith(expect.objectContaining({ amount: 9900, confirm: false }), expect.any(Object));
    expect(mocks.confirm).not.toHaveBeenCalled();
    expect(row()).toMatchObject({ status: "deposit_paid", remainingAmount: 9900, depositAmount: 5000, appointmentDate: date, scheduledChargePaymentIntentId: "pi_new_balance" });
    expect(row().scheduledChargePaymentCronTaskUid).toMatch(/^balance-sweep-/);
  });
  it("reschedules PayPal with its sweep marker without creating any order or charging", async () => {
    put({ paymentProvider: "paypal", scheduledChargePaymentIntentId: null, scheduledChargePaymentCronTaskUid: "cancelled-by-admin-123" });
    const date = future();
    await expect(stripeAdmin.rescheduleCancelledPayment({ paymentId: 42, appointmentDate: date })).resolves.toMatchObject({ success: true, remainingAmount: 9900 });
    expect(row().appointmentDate).toBe(date);
    expect(row().scheduledChargePaymentCronTaskUid).toMatch(/^balance-sweep-/);
    expect(mocks.fetch).not.toHaveBeenCalled();
    expect(mocks.create).not.toHaveBeenCalled();
  });
  it.each(["cancelled-by-admin-pending-123", "cancelled-by-admin-rescheduling-123", "cancelled-by-charge-123", "old-cron"])("refuses unsafe rescheduling of %s", async (marker) => {
    put({ scheduledChargePaymentCronTaskUid: marker });
    await expect(stripeAdmin.rescheduleCancelledPayment({ paymentId: 42, appointmentDate: future() })).rejects.toMatchObject({ code: "CONFLICT" });
    expect(mocks.create).not.toHaveBeenCalled();
  });
  it("refuses past dates and keeps the cancellation", async () => {
    put({ scheduledChargePaymentCronTaskUid: "cancelled-by-admin-123" });
    await expect(schedulePaymentBalance(42, Date.now() - 1, true)).rejects.toMatchObject({ code: "BAD_REQUEST" });
    expect(row().scheduledChargePaymentCronTaskUid).toBe("cancelled-by-admin-123");
  });
  it("restores the original cancelled marker if provider preparation fails", async () => {
    const original = put({ scheduledChargePaymentCronTaskUid: "cancelled-by-admin-123" });
    mocks.create.mockRejectedValueOnce(new Error("mock provider unavailable"));
    await expect(schedulePaymentBalance(42, future(), true)).rejects.toThrow("mock provider unavailable");
    expect(row()).toEqual(original);
  });
  it("a concurrent cancellation beats admin rescheduling and an unconfirmed orphan is cleaned up", async () => {
    put({ scheduledChargePaymentCronTaskUid: "cancelled-by-admin-123" });
    const create = deferred<any>();
    mocks.create.mockReturnValueOnce(create.promise);
    const scheduling = schedulePaymentBalance(42, future(), true);
    const rejected = expect(scheduling).rejects.toMatchObject({ code: "CONFLICT" });
    await waitFor(() => mocks.create.mock.calls.length === 1);
    await expect(cancelScheduledPayment(42)).resolves.toEqual({ success: true });
    create.resolve({ id: "pi_new_balance", status: "requires_confirmation" });
    await rejected;
    expect(row().scheduledChargePaymentCronTaskUid).toMatch(/^cancelled-by-admin-\d+$/);
    expect(row().scheduledChargePaymentIntentId).toBe("pi_balance");
    expect(mocks.cancel).toHaveBeenCalledWith("pi_new_balance");
  });
});

describe("all collection and public scheduling paths respect cancellation", () => {
  it.each(["stripe", "paypal"] as const)("blocks both manual and public %s paths without provider/DB writes", async (provider) => {
    put({ paymentProvider: provider, scheduledChargePaymentCronTaskUid: "cancelled-by-admin-123", appointmentDate: null });
    const caller = provider === "stripe" ? stripeAdmin : paypalAdmin;
    const publicCaller = provider === "stripe" ? publicStripe : publicPaypal;
    await expect(caller.chargeNow({ paymentId: 42 })).rejects.toMatchObject({ code: "CONFLICT" });
    await expect(publicCaller.scheduleRemainingCharge({ paymentId: 42, appointmentDate: future() })).rejects.toMatchObject({ code: "CONFLICT" });
    expect(mocks.create).not.toHaveBeenCalled();
    expect(mocks.fetch).not.toHaveBeenCalled();
    expect(mocks.compareAndSetPaymentState).not.toHaveBeenCalled();
    expect(mocks.updatePayment).not.toHaveBeenCalled();
  });
  it("chargePayPalVault rejects cancellation before OAuth or order creation", async () => {
    put({ paymentProvider: "paypal", scheduledChargePaymentCronTaskUid: "cancelled-by-admin-123" });
    await expect(chargePayPalVault(42, "VAULT-MOCK", "sandbox")).resolves.toMatchObject({ success: false, error: expect.stringContaining("cancelled") });
    expect(mocks.fetch).not.toHaveBeenCalled();
  });
  it.each(["stripe", "paypal"] as const)("retryFailed excludes cancelled %s records without resetting status", async (provider) => {
    put({ paymentProvider: provider, status: "failed", scheduledChargePaymentCronTaskUid: "cancelled-by-admin-123" });
    const result = await (provider === "stripe" ? stripeAdmin : paypalAdmin).retryFailed();
    expect(result.attempted).toBe(0);
    expect(row().status).toBe("failed");
    expect(mocks.fetch).not.toHaveBeenCalled();
    expect(mocks.confirm).not.toHaveBeenCalled();
    expect(mocks.updatePayment).not.toHaveBeenCalled();
  });
  it.each(["stripe", "paypal"] as const)("the per-payment sweep worker rejects fresh cancelled %s state", async (provider) => {
    put({ paymentProvider: provider, appointmentDate: 1, scheduledChargePaymentCronTaskUid: "cancelled-by-admin-123" });
    const result = await collectDuePayment(42, Date.now());
    expect(result.status).toBe("blocked_or_failed");
    expect(result.error).toContain("cancelled");
    expect(mocks.fetch).not.toHaveBeenCalled();
    expect(mocks.confirm).not.toHaveBeenCalled();
    expect(mocks.getDb).not.toHaveBeenCalled();
  });
  it("GHL skips cancelled unscheduled records and makes no scheduling call", async () => {
    put({ appointmentDate: null, scheduledChargePaymentCronTaskUid: "cancelled-by-admin-123" });
    const res = { status: vi.fn().mockReturnThis(), json: vi.fn() };
    await ghlBookingWebhookHandler({ body: { email: "qa@example.invalid", startTime: "2030-01-03T12:00:00Z" } } as never, res as never);
    expect(res.json).toHaveBeenCalledWith({ ok: true, skipped: "no_matching_payment" });
    expect(mocks.create).not.toHaveBeenCalled();
    expect(mocks.compareAndSetPaymentState).not.toHaveBeenCalled();
  });
  it("late GHL matching snapshot cannot reactivate freshly cancelled state", async () => {
    const stale = put({ appointmentDate: null });
    mocks.getAllPayments.mockResolvedValue([stale]);
    mocks.rows.set(42, { ...row(), scheduledChargePaymentCronTaskUid: "cancelled-by-admin-123" });
    const res = { status: vi.fn().mockReturnThis(), json: vi.fn() };
    await ghlBookingWebhookHandler({ body: { email: "qa@example.invalid", startTime: "2030-01-03T12:00:00Z" } } as never, res as never);
    expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ ok: false }));
    expect(row().scheduledChargePaymentCronTaskUid).toBe("cancelled-by-admin-123");
    expect(mocks.create).not.toHaveBeenCalled();
  });
  it("both legacy HTTP and hourly endpoints use the same cancellation-filtered worker (source check; no runSweep invocation)", () => {
    const core = readFileSync(new URL("./_core/index.ts", import.meta.url), "utf8");
    const sweep = readFileSync(new URL("./scheduledChargeHandler.ts", import.meta.url), "utf8");
    expect(core).toContain('app.post("/api/scheduled/charge-remaining", chargeRemainingHandler)');
    expect(core).toContain('app.post("/api/scheduled/sweep-due-charges", chargeRemainingHandler)');
    expect(sweep).toContain('notLike(payments.scheduledChargePaymentCronTaskUid, "cancelled-%")');
    expect(sweep).toContain("collectDuePayment(payment.id, todayEndMs)");
    expect(mocks.getDb).not.toHaveBeenCalled();
  });
});

describe("provider requests and cancellation races", () => {
  it("Stripe manual collection reuses the balance PI, $99 and record mode, never the deposit", async () => {
    put();
    await expect(stripeAdmin.chargeNow({ paymentId: 42 })).resolves.toMatchObject({ success: true, amount: 99 });
    expect(mocks.confirm).toHaveBeenCalledWith("pi_balance", expect.objectContaining({ off_session: true }), expect.any(Object));
    expect(mocks.create).not.toHaveBeenCalled();
    expect(mocks.stripeConstructor).toHaveBeenCalledWith("mock-test-key");
    expect(row().status).toBe("fully_paid");
    expect(row().scheduledChargePaymentCronTaskUid).toMatch(/^cancelled-by-charge-/);
  });
  it("PayPal uses persisted $99, sandbox mode and Apple Pay source with stable request id", async () => {
    put({ paymentProvider: "paypal", paypalVaultPaymentSource: "apple_pay" });
    await expect(chargePayPalVault(42, "FORGED", "live", "card")).resolves.toMatchObject({ success: true });
    const [url, request] = mocks.fetch.mock.calls[1];
    expect(url).toContain("api-m.sandbox.paypal.com");
    expect(request.headers["PayPal-Request-Id"]).toBe("remaining-balance-42");
    const payload = JSON.parse(request.body);
    expect(payload.purchase_units[0].amount.value).toBe("99.00");
    expect(payload.payment_source.apple_pay.vault_id).toBe("VAULT-MOCK");
    expect(row().status).toBe("fully_paid");
  });
  it("cancellation wins before Stripe confirmation after a stale initial read", async () => {
    put();
    const settings = deferred<any>();
    mocks.getStripeSettings.mockReturnValueOnce(settings.promise);
    const charging = collectStripeBalance(42);
    const rejected = expect(charging).rejects.toMatchObject({ code: "CONFLICT" });
    await waitFor(() => mocks.getStripeSettings.mock.calls.length === 1);
    await cancelScheduledPayment(42);
    settings.resolve({ testSecretKey: "mock-test-key" });
    await rejected;
    expect(mocks.confirm).not.toHaveBeenCalled();
    expect(mocks.create).not.toHaveBeenCalled();
  });
  it("cancellation wins before PayPal order creation during OAuth lookup", async () => {
    put({ paymentProvider: "paypal" });
    const auth = deferred<Response>();
    mocks.fetch.mockReturnValueOnce(auth.promise);
    const charging = chargePayPalVault(42, "VAULT-MOCK", "sandbox");
    const rejected = expect(charging).rejects.toMatchObject({ code: "CONFLICT" });
    await waitFor(() => mocks.fetch.mock.calls.length === 1);
    await cancelScheduledPayment(42);
    auth.resolve(json({ access_token: "mock-token" }));
    await rejected;
    expect(mocks.fetch).toHaveBeenCalledTimes(1);
  });
  it("concurrent Stripe attempts share durable claim; only one can confirm", async () => {
    put();
    const confirmation = deferred<any>();
    mocks.confirm.mockReturnValueOnce(confirmation.promise);
    const first = collectStripeBalance(42);
    await waitFor(() => mocks.confirm.mock.calls.length === 1);
    await expect(collectStripeBalance(42)).rejects.toMatchObject({ code: "CONFLICT" });
    confirmation.resolve({ id: "pi_balance", status: "succeeded" });
    await first;
    expect(mocks.confirm).toHaveBeenCalledTimes(1);
  });
  it("in-flight PayPal cancellation reports too late/unknown, blocks capture, never restores the cron", async () => {
    put({ paymentProvider: "paypal" });
    const order = deferred<Response>();
    mocks.fetch.mockImplementationOnce(async () => json({ access_token: "mock-token" })).mockReturnValueOnce(order.promise);
    const charging = chargePayPalVault(42, "VAULT-MOCK", "sandbox");
    const rejected = expect(charging).rejects.toMatchObject({ code: "CONFLICT" });
    await waitFor(() => mocks.fetch.mock.calls.length === 2);
    await expect(cancelScheduledPayment(42)).rejects.toMatchObject({ code: "CONFLICT" });
    order.resolve(json({ id: "ORDER-BALANCE", status: "CREATED" }, 201));
    await rejected;
    expect(mocks.fetch).toHaveBeenCalledTimes(2);
    expect(row().scheduledChargePaymentCronTaskUid).toMatch(/^cancelled-by-admin-pending-/);
    expect(row().status).toBe("deposit_paid");
  });
  it("PayPal success that already happened in flight is recorded without erasing admin cancellation", async () => {
    put({ paymentProvider: "paypal" });
    const order = deferred<Response>();
    mocks.fetch.mockImplementationOnce(async () => json({ access_token: "mock-token" })).mockReturnValueOnce(order.promise);
    const charging = chargePayPalVault(42, "VAULT-MOCK", "sandbox");
    await waitFor(() => mocks.fetch.mock.calls.length === 2);
    await expect(cancelScheduledPayment(42)).rejects.toMatchObject({ code: "CONFLICT" });
    const stopped = row().scheduledChargePaymentCronTaskUid;
    order.resolve(json(paypalCompletedOrder(), 201));
    await expect(charging).resolves.toMatchObject({ success: true });
    expect(row().status).toBe("fully_paid");
    expect(row().scheduledChargePaymentCronTaskUid).toBe(stopped);
    expect(row().remainingAmount).toBe(9900);
  });
  it("Stripe processing is not successful and keeps a blocking claim", async () => {
    put();
    mocks.confirm.mockResolvedValueOnce({ id: "pi_balance", status: "processing" });
    await expect(collectStripeBalance(42)).rejects.toMatchObject({ code: "CONFLICT" });
    expect(row().scheduledChargePaymentCronTaskUid).toMatch(/^collecting-balance-/);
    expect(row().status).toBe("deposit_paid");
    await expect(collectStripeBalance(42)).rejects.toMatchObject({ code: "CONFLICT" });
    expect(mocks.confirm).toHaveBeenCalledTimes(1);
  });
  it("unknown Stripe timeout keeps its durable claim rather than retrying automatically", async () => {
    put();
    mocks.confirm.mockRejectedValueOnce(new Error("mock network timeout"));
    await expect(collectStripeBalance(42)).rejects.toThrow("mock network timeout");
    expect(row().scheduledChargePaymentCronTaskUid).toMatch(/^collecting-balance-/);
  });
  it("unknown PayPal failure keeps its claim and repeated attempts are blocked", async () => {
    put({ paymentProvider: "paypal" });
    mocks.fetch.mockImplementationOnce(async () => json({ access_token: "mock-token" })).mockRejectedValueOnce(new Error("mock timeout"));
    await expect(chargePayPalVault(42, "VAULT-MOCK", "sandbox")).rejects.toThrow("mock timeout");
    expect(row().scheduledChargePaymentCronTaskUid).toMatch(/^collecting-balance-/);
    await expect(chargePayPalVault(42, "VAULT-MOCK", "sandbox")).resolves.toMatchObject({ success: false });
    expect(mocks.fetch).toHaveBeenCalledTimes(2);
  });
  it("amount mismatch cannot charge a fixed $149 instead of persisted $99", async () => {
    put();
    mocks.retrieve.mockResolvedValueOnce({ id: "pi_balance", amount: 14900, status: "requires_confirmation" });
    await expect(collectStripeBalance(42)).rejects.toMatchObject({ code: "CONFLICT" });
    expect(mocks.confirm).not.toHaveBeenCalled();
  });
  it("cancellation arriving between durable claim and provider request prevents the charge", async () => {
    put();
    const get = mocks.getPaymentById.getMockImplementation()!;
    let reads = 0;
    mocks.getPaymentById.mockImplementation(async (id) => {
      reads++;
      if (reads === 3) mocks.rows.set(id, { ...mocks.rows.get(id), scheduledChargePaymentCronTaskUid: "cancelled-by-admin-123" });
      return get(id);
    });
    await expect(collectStripeBalance(42)).rejects.toMatchObject({ code: "CONFLICT" });
    expect(mocks.confirm).not.toHaveBeenCalled();
    expect(row().scheduledChargePaymentCronTaskUid).toBe("cancelled-by-admin-123");
  });
  it("guards distinguish a paid sentinel from a cancellable balance and markers fit varchar65", () => {
    const payment = put();
    expect(() => assertRemainingCollectionAllowed({ ...payment, scheduledChargePaymentCronTaskUid: "cancelled-by-charge-123" })).toThrow("paid in full");
    expect(`${COLLECTION_CLAIM_PREFIX}${"a".repeat(36)}`.length).toBeLessThanOrEqual(65);
    expect(`${ADMIN_CANCEL_PENDING_PREFIX}${Date.now()}`.length).toBeLessThanOrEqual(65);
    expect(ADMIN_CANCELLED_PREFIX).toBe("cancelled-by-admin-");
    expect(mocks.getDb).not.toHaveBeenCalled();
  });
});

describe("additional fail-closed scheduling and provider response checks", () => {
  it("unconfirmed public Stripe scheduling uses persisted $99 without a provider charge", async () => {
    put({ appointmentDate: null, scheduledChargePaymentIntentId: null, scheduledChargePaymentCronTaskUid: null });
    await expect(publicStripe.scheduleRemainingCharge({ paymentId: 42, appointmentDate: future() })).resolves.toMatchObject({ success: true, remainingAmount: 9900 });
    expect(mocks.create).toHaveBeenCalledWith(expect.objectContaining({ amount: 9900, confirm: false }), expect.any(Object));
    expect(mocks.confirm).not.toHaveBeenCalled();
  });
  it("public scheduling that began before cancellation cannot activate afterward", async () => {
    put({ appointmentDate: null, scheduledChargePaymentIntentId: null, scheduledChargePaymentCronTaskUid: null });
    const created = deferred<any>();
    mocks.create.mockReturnValueOnce(created.promise);
    const scheduling = publicStripe.scheduleRemainingCharge({ paymentId: 42, appointmentDate: future() });
    const rejected = expect(scheduling).rejects.toMatchObject({ code: "CONFLICT" });
    await waitFor(() => mocks.create.mock.calls.length === 1);
    await expect(cancelScheduledPayment(42)).resolves.toEqual({ success: true });
    created.resolve({ id: "pi_late", status: "requires_confirmation" });
    await rejected;
    expect(row().appointmentDate).toBeNull();
    expect(row().scheduledChargePaymentIntentId).toBeNull();
    expect(row().scheduledChargePaymentCronTaskUid).toMatch(/^cancelled-by-admin-\d+$/);
    expect(mocks.cancel).toHaveBeenCalledWith("pi_late");
  });
  it("failed public scheduling cannot clear a concurrent cancellation", async () => {
    put({ appointmentDate: null, scheduledChargePaymentIntentId: null, scheduledChargePaymentCronTaskUid: null });
    const created = deferred<any>();
    mocks.create.mockReturnValueOnce(created.promise);
    const scheduling = schedulePaymentBalance(42, future());
    const rejected = expect(scheduling).rejects.toThrow("mock failed");
    await waitFor(() => mocks.create.mock.calls.length === 1);
    await cancelScheduledPayment(42);
    const cancellation = row().scheduledChargePaymentCronTaskUid;
    // Resolving to a thenable rejection simulates a late provider error.
    created.resolve(Promise.reject(new Error("mock failed")));
    await rejected;
    expect(row().scheduledChargePaymentCronTaskUid).toBe(cancellation);
  });
  it("a processing scheduling response is not accepted as a safe reschedule", async () => {
    put({ scheduledChargePaymentCronTaskUid: "cancelled-by-admin-123" });
    mocks.create.mockResolvedValueOnce({ id: "pi_unexpected", status: "processing" });
    await expect(schedulePaymentBalance(42, future(), true)).rejects.toMatchObject({ code: "CONFLICT" });
    expect(row().scheduledChargePaymentCronTaskUid).toBe("cancelled-by-admin-123");
    expect(row().scheduledChargePaymentIntentId).toBe("pi_balance");
  });
  it("PayPal rescheduling without a stored vault fails while preserving original cancellation", async () => {
    put({ paymentProvider: "paypal", paypalVaultToken: null, scheduledChargePaymentCronTaskUid: "cancelled-by-admin-123" });
    await expect(schedulePaymentBalance(42, future(), true)).rejects.toMatchObject({ code: "PRECONDITION_FAILED" });
    expect(row().scheduledChargePaymentCronTaskUid).toBe("cancelled-by-admin-123");
    expect(mocks.fetch).not.toHaveBeenCalled();
  });
  it("PayPal COMPLETED without an order id never reports success and keeps its claim", async () => {
    put({ paymentProvider: "paypal" });
    mocks.fetch.mockImplementationOnce(async () => json({ access_token: "mock-token" }))
      .mockResolvedValueOnce(json({ status: "COMPLETED" }, 201));
    await expect(chargePayPalVault(42, "VAULT-MOCK", "sandbox")).resolves.toMatchObject({ success: false });
    expect(row().status).toBe("deposit_paid");
    expect(row().scheduledChargePaymentCronTaskUid).toMatch(/^collecting-balance-/);
  });
  it("PayPal pending capture never reports successful payment", async () => {
    put({ paymentProvider: "paypal" });
    const pending = paypalCompletedOrder();
    pending.purchase_units[0].payments.captures[0].status = "PENDING";
    mocks.fetch.mockImplementationOnce(async () => json({ access_token: "mock-token" }))
      .mockResolvedValueOnce(json({ id: "ORDER-BALANCE", status: "APPROVED" }, 201))
      .mockResolvedValueOnce(json({ id: "CAPTURE-BALANCE", status: "PENDING" }, 201))
      .mockResolvedValueOnce(json(pending))
      .mockResolvedValueOnce(json(pending.purchase_units[0].payments.captures[0]));
    await expect(chargePayPalVault(42, "VAULT-MOCK", "sandbox")).resolves.toMatchObject({ success: false, error: "PayPal capture status: PENDING" });
    expect(row().status).toBe("deposit_paid");
    expect(row().scheduledChargePaymentCronTaskUid).toMatch(/^collecting-balance-/);
  });
  it("a canceled Stripe intent cannot be retried using a new automatic balance PI", async () => {
    put();
    mocks.retrieve.mockResolvedValueOnce({ id: "pi_balance", amount: 9900, status: "canceled" });
    await expect(collectStripeBalance(42)).rejects.toMatchObject({ code: "CONFLICT" });
    expect(mocks.create).not.toHaveBeenCalled();
    expect(mocks.confirm).not.toHaveBeenCalled();
  });
});

describe("stale sweep selection versus a newly scheduled future date", () => {
  it.each(["stripe", "paypal"] as const)("fresh %s collector refuses a not-due appointment", async (provider) => {
    put({ paymentProvider: provider, appointmentDate: future(), scheduledChargePaymentCronTaskUid: "balance-sweep-new" });
    if (provider === "stripe") {
      await expect(collectStripeBalance(42, true, undefined, Date.now())).rejects.toMatchObject({ code: "CONFLICT" });
    } else {
      await expect(chargePayPalVault(42, "VAULT-MOCK", "sandbox", "card", Date.now())).resolves.toMatchObject({ success: false, error: "Scheduled payment is no longer due" });
    }
    expect(mocks.fetch).not.toHaveBeenCalled();
    expect(mocks.confirm).not.toHaveBeenCalled();
    expect(row().status).toBe("deposit_paid");
  });
  it("a PayPal date moved during OAuth lookup cannot be collected by a stale sweep", async () => {
    put({ paymentProvider: "paypal", appointmentDate: 1 });
    const auth = deferred<Response>();
    mocks.fetch.mockReturnValueOnce(auth.promise);
    const charging = chargePayPalVault(42, "VAULT-MOCK", "sandbox", "card", Date.now());
    await waitFor(() => mocks.fetch.mock.calls.length === 1);
    mocks.rows.set(42, { ...row(), appointmentDate: future(), scheduledChargePaymentCronTaskUid: "balance-sweep-new" });
    auth.resolve(json({ access_token: "mock-token" }));
    await expect(charging).resolves.toMatchObject({ success: false, error: "Scheduled payment is no longer due" });
    expect(mocks.fetch).toHaveBeenCalledTimes(1);
    expect(row().scheduledChargePaymentCronTaskUid).toBe("balance-sweep-new");
    expect(row().status).toBe("deposit_paid");
  });
});
