import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { TrpcContext } from "./_core/context";
const h = vi.hoisted(() => ({ readiness: vi.fn(), begin: vi.fn(), enroll: vi.fn(), status: vi.fn(), medical: vi.fn(), restore: vi.fn(), create: vi.fn(), fields: vi.fn(), store: { isConfigured: vi.fn(() => true), withRecord: vi.fn(), list: vi.fn(), hashCapability: vi.fn() } }));
vi.mock("./tirzepatideLpRuntime", () => ({
  tirzepatideLpOrigin: (req: { headers: { origin?: string } }) => { if (req.headers.origin !== "https://medmethoddirect.com") throw new Error(); return req.headers.origin; },
  tirzepatideLpDeferred: { readiness: h.readiness, begin: h.begin, enroll: h.enroll, patientStatus: h.status, submitMedical: h.medical },
  tirzepatideLpStore: h.store, createTirzepatideOrder: h.create, restoreTirzepatideDeferred: h.restore,
  tirzepatideLpPayment: { capture: vi.fn(), status: vi.fn() }, completeTirzepatideFile: vi.fn(), getTirzepatideDelivery: vi.fn(), kickTirzepatideDelivery: vi.fn(),
  restoreTirzepatidePayment: vi.fn(), resumeTirzepatideFile: vi.fn(), retryTirzepatideDeclined: vi.fn(),
}));
vi.mock("./tirzepatideLpNetvalve", () => ({ getTirzepatideLpNetvalveConfig: vi.fn(), initializeTirzepatideLpNetvalveFields: h.fields }));
vi.mock("./tirzepatideLpAdminSamples", () => ({ sendTirzepatideAdminSamples: vi.fn() }));
import { tirzepatideLpRouter } from "./routers/tirzepatideLp";
const auth = { clientCheckoutUUID: "00000000-0000-4000-8000-000000000001", paymentToken: "A".repeat(43), paypalOrderId: "NV00000000000040008000000000000002" };
function caller(headers: Record<string, string> = {}) {
  const setHeader = vi.fn();
  const ctx = { user: null, req: { headers: { origin: "https://medmethoddirect.com", ...headers } }, res: { setHeader } } as unknown as TrpcContext;
  return { api: tirzepatideLpRouter.createCaller(ctx), setHeader };
}
beforeEach(() => {
  vi.clearAllMocks(); h.readiness.mockResolvedValue({ mode: "sandbox", enrollmentEnabled: false, chargingEnabled: false, message: "Unavailable" });
  h.status.mockResolvedValue({ status: "pending_approval", cardSaved: true, paymentVerified: false });
  h.medical.mockResolvedValue({ status: "pending_approval", cardSaved: true, paymentVerified: false });
  vi.stubGlobal("fetch", vi.fn(() => { throw new Error("Network forbidden"); }));
});
afterEach(() => { expect(fetch).not.toHaveBeenCalled(); expect(h.store.withRecord).not.toHaveBeenCalled(); vi.unstubAllGlobals(); });
describe("deferred patient procedures", () => {
  it("reports unavailable enrollment without initializing fields or creating an order", async () => {
    const c = caller();
    expect(await c.api.deferredReadiness()).toMatchObject({ enrollmentEnabled: false, chargingEnabled: false });
    await expect(c.api.netvalveFields()).rejects.toMatchObject({ code: "BAD_REQUEST", message: "Secure card saving is unavailable. No payment has been requested." });
    await expect(c.api.createOrder({ checkout_uuid: auth.clientCheckoutUUID, phase1: {}, demo_mode: false })).rejects.toMatchObject({ code: "BAD_REQUEST" });
    expect(h.fields).not.toHaveBeenCalled(); expect(h.create).not.toHaveBeenCalled();
    expect(c.setHeader).toHaveBeenCalledWith("Referrer-Policy", "no-referrer");
  });
  it("routes consent, HPF enrollment and pending status to separate capability-authenticated methods", async () => {
    const c = caller(), consent = { accepted: true as const, version: "tirzepatide-deferred-v1", totalCents: 17400 };
    await c.api.beginDeferred({ auth, consent });
    await c.api.enrollDeferred({ auth, hpfToken: auth.clientCheckoutUUID });
    expect(await c.api.deferredStatus({ auth })).toMatchObject({ cardSaved: true, paymentVerified: false });
    expect(h.begin).toHaveBeenCalledWith(auth, consent); expect(h.enroll).toHaveBeenCalledWith(auth, auth.clientCheckoutUUID);
  });
  it("completes the medical-file endpoint without a payment receipt or paid claim", async () => {
    expect(await caller().api.completeDeferred({ auth, medical: { synthetic: "validated by real service" } })).toEqual({ status: "completed" });
    expect(h.medical).toHaveBeenCalledWith(auth, { synthetic: "validated by real service" });
  });
  it("does not call a setup-pending file complete", async () => {
    h.medical.mockResolvedValue({ status: "pending_medical_review" });
    await expect(caller().api.completeDeferred({ auth, medical: {} })).rejects.toMatchObject({ code: "BAD_REQUEST" });
  });
  it.each(["beginDeferred", "enrollDeferred", "deferredStatus", "completeDeferred", "restoreDeferred"] as const)("rejects demo/QA provider methods %s before the service", async method => {
    const api = caller({ "x-mmd-tirz-demo": "invalid" }).api;
    await expect((api[method] as (value: unknown) => Promise<unknown>)({ auth, consent: {}, hpfToken: auth.clientCheckoutUUID, medical: {}, payment_token: auth.paymentToken })).rejects.toMatchObject({ code: "FORBIDDEN" });
    for (const call of [h.begin, h.enroll, h.status, h.medical, h.restore]) expect(call).not.toHaveBeenCalled();
  });
  it("strictly rejects browser raw-card fields and false consent before service calls", async () => {
    const api = caller().api;
    await expect(api.beginDeferred({ auth, consent: { accepted: false, version: "v1", totalCents: 1 } } as never)).rejects.toMatchObject({ code: "BAD_REQUEST" });
    await expect(api.enrollDeferred({ auth, hpfToken: auth.clientCheckoutUUID, cardNumber: "4111111111111111" } as never)).rejects.toMatchObject({ code: "BAD_REQUEST" });
    expect(h.begin).not.toHaveBeenCalled(); expect(h.enroll).not.toHaveBeenCalled();
  });
  it("uses the private capability for pending restore, never a public order id", async () => {
    await caller().api.restoreDeferred({ payment_token: auth.paymentToken });
    expect(h.restore).toHaveBeenCalledWith(auth.paymentToken);
  });
});
