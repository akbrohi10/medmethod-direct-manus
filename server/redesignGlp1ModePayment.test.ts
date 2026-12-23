import { createHash, randomBytes, randomUUID } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import catalog from "../client/src/redesign/components/glp1-catalog.json";
import { TIRZEPATIDE_LP_NETVALVE_ENVIRONMENTS, selectTirzepatideLpNetvalveMode } from "../shared/tirzepatideLpNetvalveEnvironments";
import { getTirzepatideLpNetvalveConfig as normalConfig, initializeTirzepatideLpNetvalveFields as normalFields } from "./tirzepatideLpNetvalve";
import { createRedesignGlp1NetvalvePaymentService, getTirzepatideLpNetvalveConfig, initializeTirzepatideLpNetvalveFields,
  redesignGlp1MedicationCents, type TirzepatideLpNetvalveConfig } from "./redesignGlp1Netvalve";
import { createRedesignGlp1Api, redesignGlp1Phase1Schema, runRedesignMedicalReminderSweep } from "./redesignGlp1Payment";
import { REDESIGN_MEDICAL_REMINDER_MS, REDESIGN_MEDICAL_RESUME_MS } from "./redesignGlp1Medical";
import type { TirzepatideLpLockedRecord } from "./tirzepatideLpPayment";

// All values are detached test fixtures. Never read environment credentials, initialize
// a real provider, SDK, DB, worker or sender; even an accidental ambient fetch fails closed.
const START = Date.parse("2026-12-23T00:00:00Z");
type Mode = TirzepatideLpNetvalveConfig["mode"];
const CONFIGS: Record<Mode, TirzepatideLpNetvalveConfig> = {
  sandbox: { mode: "sandbox", apiKey: "UNIT-SANDBOX-KEY", clientId: "UNIT-SANDBOX-CLIENT", siteId: "unit-sandbox-site" },
  live: { mode: "live", apiKey: "UNIT-LIVE-KEY", clientId: "UNIT-LIVE-CLIENT", siteId: "unit-live-site" },
};
const HPF_TOKEN = "735be51c-350a-4d91-af8a-f26300804a9b";
const INTEGRITY = `sha384-${Buffer.alloc(48, 7).toString("base64")}`;
const sdk = (mode: Mode) => `${TIRZEPATIDE_LP_NETVALVE_ENVIRONMENTS[mode].sdkOrigin}/sdk/index.UnitTest.js?version=1&paymentToken=${HPF_TOKEN}&jwtToken=UNIT-JWT`;
const phase1 = {
  first_name: "Unit", last_name: "Patient", email: "mode-unit@medmethoddirect.com", phone: "+14045550123", date_of_birth: "1985-01-15",
  state: "Georgia", biological_sex: "Female", primary_goal: "Improve Metabolic Health", pregnancy_breastfeeding: "No",
  height_feet: 5, height_inches: 6, weight_lbs: 220, goal_weight_lbs: 170,
  medical_conditions: ["Any known liver disease"], recent_upcoming_surgery: "Yes", surgery_details: "UNIT HISTORY", prior_glp1_use: "Taken in the past",
  medication_choice: "semaglutide", drug: "semaglutide", plan: "monthly", size: "", source: "redesign", care_selection: "weight-only",
  shipping_address_line1: "123 Unit St", shipping_address_line2: "Unit", shipping_city: "Atlanta", shipping_state: "Georgia", shipping_zip: "30301",
};
const medical = {
  current_medications: [], medications_none: true, allergies_text: "", allergies_none: true, gastroparesis: "No", kidney_disease: "No",
  diabetic_retinopathy: "No", prior_weight_loss_surgery: "No", weight_loss_surgery_type: "", weight_loss_surgery_when: "", pregnancy_plans: "No",
  contraception: "", flagged_details: { conditions: "UNIT DETAIL", surgery: "UNIT DETAIL", glp1: "UNIT DETAIL" }, optional_notes: "UNIT PRIVATE NOTE",
  consent_telehealth: true, consent_compounded: true, consent_terms_privacy: true, signature_typed_name: "Unit Patient",
  consent_documents: ["glp1", "general", "telehealth", "privacy", "medication"], electronic_signature_agreement: true,
  ackGeneral: true, wConsent: true, generalConsentSigned: true, telehealthConsentSigned: true, privacyPracticesAcknowledged: true, medicationPolicyAcknowledged: true,
  contact_information_agreement: true, sms_opt_in: false, care_selection: "weight-only", hormone_conditions: [], hrt_acknowledged: false,
};
const hash = (value: string) => createHash("sha256").update(value).digest("hex");
class DetachedStore {
  records = new Map<string, any>();
  saves: any[] = [];
  reads = 0;
  private tails = new Map<string, Promise<void>>();
  hashCapability = hash;
  async findByResumeToken(token: string) {
    return [...this.records.values()].find(r => r.resumeTokenHash === hash(token))?.clientCheckoutUUID ?? null;
  }
  async medicalCandidates(now: number, limit: number) {
    return [...this.records.values()].filter(r => r.state === "verified" && (r.nextSweepAt ?? r.createdAt) <= now)
      .slice(0, limit).map(r => r.clientCheckoutUUID);
  }
  async withRecord<T>(key: string, work: (locked: TirzepatideLpLockedRecord<any>) => Promise<T>): Promise<T> {
    const previous = this.tails.get(key) ?? Promise.resolve();
    let release!: () => void;
    const tail = new Promise<void>(resolve => { release = resolve; });
    this.tails.set(key, tail); await previous;
    try {
      return await work({ read: async () => { this.reads++; return this.records.has(key) ? structuredClone(this.records.get(key)) : null; },
        save: async r => { this.saves.push(structuredClone(r)); this.records.set(key, structuredClone(r)); } });
    } finally { release(); if (this.tails.get(key) === tail) this.tails.delete(key); }
  }
  get(key: string) { return structuredClone(this.records.get(key)); }
}
type Behavior = "approved" | "pending" | "lost" | "declined";
function fixture(initialMode: Mode = "live") {
  const store = new DetachedStore(), reporter = vi.fn(), onVerified = vi.fn(), log = vi.fn();
  let selected = initialMode, now = START, behavior: Behavior = "approved", lookup = true;
  let mutate: (value: any, path: string) => void = () => {};
  let configOverride: ((savedMode?: Mode) => any) | undefined;
  const cfg = vi.fn((savedMode?: Mode) => configOverride ? configOverride(savedMode) : CONFIGS[savedMode ?? selected]);
  const calls: { method: string; url: string; body?: any; headers: Headers }[] = [];
  const http = vi.fn(async (raw: any, init: RequestInit = {}) => {
    const url = new URL(String(raw)), path = url.pathname, headers = new Headers(init.headers), method = init.method ?? "GET";
    const mode: Mode = url.origin === TIRZEPATIDE_LP_NETVALVE_ENVIRONMENTS.live.apiOrigin ? "live" : "sandbox";
    expect(url.origin).toBe(TIRZEPATIDE_LP_NETVALVE_ENVIRONMENTS[mode].apiOrigin);
    expect(headers.get("netvalve-api-key")).toBe(CONFIGS[mode].apiKey);
    expect(headers.get("netvalve-client-id")).toBe(CONFIGS[mode].clientId);
    expect(init.redirect).toBe("error"); expect(init.signal).toBeInstanceOf(AbortSignal);
    const body = init.body ? JSON.parse(String(init.body)) : undefined;
    calls.push({ method, url: String(raw), body, headers });
    let value: any;
    if (path === "/hpf/initializeSession") {
      expect(method).toBe("GET"); value = { responseCode: "GTW_1003", paymentToken: HPF_TOKEN, netvalveScriptSrc: sdk(mode), integrity: INTEGRITY };
    } else if (path === "/sale") {
      const r = [...store.records.values()].find(r => r.paypalOrderId === body.clientOrderId);
      expect(r).toBeDefined(); expect(r.mode).toBe(mode); expect(r.is_test).toBe(mode === "sandbox");
      expect(r.state).toBe("capture_uncertain"); expect(r.captureAttempts).toBe(1); expect(r.firstCaptureAttemptAt).toBe(now);
      expect(body).toMatchObject({ siteId: CONFIGS[mode].siteId, amount: r.totalCents / 100, currency: "USD", paymentType: "CARD", paymentToken: HPF_TOKEN });
      expect(Object.keys(body).sort()).toEqual(["amount", "clientOrderId", "currency", "customerEmail", "customerFirstName", "customerLastName", "customerPhone", "orderDesc", "paymentToken", "paymentType", "siteId"]);
      expect(JSON.stringify(body)).not.toContain("UNIT HISTORY"); expect(JSON.stringify(body)).not.toContain("123 Unit St");
      if (behavior === "lost") throw Error("UNIT LOST ACKNOWLEDGEMENT");
      value = { transactionID: "9223372036854775807", responseCode: behavior === "declined" ? "GTW_2001" : "GTW_1000", responseCodeType: behavior === "declined" ? "DECLINED" : "APPROVED" };
    } else if (path === "/orders") {
      expect(method).toBe("GET");
      expect([...url.searchParams.keys()].sort()).toEqual(["clientOrderId", "includeAllStatuses", "page", "pageSize"]);
      const r = [...store.records.values()].find(r => r.paypalOrderId === url.searchParams.get("clientOrderId"));
      expect(r).toBeDefined(); expect(r.mode).toBe(mode);
      const content = lookup ? [{ clientOrderId: r.paypalOrderId, transactionId: "9223372036854775807", amount: r.totalCents / 100, currency: "USD" }] : [];
      value = { content, totalElements: content.length, totalPages: content.length, number: 0, last: true };
    } else {
      const r = [...store.records.values()].find(r => r.netvalveTransactionId === url.searchParams.get("transactionId"));
      expect(r).toBeDefined(); expect(r.mode).toBe(mode); expect(method).toBe("GET");
      if (path === "/inquiry") value = { transactionID: r.netvalveTransactionId, siteId: CONFIGS[mode].siteId, currency: "USD", amount: r.totalCents / 100,
        transactionType: "SALE", responseCode: behavior === "pending" ? "GTW_1001" : "GTW_1000", responseCodeType: behavior === "pending" ? "PENDING" : "APPROVED" };
      else if (path === "/order") value = { clientOrderId: r.paypalOrderId, currency: "USD", orderAmount: r.totalCents / 100,
        transactions: [{ transactionId: r.netvalveTransactionId, transactionType: "SALE", status: behavior === "pending" ? "PENDING" : "APPROVED", amount: r.totalCents / 100, currency: "USD" }] };
      else throw Error("Unexpected detached endpoint");
    }
    mutate(value, path); return Response.json(value);
  });
  const quoteShipping = vi.fn(async () => ({ shippingCents: 2500 }));
  const serviceDeps = { store, config: cfg, fetch: http as any, validate: async (raw: any) => raw, quoteShipping, now: () => now, onVerified, log };
  const service = () => createRedesignGlp1NetvalvePaymentService(serviceDeps);
  const api = () => createRedesignGlp1Api({ store, config: cfg, fetch: http as any, now: () => now, medicalReporter: reporter, allowMockRuntime: true });
  const key = randomUUID(), recovery_token = randomBytes(32).toString("base64url");
  const body = { checkout_uuid: key, recovery_token, phase1: structuredClone(phase1), demo_mode: false };
  const raw = { clientCheckoutUUID: key, plan: "monthly" as const, snapshot: redesignGlp1Phase1Schema.parse(phase1), is_test: false, demo_mode: false, recoveryTokenHash: hash(recovery_token) };
  const auth = (c: any) => ({ clientCheckoutUUID: key, paymentToken: c.paymentToken, paypalOrderId: c.paypalOrderId });
  const capture = (c: any) => ({ ...auth(c), netvalvePaymentToken: HPF_TOKEN });
  return { store, http, calls, cfg, reporter, onVerified, log, quoteShipping, service, api, key, body, raw, auth, capture,
    recovery: { checkout_uuid: key, recovery_token }, select: (mode: Mode) => { selected = mode; }, setNow: (value: number) => { now = value; },
    behavior: (value: Behavior) => { behavior = value; }, lookup: (value: boolean) => { lookup = value; },
    mutate: (value: typeof mutate) => { mutate = value; }, config: (value: typeof configOverride) => { configOverride = value; },
    sales: () => calls.filter(c => c.method === "POST"), clear: () => { calls.length = 0; http.mockClear(); cfg.mockClear(); reporter.mockClear(); } };
}
beforeEach(() => {
  vi.stubGlobal("fetch", vi.fn(() => { throw Error("AMBIENT NETWORK FORBIDDEN"); }));
  vi.spyOn(console, "info").mockImplementation(() => {});
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

 describe("Exact normal helpers and shared fixed NetValve environments", () => {
  it("re-exports the exact config and fields functions without evaluating credentials", () => {
    expect(getTirzepatideLpNetvalveConfig).toBe(normalConfig); expect(initializeTirzepatideLpNetvalveFields).toBe(normalFields);
    expect(selectTirzepatideLpNetvalveMode(undefined)).toBe("sandbox");
    expect(selectTirzepatideLpNetvalveMode("live")).toBe("live");
    for (const mode of ["", "LIVE", " live", "production", "sandbox "]) expect(() => selectTirzepatideLpNetvalveMode(mode)).toThrow();
  });
  it.each(["sandbox", "live"] as const)("actual API config/fields use %s fixed origin and redact merchant credentials", async mode => {
    const f = fixture(mode);
    expect(await f.api()("config", { demo_mode: false })).toEqual({ provider: "netvalve", mode });
    expect(f.store.reads).toBe(0); expect(f.http).not.toHaveBeenCalled();
    const fields = await f.api()("fields", {});
    expect(fields).toEqual({ provider: "netvalve", mode, paymentToken: HPF_TOKEN, scriptSrc: sdk(mode), integrity: INTEGRITY });
    expect(f.calls.map(c => c.method)).toEqual(["GET"]); expect(f.store.reads).toBe(0);
    for (const secret of Object.values(CONFIGS).flatMap(c => [c.apiKey, c.clientId, c.siteId])) expect(JSON.stringify(fields)).not.toContain(secret);
  });
  it.each([
    ["opposite SDK", (m: Mode) => sdk(m === "live" ? "sandbox" : "live")],
    ["API host", (m: Mode) => sdk(m).replace(TIRZEPATIDE_LP_NETVALVE_ENVIRONMENTS[m].sdkOrigin, TIRZEPATIDE_LP_NETVALVE_ENVIRONMENTS[m].apiOrigin)],
    ["lookalike", (m: Mode) => sdk(m).replace("/sdk/", ".evil.invalid/sdk/")],
    ["nested SDK", (m: Mode) => sdk(m).replace("https://", "https://nested.")],
    ["alternate asset", (m: Mode) => sdk(m).replace("/sdk/index.UnitTest.js", "/assets/index.UnitTest.js")],
    ["http", (m: Mode) => sdk(m).replace("https:", "http:")],
    ["credentials", (m: Mode) => sdk(m).replace("https://", "https://unit:unit@")],
    ["hash", (m: Mode) => sdk(m) + "#unit"],
    ["extra query", (m: Mode) => sdk(m) + "&callback=unit"],
    ["duplicate token", (m: Mode) => sdk(m) + `&paymentToken=${HPF_TOKEN}`],
    ["wrong token", (m: Mode) => sdk(m).replace(HPF_TOKEN, randomUUID())],
  ] as const)("rejects %s via actual API fields in both modes", async (_label, src) => {
    for (const mode of ["sandbox", "live"] as const) {
      const f = fixture(mode); f.mutate((value, path) => { if (path === "/hpf/initializeSession") value.netvalveScriptSrc = src(mode); });
      await expect(f.api()("fields", {})).rejects.toMatchObject({ code: "payment_binding_rejected" });
      expect(f.http).toHaveBeenCalledTimes(1); expect(f.store.reads).toBe(0);
    }
  });
  it.each([undefined, "sha384-invalid", `sha384-${Buffer.alloc(32).toString("base64")}`, INTEGRITY + " ", "sha1-unit"])("rejects invalid SRI %# in Live through actual fields", async integrity => {
    const f = fixture(); f.mutate((value, path) => { if (path === "/hpf/initializeSession") value.integrity = integrity; });
    await expect(f.api()("fields", {})).rejects.toMatchObject({ code: "payment_binding_rejected" }); expect(f.store.reads).toBe(0);
  });
  it.each([undefined, { ...CONFIGS.live, mode: "invalid" }, { ...CONFIGS.live, apiKey: "" }, { ...CONFIGS.live, clientId: " unit" },
    { ...CONFIGS.live, apiKey: "unit\nkey" }, { ...CONFIGS.live, siteId: "bad site" }, { ...CONFIGS.live, clientId: "x".repeat(8193) }])("invalid/missing config %# blocks API config, fields and create before network or saved record", async config => {
    const f = fixture(); f.config(() => config);
    for (const [action, body] of [["config", { demo_mode: false }], ["fields", {}], ["create", f.body]] as const)
      await expect(f.api()(action, body)).rejects.toMatchObject({ code: "not_configured" });
    expect(f.calls).toHaveLength(0); expect(f.store.saves).toHaveLength(0);
  });
});

const variants = Object.entries(catalog).flatMap(([drug, product]) => product.variants.map(v => ({ drug, plan: v.plan, size: v.size, priceCents: v.priceCents })));
describe("Actual redesign API Live create/capture/status and clinical isolation", () => {
  it.each(variants)("preserves catalog $drug $plan $size in Live with one independently verified Sale", async variant => {
    const f = fixture(), body = { ...f.body, phase1: { ...phase1, drug: variant.drug, medication_choice: variant.drug, plan: variant.plan, size: variant.size } };
    const created: any = await f.api()("create", body);
    expect(created).toMatchObject({ mode: "live", is_test: false, amount: ((variant.priceCents + 2500) / 100).toFixed(2), shipping_fee: "25.00" });
    expect(f.calls).toHaveLength(0); const initial = f.store.get(f.key);
    expect(initial).toMatchObject({ mode: "live", is_test: false, demo_mode: false, medicationCents: variant.priceCents, recoveryTokenHash: hash(f.body.recovery_token) });
    expect(initial.netvalve).toEqual({ siteId: CONFIGS.live.siteId, clientIdHash: hash(CONFIGS.live.clientId) });
    const first: any = await f.api()("capture", f.capture(created));
    expect(first).toMatchObject({ provider: "netvalve", mode: "live", is_test: false, status: "COMPLETED", amount: created.amount, captureId: "9223372036854775807" });
    expect(f.calls.map(c => [c.method, new URL(c.url).pathname])).toEqual([["POST", "/sale"], ["GET", "/inquiry"], ["GET", "/order"]]);
    expect(await f.api()("status", f.auth(created))).toEqual(first); expect(await f.api()("capture", f.capture(created))).toEqual(first);
    expect(f.sales()).toHaveLength(1); expect(f.store.get(f.key).outbox).toBeUndefined(); expect(f.reporter).not.toHaveBeenCalled();
    expect(f.store.get(f.key).verifiedPayment).toMatchObject({ mode: "live", is_test: false });
    for (const secret of [CONFIGS.live.apiKey, CONFIGS.live.clientId, HPF_TOKEN, f.body.recovery_token]) expect(JSON.stringify(f.store.saves)).not.toContain(secret);
    expect(redesignGlp1MedicationCents(variant.drug, variant.plan, variant.size)).toBe(variant.priceCents);
  });
  it("gateway Live quote/log mode is real and no onVerified callback or outbox is activated", async () => {
    const f = fixture(), c = await f.service().create(f.raw);
    expect(f.quoteShipping).toHaveBeenCalledWith(expect.objectContaining({ mode: "live", is_test: false }));
    await f.service().capture(f.capture(c)); expect(f.onVerified).not.toHaveBeenCalled(); expect(f.store.get(f.key).outbox).toBeUndefined();
    expect(f.log).toHaveBeenCalledWith("payment_verified", expect.objectContaining({ mode: "live", amount: "154.00" }));
  });
  it.each(["sandbox", "live"] as const)("verified %s autosave/resume/complete remains original-mode after switch with no config/provider", async mode => {
    const f = fixture(mode), c: any = await f.api()("create", f.body); await f.api()("capture", f.capture(c));
    const original = f.store.get(f.key), token = original.resumeToken;
    f.select(mode === "sandbox" ? "live" : "sandbox"); f.config(() => { throw Error("CONFIG MUST NOT BE NEEDED"); }); f.clear();
    const save = await f.api()("medicalSave", { auth: f.auth(c), draft: { optional_notes: "UNIT DRAFT", consent_telehealth: false }, screen: "p2-consents", base_version: 0 });
    expect(save).toEqual({ status: "saved", draft_version: 1, updated_at: START });
    const session: any = await f.api()("medicalSession", { auth: f.auth(c) });
    const resumed: any = await f.api()("medicalResume", { resume_token: token });
    const recovered: any = await f.api()("recover", f.recovery);
    for (const result of [session, resumed, recovered]) {
      expect(result).toMatchObject({ status: "paid", order: c, receipt: { mode, is_test: mode === "sandbox", status: "COMPLETED" }, medical_draft: { optional_notes: "UNIT DRAFT", consent_telehealth: false }, draft_version: 1 });
      expect(result.phase1).toEqual(redesignGlp1Phase1Schema.parse(phase1));
    }
    expect(await f.api()("status", f.auth(c))).toMatchObject({ mode, is_test: mode === "sandbox", status: "COMPLETED" });
    expect(await f.api()("capture", f.capture(c))).toMatchObject({ mode, is_test: mode === "sandbox", status: "COMPLETED" });
    await expect(f.api()("medicalSave", { auth: f.auth(c), draft: {}, screen: "p2-intro", base_version: 0 })).rejects.toMatchObject({ code: "draft_conflict" });
    await expect(f.api()("complete", { auth: f.auth(c), medical: { ...medical, consent_telehealth: false } })).rejects.toThrow();
    const complete: any = await f.api()("complete", { auth: f.auth(c), medical });
    expect(complete).toMatchObject({ status: "completed", clinical_dispatch: "disabled" });
    expect(complete.message).toContain("no clinical submission or patient messages");
    expect(complete.message.includes("Sandbox")).toBe(mode === "sandbox");
    expect(await f.api()("complete", { auth: f.auth(c), medical })).toEqual(complete);
    expect(await f.api()("medicalResume", { resume_token: token })).toEqual({ status: "unavailable" });
    const completed: any = await f.api()("recover", f.recovery); expect(completed).toMatchObject({ status: "completed", medical, receipt: { mode, is_test: mode === "sandbox" } });
    const final = f.store.get(f.key);
    for (const key of ["mode", "is_test", "snapshot", "netvalve", "fingerprint", "verifiedPayment"]) expect(final[key]).toEqual(original[key]);
    expect(final.medicalEvents).toHaveLength(1); expect(final.medicalEvents[0].payload.is_test).toBe(true);
    expect(f.reporter).toHaveBeenCalledTimes(1); expect(f.cfg).not.toHaveBeenCalled(); expect(f.http).not.toHaveBeenCalled();
  });
  it("Live reminder remains the exact logged-only is_test=true contact contract without sending", async () => {
    const f = fixture(), c: any = await f.api()("create", f.body); await f.api()("capture", f.capture(c)); f.clear();
    f.setNow(START + REDESIGN_MEDICAL_REMINDER_MS);
    const result = await runRedesignMedicalReminderSweep({ store: f.store, now: START + REDESIGN_MEDICAL_REMINDER_MS, allowMockRuntime: true, reporter: f.reporter });
    expect(result).toMatchObject({ status: "logged_only", logged: 1, clinical_dispatch: "disabled" });
    expect(f.reporter.mock.calls[0][0]).toMatchObject({ is_test: true, event: "mmd_redesign.medical_file_incomplete" });
    expect(Object.keys(f.reporter.mock.calls[0][0]).sort()).toEqual(["email", "event", "first_name", "is_test", "last_name", "phone", "remove_tags", "resume_url", "tag"]);
    expect(f.http).not.toHaveBeenCalled(); expect(f.cfg).not.toHaveBeenCalled();
    const token = f.store.get(f.key).resumeToken; f.setNow(START + REDESIGN_MEDICAL_RESUME_MS);
    expect(await f.api()("medicalResume", { resume_token: token })).toEqual({ status: "unavailable" });
  });
  it.each(["config", "fields", "create", "capture", "status", "medicalSession", "medicalSave", "medicalResume", "recover", "complete"])("development still denies ordinary %s before config/provider/record access", async action => {
    const f = fixture(), api = createRedesignGlp1Api({ store: f.store, config: f.cfg, fetch: f.http as any });
    await expect(api(action, {})).rejects.toThrow("disabled in development");
    expect(f.cfg).not.toHaveBeenCalled(); expect(f.http).not.toHaveBeenCalled(); expect(f.store.reads).toBe(0);
  });
});

describe("Immutable original mode/site/client and saved-mode status recovery", () => {
  it.each(["sandbox", "live"] as const)("duplicate ready %s create/status preserve original binding after current mode changes", async mode => {
    const f = fixture(mode), c = await f.service().create(f.raw), initial = f.store.get(f.key), saves = f.store.saves.length;
    f.select(mode === "sandbox" ? "live" : "sandbox"); f.config(() => { throw Error("CONFIG MUST NOT BE NEEDED"); }); f.clear();
    expect(await f.service().create(f.raw)).toEqual(c); expect(await f.service().status(f.auth(c))).toMatchObject({ mode, is_test: mode === "sandbox", status: "PENDING" });
    expect(f.store.get(f.key)).toEqual(initial); expect(f.store.saves).toHaveLength(saves); expect(f.cfg).not.toHaveBeenCalled(); expect(f.http).not.toHaveBeenCalled();
  });
  it.each(["sandbox", "live"] as const)("ready and claimed %s capture reject opposite current mode before writes or any provider calls", async mode => {
    for (const claimed of [false, true]) {
      const f = fixture(mode), c: any = await f.api()("create", f.body);
      if (claimed) { f.behavior("pending"); await f.api()("capture", f.capture(c)); }
      const initial = f.store.get(f.key), saves = f.store.saves.length;
      f.select(mode === "sandbox" ? "live" : "sandbox"); f.clear();
      await expect(f.api()("capture", f.capture(c))).rejects.toMatchObject({ code: "mode_mismatch" });
      expect(f.cfg).toHaveBeenCalledWith(undefined); expect(f.store.get(f.key)).toEqual(initial); expect(f.store.saves).toHaveLength(saves); expect(f.http).not.toHaveBeenCalled();
    }
  });
  it.each(["sandbox", "live"] as const)("mode guard rejects saved %s even when the opposite mode has identical merchant values", async mode => {
    const f = fixture(mode), c = await f.service().create(f.raw), initial = f.store.get(f.key), saves = f.store.saves.length;
    f.config(() => ({ ...CONFIGS[mode], mode: mode === "sandbox" ? "live" : "sandbox" })); f.clear();
    await expect(f.service().capture(f.capture(c))).rejects.toMatchObject({ code: "mode_mismatch" });
    expect(f.store.get(f.key)).toEqual(initial); expect(f.store.saves).toHaveLength(saves); expect(f.http).not.toHaveBeenCalled();
  });
  it.each(["sandbox", "live"] as const)("pending saved %s recovery uses original-mode GET inquiry/order under opposite current mode", async mode => {
    const f = fixture(mode), c: any = await f.api()("create", f.body); f.behavior("pending"); await f.api()("capture", f.capture(c));
    const initial = f.store.get(f.key); f.select(mode === "sandbox" ? "live" : "sandbox"); f.behavior("approved"); f.clear();
    const recovered: any = await f.api()("recover", f.recovery);
    expect(recovered).toMatchObject({ status: "paid", order: c, receipt: { mode, is_test: mode === "sandbox", status: "COMPLETED" } });
    expect(f.cfg).toHaveBeenCalledWith(mode); expect(f.calls.map(c => [c.method, new URL(c.url).origin, new URL(c.url).pathname])).toEqual([
      ["GET", TIRZEPATIDE_LP_NETVALVE_ENVIRONMENTS[mode].apiOrigin, "/inquiry"], ["GET", TIRZEPATIDE_LP_NETVALVE_ENVIRONMENTS[mode].apiOrigin, "/order"]]);
    const final = f.store.get(f.key); expect(final.captureAttempts).toBe(1); expect(final.netvalve.siteId).toBe(initial.netvalve.siteId); expect(final.netvalve.clientIdHash).toBe(initial.netvalve.clientIdHash);
  });
  it.each(["sandbox", "live"] as const)("lost %s Sale recovers native int64 via saved-mode exact order lookup then independent proof, never another Sale", async mode => {
    const f = fixture(mode), c: any = await f.api()("create", f.body); f.behavior("lost");
    expect(await f.api()("capture", f.capture(c))).toMatchObject({ status: "PENDING", mode }); expect(f.sales()).toHaveLength(1);
    f.select(mode === "sandbox" ? "live" : "sandbox"); f.behavior("approved"); const before = f.calls.length;
    const result: any = await f.api()("recover", f.recovery);
    expect(result).toMatchObject({ status: "paid", receipt: { mode, is_test: mode === "sandbox", captureId: "9223372036854775807" } });
    expect(f.calls.slice(before).map(c => [c.method, new URL(c.url).pathname])).toEqual([["GET", "/orders"], ["GET", "/inquiry"], ["GET", "/order"]]);
    expect(f.calls.slice(before).every(c => new URL(c.url).origin === TIRZEPATIDE_LP_NETVALVE_ENVIRONMENTS[mode].apiOrigin)).toBe(true); expect(f.sales()).toHaveLength(1);
  });
  it("Live lost acknowledgment without unique native lookup remains uncertain across restart and never re-Sales", async () => {
    const f = fixture(), c: any = await f.api()("create", f.body); f.behavior("lost"); f.lookup(false);
    expect(await f.api()("capture", f.capture(c))).toMatchObject({ status: "PENDING" });
    f.select("sandbox"); f.behavior("approved"); f.setNow(START + 30 * 24 * 60 * 60_000);
    for (let i = 0; i < 3; i++) {
      const initial = f.store.get(f.key), saves = f.store.saves.length, before = f.calls.length;
      await expect(f.api()("capture", f.capture(c))).rejects.toMatchObject({ code: "mode_mismatch" });
      expect(f.store.get(f.key)).toEqual(initial); expect(f.store.saves).toHaveLength(saves); expect(f.calls).toHaveLength(before);
      expect(await f.api()("recover", f.recovery)).toMatchObject({ status: "pending", receipt: { mode: "live", is_test: false } });
    }
    expect(f.sales()).toHaveLength(1); expect(f.store.get(f.key).verifiedPayment).toBeUndefined(); expect(f.store.get(f.key).captureAttempts).toBe(1);
  });
  it.each([{ siteId: "other-site" }, { clientId: "OTHER CLIENT" }])("changed saved merchant %j fails before status/capture GETs, Sale or mutations", async change => {
    for (const mode of ["sandbox", "live"] as const) {
      const f = fixture(mode), c = await f.service().create(f.raw); f.behavior("pending"); await f.service().capture(f.capture(c));
      const initial = f.store.get(f.key), saves = f.store.saves.length; f.config(saved => ({ ...CONFIGS[saved ?? mode], ...change })); f.clear();
      await expect(f.service().status(f.auth(c))).rejects.toMatchObject({ code: "mode_mismatch" });
      await expect(f.service().capture(f.capture(c))).rejects.toMatchObject({ code: "mode_mismatch" });
      expect(f.store.get(f.key)).toEqual(initial); expect(f.store.saves).toHaveLength(saves); expect(f.http).not.toHaveBeenCalled();
    }
  });
  it.each(["ignored saved mode", "missing saved config"])("%s fails closed under current Live without record changes or provider access", async failure => {
    const f = fixture("sandbox"), c = await f.service().create(f.raw); f.behavior("pending"); await f.service().capture(f.capture(c));
    const initial = f.store.get(f.key), saves = f.store.saves.length;
    f.select("live"); f.config(saved => failure === "ignored saved mode" ? CONFIGS.live : saved === "sandbox" ? { ...CONFIGS.sandbox, apiKey: "" } : CONFIGS.live); f.clear();
    await expect(f.service().status(f.auth(c))).rejects.toMatchObject({ code: "not_configured" });
    expect(await f.api()("recover", f.recovery)).toEqual({ status: "unavailable" });
    expect(f.store.get(f.key)).toEqual(initial); expect(f.store.saves).toHaveLength(saves); expect(f.http).not.toHaveBeenCalled();
  });
});

describe("Independent Live proof, strict synthetic denial and fixed timeouts", () => {
  it.each(["inquiry amount", "inquiry site", "inquiry ID", "inquiry type", "inquiry currency", "order ID", "order amount", "linked ID", "linked amount", "linked type", "duplicate link"])("Live %s mismatch cannot verify or allow replay", async fault => {
    const f = fixture(), c: any = await f.api()("create", f.body);
    f.mutate((v, path) => {
      if (path === "/inquiry") {
        if (fault === "inquiry amount") v.amount += 1;
        if (fault === "inquiry site") v.siteId = "wrong-site";
        if (fault === "inquiry ID") v.transactionID = "100002";
        if (fault === "inquiry type") v.transactionType = "REFUND";
        if (fault === "inquiry currency") v.currency = "EUR";
      }
      if (path === "/order") {
        if (fault === "order ID") v.clientOrderId = "WRONG-ORDER";
        if (fault === "order amount") v.orderAmount += 1;
        if (fault === "linked ID") v.transactions[0].transactionId = "100002";
        if (fault === "linked amount") v.transactions[0].amount += 1;
        if (fault === "linked type") v.transactions[0].transactionType = "REFUND";
        if (fault === "duplicate link") v.transactions.push({ ...v.transactions[0] });
      }
    });
    await expect(f.api()("capture", f.capture(c))).rejects.toMatchObject({ code: "payment_binding_rejected" });
    expect(f.store.get(f.key).verifiedPayment).toBeUndefined(); expect(f.store.get(f.key).state).toBe("blocked");
    await expect(f.api()("capture", f.capture(c))).rejects.toMatchObject({ code: "payment_binding_rejected" }); expect(f.sales()).toHaveLength(1); expect(f.reporter).not.toHaveBeenCalled();
  });
  it("approved Live Sale alone and pending independent inquiry never authorize medical completion", async () => {
    const f = fixture(), c: any = await f.api()("create", f.body); f.behavior("pending");
    expect(await f.api()("capture", f.capture(c))).toMatchObject({ status: "PENDING", mode: "live", is_test: false });
    await expect(f.api()("medicalSave", { auth: f.auth(c), draft: {}, screen: "p2-intro", base_version: 0 })).rejects.toThrow();
    await expect(f.api()("complete", { auth: f.auth(c), medical })).rejects.toThrow("not verified");
    expect(f.store.get(f.key).resumeToken).toBeUndefined(); expect(f.reporter).not.toHaveBeenCalled(); expect(f.sales()).toHaveLength(1);
  });
  it.each([{ is_test: true }, { demo_mode: true }, { is_test: true, demo_mode: true }])("Live gateway denies synthetic flags %j before shipping/record claim/Sale", async flags => {
    const f = fixture(); await expect(f.service().create({ ...f.raw, ...flags })).rejects.toMatchObject({ code: "mode_mismatch" });
    expect(f.quoteShipping).not.toHaveBeenCalled(); expect(f.store.saves).toHaveLength(0); expect(f.http).not.toHaveBeenCalled();
  });
  it.each(["test+tirz@medmethoddirect.com", "TEST+TIRZ@medmethoddirect.com", "unit@example.com", "unit@example.net", "unit@example.org", "unit@sub.example.com", "unit@unit.invalid", "unit@unit.test"])("Live API denies reserved synthetic address %s with browser demo flag false", async email => {
    const f = fixture(); await expect(f.api()("create", { ...f.body, phase1: { ...phase1, email } })).rejects.toMatchObject({ code: "mode_mismatch" });
    expect(f.store.saves).toHaveLength(0); expect(f.http).not.toHaveBeenCalled();
  });
  it.each([{ demo_mode: true }, { is_test: true }, { simulated: true }, { payment_verified: false }])("Live API does not accept browser synthetic metadata %j", async flags => {
    const f = fixture(); await expect(f.api()("create", { ...f.body, ...flags })).rejects.toMatchObject({ name: "ZodError" });
    expect(f.store.reads).toBe(0); expect(f.cfg).not.toHaveBeenCalled(); expect(f.http).not.toHaveBeenCalled();
  });
  it.each([{ is_test: true }, { demo_mode: true }, { snapshot: { ...redesignGlp1Phase1Schema.parse(phase1), email: "test+tirz@medmethoddirect.com" } }])("saved Live synthetic record %j cannot capture or resume/recover", async patch => {
    const f = fixture(), c: any = await f.api()("create", f.body); await f.api()("capture", f.capture(c));
    Object.assign(f.store.records.get(f.key), patch); const initial = f.store.get(f.key), saves = f.store.saves.length, token = initial.resumeToken; f.clear();
    await expect(f.api()("capture", f.capture(c))).rejects.toMatchObject({ code: "mode_mismatch" });
    expect(await f.api()("medicalResume", { resume_token: token })).toEqual({ status: "unavailable" });
    expect(await f.api()("recover", f.recovery)).toEqual({ status: "unavailable" });
    expect(f.store.get(f.key)).toEqual(initial); expect(f.store.saves).toHaveLength(saves); expect(f.http).not.toHaveBeenCalled();
  });
  it("concurrent Live API instances share durable one-Sale claim", async () => {
    const f = fixture(), [one, two]: any[] = await Promise.all([f.api()("create", f.body), f.api()("create", f.body)]); expect(one).toEqual(two);
    const receipts: any[] = await Promise.all([f.api()("capture", f.capture(one)), f.api()("capture", f.capture(two)), f.api()("capture", f.capture(one))]);
    expect(receipts.map(r => r.status)).toEqual(["COMPLETED", "COMPLETED", "COMPLETED"]); expect(f.sales()).toHaveLength(1);
  });
  it("Live definitive decline remains decline and never triggers another Sale for the same order", async () => {
    const f = fixture(), c: any = await f.api()("create", f.body); f.behavior("declined");
    await expect(f.api()("capture", f.capture(c))).rejects.toMatchObject({ code: "declined" });
    expect(await f.api()("recover", f.recovery)).toMatchObject({ status: "declined", order: c, receipt: { mode: "live", is_test: false, status: "PENDING" } });
    await expect(f.api()("capture", f.capture(c))).rejects.toMatchObject({ code: "declined" }); expect(f.sales()).toHaveLength(1);
  });
  it.each([0, -1, 4001, 1.5])("rejects unsafe timeout %s instead of permitting unbounded provider work", timeout => {
    const f = fixture(); expect(() => createRedesignGlp1NetvalvePaymentService({ store: f.store, config: f.cfg, fetch: f.http as any, validate: async (raw: any) => raw, providerTimeoutMs: timeout })).toThrow();
    expect(f.cfg).not.toHaveBeenCalled(); expect(f.http).not.toHaveBeenCalled();
  });
  it("bounded Live Sale timeout remains permanently uncertain after restart and mode switch", async () => {
    const f = fixture(), http = vi.fn(async (_raw: any, init: RequestInit = {}) => {
      if (init.method === "POST") return new Promise<Response>(() => {});
      return Response.json({ content: [], totalElements: 0, totalPages: 0, number: 0, last: true });
    });
    const service = () => createRedesignGlp1NetvalvePaymentService({ store: f.store, config: f.cfg, fetch: http as any, validate: async (raw: any) => raw,
      quoteShipping: f.quoteShipping, providerTimeoutMs: 10 });
    const c = await service().create(f.raw);
    expect(await service().capture(f.capture(c))).toMatchObject({ status: "PENDING", mode: "live", is_test: false }); f.select("sandbox");
    await expect(service().capture(f.capture(c))).rejects.toMatchObject({ code: "mode_mismatch" });
    expect(await service().status(f.auth(c))).toMatchObject({ status: "PENDING", mode: "live", is_test: false });
    expect(http.mock.calls.filter(([, init]) => init.method === "POST")).toHaveLength(1); expect(f.store.get(f.key).captureAttempts).toBe(1);
  });
  it("bounded injected config and hosted-field body deadlines fail without any payment write", async () => {
    const f = fixture();
    await expect(initializeTirzepatideLpNetvalveFields({ config: () => new Promise<TirzepatideLpNetvalveConfig>(() => {}), fetch: f.http as any, providerTimeoutMs: 10 })).rejects.toMatchObject({ code: "not_configured" });
    expect(f.http).not.toHaveBeenCalled();
    const http = vi.fn(async () => ({ ok: true, status: 200, text: () => new Promise<string>(() => {}) }));
    await expect(initializeTirzepatideLpNetvalveFields({ config: () => CONFIGS.live, fetch: http as any, providerTimeoutMs: 10 })).rejects.toMatchObject({ code: "provider_unavailable" });
    expect(f.store.saves).toHaveLength(0);
  });
});
