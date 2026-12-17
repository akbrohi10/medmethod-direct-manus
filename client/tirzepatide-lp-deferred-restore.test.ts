import { afterEach, describe, expect, it, vi } from "vitest";
import { createTirzepatideLpPrivateRestoreTransport } from "./tirzepatide-lp-transport";
import { createTirzepatideLpNetvalveTransport, type TirzepatideLpNetvalveRpc } from "./tirzepatide-lp-netvalve";
import type { TirzepatidePhase1 } from "../server/tirzepatideLpModel";
import type { DeferredPatientResult, DeferredPaymentStatus } from "../shared/tirzepatideDeferred";
const key = "00000000-0000-4000-8000-000000000001", id = "00000000-0000-4000-8000-000000000002", token = "A".repeat(43);
const auth = { clientCheckoutUUID: key, paymentToken: token, paypalOrderId: `NV${id.replace(/-/g, "").toUpperCase()}` };
const phase1: TirzepatidePhase1 = { first_name: "Private", last_name: "Patient", email: "restore@example.invalid", phone: "+15555555555", date_of_birth: "1985-01-15", state: "Texas", biological_sex: "Male", primary_goal: "Sustainable Weight Loss", pregnancy_breastfeeding: "", height_feet: 5, height_inches: 10, weight_lbs: 200, goal_weight_lbs: 180, medical_conditions: [], recent_upcoming_surgery: "No", surgery_details: "", prior_glp1_use: "Never Taken", medication_choice: "Tirzepatide", plan: "monthly", shipping_address_line1: "123 Test Street", shipping_address_line2: "", shipping_city: "Austin", shipping_state: "Texas", shipping_zip: "78701" };
function patient(status: DeferredPaymentStatus): DeferredPatientResult {
  return { orderId: id, status, cardSaved: !["setup_uncertain", "awaiting_card_setup"].includes(status), paymentVerified: status === "paid", totalCents: 17400, shippingCents: 2500, card: { brand: "visa", last4: "1111" }, message: `Service-confirmed ${status}. Not a prescription or fulfillment confirmation.` };
}
function fixture(status: DeferredPaymentStatus = "pending_medical_review") {
  const result = { phase1, auth, status: ["pending_medical_review", "pending_approval"].includes(status) ? "pending" as const : "status" as const, deferred: patient(status) };
  const rpc = {
    config: { query: vi.fn() }, netvalveFields: { query: vi.fn() }, quote: { query: vi.fn() }, createOrder: { mutate: vi.fn() }, capture: { mutate: vi.fn() }, status: { mutate: vi.fn() }, retryDeclined: { mutate: vi.fn() }, complete: { mutate: vi.fn() }, restore: { mutate: vi.fn() }, resume: { mutate: vi.fn() },
    restoreDeferred: { mutate: vi.fn(async () => result) }, deferredStatus: { mutate: vi.fn(async () => patient(status)) }, completeDeferred: { mutate: vi.fn(async () => ({ status: "completed" as const })) },
  };
  const confirmed = vi.fn(), onVerified = vi.fn(), onCardSaved = vi.fn();
  const base = createTirzepatideLpNetvalveTransport({ rpc: rpc as unknown as TirzepatideLpNetvalveRpc, browser: { document: {} as Document } as never, onConfirmedPayment: confirmed });
  const api = createTirzepatideLpPrivateRestoreTransport(base, rpc);
  return { api, rpc, result, confirmed, onVerified, onCardSaved };
}
afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); });
describe("private deferred browser restoration — real wrapper and NetValve base", () => {
  it.each(["pending_medical_review", "pending_approval", "paid", "rejected", "declined", "charge_uncertain", "setup_uncertain", "awaiting_card_setup"] as const)("restores %s without paid RPC/Meta/receipt, setup or checkout", async status => {
    const h = fixture(status), network = vi.fn(() => { throw new Error("Network forbidden"); }); vi.stubGlobal("fetch", network);
    const restored = await h.api.resume(token);
    expect(restored).toMatchObject({ auth, deferred: { ...patient(status), card: null } });
    expect(restored.deferred!.message).toBe(h.result.deferred.message); expect(h.api.getReceipt()).toBeNull();
    const callbacks = { containers: { number: "#cardNum", expiry: "#cardExp", cvc: "#cardCvc" }, getPhase1: () => phase1, onBusy: vi.fn(), onError: vi.fn(), onVerified: h.onVerified, onCardSaved: h.onCardSaved };
    expect(await h.api.init(callbacks)).toEqual({ status: "unavailable" });
    expect(await h.api.submit(phase1)).toMatchObject({ status: "blocked" });
    for (const call of [h.rpc.config.query, h.rpc.netvalveFields.query, h.rpc.createOrder.mutate, h.rpc.capture.mutate, h.rpc.status.mutate, h.rpc.restore.mutate, h.rpc.resume.mutate, h.rpc.complete.mutate, h.confirmed, h.onVerified, h.onCardSaved, network]) expect(call).not.toHaveBeenCalled();
    expect(Object.isFrozen(restored)).toBe(true); expect(Object.isFrozen(restored.deferred)).toBe(true);
  });
  it.each(["paid", "rejected", "declined", "charge_uncertain", "setup_uncertain", "awaiting_card_setup"] as const)("does not replay medical writes for %s", async status => {
    const h = fixture(status); await h.api.restore(token);
    await expect(h.api.complete({ synthetic: true })).rejects.toThrow();
    expect(h.rpc.completeDeferred.mutate).not.toHaveBeenCalled(); expect(h.rpc.complete.mutate).not.toHaveBeenCalled();
  });
  it("continues pending medical once, caches completion, and never replays restored pending approval", async () => {
    const h = fixture(); await h.api.restore(token);
    expect(await h.api.complete({ synthetic: "medical validation is server owned" })).toEqual({ status: "completed" });
    await h.api.complete({ synthetic: "not replayed" }); expect(h.rpc.completeDeferred.mutate).toHaveBeenCalledOnce();
    expect(h.rpc.completeDeferred.mutate).toHaveBeenCalledWith({ auth, medical: { synthetic: "medical validation is server owned" } });
    const submitted = fixture("pending_approval"); await submitted.api.restore(token); await submitted.api.complete({ changed: true });
    expect(submitted.rpc.completeDeferred.mutate).not.toHaveBeenCalled();
  });
  it("refreshes service status without payment reconciliation and blocks medical after terminal change", async () => {
    const h = fixture(); await h.api.restore(token);
    h.rpc.deferredStatus.mutate.mockResolvedValue(patient("paid"));
    expect(await h.api.getDeferredStatus!()).toMatchObject({ status: "paid", paymentVerified: true });
    await expect(h.api.complete({})).rejects.toThrow(); expect(h.rpc.completeDeferred.mutate).not.toHaveBeenCalled();
    expect(h.rpc.status.mutate).not.toHaveBeenCalled(); expect(h.confirmed).not.toHaveBeenCalled();
  });
  it.each(["capability", "order", "amount", "shipping", "unproven_paid", "false_paid", "unproven_card", "message", "branch"])("rejects malformed restored %s without falling into a paid branch", async field => {
    const h = fixture(field === "unproven_paid" ? "paid" : "pending_medical_review");
    if (field === "capability") h.result.auth = { ...auth, paymentToken: "B".repeat(43) };
    if (field === "order") h.result.deferred.orderId = key;
    if (field === "amount") h.result.deferred.totalCents = 1;
    if (field === "shipping") h.result.deferred.shippingCents = -1;
    if (field === "unproven_paid") h.result.deferred.paymentVerified = false;
    if (field === "false_paid") h.result.deferred.paymentVerified = true;
    if (field === "unproven_card") h.result.deferred.cardSaved = false;
    if (field === "message") h.result.deferred.message = "";
    if (field === "branch") h.result.status = "status";
    await expect(h.api.resume(token)).rejects.toThrow();
    expect(h.rpc.status.mutate).not.toHaveBeenCalled(); expect(h.rpc.resume.mutate).not.toHaveBeenCalled(); expect(h.confirmed).not.toHaveBeenCalled();
  });
  it("retains historical paid resume via real legacy NetValve receipt validation", async () => {
    const h = fixture(); h.rpc.restoreDeferred.mutate.mockRejectedValue(new Error("Not deferred"));
    h.rpc.config.query.mockResolvedValue({ provider: "netvalve", mode: "sandbox" });
    h.rpc.resume.mutate.mockResolvedValue({ phase1, auth, status: "paid" });
    h.rpc.status.mutate.mockResolvedValue({ provider: "netvalve", internalOrderUUID: id, paypalOrderId: auth.paypalOrderId, captureId: "100001", status: "COMPLETED", amount: "174.00", shipping_fee: "25.00", mode: "sandbox", is_test: true });
    expect(await h.api.resume(token)).toMatchObject({ phase1, auth, status: "paid" });
    expect(h.api.getReceipt()).toMatchObject({ status: "COMPLETED", captureId: "100001" });
    expect(h.rpc.resume.mutate).toHaveBeenCalledOnce(); expect(h.rpc.capture.mutate).not.toHaveBeenCalled(); expect(h.confirmed).not.toHaveBeenCalled();
  });
  it("blocks simultaneous restore and invalid token before API requests", async () => {
    const h = fixture(); await expect(h.api.resume("invalid")).rejects.toThrow(); expect(h.rpc.restoreDeferred.mutate).not.toHaveBeenCalled();
    let release!: () => void; h.rpc.restoreDeferred.mutate.mockImplementation(async () => { await new Promise<void>(resolve => { release = resolve; }); return h.result; });
    const pending = h.api.resume(token); await Promise.resolve();
    await expect(h.api.restore(token)).rejects.toThrow(); expect(await h.api.submit()).toMatchObject({ status: "blocked", reason: "busy" });
    release(); await pending; expect(h.rpc.restoreDeferred.mutate).toHaveBeenCalledOnce();
  });
});

describe("private restored completion — single durable browser attempt", () => {
  it("does not replay a timed-out request and accepts its late confirmed result", async () => {
    vi.useFakeTimers(); const h = fixture(); await h.api.restore(token);
    let release!: (value: { status: "completed" }) => void;
    h.rpc.completeDeferred.mutate.mockImplementation(() => new Promise(resolve => { release = resolve; }));
    const first = h.api.complete({ original: true });
    const rejection = expect(first).rejects.toThrow("Do not submit it again");
    await vi.advanceTimersByTimeAsync(4001); await rejection;
    await expect(h.api.complete({ changed: true })).rejects.toThrow("Do not submit it again");
    expect(h.rpc.completeDeferred.mutate).toHaveBeenCalledOnce();
    release({ status: "completed" }); for (let i = 0; i < 8; i++) await Promise.resolve();
    expect(await h.api.complete({ changed: true })).toEqual({ status: "completed" });
    expect(h.rpc.completeDeferred.mutate).toHaveBeenCalledOnce();
    expect(h.rpc.completeDeferred.mutate).toHaveBeenCalledWith({ auth, medical: { original: true } });
  });
  it("keeps an uncertain request blocked until read-only status confirms submission", async () => {
    vi.useFakeTimers(); const h = fixture(); await h.api.restore(token);
    h.rpc.completeDeferred.mutate.mockImplementation(() => new Promise(() => {}));
    const first = h.api.complete({ original: true }), rejection = expect(first).rejects.toThrow("Do not submit it again");
    await vi.advanceTimersByTimeAsync(4001); await rejection;
    await h.api.getDeferredStatus!();
    await expect(h.api.complete({ changed: true })).rejects.toThrow("Do not submit it again");
    h.rpc.deferredStatus.mutate.mockResolvedValue(patient("pending_approval"));
    await h.api.getDeferredStatus!(); expect(await h.api.complete({ changed: true })).toEqual({ status: "completed" });
    expect(h.rpc.completeDeferred.mutate).toHaveBeenCalledOnce(); expect(h.rpc.capture.mutate).not.toHaveBeenCalled();
  });
  it.each(["rejected", "malformed"])("does not replay or expose a %s completion response", async kind => {
    const h = fixture(); await h.api.restore(token);
    if (kind === "rejected") h.rpc.completeDeferred.mutate.mockRejectedValue(new Error("PRIVATE MEDICAL PROVIDER BODY"));
    else h.rpc.completeDeferred.mutate.mockResolvedValue({ status: "unconfirmed" } as never);
    await expect(h.api.complete({ original: true })).rejects.toThrow("Do not submit it again");
    await expect(h.api.complete({ changed: true })).rejects.not.toThrow("PRIVATE MEDICAL PROVIDER BODY");
    expect(h.rpc.completeDeferred.mutate).toHaveBeenCalledOnce();
  });
});
