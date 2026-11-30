import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { TRPCError } from "@trpc/server";
import type { Request } from "express";
import { ENV } from "./_core/env";
import {
  TIRZEPATIDE_LP_DEMO_HEADER,
  TIRZEPATIDE_LP_KERAGON_HEADER,
  verifyTirzepatideDemoCapability,
} from "./tirzepatideLpDemo";

export const TIRZEPATIDE_LP_HOTJAR_TEST_HEADER = "x-mmd-tirz-hjtest";
export const TIRZEPATIDE_LP_HOTJAR_TEST_TTL_MS = 7 * 24 * 60 * 60_000;
export const TIRZEPATIDE_LP_HOTJAR_CAPTURE_MS = 30 * 60_000;
const KEY_DOMAIN = "mmd:tirzepatide-lp:hotjar-test:v1:signing-key";
const TOKEN_DOMAIN = "mmd:tirzepatide-lp:hotjar-test:v1:capability\0";
const TOKEN_PATTERN = /^hj1\.([A-Za-z0-9_-]{43})\.([1-9]\d{12})\.([1-9]\d{12})\.([A-Za-z0-9_-]{43})$/;
const TOKEN_LENGTH = 4 + 43 + 1 + 13 + 1 + 13 + 1 + 43;
const unavailable = () => new TRPCError({ code: "FORBIDDEN", message: "Hotjar test authorization is unavailable or expired." });

export type TirzepatideHotjarTestInfo = {
  enabled: true;
  site_id: 6736717;
  mode: "sandbox";
  checkout: "simulated";
  /** Fixed UTC Unix-millisecond deadline for this successful server validation, not a sliding browser timer. */
  expires_at: number;
};
export type TirzepatideHotjarTestCapability = { token: string; expires_at: number };

function signingKey(): Buffer | null {
  const secret = process.env.JWT_SECRET ?? ENV.cookieSecret;
  if (!secret || !secret.trim()) return null;
  return createHmac("sha256", secret).update(KEY_DOMAIN).digest();
}
function signature(unsigned: string, demoToken: string, key: Buffer): Buffer {
  // The exact signed demo token is bound without embedding it in the capability.
  const context = createHash("sha256").update(demoToken).digest();
  return createHmac("sha256", key).update(TOKEN_DOMAIN).update(context).update("\0").update(unsigned).digest();
}
const validClock = (now: number) => Number.isSafeInteger(now) && /^[1-9]\d{12}$/.test(String(now));
const canonical32 = (value: string) => {
  const bytes = Buffer.from(value, "base64url");
  return bytes.length === 32 && bytes.toString("base64url") === value ? bytes : null;
};

/**
 * Server-only issuance for the explicitly authorized dummy QA link. No public issuer,
 * new secret, storage, logs or provider calls. Clocks/TTL are trusted server inputs only.
 * expires_at here is the capability deadline (at most seven days), NOT capture duration.
 */
export function issueTirzepatideHotjarTestCapability(
  demoToken: string,
  now = Date.now(),
  ttlMs = TIRZEPATIDE_LP_HOTJAR_TEST_TTL_MS,
): TirzepatideHotjarTestCapability {
  const demo = verifyTirzepatideDemoCapability(demoToken, now);
  const key = signingKey();
  if (!demo || !key || !validClock(now) || !Number.isSafeInteger(ttlMs) || ttlMs <= 0 || ttlMs > TIRZEPATIDE_LP_HOTJAR_TEST_TTL_MS) throw unavailable();
  const expires_at = Math.min(now + ttlMs, demo.expires_at);
  if (!validClock(expires_at) || expires_at <= now) throw unavailable();
  const unsigned = `hj1.${randomBytes(32).toString("base64url")}.${now}.${expires_at}`;
  return { token: `${unsigned}.${signature(unsigned, demoToken, key).toString("base64url")}`, expires_at };
}

/** Stateless verification. A valid QA token never authorizes an open, expired, or different demo. */
export function verifyTirzepatideHotjarTestCapability(
  token: string,
  demoToken: string,
  now = Date.now(),
): TirzepatideHotjarTestInfo | null {
  if (typeof token !== "string" || token.length !== TOKEN_LENGTH || !validClock(now)) return null;
  const match = TOKEN_PATTERN.exec(token);
  if (!match) return null;
  const [, nonce, issued, expiry, supplied] = match;
  const issued_at = Number(issued), expires_at = Number(expiry);
  if (!validClock(issued_at) || !validClock(expires_at) || issued_at > now || expires_at <= now || expires_at <= issued_at || expires_at - issued_at > TIRZEPATIDE_LP_HOTJAR_TEST_TTL_MS) return null;
  const demo = verifyTirzepatideDemoCapability(demoToken, now);
  const key = signingKey(), suppliedBytes = canonical32(supplied);
  if (!demo || expires_at > demo.expires_at || !key || !canonical32(nonce) || !suppliedBytes) return null;
  const unsigned = `hj1.${nonce}.${issued}.${expiry}`;
  if (!timingSafeEqual(suppliedBytes, signature(unsigned, demoToken, key))) return null;
  return { enabled: true, site_id: 6736717, mode: "sandbox", checkout: "simulated", expires_at: Math.min(now + TIRZEPATIDE_LP_HOTJAR_CAPTURE_MS, expires_at, demo.expires_at) };
}

/** Missing means OFF; every present invalid/empty/multiple value fails closed, never ordinary demo fallback. */
export function validateTirzepatideHotjarTestHeader(req: Pick<Request, "headers">, now = Date.now()): TirzepatideHotjarTestInfo | null {
  const token = req.headers[TIRZEPATIDE_LP_HOTJAR_TEST_HEADER];
  if (token === undefined) return null;
  const demo = req.headers[TIRZEPATIDE_LP_DEMO_HEADER];
  if (req.headers[TIRZEPATIDE_LP_KERAGON_HEADER] !== undefined || typeof token !== "string" || typeof demo !== "string") throw unavailable();
  const info = verifyTirzepatideHotjarTestCapability(token, demo, now);
  if (!info) throw unavailable();
  return info;
}

/** LP query entry only: duplicate/nested fields are not strings; no prefill, resume or Keragon mixing. */
export function validateTirzepatideHotjarTestQuery(req: Pick<Request, "query">, now = Date.now()): TirzepatideHotjarTestInfo | null {
  if (!Object.hasOwn(req.query, "hjtest")) return null;
  if (["prefill", "resume", "keragon"].some(field => Object.hasOwn(req.query, field))) throw unavailable();
  const token = req.query.hjtest, demo = req.query.demo;
  if (!Object.hasOwn(req.query, "demo") || typeof token !== "string" || typeof demo !== "string") throw unavailable();
  const info = verifyTirzepatideHotjarTestCapability(token, demo, now);
  if (!info) throw unavailable();
  return info;
}
