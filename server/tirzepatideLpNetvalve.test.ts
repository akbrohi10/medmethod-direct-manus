import { randomUUID } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  createTirzepatideLpNetvalvePaymentService, getTirzepatideLpNetvalveConfig, initializeTirzepatideLpNetvalveFields,
  type TirzepatideLpNetvalveConfig, type TirzepatideLpNetvalveDependencies, type TirzepatideLpNetvalvePaymentRecord,
} from "./tirzepatideLpNetvalve";
import { TirzepatideLpPaymentError, type TirzepatideLpCaptureInput, type TirzepatideLpCreateResult,
  type TirzepatideLpLockedRecord, type TirzepatideLpPaymentRecord, type TirzepatideLpPaymentStore,
  type TirzepatideLpValidatedInput } from "./tirzepatideLpPayment";

// Only synthetic data and injected fetch. No environment files, real gateway, credentials, or charges.
type Snapshot = { first_name: string; last_name: string; email: string; phone: string;
  shipping_state: string; shipping_address_line1: string; answers: { note: string } };
type PaymentRecord = TirzepatideLpNetvalvePaymentRecord<Snapshot>;
const clone = <T>(v: T): T => structuredClone(v);
class MemoryStore implements TirzepatideLpPaymentStore<TirzepatideLpPaymentRecord<Snapshot>> {
  records = new Map<string, PaymentRecord>();
  queues = new Map<string, Promise<unknown>>();
  saves: PaymentRecord[] = [];
  failSave?: (r: PaymentRecord) => boolean;
  async withRecord<U>(key: string, work: (l: TirzepatideLpLockedRecord<TirzepatideLpPaymentRecord<Snapshot>>) => Promise<U>): Promise<U> {
    const next = (this.queues.get(key) ?? Promise.resolve()).catch(() => undefined).then(() => work({
      read: async () => this.records.has(key) ? clone(this.records.get(key)!) : null,
      save: async r => {
        if (this.failSave?.(r as PaymentRecord)) throw new Error("PRIVATE STORAGE FAILURE");
        this.saves.push(clone(r)); this.records.set(key, clone(r));
      },
    }));
    this.queues.set(key, next); return next;
  }
  get record() { return [...this.records.values()][0]; }
  replace(changes: Partial<PaymentRecord>) { this.records.set(this.record.clientCheckoutUUID, { ...this.record, ...changes }); }
}
function input(): TirzepatideLpValidatedInput<Snapshot> {
  return { clientCheckoutUUID: randomUUID(), plan: "monthly", is_test: false, snapshot: { first_name: "Synthetic", last_name: "Tester",
    email: "synthetic@example.invalid", phone: "+15555550100", shipping_state: "Virginia", shipping_address_line1: "1 Test Way",
    answers: { note: "PRIVATE CLINICAL ANSWER NEVER TO GATEWAY" } } };
}
const CONFIG: TirzepatideLpNetvalveConfig = { mode: "sandbox", apiKey: "SYNTHETIC API KEY", clientId: "SYNTHETIC CLIENT", siteId: "synthetic-site-001" };
const LIVE_CONFIG: TirzepatideLpNetvalveConfig = { mode: "live", apiKey: "SYNTHETIC LIVE API KEY", clientId: "SYNTHETIC LIVE CLIENT", siteId: "synthetic-live-site-001" };
const CONFIGS = { sandbox: CONFIG, live: LIVE_CONFIG };
const HPF_TOKEN = "735be51c-350a-4d91-af8a-f26300804a9b";
const integrity = `sha384-${Buffer.alloc(48, 7).toString("base64")}`;
const SDK_ORIGIN = "https://tokenfield.uat.sandbox-netvalve.com";
const SDK_PATH = "/sdk/index.Nyitz3U2.js";
const SDK_QUERY = `version=1.0&correlationId=synthetic-correlation&paymentToken=${HPF_TOKEN}&jwtToken=SYNTHETIC_JWT`;
const SDK_SRC = `${SDK_ORIGIN}${SDK_PATH}?${SDK_QUERY}`;
function fieldsRaw() {
  return { responseCode: "GTW_1003", netvalveScriptSrc: SDK_SRC,
    integrity, paymentToken: HPF_TOKEN, jwtToken: "SYNTHETIC_JWT", traceID: "PRIVATE TRACE", responseMessage: "PRIVATE RESPONSE", extra: true };
}
function setup(initialMode: TirzepatideLpNetvalveConfig["mode"] = "sandbox") {
  let selectedMode = initialMode;
  let time = 1_800_000_000_000;
  const store = new MemoryStore(), calls: {url: string; method: string; body?: any; headers: Headers}[] = [];
  let sale: any = { transactionID: 100001, responseCode: "GTW_1000", responseCodeType: "APPROVED" };
  let unavailable: "sale" | "inquiry" | "order" | undefined, hang = false;
  let mutate: ((v: any, kind: "inquiry" | "order") => void) | undefined;
  const http = vi.fn(async (url: string | URL | Request, init: RequestInit = {}) => {
    const call = { url: String(url), method: init.method ?? "GET", body: init.body ? JSON.parse(String(init.body)) : undefined, headers: new Headers(init.headers) };
    calls.push(call);
    const expectedConfig = CONFIGS[store.record.mode];
    expect(call.url.startsWith(expectedConfig.mode === "live" ? "https://api.netvalve.com/" : "https://payment-api.uat.sandbox-netvalve.com/")).toBe(true);
    expect(init.redirect).toBe("error"); expect(init.signal).toBeInstanceOf(AbortSignal);
    expect(call.headers.get("netvalve-api-key")).toBe(expectedConfig.apiKey);
    expect(call.headers.get("netvalve-client-id")).toBe(expectedConfig.clientId);
    expect(call.headers.has("idempotency-key")).toBe(false); expect(call.headers.has("PayPal-Request-Id")).toBe(false);
    if (call.url.endsWith("/sale")) {
      expect(call.method).toBe("POST"); expect(store.record.captureAttempts).toBe(1);
      expect(store.record.state).toBe("capture_uncertain"); expect(store.record.firstCaptureAttemptAt).toBeDefined();
      expect(store.record.netvalve?.reconciliationReason).toBe("sale_outcome_unknown");
      if (unavailable === "sale") { if (hang) return new Promise<Response>(() => {}); throw new Error("PRIVATE LOST ACK"); }
      return new Response(JSON.stringify(sale));
    }
    expect(call.method).toBe("GET"); expect(store.record.netvalveTransactionId).toBeDefined();
    const kind = call.url.includes("/inquiry?") ? "inquiry" : "order";
    if (unavailable === kind) { if (hang) return new Promise<Response>(() => {}); throw new Error("PRIVATE READ ERROR"); }
    const id = store.record.netvalveTransactionId;
    const v: any = kind === "inquiry" ? { transactionID: id, responseCodeType: "APPROVED", responseCode: "GTW_1000", transactionType: "SALE",
      amount: store.record.totalCents / 100, currency: "USD", siteId: expectedConfig.siteId, midId: 91 } : {
      clientOrderId: store.record.paypalOrderId, currency: "USD", orderAmount: store.record.totalCents / 100,
      transactions: [{ transactionId: id, transactionType: "SALE", status: "APPROVED", amount: store.record.totalCents / 100, currency: "USD" }],
    };
    mutate?.(v, kind); return new Response(JSON.stringify(v));
  }) as unknown as typeof globalThis.fetch;
  const validate = vi.fn(async raw => clone(raw) as TirzepatideLpValidatedInput<Snapshot>);
  const quoteShipping = vi.fn(async context => {
    expect(Object.isFrozen(context)).toBe(true); expect(Object.isFrozen(context.snapshot)).toBe(true);
    expect(Object.isFrozen(context.snapshot.answers)).toBe(true); expect(context.mode).toBe(selectedMode); expect(context.is_test).toBe(selectedMode === "sandbox");
    return { shippingCents: 725 };
  });
  const config = vi.fn((savedMode?: TirzepatideLpNetvalveConfig["mode"]) => clone(CONFIGS[savedMode ?? selectedMode]));
  const log = vi.fn(), onVerified = vi.fn(() => ({ forbidden: "CLINICAL OUTBOX" }));
  const deps: TirzepatideLpNetvalveDependencies<Snapshot> = { store, validate, quoteShipping, config, fetch: http, now: () => time,
    providerTimeoutMs: 15, log, onVerified };
  const service = createTirzepatideLpNetvalvePaymentService(deps);
  return { store, calls, deps, service, validate, quoteShipping, config, log, onVerified,
    select(mode: TirzepatideLpNetvalveConfig["mode"]) { selectedMode = mode; },
    sale(v: any) { sale = v; }, unavailable(v?: typeof unavailable, h = false) { unavailable = v; hang = h; }, mutate(fn?: typeof mutate) { mutate = fn; },
    advance(ms: number) { time += ms; }, sales() { return calls.filter(c => c.method === "POST"); } };
}
function auth(raw: TirzepatideLpValidatedInput<Snapshot>, c: TirzepatideLpCreateResult, token: string | null = HPF_TOKEN): TirzepatideLpCaptureInput {
  return { clientCheckoutUUID: raw.clientCheckoutUUID, paymentToken: c.paymentToken, paypalOrderId: c.paypalOrderId,
    ...(token ? { netvalvePaymentToken: token } : {}) };
}
async function prepared(s: ReturnType<typeof setup>) { const raw = input(), c = await s.service.create(raw); return { raw, c, a: auth(raw, c) }; }
beforeEach(() => {
  // Never let a configuration test inspect session-provided real credentials or its selected mode.
  vi.stubEnv("TIRZ_LP_NETVALVE_MODE", undefined);
  for (const [mode, c] of Object.entries(CONFIGS)) {
    vi.stubEnv(`TIRZ_LP_NETVALVE_${mode.toUpperCase()}_API_KEY`, c.apiKey);
    vi.stubEnv(`TIRZ_LP_NETVALVE_${mode.toUpperCase()}_CLIENT_ID`, c.clientId);
    vi.stubEnv(`TIRZ_LP_NETVALVE_${mode.toUpperCase()}_SITE_ID`, c.siteId);
  }
});
afterEach(() => { vi.unstubAllEnvs(); vi.restoreAllMocks(); });

describe("isolated NetValve sandbox configuration and secure hosted fields", () => {
  it("reads only dedicated sandbox values and ignores a shared/live setting", () => {
    vi.stubEnv("TIRZ_LP_NETVALVE_SANDBOX_API_KEY", CONFIG.apiKey); vi.stubEnv("TIRZ_LP_NETVALVE_SANDBOX_CLIENT_ID", CONFIG.clientId);
    vi.stubEnv("TIRZ_LP_NETVALVE_SANDBOX_SITE_ID", CONFIG.siteId); vi.stubEnv("PAYMENT_MODE", "live");
    expect(getTirzepatideLpNetvalveConfig()).toEqual(CONFIG);
  });
  it.each(["TIRZ_LP_NETVALVE_SANDBOX_API_KEY", "TIRZ_LP_NETVALVE_SANDBOX_CLIENT_ID", "TIRZ_LP_NETVALVE_SANDBOX_SITE_ID"])("rejects missing %s without fallback", key => {
    vi.stubEnv("TIRZ_LP_NETVALVE_SANDBOX_API_KEY", CONFIG.apiKey); vi.stubEnv("TIRZ_LP_NETVALVE_SANDBOX_CLIENT_ID", CONFIG.clientId);
    vi.stubEnv("TIRZ_LP_NETVALVE_SANDBOX_SITE_ID", CONFIG.siteId); vi.stubEnv(key, "");
    expect(() => getTirzepatideLpNetvalveConfig()).toThrow(TirzepatideLpPaymentError);
  });
  it("initializes with a server GET, validates genuine-style sandbox SDK metadata, and only returns five safe fields", async () => {
    const fetch = vi.fn(async (url, init) => {
      expect(url).toBe("https://payment-api.uat.sandbox-netvalve.com/hpf/initializeSession"); expect(init.method).toBe("GET"); expect(init.body).toBeUndefined();
      const h = new Headers(init.headers); expect(h.get("netvalve-api-key")).toBe(CONFIG.apiKey); expect(h.get("netvalve-client-id")).toBe(CONFIG.clientId);
      return new Response(JSON.stringify(fieldsRaw()));
    });
    const result = await initializeTirzepatideLpNetvalveFields({ config: () => CONFIG, fetch: fetch as any });
    expect(result).toEqual({ provider: "netvalve", mode: "sandbox", scriptSrc: fieldsRaw().netvalveScriptSrc, integrity, paymentToken: HPF_TOKEN });
    expect(Object.keys(result).sort()).toEqual(["integrity", "mode", "paymentToken", "provider", "scriptSrc"]);
    expect(JSON.stringify(result)).not.toContain(CONFIG.apiKey); expect(JSON.stringify(result)).not.toContain("PRIVATE");
  });
  it.each([
    { responseCode: "GTW_2000" }, { integrity: "a9d74bfb-12d6-422c-a230-fdcc351afc52" }, { integrity: "sha384-abc123xyz" },
    { integrity: `sha256-${Buffer.alloc(48).toString("base64")}` }, { paymentToken: "4111111111111111" },
    { netvalveScriptSrc: null }, { netvalveScriptSrc: 123 },
  ])("fails closed for invalid hosted fields metadata %#", async change => {
    await expect(initializeTirzepatideLpNetvalveFields({ config: () => CONFIG, fetch: vi.fn(async () => new Response(JSON.stringify({ ...fieldsRaw(), ...change }))) as any }))
      .rejects.toMatchObject({ code: "payment_binding_rejected" });
  });
  it.each([
    ["malformed absolute", "https://[invalid"],
    ["relative", `${SDK_PATH}?${SDK_QUERY}`],
    ["protocol-relative", `//tokenfield.uat.sandbox-netvalve.com${SDK_PATH}?${SDK_QUERY}`],
    ["script protocol", "javascript:alert(1)"],
    ["host suffix lookalike", SDK_SRC.replace(SDK_ORIGIN, `${SDK_ORIGIN}.evil.invalid`)],
    ["host prefix lookalike", SDK_SRC.replace(SDK_ORIGIN, "https://evil-tokenfield.uat.sandbox-netvalve.com")],
    ["other sandbox subdomain", SDK_SRC.replace(SDK_ORIGIN, "https://payment-api.uat.sandbox-netvalve.com")],
    ["other sandbox environment", SDK_SRC.replace(SDK_ORIGIN, "https://tokenfield.dev.sandbox-netvalve.com")],
    ["nested tokenfield subdomain", SDK_SRC.replace(SDK_ORIGIN, "https://nested.tokenfield.uat.sandbox-netvalve.com")],
    ["live origin", SDK_SRC.replace(SDK_ORIGIN, "https://cdn.netvalve.com")],
    ["insecure origin", SDK_SRC.replace("https:", "http:")],
    ["username", SDK_SRC.replace("https://", "https://attacker@")],
    ["password", SDK_SRC.replace("https://", "https://attacker:secret@")],
    ["nondefault port", SDK_SRC.replace(SDK_ORIGIN, `${SDK_ORIGIN}:8443`)],
    ["trailing-dot origin", SDK_SRC.replace(SDK_ORIGIN, `${SDK_ORIGIN}.`)],
    ["fragment", `${SDK_SRC}#sdk`],
    ["unversioned script", SDK_SRC.replace(SDK_PATH, "/sdk/index.js")],
    ["unrelated script", SDK_SRC.replace(SDK_PATH, "/sdk/other.Nyitz3U2.js")],
    ["missing build", SDK_SRC.replace(SDK_PATH, "/sdk/index..js")],
    ["dotted build", SDK_SRC.replace(SDK_PATH, "/sdk/index.build.extra.js")],
    ["wrong directory", SDK_SRC.replace(SDK_PATH, "/other/index.Nyitz3U2.js")],
    ["nested directory", SDK_SRC.replace(SDK_PATH, "/sdk/nested/index.Nyitz3U2.js")],
    ["encoded directory", SDK_SRC.replace(SDK_PATH, "/%73dk/index.Nyitz3U2.js")],
    ["encoded build separator", SDK_SRC.replace(SDK_PATH, "/sdk/index.build%2Fextra.js")],
    ["wrong extension", SDK_SRC.replace(SDK_PATH, "/sdk/index.Nyitz3U2.mjs")],
    ["trailing path", SDK_SRC.replace(SDK_PATH, `${SDK_PATH}/extra`)],
    ["missing query", `${SDK_ORIGIN}${SDK_PATH}`],
    ["missing paymentToken", SDK_SRC.replace(`paymentToken=${HPF_TOKEN}&`, "")],
    ["wrong paymentToken", SDK_SRC.replace(HPF_TOKEN, "735be51c-350a-4d91-af8a-f26300804a9c")],
    ["unexpected query key", `${SDK_SRC}&callback=synthetic`],
    ["wrong-case query key", SDK_SRC.replace("jwtToken=", "JwtToken=")],
    ["encoded duplicate query key", `${SDK_SRC}&%76ersion=2`],
    ...["version", "correlationId", "paymentToken", "jwtToken"].map(key => [`duplicate ${key}`, `${SDK_SRC}&${key}=duplicate`]),
    ["oversized browser URL", SDK_SRC.replace("SYNTHETIC_JWT", "x".repeat(8192))],
  ])("rejects %s SDK URLs before returning provider metadata", async (_label, netvalveScriptSrc) => {
    const fetch = vi.fn(async () => new Response(JSON.stringify({ ...fieldsRaw(), netvalveScriptSrc })));
    await expect(initializeTirzepatideLpNetvalveFields({ config: () => CONFIG, fetch: fetch as any }))
      .rejects.toMatchObject({ code: "payment_binding_rejected" });
    expect(fetch).toHaveBeenCalledTimes(1);
  });
  it.each([
    ["all documented query keys", SDK_SRC],
    ["future build with safe hash characters", SDK_SRC.replace(SDK_PATH, "/sdk/index.Future_build-2027.js")],
    ["only required payment binding", `${SDK_ORIGIN}${SDK_PATH}?paymentToken=${HPF_TOKEN}`],
    ["reordered and encoded query values", `${SDK_ORIGIN}${SDK_PATH}?jwtToken=SYNTHETIC%2BJWT%2F%3D&paymentToken=${HPF_TOKEN}&correlationId=synthetic%20correlation&version=2`],
  ])("accepts %s without replacing the SDK URL or SRI", async (_label, netvalveScriptSrc) => {
    const result = await initializeTirzepatideLpNetvalveFields({ config: () => CONFIG,
      fetch: vi.fn(async () => new Response(JSON.stringify({ ...fieldsRaw(), netvalveScriptSrc }))) as any });
    expect(result).toEqual({ provider: "netvalve", mode: "sandbox", scriptSrc: netvalveScriptSrc, integrity, paymentToken: HPF_TOKEN });
  });
  it.each(["sha256", "sha384", "sha512"])("accepts supported %s integrity", async algorithm => {
    const size = {sha256:32,sha384:48,sha512:64}[algorithm]!;
    const raw = { ...fieldsRaw(), integrity: `${algorithm}-${Buffer.alloc(size).toString("base64")}` };
    expect((await initializeTirzepatideLpNetvalveFields({ config: () => CONFIG, fetch: vi.fn(async () => new Response(JSON.stringify(raw))) as any })).integrity).toBe(raw.integrity);
  });
  it("sanitizes network errors and bounds stalled initialization", async () => {
    await expect(initializeTirzepatideLpNetvalveFields({ config: () => CONFIG, fetch: vi.fn(async () => { throw new Error("PRIVATE SECRET"); }) as any }))
      .rejects.toMatchObject({code:"provider_unavailable"});
    await expect(initializeTirzepatideLpNetvalveFields({ config: () => CONFIG, providerTimeoutMs: 5, fetch: vi.fn(() => new Promise(() => {})) as any }))
      .rejects.toMatchObject({code:"provider_unavailable"});
  });
});

describe("NetValve local immutable checkout preparation", () => {
  it.each(["monthly", "quarter"] as const)("locks server %s price and explicit shipping, without contacting gateway", async plan => {
    const s = setup(), raw = {...input(),plan}, c = await s.service.create(raw);
    expect(c.amount).toBe(plan === "monthly" ? "156.25" : "306.25"); expect(c.shipping_fee).toBe("7.25");
    expect(c.mode).toBe("sandbox"); expect(c.is_test).toBe(true); expect(c.paymentToken).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(c.paypalOrderId).toBe(`NV${c.internalOrderUUID.replace(/-/g, "").toUpperCase()}`);
    expect(s.store.record.provider).toBe("netvalve"); expect(s.store.record.captureAttempts).toBe(0); expect(s.calls).toHaveLength(0);
    expect(s.store.record.netvalve?.siteId).toBe(CONFIG.siteId); expect(JSON.stringify(s.store.record)).not.toContain(CONFIG.apiKey);
    expect(JSON.stringify(s.store.record)).not.toContain(CONFIG.clientId);
  });
  it("does not re-quote same checkout, but rejects changed clinical inputs", async () => {
    const s = setup(), {raw,c} = await prepared(s);
    expect(await s.service.create(clone(raw))).toEqual(c); expect(s.quoteShipping).toHaveBeenCalledTimes(1);
    const changed = clone(raw); changed.snapshot.answers.note = "CHANGED";
    await expect(s.service.create(changed)).rejects.toMatchObject({code:"changed_input"});
    raw.snapshot.answers.note = "MUTATED"; expect(s.store.record.snapshot.answers.note).not.toBe("MUTATED"); expect(s.calls).toHaveLength(0);
  });
  it("canonicalizes UUID case and snapshot key ordering under the same checkout lock", async () => {
    const s = setup(), {raw,c} = await prepared(s);
    const same = {...raw,clientCheckoutUUID:raw.clientCheckoutUUID.toUpperCase(),snapshot:Object.fromEntries(Object.entries(raw.snapshot).reverse())};
    expect(await s.service.create(same)).toEqual(c); expect(s.store.records.size).toBe(1);
  });
  it("serializes concurrent creates through the supplied store", async () => {
    const s = setup(), raw = input(); const results = await Promise.all(Array.from({length:8}, () => s.service.create(clone(raw))));
    expect(new Set(results.map(c => c.internalOrderUUID)).size).toBe(1); expect(s.quoteShipping).toHaveBeenCalledTimes(1); expect(s.calls).toHaveLength(0);
  });
  it.each([-1,0.5,NaN,Infinity,Number.MAX_SAFE_INTEGER])("rejects invalid shipping %s", async shippingCents => {
    const s = setup(); s.deps.quoteShipping = async () => ({shippingCents});
    await expect(createTirzepatideLpNetvalvePaymentService(s.deps).create(input())).rejects.toMatchObject({code:"shipping_unavailable"});
    expect(s.calls).toHaveLength(0); expect(s.store.records.size).toBe(0);
  });
  it("requires explicit shipping and permits an explicit zero quote", async () => {
    const s = setup(); delete s.deps.quoteShipping;
    await expect(createTirzepatideLpNetvalvePaymentService(s.deps).create(input())).rejects.toMatchObject({code:"shipping_not_configured"});
    s.deps.quoteShipping = async () => ({shippingCents:0}); expect((await createTirzepatideLpNetvalvePaymentService(s.deps).create(input())).amount).toBe("149.00");
  });
  it("bounds shipping timeout and masks errors", async () => {
    const s = setup(); s.deps.quoteShipping = () => new Promise(() => {});
    await expect(createTirzepatideLpNetvalvePaymentService(s.deps).create(input())).rejects.toMatchObject({code:"shipping_unavailable"});
    expect(s.store.records.size).toBe(0); expect(s.calls).toHaveLength(0);
  });
  it.each(["amount","currency","totalCents","shipping_fee","card","card_number","cvv","cardSecurityCode","cardExpireMonth","payment_source","netvalvePaymentToken"])("rejects raw card/price/token key %s before validation", async key => {
    const s = setup(), raw = input(); (raw.snapshot as any)[key] = "RAW FORBIDDEN";
    await expect(s.service.create(raw)).rejects.toMatchObject({code:"invalid_input"}); expect(s.validate).not.toHaveBeenCalled(); expect(s.calls).toHaveLength(0);
  });
  it("rejects non-JSON, accessors, prototypes, cyclic, oversized, or deep input", async () => {
    const cycle: any = {}; cycle.self = cycle; let deep: any = {}; for(let i=0;i<30;i++) deep={nested:deep};
    const accessor = Object.defineProperty({},"value",{enumerable:true,get(){throw Error("MUST NOT RUN");}});
    for (const raw of [undefined,new Date(),{x:NaN},{x:undefined},cycle,deep,accessor,{x:"x".repeat(256001)},JSON.parse('{"__proto__":{}}')]) {
      const s = setup(); await expect(s.service.create(raw)).rejects.toMatchObject({code:"invalid_input"}); expect(s.calls).toHaveLength(0);
    }
  });
  it("revalidates parent outputs and sanitized validator failures", async () => {
    const s = setup(); s.deps.validate = async () => {throw Error("PRIVATE CLINICAL VALIDATION");};
    await expect(createTirzepatideLpNetvalvePaymentService(s.deps).create(input())).rejects.toMatchObject({code:"invalid_input"});
    s.deps.validate = async raw => ({...(raw as any),snapshot:{amount:1}});
    await expect(createTirzepatideLpNetvalvePaymentService(s.deps).create(input())).rejects.toMatchObject({code:"invalid_input"});
  });
  it("rejects invalid injected configuration and nonpositive provider timeout", async () => {
    const s = setup(); s.deps.config = () => ({...CONFIG,mode:"LIVE"} as any);
    await expect(createTirzepatideLpNetvalvePaymentService(s.deps).create(input())).rejects.toMatchObject({code:"not_configured"});
    expect(() => createTirzepatideLpNetvalvePaymentService({...s.deps,providerTimeoutMs:0})).toThrow(); expect(s.calls).toHaveLength(0);
  });
});

describe("NetValve durable one-attempt Sale and native reconciliation", () => {
  it("verifies native transaction/site/amount/order using GETs, and never invokes Sandbox clinical hooks/outbox", async () => {
    const s = setup(), {a,c} = await prepared(s), r = await s.service.capture(a);
    expect(r).toEqual({...c,paymentToken:undefined,provider:"netvalve",captureId:"100001",status:"COMPLETED"});
    expect(s.calls.map(c=>c.method)).toEqual(["POST","GET","GET"]); expect(s.sales()).toHaveLength(1);
    expect(s.calls[1].url).toContain("/inquiry?transactionId=100001"); expect(s.calls[2].url).toContain("/order?transactionId=100001");
    const post = s.sales()[0].body;
    expect(post).toEqual({amount:156.25,currency:"USD",siteId:CONFIG.siteId,clientOrderId:c.paypalOrderId,orderDesc:"MedMethod Direct",
      paymentType:"CARD",paymentToken:HPF_TOKEN,customerFirstName:"Synthetic",customerLastName:"Tester",customerEmail:"synthetic@example.invalid",customerPhone:"+15555550100"});
    expect(JSON.stringify(post)).not.toContain("PRIVATE CLINICAL"); expect(JSON.stringify(post)).not.toContain("shipping");
    expect(post.midId).toBeUndefined(); expect(post.netvalveMidId).toBeUndefined(); expect(post.level3Data).toBeUndefined();
    expect(s.store.record.netvalveTransactionId).toBe("100001"); expect(s.store.record.verifiedPayment?.provider).toBe("netvalve");
    expect(s.store.record.outbox).toBeUndefined(); expect(s.onVerified).not.toHaveBeenCalled(); expect(s.log).toHaveBeenCalledTimes(1);
    expect(s.store.saves.some(r=>r.netvalveTransactionId==="100001" && !r.verifiedPayment)).toBe(true);
    expect(JSON.stringify(s.store.record)).not.toContain(HPF_TOKEN);
  });
  it("preserves verified cached success without config, lookup, Sale or clinical side effects", async () => {
    const s = setup(), {a} = await prepared(s), first = await s.service.capture(a), count = s.calls.length;
    s.deps.config = () => {throw Error("CONFIG OFFLINE");}; const fresh = createTirzepatideLpNetvalvePaymentService(s.deps);
    expect(await fresh.capture(a)).toEqual(first); expect(await fresh.status(a)).toEqual(first); expect(s.calls).toHaveLength(count);
    expect(s.log).toHaveBeenCalledTimes(1); expect(s.onVerified).not.toHaveBeenCalled();
  });
  it("serializes concurrent capture across two service instances sharing the durable lock", async () => {
    const s = setup(), {a} = await prepared(s), other = createTirzepatideLpNetvalvePaymentService(s.deps);
    const results = await Promise.all(Array.from({length:10},(_,i)=>(i%2?s.service:other).capture(clone(a))));
    expect(results.every(r=>r.status==="COMPLETED")).toBe(true); expect(s.sales()).toHaveLength(1);
  });
  it("status before first Sale is read-only and needs no SDK token", async () => {
    const s = setup(), {raw,c} = await prepared(s);
    expect((await s.service.status(auth(raw,c,null))).status).toBe("PENDING"); expect(s.calls).toHaveLength(0);
    await expect(s.service.capture(auth(raw,c,null))).rejects.toMatchObject({code:"invalid_input"}); expect(s.sales()).toHaveLength(0);
  });
  it.each([false,true])("unknown/lost or hung Sale response cannot be replayed even days later (hung=%s)", async h => {
    const s = setup(), {a,raw,c} = await prepared(s); s.unavailable("sale",h);
    expect((await s.service.capture(a)).status).toBe("PENDING"); expect(s.store.record.state).toBe("capture_uncertain");
    expect(s.store.record.captureAttempts).toBe(1); expect(s.store.record.netvalveTransactionId).toBeUndefined();
    s.unavailable(); s.advance(7*24*60*60_000);
    const restart = createTirzepatideLpNetvalvePaymentService(s.deps);
    expect((await restart.capture({...a,netvalvePaymentToken:randomUUID()})).status).toBe("PENDING");
    expect((await restart.status(auth(raw,c,null))).status).toBe("PENDING"); expect(await restart.create(raw)).toEqual(c);
    expect(s.sales()).toHaveLength(1); expect(s.store.record.verifiedPayment).toBeUndefined(); expect(s.onVerified).not.toHaveBeenCalled();
  });
  it.each(["inquiry","order"] as const)("persists Sale ID before failed %s and later reconciles read-only", async kind => {
    const s = setup(), {a} = await prepared(s); s.unavailable(kind);
    expect((await s.service.capture(a)).status).toBe("PENDING"); expect(s.store.record.netvalveTransactionId).toBe("100001");
    expect(s.store.record.netvalve?.reconciliationReason).toBe("inquiry_unavailable"); s.unavailable();
    expect((await createTirzepatideLpNetvalvePaymentService(s.deps).status(a)).status).toBe("COMPLETED"); expect(s.sales()).toHaveLength(1);
  });
  it("APPROVED Sale without exact native ID never verifies or re-Sales", async () => {
    const s = setup(), {a} = await prepared(s); s.sale({responseCode:"GTW_1000",responseCodeType:"APPROVED"});
    expect((await s.service.capture(a)).status).toBe("PENDING"); expect(s.store.record.netvalve?.reconciliationReason).toBe("transaction_id_missing");
    expect((await s.service.capture(a)).status).toBe("PENDING"); expect(s.sales()).toHaveLength(1); expect(s.calls).toHaveLength(1);
  });
  it.each(["GTW_2000","BNK_3001"])("definitive decline %s uses exact existing sanitized text and blocks repeated Sale", async code => {
    const s = setup(), {a} = await prepared(s); s.sale({transactionID:100002,responseCode:code,responseCodeType:"DECLINED",responseMessage:"PRIVATE BANK DETAIL"});
    await expect(s.service.capture(a)).rejects.toMatchObject({code:"declined",message:"Your card was declined. Please check the details or try a different card."});
    expect(s.store.record.state).toBe("declined"); expect(s.store.record.netvalveTransactionId).toBe("100002");
    await expect(s.service.capture({...a,netvalvePaymentToken:randomUUID()})).rejects.toMatchObject({code:"declined"});
    await expect(s.service.status(a)).rejects.toMatchObject({code:"declined"}); expect(s.sales()).toHaveLength(1); expect(s.onVerified).not.toHaveBeenCalled();
  });
  it("an unknown code with DECLINED text is not proof of unpaid status", async () => {
    const s = setup(), {a} = await prepared(s); s.sale({responseCode:"UNKNOWN",responseCodeType:"DECLINED",responseMessage:"Declined"});
    expect((await s.service.capture(a)).status).toBe("PENDING"); expect(s.store.record.state).toBe("capture_uncertain");
  });
  it("pending read result remains unverified and cannot trigger another Sale", async () => {
    const s = setup(), {a} = await prepared(s); s.mutate((v,k)=>{if(k==="inquiry"){v.responseCodeType="PENDING";v.responseCode="GTW_1002";}});
    expect((await s.service.capture(a)).status).toBe("PENDING"); expect(s.store.record.netvalve?.reconciliationReason).toBe("inquiry_not_final");
    expect((await s.service.capture(a)).status).toBe("PENDING"); expect(s.sales()).toHaveLength(1);
  });
  it("accepts OpenAPI SUCCESS inquiry category only with exact approval and matching native APPROVED transaction", async () => {
    const s = setup(), {a} = await prepared(s); s.mutate((v,k)=>{if(k==="inquiry")v.responseCodeType="SUCCESS";});
    expect((await s.service.capture(a)).status).toBe("COMPLETED"); expect(s.sales()).toHaveLength(1);
  });
  it.each([400,422,500])("HTTP %s decline-looking errors remain uncertain and never replay Sale", async status => {
    const s = setup(), {a} = await prepared(s), request = vi.fn(async () => new Response(JSON.stringify({
      responseCode:"BNK_3001",responseCodeType:"DECLINED",responseMessage:"PRIVATE ERROR"}),{status}));
    const service=createTirzepatideLpNetvalvePaymentService({...s.deps,fetch:request as any});
    expect((await service.capture(a)).status).toBe("PENDING"); expect(s.store.record.state).toBe("capture_uncertain");
    expect((await service.capture(a)).status).toBe("PENDING"); expect(request).toHaveBeenCalledTimes(1);
  });
  it("malformed Sale body remains uncertain and never replays", async () => {
    const s = setup(), {a} = await prepared(s), request=vi.fn(async()=>new Response("not JSON PRIVATE"));
    const service=createTirzepatideLpNetvalvePaymentService({...s.deps,fetch:request as any});
    expect((await service.capture(a)).status).toBe("PENDING"); expect((await service.capture(a)).status).toBe("PENDING");
    expect(request).toHaveBeenCalledTimes(1); expect(s.store.record.verifiedPayment).toBeUndefined();
  });
  it("malformed inquiry body preserves transaction ID for later read-only reconciliation", async () => {
    const s = setup(), {a} = await prepared(s), original=s.deps.fetch!;
    const request=vi.fn(async(url:any,init:any)=>String(url).includes("/inquiry?")?new Response("not JSON"):original(url,init));
    const service=createTirzepatideLpNetvalvePaymentService({...s.deps,fetch:request as any});
    expect((await service.capture(a)).status).toBe("PENDING"); expect(s.store.record.netvalveTransactionId).toBe("100001");
    expect(s.store.record.netvalve?.reconciliationReason).toBe("inquiry_unavailable");
    expect((await s.service.status(a)).status).toBe("COMPLETED"); expect(s.sales()).toHaveLength(1);
  });
  it("save failure before claim prevents Sale and may safely retry when no claim was committed", async () => {
    const s = setup(), {a} = await prepared(s); s.store.failSave=r=>r.captureAttempts===1;
    await expect(s.service.capture(a)).rejects.toMatchObject({code:"storage_unavailable"}); expect(s.sales()).toHaveLength(0);
    expect(s.store.record.captureAttempts).toBe(0); s.store.failSave=undefined;
    expect((await s.service.capture(a)).status).toBe("COMPLETED"); expect(s.sales()).toHaveLength(1);
  });
  it("save failure after Sale cannot cause duplicate charge or prematurely report success", async () => {
    const s = setup(), {a} = await prepared(s); s.store.failSave=r=>!!r.netvalveTransactionId;
    await expect(s.service.capture(a)).rejects.toMatchObject({code:"storage_unavailable"}); expect(s.sales()).toHaveLength(1);
    expect(s.store.record.captureAttempts).toBe(1); expect(s.store.record.verifiedPayment).toBeUndefined();
    s.store.failSave=undefined; expect((await s.service.capture(a)).status).toBe("PENDING"); expect(s.sales()).toHaveLength(1);
  });
  it("failed verified commit leaves claimed ID for safe later GET reconciliation", async () => {
    const s = setup(), {a} = await prepared(s); s.store.failSave=r=>!!r.verifiedPayment;
    await expect(s.service.capture(a)).rejects.toMatchObject({code:"storage_unavailable"}); expect(s.store.record.netvalveTransactionId).toBe("100001");
    expect(s.store.record.verifiedPayment).toBeUndefined(); s.store.failSave=undefined;
    expect((await s.service.status(a)).status).toBe("COMPLETED"); expect(s.sales()).toHaveLength(1);
  });
});

describe("NetValve observed Sandbox Sold reconciliation without inquiry transactionType", () => {
  async function observed(mutate?: (v: any, kind: "inquiry" | "order") => void) {
    const s = setup();
    s.quoteShipping.mockResolvedValue({ shippingCents: 2500 });
    const preparedInput = await prepared(s);
    // Synthetic previously claimed Sale; every operation in this suite must be a read-only GET.
    s.store.replace({ captureAttempts: 1, firstCaptureAttemptAt: 1_800_000_000_000,
      state: "capture_uncertain", netvalveTransactionId: "100001" });
    s.mutate((v, kind) => {
      if (kind === "inquiry") delete v.transactionType;
      else {
        v.transactionType = "SALE";
        Object.assign(v.transactions[0], { status: "Sold", responseCode: "GTW_1000", responseCodeType: "APPROVED" });
      }
      mutate?.(v, kind);
    });
    return { ...s, ...preparedInput };
  }
  it("verifies the observed $174 shape using the uniquely linked SALE and its exact approval, without another Sale", async () => {
    const s = await observed();
    expect(await s.service.status(s.a)).toMatchObject({ status: "COMPLETED", amount: "174.00", captureId: "100001", mode: "sandbox", is_test: true });
    expect(s.calls.map(c => c.method)).toEqual(["GET", "GET"]); expect(s.sales()).toHaveLength(0);
    expect(s.store.record.state).toBe("verified"); expect(s.store.record.netvalve?.reconciliationReason).toBeUndefined();
    expect(s.store.record.outbox).toBeUndefined(); expect(s.onVerified).not.toHaveBeenCalled();
  });
  it("allows the order type to be absent when the linked SALE is exact", async () => {
    const s = await observed((v, k) => { if (k === "order") delete v.transactionType; });
    expect((await s.service.status(s.a)).status).toBe("COMPLETED"); expect(s.sales()).toHaveLength(0);
  });
  it("preserves APPROVED CAPTURE support when inquiry type is omitted and order agrees", async () => {
    const s = await observed((v, k) => { if (k === "order") {
      v.transactionType = "CAPTURE"; Object.assign(v.transactions[0], { transactionType: "CAPTURE", status: "APPROVED" });
    } });
    expect((await s.service.status(s.a)).status).toBe("COMPLETED"); expect(s.sales()).toHaveLength(0);
  });
  it.each([
    ["missing linked response code", (v: any, k: string) => { if (k === "order") delete v.transactions[0].responseCode; }],
    ["invalid linked response code", (v: any, k: string) => { if (k === "order") v.transactions[0].responseCode = "GTW_1003"; }],
    ["missing linked response category", (v: any, k: string) => { if (k === "order") delete v.transactions[0].responseCodeType; }],
    ["generic linked success category", (v: any, k: string) => { if (k === "order") v.transactions[0].responseCodeType = "SUCCESS"; }],
    ["declined linked response category", (v: any, k: string) => { if (k === "order") v.transactions[0].responseCodeType = "DECLINED"; }],
    ["null linked response category", (v: any, k: string) => { if (k === "order") v.transactions[0].responseCodeType = null; }],
    ["missing inquiry response code", (v: any, k: string) => { if (k === "inquiry") delete v.responseCode; }],
    ["invalid inquiry response code", (v: any, k: string) => { if (k === "inquiry") v.responseCode = "GTW_1003"; }],
    ["missing inquiry response category", (v: any, k: string) => { if (k === "inquiry") delete v.responseCodeType; }],
    ["pending inquiry response category", (v: any, k: string) => { if (k === "inquiry") v.responseCodeType = "PENDING"; }],
    ["declined inquiry response category", (v: any, k: string) => { if (k === "inquiry") v.responseCodeType = "DECLINED"; }],
    ["unknown linked status", (v: any, k: string) => { if (k === "order") v.transactions[0].status = "SUCCESS"; }],
    ["wrong-case sold status", (v: any, k: string) => { if (k === "order") v.transactions[0].status = "SOLD"; }],
    ["missing linked status", (v: any, k: string) => { if (k === "order") delete v.transactions[0].status; }],
    ["Sold CAPTURE", (v: any, k: string) => { if (k === "order") { v.transactionType = "CAPTURE"; v.transactions[0].transactionType = "CAPTURE"; } }],
  ])("does not verify %s even when the other approval fields match", async (_label, mutate) => {
    const s = await observed(mutate as any);
    expect((await s.service.status(s.a)).status).toBe("PENDING");
    expect(s.store.record.netvalve?.reconciliationReason).toBe("inquiry_not_final");
    expect(s.store.record.verifiedPayment).toBeUndefined(); expect(s.sales()).toHaveLength(0);
    expect((await s.service.capture(s.a)).status).toBe("PENDING"); expect(s.sales()).toHaveLength(0);
  });
  it.each([
    ["missing linked type", "order_transaction_mismatch", (v: any, k: string) => { if (k === "order") delete v.transactions[0].transactionType; }],
    ["null linked type", "order_transaction_mismatch", (v: any, k: string) => { if (k === "order") v.transactions[0].transactionType = null; }],
    ["linked authorization", "order_transaction_mismatch", (v: any, k: string) => { if (k === "order") v.transactions[0].transactionType = "AUTHORIZATION"; }],
    ["unknown linked type", "order_transaction_mismatch", (v: any, k: string) => { if (k === "order") v.transactions[0].transactionType = "SUCCESS"; }],
    ["inconsistent inquiry CAPTURE", "transaction_type_mismatch", (v: any, k: string) => { if (k === "inquiry") v.transactionType = "CAPTURE"; }],
    ["inquiry authorization", "transaction_type_mismatch", (v: any, k: string) => { if (k === "inquiry") v.transactionType = "AUTHORIZATION"; }],
    ["null inquiry type", "transaction_type_mismatch", (v: any, k: string) => { if (k === "inquiry") v.transactionType = null; }],
    ["empty inquiry type", "transaction_type_mismatch", (v: any, k: string) => { if (k === "inquiry") v.transactionType = ""; }],
    ["inconsistent order CAPTURE", "transaction_type_mismatch", (v: any, k: string) => { if (k === "order") v.transactionType = "CAPTURE"; }],
    ["order authorization", "transaction_type_mismatch", (v: any, k: string) => { if (k === "order") v.transactionType = "AUTHORIZATION"; }],
    ["null order type", "transaction_type_mismatch", (v: any, k: string) => { if (k === "order") v.transactionType = null; }],
    ["empty order type", "transaction_type_mismatch", (v: any, k: string) => { if (k === "order") v.transactionType = ""; }],
  ])("blocks %s rather than treating an invalid or inconsistent type as omitted", async (_label, why, mutate) => {
    const s = await observed(mutate as any);
    await expect(s.service.status(s.a)).rejects.toMatchObject({ code: "payment_binding_rejected" });
    expect(s.store.record.state).toBe("blocked"); expect(s.store.record.netvalve?.reconciliationReason).toBe(why);
    expect(s.store.record.verifiedPayment).toBeUndefined(); expect(s.sales()).toHaveLength(0);
  });
});

describe("NetValve payment binding and hostile input rejection", () => {
  it.each([
    ["native ID", "transaction_id_mismatch", (v:any,k:string)=>{if(k==="inquiry")v.transactionID=999;}],
    ["missing site", "site_mismatch", (v:any,k:string)=>{if(k==="inquiry")delete v.siteId;}],
    ["wrong site", "site_mismatch", (v:any,k:string)=>{if(k==="inquiry")v.siteId="other-site";}],
    ["authorization only", "transaction_type_mismatch", (v:any,k:string)=>{if(k==="inquiry")v.transactionType="AUTHORIZATION";}],
    ["currency", "currency_mismatch", (v:any,k:string)=>{if(k==="inquiry")v.currency="EUR";}],
    ["amount", "amount_mismatch", (v:any,k:string)=>{if(k==="inquiry")v.amount=0.01;}],
    ["fractional cent", "amount_mismatch", (v:any,k:string)=>{if(k==="inquiry")v.amount=156.250001;}],
    ["missing client order", "order_binding_missing", (v:any,k:string)=>{if(k==="order")delete v.clientOrderId;}],
    ["wrong client order", "order_binding_mismatch", (v:any,k:string)=>{if(k==="order")v.clientOrderId="NV"+"0".repeat(32);}],
    ["order amount", "amount_mismatch", (v:any,k:string)=>{if(k==="order")v.orderAmount=0.01;}],
    ["missing linked transactions", "order_transaction_mismatch", (v:any,k:string)=>{if(k==="order")delete v.transactions;}],
    ["other linked transaction", "order_transaction_mismatch", (v:any,k:string)=>{if(k==="order")v.transactions[0].transactionId=999;}],
    ["duplicate transaction IDs", "order_transaction_mismatch", (v:any,k:string)=>{if(k==="order")v.transactions.push(clone(v.transactions[0]));}],
    ["linked authorization", "order_transaction_mismatch", (v:any,k:string)=>{if(k==="order")v.transactions[0].transactionType="AUTHORIZATION";}],
    ["linked amount", "order_transaction_mismatch", (v:any,k:string)=>{if(k==="order")v.transactions[0].amount=0.01;}],
  ])("fails closed on mismatched %s with concrete private reason", async (_label,why,fn) => {
    const s = setup(), {a} = await prepared(s); s.mutate(fn as any);
    await expect(s.service.capture(a)).rejects.toMatchObject({code:"payment_binding_rejected"}); expect(s.store.record.state).toBe("blocked");
    expect(s.store.record.netvalve?.reconciliationReason).toBe(why); expect(s.store.record.verifiedPayment).toBeUndefined();
    await expect(s.service.capture(a)).rejects.toMatchObject({code:"payment_binding_rejected"}); expect(s.sales()).toHaveLength(1);
  });
  it("accepts CAPTURE only when both native read representations agree", async () => {
    const s = setup(), {a} = await prepared(s); s.mutate((v,k)=>{if(k==="inquiry")v.transactionType="CAPTURE";else v.transactions[0].transactionType="CAPTURE";});
    expect((await s.service.capture(a)).status).toBe("COMPLETED");
  });
  it.each([0,-1,1.5,Number.MAX_SAFE_INTEGER+1,"1e3","000001","-1","9223372036854775808"])("rejects unsafe native Sale ID %s", async id => {
    const s = setup(), {a} = await prepared(s); s.sale({transactionID:id,responseCode:"GTW_1000",responseCodeType:"APPROVED"});
    expect((await s.service.capture(a)).status).toBe("PENDING"); expect(s.store.record.verifiedPayment).toBeUndefined(); expect(s.calls).toHaveLength(1);
  });
  it("preserves exact decimal-string native int64 ID without inventing PayPal IDs", async () => {
    const s = setup(), {a} = await prepared(s); s.sale({transactionID:"9223372036854775807",responseCode:"GTW_1000",responseCodeType:"APPROVED"});
    expect((await s.service.capture(a)).captureId).toBe("9223372036854775807");
  });
  it.each([
    {paymentToken:"bad"}, {paymentToken:"x".repeat(43)}, {clientCheckoutUUID:randomUUID()}, {paypalOrderId:"NV"+"0".repeat(32)},
    {cardNumber:"4111111111111111"}, {amount:0.01}, {netvalvePaymentToken:"4111111111111111"}, {netvalvePaymentToken:"bad-token"},
    {netvalvePaymentToken:null}, {cvv:"123"},
  ])("rejects capture auth/card/amount/token tampering %# before any Sale", async changes => {
    const s = setup(), {a} = await prepared(s); await expect(s.service.capture({...a,...changes} as any)).rejects.toBeInstanceOf(TirzepatideLpPaymentError);
    expect(s.calls).toHaveLength(0);
  });
  it("rejects capture accessor input without evaluating attacker code", async () => {
    const s = setup(), {a} = await prepared(s); const getter = vi.fn(()=>"4111111111111111");
    const raw = Object.defineProperty({...a},"netvalvePaymentToken",{enumerable:true,get:getter});
    await expect(s.service.capture(raw)).rejects.toMatchObject({code:"invalid_token"}); expect(getter).not.toHaveBeenCalled(); expect(s.calls).toHaveLength(0);
  });
  it.each([{mode:"LIVE"},{provider:"paypal"},{is_test:false},{totalCents:1},{medicationCents:1},{shippingCents:-1},{paypalOrderId:"ORDER123"}])("rejects stored quote/provider/mode tampering %#", async changes => {
    const s = setup(), {a} = await prepared(s); s.store.replace(changes as any);
    await expect(s.service.capture(a)).rejects.toMatchObject({code:"payment_binding_rejected"}); expect(s.calls).toHaveLength(0);
  });
  it("rejects site or client configuration changes against quote-time merchant binding", async () => {
    for(const change of [{siteId:"other-site"},{clientId:"OTHER CLIENT"}]) {
      const s = setup(), {a} = await prepared(s); s.deps.config=()=>({...CONFIG,...change});
      await expect(createTirzepatideLpNetvalvePaymentService(s.deps).capture(a)).rejects.toMatchObject({code:"mode_mismatch"}); expect(s.calls).toHaveLength(0);
    }
  });
});

describe("isolated NetValve live selection and credential boundaries", () => {
  it.each([undefined, "sandbox", "live"] as const)("selects only exact dedicated mode %s without shared settings", mode => {
    vi.stubEnv("TIRZ_LP_NETVALVE_MODE", mode);
    vi.stubEnv("PAYMENT_MODE", mode === "live" ? "sandbox" : "live");
    vi.stubEnv("NETVALVE_API_KEY", "UNRELATED KEY MUST NOT BE USED");
    expect(getTirzepatideLpNetvalveConfig()).toEqual(CONFIGS[mode ?? "sandbox"]);
    expect(Object.isFrozen(getTirzepatideLpNetvalveConfig())).toBe(true);
  });
  it.each(["", "LIVE", "Sandbox", " live", "live ", "sandbox\n", "test", "production"])("fails closed without normalizing invalid mode %j", mode => {
    vi.stubEnv("TIRZ_LP_NETVALVE_MODE", mode);
    expect(() => getTirzepatideLpNetvalveConfig()).toThrow(TirzepatideLpPaymentError);
    try { getTirzepatideLpNetvalveConfig(); } catch (e) {
      expect(e).toMatchObject({ code: "not_configured" });
      expect(String(e)).not.toContain(CONFIG.apiKey); expect(String(e)).not.toContain(LIVE_CONFIG.apiKey);
    }
  });
  it.each(["API_KEY", "CLIENT_ID", "SITE_ID"])("missing Live %s never falls back to the intact Sandbox triplet", key => {
    vi.stubEnv("TIRZ_LP_NETVALVE_MODE", "live");
    vi.stubEnv(`TIRZ_LP_NETVALVE_LIVE_${key}`, "");
    expect(() => getTirzepatideLpNetvalveConfig()).toThrow(TirzepatideLpPaymentError);
    expect(getTirzepatideLpNetvalveConfig("sandbox")).toEqual(CONFIG);
  });
  it.each(["API_KEY", "CLIENT_ID", "SITE_ID"])("unselected Sandbox %s is never needed for Live", key => {
    vi.stubEnv("TIRZ_LP_NETVALVE_MODE", "live"); vi.stubEnv(`TIRZ_LP_NETVALVE_SANDBOX_${key}`, "");
    expect(getTirzepatideLpNetvalveConfig()).toEqual(LIVE_CONFIG);
  });
  it.each(["sandbox", "live"] as const)("explicit saved %s mode resolves only that triplet despite current invalid mode", mode => {
    vi.stubEnv("TIRZ_LP_NETVALVE_MODE", "INVALID");
    expect(getTirzepatideLpNetvalveConfig(mode)).toEqual(CONFIGS[mode]);
    expect(() => getTirzepatideLpNetvalveConfig("LIVE" as any)).toThrow(TirzepatideLpPaymentError);
  });
  it.each(["apiKey", "clientId", "siteId"] as const)("rejects invalid selected Live %s before shipping or any provider request", key => {
    const s = setup("live"); s.deps.config = () => ({ ...LIVE_CONFIG, [key]: "PRIVATE INVALID\nVALUE" });
    return expect(createTirzepatideLpNetvalvePaymentService(s.deps).create(input()))
      .rejects.toMatchObject({ code: "not_configured" }).then(() => {
        expect(s.store.saves).toHaveLength(0); expect(s.calls).toHaveLength(0); expect(s.quoteShipping).not.toHaveBeenCalled();
      });
  });
  it("initializes only the verified Live API and exact SDK host with real SRI, and returns no credentials", async () => {
    const scriptSrc = SDK_SRC.replace(SDK_ORIGIN, "https://tokenfield.netvalve.com");
    const fetch = vi.fn(async (url, init) => {
      expect(url).toBe("https://api.netvalve.com/hpf/initializeSession"); expect(init.method).toBe("GET");
      expect(init.redirect).toBe("error"); expect(init.body).toBeUndefined();
      const h = new Headers(init.headers); expect(h.get("netvalve-api-key")).toBe(LIVE_CONFIG.apiKey);
      expect(h.get("netvalve-client-id")).toBe(LIVE_CONFIG.clientId);
      return new Response(JSON.stringify({ ...fieldsRaw(), netvalveScriptSrc: scriptSrc }));
    });
    const fields = await initializeTirzepatideLpNetvalveFields({ config: () => LIVE_CONFIG, fetch: fetch as any });
    expect(fields).toEqual({ provider: "netvalve", mode: "live", scriptSrc, integrity, paymentToken: HPF_TOKEN });
    for (const secret of [LIVE_CONFIG.apiKey, LIVE_CONFIG.clientId, LIVE_CONFIG.siteId, CONFIG.apiKey, "PRIVATE RESPONSE", "PRIVATE TRACE"]) {
      expect(JSON.stringify(fields)).not.toContain(secret);
    }
    expect(fetch).toHaveBeenCalledTimes(1);
  });
  it.each([
    ["Sandbox SDK", SDK_SRC],
    ["API host", SDK_SRC.replace(SDK_ORIGIN, "https://api.netvalve.com")],
    ["unrelated CDN", SDK_SRC.replace(SDK_ORIGIN, "https://cdn.netvalve.com")],
    ["root-discovered asset rather than approved SDK path", SDK_SRC.replace(SDK_ORIGIN, "https://tokenfield.netvalve.com").replace(SDK_PATH, "/assets/index-DRzusOrh.js")],
    ["suffix lookalike", SDK_SRC.replace(SDK_ORIGIN, "https://tokenfield.netvalve.com.evil.invalid")],
    ["subdomain", SDK_SRC.replace(SDK_ORIGIN, "https://nested.tokenfield.netvalve.com")],
    ["extra query", SDK_SRC.replace(SDK_ORIGIN, "https://tokenfield.netvalve.com") + "&callback=bad"],
    ["fragment", SDK_SRC.replace(SDK_ORIGIN, "https://tokenfield.netvalve.com") + "#sdk"],
  ])("rejects Live %s without adopting unrelated scripts or weakening the allowlist", async (_label, scriptSrc) => {
    const fetch = vi.fn(async () => new Response(JSON.stringify({ ...fieldsRaw(), netvalveScriptSrc: scriptSrc })));
    await expect(initializeTirzepatideLpNetvalveFields({ config: () => LIVE_CONFIG, fetch: fetch as any }))
      .rejects.toMatchObject({ code: "payment_binding_rejected" });
    expect(fetch).toHaveBeenCalledTimes(1);
  });
  it("rejects Live SDK metadata without genuine SRI even on the verified host", async () => {
    await expect(initializeTirzepatideLpNetvalveFields({ config: () => LIVE_CONFIG,
      fetch: vi.fn(async () => new Response(JSON.stringify({ ...fieldsRaw(), integrity: "sha384-invalid",
        netvalveScriptSrc: SDK_SRC.replace(SDK_ORIGIN, "https://tokenfield.netvalve.com") }))) as any }))
      .rejects.toMatchObject({ code: "payment_binding_rejected" });
  });
});

describe("NetValve immutable saved mode and Live Sale safety", () => {
  it.each(["monthly", "quarter"] as const)("verifies Live %s exact server amount and real receipt without clinical callbacks", async plan => {
    const s = setup("live"), raw = { ...input(), plan }, c = await s.service.create(raw);
    const amount = plan === "monthly" ? "156.25" : "306.25";
    expect(c).toMatchObject({ mode: "live", is_test: false, amount, shipping_fee: "7.25" });
    expect(s.calls).toHaveLength(0); expect(s.store.record).toMatchObject({ mode: "live", is_test: false, demo_mode: false });
    expect(s.quoteShipping.mock.calls[0][0]).toMatchObject({ mode: "live", is_test: false });
    const receipt = await s.service.capture(auth(raw, c));
    expect(receipt).toMatchObject({ provider: "netvalve", status: "COMPLETED", mode: "live", is_test: false, amount,
      shipping_fee: "7.25", captureId: "100001", paypalOrderId: c.paypalOrderId });
    expect(s.calls.map(c => c.method)).toEqual(["POST", "GET", "GET"]); expect(s.sales()).toHaveLength(1);
    expect(s.sales()[0].body).toMatchObject({ amount: plan === "monthly" ? 156.25 : 306.25, siteId: LIVE_CONFIG.siteId,
      currency: "USD", clientOrderId: c.paypalOrderId, paymentToken: HPF_TOKEN });
    expect(s.store.record.verifiedPayment).toMatchObject({ mode: "live", is_test: false, amount, shipping_fee: "7.25" });
    expect(s.log.mock.calls[0]).toEqual(["payment_verified", { amount, shipping_fee: "7.25", mode: "live", internalOrderUUID: c.internalOrderUUID, captureId: "100001" }]);
    expect(s.onVerified).not.toHaveBeenCalled(); expect(s.store.record.outbox).toBeUndefined();
    for (const secret of [CONFIG.apiKey, CONFIG.clientId, LIVE_CONFIG.apiKey, LIVE_CONFIG.clientId, HPF_TOKEN]) {
      expect(JSON.stringify({ c, receipt, record: s.store.record, logs: s.log.mock.calls })).not.toContain(secret);
    }
    expect(JSON.stringify(s.sales()[0].body)).not.toContain("PRIVATE CLINICAL");
  });
  it.each([{ is_test: true }, { demo_mode: true }, { is_test: true, demo_mode: true }])("rejects test/demo input %j under Live before shipping, saved claim or Sale", async flags => {
    const s = setup("live");
    await expect(s.service.create({ ...input(), ...flags })).rejects.toMatchObject({ code: "mode_mismatch" });
    expect(s.quoteShipping).not.toHaveBeenCalled(); expect(s.store.saves).toHaveLength(0); expect(s.calls).toHaveLength(0);
  });
  it.each([{ is_test: true }, { is_test: true, demo_mode: true }])("rejects a saved Live test/demo record %j without promoting it to real payment", async flags => {
    const s = setup("live"), { a } = await prepared(s); s.store.replace(flags);
    const before = clone(s.store.record), saves = s.store.saves.length;
    await expect(s.service.capture(a)).rejects.toMatchObject({ code: "mode_mismatch" });
    expect(s.store.record).toEqual(before); expect(s.store.saves).toHaveLength(saves); expect(s.sales()).toHaveLength(0);
  });
  it.each(["sandbox", "live"] as const)("repeated create retains saved %s binding after selected mode changes, with no re-quote or rebind", async mode => {
    const s = setup(mode), { raw, c } = await prepared(s), before = clone(s.store.record), saves = s.store.saves.length;
    s.select(mode === "sandbox" ? "live" : "sandbox"); s.config.mockClear();
    expect(await s.service.create(raw)).toEqual(c); expect(s.config).not.toHaveBeenCalled(); expect(s.store.record).toEqual(before);
    expect(s.store.saves).toHaveLength(saves); expect(s.quoteShipping).toHaveBeenCalledTimes(1); expect(s.calls).toHaveLength(0);
  });
  it.each(["sandbox", "live"] as const)("a ready saved %s order rejects selected mode mismatch before writes, Sale or inquiry", async mode => {
    const s = setup(mode), { a } = await prepared(s), before = clone(s.store.record), saves = s.store.saves.length;
    s.select(mode === "sandbox" ? "live" : "sandbox"); s.config.mockClear();
    await expect(s.service.capture(a)).rejects.toMatchObject({ code: "mode_mismatch" });
    expect(s.config).toHaveBeenCalledWith(undefined); expect(s.store.record).toEqual(before); expect(s.store.saves).toHaveLength(saves);
    expect(s.calls).toHaveLength(0); expect(s.store.record.captureAttempts).toBe(0);
  });
  it.each(["sandbox", "live"] as const)("a claimed saved %s order rejects capture mismatch but status uses only saved-mode GETs", async mode => {
    const s = setup(mode), { a } = await prepared(s);
    s.store.replace({ captureAttempts: 1, firstCaptureAttemptAt: 1_800_000_000_000, state: "capture_uncertain", netvalveTransactionId: "100001" });
    const before = clone(s.store.record), saves = s.store.saves.length;
    s.select(mode === "sandbox" ? "live" : "sandbox"); s.config.mockClear();
    await expect(s.service.capture(a)).rejects.toMatchObject({ code: "mode_mismatch" });
    expect(s.store.record).toEqual(before); expect(s.store.saves).toHaveLength(saves); expect(s.calls).toHaveLength(0);
    s.config.mockClear();
    expect(await s.service.status(a)).toMatchObject({ status: "COMPLETED", mode, is_test: mode === "sandbox", amount: "156.25", captureId: "100001" });
    expect(s.config).toHaveBeenCalledWith(mode); expect(s.calls.map(c => c.method)).toEqual(["GET", "GET"]); expect(s.sales()).toHaveLength(0);
    expect(s.store.record.netvalve).toMatchObject(before.netvalve!); expect(s.onVerified).not.toHaveBeenCalled(); expect(s.store.record.outbox).toBeUndefined();
  });
  it("status cannot silently use current-mode config when an injected resolver ignores the saved mode", async () => {
    const s = setup(), { a } = await prepared(s);
    s.store.replace({ captureAttempts: 1, state: "capture_uncertain", netvalveTransactionId: "100001" });
    const before = clone(s.store.record), saves = s.store.saves.length;
    const service = createTirzepatideLpNetvalvePaymentService({ ...s.deps, config: () => LIVE_CONFIG });
    await expect(service.status(a)).rejects.toMatchObject({ code: "not_configured" });
    expect(s.calls).toHaveLength(0); expect(s.store.record).toEqual(before); expect(s.store.saves).toHaveLength(saves);
  });
  it("old-mode status fails closed when saved credentials are unavailable without any Sale or record mutation", async () => {
    const s = setup(), { a } = await prepared(s);
    s.store.replace({ captureAttempts: 1, state: "capture_uncertain", netvalveTransactionId: "100001" });
    const before = clone(s.store.record), saves = s.store.saves.length;
    const config = vi.fn((savedMode?: TirzepatideLpNetvalveConfig["mode"]) => savedMode === "sandbox" ? { ...CONFIG, apiKey: "" } : LIVE_CONFIG);
    await expect(createTirzepatideLpNetvalvePaymentService({ ...s.deps, config }).status(a)).rejects.toMatchObject({ code: "not_configured" });
    expect(config).toHaveBeenCalledWith("sandbox"); expect(s.calls).toHaveLength(0); expect(s.store.record).toEqual(before); expect(s.store.saves).toHaveLength(saves);
  });
  it.each(["sandbox", "live"] as const)("ready saved %s status after mode switch is provider-free and key-free", async mode => {
    const s = setup(mode), { a } = await prepared(s); s.deps.config = () => { throw Error("NO KEYS"); };
    const service = createTirzepatideLpNetvalvePaymentService(s.deps), saves = s.store.saves.length;
    expect(await service.status(a)).toMatchObject({ mode, is_test: mode === "sandbox", status: "PENDING" });
    expect(s.calls).toHaveLength(0); expect(s.store.saves).toHaveLength(saves);
  });
  it("already verified Live receipt needs no credentials, provider calls or new writes after a switch", async () => {
    const s = setup("live"), { a } = await prepared(s), first = await s.service.capture(a), calls = s.calls.length, saves = s.store.saves.length;
    s.select("sandbox"); s.deps.config = () => { throw Error("KEYS UNAVAILABLE"); };
    const service = createTirzepatideLpNetvalvePaymentService(s.deps);
    expect(await service.status(a)).toEqual(first); expect(await service.capture(a)).toEqual(first);
    expect(first).toMatchObject({ mode: "live", is_test: false, status: "COMPLETED" });
    expect(s.calls).toHaveLength(calls); expect(s.store.saves).toHaveLength(saves); expect(s.sales()).toHaveLength(1);
  });
  it.each(["inquiry", "order"] as const)("Live %s amount mismatch cannot verify or trigger a second Sale", async kind => {
    const s = setup("live"), { a } = await prepared(s);
    s.mutate((v, k) => { if (k === kind) { if (kind === "inquiry") v.amount = 156.250001; else v.orderAmount = "156.26"; } });
    await expect(s.service.capture(a)).rejects.toMatchObject({ code: "payment_binding_rejected" });
    expect(s.store.record.verifiedPayment).toBeUndefined(); expect(s.store.record.state).toBe("blocked"); expect(s.sales()).toHaveLength(1);
    await expect(s.service.capture(a)).rejects.toMatchObject({ code: "payment_binding_rejected" }); expect(s.sales()).toHaveLength(1);
  });
  it("Live lost Sale acknowledgement stays uncertain forever and never retries after a mode switch", async () => {
    const s = setup("live"), { a } = await prepared(s); s.unavailable("sale", true);
    expect(await s.service.capture(a)).toMatchObject({ mode: "live", is_test: false, status: "PENDING" });
    s.unavailable(); s.select("sandbox"); s.advance(7 * 24 * 60 * 60_000);
    const before = clone(s.store.record), saves = s.store.saves.length;
    await expect(s.service.capture(a)).rejects.toMatchObject({ code: "mode_mismatch" });
    expect(await s.service.status(a)).toMatchObject({ mode: "live", is_test: false, status: "PENDING" });
    expect(s.store.record).toEqual(before); expect(s.store.saves).toHaveLength(saves); expect(s.sales()).toHaveLength(1); expect(s.calls).toHaveLength(1);
    expect(s.onVerified).not.toHaveBeenCalled(); expect(s.store.record.outbox).toBeUndefined();
  });
});

describe("NetValve mode guard independent of merchant binding", () => {
  it.each(["sandbox", "live"] as const)("opposite selected mode cannot charge saved %s even with identical site/client", async savedMode => {
    const s = setup(savedMode), { a } = await prepared(s), before = clone(s.store.record), saves = s.store.saves.length;
    const oppositeMode = savedMode === "sandbox" ? "live" : "sandbox";
    const config = vi.fn(() => ({ ...CONFIGS[savedMode], mode: oppositeMode } as TirzepatideLpNetvalveConfig));
    await expect(createTirzepatideLpNetvalvePaymentService({ ...s.deps, config }).capture(a))
      .rejects.toMatchObject({ code: "mode_mismatch" });
    expect(s.store.record).toEqual(before); expect(s.store.saves).toHaveLength(saves); expect(s.calls).toHaveLength(0);
  });
  it.each([{ siteId: "other-site" }, { clientId: "OTHER CLIENT" }])("old-mode status rejects changed saved merchant binding %j before provider GETs or writes", async change => {
    const s = setup(), { a } = await prepared(s);
    s.store.replace({ captureAttempts: 1, firstCaptureAttemptAt: 1_800_000_000_000, state: "capture_uncertain", netvalveTransactionId: "100001" });
    const before = clone(s.store.record), saves = s.store.saves.length;
    const config = vi.fn((savedMode?: TirzepatideLpNetvalveConfig["mode"]) => savedMode === "sandbox" ? { ...CONFIG, ...change } : LIVE_CONFIG);
    await expect(createTirzepatideLpNetvalvePaymentService({ ...s.deps, config }).status(a))
      .rejects.toMatchObject({ code: "mode_mismatch" });
    expect(config).toHaveBeenCalledWith("sandbox"); expect(s.store.record).toEqual(before); expect(s.store.saves).toHaveLength(saves); expect(s.calls).toHaveLength(0);
  });
  it.each([true, false])("Sandbox input test=%s stays test without rewriting validated classification", async is_test => {
    const s = setup(), raw = { ...input(), is_test };
    expect(await s.service.create(raw)).toMatchObject({ mode: "sandbox", is_test: true });
    expect(s.store.record).toMatchObject({ mode: "sandbox", is_test: true, demo_mode: false }); expect(s.calls).toHaveLength(0);
  });
});
