import { createHash, randomBytes, randomUUID } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createRedesignGlp1Api, runRedesignMedicalReminderSweep } from "./redesignGlp1Payment";
import { REDESIGN_MEDICAL_RESUME_MS, REDESIGN_MEDICAL_REMINDER_MS, REDESIGN_MEDICAL_SCREENS, parseRedesignMedicalDraft, redesignMedicalResumeURL } from "./redesignGlp1Medical";
import type { TirzepatideLpLockedRecord } from "./tirzepatideLpPayment";

const START = Date.parse("2026-12-22T00:00:00Z");
const config = { mode: "sandbox" as const, apiKey: "SYNTHETIC-KEY", clientId: "SYNTHETIC-CLIENT", siteId: "synthetic-medical-site" };
const phase1 = {
  first_name: "Synthetic", last_name: "Patient", email: "synthetic.medical@example.invalid", phone: "+14045550123", date_of_birth: "1985-01-15",
  state: "Georgia", biological_sex: "Female", primary_goal: "Improve Metabolic Health", pregnancy_breastfeeding: "No",
  height_feet: 5, height_inches: 6, weight_lbs: 220, goal_weight_lbs: 170,
  medical_conditions: ["Any known liver disease"], recent_upcoming_surgery: "Yes", surgery_details: "SYNTHETIC HISTORY", prior_glp1_use: "Taken in the past",
  medication_choice: "semaglutide", drug: "semaglutide", plan: "monthly", size: "", source: "redesign", care_selection: "weight-only",
  shipping_address_line1: "123 Synthetic St", shipping_address_line2: "Unit", shipping_city: "Atlanta", shipping_state: "Georgia", shipping_zip: "30301",
};
const medical = {
  current_medications: [{ name: "Synthetic medicine", dosage: "Synthetic dose", directions: "" }], medications_none: false,
  allergies_text: "Synthetic allergen", allergies_none: false, gastroparesis: "No", kidney_disease: "No", diabetic_retinopathy: "No", prior_weight_loss_surgery: "Yes",
  weight_loss_surgery_type: "Synthetic surgery", weight_loss_surgery_when: "Synthetic date", pregnancy_plans: "No", contraception: "Synthetic contraception",
  flagged_details: { conditions: "Synthetic detail", surgery: "Synthetic detail", glp1: "Synthetic detail" }, optional_notes: "Synthetic private note",
  consent_telehealth: true, consent_compounded: true, consent_terms_privacy: true, signature_typed_name: "Synthetic Patient",
  consent_documents: ["glp1", "general", "telehealth", "privacy", "medication"], electronic_signature_agreement: true, ackGeneral: true, ackNPP: true, ackMedicationPolicy: true,
  wConsent: true, generalConsentSigned: true, telehealthConsentSigned: true, privacyPracticesAcknowledged: true, medicationPolicyAcknowledged: true,
  contact_information_agreement: true, sms_opt_in: false, care_selection: "weight-only", hormone_conditions: [], hrt_acknowledged: false,
};
const hash = (token: string) => createHash("sha256").update(`SYNTHETIC-HMAC:${token}`).digest("hex");
/** Detached clones and per-key queues match durable-save/lock semantics. No DB,
 * filesystem orders, real provider, patient or delivery dependency is present. */
class FakeStore {
  records = new Map<string, any>();
  saves: any[] = [];
  readError = false;
  failSave?: (r: any) => boolean;
  lookupOverride?: string | null;
  lookupError = false;
  forcedCandidates?: string[];
  candidateCalls: { now: number; limit: number }[] = [];
  private tails = new Map<string, Promise<void>>();
  hashCapability = hash;
  async findByResumeToken(token: string) {
    if (this.lookupError) throw Error("SYNTHETIC LOOKUP ERROR");
    if (this.lookupOverride !== undefined) return this.lookupOverride;
    return Array.from(this.records.values()).find(r => r.resumeTokenHash === hash(token))?.clientCheckoutUUID ?? null;
  }
  async medicalCandidates(now: number, limit: number) {
    this.candidateCalls.push({ now, limit });
    if (this.forcedCandidates) return this.forcedCandidates;
    return Array.from(this.records.values()).filter(r => r.state === "verified" && (r.nextSweepAt ?? r.createdAt) <= now)
      .sort((a, b) => (a.nextSweepAt ?? a.createdAt) - (b.nextSweepAt ?? b.createdAt)).slice(0, limit).map(r => r.clientCheckoutUUID);
  }
  async withRecord<T>(key: string, work: (locked: TirzepatideLpLockedRecord<any>) => Promise<T>): Promise<T> {
    const previous = this.tails.get(key) ?? Promise.resolve();
    let release!: () => void;
    const tail = new Promise<void>(resolve => { release = resolve; });
    this.tails.set(key, tail); await previous;
    try {
      return await work({ read: async () => {
        if (this.readError) throw Error("SYNTHETIC READ ERROR");
        return this.records.has(key) ? structuredClone(this.records.get(key)) : null;
      }, save: async r => {
        if (this.failSave?.(r)) throw Error("SYNTHETIC SAVE ERROR");
        this.records.set(key, structuredClone(r)); this.saves.push(structuredClone(r));
      } });
    } finally { release(); if (this.tails.get(key) === tail) this.tails.delete(key); }
  }
  get(key: string) { return structuredClone(this.records.get(key)); }
}
async function fixture(paid = true) {
  const store = new FakeStore(), reporter = vi.fn(), cfg = vi.fn(() => config);
  let now = START;
  const http = vi.fn(async (raw: any, init: RequestInit = {}) => {
    const url = new URL(String(raw)), path = url.pathname;
    if (path === "/sale") return Response.json({ transactionID: 100001, responseCode: "GTW_1000", responseCodeType: "APPROVED" });
    const r = Array.from(store.records.values()).find(r => r.netvalveTransactionId === url.searchParams.get("transactionId"));
    expect(r).toBeDefined();
    if (path === "/inquiry") return Response.json({ transactionID: r.netvalveTransactionId, siteId: config.siteId, currency: "USD", amount: r.totalCents / 100, transactionType: "SALE", responseCode: "GTW_1000", responseCodeType: "APPROVED" });
    if (path === "/order") return Response.json({ clientOrderId: r.paypalOrderId, currency: "USD", orderAmount: r.totalCents / 100, transactions: [{ transactionId: r.netvalveTransactionId, transactionType: "SALE", status: "APPROVED", amount: r.totalCents / 100, currency: "USD" }] });
    throw Error(`Unexpected mocked endpoint ${path}`);
  });
  const deps = { store, fetch: http as any, config: cfg, now: () => now, medicalReporter: reporter, allowMockRuntime: true };
  const api = () => createRedesignGlp1Api(deps);
  const key = randomUUID(), recovery_token = randomBytes(32).toString("base64url");
  const create = { checkout_uuid: key, recovery_token, phase1: structuredClone(phase1), demo_mode: false };
  const order: any = await api()("create", create);
  const auth = { clientCheckoutUUID: key, paypalOrderId: order.paypalOrderId, paymentToken: order.paymentToken };
  if (paid) {
    expect((await api()("capture", { ...auth, netvalvePaymentToken: randomUUID() }) as any).status).toBe("COMPLETED");
    expect(http.mock.calls.filter(([, init]) => init?.method === "POST")).toHaveLength(1);
  }
  http.mockClear(); cfg.mockClear(); reporter.mockClear();
  const setNow = (value: number) => { now = value; };
  const session = () => api()("medicalSession", { auth }) as Promise<any>;
  const save = (draft: any, base_version = 0, screen: any = "p2-meds") => api()("medicalSave", { auth, draft, screen, base_version }) as Promise<any>;
  const resume = (resume_token = store.get(key)?.resumeToken) => api()("medicalResume", { resume_token }) as Promise<any>;
  const recover = () => api()("recover", { checkout_uuid: key, recovery_token }) as Promise<any>;
  const complete = (m: any = medical) => api()("complete", { auth, medical: m }) as Promise<any>;
  const sweep = (extra: any = {}) => runRedesignMedicalReminderSweep({ store, now, reporter, allowMockRuntime: true, ...extra });
  return { store, reporter, cfg, http, key, order, auth, create, deps, api, setNow, session, save, resume, recover, complete, sweep };
}
beforeEach(() => { vi.stubGlobal("fetch", vi.fn(() => { throw Error("LIVE NETWORK FORBIDDEN"); })); });
afterEach(() => { vi.unstubAllGlobals(); });

describe("Actual API paid medical boot and independent durable drafts", () => {
  it("initializes 32 random bytes once immediately after verified capture, including before Phase 2", async () => {
    const f = await fixture(), initial = f.store.get(f.key);
    expect(initial.resumeToken).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(Buffer.from(initial.resumeToken, "base64url")).toHaveLength(32);
    expect(initial.resumeTokenHash).toBe(hash(initial.resumeToken));
    expect(initial.resumeIssuedAt).toBe(START); expect(initial.resumeExpiresAt).toBe(START + REDESIGN_MEDICAL_RESUME_MS);
    expect(initial.nextSweepAt).toBe(START + REDESIGN_MEDICAL_REMINDER_MS); expect(initial.medicalDraft).toBeUndefined();
    f.setNow(START + 5000);
    const a = await f.session(), b = await f.session(), c = await f.recover();
    expect(a).toEqual(b); expect(c).toEqual(a); expect(a.resume_token).toBe(initial.resumeToken);
    expect(a).toMatchObject({ status: "paid", phase1, auth: f.auth, order: f.order, medical_draft: {}, medical_screen: "p2-intro", draft_version: 0 });
    expect(f.store.get(f.key).resumeExpiresAt).toBe(initial.resumeExpiresAt);
    expect(f.http).not.toHaveBeenCalled(); expect(f.cfg).not.toHaveBeenCalled();
  });
  it("independent orders receive independent unguessable resume tokens", async () => {
    const a = await fixture(), b = await fixture(); expect((await a.session()).resume_token).not.toBe((await b.session()).resume_token);
  });
  it("round-trips all partial/intermediate blank, false, inconsistent and unfinished values without defaults", async () => {
    const f = await fixture();
    const partial = { current_medications: [{ name: "", dosage: "Half typed dose", directions: "" }, { name: " Half typed name " }], medications_none: true,
      allergies_text: "unfinished", allergies_none: true, gastroparesis: "", kidney_disease: "", diabetic_retinopathy: "", prior_weight_loss_surgery: "Yes", weight_loss_surgery_type: "",
      pregnancy_plans: "", flagged_details: { conditions: "", surgery: " partial " }, consent_telehealth: false, consent_compounded: false, consent_terms_privacy: false,
      consent_documents: [], electronic_signature_agreement: false, ackGeneral: false, wConsent: false, contact_information_agreement: false, signature_typed_name: "S", hormone_conditions: [], hrt_acknowledged: false };
    expect(await f.save(partial, 0, "p2-consents")).toEqual({ status: "saved", draft_version: 1, updated_at: START });
    const session = await f.session(), recovered = await f.recover(), resumed = await f.resume();
    for (const r of [session, recovered, resumed]) expect(r).toMatchObject({ status: "paid", medical_draft: partial, medical_screen: "p2-consents", draft_version: 1 });
    expect(f.store.get(f.key).medical).toBeUndefined(); expect(f.store.get(f.key).completedAt).toBeUndefined(); expect(f.reporter).not.toHaveBeenCalled(); expect(f.http).not.toHaveBeenCalled();
  });
  it("retains every full final answer as a draft but never completes or infers consent", async () => {
    const f = await fixture(); await f.save(medical, 0, "p2-sign");
    expect((await f.session()).medical_draft).toEqual(medical); expect((await f.session()).status).toBe("paid"); expect(f.store.get(f.key).medicalEvents).toBeUndefined();
  });
  it("whole snapshots replace rather than merge omitted fields", async () => {
    const f = await fixture(); await f.save({ optional_notes: "Old note", allergies_text: "Old allergy" });
    await f.save({}, 1, "p2-intro"); expect((await f.recover()).medical_draft).toEqual({});
  });
  it("reload service instances share drafts, version and server timestamp without mutating snapshot price binding", async () => {
    const f = await fixture(), before = f.store.get(f.key); f.setNow(START + 9000);
    await f.save({ optional_notes: "Synthetic draft" }); const after = f.store.get(f.key);
    for (const key of ["snapshot", "fingerprint", "paymentToken", "verifiedPayment", "medicationCents", "totalCents"]) expect(after[key]).toEqual(before[key]);
    expect(after.medicalUpdatedAt).toBe(START + 9000); expect((await f.recover()).draft_version).toBe(1);
  });
  it("old tab and duplicate ambiguous save cannot overwrite newer draft", async () => {
    const f = await fixture(); await f.save({ optional_notes: "Newest" });
    await expect(f.save({ optional_notes: "Old tab" })).rejects.toMatchObject({ code: "draft_conflict" });
    await expect(f.save({ optional_notes: "Newest" })).rejects.toMatchObject({ code: "draft_conflict" });
    expect((await f.session()).medical_draft).toEqual({ optional_notes: "Newest" });
    await f.save({ optional_notes: "Next" }, 1); expect((await f.session()).draft_version).toBe(2);
  });
  it("concurrent separate API tabs serialize and exactly one base-version save wins", async () => {
    const f = await fixture(); const results = await Promise.allSettled([f.save({ optional_notes: "Tab A" }), f.save({ optional_notes: "Tab B" })]);
    expect(results.filter(r => r.status === "fulfilled")).toHaveLength(1);
    expect((results.find(r => r.status === "rejected") as PromiseRejectedResult).reason.code).toBe("draft_conflict"); expect((await f.session()).draft_version).toBe(1);
  });
  it("commit failure leaves old draft/version and supports a safe same-version retry", async () => {
    const f = await fixture(); f.store.failSave = r => !!r.medicalDraft;
    await expect(f.save({ optional_notes: "Retry" })).rejects.toThrow(); expect((await f.session()).draft_version).toBe(0);
    f.store.failSave = undefined; expect((await f.save({ optional_notes: "Retry" })).draft_version).toBe(1);
  });
  it("failed paid metadata commit cannot cause another Sale; existing verified payment recovery repairs boot", async () => {
    const f = await fixture(false); f.store.failSave = r => !!r.resumeToken;
    await expect(f.api()("capture", { ...f.auth, netvalvePaymentToken: randomUUID() })).rejects.toThrow();
    expect(f.store.get(f.key).verifiedPayment).toBeDefined(); expect(f.store.get(f.key).resumeToken).toBeUndefined();
    f.store.failSave = undefined; f.http.mockClear(); expect((await f.recover()).status).toBe("paid"); expect(f.store.get(f.key).resumeToken).toBeDefined(); expect(f.http).not.toHaveBeenCalled();
  });
  it.each(REDESIGN_MEDICAL_SCREENS)("allows the actual Phase 2 screen %s", async screen => {
    const f = await fixture(); await f.save({}, 0, screen); expect((await f.session()).medical_screen).toBe(screen);
  });
  it.each(["v-confirm", "v-checkout", "p2-unknown", "", null, 3])("rejects non-Phase2 screen %s", async screen => {
    const f = await fixture(); await expect(f.save({}, 0, screen)).rejects.toThrow(); expect(f.store.get(f.key).draftVersion).toBeUndefined();
  });
  it.each([-1, 0.5, "0", null, Number.MAX_SAFE_INTEGER])("rejects invalid base_version %s", async base => {
    const f = await fixture(); await expect(f.save({}, base as any)).rejects.toThrow(); expect(f.store.get(f.key).draftVersion).toBeUndefined();
  });
  it.each([
    { card: "Synthetic card" }, { paymentToken: "x" }, { amount: 1 }, { unknown: "x" }, { completedAt: 1 }, { resumeToken: "x" },
    { current_medications: [{ name: "x", card: "x" }] }, { flagged_details: { unknown: "x" } },
    { medications_none: "false" }, { gastroparesis: true }, { hormone_conditions: ["unknown"] }, { consent_documents: ["unknown"] },
    { optional_notes: "x".repeat(5001) }, { signature_typed_name: "x".repeat(201) }, { allergies_text: "x".repeat(3001) },
    { current_medications: Array(7).fill({ name: "x" }) }, { current_medications: [{ dosage: "x".repeat(301) }] },
    { contraception: "x".repeat(1001) }, { flagged_details: { glp1: "x".repeat(3001) } }, null, [],
  ])("strictly rejects unknown/payment/type/length draft input %#", async draft => {
    const f = await fixture(); await expect(f.save(draft)).rejects.toThrow(); expect(f.store.get(f.key).medicalDraft).toBeUndefined(); expect(f.http).not.toHaveBeenCalled();
  });
  it("refuses getters, class instances, symbols, prototype smuggling and cycles without executing a getter", () => {
    const getter = vi.fn(() => "x"), value = {}; Object.defineProperty(value, "optional_notes", { enumerable: true, get: getter });
    for (const raw of [value, new Date(), { [Symbol("private")]: "x" }, JSON.parse('{"__proto__":{}}')]) expect(() => parseRedesignMedicalDraft(raw)).toThrow();
    const cycle: any = {}; cycle.optional_notes = cycle; expect(() => parseRedesignMedicalDraft(cycle)).toThrow(); expect(getter).not.toHaveBeenCalled();
  });
  it("unpaid session/save fails closed without provider reconciliation or token issuance", async () => {
    const f = await fixture(false); await expect(f.session()).rejects.toThrow(); await expect(f.save({})).rejects.toThrow();
    expect(f.store.get(f.key).resumeToken).toBeUndefined(); expect(f.http).not.toHaveBeenCalled(); expect(f.cfg).not.toHaveBeenCalled();
  });
  it.each(["paymentToken", "paypalOrderId", "clientCheckoutUUID"])("incorrect %s capability cannot read/save", async key => {
    const f = await fixture(); const bad = { ...f.auth, [key]: key === "paymentToken" ? "z".repeat(43) : key === "clientCheckoutUUID" ? randomUUID() : "NV" + "F".repeat(32) };
    await expect(f.api()("medicalSession", { auth: bad })).rejects.toThrow(); await expect(f.api()("medicalSave", { auth: bad, draft: {}, screen: "p2-intro", base_version: 0 })).rejects.toThrow(); expect(f.http).not.toHaveBeenCalled();
  });
});

describe("Anonymous resume is direct encrypted verified state only and fails closed", () => {
  it("uses only the fixed resume query with no patient/health/order data", async () => {
    const f = await fixture(), s = await f.session(), url = new URL(redesignMedicalResumeURL(s.resume_token));
    expect(url.origin + url.pathname).toBe("https://medmethoddirect.com/redesign/intake"); expect(Array.from(url.searchParams.keys())).toEqual(["resume"]);
    expect(url.searchParams.get("resume")).toBe(s.resume_token); expect((await f.resume()).auth).toEqual(f.auth); expect(f.http).not.toHaveBeenCalled();
  });
  it("accepts one millisecond before expiry, rejects exact seven-day expiry, and never rotates/extends on authenticated boot", async () => {
    const f = await fixture(), token = f.store.get(f.key).resumeToken; f.setNow(START + REDESIGN_MEDICAL_RESUME_MS - 1); expect((await f.resume(token)).status).toBe("paid");
    f.setNow(START + REDESIGN_MEDICAL_RESUME_MS); expect(await f.resume(token)).toEqual({ status: "unavailable" });
    expect((await f.session()).resume_token).toBeNull(); expect(f.store.get(f.key).resumeToken).toBe(token); expect(f.store.get(f.key).resumeExpiresAt).toBe(START + REDESIGN_MEDICAL_RESUME_MS);
    expect(f.http).not.toHaveBeenCalled();
  });
  it.each([
    { resumeDisabled: true }, { resumeRevokedAt: START }, { resumeTokenHash: "0".repeat(64) }, { resumeToken: "z".repeat(43) },
    { resumeExpiresAt: START + 8 * 24 * 60 * 60_000 }, { resumeIssuedAt: undefined }, { draftVersion: -1 }, { medicalScreen: "v-checkout" },
    { medicalDraft: { card: "x" } }, { snapshot: { source: "live" } }, { state: "ready" }, { provider: "paypal" }, { mode: "live" }, { is_test: false }, { demo_mode: true },
    { totalCents: 1 }, { medicationCents: 1 }, { shippingCents: -1 }, { captureAttempts: 0 }, { netvalveTransactionId: "100002" }, { clientCheckoutUUID: randomUUID() },
  ])("corrupt/disabled/mismatched isolated record fails closed %#", async patch => {
    const f = await fixture(), token = f.store.get(f.key).resumeToken; Object.assign(f.store.records.get(f.key), patch); f.store.lookupOverride = f.key;
    expect(await f.resume(token)).toEqual({ status: "unavailable" }); expect(f.http).not.toHaveBeenCalled(); expect(f.reporter).not.toHaveBeenCalled();
  });
  it.each(["amount", "currency", "captureId", "status", "verifiedAt", "internalOrderUUID", "paypalOrderId", "shipping_fee", "is_test"])("verified payment %s is checked directly", async key => {
    const f = await fixture(); f.store.records.get(f.key).verifiedPayment[key] = key === "verifiedAt" ? -1 : key === "is_test" ? false : "CORRUPT";
    expect(await f.resume()).toEqual({ status: "unavailable" }); expect(f.http).not.toHaveBeenCalled();
  });
  it("wrong or rotated token, absent lookup, wrong-record lookup, and storage errors cannot expose clinical data", async () => {
    const f = await fixture(); expect(await f.resume(randomBytes(32).toString("base64url"))).toEqual({ status: "unavailable" });
    f.store.lookupOverride = randomUUID(); expect(await f.resume()).toEqual({ status: "unavailable" });
    f.store.lookupOverride = f.key; f.store.readError = true; expect(await f.resume()).toEqual({ status: "unavailable" });
    f.store.readError = false; f.store.lookupError = true; expect(await f.resume()).toEqual({ status: "unavailable" });
    const without = { withRecord: f.store.withRecord.bind(f.store) };
    expect(await createRedesignGlp1Api({ ...f.deps, store: without })("medicalResume", { resume_token: f.store.get(f.key).resumeToken })).toEqual({ status: "unavailable" });
    expect(f.http).not.toHaveBeenCalled();
  });
  it("an injected fake lookup still must match the encrypted token and checkout identity", async () => {
    const f = await fixture(); const lookup = vi.fn(async () => f.key), api = createRedesignGlp1Api({ ...f.deps, findByResumeToken: lookup });
    expect((await api("medicalResume", { resume_token: f.store.get(f.key).resumeToken }) as any).status).toBe("paid");
    expect(await api("medicalResume", { resume_token: "z".repeat(43) })).toEqual({ status: "unavailable" }); expect(lookup).toHaveBeenCalledTimes(2); expect(f.http).not.toHaveBeenCalled();
  });
  it("future-issued token fails closed", async () => { const f = await fixture(); f.setNow(START - 1); expect(await f.resume()).toEqual({ status: "unavailable" }); });
});

describe("One-hour reminders and completion use durable contact-only encrypted events, never send", () => {
  it("not at 59 minutes; exactly one hour logs once even with no Phase2 answer or boot", async () => {
    const f = await fixture(); f.setNow(START + 59 * 60_000); expect((await f.sweep()).logged).toBe(0); expect(f.reporter).not.toHaveBeenCalled();
    f.setNow(START + REDESIGN_MEDICAL_REMINDER_MS); expect((await f.sweep()).logged).toBe(1); expect((await f.sweep()).logged).toBe(0);
    const r = f.store.get(f.key); expect(r.medicalDraft).toBeUndefined(); expect(r.medicalEvents).toHaveLength(1); expect(f.reporter).toHaveBeenCalledTimes(1); expect(r.nextSweepAt).toBe(Number.MAX_SAFE_INTEGER); expect(f.http).not.toHaveBeenCalled();
  });
  it("legacy paid no-boot records issue a seven-day token from verifiedAt and are not starved by legacy ready rows", async () => {
    const f = await fixture(), r = f.store.records.get(f.key);
    for (const k of ["resumeToken", "resumeTokenHash", "resumeIssuedAt", "resumeExpiresAt", "nextSweepAt"]) delete r[k];
    for (let i = 0; i < 20; i++) { const key = randomUUID(); f.store.records.set(key, { ...structuredClone(r), clientCheckoutUUID: key, state: "ready", verifiedPayment: undefined, createdAt: START - 10000 }); }
    f.setNow(START + REDESIGN_MEDICAL_REMINDER_MS); expect((await f.sweep()).logged).toBe(1);
    expect(f.store.get(f.key).resumeIssuedAt).toBe(START); expect(f.store.get(f.key).resumeExpiresAt).toBe(START + REDESIGN_MEDICAL_RESUME_MS); expect((await f.resume()).status).toBe("paid"); expect(f.http).not.toHaveBeenCalled();
  });
  it("event payload is exactly contact/tag/link only, with no answers, clinical/order/drug/card references", async () => {
    const f = await fixture(); await f.save(medical); f.setNow(START + REDESIGN_MEDICAL_REMINDER_MS); await f.sweep();
    const payload = f.reporter.mock.calls[0][0];
    expect(Object.keys(payload).sort()).toEqual(["email", "event", "first_name", "is_test", "last_name", "phone", "remove_tags", "resume_url", "tag"]);
    expect(payload).toEqual({ event: "mmd_redesign.medical_file_incomplete", first_name: phase1.first_name, last_name: phase1.last_name, email: phase1.email, phone: phase1.phone, tag: "medical-file-incomplete", resume_url: redesignMedicalResumeURL(f.store.get(f.key).resumeToken), remove_tags: [], is_test: true });
    const text = JSON.stringify(payload); for (const secret of ["Synthetic private note", "Synthetic allergen", "semaglutide", f.key, f.order.internalOrderUUID, f.order.paymentToken, "100001"]) expect(text).not.toContain(secret);
  });
  it("concurrent sweeps serialize one incomplete log, including forced duplicate candidates", async () => {
    const f = await fixture(); f.setNow(START + REDESIGN_MEDICAL_REMINDER_MS); f.store.forcedCandidates = [f.key, f.key];
    const results = await Promise.all([f.sweep(), f.sweep(), f.sweep()]); expect(results.reduce((n, r) => n + r.logged, 0)).toBe(1); expect(f.reporter).toHaveBeenCalledTimes(1); expect(f.store.get(f.key).medicalEvents).toHaveLength(1);
  });
  it("failed event commit is not reported and is safely retried once", async () => {
    const f = await fixture(); f.setNow(START + REDESIGN_MEDICAL_REMINDER_MS); f.store.failSave = r => !!r.medicalEvents?.length;
    expect((await f.sweep()).failed).toBe(1); expect(f.store.get(f.key).medicalEvents).toBeUndefined(); expect(f.reporter).not.toHaveBeenCalled();
    f.store.failSave = undefined; expect((await f.sweep()).logged).toBe(1); expect((await f.sweep()).logged).toBe(0);
  });
  it("observer errors do not undo/retry durable logs, and ordinary console never sees patient/bearer", async () => {
    const f = await fixture(), info = vi.spyOn(console, "info").mockImplementation(() => {}), log = vi.spyOn(console, "log").mockImplementation(() => {});
    try { f.setNow(START + REDESIGN_MEDICAL_REMINDER_MS); expect((await f.sweep({ reporter: () => { throw Error("observer failed"); } })).logged).toBe(1); expect((await f.sweep()).logged).toBe(0); expect(info).not.toHaveBeenCalled(); expect(log).not.toHaveBeenCalled(); }
    finally { info.mockRestore(); log.mockRestore(); }
  });
  it("completion before due suppresses incomplete, revokes resume, clears independent draft and logs complete once", async () => {
    const f = await fixture(), token = f.store.get(f.key).resumeToken; await f.save(medical, 0, "p2-sign"); f.setNow(START + 30 * 60_000);
    expect((await f.complete()).status).toBe("completed"); expect((await f.complete()).status).toBe("completed");
    const r = f.store.get(f.key); expect(r.medical).toEqual(medical); expect(r.completedAt).toBe(START + 30 * 60_000); expect(r.medicalDraft).toBeUndefined(); expect(r.resumeToken).toBeUndefined(); expect(r.resumeTokenHash).toBeUndefined();
    expect(r.medicalEvents).toHaveLength(1); expect(f.reporter).toHaveBeenCalledTimes(1); expect(f.reporter.mock.calls[0][0]).toMatchObject({ event: "mmd_redesign.medical_file_complete", resume_url: null, remove_tags: ["medical-file-incomplete"], tag: "medical-file-complete", is_test: true });
    expect(await f.resume(token)).toEqual({ status: "unavailable" }); expect(await f.session()).toMatchObject({ status: "completed", medical, medical_draft: {}, resume_token: null, resume_expires_at: null }); expect((await f.recover()).status).toBe("completed");
    f.setNow(START + REDESIGN_MEDICAL_REMINDER_MS); expect((await f.sweep()).logged).toBe(0); await expect(f.save({ optional_notes: "late" }, 1)).rejects.toThrow(); expect(f.http).not.toHaveBeenCalled();
  });
  it("incomplete then complete emits exactly one removal event with no new incomplete after completion", async () => {
    const f = await fixture(); f.setNow(START + REDESIGN_MEDICAL_REMINDER_MS); await f.sweep(); await f.complete(); await f.complete(); await f.sweep();
    expect(f.store.get(f.key).medicalEvents.map((e: any) => e.payload.event)).toEqual(["mmd_redesign.medical_file_incomplete", "mmd_redesign.medical_file_complete"]);
    expect(f.reporter).toHaveBeenCalledTimes(2); expect(f.reporter.mock.calls[1][0].remove_tags).toEqual(["medical-file-incomplete"]); expect(f.reporter.mock.calls[1][0].resume_url).toBeNull();
  });
  it("parallel completes finalize once; a race with save cannot overwrite completed clinical snapshot", async () => {
    const f = await fixture(); const results = await Promise.allSettled([f.complete(), f.complete(), f.save({ optional_notes: "racing" })]);
    expect(results.slice(0, 2).every(r => r.status === "fulfilled")).toBe(true); const r = f.store.get(f.key); expect(r.medical).toEqual(medical); expect(r.medicalDraft).toBeUndefined(); expect(r.medicalEvents).toHaveLength(1); expect(f.reporter).toHaveBeenCalledTimes(1);
  });
  it("completion/event atomic save failure leaves token/draft intact; retry finalizes and reports once", async () => {
    const f = await fixture(); await f.save({ optional_notes: "intact" }); const token = f.store.get(f.key).resumeToken; f.store.failSave = r => r.completedAt !== undefined;
    await expect(f.complete()).rejects.toThrow(); expect(f.store.get(f.key).completedAt).toBeUndefined(); expect((await f.resume(token)).medical_draft).toEqual({ optional_notes: "intact" }); expect(f.reporter).not.toHaveBeenCalled();
    f.store.failSave = undefined; await f.complete(); await f.complete(); expect(f.reporter).toHaveBeenCalledTimes(1);
  });
  it("recovery receipt retains the exact original receipt fields without a payment bearer", async () => {
    const f=await fixture(), result=await f.recover();
    expect(Object.keys(result.receipt).sort()).toEqual(["amount","captureId","internalOrderUUID","is_test","mode","paypalOrderId","provider","shipping_fee","status"]);
    expect(result.receipt).not.toHaveProperty("paymentToken");
  });
  it("partial saved draft then no further activity is still due exactly from verifiedAt", async () => {
    const f=await fixture();f.setNow(START+10*60_000);await f.save({optional_notes:"Unfinished"});
    f.setNow(START+REDESIGN_MEDICAL_REMINDER_MS);expect((await f.sweep()).logged).toBe(1);
    expect(f.store.get(f.key).medicalDraft).toEqual({optional_notes:"Unfinished"});expect(f.http).not.toHaveBeenCalled();
  });
  it("legacy never-boot expired payment cannot issue a newly extended resume link", async () => {
    const f=await fixture(),r=f.store.records.get(f.key);
    for(const key of ["resumeToken","resumeTokenHash","resumeIssuedAt","resumeExpiresAt","nextSweepAt"])delete r[key];
    f.setNow(START+REDESIGN_MEDICAL_RESUME_MS);expect((await f.sweep()).logged).toBe(0);
    expect(f.store.get(f.key).resumeExpiresAt).toBe(START+REDESIGN_MEDICAL_RESUME_MS);expect(f.reporter).not.toHaveBeenCalled();
  });
  it("completed recovery still enforces original conditional pregnancy/history answers", async () => {
    const f=await fixture();await f.complete();
    for(const patch of [{pregnancy_plans:""},{flagged_details:{}}]){
      f.store.records.get(f.key).medical={...medical,...patch};expect(await f.recover()).toEqual({status:"unavailable"});
      await expect(f.session()).rejects.toThrow();
    }
    expect(f.http).not.toHaveBeenCalled();
  });
  it("a clinical snapshot without completion timestamp is unavailable, not an inferred completion", async () => {
    const f=await fixture();f.store.records.get(f.key).medical=medical;
    expect(await f.resume()).toEqual({status:"unavailable"});expect(await f.recover()).toEqual({status:"unavailable"});expect(f.http).not.toHaveBeenCalled();
  });
  it("corrupt event health fields, bearer URL extras, wrong contact and duplicate events fail closed", async () => {
    const f=await fixture();f.setNow(START+REDESIGN_MEDICAL_REMINDER_MS);await f.sweep();const event=f.store.get(f.key).medicalEvents[0];
    for(const events of [[{...event,payload:{...event.payload,medical:medical}}],[{...event,payload:{...event.payload,resume_url:event.payload.resume_url+"&name=private"}}],
      [{...event,payload:{...event.payload,email:"wrong@example.invalid"}}],[event,event]]){
      f.store.records.get(f.key).medicalEvents=events;expect(await f.resume()).toEqual({status:"unavailable"});
    }
    expect(f.http).not.toHaveBeenCalled();
  });
  it("detached injected lookup without store hash method still verifies server-derived token hash", async () => {
    const f=await fixture(false),store={withRecord:f.store.withRecord.bind(f.store)},lookup=async()=>f.key;
    const api=createRedesignGlp1Api({...f.deps,store,findByResumeToken:lookup});
    await api("capture",{...f.auth,netvalvePaymentToken:randomUUID()});const token=f.store.get(f.key).resumeToken;
    expect(f.store.get(f.key).resumeTokenHash).toBe(createHash("sha256").update(token).digest("hex"));f.http.mockClear();
    expect((await api("medicalResume",{resume_token:token}) as any).status).toBe("paid");
    f.store.records.get(f.key).resumeTokenHash="0".repeat(64);expect(await api("medicalResume",{resume_token:token})).toEqual({status:"unavailable"});expect(f.http).not.toHaveBeenCalled();
  });
  it.each([
    { consent_telehealth: false }, { electronic_signature_agreement: false }, { consent_documents: [] }, { signature_typed_name: "Onlyone" },
    { pregnancy_plans: "" }, { flagged_details: {} }, { prior_weight_loss_surgery: "Yes", weight_loss_surgery_type: "" },
    { medications_none: true }, { allergies_none: true }, { care_selection: "weight-hormone", hormone_conditions: [] },
    { care_selection: "weight-hormone", hormone_conditions: ["breast"], hrt_acknowledged: false }, { hormone_conditions: ["none"] },
    { card: "x" },
  ])("original strict full/conditional complete validation remains enforced %#", async patch => {
    const f = await fixture(); await expect(f.complete({ ...medical, ...patch })).rejects.toThrow(); expect(f.store.get(f.key).completedAt).toBeUndefined(); expect(f.reporter).not.toHaveBeenCalled(); expect(f.http).not.toHaveBeenCalled();
  });
  it("due bound candidates exclude unpaid/corrupt/completed/expired/disabled and never create events or provider reads", async () => {
    for (const patch of [{ state: "ready", verifiedPayment: undefined }, { totalCents: 1 }, { resumeDisabled: true }]) {
      const f = await fixture(); Object.assign(f.store.records.get(f.key), patch); f.store.forcedCandidates = [f.key]; f.setNow(START + REDESIGN_MEDICAL_REMINDER_MS);
      expect((await f.sweep()).logged).toBe(0); expect(f.reporter).not.toHaveBeenCalled(); expect(f.http).not.toHaveBeenCalled();
    }
    const f = await fixture(); f.setNow(START + REDESIGN_MEDICAL_RESUME_MS); expect((await f.sweep()).logged).toBe(0); expect(f.reporter).not.toHaveBeenCalled();
  });
  it("bounded five-record batches progress after terminalized reminders without legacy ready starvation", async () => {
    const f = await fixture(), base = f.store.get(f.key);
    for (let i = 0; i < 8; i++) { const key = randomUUID(), internal = randomUUID(), id = "NV" + internal.replace(/-/g, "").toUpperCase();
      f.store.records.set(key, { ...structuredClone(base), clientCheckoutUUID: key, internalOrderUUID: internal, paypalOrderId: id, resumeToken: randomBytes(32).toString("base64url"), resumeTokenHash: undefined,
        verifiedPayment: { ...base.verifiedPayment, internalOrderUUID: internal, paypalOrderId: id } }); const r = f.store.records.get(key); r.resumeTokenHash = hash(r.resumeToken);
    }
    f.setNow(START + REDESIGN_MEDICAL_REMINDER_MS); expect((await f.sweep({ limit: 100 })).logged).toBe(5); expect((await f.sweep()).logged).toBe(4); expect((await f.sweep()).logged).toBe(0); expect(f.store.candidateCalls.every(c => c.limit === 5)).toBe(true); expect(f.http).not.toHaveBeenCalled();
  });
  it("development gate denies real/default stores before any lookup/provider/storage and requires detached sweep injection", async () => {
    await expect(createRedesignGlp1Api()("medicalSession", { auth: {} })).rejects.toThrow("disabled in development");
    await expect(runRedesignMedicalReminderSweep()).rejects.toThrow();
    const f = await fixture(); await expect(runRedesignMedicalReminderSweep({ store: f.store, now: START })).rejects.toThrow();
  });
});
