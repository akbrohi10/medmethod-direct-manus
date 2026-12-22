import { readFileSync } from "node:fs";
import { SignJWT } from "jose";
import type { Request, Response } from "express";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createRedesignMedicalHeartbeatHandler, REDESIGN_MEDICAL_HEARTBEAT_CRON,
  REDESIGN_MEDICAL_HEARTBEAT_PATH, REDESIGN_MEDICAL_REGISTRY_UUID,
  type RedesignMedicalRegistryRecord, type RedesignMedicalRegistryStore } from "./redesignGlp1MedicalHeartbeat";
import { createRedesignMedicalScheduleBinder, runRedesignMedicalScheduleBindCli } from "../scripts/bind-redesign-medical-schedule";
import type { TirzepatideLpLockedRecord } from "./tirzepatideLpPayment";

const forbidden = vi.hoisted(() => ({
  db: vi.fn(() => { throw Error("LIVE DATABASE FORBIDDEN"); }),
  worker: vi.fn(() => { throw Error("DEFAULT BACKEND FORBIDDEN"); }),
  provider: vi.fn(() => { throw Error("PROVIDER FORBIDDEN"); }),
  schedule: vi.fn(() => { throw Error("SCHEDULE CALL FORBIDDEN"); }),
  auth: vi.fn(() => { throw Error("DEFAULT SDK FORBIDDEN"); }),
}));
vi.mock("./redesignGlp1Payment", () => ({ createRedesignGlp1Store: forbidden.db, runRedesignMedicalReminderSweep: forbidden.worker }));
vi.mock("mysql2/promise", () => ({ default: { createPool: forbidden.db } }));
vi.mock("./_core/sdk", () => ({ sdk: { authenticateRequest: forbidden.auth } }));
vi.mock("./_core/heartbeat", () => ({ createHeartbeatJob: forbidden.schedule, listHeartbeatJobs: forbidden.schedule }));
vi.mock("./scheduledChargeHandler", () => ({ runSweep: forbidden.provider, ensureGlobalSweepCron: forbidden.schedule }));
vi.mock("./ghlWebhookHandler", () => ({ handleGhlWebhook: forbidden.provider }));

const NOW = Date.parse("2026-12-22T00:00:00Z");
const SECRET = "synthetic-detached-heartbeat-key-not-a-credential";
const PROJECT = "synthetic-project";
const TASK = "synthetic-task-uid";
const OPEN_ID = "cron_synthetic";
const privateText = "SYNTHETIC PRIVATE HEALTH NOTE email=synthetic@example.invalid";
const production = () => ({ NODE_ENV: "production", REDESIGN_MEDICAL_REMINDER_SWEEP_ENABLED: "1",
  MANUS_JWT_SECRET: SECRET, MANUS_PROJECT_ID: PROJECT, MANUS_OAUTH_API_URL: "https://oauth.synthetic.invalid" });
const bindEnv = () => ({ ...production(), REDESIGN_MEDICAL_REMINDER_TASK_UID: TASK });
const row = (): RedesignMedicalRegistryRecord => ({ clientCheckoutUUID: REDESIGN_MEDICAL_REGISTRY_UUID,
  kind: "medical-reminder-schedule", taskUid: TASK, enabled: true, createdAt: NOW,
  state: "blocked", nextSweepAt: Number.MAX_SAFE_INTEGER });
const result = () => ({ status: "logged_only" as const, scanned: 1, logged: 1, skipped: 0, failed: 0, clinical_dispatch: "disabled" as const });
const identity = () => ({ openId: OPEN_ID, projectId: PROJECT, taskUid: TASK, name: privateText });

/** Serializable, in-memory registry only; no SQL, patient, payment or provider. */
class Registry implements RedesignMedicalRegistryStore {
  saved: RedesignMedicalRegistryRecord | null = row();
  saves = vi.fn(async (record: RedesignMedicalRegistryRecord) => { this.saved = structuredClone(record); });
  calls = vi.fn();
  private tail: Promise<void> = Promise.resolve();
  async withRecord<T>(key: string, work: (locked: TirzepatideLpLockedRecord<RedesignMedicalRegistryRecord>) => Promise<T>): Promise<T> {
    this.calls(key);
    const previous = this.tail;
    let release!: () => void;
    this.tail = new Promise<void>(resolve => { release = resolve; });
    await previous;
    try { return await work({ read: async () => structuredClone(this.saved), save: this.saves }); }
    finally { release(); }
  }
}
async function ticket(overrides: Record<string, unknown> = {}, options: { alg?: string; secret?: string } = {}) {
  return new SignJWT({ openId: OPEN_ID, appId: PROJECT, exp: Math.floor(NOW / 1_000) + 7_200, ...overrides })
    .setProtectedHeader({ alg: options.alg ?? "HS256" })
    .sign(new TextEncoder().encode(options.secret ?? SECRET));
}
function fixture(options: { env?: NodeJS.ProcessEnv; clock?: () => number; registry?: Registry; oauth?: unknown } = {}) {
  const registry = options.registry ?? new Registry();
  const fetcher = vi.fn().mockResolvedValue({ ok: true, json: async () => options.oauth ?? identity() });
  const sweep = vi.fn().mockResolvedValue({ ...result(), patient: privateText, resume_url: "https://synthetic.invalid/?secret" });
  const handler = createRedesignMedicalHeartbeatHandler({ env: options.env ?? production(), clock: options.clock ?? (() => NOW), fetch: fetcher, registry, sweep });
  async function invoke(cookie?: string, extra: Partial<Request> = {}) {
    let status = 200, body: unknown;
    const headers = new Map<string, unknown>();
    const res = { setHeader: (key: string, value: unknown) => { headers.set(key, value); },
      status: (value: number) => { status = value; return res; }, json: (value: unknown) => { body = value; return res; } };
    await handler({ method: "POST", headers: { cookie: cookie ?? `app_session_id=${await ticket()}` },
      body: { taskUid: "untrusted", clientCheckoutUUID: "untrusted" }, ...extra } as Request, res as unknown as Response, vi.fn());
    return { status, body, headers };
  }
  return { registry, fetcher, sweep, invoke };
}
beforeEach(() => {
  vi.clearAllMocks();
  vi.stubGlobal("fetch", vi.fn(() => { throw Error("LIVE FETCH FORBIDDEN"); }));
});
afterEach(() => {
  for (const boundary of Object.values(forbidden)) expect(boundary).not.toHaveBeenCalled();
  expect(globalThis.fetch).not.toHaveBeenCalled();
  vi.useRealTimers(); vi.unstubAllGlobals(); vi.unstubAllEnvs();
});

describe("Inactive and shared-runtime denial before authentication or storage", () => {
  it.each([undefined, "development", "test", "staging"])('denies NODE_ENV %s', async NODE_ENV => {
    const f = fixture({ env: { ...production(), NODE_ENV } });
    expect((await f.invoke()).status).toBe(503);
    expect(f.fetcher).not.toHaveBeenCalled(); expect(f.registry.calls).not.toHaveBeenCalled(); expect(f.sweep).not.toHaveBeenCalled();
  });
  it.each([undefined, "0", "true", "false", ""])('requires exact enable flag, not %s', async flag => {
    const f = fixture({ env: { ...production(), REDESIGN_MEDICAL_REMINDER_SWEEP_ENABLED: flag } });
    expect((await f.invoke()).status).toBe(503); expect(f.fetcher).not.toHaveBeenCalled(); expect(f.registry.calls).not.toHaveBeenCalled();
  });
  it.each(["MANUS_ADDON_RUNTIME_PUBLIC_ORIGIN", "MANUS_ADDON_PREVIEW_PUBLIC_ORIGIN", "MANUS_CONFIG_RESULT_FILEPATH",
    "MANUS_CONFIG_RESULT_PATH", "MANUS_CONNECTOR_PROXY_REQUIRED", "ADDON_ALLOW_MULTI_PROJECT_SANDBOX", "MANUS_ADDON_REGISTRY_ENABLED", "REPL_ID"])
  ('denies shared/development marker %s', async marker => {
    const f = fixture({ env: { ...production(), [marker]: "1" } });
    expect((await f.invoke()).status).toBe(503); expect(f.fetcher).not.toHaveBeenCalled(); expect(f.registry.calls).not.toHaveBeenCalled();
  });
  it.each(["MANUS_JWT_SECRET", "MANUS_PROJECT_ID", "MANUS_OAUTH_API_URL"])('requires platform config %s', async key => {
    const f = fixture({ env: { ...production(), [key]: "" } });
    expect((await f.invoke()).status).toBe(503); expect(f.fetcher).not.toHaveBeenCalled(); expect(f.registry.calls).not.toHaveBeenCalled();
  });
  it.each(["http://oauth.synthetic.invalid", "https://user:pass@oauth.synthetic.invalid", "https://oauth.synthetic.invalid/?token=secret", "not-a-url"])
  ('rejects unsafe OAuth endpoint %s', async url => {
    const f = fixture({ env: { ...production(), MANUS_OAUTH_API_URL: url } });
    expect((await f.invoke()).status).toBe(503); expect(f.fetcher).not.toHaveBeenCalled();
  });
  it.each([NaN, -1, 1.5, Infinity])('rejects invalid clock %s', async now => {
    const f = fixture({ clock: () => now }); expect((await f.invoke()).status).toBe(503); expect(f.fetcher).not.toHaveBeenCalled();
  });
  it("defaults fail closed without imports or provider work", async () => {
    vi.stubEnv("NODE_ENV", "production"); vi.stubEnv("REDESIGN_MEDICAL_REMINDER_SWEEP_ENABLED", "1");
    vi.stubEnv("MANUS_ADDON_REGISTRY_ENABLED", "1");
    const handler = createRedesignMedicalHeartbeatHandler(), json = vi.fn();
    const res = { setHeader: vi.fn(), status: vi.fn().mockReturnThis(), json };
    await handler({ method: "POST", headers: {} } as Request, res as unknown as Response, vi.fn());
    expect(res.status).toHaveBeenCalledWith(503); expect(json).toHaveBeenCalledWith({ error: "Schedule unavailable" });
  });
});

describe("Platform ticket verification before OAuth or registry", () => {
  it.each(["", "session=wrong", "app_session_id=garbage", "app_session_id=", "app_session_id=one; app_session_id=two"])
  ('rejects missing, malformed or ambiguous cookie %s', async cookie => {
    const f = fixture(); expect((await f.invoke(cookie)).status).toBe(401);
    expect(f.fetcher).not.toHaveBeenCalled(); expect(f.registry.calls).not.toHaveBeenCalled(); expect(f.sweep).not.toHaveBeenCalled();
  });
  it.each([{ appId: "other-project" }, { exp: Math.floor(NOW / 1_000) }, { exp: undefined }, { exp: 1.5 },
    { openId: "human_identity" }, { openId: "cron_" }, { openId: undefined }, { appId: undefined }])
  ('rejects signed invalid claims %j', async claims => {
    const f = fixture(); expect((await f.invoke(`app_session_id=${await ticket(claims)}`)).status).toBe(401);
    expect(f.fetcher).not.toHaveBeenCalled(); expect(f.registry.calls).not.toHaveBeenCalled();
  });
  it.each([{ alg: "HS384" }, { secret: "wrong-synthetic-signing-key" }])('rejects wrong algorithm/signature %j', async options => {
    const f = fixture(); expect((await f.invoke(`app_session_id=${await ticket({}, options)}`)).status).toBe(401); expect(f.fetcher).not.toHaveBeenCalled();
  });
  it("ignores body/header identities and only accepts POST", async () => {
    const f = fixture(); expect((await f.invoke("session=wrong", { body: { jwt: await ticket(), taskUid: TASK } })).status).toBe(401);
    expect((await f.invoke(undefined, { method: "GET" })).status).toBe(403); expect(f.fetcher).not.toHaveBeenCalled();
  });
});

describe("OAuth-returned schedule identity and business-row authorization", () => {
  it.each([{ openId: "cron_other" }, { openId: "human" }, { projectId: "other-project" }, { projectId: undefined },
    { taskUid: "other-task" }, { taskUid: undefined }, { taskUid: "" }, { taskUid: { id: TASK } }, { taskUid: "bad task" }])
  ('rejects wrong identity/project/task %j', async override => {
    const f = fixture({ oauth: { ...identity(), ...override } });
    expect((await f.invoke()).status).toBe(403); expect(f.sweep).not.toHaveBeenCalled();
    if (override.taskUid !== "other-task") expect(f.registry.calls).not.toHaveBeenCalled();
  });
  it.each([false, "invalid", []])('rejects malformed OAuth response %j', async oauth => {
    const f = fixture({ oauth }); expect((await f.invoke()).status).toBe(403); expect(f.registry.calls).not.toHaveBeenCalled();
  });
  it("fails safely on network, HTTP and JSON failures without storage or logs", async () => {
    const log = vi.spyOn(console, "log").mockImplementation(() => {}), error = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      for (const response of [() => Promise.reject(Error(privateText)), () => Promise.resolve({ ok: false }), () => Promise.resolve({ ok: true, json: async () => { throw Error(privateText); } })]) {
        const f = fixture(); f.fetcher.mockImplementationOnce(response);
        expect(await f.invoke()).toMatchObject({ status: 503, body: { error: "Schedule unavailable" } }); expect(f.registry.calls).not.toHaveBeenCalled();
      }
      expect(log).not.toHaveBeenCalled(); expect(error).not.toHaveBeenCalled();
    } finally { log.mockRestore(); error.mockRestore(); }
  });
  it("enforces a five-second deadline even if injected fetch ignores cancellation", async () => {
    vi.useFakeTimers(); const f = fixture();
    let started!: () => void;
    const fetching = new Promise<void>(resolve => { started = resolve; });
    f.fetcher.mockImplementation(() => { started(); return new Promise(() => {}); });
    const cookie = `app_session_id=${await ticket()}`;
    const pending = f.invoke(cookie);
    await fetching;
    expect(f.fetcher).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(5_000);
    expect(await pending).toMatchObject({ status: 503, body: { error: "Schedule unavailable" } });
    expect(f.fetcher.mock.calls[0][1].signal.aborted).toBe(true); expect(f.registry.calls).not.toHaveBeenCalled();
  });
  it("requires a saved enabled fixed registry binding, not callback-body task IDs", async () => {
    const f = fixture(); f.registry.saved = null;
    expect((await f.invoke(undefined, { body: row() })).status).toBe(403); expect(f.sweep).not.toHaveBeenCalled();
    f.registry.saved = { ...row(), enabled: false };
    expect((await f.invoke()).status).toBe(403); expect(f.sweep).not.toHaveBeenCalled();
    expect(f.registry.saves).not.toHaveBeenCalled();
  });
  it.each([{ clientCheckoutUUID: "11111111-1111-4111-8111-111111111111" }, { kind: "patient" }, { state: "verified" },
    { nextSweepAt: NOW }, { createdAt: -1 }, { createdAt: 1.5 }, { enabled: "true" }, { taskUid: "bad uid" }, { snapshot: { medical: privateText } }])
  ('rejects corrupt or non-registry stored row %j', async override => {
    const f = fixture(); f.registry.saved = { ...row(), ...override } as RedesignMedicalRegistryRecord;
    expect((await f.invoke()).status).toBe(503); expect(f.sweep).not.toHaveBeenCalled(); expect(f.registry.saves).not.toHaveBeenCalled();
  });
  it("handles storage exceptions without exposing raw detail", async () => {
    const f = fixture(); vi.spyOn(f.registry, "withRecord").mockRejectedValue(Error(privateText));
    expect(await f.invoke()).toMatchObject({ status: 503, body: { error: "Schedule unavailable" } }); expect(f.sweep).not.toHaveBeenCalled();
  });
  it("accepts only verified bound task; invokes one five-record count-only sweep without health data", async () => {
    const f = fixture(), jwt = await ticket();
    const response = await f.invoke(`other=cookie; app_session_id=${jwt}`, { body: { taskUid: "wrong", patient: privateText } });
    expect(response.status).toBe(200); expect(response.body).toEqual({ scanned: 1, logged: 1, skipped: 0, failed: 0 });
    expect(response.headers.get("Cache-Control")).toBe("no-store, private");
    expect(f.fetcher).toHaveBeenCalledTimes(1);
    expect(f.fetcher).toHaveBeenCalledWith("https://oauth.synthetic.invalid/webdev.v1.WebDevAuthPublicService/GetUserInfoWithJwt", expect.objectContaining({
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ jwt_token: jwt, project_id: PROJECT }), redirect: "error",
    }));
    expect(f.registry.calls).toHaveBeenCalledTimes(1); expect(f.registry.calls).toHaveBeenCalledWith(REDESIGN_MEDICAL_REGISTRY_UUID); expect(f.registry.saves).not.toHaveBeenCalled();
    expect(f.sweep).toHaveBeenCalledTimes(1); expect(f.sweep).toHaveBeenCalledWith({ now: NOW, limit: 5 });
    expect(JSON.stringify(response.body)).not.toMatch(/synthetic|secret|clinical|patient|taskUid|status/);
  });
  it.each([{ failed: 1, logged: 0 }, { scanned: 6, logged: 6 }, { scanned: 1, logged: 0 }, { clinical_dispatch: "enabled" }, { status: "sent" }])
  ('rejects failed/corrupt/dispatch-enabled counts %j', async override => {
    const f = fixture(); f.sweep.mockResolvedValue({ ...result(), ...override });
    expect(await f.invoke()).toMatchObject({ status: 503, body: { error: "Schedule unavailable" } });
  });
  it("sanitizes sweep exceptions", async () => {
    const f = fixture(); f.sweep.mockRejectedValue(Error(privateText));
    expect(await f.invoke()).toMatchObject({ status: 503, body: { error: "Schedule unavailable" } });
  });
});

describe("Operator-only locked encrypted registry binding", () => {
  it("binds a new explicit scheduler record, then same UID is a no-write idempotent success", async () => {
    const store = new Registry(); store.saved = null;
    const bind = createRedesignMedicalScheduleBinder({ env: bindEnv(), clock: () => NOW, store });
    expect(await bind()).toEqual({ status: "bound" }); expect(store.saved).toEqual(row());
    expect(await bind()).toEqual({ status: "already_bound" }); expect(store.saves).toHaveBeenCalledTimes(1);
    expect(store.calls).toHaveBeenNthCalledWith(1, REDESIGN_MEDICAL_REGISTRY_UUID);
    expect(Object.keys(store.saved!)).toEqual(Object.keys(row()));
    expect(store.saved!.state).toBe("blocked"); expect(store.saved!.nextSweepAt).toBe(Number.MAX_SAFE_INTEGER);
  });
  it("serializes simultaneous binds without creating duplicate records", async () => {
    const store = new Registry(); store.saved = null;
    const bind = createRedesignMedicalScheduleBinder({ env: bindEnv(), clock: () => NOW, store });
    expect((await Promise.all([bind(), bind()])).map(r => r.status).sort()).toEqual(["already_bound", "bound"]);
    expect(store.saves).toHaveBeenCalledTimes(1);
  });
  it.each([{ taskUid: "another-task" }, { enabled: false }])('rejects reassignment/disabled row %j', async override => {
    const store = new Registry(); store.saved = { ...row(), ...override };
    await expect(createRedesignMedicalScheduleBinder({ env: bindEnv(), clock: () => NOW, store })()).rejects.toMatchObject({ code: "registry_conflict" });
    expect(store.saves).not.toHaveBeenCalled(); expect(store.saved).toEqual({ ...row(), ...override });
  });
  it.each([{ clientCheckoutUUID: "wrong" }, { kind: "order" }, { createdAt: NaN }, { paymentToken: "never" }, { nextSweepAt: 0 }, { enabled: undefined }])
  ('never overwrites corrupt or mismatched saved row %j', async override => {
    const store = new Registry(); store.saved = { ...row(), ...override } as RedesignMedicalRegistryRecord;
    await expect(createRedesignMedicalScheduleBinder({ env: bindEnv(), clock: () => NOW, store })()).rejects.toMatchObject({ code: "unavailable" });
    expect(store.saves).not.toHaveBeenCalled();
  });
  it.each([{ NODE_ENV: "development" }, { REDESIGN_MEDICAL_REMINDER_SWEEP_ENABLED: undefined }, { MANUS_ADDON_REGISTRY_ENABLED: "1" },
    { REDESIGN_MEDICAL_REMINDER_TASK_UID: undefined }, { REDESIGN_MEDICAL_REMINDER_TASK_UID: "bad uid" }])
  ('gates runtime/flag/task before storage %j', async override => {
    const store = new Registry();
    await expect(createRedesignMedicalScheduleBinder({ env: { ...bindEnv(), ...override }, clock: () => NOW, store })()).rejects.toMatchObject({ code: "unavailable" });
    expect(store.calls).not.toHaveBeenCalled();
  });
  it("default binder denies shared sandbox without storage imports", async () => {
    vi.stubEnv("NODE_ENV", "production"); vi.stubEnv("REDESIGN_MEDICAL_REMINDER_SWEEP_ENABLED", "1");
    vi.stubEnv("MANUS_ADDON_REGISTRY_ENABLED", "1");
    await expect(createRedesignMedicalScheduleBinder()()).rejects.toMatchObject({ code: "unavailable" });
  });
  it.each(["bound", "already_bound"] as const)('CLI prints only allowlisted %s status', async status => {
    const stdout = vi.fn(), stderr = vi.fn(), bind = vi.fn().mockResolvedValue({ status, taskUid: TASK, private: privateText });
    expect(await runRedesignMedicalScheduleBindCli({ bind, stdout, stderr })).toBe(0);
    expect(stdout).toHaveBeenCalledTimes(1); expect(stdout).toHaveBeenCalledWith(`${JSON.stringify({ status })}\n`); expect(stderr).not.toHaveBeenCalled();
  });
  it("CLI sanitizes errors and returns a failure exit code", async () => {
    const stdout = vi.fn(), stderr = vi.fn(), bind = vi.fn().mockRejectedValue(Error(privateText));
    expect(await runRedesignMedicalScheduleBindCli({ bind, stdout, stderr })).toBe(1);
    expect(stderr).toHaveBeenCalledTimes(1); expect(stderr).toHaveBeenCalledWith('{"error":"Schedule binding unavailable"}\n'); expect(stdout).not.toHaveBeenCalled();
  });
  it("provides native five-minute rollout without schedule registration, DDL or live workers", () => {
    expect(REDESIGN_MEDICAL_HEARTBEAT_PATH).toBe("/api/scheduled/redesign-medical-reminders");
    expect(REDESIGN_MEDICAL_HEARTBEAT_CRON).toBe("0 */5 * * * *");
    const source = readFileSync(new URL("./redesignGlp1MedicalHeartbeat.ts", import.meta.url), "utf8");
    const cli = readFileSync(new URL("../scripts/bind-redesign-medical-schedule.ts", import.meta.url), "utf8");
    for (const content of [source, cli]) expect(content).not.toMatch(/createHeartbeatJob\(|listHeartbeatJobs\(|setInterval\(|CREATE TABLE|ALTER TABLE|console\.(log|error)|scheduledChargeHandler|ghlWebhookHandler/);
    expect(source).not.toMatch(/req\.(body|query)|authenticateRequest/);
    expect(cli).toContain("CHECKPOINT ONLY"); expect(cli).toContain("REDESIGN_MEDICAL_REMINDER_TASK_UID");
  });
});
