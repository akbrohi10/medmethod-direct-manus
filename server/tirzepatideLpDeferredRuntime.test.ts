import { beforeEach, describe, expect, it, vi } from "vitest";
import { DEFERRED_BILLING_CONSENT, DEFERRED_BILLING_CONSENT_VERSION } from "../shared/tirzepatideDeferred";
const h = vi.hoisted(() => ({ record: null as unknown, save: vi.fn(), find: vi.fn(), nvCapture: vi.fn(), nvStatus: vi.fn(), ppCapture: vi.fn(), ppStatus: vi.fn() }));
vi.mock("./tirzepatideLpStore", () => ({ createTirzepatideLpStore: () => ({ isConfigured: () => true, findByPaymentToken: h.find, withRecord: async (_: string, fn: (locked: unknown) => Promise<unknown>) => fn({ read: async () => h.record, save: h.save }) }) }));
vi.mock("./tirzepatideLpNetvalve", () => ({ createTirzepatideLpNetvalvePaymentService: () => ({ create: vi.fn(), capture: h.nvCapture, status: h.nvStatus }) }));
vi.mock("./tirzepatideLpPayment", async original => ({ ...await original<typeof import("./tirzepatideLpPayment")>(), createTirzepatideLpPaymentService: () => ({ create: vi.fn(), capture: h.ppCapture, status: h.ppStatus }) }));
import { restoreTirzepatideDeferred, tirzepatideLpDeferred, tirzepatideLpPayment } from "./tirzepatideLpRuntime";
const key = "00000000-0000-4000-8000-000000000001", id = "00000000-0000-4000-8000-000000000002";
const auth = { clientCheckoutUUID: key, paymentToken: "A".repeat(43), paypalOrderId: `NV${id.replace(/-/g, "").toUpperCase()}` };
const now = Date.now();
function record(change: Record<string, unknown> = {}) {
  return { ...auth, internalOrderUUID: id, provider: "netvalve", mode: "sandbox", is_test: true, plan: "monthly", state: "ready", captureAttempts: 0,
    medicationCents: 14900, shippingCents: 2500, totalCents: 17400, snapshot: { first_name: "Synthetic", last_name: "Patient" },
    netvalve: { siteId: "synthetic-site", clientIdHash: "b".repeat(64) }, createdAt: now, ...change };
}
function deferred() {
  return { version: 1, status: "pending_medical_review", consent: { version: DEFERRED_BILLING_CONSENT_VERSION, text: DEFERRED_BILLING_CONSENT, acceptedAt: now, totalCents: 17400, currency: "USD" },
    setupAttemptId: key, setupClaimedAt: now, vault: { token: "SYNTHETIC_REUSABLE_TOKEN_ONLY", tokenType: "GATEWAY_TOKEN", siteId: "synthetic-site", clientIdHash: "b".repeat(64), enrolledAt: now, card: { brand: "visa", last4: "1111" } }, activities: [], notifications: [] };
}
beforeEach(() => {
  vi.clearAllMocks(); h.record = record(); h.find.mockResolvedValue(key);
  h.nvStatus.mockResolvedValue({ status: "PENDING" }); h.ppCapture.mockResolvedValue({ status: "PENDING" });
});
describe("real runtime deferred/legacy dispatch", () => {
  it("never initiates a NetValve sale from the old patient capture API", async () => {
    expect(await tirzepatideLpPayment.capture({ ...auth, netvalvePaymentToken: key })).toEqual({ status: "PENDING" });
    expect(h.nvStatus).toHaveBeenCalledOnce(); expect(h.nvCapture).not.toHaveBeenCalled(); expect(h.ppCapture).not.toHaveBeenCalled();
    expect(h.save).not.toHaveBeenCalled();
  });
  it("preserves historical NetValve paid receipt reconciliation", async () => {
    h.record = record({ state: "verified", verifiedPayment: { provider: "netvalve", status: "COMPLETED", internalOrderUUID: id, paypalOrderId: auth.paypalOrderId, captureId: "100001", amount: "174.00", shipping_fee: "25.00", currency: "USD", mode: "sandbox", is_test: true } });
    h.nvStatus.mockResolvedValue({ status: "COMPLETED", captureId: "100001" });
    expect(await tirzepatideLpPayment.capture(auth)).toMatchObject({ status: "COMPLETED" });
    expect(h.nvCapture).not.toHaveBeenCalled();
  });
  it("preserves historical PayPal dispatch without the NetValve token", async () => {
    h.record = record({ provider: "paypal", paypalOrderId: "LEGACYPAYPAL" });
    await tirzepatideLpPayment.capture({ ...auth, paypalOrderId: "LEGACYPAYPAL" });
    expect(h.ppCapture).toHaveBeenCalledOnce(); expect(h.nvCapture).not.toHaveBeenCalled();
  });
  it("denies new deferred records to old capture and status dispatchers", async () => {
    h.record = record({ deferred: deferred() });
    await expect(tirzepatideLpPayment.capture(auth)).rejects.toMatchObject({ code: "payment_binding_rejected" });
    await expect(tirzepatideLpPayment.status(auth)).rejects.toMatchObject({ code: "payment_binding_rejected" });
    expect(h.nvCapture).not.toHaveBeenCalled(); expect(h.nvStatus).not.toHaveBeenCalled();
  });
  it("restores an enrolled pending file without claiming payment", async () => {
    h.record = record({ deferred: deferred() });
    expect(await restoreTirzepatideDeferred(auth.paymentToken)).toMatchObject({ auth, status: "pending", deferred: { status: "pending_medical_review", cardSaved: true, paymentVerified: false } });
    expect(h.save).not.toHaveBeenCalled(); expect(h.nvStatus).not.toHaveBeenCalled(); expect(h.nvCapture).not.toHaveBeenCalled();
  });
  it.each(["rejected", "declined", "charge_uncertain", "setup_uncertain", "paid"])("does not reopen a terminal/uncertain %s medical file", async status => {
    h.record = record({ deferred: { ...deferred(), status } });
    await expect(restoreTirzepatideDeferred(auth.paymentToken)).rejects.toThrow("Your saved file is unavailable.");
    expect(h.save).not.toHaveBeenCalled();
  });
  it("has no provider adapter or activation switch in the real runtime", async () => {
    expect(await tirzepatideLpDeferred.readiness()).toMatchObject({ mode: "sandbox", enrollmentEnabled: false, chargingEnabled: false });
  });
});
