import { readFileSync } from "node:fs";
import vm from "node:vm";
import { describe, expect, it, vi } from "vitest";
const script = readFileSync(new URL("../client/src/redesign/components/glp1-intake-api.js", import.meta.url), "utf8");
const contextScript = readFileSync(new URL("../client/src/redesign/components/glp1-intake-context.js", import.meta.url), "utf8");
const catalog = JSON.parse(readFileSync(new URL("../client/src/redesign/components/glp1-catalog.json", import.meta.url), "utf8"));
const uuid = "4b331538-626c-4d64-98f0-d191cdf8756e", internal = "ee6fc51f-b2cc-4d13-a459-0b1f05b018a0";
const token = "z".repeat(43);
const phase1 = { drug: "tirzepatide", medication_choice: "tirzepatide", plan: "monthly", size: "", source: "redesign" };
const order = { internalOrderUUID: internal, paypalOrderId: "NV" + internal.replace(/-/g, "").toUpperCase(), paymentToken: "a".repeat(43), amount: "174.00", shipping_fee: "25.00", mode: "sandbox", is_test: true };
const auth = { clientCheckoutUUID: uuid, paymentToken: order.paymentToken, paypalOrderId: order.paypalOrderId };
const receipt = { ...order, status: "COMPLETED", captureId: "100001" };
const recovered = { status: "paid", auth, order, receipt, phase1, medical_draft: { optional_notes: "Synthetic draft" }, medical_screen: "p2-notes", draft_version: 3, resume_token: token, resume_expires_at: Date.now() + 604800000 };
function setup(options: { resume?: string; savedResume?: string; conflict?: boolean; failSave?: boolean; invalidResume?: boolean; delayed?: boolean; status?: string; noDraftVersion?: boolean } = {}) {
  const local = new Map<string, string>([["mmd:redesign:glp1:checkout:v1", JSON.stringify({ version: 1, checkout_uuid: uuid, recovery_token: token })]]);
  const session = new Map<string, string>();
  if (options.savedResume) session.set("mmd:redesign:glp1:medical-resume:v1", options.savedResume);
  const calls: { action: string; body: any; init: any }[] = [];
  let release: (() => void) | undefined;
  const delay = new Promise<void>(resolve => { release = resolve; });
  const complete = vi.fn(async () => ({ status: "completed" })), adopt = vi.fn();
  const window: any = {
    setTimeout, clearTimeout, AbortController, console: { info: vi.fn() },
    localStorage: { getItem: (k: string) => local.get(k) ?? null, setItem: (k: string, v: string) => local.set(k, v), removeItem: (k: string) => local.delete(k) },
    sessionStorage: { getItem: (k: string) => session.get(k) ?? null, setItem: (k: string, v: string) => session.set(k, v), removeItem: (k: string) => session.delete(k) },
    MmdRedesignGlp1Context: { valid: true, demoRequested: false, resumeToken: options.resume, getSelection: () => phase1, setSelection: vi.fn() },
    MmdRedesignNetvalveTransport: () => ({ adoptRecovery: adopt, init: async () => ({ status: "ready" }), complete, getReceipt: () => receipt }),
    fetch: vi.fn(async (_url: string, init: any) => {
      const action = _url.split("/").at(-1)!, body = JSON.parse(init.body);
      calls.push({ action, body, init });
      if (action === "medicalSave") {
        if (options.delayed && calls.filter(c => c.action === "medicalSave").length === 1) await delay;
        if (options.failSave) throw Error("Synthetic offline");
        if (options.conflict) return { ok: false, json: async () => ({ code: "draft_conflict" }) };
        return { ok: true, json: async () => ({ status: "saved", draft_version: body.base_version + 1, updated_at: 1000 }) };
      }
      if (action === "medicalResume" && options.invalidResume) return { ok: false, json: async () => ({ code: "invalid_token" }) };
      const result: any = { ...recovered, status: options.status ?? "paid" };
      if (options.noDraftVersion && action === "recover") delete result.draft_version;
      return { ok: true, json: async () => result };
    })
  };
  vm.runInNewContext(script, { window, document: { querySelector: () => null }, Promise, Set, Uint8Array });
  return { api: window.MmdRedesignGlp1Api, window, local, session, calls, complete, adopt, release: () => release!() };
}
describe("Medical browser wrapper, actual shipped script", () => {
  it("uses only medicalResume on a capability link and preserves the existing unrelated payment pointer", async () => {
    const h = setup({ resume: token }), before = [...h.local];
    expect((await h.api.recover()).medical_draft.optional_notes).toBe("Synthetic draft");
    expect(h.calls.map(c => c.action)).toEqual(["medicalResume"]); expect([...h.local]).toEqual(before);
    expect(h.calls[0].body).toEqual({ resume_token: token }); expect(h.adopt).toHaveBeenCalledOnce();
  });
  it("refresh after scrubbed resume URL uses a separate session-only opaque token", async () => {
    const h = setup({ resume: token }); await h.api.recover();
    const raw = h.session.get("mmd:redesign:glp1:medical-resume:v1")!;
    expect(JSON.parse(raw)).toEqual({ version: 1, resume_token: token }); expect(raw).not.toContain("Synthetic");
    const reload = setup({ savedResume: raw }); await reload.api.recover(); expect(reload.calls[0].action).toBe("medicalResume");
  });
  it("invalid resume never falls back to a new checkout", async () => {
    const h = setup({ resume: token, invalidResume: true });
    expect((await h.api.recover()).status).toBe("unavailable"); expect(h.calls.map(c => c.action)).toEqual(["medicalResume"]);
  });
  it("corrupted resume storage fails visibly without provider activity", async () => {
    const h = setup({ savedResume: '{"version":1,"resume_token":"bad"}' });
    expect((await h.api.recover()).status).toBe("unavailable"); expect(h.calls).toHaveLength(0);
  });
  it("uses recovered draft/version without an unnecessary extra session request", async () => {
    const h = setup(); await h.api.recover(); const state = await h.api.getMedicalSession();
    expect(state.draft_version).toBe(3); expect(h.calls.map(c => c.action)).toEqual(["recover"]);
  });
  it("requests the authenticated session if an older recovery envelope has no draft metadata", async () => {
    const h = setup({ noDraftVersion: true }); await h.api.recover(); await h.api.getMedicalSession();
    expect(h.calls.map(c => c.action)).toEqual(["recover", "medicalSession"]); expect(h.calls[1].body).toEqual({ auth });
  });
  it("serializes concurrent autosaves using successive acknowledged versions", async () => {
    const h = setup({ delayed: true }); await h.api.recover();
    const a = h.api.saveMedicalDraft({ draft: { optional_notes: "A" }, screen: "p2-notes" });
    const b = h.api.saveMedicalDraft({ draft: { optional_notes: "AB" }, screen: "p2-notes" });
    await vi.waitFor(() => expect(h.calls.filter(c => c.action === "medicalSave")).toHaveLength(1));
    h.release(); await Promise.all([a, b]);
    const saves = h.calls.filter(c => c.action === "medicalSave"); expect(saves.map(c => c.body.base_version)).toEqual([3, 4]);
    expect((await h.api.getMedicalSession()).medical_draft.optional_notes).toBe("AB"); expect([...h.local].join()).not.toContain("optional_notes");
  });
  it("does not mark an offline draft as acknowledged or allow submission past failed saving", async () => {
    const h = setup({ failSave: true }); await h.api.recover();
    await expect(h.api.saveMedicalDraft({ draft: { optional_notes: "Unsaved" }, screen: "p2-notes" })).rejects.toThrow();
    expect((await h.api.getMedicalSession()).draft_version).toBe(3); await expect(h.api.complete({})).rejects.toThrow(); expect(h.complete).not.toHaveBeenCalled();
  });
  it("stale version returns an explicit safe conflict instead of overwriting", async () => {
    const h = setup({ conflict: true }); await h.api.recover();
    await expect(h.api.saveMedicalDraft({ draft: {}, screen: "p2-notes" })).rejects.toThrow("changed in another tab");
    expect((await h.api.getMedicalSession()).draft_version).toBe(3);
  });
  it("submits only after queued saving finishes and clears the opaque session-resume pointer", async () => {
    const h = setup({ resume: token, delayed: true }); await h.api.recover();
    const save = h.api.saveMedicalDraft({ draft: {}, screen: "p2-notes" }); const finish = h.api.complete({});
    await vi.waitFor(() => expect(h.calls.filter(c => c.action === "medicalSave")).toHaveLength(1)); expect(h.complete).not.toHaveBeenCalled();
    h.release(); await save; await finish; expect(h.complete).toHaveBeenCalledOnce(); expect(h.session.size).toBe(0);
    await expect(h.api.saveMedicalDraft({ draft: {}, screen: "p2-notes" })).rejects.toThrow();
  });
  it("allows pagehide keepalive for a bounded medical save only", async () => {
    const h = setup(); await h.api.recover(); await h.api.saveMedicalDraft({ draft: {}, screen: "p2-notes", keepalive: true });
    const save = h.calls.at(-1)!; expect(save.init.keepalive).toBe(true); expect(save.init.referrerPolicy).toBe("no-referrer"); expect(save.init.cache).toBe("no-store");
  });
  it("explicit close can remove resume-session capability without erasing payment recovery", async () => {
    const h = setup({ resume: token }); await h.api.recover(); h.api.clearMedicalResumeSession(); expect(h.session.size).toBe(0); expect(h.local.size).toBe(1);
  });
});
describe("Resume URL parsing, actual shipped context script", () => {
  function run(search: string) {
    const replaceState = vi.fn(); const window: any = { location: { search }, history: { replaceState }, MmdRedesignGlp1Catalog: catalog };
    vm.runInNewContext(contextScript, { window, document: {}, URLSearchParams }); return { context: window.MmdRedesignGlp1Context, replaceState };
  }
  it("captures only the random token and scrubs before the funnel", () => { const h = run("?resume=" + token); expect(h.context.valid).toBe(true); expect(h.context.resumeToken).toBe(token); expect(h.replaceState).toHaveBeenCalledWith(null, "", "/redesign/intake"); });
  it.each(["?resume=bad", "?resume=" + token + "&resume=" + token, "?resume=" + token + "&prefill=demo", "?resume=" + token + "&email=test@example.invalid", "?resume=" + token + "&drug=semaglutide"])("rejects unsafe resume metadata %s", search => { const h = run(search); expect(h.context.valid).toBe(false); expect(h.replaceState).toHaveBeenCalledOnce(); });
});
