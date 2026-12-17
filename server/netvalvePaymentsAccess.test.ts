import { SignJWT } from "jose";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { TrpcContext } from "./_core/context";
import { createNetvalveFinancialAccess } from "./netvalvePaymentsAccess";

vi.mock("./db", () => ({ getUserByOpenId: vi.fn(() => { throw new Error("Real datastore forbidden"); }), getSuperAdminByEmail: vi.fn(() => { throw new Error("Real datastore forbidden"); }) }));
const SECRET = "financial-unit-test-secret-only-32-plus";
const NOW = Date.now();
const account = { id: 7, email: "synthetic@example.invalid", passwordHash: "synthetic-hash", createdAt: new Date(NOW - 100000), updatedAt: new Date(NOW - 100000) };
const user = { id: 3, openId: "synthetic-openid", email: "synthetic@example.invalid", role: "admin" };
function context(options: { user?: unknown; cookie?: string; origin?: string | null; site?: string; method?: string; headers?: Record<string, string> } = {}) {
  const setHeader = vi.fn();
  const ctx = { user: options.user ?? null, req: { method: options.method ?? "POST", headers: {
    ...(options.origin === null ? {} : { origin: options.origin ?? "https://medmethoddirect.com" }),
    cookie: options.cookie, "sec-fetch-site": options.site ?? "same-origin", ...options.headers,
  } }, res: { setHeader } } as unknown as TrpcContext;
  return { ctx, setHeader };
}
async function token(change: Record<string, unknown> = {}, key = SECRET) {
  return new SignJWT({ type: "super_admin", email: account.email, ...change })
    .setProtectedHeader({ alg: "HS256" }).setExpirationTime(Math.floor(NOW / 1000) + 7 * 86400).sign(new TextEncoder().encode(key + "_super_admin"));
}
function guard(options: { secret?: string; oauth?: unknown; admin?: unknown; fail?: boolean } = {}) {
  const oauthUser = vi.fn(async () => { if (options.fail) throw new Error("Lookup failed"); return (options.oauth === undefined ? user : options.oauth) as never; });
  const superAdmin = vi.fn(async () => { if (options.fail) throw new Error("Lookup failed"); return (options.admin === undefined ? account : options.admin) as never; });
  return { access: createNetvalveFinancialAccess({ secret: () => options.secret ?? SECRET, oauthUser, superAdmin, now: () => NOW }), oauthUser, superAdmin };
}
beforeEach(() => { vi.stubGlobal("fetch", vi.fn(() => { throw new Error("Network forbidden"); })); });
afterEach(() => { expect(fetch).not.toHaveBeenCalled(); vi.unstubAllGlobals(); });

describe("financial access uses current server accounts and same-origin mutation policy", () => {
  it("derives an OAuth actor from the fresh current admin account", async () => {
    const h = guard(), c = context({ user });
    expect(await h.access(c.ctx, true)).toEqual({ id: "oauth:3" });
    expect(h.oauthUser).toHaveBeenCalledWith("synthetic-openid");
    expect(c.setHeader).toHaveBeenCalledWith("Cache-Control", "no-store, private");
    expect(c.setHeader).toHaveBeenCalledWith("Referrer-Policy", "no-referrer");
  });
  it("accepts existing seven-day super-admin sessions without an iat field", async () => {
    const h = guard();
    expect(await h.access(context({ cookie: `sa_session=${await token()}` }).ctx, true)).toEqual({ id: "superadmin:7" });
    expect(h.superAdmin).toHaveBeenCalledWith(account.email);
  });
  it("accepts an explicit issued-at signed super-admin session", async () => {
    const h = guard();
    expect(await h.access(context({ cookie: `sa_session=${await token({ iat: Math.floor(NOW / 1000) - 10 })}` }).ctx, true)).toEqual({ id: "superadmin:7" });
  });
  it.each([1, 1000])("revokes a derived-issue session after an account change at issue plus %s ms", async delta => {
    const issuedAt = Math.floor(NOW / 1000) * 1000;
    const h = guard({ admin: { ...account, updatedAt: new Date(issuedAt + delta) } });
    await expect(h.access(context({ cookie: `sa_session=${await token()}` }).ctx, true)).rejects.toMatchObject({ code: "FORBIDDEN" });
  });
  it("accepts an account unchanged since the exact derived issue instant", async () => {
    const h = guard({ admin: { ...account, updatedAt: new Date(Math.floor(NOW / 1000) * 1000) } });
    expect(await h.access(context({ cookie: `sa_session=${await token()}` }).ctx, true)).toEqual({ id: "superadmin:7" });
  });
  it.each([3000, 8328])("accepts only the known project Preview origin on port %s", async port => {
    const origin = `https://${port}-iwgocu23tbk4fbm4omk8n-541ff8d3.sg2.manus.computer`;
    expect(await guard().access(context({ user, origin }).ctx, true)).toEqual({ id: "oauth:3" });
  });
  it.each([null, { ...user, role: "user" }, { ...user, id: 4 }])("denies missing, downgraded or mismatched current OAuth accounts %#", async current => {
    await expect(guard({ oauth: current }).access(context({ user }).ctx, true)).rejects.toMatchObject({ code: "FORBIDDEN" });
  });
  it("denies non-admin users and anonymous callers", async () => {
    for (const who of [null, { ...user, role: "user" }]) await expect(guard().access(context({ user: who }).ctx, true)).rejects.toMatchObject({ code: "FORBIDDEN" });
  });
  it.each(["", "short", " padded-secret-that-is-long-enough-for-check "])("rejects missing or weak signing configuration %#", async secret => {
    const h = guard({ secret });
    await expect(h.access(context({ user }).ctx, true)).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect(h.oauthUser).not.toHaveBeenCalled();
  });
  it.each([null, { ...account, email: "other@example.invalid" }, { ...account, updatedAt: new Date(NOW + 5000) }])("denies missing, mismatched or changed super-admin accounts %#", async current => {
    await expect(guard({ admin: current }).access(context({ cookie: `sa_session=${await token()}` }).ctx, true)).rejects.toMatchObject({ code: "FORBIDDEN" });
  });
  it("fails closed on account lookup errors", async () => {
    await expect(guard({ fail: true }).access(context({ user }).ctx, true)).rejects.toMatchObject({ code: "FORBIDDEN" });
  });
  it("rejects an invalid session signature", async () => {
    await expect(guard().access(context({ cookie: `sa_session=${await token({}, "wrong-test-signing-key")}` }).ctx, true)).rejects.toMatchObject({ code: "FORBIDDEN" });
  });
  it.each([{ type: "ordinary" }, { email: 1 }, { iat: Math.floor(NOW / 1000) + 30 }])("rejects wrong-type or invalid-time signed sessions %#", async change => {
    await expect(guard().access(context({ cookie: `sa_session=${await token(change)}` }).ctx, true)).rejects.toMatchObject({ code: "FORBIDDEN" });
  });
  it.each([null, "null", "https://attacker.example", "https://medmethoddirect.com.attacker.example"])("denies missing and untrusted mutation origins %#", async origin => {
    const h = guard();
    await expect(h.access(context({ user, origin }).ctx, true)).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect(h.oauthUser).not.toHaveBeenCalled();
  });
  it("denies cross-site financial mutations even with a trusted-looking origin", async () => {
    await expect(guard().access(context({ user, site: "cross-site" }).ctx, true)).rejects.toMatchObject({ code: "FORBIDDEN" });
  });
  it("denies a financial mutation sent as GET", async () => {
    await expect(guard().access(context({ user, method: "GET" }).ctx, true)).rejects.toMatchObject({ code: "FORBIDDEN" });
  });
  it("allows authenticated read-only queries without browser Origin", async () => {
    expect(await guard().access(context({ user, origin: null, method: "GET" }).ctx, false)).toEqual({ id: "oauth:3" });
  });
  it.each(["invalid", "open", "open-v1"])("never permits malformed or demo authorization headers %#", async value => {
    await expect(guard().access(context({ user, headers: { "x-mmd-tirz-demo": value } }).ctx, true)).rejects.toMatchObject({ code: "FORBIDDEN" });
  });
  it("never permits a malformed QA recording header", async () => {
    await expect(guard().access(context({ user, headers: { "x-mmd-tirz-hjtest": "invalid" } }).ctx, true)).rejects.toMatchObject({ code: "FORBIDDEN" });
  });
});
