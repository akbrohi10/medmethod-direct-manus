import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Payment } from "../drizzle/schema";

const mocks = vi.hoisted(() => ({ row: null as any, getPaymentById: vi.fn(), cas: vi.fn(), mail: vi.fn(), settings: vi.fn(), fetch: vi.fn() }));
vi.mock("./db", () => ({ getPaymentById: mocks.getPaymentById, compareAndSetPaymentState: mocks.cas,
  getPaypalSettings: mocks.settings, getAllPayments: vi.fn(), updatePayment: vi.fn(), createPayment: vi.fn(), upsertPaypalSettings: vi.fn(),
  getStripeSettings: vi.fn(), getDb: vi.fn(() => { throw new Error("Live database forbidden"); }) }));
vi.mock("./emailService", () => ({ sendPaymentEmailSafely: mocks.mail }));
vi.mock("./_core/heartbeat", () => ({ createHeartbeatJob: vi.fn(), listHeartbeatJobs: vi.fn() }));
vi.mock("./_core/sdk", () => ({ sdk: { authenticateRequest: vi.fn() } }));
import { retryDeclinedPayPalBalance } from "./paypalBalanceCollector";
import { chargePayPalVault, paypalRouter } from "./routers/paypal";

const client = { baseUrl: "https://api-m.sandbox.paypal.com", token: "mock-token" };
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
function put(overrides: Partial<Payment> = {}): Payment {
  mocks.row = { id: 4830008, patientName: "Synthetic QA", patientEmail: "qa@example.invalid", paymentProvider: "paypal", status: "deposit_paid",
    paypalMode: "sandbox", depositAmount: 5000, remainingAmount: 9900, consultationTotalAmount: 14900,
    paypalOrderId: "DEPOSIT", paypalRemainingOrderId: "OLD-BALANCE", paypalVaultToken: "VAULT-MOCK", paypalVaultPaymentSource: "card",
    scheduledChargePaymentCronTaskUid: "declined-balance-old", scheduledChargePaymentIntentId: null, appointmentDate: 1900000000000,
    updatedAt: new Date(1899999999000), ...overrides };
  return structuredClone(mocks.row);
}
function evidence(id: string, amount: string, status = "COMPLETED", captureStatus = "COMPLETED") {
  return { id, status, purchase_units: [{ custom_id: "4830008", amount: { currency_code: "USD", value: amount },
    payments: { captures: [{ id: `${id}-NATIVE`, status: captureStatus, amount: { currency_code: "USD", value: amount } }] } }] };
}
type Scenario = { oldId?: string; newId?: string; oldStatus?: string; newStatus?: string; autoComplete?: boolean; newOrder?: any; native?: any;
  createTimeout?: boolean; captureTimeout?: boolean; nativeUnavailable?: boolean; onCreate?: () => void; onCapture?: () => void };
function provider(s: Scenario = {}) {
  let captured = !!s.autoComplete;
  const oldId = s.oldId ?? "OLD-BALANCE";
  const newId = s.newId ?? "NEW-BALANCE";
  mocks.fetch.mockImplementation(async (url: string, init?: RequestInit) => {
    const method = init?.method ?? "GET";
    if (url.endsWith("/v1/oauth2/token")) return json({ access_token: "mock-token" });
    if (method === "POST" && url.endsWith("/v2/checkout/orders")) {
      s.onCreate?.();
      if (s.createTimeout) throw new Error("mock create timeout");
      return json(s.autoComplete ? evidence(newId, "99.00", "COMPLETED", s.newStatus) : { id: newId, status: "APPROVED" }, 201);
    }
    if (method === "POST" && url.endsWith(`/${newId}/capture`)) {
      expect(mocks.row.paypalRemainingOrderId).toBe(newId);
      expect(mocks.row.scheduledChargePaymentCronTaskUid).toMatch(/^collecting-balance-/);
      s.onCapture?.();
      if (s.captureTimeout) throw new Error("mock capture timeout");
      captured = true;
      return json(s.newOrder ?? evidence(newId, "99.00", "COMPLETED", s.newStatus), 201);
    }
    if (method === "GET" && url.endsWith("/v2/checkout/orders/DEPOSIT")) return json(evidence("DEPOSIT", "50.00"));
    if (method === "GET" && url.endsWith("/v2/payments/captures/DEPOSIT-NATIVE")) return json(evidence("DEPOSIT", "50.00").purchase_units[0].payments.captures[0]);
    if (method === "GET" && url.endsWith(`/v2/checkout/orders/${oldId}`)) return json(evidence(oldId, "99.00", "COMPLETED", s.oldStatus ?? "DECLINED"));
    if (method === "GET" && url.endsWith(`/v2/payments/captures/${oldId}-NATIVE`)) return json(evidence(oldId, "99.00", "COMPLETED", s.oldStatus ?? "DECLINED").purchase_units[0].payments.captures[0]);
    if (method === "GET" && url.endsWith(`/v2/checkout/orders/${newId}`)) return json(s.newOrder ?? (captured ? evidence(newId, "99.00", "COMPLETED", s.newStatus) : { id: newId, status: "APPROVED" }));
    if (method === "GET" && url.endsWith(`/v2/payments/captures/${newId}-NATIVE`)) {
      if (s.nativeUnavailable) return json({ error: "unavailable" }, 503);
      return json(s.native ?? evidence(newId, "99.00", "COMPLETED", s.newStatus).purchase_units[0].payments.captures[0]);
    }
    throw new Error(`Unconfigured mocked request: ${method} ${url}`);
  });
}
const posts = () => mocks.fetch.mock.calls.filter(([, init]) => init?.method === "POST" && !String(init?.body ?? "").includes("grant_type="));
const retry = (row: Payment = structuredClone(mocks.row), order = "OLD-BALANCE", amount = 9900) =>
  retryDeclinedPayPalBalance(row, client, order, amount, { fetchImpl: mocks.fetch as typeof fetch, now: 1900000000000 });
const admin = paypalRouter.createCaller({ req: { headers: {} }, res: {}, user: { role: "admin" } } as never);
const guest = paypalRouter.createCaller({ req: { headers: {} }, res: {}, user: null } as never);

beforeEach(() => {
  vi.resetAllMocks();
  mocks.row = null;
  mocks.getPaymentById.mockImplementation(async () => structuredClone(mocks.row));
  // Detached in-memory DB boundary; same CAS state fields as the production DB contract.
  mocks.cas.mockImplementation(async (expected: Payment, data: Partial<Payment>) => {
    const current = mocks.row;
    const fields = ["status", "remainingAmount", "scheduledChargePaymentCronTaskUid", "scheduledChargePaymentIntentId", "appointmentDate"] as const;
    if (!current || current.id !== expected.id || fields.some((field) => (current[field] ?? null) !== (expected[field] ?? null))) return false;
    mocks.row = { ...current, ...data }; return true;
  });
  mocks.settings.mockResolvedValue({ mode: "live", sandboxClientId: "mock-sandbox", sandboxClientSecret: "mock-secret", liveClientId: "mock-live", liveClientSecret: "mock-secret" });
  provider(); vi.stubGlobal("fetch", mocks.fetch);
});
afterEach(() => vi.unstubAllGlobals());

describe("manual declined balance collector integration", () => {
  it("persists new order before capture, verifies native GET, marks paid, emails once with exact native ID", async () => {
    put();
    await expect(retry()).resolves.toEqual({ success: true, captureId: "NEW-BALANCE-NATIVE", amount: 99 });
    expect(mocks.row.status).toBe("fully_paid");
    expect(mocks.mail).toHaveBeenCalledTimes(1);
    expect(mocks.mail).toHaveBeenCalledWith({ paymentId: 4830008, templateKey: "balance_paid", chargedAmount: 9900, transactionId: "NEW-BALANCE-NATIVE" });
    expect(mocks.fetch.mock.calls.some(([url]) => url.endsWith("/v2/payments/captures/NEW-BALANCE-NATIVE"))).toBe(true);
    expect(posts()).toHaveLength(2);
  });
  it.each(["card", "apple_pay"] as const)("creates retry using only stored %s vault credentials", async (source) => {
    put({ paypalVaultPaymentSource: source }); await retry();
    const request = posts().find(([url]) => url.endsWith("/v2/checkout/orders"))![1];
    const payload = JSON.parse(request.body);
    expect(payload.purchase_units[0]).toMatchObject({ custom_id: "4830008", amount: { currency_code: "USD", value: "99.00" } });
    expect(payload.payment_source[source]).toMatchObject({ vault_id: "VAULT-MOCK", stored_credentials: { payment_initiator: "MERCHANT", usage: "SUBSEQUENT", payment_type: source === "apple_pay" ? "RECURRING" : "UNSCHEDULED" } });
    expect(payload.payment_source[source === "card" ? "apple_pay" : "card"]).toBeUndefined();
  });
  it.each([{ expectedOrder: "STALE", amount: 9900 }, { expectedOrder: "OLD-BALANCE", amount: 14900 }])("stale expected amount/order fails before any write: %j", async ({ expectedOrder, amount }) => {
    put(); await expect(retry(undefined, expectedOrder, amount)).resolves.toMatchObject({ success: false });
    expect(mocks.cas).not.toHaveBeenCalled(); expect(mocks.fetch).not.toHaveBeenCalled(); expect(mocks.mail).not.toHaveBeenCalled();
  });
  it.each(["cancelled-by-admin-1", "cancelled-by-admin-pending-1", "collecting-balance-old", "scheduling-balance-old"])("%s prevents any provider POST", async (marker) => {
    put({ scheduledChargePaymentCronTaskUid: marker }); await expect(retry()).resolves.toMatchObject({ success: false });
    expect(posts()).toHaveLength(0); expect(mocks.mail).not.toHaveBeenCalled();
  });
  it.each(["COMPLETED", "PENDING", "REFUNDED"])("prior native %s never permits new order", async (oldStatus) => {
    put({ status: "fully_paid" }); provider({ oldStatus }); await expect(retry()).resolves.toMatchObject({ success: false });
    expect(posts()).toHaveLength(0); expect(mocks.cas).not.toHaveBeenCalled();
  });
  it("missing vault fails closed before provider POST", async () => {
    put({ paypalVaultToken: null }); await expect(retry()).resolves.toMatchObject({ success: false }); expect(posts()).toHaveLength(0);
  });
  it("legacy false-paid paid-marker may retry confirmed decline but subsequent decline stays failed with releasable marker", async () => {
    put({ status: "fully_paid", scheduledChargePaymentCronTaskUid: "cancelled-by-charge-legacy" });
    provider({ newStatus: "DECLINED", onCreate: () => { expect(mocks.row.status).toBe("failed"); } });
    await expect(retry()).resolves.toMatchObject({ success: false });
    expect(mocks.row.status).toBe("failed"); expect(mocks.row.scheduledChargePaymentCronTaskUid).toMatch(/^declined-balance-/);
    expect(mocks.mail).not.toHaveBeenCalled();
  });
  it("create auto-completion is verified without a capture POST", async () => {
    put(); provider({ autoComplete: true }); await expect(retry()).resolves.toMatchObject({ success: true });
    expect(posts()).toHaveLength(1); expect(mocks.mail).toHaveBeenCalledTimes(1);
  });
  it("manual create already paid in flight records native payment without erasing owner cancellation", async () => {
    put(); provider({ autoComplete: true, onCreate: () => { mocks.row.scheduledChargePaymentCronTaskUid = "cancelled-by-admin-pending-qa"; } });
    await expect(retry()).resolves.toMatchObject({ success: true, captureId: "NEW-BALANCE-NATIVE" });
    expect(mocks.row.status).toBe("fully_paid"); expect(mocks.row.scheduledChargePaymentCronTaskUid).toBe("cancelled-by-admin-pending-qa");
    expect(posts()).toHaveLength(1); expect(mocks.mail).toHaveBeenCalledTimes(1);
  });
  it("manual owner cancellation during approved create prevents capture and remains durable", async () => {
    put(); provider({ onCreate: () => { mocks.row.scheduledChargePaymentCronTaskUid = "cancelled-by-admin-pending-qa"; } });
    await expect(retry()).resolves.toMatchObject({ success: false }); expect(posts()).toHaveLength(1);
    expect(mocks.row.status).not.toBe("fully_paid"); expect(mocks.row.scheduledChargePaymentCronTaskUid).toBe("cancelled-by-admin-pending-qa"); expect(mocks.mail).not.toHaveBeenCalled();
  });
  it("new embedded COMPLETED with authoritative native DECLINED never marks paid or emails", async () => {
    put(); provider({ native: { id: "NEW-BALANCE-NATIVE", status: "DECLINED", amount: { currency_code: "USD", value: "99.00" } } });
    await expect(retry()).resolves.toMatchObject({ success: false }); expect(mocks.row.status).not.toBe("fully_paid"); expect(mocks.mail).not.toHaveBeenCalled();
    expect(mocks.row.scheduledChargePaymentCronTaskUid).toMatch(/^declined-balance-/);
  });
  it.each(["PENDING", "REFUNDED"])("new native %s remains blocked and unpaid", async (newStatus) => {
    put(); provider({ newStatus }); await expect(retry()).resolves.toMatchObject({ success: false });
    expect(mocks.row.status).not.toBe("fully_paid"); expect(mocks.row.scheduledChargePaymentCronTaskUid).toMatch(/^collecting-balance-/); expect(mocks.mail).not.toHaveBeenCalled();
  });
  it.each([
    ["wrong order", (o: any) => { o.id = "UNRELATED"; }],
    ["wrong custom ID", (o: any) => { o.purchase_units[0].custom_id = "OTHER"; }],
    ["wrong amount", (o: any) => { o.purchase_units[0].payments.captures[0].amount.value = "149.00"; }],
    ["non USD", (o: any) => { o.purchase_units[0].payments.captures[0].amount.currency_code = "EUR"; }],
    ["missing capture", (o: any) => { o.purchase_units[0].payments.captures = []; }],
    ["multiple captures", (o: any) => { o.purchase_units[0].payments.captures.push(structuredClone(o.purchase_units[0].payments.captures[0])); }],
  ] as const)("new %s evidence cannot mark paid", async (_name, change) => {
    put(); const newOrder = evidence("NEW-BALANCE", "99.00"); change(newOrder); provider({ newOrder });
    await expect(retry()).resolves.toMatchObject({ success: false }); expect(mocks.mail).not.toHaveBeenCalled(); expect(mocks.row.status).not.toBe("fully_paid");
  });
  it.each([{ createTimeout: true }, { captureTimeout: true }, { nativeUnavailable: true }])("unknown %j retains claim and replay cannot send a second attempt", async (scenario) => {
    put(); provider(scenario); await expect(retry()).resolves.toMatchObject({ success: false });
    expect(mocks.row.scheduledChargePaymentCronTaskUid).toMatch(/^collecting-balance-/);
    const count = posts().length; await expect(retry(structuredClone(mocks.row), mocks.row.paypalRemainingOrderId)).resolves.toMatchObject({ success: false });
    expect(posts()).toHaveLength(count); expect(mocks.mail).not.toHaveBeenCalled();
    if (scenario.captureTimeout) expect(mocks.row.paypalRemainingOrderId).toBe("NEW-BALANCE");
  });
  it("a confirmed decline can be explicitly retried again with fresh attempt IDs", async () => {
    put(); provider({ newStatus: "DECLINED" });
    await expect(retry()).resolves.toMatchObject({ success: false });
    expect(mocks.row.status).toBe("failed"); expect(mocks.row.scheduledChargePaymentCronTaskUid).toMatch(/^declined-balance-/);
    const firstIds = posts().map(([, init]) => init.headers["PayPal-Request-Id"]);
    provider({ oldId: "NEW-BALANCE", newId: "SECOND-BALANCE" });
    await expect(retry(structuredClone(mocks.row), "NEW-BALANCE")).resolves.toMatchObject({ success: true, captureId: "SECOND-BALANCE-NATIVE" });
    const ids = posts().map(([, init]) => init.headers["PayPal-Request-Id"]);
    expect(ids).toHaveLength(4); expect(new Set(ids).size).toBe(4); expect(firstIds).toHaveLength(2); expect(mocks.mail).toHaveBeenCalledTimes(1);
  });
  it("a prior capture becoming paid between proof and claim must be rechecked before new POST", async () => {
    put(); const cas = mocks.cas.getMockImplementation()!;
    mocks.cas.mockImplementationOnce(async (expected, data) => {
      const result = await cas(expected, data); provider({ oldStatus: "COMPLETED" }); return result;
    });
    await expect(retry()).resolves.toMatchObject({ success: false }); expect(posts()).toHaveLength(0); expect(mocks.mail).not.toHaveBeenCalled();
  });
  it("injected client cannot cross recorded live/sandbox environment", async () => {
    put({ paypalMode: "live" }); await expect(retry()).resolves.toMatchObject({ success: false }); expect(posts()).toHaveLength(0); expect(mocks.cas).not.toHaveBeenCalled();
  });
  it("CAS loss prevents all provider POSTs", async () => {
    put(); mocks.cas.mockResolvedValueOnce(false); await expect(retry()).resolves.toMatchObject({ success: false }); expect(posts()).toHaveLength(0);
  });
  it("concurrent double clicks share one CAS winner and at most one create/capture pair", async () => {
    const snapshot = put(); const results = await Promise.all([retry(snapshot), retry(snapshot)]);
    expect(results.filter((r) => r.success)).toHaveLength(1); expect(posts()).toHaveLength(2); expect(mocks.mail).toHaveBeenCalledTimes(1);
  });
  it("separate deliberate attempts use fresh provider idempotency identities", async () => {
    put(); await retry(); const firstIds = posts().map(([, init]) => init.headers["PayPal-Request-Id"]);
    put(); await retry(); const ids = posts().map(([, init]) => init.headers["PayPal-Request-Id"]);
    expect(ids).toHaveLength(4); expect(new Set(ids).size).toBe(4); expect(firstIds.every((id) => id.includes("4830008"))).toBe(true);
  });
  it.each([
    { remainingAmount: 14900 }, { paypalRemainingOrderId: "OTHER" }, { paypalMode: "live" },
    { paypalVaultToken: "OTHER-VAULT" }, { paymentProvider: "stripe" }, { status: "fully_paid" },
  ])("snapshot change during create must prevent capture: %j", async (change) => {
    put(); provider({ onCreate: () => { mocks.row = { ...mocks.row, ...change }; } });
    await expect(retry()).resolves.toMatchObject({ success: false });
    expect(posts().filter(([url]) => url.endsWith("/capture"))).toHaveLength(0); expect(mocks.mail).not.toHaveBeenCalled();
  });
});

describe("authenticated real tRPC admin balance procedures", () => {
  it("guest query/mutation are forbidden before DB or provider access", async () => {
    await expect(guest.verifyBalance({ paymentId: 4830008 })).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(guest.retryDeclinedBalance({ paymentId: 4830008, expectedOrderId: "OLD-BALANCE", expectedAmount: 9900 })).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect(mocks.getPaymentById).not.toHaveBeenCalled(); expect(mocks.fetch).not.toHaveBeenCalled();
  });
  it("admin verification is strictly read-only in recorded sandbox despite live global settings", async () => {
    put({ status: "fully_paid" }); const snapshot = structuredClone(mocks.row);
    await expect(admin.verifyBalance({ paymentId: 4830008 })).resolves.toMatchObject({ outcome: "declined", retryAllowed: true, mode: "sandbox" });
    expect(mocks.row).toEqual(snapshot); expect(mocks.cas).not.toHaveBeenCalled(); expect(mocks.mail).not.toHaveBeenCalled();
    expect(posts()).toHaveLength(0); expect(mocks.fetch.mock.calls.every(([url]) => url.startsWith(client.baseUrl))).toBe(true);
  });
  it("admin mutation expected-amount mismatch never writes or charges", async () => {
    put(); await expect(admin.retryDeclinedBalance({ paymentId: 4830008, expectedOrderId: "OLD-BALANCE", expectedAmount: 14900 })).rejects.toMatchObject({ code: "CONFLICT" });
    expect(mocks.cas).not.toHaveBeenCalled(); expect(posts()).toHaveLength(0);
  });
  it("admin success delegates real collector and emits exactly one native-ID email", async () => {
    put(); await expect(admin.retryDeclinedBalance({ paymentId: 4830008, expectedOrderId: "OLD-BALANCE", expectedAmount: 9900 })).resolves.toMatchObject({ success: true, captureId: "NEW-BALANCE-NATIVE" });
    expect(mocks.mail).toHaveBeenCalledTimes(1); expect(mocks.mail).toHaveBeenCalledWith(expect.objectContaining({ transactionId: "NEW-BALANCE-NATIVE" }));
  });
  it.each(["COMPLETED", "DECLINED", "PENDING"])("ordinary collector with linked prior %s capture cannot create another order", async (oldStatus) => {
    put(); provider({ oldStatus }); await expect(chargePayPalVault(4830008, "FORGED", "live")).resolves.toMatchObject({ success: false }); expect(posts()).toHaveLength(0);
  });
});
