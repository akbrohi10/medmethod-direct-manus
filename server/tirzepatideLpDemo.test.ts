import { createHmac, randomBytes } from "node:crypto";
import type { Request } from "express";
import { TRPCError } from "@trpc/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const appEnv = vi.hoisted(() => ({ cookieSecret: "" }));
vi.mock("./_core/env", () => ({ ENV: appEnv }));

import {
  TIRZEPATIDE_LP_DEMO_HEADER,
  TIRZEPATIDE_LP_DEMO_TTL_MS,
  assertTirzepatideDemoOrder,
  issueTirzepatideDemoCapability,
  logTirzepatideLpDemoWouldSend,
  validateTirzepatideDemoHeader,
  verifyTirzepatideDemoCapability,
  type TirzepatideLpDemoLogTarget,
} from "./tirzepatideLpDemo";

const NOW = Date.UTC(2026, 10, 27, 20, 0, 0);
const originalSecret = process.env.JWT_SECRET;
function request(value?: string | string[]): Pick<Request, "headers"> {
  return { headers: value === undefined ? {} : { [TIRZEPATIDE_LP_DEMO_HEADER]: value } };
}
function expectForbidden(run: () => unknown, message: string) {
  try {
    run();
    throw new Error("Expected authorization rejection.");
  } catch (error) {
    expect(error).toBeInstanceOf(TRPCError);
    expect(error).toMatchObject({ code: "FORBIDDEN", message });
  }
}

beforeEach(() => {
  // Ephemeral test-only key; never read or print the actual application key.
  process.env.JWT_SECRET = randomBytes(32).toString("base64url");
  appEnv.cookieSecret = "";
});
afterEach(() => {
  if (originalSecret === undefined) delete process.env.JWT_SECRET;
  else process.env.JWT_SECRET = originalSecret;
  appEnv.cookieSecret = "";
  vi.restoreAllMocks();
});

describe("Tirzepatide LP signed demo capability", () => {
  it("issues a versioned 256-bit random capability with a fixed 90-day expiry", () => {
    const issued = issueTirzepatideDemoCapability(NOW);
    expect(issued.token).toMatch(/^v1\.[A-Za-z0-9_-]{43}\.[1-9]\d{12}\.[A-Za-z0-9_-]{43}$/);
    expect(issued.expires_at).toBe(NOW + 90 * 24 * 60 * 60_000);
    expect(TIRZEPATIDE_LP_DEMO_TTL_MS).toBe(90 * 24 * 60 * 60_000);
    expect(verifyTirzepatideDemoCapability(issued.token, NOW)).toEqual({ expires_at: issued.expires_at });
    expect(verifyTirzepatideDemoCapability(issued.token, issued.expires_at - 1)).toEqual({ expires_at: issued.expires_at });
    expect(issued.token).not.toContain(process.env.JWT_SECRET);
  });

  it("uses a new random nonce on every issue even at an identical timestamp", () => {
    const tokens = Array.from({ length: 100 }, () => issueTirzepatideDemoCapability(NOW).token);
    expect(new Set(tokens).size).toBe(tokens.length);
    expect(new Set(tokens.map(token => token.split(".")[1])).size).toBe(tokens.length);
    expect(tokens.every(token => verifyTirzepatideDemoCapability(token, NOW) !== null)).toBe(true);
  });

  it("rejects expired capabilities including the exact expiration boundary", () => {
    const issued = issueTirzepatideDemoCapability(NOW);
    expect(verifyTirzepatideDemoCapability(issued.token, issued.expires_at)).toBeNull();
    expect(verifyTirzepatideDemoCapability(issued.token, issued.expires_at + 1)).toBeNull();
    const old = issueTirzepatideDemoCapability(NOW - TIRZEPATIDE_LP_DEMO_TTL_MS - 1);
    expect(verifyTirzepatideDemoCapability(old.token, NOW)).toBeNull();
  });

  it("rejects validly signed tokens issued ahead of the verifier's clock", () => {
    expect(verifyTirzepatideDemoCapability(issueTirzepatideDemoCapability(NOW + 1).token, NOW)).toBeNull();
  });

  it("rejects forged version, nonce, expiry and signature independently", () => {
    const [version, nonce, expiry, signature] = issueTirzepatideDemoCapability(NOW).token.split(".");
    const alteredNonce = `${nonce[0] === "A" ? "B" : "A"}${nonce.slice(1)}`;
    const alteredSignature = `${signature[0] === "A" ? "B" : "A"}${signature.slice(1)}`;
    for (const token of [
      `v2.${nonce}.${expiry}.${signature}`, `${version}.${alteredNonce}.${expiry}.${signature}`,
      `${version}.${nonce}.${Number(expiry) - 1}.${signature}`, `${version}.${nonce}.${expiry}.${alteredSignature}`,
    ]) expect(verifyTirzepatideDemoCapability(token, NOW)).toBeNull();
  });

  it("does not accept signatures using the master key directly or another purpose", () => {
    const unsigned = issueTirzepatideDemoCapability(NOW).token.split(".").slice(0, 3).join(".");
    const key = process.env.JWT_SECRET!;
    for (const signature of [
      createHmac("sha256", key).update(unsigned).digest("base64url"),
      createHmac("sha256", key).update("mmd-normal-intake-test-v1").update(unsigned).digest("base64url"),
    ]) expect(verifyTirzepatideDemoCapability(`${unsigned}.${signature}`, NOW)).toBeNull();
  });

  it("rejects capabilities signed by a different app key", () => {
    const token = issueTirzepatideDemoCapability(NOW).token;
    process.env.JWT_SECRET = randomBytes(32).toString("base64url");
    expect(verifyTirzepatideDemoCapability(token, NOW)).toBeNull();
  });

  it("works statelessly using the same app key through ENV.cookieSecret fallback", () => {
    const issued = issueTirzepatideDemoCapability(NOW);
    appEnv.cookieSecret = process.env.JWT_SECRET!;
    delete process.env.JWT_SECRET;
    expect(verifyTirzepatideDemoCapability(issued.token, NOW)).toEqual({ expires_at: issued.expires_at });
    const fallbackIssued = issueTirzepatideDemoCapability(NOW);
    expect(verifyTirzepatideDemoCapability(fallbackIssued.token, NOW)).toEqual({ expires_at: fallbackIssued.expires_at });
  });

  it.each([undefined, null, 7, {}, [], "", "v1", "v1.a.b.c", " ", "A".repeat(100_000)])(
    "rejects malformed or wrong-length input case %#",
    value => expect(verifyTirzepatideDemoCapability(value as string, NOW)).toBeNull(),
  );

  it("rejects valid tokens with whitespace, padding, added segments and wrong lengths", () => {
    const token = issueTirzepatideDemoCapability(NOW).token;
    const [version, nonce, expiry, signature] = token.split(".");
    for (const malformed of [
      ` ${token}`, `${token} `, `${token}\n`, `${token}=`, `${token}.extra`, token.slice(1), token.slice(0, -1),
      `${version}.${nonce.slice(1)}.${expiry}.${signature}`, `${version}.${nonce}.${expiry.slice(1)}.${signature}`,
      `${version}.${nonce}.${expiry}.` + "!".repeat(43), `${version}.${nonce}.0${expiry.slice(1)}.${signature}`,
    ]) expect(verifyTirzepatideDemoCapability(malformed, NOW)).toBeNull();
  });

  it("rejects noncanonical base64url encodings even with the same decoded signature bytes", () => {
    const token = issueTirzepatideDemoCapability(NOW).token;
    const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
    const last = token.at(-1)!;
    const noncanonical = token.slice(0, -1) + alphabet[alphabet.indexOf(last) + 1];
    expect(Buffer.from(noncanonical.split(".")[3], "base64url")).toEqual(Buffer.from(token.split(".")[3], "base64url"));
    expect(verifyTirzepatideDemoCapability(noncanonical, NOW)).toBeNull();
  });

  it("fails closed when the app key is missing or explicitly empty", () => {
    const token = issueTirzepatideDemoCapability(NOW).token;
    delete process.env.JWT_SECRET;
    expect(verifyTirzepatideDemoCapability(token, NOW)).toBeNull();
    expect(() => issueTirzepatideDemoCapability(NOW)).toThrow("Demo authorization is unavailable.");
    appEnv.cookieSecret = randomBytes(32).toString("base64url");
    process.env.JWT_SECRET = "";
    expect(verifyTirzepatideDemoCapability(token, NOW)).toBeNull();
    expect(() => issueTirzepatideDemoCapability(NOW)).toThrow("Demo authorization is unavailable.");
  });

  it.each([NaN, Infinity, -1, 0, NOW + 0.5, Number.MAX_SAFE_INTEGER])("rejects unusable issuance clocks %#", now => {
    expect(() => issueTirzepatideDemoCapability(now)).toThrow("Demo authorization is unavailable.");
    expect(verifyTirzepatideDemoCapability(issueTirzepatideDemoCapability(NOW).token, now)).toBeNull();
  });

  it("supports the exact parent no-argument API using the server clock", () => {
    vi.spyOn(Date, "now").mockReturnValue(NOW);
    const issued = issueTirzepatideDemoCapability();
    expect(verifyTirzepatideDemoCapability(issued.token)).toEqual({ expires_at: issued.expires_at });
    expect(validateTirzepatideDemoHeader(request(issued.token))).toEqual({ expires_at: issued.expires_at });
  });
});

describe("Tirzepatide LP demo request authorization", () => {
  it("leaves absent or exactly empty headers in normal mode, even without a secret", () => {
    delete process.env.JWT_SECRET;
    expect(validateTirzepatideDemoHeader(request(), NOW)).toBeNull();
    expect(validateTirzepatideDemoHeader(request(""), NOW)).toBeNull();
  });

  it("classifies a valid capability from an Express-compatible request as demo", () => {
    expect(TIRZEPATIDE_LP_DEMO_HEADER).toBe("x-mmd-tirz-demo");
    const issued = issueTirzepatideDemoCapability(NOW);
    expect(validateTirzepatideDemoHeader(request(issued.token), NOW)).toEqual({ expires_at: issued.expires_at });
  });

  it("rejects every array form, including empty arrays and one otherwise valid token", () => {
    const token = issueTirzepatideDemoCapability(NOW).token;
    for (const value of [[], [""], [token], [token, token]]) {
      expectForbidden(() => validateTirzepatideDemoHeader(request(value), NOW), "Demo authorization is invalid or expired.");
    }
  });

  it("rejects forged, expired, whitespace and combined duplicate headers with a sanitized error", () => {
    const token = issueTirzepatideDemoCapability(NOW).token;
    const expired = issueTirzepatideDemoCapability(NOW - TIRZEPATIDE_LP_DEMO_TTL_MS).token;
    for (const value of ["sensitive-invalid-token", expired, " ", `Bearer ${token}`, `${token}, ${token}`]) {
      expectForbidden(() => validateTirzepatideDemoHeader(request(value), NOW), "Demo authorization is invalid or expired.");
    }
  });

  it("does not trust query, body or cookie demo flags", () => {
    const req = { headers: { cookie: "demo=true" }, query: { demo: "true" }, body: { demo_mode: true } };
    expect(validateTirzepatideDemoHeader(req, NOW)).toBeNull();
  });

  it("does not log issued tokens, incoming headers, failed authorization or secrets", () => {
    const logs = [vi.spyOn(console, "info"), vi.spyOn(console, "warn"), vi.spyOn(console, "error"), vi.spyOn(console, "log")];
    const token = issueTirzepatideDemoCapability(NOW).token;
    verifyTirzepatideDemoCapability(token, NOW);
    validateTirzepatideDemoHeader(request(token), NOW);
    expectForbidden(() => validateTirzepatideDemoHeader(request("private-header"), NOW), "Demo authorization is invalid or expired.");
    for (const log of logs) expect(log).not.toHaveBeenCalled();
  });
});

describe("Tirzepatide LP stored demo order guard", () => {
  const demo = () => ({ mode: "sandbox", is_test: true, demo_mode: true, fingerprint: "demo-checkout", internalOrderUUID: "dummy-order" });

  it("accepts only a sandbox test demo record and preserves the original record", () => {
    const record = demo();
    const before = { ...record };
    expect(assertTirzepatideDemoOrder(record)).toBeUndefined();
    expect(record).toEqual(before);
  });

  it.each([
    null, undefined, [], "order", {},
    { mode: "live", is_test: true, demo_mode: true }, { mode: "sandbox", is_test: false, demo_mode: true },
    { mode: "sandbox", is_test: true, demo_mode: false }, { mode: "sandbox", is_test: "true", demo_mode: true },
    { mode: "sandbox", is_test: true, demo_mode: 1 }, { mode: "sandbox", demo_mode: true }, { is_test: true, demo_mode: true },
  ])("rejects live, non-demo and incomplete stored records case %#", record => {
    expectForbidden(() => assertTirzepatideDemoOrder(record), "Demo order is unavailable.");
  });

  it("rejects admin webhook samples even though their flags look like demo records", () => {
    for (const record of [
      { ...demo(), adminSample: {} }, { ...demo(), adminSample: null }, { ...demo(), adminSample: false },
      { ...demo(), fingerprint: "admin-sample:dummy-id" },
    ]) expectForbidden(() => assertTirzepatideDemoOrder(record), "Demo order is unavailable.");
  });
});

describe("Tirzepatide LP neutral demo logging", () => {
  it("emits exactly one static console.info message per allowlisted integration", () => {
    const log = vi.spyOn(console, "info").mockImplementation(() => {});
    for (const target of ["Keragon", "GHL", "Spruce", "Meta", "Hotjar"] as const) logTirzepatideLpDemoWouldSend(target);
    expect(log.mock.calls).toEqual([
      ["[demo] would send Keragon"], ["[demo] would send GHL"], ["[demo] would send Spruce"],
      ["[demo] would send Meta"], ["[demo] would send Hotjar"],
    ]);
  });

  it("rejects arbitrary runtime values instead of logging them", () => {
    const log = vi.spyOn(console, "info").mockImplementation(() => {});
    for (const target of ["private@example.com", "https://secret.example.test", "constructor", "__proto__", null, {}]) {
      expect(() => logTirzepatideLpDemoWouldSend(target as TirzepatideLpDemoLogTarget)).toThrow("Demo log target is invalid.");
    }
    expect(log).not.toHaveBeenCalled();
  });
});
