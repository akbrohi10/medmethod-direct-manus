import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DEFERRED_BILLING_CONSENT, DEFERRED_BILLING_CONSENT_VERSION } from "../shared/tirzepatideDeferred";
import type { TrpcContext } from "./_core/context";
const h = vi.hoisted(() => ({ record: null as any, save: vi.fn(), find: vi.fn(), resumeFind: vi.fn(), nvCapture: vi.fn(), nvStatus: vi.fn(), ppCapture: vi.fn(), ppStatus: vi.fn(), delivery: vi.fn(), network: vi.fn() }));
vi.mock("./tirzepatideLpStore", () => ({ createTirzepatideLpStore: () => ({ isConfigured: () => true, findByPaymentToken: h.find, findByResumeToken: h.resumeFind, hashCapability: () => "hash", withRecord: async (_: string, fn: (locked: unknown) => Promise<unknown>) => fn({ read: async () => structuredClone(h.record), save: h.save }) }) }));
vi.mock("./tirzepatideLpNetvalve", () => ({ createTirzepatideLpNetvalvePaymentService: () => ({ create: vi.fn(), capture: h.nvCapture, status: h.nvStatus }), getTirzepatideLpNetvalveConfig: vi.fn(), initializeTirzepatideLpNetvalveFields: vi.fn() }));
vi.mock("./tirzepatideLpPayment", async original => ({ ...await original<typeof import("./tirzepatideLpPayment")>(), createTirzepatideLpPaymentService: () => ({ create: vi.fn(), capture: h.ppCapture, status: h.ppStatus }) }));
vi.mock("./tirzepatideLpDelivery", () => ({ createTirzepatideLpDelivery: h.delivery }));
vi.mock("./tirzepatideLpAdminSamples", () => ({ sendTirzepatideAdminSamples: vi.fn() }));
import { completeTirzepatideFile, restoreTirzepatideDeferred, restoreTirzepatidePayment, resumeTirzepatideFile, tirzepatideLpDeferred, tirzepatideLpPayment } from "./tirzepatideLpRuntime";
import { tirzepatideLpRouter } from "./routers/tirzepatideLp";
const key = "00000000-0000-4000-8000-000000000001", id = "00000000-0000-4000-8000-000000000002";
const auth = { clientCheckoutUUID: key, paymentToken: "A".repeat(43), paypalOrderId: `NV${id.replace(/-/g, "").toUpperCase()}` };
const now = Date.now();
function record(change: Record<string, unknown> = {}): any {
  return { ...auth, internalOrderUUID: id, provider: "netvalve", mode: "sandbox", is_test: true, plan: "monthly", state: "ready", captureAttempts: 0,
    medicationCents: 14900, shippingCents: 2500, totalCents: 17400, snapshot: { first_name: "Synthetic", last_name: "Patient" },
    netvalve: { siteId: "synthetic-site", clientIdHash: "b".repeat(64) }, createdAt: now, ...change };
}
function deferred() {
  return { version: 1, status: "pending_medical_review", consent: { version: DEFERRED_BILLING_CONSENT_VERSION, text: DEFERRED_BILLING_CONSENT, acceptedAt: now, totalCents: 17400, currency: "USD" },
    setupAttemptId: key, setupClaimedAt: now, vault: { token: "SYNTHETIC_REUSABLE_TOKEN_ONLY", tokenType: "GATEWAY_TOKEN", siteId: "synthetic-site", clientIdHash: "b".repeat(64), enrolledAt: now, card: { brand: "visa", last4: "1111" } }, activities: [], notifications: [] };
}
function paid() {
  return record({ state: "verified", captureAttempts: 1, netvalveTransactionId: "100001", deferred: { ...deferred(), status: "paid", chargeAttemptId: key },
    verifiedPayment: { provider: "netvalve", status: "COMPLETED", internalOrderUUID: id, paypalOrderId: auth.paypalOrderId, captureId: "100001", amount: "174.00", shipping_fee: "25.00", currency: "USD", mode: "sandbox", is_test: true, verifiedAt: now } });
}
function caller(headers: Record<string, string> = {}) {
  const setHeader = vi.fn();
  const ctx = { user: null, req: { headers: { origin: "https://medmethoddirect.com", ...headers } }, res: { setHeader } } as unknown as TrpcContext;
  return { api: tirzepatideLpRouter.createCaller(ctx), setHeader };
}
beforeEach(() => {
  vi.clearAllMocks(); h.record = record(); h.find.mockResolvedValue(key); h.resumeFind.mockResolvedValue(key);
  h.nvStatus.mockResolvedValue({ status: "PENDING" }); h.ppCapture.mockResolvedValue({ status: "PENDING" });
  h.network.mockImplementation(() => { throw new Error("Real network forbidden"); }); vi.stubGlobal("fetch", h.network);
});
afterEach(() => { expect(h.network).not.toHaveBeenCalled(); expect(h.delivery).not.toHaveBeenCalled(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });
describe("real runtime deferred/legacy dispatch", () => {
  it("never initiates a NetValve sale from the old patient capture API", async () => {
    expect(await tirzepatideLpPayment.capture({ ...auth, netvalvePaymentToken: key })).toEqual({ status: "PENDING" });
    expect(h.nvStatus).toHaveBeenCalledOnce(); expect(h.nvCapture).not.toHaveBeenCalled(); expect(h.ppCapture).not.toHaveBeenCalled();
    expect(h.save).not.toHaveBeenCalled();
  });
  it("preserves historical NetValve paid receipt restoration and reconciliation", async () => {
    const legacy = paid(); delete legacy.deferred; h.record = legacy;
    h.nvStatus.mockResolvedValue({ status: "COMPLETED", captureId: "100001" });
    expect(await tirzepatideLpPayment.capture(auth)).toMatchObject({ status: "COMPLETED" });
    expect(await restoreTirzepatidePayment(auth.paymentToken)).toMatchObject({ auth, status: "paid" });
    expect(await caller().api.restore({ payment_token: auth.paymentToken })).toMatchObject({ auth, status: "paid" });
    h.record.completedAt = now;
    expect(await restoreTirzepatidePayment(auth.paymentToken)).toMatchObject({ status: "completed" });
    expect(h.nvCapture).not.toHaveBeenCalled(); expect(h.save).not.toHaveBeenCalled();
  });
  it("preserves historical PayPal dispatch without the NetValve token", async () => {
    h.record = record({ provider: "paypal", paypalOrderId: "LEGACYPAYPAL" });
    await tirzepatideLpPayment.capture({ ...auth, paypalOrderId: "LEGACYPAYPAL" });
    expect(h.ppCapture).toHaveBeenCalledOnce(); expect(h.nvCapture).not.toHaveBeenCalled();
  });
  it.each(["pending_medical_review", "pending_approval"])("restores %s with service-backed saved card, never payment", async status => {
    h.record = record({ deferred: { ...deferred(), status } });
    expect(await restoreTirzepatideDeferred(auth.paymentToken)).toMatchObject({ auth, status: "pending", deferred: { status, cardSaved: true, paymentVerified: false } });
    expect(h.save).not.toHaveBeenCalled(); expect(h.nvStatus).not.toHaveBeenCalled(); expect(h.nvCapture).not.toHaveBeenCalled();
  });
  it.each(["awaiting_card_setup", "setup_uncertain", "rejected", "declined", "charge_uncertain"])("restores %s as status only without inventing a saved card", async status => {
    h.record = record({ deferred: { ...deferred(), status, vault: undefined } });
    const original = structuredClone(h.record);
    const result = await restoreTirzepatideDeferred(auth.paymentToken);
    expect(result).toMatchObject({ auth, status: "status", deferred: { status, cardSaved: false, paymentVerified: false, card: null } });
    expect(result.deferred.message).not.toBe(""); expect(h.record).toEqual(original);
    expect(h.save).not.toHaveBeenCalled(); expect(h.nvStatus).not.toHaveBeenCalled(); expect(h.nvCapture).not.toHaveBeenCalled();
  });
  it("restores freshly deferred paid through independent exact-amount/native-ID service proof", async () => {
    h.record = paid(); const original = structuredClone(h.record);
    const result = await restoreTirzepatideDeferred(auth.paymentToken);
    expect(result).toMatchObject({ auth, status: "status", deferred: { status: "paid", cardSaved: true, paymentVerified: true } });
    expect(result.deferred.message).toContain("not a fulfillment confirmation");
    expect(JSON.stringify(result)).not.toContain("SYNTHETIC_REUSABLE_TOKEN");
    expect(h.record).toEqual(original); expect(h.save).not.toHaveBeenCalled(); expect(h.nvStatus).not.toHaveBeenCalled();
  });
  it.each(["amount", "shipping", "capture", "native", "attempt", "merchant", "consent", "snapshot", "live", "demo", "admin"])("never bypasses deferred service proof for corrupt paid %s", async field => {
    h.record = paid();
    if (field === "amount") h.record.verifiedPayment.amount = "173.99";
    if (field === "shipping") h.record.verifiedPayment.shipping_fee = "24.99";
    if (field === "capture") h.record.verifiedPayment.captureId = "100002";
    if (field === "native") h.record.netvalveTransactionId = h.record.verifiedPayment.captureId = "FAKEPAID";
    if (field === "attempt") h.record.captureAttempts = 0;
    if (field === "merchant") h.record.netvalve.clientIdHash = "bad";
    if (field === "consent") h.record.deferred.consent.totalCents = 1;
    if (field === "snapshot") h.record.totalCents = 1;
    if (field === "live") h.record.mode = "live";
    if (field === "demo") h.record.demoSimulation = {};
    if (field === "admin") h.record.adminSample = true;
    await expect(restoreTirzepatideDeferred(auth.paymentToken)).rejects.toThrow();
    expect(h.save).not.toHaveBeenCalled(); expect(h.nvStatus).not.toHaveBeenCalled();
  });
  it("rejects missing or stale capabilities and unproven pending saved card", async () => {
    h.record = record({ deferred: deferred() });
    await expect(restoreTirzepatideDeferred("bad")).rejects.toThrow();
    await expect(restoreTirzepatideDeferred("B".repeat(43))).rejects.toThrow();
    h.record.deferred.vault.token = "1111111111111111";
    await expect(restoreTirzepatideDeferred(auth.paymentToken)).rejects.toThrow();
    h.record = null; await expect(restoreTirzepatideDeferred(auth.paymentToken)).rejects.toThrow();
    expect(h.save).not.toHaveBeenCalled();
  });
  it("denies deferred paid to every old paid restore/status/complete endpoint", async () => {
    h.record = paid(); const original = structuredClone(h.record);
    await expect(tirzepatideLpPayment.capture(auth)).rejects.toMatchObject({ code: "payment_binding_rejected" });
    await expect(tirzepatideLpPayment.status(auth)).rejects.toMatchObject({ code: "payment_binding_rejected" });
    await expect(restoreTirzepatidePayment(auth.paymentToken)).rejects.toThrow();
    await expect(completeTirzepatideFile(auth, {})).rejects.toThrow();
    h.record.resumeTokenHash = "hash"; h.record.resumeExpiresAt = now + 60000;
    await expect(resumeTirzepatideFile(auth.paymentToken)).rejects.toThrow();
    expect(h.record).toEqual({ ...original, resumeTokenHash: "hash", resumeExpiresAt: now + 60000 });
    expect(h.nvCapture).not.toHaveBeenCalled(); expect(h.nvStatus).not.toHaveBeenCalled(); expect(h.save).not.toHaveBeenCalled();
  });
  it("blocks old complete even if deferred record appears after the status check", async () => {
    h.record = paid(); const original = structuredClone(h.record);
    vi.spyOn(tirzepatideLpPayment, "status").mockResolvedValue({ status: "COMPLETED", mode: "sandbox", is_test: true } as never);
    await expect(completeTirzepatideFile(auth, {})).rejects.toThrow();
    expect(h.record).toEqual(original); expect(h.save).not.toHaveBeenCalled();
  });
  it("has no provider adapter or activation switch in the real runtime", async () => {
    expect(await tirzepatideLpDeferred.readiness()).toMatchObject({ mode: "sandbox", enrollmentEnabled: false, chargingEnabled: false });
  });
});
describe("actual router calling real runtime and deferred service", () => {
  it.each(["pending_medical_review", "pending_approval", "rejected", "declined", "charge_uncertain", "setup_uncertain", "paid"])("privately restores %s without provider, analytics, medical or delivery writes", async status => {
    h.record = status === "paid" ? paid() : record({ deferred: { ...deferred(), status } });
    const c = caller(), original = structuredClone(h.record);
    expect(await c.api.restoreDeferred({ payment_token: auth.paymentToken })).toMatchObject({ auth, deferred: { status, paymentVerified: status === "paid" } });
    expect(c.setHeader).toHaveBeenCalledWith("Cache-Control", "no-store, private");
    expect(c.setHeader).toHaveBeenCalledWith("Referrer-Policy", "no-referrer");
    expect(h.record).toEqual(original); expect(h.save).not.toHaveBeenCalled(); expect(h.nvStatus).not.toHaveBeenCalled(); expect(h.nvCapture).not.toHaveBeenCalled();
  });
  it("rejects invalid capability, stale capability, hostile origin and demo before disclosure", async () => {
    h.record = paid();
    for (const c of [caller({ origin: "https://attacker.invalid" }), caller({ "x-mmd-tirz-demo": "open" }), caller({ "x-mmd-tirz-demo": "invalid" })]) {
      await expect(c.api.restoreDeferred({ payment_token: auth.paymentToken })).rejects.toMatchObject({ code: "FORBIDDEN" });
    }
    await expect(caller().api.restoreDeferred({ payment_token: "invalid" })).rejects.toMatchObject({ code: "BAD_REQUEST" });
    await expect(caller().api.restoreDeferred({ payment_token: "B".repeat(43) })).rejects.toMatchObject({ code: "BAD_REQUEST" });
    await expect(caller().api.restoreDeferred({ payment_token: auth.paymentToken, order_id: id } as never)).rejects.toMatchObject({ code: "BAD_REQUEST" });
    expect(h.save).not.toHaveBeenCalled();
  });
  it("old router restore and complete reject deferred paid rather than rewriting it", async () => {
    h.record = paid(); const original = structuredClone(h.record);
    await expect(caller().api.restore({ payment_token: auth.paymentToken })).rejects.toMatchObject({ code: "BAD_REQUEST" });
    await expect(caller().api.complete({ auth, medical: {} })).rejects.toMatchObject({ code: "BAD_REQUEST" });
    expect(h.record).toEqual(original); expect(h.save).not.toHaveBeenCalled(); expect(h.nvStatus).not.toHaveBeenCalled();
  });
});
