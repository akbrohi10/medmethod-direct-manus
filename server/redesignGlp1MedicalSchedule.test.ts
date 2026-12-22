import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  createRedesignMedicalScheduleRunner, REDESIGN_MEDICAL_NATIVE_CRON,
  REDESIGN_MEDICAL_SWEEP_ENABLE_ENV,
} from "./redesignGlp1MedicalSchedule";
import { runRedesignMedicalSweepCli } from "../scripts/sweep-redesign-medical";
import { runRedesignMedicalReminderSweep } from "./redesignGlp1Payment";
import { REDESIGN_MEDICAL_REMINDER_MS, REDESIGN_MEDICAL_RESUME_MS, type RedesignMedicalRecord } from "./redesignGlp1Medical";
import type { TirzepatideLpLockedRecord } from "./tirzepatideLpPayment";

const forbidden = vi.hoisted(() => ({
  mysql: vi.fn(() => { throw Error("REAL DATABASE FORBIDDEN"); }),
  ghl: vi.fn(() => { throw Error("GHL FORBIDDEN"); }),
  heartbeat: vi.fn(() => { throw Error("SCHEDULE REGISTRATION FORBIDDEN"); }),
  pipeline: vi.fn(() => { throw Error("PIPELINE FORBIDDEN"); }),
  auth: vi.fn(() => { throw Error("LIVE AUTH FORBIDDEN"); }),
}));
vi.mock("mysql2/promise", () => ({ default: { createPool: forbidden.mysql } }));
vi.mock("./_core/sdk", () => ({ sdk: { authenticateRequest: forbidden.auth } }));
vi.mock("./_core/heartbeat", () => ({ createHeartbeatJob: forbidden.heartbeat, listHeartbeatJobs: forbidden.heartbeat }));
vi.mock("./scheduledChargeHandler", () => ({ runSweep: forbidden.pipeline, ensureGlobalSweepCron: forbidden.heartbeat }));
vi.mock("./ghlWebhookHandler", () => ({ handleGhlWebhook: forbidden.ghl }));

const START = Date.parse("2026-12-22T00:00:00Z");
const KEY = "11111111-1111-4111-8111-111111111111";
const ORDER = "22222222-2222-4222-8222-222222222222";
const ORDER_ID = `NV${ORDER.replace(/-/g, "").toUpperCase()}`;
const production = () => ({ NODE_ENV: "production", [REDESIGN_MEDICAL_SWEEP_ENABLE_ENV]: "1" });
const emptyResult = { status: "logged_only" as const, scanned: 0, logged: 0, skipped: 0, failed: 0, clinical_dispatch: "disabled" as const };
function paidRecord(): RedesignMedicalRecord {
  return {
    internalOrderUUID: ORDER, clientCheckoutUUID: KEY, fingerprint: "a".repeat(64), paymentToken: "t".repeat(43),
    provider: "netvalve", netvalveTransactionId: "100001", netvalve: { siteId: "synthetic-schedule", clientIdHash: "b".repeat(64) },
    snapshot: {
      first_name: "Synthetic", last_name: "Patient", email: "synthetic.schedule@example.invalid", phone: "+14045550123", date_of_birth: "1985-01-15",
      state: "Georgia", biological_sex: "Female", primary_goal: "Sustainable Weight Loss", pregnancy_breastfeeding: "No",
      height_feet: 5, height_inches: 6, weight_lbs: 220, goal_weight_lbs: 170, medical_conditions: [], recent_upcoming_surgery: "No", surgery_details: "",
      prior_glp1_use: "Never Taken", medication_choice: "semaglutide", drug: "semaglutide", plan: "monthly", size: "", source: "redesign",
      shipping_address_line1: "123 Synthetic St", shipping_address_line2: "", shipping_city: "Atlanta", shipping_state: "Georgia", shipping_zip: "30301",
    },
    plan: "monthly", medicationCents: 12900, shippingCents: 2500, totalCents: 15400, mode: "sandbox", is_test: true, demo_mode: false,
    createdAt: START, createRequestId: "synthetic-create", captureRequestId: "synthetic-capture", state: "verified", paypalOrderId: ORDER_ID,
    createAttempts: 0, captureAttempts: 1, firstCreateAttemptAt: START, firstCaptureAttemptAt: START,
    verifiedPayment: { provider: "netvalve", status: "COMPLETED", internalOrderUUID: ORDER, paypalOrderId: ORDER_ID, captureId: "100001",
      currency: "USD", amount: "154.00", shipping_fee: "25.00", mode: "sandbox", is_test: true, verifiedAt: START },
    nextSweepAt: START + REDESIGN_MEDICAL_REMINDER_MS,
    medicalDraft: { optional_notes: "SYNTHETIC PRIVATE HEALTH NOTE", consent_telehealth: false },
    medicalUpdatedAt: START, draftVersion: 1, medicalScreen: "p2-intro",
  };
}
/** All records and locks are in memory. A fresh runner shares durable fake state
 * rather than relying on browser visits, process timers or in-process dedup. */
class FakeStore {
  records = new Map<string, RedesignMedicalRecord>([[KEY, paidRecord()]]);
  forceCandidates = false;
  saves = 0;
  private tails = new Map<string, Promise<void>>();
  hashCapability = (token: string) => createHash("sha256").update(token).digest("hex");
  medicalCandidates = vi.fn(async (now: number, limit: number) => [...this.records.values()]
    .filter(r => this.forceCandidates || (r.nextSweepAt ?? r.createdAt) <= now).slice(0, limit).map(r => r.clientCheckoutUUID));
  async withRecord<T>(key: string, work: (locked: TirzepatideLpLockedRecord<RedesignMedicalRecord>) => Promise<T>): Promise<T> {
    const previous = this.tails.get(key) ?? Promise.resolve();
    let release!: () => void;
    const tail = new Promise<void>(resolve => { release = resolve; });
    this.tails.set(key, tail); await previous;
    try {
      return await work({ read: async () => this.records.has(key) ? structuredClone(this.records.get(key)!) : null,
        save: async record => { this.records.set(key, structuredClone(record)); this.saves++; } });
    } finally { release(); if (this.tails.get(key) === tail) this.tails.delete(key); }
  }
}
function detached(store: FakeStore, now: number) {
  return createRedesignMedicalScheduleRunner({ env: production(), sweep: runRedesignMedicalReminderSweep, now: () => now });
}
beforeEach(() => {
  vi.clearAllMocks();
  vi.stubGlobal("fetch", vi.fn(() => { throw Error("LIVE FETCH FORBIDDEN"); }));
});
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

 describe("Production-only, inactive-by-default native runner", () => {
  it.each([undefined, "development", "test", "staging"])('denies NODE_ENV %s before backend access', async NODE_ENV => {
    const sweep = vi.fn().mockResolvedValue(emptyResult);
    await expect(createRedesignMedicalScheduleRunner({ env: { NODE_ENV, [REDESIGN_MEDICAL_SWEEP_ENABLE_ENV]: "1" }, sweep })()).rejects.toMatchObject({ code: "production_required" });
    expect(sweep).not.toHaveBeenCalled();
  });
  it.each([undefined, "0", "false", "true", ""])('stays inactive with switch %s', async enabled => {
    const sweep = vi.fn().mockResolvedValue(emptyResult);
    await expect(createRedesignMedicalScheduleRunner({ env: { NODE_ENV: "production", [REDESIGN_MEDICAL_SWEEP_ENABLE_ENV]: enabled }, sweep })()).rejects.toMatchObject({ code: "inactive" });
    expect(sweep).not.toHaveBeenCalled();
  });
  it.each([
    ["MANUS_ADDON_RUNTIME_PUBLIC_ORIGIN", "https://synthetic.invalid"], ["MANUS_ADDON_PREVIEW_PUBLIC_ORIGIN", "https://synthetic.invalid"],
    ["MANUS_CONFIG_RESULT_FILEPATH", "/synthetic/result"], ["MANUS_CONFIG_RESULT_PATH", "/synthetic/result"],
    ["MANUS_CONNECTOR_PROXY_REQUIRED", "1"], ["ADDON_ALLOW_MULTI_PROJECT_SANDBOX", "1"], ["MANUS_ADDON_REGISTRY_ENABLED", "1"], ["REPL_ID", "synthetic-development"],
  ])('denies shared/development host marker %s even with production switch', async (key, value) => {
    const sweep = vi.fn().mockResolvedValue(emptyResult);
    await expect(createRedesignMedicalScheduleRunner({ env: { ...production(), [key]: value }, sweep })()).rejects.toMatchObject({ code: "untrusted_runtime" });
    expect(sweep).not.toHaveBeenCalled();
  });
  it("allows an explicitly activated trusted Replit Scheduled Deployment with an injected sweep", async () => {
    const sweep = vi.fn().mockResolvedValue(emptyResult);
    const runner = createRedesignMedicalScheduleRunner({ env: { ...production(), REPL_ID: "synthetic", REPLIT_DEPLOYMENT: "1" }, sweep, now: () => START });
    expect(await runner()).toEqual({ scanned: 0, logged: 0, skipped: 0, failed: 0 });
    expect(sweep).toHaveBeenCalledTimes(1); expect(sweep).toHaveBeenCalledWith({ now: START, limit: 5 });
  });
  it("denies default development runtime before lazy backend/database access", async () => {
    vi.stubEnv("NODE_ENV", "development");
    vi.stubEnv(REDESIGN_MEDICAL_SWEEP_ENABLE_ENV, "1");
    await expect(createRedesignMedicalScheduleRunner()()).rejects.toMatchObject({ code: "production_required" });
    expect(forbidden.mysql).not.toHaveBeenCalled(); expect(globalThis.fetch).not.toHaveBeenCalled();
  });
  it("the default runtime denies shared sandbox even with production and explicit activation", async () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv(REDESIGN_MEDICAL_SWEEP_ENABLE_ENV, "1");
    vi.stubEnv("MANUS_ADDON_REGISTRY_ENABLED", "1");
    const sweep = vi.fn().mockResolvedValue(emptyResult);
    await expect(createRedesignMedicalScheduleRunner({ sweep })()).rejects.toMatchObject({ code: "untrusted_runtime" });
    expect(sweep).not.toHaveBeenCalled(); expect(forbidden.mysql).not.toHaveBeenCalled(); expect(globalThis.fetch).not.toHaveBeenCalled();
  });
  it("mock-runtime options cannot bypass host authorization", async () => {
    const store = new FakeStore(), sweep = vi.fn().mockResolvedValue(emptyResult);
    await expect(createRedesignMedicalScheduleRunner({ env: { ...production(), NODE_ENV: "development" }, sweep })({ store, allowMockRuntime: true })).rejects.toMatchObject({ code: "production_required" });
    expect(sweep).not.toHaveBeenCalled(); expect(store.medicalCandidates).not.toHaveBeenCalled();
  });
  it("requires a fully injected fake backend for mock options, never a real-storage bypass", async () => {
    const store = new FakeStore();
    await expect(createRedesignMedicalScheduleRunner({ env: production() })({ store, allowMockRuntime: true })).rejects.toMatchObject({ code: "invalid_input" });
    const sweep = vi.fn().mockResolvedValue(emptyResult);
    await expect(createRedesignMedicalScheduleRunner({ env: production(), sweep })({ allowMockRuntime: true })).rejects.toMatchObject({ code: "invalid_input" });
    await expect(createRedesignMedicalScheduleRunner({ env: production(), sweep })({ store })).rejects.toMatchObject({ code: "invalid_input" });
    expect(sweep).not.toHaveBeenCalled(); expect(forbidden.mysql).not.toHaveBeenCalled();
  });
  it("rejects reporter/patient/limit input rather than broadening the native sweep", async () => {
    const sweep = vi.fn().mockResolvedValue(emptyResult), runner = createRedesignMedicalScheduleRunner({ env: production(), sweep });
    await expect(runner({ reporter: vi.fn(), patientId: "synthetic", limit: 500 } as never)).rejects.toMatchObject({ code: "invalid_input" });
    expect(sweep).not.toHaveBeenCalled();
  });
  it.each([NaN, -1, 1.5, Infinity])("rejects invalid injected timestamp %s", async now => {
    const sweep = vi.fn().mockResolvedValue(emptyResult);
    await expect(createRedesignMedicalScheduleRunner({ env: production(), sweep, now: () => now })()).rejects.toMatchObject({ code: "invalid_input" });
    expect(sweep).not.toHaveBeenCalled();
  });
  it("returns only allowlisted numerical counts and hides unexpected backend payload", async () => {
    const sweep = vi.fn().mockResolvedValue({ ...emptyResult, scanned: 1, logged: 1, patient: "SYNTHETIC PRIVATE HEALTH NOTE", resume_url: "https://synthetic.invalid/?secret" });
    expect(await createRedesignMedicalScheduleRunner({ env: production(), sweep })()).toEqual({ scanned: 1, logged: 1, skipped: 0, failed: 0 });
  });
  it.each([{ logged: -1 }, { scanned: 6, logged: 6 }, { scanned: 1 }, { failed: 1.5 }, { clinical_dispatch: "enabled" }, { status: "sent" }])("rejects corrupt or dispatch-enabled backend result %j", async override => {
    const sweep = vi.fn().mockResolvedValue({ ...emptyResult, ...override });
    await expect(createRedesignMedicalScheduleRunner({ env: production(), sweep })()).rejects.toMatchObject({ code: "invalid_counts" });
  });
  it("sanitizes backend errors instead of leaking database or health details", async () => {
    const sweep = vi.fn().mockRejectedValue(Error("SYNTHETIC PRIVATE HEALTH NOTE email=synthetic@example.invalid"));
    await expect(createRedesignMedicalScheduleRunner({ env: production(), sweep })()).rejects.toMatchObject({ code: "sweep_failed", message: "Redesign medical reminder sweep unavailable." });
  });
});

describe("Durable one-hour log via real isolated backend and FakeStore only", () => {
  it("logs a due incomplete session without any browser/patient visit and keeps the clinical draft private", async () => {
    const store = new FakeStore();
    const log = vi.spyOn(console, "log").mockImplementation(() => {}), error = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      const result = await detached(store, START + REDESIGN_MEDICAL_REMINDER_MS)({ store, allowMockRuntime: true });
      expect(result).toEqual({ scanned: 1, logged: 1, skipped: 0, failed: 0 });
      expect(store.medicalCandidates).toHaveBeenCalledWith(START + REDESIGN_MEDICAL_REMINDER_MS, 5);
      const record = store.records.get(KEY)!;
      expect(record.medicalEvents).toHaveLength(1);
      expect(record.medicalEvents![0].payload.event).toBe("mmd_redesign.medical_file_incomplete");
      expect(record.medicalDraft!.optional_notes).toBe("SYNTHETIC PRIVATE HEALTH NOTE");
      expect(JSON.stringify(record.medicalEvents)).not.toContain("SYNTHETIC PRIVATE HEALTH NOTE");
      expect(record.nextSweepAt).toBe(Number.MAX_SAFE_INTEGER); expect(record.outbox).toBeUndefined();
      expect(log).not.toHaveBeenCalled(); expect(error).not.toHaveBeenCalled();
      expect(globalThis.fetch).not.toHaveBeenCalled();
      for (const boundary of Object.values(forbidden)) expect(boundary).not.toHaveBeenCalled();
    } finally { log.mockRestore(); error.mockRestore(); }
  });
  it("never logs one millisecond before the one-hour threshold even with stale candidate selection", async () => {
    const store = new FakeStore(); store.forceCandidates = true;
    expect(await detached(store, START + REDESIGN_MEDICAL_REMINDER_MS - 1)({ store, allowMockRuntime: true })).toEqual({ scanned: 1, logged: 0, skipped: 1, failed: 0 });
    expect(store.saves).toBe(0); expect(store.records.get(KEY)!.medicalEvents).toBeUndefined();
  });
  it("a later host tick catches an eligible overdue record without exact-one-hour precision", async () => {
    const store = new FakeStore();
    expect(await detached(store, START + REDESIGN_MEDICAL_REMINDER_MS + 4 * 60_000)({ store, allowMockRuntime: true })).toMatchObject({ logged: 1 });
  });
  it("fresh repeated runners use backend durable deduplication, including stale selected records", async () => {
    const store = new FakeStore(); store.forceCandidates = true;
    const options = { store, allowMockRuntime: true };
    expect(await detached(store, START + REDESIGN_MEDICAL_REMINDER_MS)(options)).toMatchObject({ logged: 1 });
    expect(await detached(store, START + REDESIGN_MEDICAL_REMINDER_MS + 5 * 60_000)(options)).toEqual({ scanned: 1, logged: 0, skipped: 1, failed: 0 });
    expect(store.records.get(KEY)!.medicalEvents).toHaveLength(1);
  });
  it("overlapping fake invocations serialize by record and append only one durable event", async () => {
    const store = new FakeStore(); store.forceCandidates = true;
    const options = { store, allowMockRuntime: true };
    const results = await Promise.all([detached(store, START + REDESIGN_MEDICAL_REMINDER_MS)(options), detached(store, START + REDESIGN_MEDICAL_REMINDER_MS)(options)]);
    expect(results.map(r => r.logged).sort()).toEqual([0, 1]); expect(store.records.get(KEY)!.medicalEvents).toHaveLength(1);
  });
  it("disabled sessions are skipped and expired sessions are not revived by a late host tick", async () => {
    const disabled = new FakeStore(); disabled.records.get(KEY)!.resumeDisabled = true;
    expect(await detached(disabled, START + REDESIGN_MEDICAL_REMINDER_MS)({ store: disabled, allowMockRuntime: true })).toMatchObject({ logged: 0, skipped: 1 });
    const expired = new FakeStore();
    expect(await detached(expired, START + REDESIGN_MEDICAL_RESUME_MS)({ store: expired, allowMockRuntime: true })).toMatchObject({ logged: 0, skipped: 1 });
    expect(expired.records.get(KEY)!.medicalEvents).toBeUndefined();
  });
});

describe("Finite native CLI and rollout contract", () => {
  it("outputs only counts, no statuses, health data or capabilities", async () => {
    const stdout = vi.fn(), stderr = vi.fn();
    const runner = vi.fn().mockResolvedValue({ scanned: 2, logged: 1, skipped: 1, failed: 0, medical: "SYNTHETIC PRIVATE HEALTH NOTE" });
    expect(await runRedesignMedicalSweepCli({ runner, stdout, stderr })).toBe(0);
    expect(stdout).toHaveBeenCalledTimes(1); expect(stdout).toHaveBeenCalledWith('{"scanned":2,"logged":1,"skipped":1,"failed":0}\n'); expect(stderr).not.toHaveBeenCalled();
  });
  it("returns nonzero for a counted candidate failure without printing backend detail", async () => {
    const stdout = vi.fn(), stderr = vi.fn(), runner = vi.fn().mockResolvedValue({ scanned: 1, logged: 0, skipped: 0, failed: 1 });
    expect(await runRedesignMedicalSweepCli({ runner, stdout, stderr })).toBe(1); expect(stderr).not.toHaveBeenCalled();
    expect(stdout).toHaveBeenCalledTimes(1); expect(stdout).toHaveBeenCalledWith('{"scanned":1,"logged":0,"skipped":0,"failed":1}\n');
  });
  it("fails closed with numeric-only error output on denied execution or thrown storage error", async () => {
    const stdout = vi.fn(), stderr = vi.fn(), runner = vi.fn().mockRejectedValue(Error("SYNTHETIC PRIVATE HEALTH NOTE"));
    expect(await runRedesignMedicalSweepCli({ runner, stdout, stderr })).toBe(1);
    expect(stderr).toHaveBeenCalledTimes(1); expect(stderr).toHaveBeenCalledWith('{"scanned":0,"logged":0,"skipped":0,"failed":1}\n'); expect(stdout).not.toHaveBeenCalled();
  });
  it("documents a five-minute native host schedule, not an automatic timer, callback or balance worker", () => {
    expect(REDESIGN_MEDICAL_NATIVE_CRON).toBe("*/5 * * * *");
    const source = readFileSync(new URL("./redesignGlp1MedicalSchedule.ts", import.meta.url), "utf8");
    const cli = readFileSync(new URL("../scripts/sweep-redesign-medical.ts", import.meta.url), "utf8");
    expect(source).not.toMatch(/setInterval\(|setTimeout\(|app\.post\(|createHeartbeatJob\(/);
    expect(cli).not.toMatch(/setInterval\(|setTimeout\(|createHeartbeatJob\(|await runSweep\(/);
    expect(cli).toContain("CHECKPOINT ONLY"); expect(cli).toContain("Replit Scheduled Deployment"); expect(cli).toContain("GetUserInfoWithJwt");
    expect(cli).toContain("actual stored scheduler"); expect(cli).toContain("not exact one-hour");
    expect(globalThis.fetch).not.toHaveBeenCalled(); for (const boundary of Object.values(forbidden)) expect(boundary).not.toHaveBeenCalled();
  });
});
