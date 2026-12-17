import { parse as parseCookie } from "cookie";
import { jwtVerify } from "jose";
import { TRPCError } from "@trpc/server";
import { getSuperAdminByEmail, getUserByOpenId } from "./db";
import { ENV } from "./_core/env";
import type { TrpcContext } from "./_core/context";
import { validateTirzepatideHotjarTestHeader } from "./tirzepatideLpHotjarTest";
import { validateTirzepatideDemoHeader, isTirzepatideOpenDemoHeader } from "./tirzepatideLpDemo";

const ALLOWED = new Set(["https://medmethoddirect.com", "https://www.medmethoddirect.com", "https://medmethod-kywclyds.manus.space", "https://3000-iwgocu23tbk4fbm4omk8n-541ff8d3.sg2.manus.computer", "https://8328-iwgocu23tbk4fbm4omk8n-541ff8d3.sg2.manus.computer"]);
const deny = (): never => { throw new TRPCError({ code: "FORBIDDEN", message: "Payment administrator access is required." }); };
export type FinancialActor = { id: string };
export type FinancialAccessDependencies = {
  secret?: () => string;
  oauthUser?: typeof getUserByOpenId;
  superAdmin?: typeof getSuperAdminByEmail;
  now?: () => number;
};

/** Independent financial policy: no change to shared login/session behavior. */
export function createNetvalveFinancialAccess(deps: FinancialAccessDependencies = {}) {
  return async (ctx: TrpcContext, mutation: boolean): Promise<FinancialActor> => {
    ctx.res.setHeader("Cache-Control", "no-store, private");
    ctx.res.setHeader("Referrer-Policy", "no-referrer");
    if (validateTirzepatideHotjarTestHeader(ctx.req) || isTirzepatideOpenDemoHeader(ctx.req)) return deny();
    try { if (validateTirzepatideDemoHeader(ctx.req)) return deny(); } catch { return deny(); }
    if (mutation) {
      const origin = ctx.req.headers.origin;
      if (typeof origin !== "string" || !ALLOWED.has(origin)) return deny();
      if (ctx.req.headers["sec-fetch-site"] === "cross-site") return deny();
      if (ctx.req.method !== "POST") return deny();
    }
    const secret = (deps.secret ?? (() => ENV.cookieSecret))();
    if (!secret || secret.length < 32 || secret.trim() !== secret) return deny();
    try {
      if (ctx.user?.role === "admin") {
        const current = await (deps.oauthUser ?? getUserByOpenId)(ctx.user.openId);
        if (!current || current.id !== ctx.user.id || current.role !== "admin") return deny();
        return { id: `oauth:${current.id}` };
      }
      const token = parseCookie(ctx.req.headers.cookie ?? "").sa_session;
      if (!token) return deny();
      const { payload } = await jwtVerify(token, new TextEncoder().encode(secret + "_super_admin"), { algorithms: ["HS256"] });
      if (payload.type !== "super_admin" || typeof payload.email !== "string" || typeof payload.exp !== "number") return deny();
      const current = await (deps.superAdmin ?? getSuperAdminByEmail)(payload.email);
      if (!current || current.email.toLowerCase() !== payload.email.toLowerCase()) return deny();
      const issuedAt = typeof payload.iat === "number" ? payload.iat : payload.exp - 7 * 24 * 60 * 60;
      const now = (deps.now ?? Date.now)();
      if (!Number.isFinite(issuedAt) || issuedAt > Math.floor(now / 1000) + 5 || payload.exp <= now / 1000) return deny();
      // Password/account changes invalidate older seven-day sessions for money-moving actions.
      if (current.updatedAt.getTime() > issuedAt * 1000) return deny();
      return { id: `superadmin:${current.id}` };
    } catch { return deny(); }
  };
}
export const requireNetvalveFinancialActor = createNetvalveFinancialAccess();
