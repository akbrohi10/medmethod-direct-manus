import { createHash, createHmac } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Request, Response } from "express";
import type { TrpcContext } from "./_core/context";
import type { TirzepatideLpLockedRecord } from "./tirzepatideLpPayment";
import type { TirzepatideLpOrderRecord } from "./tirzepatideLpRecords";

const h = vi.hoisted(() => {
  const records = new Map<string, TirzepatideLpOrderRecord>();
  return {
    records,
    store: {
      withRecord: vi.fn(async <T>(id: string, work: (locked: TirzepatideLpLockedRecord<TirzepatideLpOrderRecord>) => Promise<T>) => work({
        read: async () => structuredClone(records.get(id) ?? null),
        save: async record => { records.set(id, structuredClone(record)); },
      })),
      isConfigured: vi.fn(() => true), list: vi.fn(), findByOrderUUID: vi.fn(),
    },
    config: vi.fn(), shipping: vi.fn(), updateShipping: vi.fn(), samples: vi.fn(),
    create: vi.fn(), capture: vi.fn(), status: vi.fn(), complete: vi.fn(), restore: vi.fn(), resume: vi.fn(), retry: vi.fn(), delivery: vi.fn(), kick: vi.fn(), network: vi.fn(),
  };
});
vi.mock("./_core/env", () => ({ ENV: { cookieSecret: "hotjar-unit-test-fallback-only" } }));
vi.mock("./intakeTextPaymentService", () => ({ getIntakeTextPaymentConfig: h.config }));
vi.mock("./tirzepatideLpConfiguration", () => ({ getTirzepatideShippingConfig: h.shipping, updateTirzepatideShippingConfig: h.updateShipping }));
vi.mock("./tirzepatideLpAdminSamples", () => ({ sendTirzepatideAdminSamples: h.samples }));
vi.mock("./tirzepatideLpRuntime", () => ({
  tirzepatideLpStore: h.store, tirzepatideLpPayment: { capture: h.capture, status: h.status },
  createTirzepatideOrder: h.create, completeTirzepatideFile: h.complete, restoreTirzepatidePayment: h.restore,
  resumeTirzepatideFile: h.resume, retryTirzepatideDeclined: h.retry, getTirzepatideDelivery: h.delivery, kickTirzepatideDelivery: h.kick,
  tirzepatideLpOrigin: (req: Pick<Request, "headers">) => { if (req.headers.origin !== "https://medmethoddirect.com") throw new Error("Origin denied"); return "https://medmethoddirect.com"; },
}));

import { issueTirzepatideDemoCapability, verifyTirzepatideDemoCapability, TIRZEPATIDE_LP_DEMO_TTL_MS } from "./tirzepatideLpDemo";
import {
  issueTirzepatideHotjarTestCapability, verifyTirzepatideHotjarTestCapability,
  validateTirzepatideHotjarTestHeader, validateTirzepatideHotjarTestQuery,
  TIRZEPATIDE_LP_HOTJAR_TEST_TTL_MS, TIRZEPATIDE_LP_HOTJAR_CAPTURE_MS,
} from "./tirzepatideLpHotjarTest";
import { allowTirzepatideDemoPage } from "./tirzepatideLpDemoHttp";
import { tirzepatideLpRouter } from "./routers/tirzepatideLp";
import { GLP1_ROUTING_STATES } from "./tirzepatideLpShipping";

const NOW = Date.parse("2026-11-30T19:00:00.000Z");
const SECRET = "hotjar-unit-test-key-only";
const ID = "00000000-0000-4000-8000-000000000001";
const AUTH = { clientCheckoutUUID: ID, paymentToken: "A".repeat(43), paypalOrderId: "DEMONOPAYMENT" };
const request = (query: object) => ({ query } as Pick<Request, "query">);
const headers = (values: Record<string, unknown>) => ({ headers: values } as Pick<Request, "headers">);
function pair(now = NOW, ttl = TIRZEPATIDE_LP_HOTJAR_TEST_TTL_MS) {
  const demo = issueTirzepatideDemoCapability(now);
  return { demo, qa: issueTirzepatideHotjarTestCapability(demo.token, now, ttl) };
}
function qaHeaders(p = pair()) { return { "x-mmd-tirz-demo": p.demo.token, "x-mmd-tirz-hjtest": p.qa.token }; }
function info(expires_at = NOW + TIRZEPATIDE_LP_HOTJAR_CAPTURE_MS) { return { enabled: true, site_id: 6736717, mode: "sandbox", checkout: "simulated", expires_at }; }
function forbidden(work: () => unknown) { expect(work).toThrow(expect.objectContaining({ code: "FORBIDDEN" })); }
function response() {
  const values = new Map<string, string>();
  const res = { setHeader: vi.fn((key: string, value: string) => values.set(key, value)), status: vi.fn(), type: vi.fn(), send: vi.fn() };
  res.status.mockReturnValue(res); res.type.mockReturnValue(res); res.send.mockReturnValue(res);
  return { res: res as unknown as Response, raw: res, values };
}
function caller(values: Record<string, unknown> = {}, role?: "admin" | "user") {
  const ctx = { req: { headers: { origin: "https://medmethoddirect.com", ...values } }, res: { setHeader: vi.fn() }, user: role ? { role } : null } as unknown as TrpcContext;
  return tirzepatideLpRouter.createCaller(ctx);
}
function signedQa(demo: string, issued_at: number, expires_at: number, nonce = Buffer.alloc(32, 7).toString("base64url")) {
  const unsigned = `hj1.${nonce}.${issued_at}.${expires_at}`;
  const key = createHmac("sha256", SECRET).update("mmd:tirzepatide-lp:hotjar-test:v1:signing-key").digest();
  const signature = createHmac("sha256", key).update("mmd:tirzepatide-lp:hotjar-test:v1:capability\0").update(createHash("sha256").update(demo).digest()).update("\0").update(unsigned).digest("base64url");
  return `${unsigned}.${signature}`;
}
function phase1(change: Record<string, unknown> = {}) {
  return { first_name: "Demo", last_name: "Patient", email: "demo.patient@example.com", phone: "+14045550123", date_of_birth: "1985-01-15", state: "Georgia",
    biological_sex: "Female", primary_goal: "Sustainable Weight Loss", pregnancy_breastfeeding: "No", height_feet: 5, height_inches: 10, weight_lbs: 220, goal_weight_lbs: 170,
    medical_conditions: [], recent_upcoming_surgery: "No", surgery_details: "", prior_glp1_use: "Never Taken", medication_choice: "Tirzepatide", plan: "monthly",
    shipping_address_line1: "123 Demo St", shipping_address_line2: "", shipping_city: "Atlanta", shipping_state: "Georgia", shipping_zip: "30301", ...change };
}
function medical(change: Record<string, unknown> = {}) {
  return { current_medications: [{ name: "Metformin", dosage: "500 mg", directions: "" }, { name: "Vitamin D", dosage: "1000 IU", directions: "" }], medications_none: false,
    allergies_text: "", allergies_none: true, gastroparesis: "No", kidney_disease: "No", diabetic_retinopathy: "No", prior_weight_loss_surgery: "No", pregnancy_plans: "No",
    contraception: "None", flagged_details: {}, optional_notes: "Demo data only — no clinical submission.", consent_telehealth: true, consent_compounded: true,
    consent_terms_privacy: true, signature_typed_name: "Demo Patient", ...change };
}
let logSpies: ReturnType<typeof vi.spyOn>[];
beforeEach(() => {
  vi.clearAllMocks(); h.records.clear(); vi.stubEnv("JWT_SECRET", SECRET); vi.spyOn(Date, "now").mockReturnValue(NOW);
  h.network.mockImplementation(() => { throw new Error("Network forbidden"); }); vi.stubGlobal("fetch", h.network);
  logSpies = ["log", "info", "warn", "error", "debug"].map(key => vi.spyOn(console, key as "log").mockImplementation(() => {}));
  h.shipping.mockResolvedValue({ last_updated: "2026-11-30T18:00:00.000Z", priority: ["HoustonRx", "Promise", "West Egg"],
    routing: Object.fromEntries(GLP1_ROUTING_STATES.map(state => [state, { HoustonRx: "ACTIVE", Promise: "ACTIVE", "West Egg": "ACTIVE" }])),
    fees: { HoustonRx: { shipping_service: "Overnight", per_shipment_cents: 2500 }, Promise: { shipping_service: "Express Overnight", florida_per_shipment_cents: 2500, other_state_per_shipment_cents: 3000 }, "West Egg": { shipping_service: "Overnight cold-chain", per_vial_per_strength_cents: 3000 } },
    plans: { monthly: { shipments_in_plan: 1, vials_per_shipment: 1 }, quarter: { shipments_in_plan: 1, vials_per_shipment: 3 } } });
});
afterEach(() => {
  expect(h.network).not.toHaveBeenCalled();
  for (const spy of logSpies) expect(spy).not.toHaveBeenCalled();
  for (const mock of [h.config, h.create, h.capture, h.status, h.complete, h.restore, h.resume, h.retry, h.delivery, h.kick, h.samples]) expect(mock).not.toHaveBeenCalled();
  vi.restoreAllMocks(); vi.unstubAllGlobals(); vi.unstubAllEnvs();
});

describe("server-only token-bound Hotjar QA capability", () => {
  it("issues distinct canonical random-32-byte HMAC capabilities with a seven-day deadline", () => {
    const p = pair(), other = issueTirzepatideHotjarTestCapability(p.demo.token, NOW);
    expect(p.qa.expires_at).toBe(NOW + TIRZEPATIDE_LP_HOTJAR_TEST_TTL_MS);
    expect(p.qa.token).not.toBe(other.token);
    const parts = p.qa.token.split(".");
    expect(parts[0]).toBe("hj1"); expect(Buffer.from(parts[1], "base64url")).toHaveLength(32);
    expect(Buffer.from(parts[4], "base64url")).toHaveLength(32);
    expect(verifyTirzepatideHotjarTestCapability(p.qa.token, p.demo.token, NOW)).toEqual(info());
    expect(verifyTirzepatideDemoCapability(p.qa.token, NOW)).toBeNull();
    expect(verifyTirzepatideHotjarTestCapability(p.demo.token, p.demo.token, NOW)).toBeNull();
  });
  it("binds to the exact signed demo, rejects replay against a different valid demo, and exposes no secrets", () => {
    const p = pair(), otherDemo = issueTirzepatideDemoCapability(NOW).token;
    expect(verifyTirzepatideHotjarTestCapability(p.qa.token, otherDemo, NOW)).toBeNull();
    expect(verifyTirzepatideHotjarTestCapability(p.qa.token, "open", NOW)).toBeNull();
    const result = verifyTirzepatideHotjarTestCapability(p.qa.token, p.demo.token, NOW)!;
    expect(Object.keys(result).sort()).toEqual(["checkout", "enabled", "expires_at", "mode", "site_id"]);
    expect(JSON.stringify(result)).not.toContain(p.qa.token); expect(JSON.stringify(result)).not.toContain(p.demo.token);
    expect(JSON.stringify(result)).not.toContain(SECRET);
  });
  it("returns a fixed <=30-minute request deadline, shortened by QA or demo expiry", () => {
    const p = pair(NOW, 60_000);
    expect(verifyTirzepatideHotjarTestCapability(p.qa.token, p.demo.token, NOW)).toEqual(info(NOW + 60_000));
    const q = pair();
    const result = verifyTirzepatideHotjarTestCapability(q.qa.token, q.demo.token, NOW)!;
    const later = verifyTirzepatideHotjarTestCapability(q.qa.token, q.demo.token, NOW + 60_000)!;
    expect(result.expires_at).toBe(NOW + TIRZEPATIDE_LP_HOTJAR_CAPTURE_MS);
    expect(later.expires_at).toBe(NOW + 60_000 + TIRZEPATIDE_LP_HOTJAR_CAPTURE_MS);
    expect(result.expires_at).toBe(NOW + TIRZEPATIDE_LP_HOTJAR_CAPTURE_MS);
    const shortDemo = issueTirzepatideDemoCapability(NOW - TIRZEPATIDE_LP_DEMO_TTL_MS + 45_000);
    const shortQa = issueTirzepatideHotjarTestCapability(shortDemo.token, NOW);
    expect(shortQa.expires_at).toBe(shortDemo.expires_at);
    expect(verifyTirzepatideHotjarTestCapability(shortQa.token, shortDemo.token, NOW)).toEqual(info(NOW + 45_000));
  });
  it("rejects expired, future-issued, tampered and correctly signed excessive-lifetime capabilities", () => {
    const p = pair();
    expect(verifyTirzepatideHotjarTestCapability(p.qa.token, p.demo.token, p.qa.expires_at)).toBeNull();
    expect(verifyTirzepatideHotjarTestCapability(p.qa.token, p.demo.token, NOW - 1)).toBeNull();
    for (const index of [1, 2, 3, 4]) {
      const parts = p.qa.token.split(".");
      parts[index] = (parts[index][0] === "A" ? "B" : "A") + parts[index].slice(1);
      expect(verifyTirzepatideHotjarTestCapability(parts.join("."), p.demo.token, NOW)).toBeNull();
    }
    const invalidPeriods = [[NOW, NOW + TIRZEPATIDE_LP_HOTJAR_TEST_TTL_MS + 1], [NOW + 1, NOW + 100], [NOW, NOW], [NOW, NOW - 1]];
    for (const [issued, expiry] of invalidPeriods) expect(verifyTirzepatideHotjarTestCapability(signedQa(p.demo.token, issued, expiry), p.demo.token, NOW)).toBeNull();
    const expiredDemo = issueTirzepatideDemoCapability(NOW - TIRZEPATIDE_LP_DEMO_TTL_MS).token;
    expect(verifyTirzepatideHotjarTestCapability(signedQa(expiredDemo, NOW, NOW + 1000), expiredDemo, NOW)).toBeNull();
  });
  it("rejects malformed, noncanonical, alternate-secret, and invalid-clock values without logging", () => {
    const p = pair();
    for (const value of [undefined, null, [], {}, 1, "", "hj1.forged", p.qa.token + " ", p.qa.token.replace(/hj1/, "v1"), p.qa.token.replace(/\./, "..")]) {
      expect(verifyTirzepatideHotjarTestCapability(value as string, p.demo.token, NOW)).toBeNull();
    }
    const nonce = Buffer.alloc(32).toString("base64url");
    expect(verifyTirzepatideHotjarTestCapability(signedQa(p.demo.token, NOW, NOW + 1000, nonce.slice(0, -1) + "B"), p.demo.token, NOW)).toBeNull();
    for (const clock of [NaN, Infinity, 0, -1, NOW + 0.5, Number.MAX_SAFE_INTEGER]) {
      expect(verifyTirzepatideHotjarTestCapability(p.qa.token, p.demo.token, clock)).toBeNull();
      forbidden(() => issueTirzepatideHotjarTestCapability(p.demo.token, clock));
    }
    vi.stubEnv("JWT_SECRET", "different-unit-test-key");
    expect(verifyTirzepatideHotjarTestCapability(p.qa.token, p.demo.token, NOW)).toBeNull();
    vi.stubEnv("JWT_SECRET", "");
    expect(verifyTirzepatideHotjarTestCapability(p.qa.token, p.demo.token, NOW)).toBeNull();
    forbidden(() => issueTirzepatideHotjarTestCapability(p.demo.token, NOW));
  });
  it("bounds server TTL inputs, requires a valid signed demo, and supports the existing secret fallback", () => {
    const p = pair();
    for (const ttl of [0, -1, NaN, Infinity, 0.5, TIRZEPATIDE_LP_HOTJAR_TEST_TTL_MS + 1]) forbidden(() => issueTirzepatideHotjarTestCapability(p.demo.token, NOW, ttl));
    for (const demo of ["", "open", "forged", undefined]) forbidden(() => issueTirzepatideHotjarTestCapability(demo as string, NOW));
    vi.stubEnv("JWT_SECRET", undefined);
    const fallback = pair();
    expect(verifyTirzepatideHotjarTestCapability(fallback.qa.token, fallback.demo.token, NOW)).toEqual(info());
  });
});

describe("fail-closed header and query classification", () => {
  it("keeps normal/open/signed/Keragon flows OFF when hjtest is absent", () => {
    const p = pair();
    for (const query of [{}, { prefill: "demo" }, { demo: p.demo.token }, { demo: p.demo.token, keragon: "1" }, { hj: "1" }]) expect(validateTirzepatideHotjarTestQuery(request(query), NOW)).toBeNull();
    for (const value of [{}, { "x-mmd-tirz-demo": "open" }, { "x-mmd-tirz-demo": p.demo.token }, { "x-mmd-tirz-demo": p.demo.token, "x-mmd-tirz-keragon": "1" }]) expect(validateTirzepatideHotjarTestHeader(headers(value), NOW)).toBeNull();
  });
  it("accepts only a valid QA token plus its exact signed demo", () => {
    const p = pair();
    expect(validateTirzepatideHotjarTestHeader(headers(qaHeaders(p)), NOW)).toEqual(info());
    expect(validateTirzepatideHotjarTestQuery(request({ demo: p.demo.token, hjtest: p.qa.token }), NOW)).toEqual(info());
  });
  it("rejects empty, missing-demo, open, malformed, duplicated/nested, expired, and other-demo header entries", () => {
    const p = pair();
    for (const value of ["", "forged", [p.qa.token, p.qa.token], undefined]) {
      if (value !== undefined) forbidden(() => validateTirzepatideHotjarTestHeader(headers({ ...qaHeaders(p), "x-mmd-tirz-hjtest": value }), NOW));
    }
    for (const demo of [undefined, "", "open", "forged", [p.demo.token, p.demo.token], issueTirzepatideDemoCapability(NOW).token]) forbidden(() => validateTirzepatideHotjarTestHeader(headers({ ...qaHeaders(p), "x-mmd-tirz-demo": demo }), NOW));
    forbidden(() => validateTirzepatideHotjarTestHeader(headers(qaHeaders(p)), p.qa.expires_at));
  });
  it("rejects ANY present Keragon header with hjtest, even blank, zero, or multiple values", () => {
    const p = pair();
    for (const keragon of ["", "0", "1", ["1", "1"]]) forbidden(() => validateTirzepatideHotjarTestHeader(headers({ ...qaHeaders(p), "x-mmd-tirz-keragon": keragon }), NOW));
  });
  it("rejects any present invalid QA query without normal/open/signed fallback, duplicate fields, or forbidden query fields", () => {
    const p = pair(), valid = { demo: p.demo.token, hjtest: p.qa.token };
    for (const query of [
      { hjtest: "" }, { hjtest: p.qa.token }, { ...valid, hjtest: "forged" }, { ...valid, demo: "open" }, { ...valid, demo: "" },
      { ...valid, demo: [p.demo.token, p.demo.token] }, { ...valid, demo: { token: p.demo.token } }, { ...valid, hjtest: [p.qa.token, p.qa.token] },
      { ...valid, hjtest: { nested: p.qa.token } }, { ...valid, hjtest: undefined },
      ...["prefill", "resume", "keragon"].flatMap(field => ["", "0", "1", "demo", ["demo", "demo"], {}].map(value => ({ ...valid, [field]: value }))),
    ]) forbidden(() => validateTirzepatideHotjarTestQuery(request(query), NOW));
  });
});

const ordinaryDemoCsp = "default-src 'self'; script-src 'self' 'unsafe-inline'; connect-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; img-src 'self' data:; frame-src 'none'; object-src 'none'; worker-src 'none'; base-uri 'self'; form-action 'self'";
describe("scoped standalone QA CSP", () => {
  it("keeps normal responses untouched and open/signed demo CSP byte-for-byte unchanged", () => {
    const normal = response(); expect(allowTirzepatideDemoPage(request({}), normal.res)).toBe(true); expect(normal.raw.setHeader).not.toHaveBeenCalled();
    for (const query of [{ prefill: "demo" }, { demo: pair().demo.token }]) {
      const r = response(); expect(allowTirzepatideDemoPage(request(query), r.res)).toBe(true);
      expect(r.values.get("Content-Security-Policy")).toBe(ordinaryDemoCsp);
    }
  });
  it("permits only scoped Hotjar resources, self, Google fonts, and the exact verified script migration host", () => {
    const p = pair(), r = response();
    expect(allowTirzepatideDemoPage(request({ demo: p.demo.token, hjtest: p.qa.token }), r.res)).toBe(true);
    const csp = r.values.get("Content-Security-Policy")!;
    const directives = Object.fromEntries(csp.split("; ").map(value => { const [name, ...sources] = value.split(" "); return [name, sources]; }));
    const hotjar = ["https://hotjar.com", "https://*.hotjar.com", "https://hotjar.io", "https://*.hotjar.io"];
    expect(directives["script-src"]).toEqual(["'self'", "'unsafe-inline'", ...hotjar, "https://t.contentsquare.net"]);
    expect(directives["connect-src"]).toEqual(["'self'", ...hotjar, "wss://hotjar.com", "wss://*.hotjar.com", "wss://hotjar.io", "wss://*.hotjar.io"]);
    expect(directives["img-src"]).toEqual(["'self'", "data:", ...hotjar]); expect(directives["frame-src"]).toEqual(hotjar);
    expect(directives["style-src"]).toEqual(["'self'", "'unsafe-inline'", "https://fonts.googleapis.com", ...hotjar]);
    expect(directives["font-src"]).toEqual(["'self'", "https://fonts.gstatic.com", ...hotjar]);
    expect(csp).not.toMatch(/unsafe-eval|(?:^| )https:(?: |;|$)|(?:^| )wss:(?: |;|$)|paypal|facebook|meta|keragon|spruce|leadconnector|report-uri|report-to|\*\.contentsquare/);
    expect(r.values.get("Cache-Control")).toBe("no-store, private"); expect(r.values.get("Referrer-Policy")).toBe("no-referrer");
    expect(JSON.stringify([...r.values])).not.toContain(p.demo.token); expect(JSON.stringify([...r.values])).not.toContain(p.qa.token);
  });
  it("rejects invalid hjtest before ordinary/legacy demo fallback with deny-all 403 and no secrets", () => {
    const p = pair();
    for (const query of [{ hjtest: "" }, { hjtest: "forged" }, { demo: p.demo.token, hjtest: "forged" }, { prefill: "demo", hjtest: p.qa.token }, { demo: p.demo.token, hjtest: p.qa.token, resume: "" }, { demo: p.demo.token, hjtest: p.qa.token, keragon: "0" }]) {
      const r = response(); expect(allowTirzepatideDemoPage(request(query), r.res)).toBe(false);
      expect(r.raw.status).toHaveBeenCalledWith(403); expect(r.values.get("Content-Security-Policy")).toBe("default-src 'none'; frame-ancestors 'none'");
      expect(r.raw.send).toHaveBeenCalledWith(expect.stringContaining("No checkout was opened"));
      expect(JSON.stringify(r.raw.send.mock.calls)).not.toContain(p.qa.token); expect(JSON.stringify(r.raw.send.mock.calls)).not.toContain(p.demo.token);
    }
  });
  it("rejects valid paired QA on /resume without depending on query fields or invisible fragments", () => {
    const p = pair(), query = { demo: p.demo.token, hjtest: p.qa.token };
    for (const route of [{ path: "/resume" }, { path: "/RESUME/" }, { originalUrl: "/resume?demo=not-logged#resume" }]) {
      const r = response();
      expect(allowTirzepatideDemoPage({ ...request(query), ...route }, r.res)).toBe(false);
      expect(r.raw.status).toHaveBeenCalledWith(403);
    }
  });
});

describe("actual-router Hotjar QA authorization and isolation (no DB/network/provider)", () => {
  it("anonymous valid paired headers receive only the agreed public metadata", async () => {
    const p = pair();
    expect(await caller(qaHeaders(p)).hotjarTestInfo()).toEqual(info());
    const ordinary = await caller({ "x-mmd-tirz-demo": p.demo.token }).demoInfo();
    expect(ordinary).toEqual({ enabled: true, mode: "sandbox", checkout: "simulated", expires_at: p.demo.expires_at });
    expect(await caller({ "x-mmd-tirz-demo": "open" }).demoInfo()).toMatchObject({ checkout: "simulated" });
    expect(h.store.withRecord).not.toHaveBeenCalled(); expect(h.shipping).not.toHaveBeenCalled();
  });
  it("rejects absent/invalid/open/unpaired/expired capabilities and hostile origins before service work", async () => {
    const p = pair();
    for (const value of [{}, { "x-mmd-tirz-demo": p.demo.token }, { "x-mmd-tirz-demo": "open" }, { ...qaHeaders(p), "x-mmd-tirz-hjtest": "" },
      { ...qaHeaders(p), "x-mmd-tirz-demo": "open" }, { ...qaHeaders(p), "x-mmd-tirz-hjtest": [p.qa.token, p.qa.token] },
      { ...qaHeaders(p), "x-mmd-tirz-demo": issueTirzepatideDemoCapability(NOW).token }, { ...qaHeaders(p), origin: "https://evil.invalid" }]) {
      await expect(caller(value).hotjarTestInfo()).rejects.toMatchObject({ code: "FORBIDDEN" });
    }
    vi.mocked(Date.now).mockReturnValue(p.qa.expires_at);
    await expect(caller(qaHeaders(p)).hotjarTestInfo()).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect(h.store.withRecord).not.toHaveBeenCalled(); expect(h.shipping).not.toHaveBeenCalled();
  });
  it("rejects Keragon conflicts and invalid QA on every patient RPC rather than falling back", async () => {
    const p = pair();
    for (const values of [{ ...qaHeaders(p), "x-mmd-tirz-keragon": "1" }, { ...qaHeaders(p), "x-mmd-tirz-keragon": "" }, { ...qaHeaders(p), "x-mmd-tirz-hjtest": "forged" }]) {
      const api = caller(values);
      for (const work of [() => api.hotjarTestInfo(), () => api.demoInfo(), () => api.quote({ state: "Georgia", plan: "monthly" }),
        () => api.demoCheckout({ checkout_uuid: ID, phase1: phase1() }), () => api.demoComplete({ auth: AUTH, medical: medical() }),
        () => api.config({ demo_mode: false }), () => api.createOrder({ checkout_uuid: ID, phase1: phase1(), demo_mode: false }),
        () => api.capture(AUTH), () => api.status(AUTH), () => api.retryDeclined(AUTH), () => api.complete({ auth: AUTH, medical: medical() }),
        () => api.restore({ payment_token: AUTH.paymentToken }), () => api.resume({ token: AUTH.paymentToken })]) await expect(work()).rejects.toMatchObject({ code: "FORBIDDEN" });
    }
    expect(h.store.withRecord).not.toHaveBeenCalled(); expect(h.shipping).not.toHaveBeenCalled();
  });
  it("valid QA cannot access provider, resume, real records, or administrator operations even as admin", async () => {
    const api = caller(qaHeaders(), "admin");
    for (const work of [() => api.config({ demo_mode: false }), () => api.createOrder({ checkout_uuid: ID, phase1: phase1(), demo_mode: false }),
      () => api.capture(AUTH), () => api.status(AUTH), () => api.retryDeclined(AUTH), () => api.complete({ auth: AUTH, medical: medical() }),
      () => api.restore({ payment_token: AUTH.paymentToken }), () => api.resume({ token: AUTH.paymentToken }), () => api.issueDemoLink(),
      () => api.getShippingConfig(), () => api.getOrders(), () => api.updateShippingConfig({ config: {} }), () => api.resendKeragon({ order_id: ID }), () => api.sendTestEvents({ request_id: ID })]) await expect(work()).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect(h.store.withRecord).not.toHaveBeenCalled(); expect(h.store.list).not.toHaveBeenCalled(); expect(h.store.findByOrderUUID).not.toHaveBeenCalled();
  });
  it("permits dummy-only simulated checkout/completion and quote, with no provider, delivery, or Keragon", async () => {
    const api = caller(qaHeaders());
    expect(await api.quote({ state: "Georgia", plan: "monthly" })).toMatchObject({ served: true, total: "174.00" });
    const result = await api.demoCheckout({ checkout_uuid: ID, phase1: phase1() });
    expect(result.receipt).toMatchObject({ mode: "sandbox", is_test: true, simulated: true, payment_verified: false, captureId: null });
    expect(await api.demoComplete({ auth: result.auth, medical: medical() })).toEqual({ status: "completed" });
    expect(h.records.get(ID)).toMatchObject({ mode: "sandbox", demo_mode: true, is_test: true, demoSimulation: { status: "completed" }, createAttempts: 0, captureAttempts: 0 });
    for (const field of ["verifiedPayment", "outbox", "deliveries", "documents", "adminSample"]) expect(Object.hasOwn(h.records.get(ID)!, field)).toBe(false);
  });
  it("denies real identities/free text before creating records and refuses completion of a non-dummy simulation", async () => {
    const api = caller(qaHeaders());
    for (const change of [{ first_name: "Real" }, { email: "patient@example.invalid" }, { phone: "+15555550100" }, { date_of_birth: "1990-01-01" },
      { shipping_address_line1: "456 Patient Avenue" }, { surgery_details: "Private clinical note" }]) await expect(api.demoCheckout({ checkout_uuid: ID, phase1: phase1(change) })).rejects.toMatchObject({ code: "FORBIDDEN" });
    for (const change of [{ signature_typed_name: "Real Patient" }, { optional_notes: "Private clinical note" }, { contraception: "Private" }, { allergies_text: "Private", allergies_none: false },
      { flagged_details: { conditions: "Private" } }, { current_medications: [{ name: "Private medication", dosage: "500 mg" }] }]) await expect(api.demoComplete({ auth: AUTH, medical: medical(change) })).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect(h.store.withRecord).not.toHaveBeenCalled();
    // Existing ordinary demo remains editable; that record can never be resumed through the recording QA context.
    const p = pair(), ordinary = caller({ "x-mmd-tirz-demo": p.demo.token });
    const result = await ordinary.demoCheckout({ checkout_uuid: ID, phase1: phase1({ first_name: "Other" }) });
    await expect(caller(qaHeaders(p)).demoComplete({ auth: result.auth, medical: medical() })).rejects.toMatchObject({ code: "BAD_REQUEST" });
    expect(h.records.get(ID)?.demoSimulation?.status).toBe("checkout_complete");
  });
});
