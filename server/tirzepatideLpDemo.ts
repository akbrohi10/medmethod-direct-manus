import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { TRPCError } from "@trpc/server";
import type { Request } from "express";
import { ENV } from "./_core/env";

export const TIRZEPATIDE_LP_DEMO_HEADER = "x-mmd-tirz-demo";
export const TIRZEPATIDE_LP_DEMO_TTL_MS = 90 * 24 * 60 * 60_000;

const KEY_DOMAIN = "mmd:tirzepatide-lp:demo:v1:signing-key";
const TOKEN_DOMAIN = "mmd:tirzepatide-lp:demo:v1:capability\0";
const TOKEN_PATTERN = /^v1\.([A-Za-z0-9_-]{43})\.([1-9]\d{12})\.([A-Za-z0-9_-]{43})$/;
const TOKEN_LENGTH = "v1.".length + 43 + 1 + 13 + 1 + 43;
const INVALID_AUTHORIZATION = "Demo authorization is invalid or expired.";

export type TirzepatideDemoAuthorization = {
  /** UTC Unix milliseconds, not a client-local date. */
  expires_at: number;
};
export type TirzepatideDemoCapability = TirzepatideDemoAuthorization & { token: string };

function signingKey(): Buffer | null {
  // Reuse the app's server-only secret: no new secret, token, account or table.
  const secret = process.env.JWT_SECRET ?? ENV.cookieSecret;
  if (!secret || !secret.trim()) return null;
  return createHmac("sha256", secret).update(KEY_DOMAIN).digest();
}

function signature(unsigned: string, key: Buffer): Buffer {
  return createHmac("sha256", key).update(TOKEN_DOMAIN).update(unsigned).digest();
}

function validClock(now: number): boolean {
  return Number.isSafeInteger(now) && now > 0;
}

/**
 * Server-only issuance. The caller MUST be a protected, admin-authorized route.
 * Never place this bearer capability in logs, source, storage, or public config.
 * It is stateless and remains valid across app instances sharing JWT_SECRET.
 * The optional server clock is for deterministic tests, never client input.
 */
export function issueTirzepatideDemoCapability(now = Date.now()): TirzepatideDemoCapability {
  const key = signingKey();
  if (!key) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Demo authorization is unavailable." });
  const expires_at = now + TIRZEPATIDE_LP_DEMO_TTL_MS;
  if (!validClock(now) || !Number.isSafeInteger(expires_at) || !/^[1-9]\d{12}$/.test(String(expires_at))) {
    throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Demo authorization is unavailable." });
  }
  const unsigned = `v1.${randomBytes(32).toString("base64url")}.${expires_at}`;
  return { token: `${unsigned}.${signature(unsigned, key).toString("base64url")}`, expires_at };
}

/** Pure verification: malformed, forged, expired or differently signed tokens fail closed. */
export function verifyTirzepatideDemoCapability(token: string, now = Date.now()): TirzepatideDemoAuthorization | null {
  if (typeof token !== "string" || token.length !== TOKEN_LENGTH || !validClock(now)) return null;
  const match = TOKEN_PATTERN.exec(token);
  if (!match) return null;
  const [, nonce, expiry, supplied] = match;
  const expires_at = Number(expiry);
  if (!Number.isSafeInteger(expires_at) || expires_at <= now || expires_at > now + TIRZEPATIDE_LP_DEMO_TTL_MS) return null;
  const key = signingKey();
  if (!key) return null;
  // Enforce canonical base64url: don't accept alternate encodings of the same bytes.
  const nonceBytes = Buffer.from(nonce, "base64url");
  const suppliedBytes = Buffer.from(supplied, "base64url");
  if (nonceBytes.length !== 32 || nonceBytes.toString("base64url") !== nonce || suppliedBytes.length !== 32 || suppliedBytes.toString("base64url") !== supplied) return null;
  const unsigned = `v1.${nonce}.${expiry}`;
  return timingSafeEqual(suppliedBytes, signature(unsigned, key)) ? { expires_at } : null;
}

/**
 * Express-compatible context classifier. Missing/empty means the normal flow;
 * a present invalid capability is an authorization failure, never normal flow.
 * No query/body flags or cookies are trusted here. The capability is header-only.
 */
export function validateTirzepatideDemoHeader(req: Pick<Request, "headers">, now = Date.now()): TirzepatideDemoAuthorization | null {
  const value = req.headers[TIRZEPATIDE_LP_DEMO_HEADER];
  if (value === undefined || value === "" || value === TIRZEPATIDE_LP_OPEN_DEMO_VALUE) return null;
  const authorization = typeof value === "string" ? verifyTirzepatideDemoCapability(value, now) : null;
  if (!authorization) throw new TRPCError({ code: "FORBIDDEN", message: INVALID_AUTHORIZATION });
  return authorization;
}

export const TIRZEPATIDE_LP_KERAGON_HEADER = "x-mmd-tirz-keragon";
export const TIRZEPATIDE_LP_OPEN_DEMO_VALUE = "open";
/** Open `?prefill=demo` marker. Grants ONLY the isolated simulation; never provider/real-record access. */
export function isTirzepatideOpenDemoHeader(req: Pick<Request, "headers">): boolean {
  return req.headers[TIRZEPATIDE_LP_DEMO_HEADER] === TIRZEPATIDE_LP_OPEN_DEMO_VALUE;
}
const openHits = new Map<string, number[]>();
/** Small per-client in-memory abuse limit for open-demo record creation. */
export function openDemoRateLimitOk(key: string, now = Date.now(), max = 40, windowMs = 60 * 60_000): boolean {
  const recent = (openHits.get(key) ?? []).filter(t => now - t < windowMs);
  if (recent.length >= max) { openHits.set(key, recent); return false; }
  recent.push(now); openHits.set(key, recent);
  if (openHits.size > 5000) openHits.forEach((v, k) => { if (!v.some((t: number) => now - t < windowMs)) openHits.delete(k); });
  return true;
}

export type TirzepatideDemoOrder = {
  readonly mode: "sandbox";
  readonly is_test: true;
  readonly demo_mode: true;
  readonly adminSample?: undefined;
};

/**
 * Apply to the stored record before demo capture, restore or completion.
 * Header authorization alone MUST NOT grant access to live/non-demo orders.
 * Admin webhook samples are a separate feature and must never be demo orders.
 */
export function assertTirzepatideDemoOrder(record: unknown): asserts record is TirzepatideDemoOrder {
  if (typeof record !== "object" || record === null || Array.isArray(record)) {
    throw new TRPCError({ code: "FORBIDDEN", message: "Demo order is unavailable." });
  }
  const candidate = record as Record<string, unknown>;
  if (candidate.mode !== "sandbox" || candidate.is_test !== true || candidate.demo_mode !== true || candidate.adminSample !== undefined ||
      (typeof candidate.fingerprint === "string" && candidate.fingerprint.startsWith("admin-sample:"))) {
    throw new TRPCError({ code: "FORBIDDEN", message: "Demo order is unavailable." });
  }
}

const DEMO_LOG_MESSAGES = Object.freeze({
  Keragon: "[demo] would send Keragon",
  GHL: "[demo] would send GHL",
  Spruce: "[demo] would send Spruce",
  Meta: "[demo] would send Meta",
  Hotjar: "[demo] would send Hotjar",
});
export type TirzepatideLpDemoLogTarget = keyof typeof DEMO_LOG_MESSAGES;

/** Static allowlisted messages only: no tokens, patient data, IDs, URLs or payloads. */
export function logTirzepatideLpDemoWouldSend(target: TirzepatideLpDemoLogTarget): void {
  if (typeof target !== "string" || !Object.prototype.hasOwnProperty.call(DEMO_LOG_MESSAGES, target)) {
    throw new Error("Demo log target is invalid.");
  }
  console.info(DEMO_LOG_MESSAGES[target]);
}
