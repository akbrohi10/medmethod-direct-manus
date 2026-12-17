import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { TrpcContext } from "./_core/context";
const h = vi.hoisted(() => ({ user: vi.fn(), readiness: vi.fn(), list: vi.fn(), detail: vi.fn(), medical: vi.fn(), approve: vi.fn(), reject: vi.fn(), reconcile: vi.fn() }));
vi.mock("./_core/env", () => ({ ENV: { cookieSecret: "financial-router-synthetic-signing-secret-only" } }));
vi.mock("./db", () => ({ getUserByOpenId: h.user, getSuperAdminByEmail: vi.fn(() => { throw new Error("No real account lookup"); }) }));
vi.mock("./tirzepatideLpRuntime", () => ({ tirzepatideLpDeferred: { readiness: h.readiness, list: h.list, detail: h.detail, recordMedicalApproval: h.medical, approve: h.approve, reject: h.reject, reconcile: h.reconcile } }));
import { netvalvePaymentsRouter } from "./routers/netvalvePayments";
const orderId = "00000000-0000-4000-8000-000000000001";
const user = { id: 3, openId: "router-test-openid", role: "admin" };
function caller(options: { user?: unknown; origin?: string | null; method?: string } = {}) {
  const setHeader = vi.fn();
  const ctx = { user: options.user === undefined ? user : options.user, req: { method: options.method ?? "POST", headers: {
    ...(options.origin === null ? {} : { origin: options.origin ?? "https://medmethoddirect.com" }), "sec-fetch-site": "same-origin",
  } }, res: { setHeader } } as unknown as TrpcContext;
  return { api: netvalvePaymentsRouter.createCaller(ctx), setHeader };
}
beforeEach(() => {
  vi.clearAllMocks(); h.user.mockResolvedValue(user);
  h.readiness.mockResolvedValue({ mode: "sandbox", enrollmentEnabled: false, chargingEnabled: false, message: "Unavailable" });
  h.list.mockResolvedValue({ items: [], total: 0, hasMore: false });
  for (const method of [h.detail, h.medical, h.approve, h.reject, h.reconcile]) method.mockResolvedValue({ orderId, status: "pending_approval" });
  vi.stubGlobal("fetch", vi.fn(() => { throw new Error("Network forbidden"); }));
});
afterEach(() => { expect(fetch).not.toHaveBeenCalled(); vi.unstubAllGlobals(); });
describe("protected NetValve financial router", () => {
  it("serves real readiness and empty records only after fresh financial authorization", async () => {
    const c = caller({ method: "GET" });
    expect(await c.api.readiness()).toMatchObject({ mode: "sandbox", enrollmentEnabled: false, chargingEnabled: false });
    expect(await c.api.list({ page: 1, pageSize: 20 })).toEqual({ items: [], total: 0, hasMore: false });
    expect(c.setHeader).toHaveBeenCalledWith("Cache-Control", "no-store, private");
    expect(h.user).toHaveBeenCalledWith(user.openId);
  });
  it("passes only a server-derived actor to each mutation", async () => {
    const api = caller().api;
    await api.recordMedicalApproval({ orderId, reference: "review-reference" });
    await api.approve({ orderId }); await api.reject({ orderId, reason: "Not eligible" }); await api.reconcile({ orderId });
    expect(h.medical).toHaveBeenCalledWith(orderId, "oauth:3", { reference: "review-reference" });
    expect(h.approve).toHaveBeenCalledWith(orderId, "oauth:3");
    expect(h.reject).toHaveBeenCalledWith(orderId, "oauth:3", "Not eligible");
    expect(h.reconcile).toHaveBeenCalledWith(orderId, "oauth:3");
  });
  it.each([null, { ...user, role: "user" }])("rejects anonymous/non-admin access before workflow calls %#", async who => {
    const api = caller({ user: who }).api;
    await expect(api.list({ page: 1, pageSize: 20 })).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(api.approve({ orderId })).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect(h.list).not.toHaveBeenCalled(); expect(h.approve).not.toHaveBeenCalled();
  });
  it("rejects revoked admin roles even when frontend auth is stale", async () => {
    h.user.mockResolvedValue({ ...user, role: "user" });
    await expect(caller().api.approve({ orderId })).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect(h.approve).not.toHaveBeenCalled();
  });
  it.each([null, "https://attacker.example"])("denies CSRF before action execution %#", async origin => {
    await expect(caller({ origin }).api.reject({ orderId, reason: "No" })).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect(h.reject).not.toHaveBeenCalled();
  });
  it.each([{ orderId, actor: "forged-admin" }, { orderId, amount: 1 }, { orderId, paymentToken: "secret" }])("rejects extra financial input fields %#", async input => {
    await expect(caller().api.approve(input as never)).rejects.toMatchObject({ code: "BAD_REQUEST" });
    expect(h.approve).not.toHaveBeenCalled();
  });
  it.each(["", "   ", "medical\u0000detail"])("requires a valid bounded rejection reason %#", async reason => {
    await expect(caller().api.reject({ orderId, reason })).rejects.toMatchObject({ code: "BAD_REQUEST" });
    expect(h.reject).not.toHaveBeenCalled();
  });
  it("does not expose unknown provider or datastore error contents", async () => {
    h.approve.mockRejectedValue(new Error("VAULT_SECRET_PROVIDER_BODY"));
    await expect(caller().api.approve({ orderId })).rejects.toMatchObject({ code: "BAD_REQUEST", message: "The payment action could not be completed. Do not retry a charge; reconcile its status." });
  });
});
