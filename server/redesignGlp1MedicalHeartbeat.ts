import type { RequestHandler } from "express";
import { jwtVerify } from "jose";
import type { TirzepatideLpPaymentStore } from "./tirzepatideLpPayment";
import { createRedesignMedicalScheduleRunner, REDESIGN_MEDICAL_SWEEP_ENABLE_ENV,
  type RedesignMedicalReminderSweep } from "./redesignGlp1MedicalSchedule";

/** Inert until the owner publishes, creates a Heartbeat, and binds its returned
 * taskUid on a trusted deployed host. This module never registers a job. */
export const REDESIGN_MEDICAL_HEARTBEAT_PATH = "/api/scheduled/redesign-medical-reminders";
export const REDESIGN_MEDICAL_HEARTBEAT_CRON = "0 */5 * * * *";
export const REDESIGN_MEDICAL_REGISTRY_UUID = "00000000-0000-4000-8000-000000000001";
export type RedesignMedicalRegistryRecord = {
  clientCheckoutUUID: typeof REDESIGN_MEDICAL_REGISTRY_UUID;
  kind: "medical-reminder-schedule";
  taskUid: string;
  enabled: boolean;
  createdAt: number;
  state: "blocked";
  nextSweepAt: number;
};
export type RedesignMedicalRegistryStore = Pick<TirzepatideLpPaymentStore<RedesignMedicalRegistryRecord>, "withRecord">;
export class RedesignMedicalHeartbeatError extends Error {
  constructor(public readonly code: "unavailable" | "unauthorized" | "forbidden" | "registry_conflict") {
    super("Medical reminder schedule unavailable.");
    this.name = "RedesignMedicalHeartbeatError";
  }
}

/** Host markers are trusted environment configuration, never request headers. */
export function assertRedesignMedicalHeartbeatRuntime(env: Readonly<NodeJS.ProcessEnv>): void {
  if (env.NODE_ENV !== "production" || env[REDESIGN_MEDICAL_SWEEP_ENABLE_ENV] !== "1"
    || env.MANUS_ADDON_RUNTIME_PUBLIC_ORIGIN || env.MANUS_ADDON_PREVIEW_PUBLIC_ORIGIN
    || env.MANUS_CONFIG_RESULT_FILEPATH || env.MANUS_CONFIG_RESULT_PATH
    || env.MANUS_CONNECTOR_PROXY_REQUIRED || env.ADDON_ALLOW_MULTI_PROJECT_SANDBOX
    || env.MANUS_ADDON_REGISTRY_ENABLED === "1" || (env.REPL_ID && env.REPLIT_DEPLOYMENT !== "1")) {
    throw new RedesignMedicalHeartbeatError("unavailable");
  }
}
export function isRedesignMedicalTaskUid(value: unknown): value is string {
  return typeof value === "string" && /^[A-Za-z0-9_-]{1,200}$/.test(value);
}
export function validateRedesignMedicalRegistry(value: unknown): RedesignMedicalRegistryRecord {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new RedesignMedicalHeartbeatError("unavailable");
  const row = value as RedesignMedicalRegistryRecord;
  const keys = ["clientCheckoutUUID", "kind", "taskUid", "enabled", "createdAt", "state", "nextSweepAt"];
  if (Object.keys(row).length !== keys.length || Object.keys(row).some(key => !keys.includes(key))
    || row.clientCheckoutUUID !== REDESIGN_MEDICAL_REGISTRY_UUID || row.kind !== "medical-reminder-schedule"
    || !isRedesignMedicalTaskUid(row.taskUid) || typeof row.enabled !== "boolean"
    || !Number.isSafeInteger(row.createdAt) || row.createdAt < 0 || row.state !== "blocked"
    || row.nextSweepAt !== Number.MAX_SAFE_INTEGER) throw new RedesignMedicalHeartbeatError("unavailable");
  return row;
}
export async function loadRedesignMedicalRegistryStore(): Promise<RedesignMedicalRegistryStore> {
  // Callers must complete their runtime/auth checks first. Existing encrypted
  // business row, not a fake patient/payment; no DDL or capability fields.
  return (await import("./redesignGlp1Payment")).createRedesignGlp1Store<RedesignMedicalRegistryRecord>();
}

async function resolveIdentity(fetcher: typeof globalThis.fetch, url: string, jwt: string, project: string): Promise<unknown> {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      (async () => {
        const response = await fetcher(url, { method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ jwt_token: jwt, project_id: project }), signal: controller.signal, redirect: "error" });
        if (!response.ok) throw new RedesignMedicalHeartbeatError("unavailable");
        return response.json();
      })(),
      new Promise<never>((_, reject) => { timer = setTimeout(() => {
        controller.abort(); reject(new RedesignMedicalHeartbeatError("unavailable"));
      }, 5_000); }),
    ]);
  } finally { if (timer !== undefined) clearTimeout(timer); }
}

export function createRedesignMedicalHeartbeatHandler(deps: {
  env?: Readonly<NodeJS.ProcessEnv>;
  clock?: () => number;
  fetch?: typeof globalThis.fetch;
  registry?: RedesignMedicalRegistryStore;
  sweep?: RedesignMedicalReminderSweep;
} = {}): RequestHandler {
  return async (req, res): Promise<void> => {
    res.setHeader("Cache-Control", "no-store, private");
    res.setHeader("X-Robots-Tag", "noindex, nofollow, noarchive");
    try {
      const env = deps.env ?? process.env;
      assertRedesignMedicalHeartbeatRuntime(env);
      if (req.method !== "POST") throw new RedesignMedicalHeartbeatError("forbidden");
      const secret = env.MANUS_JWT_SECRET, project = env.MANUS_PROJECT_ID;
      if (!secret || !project || !env.MANUS_OAUTH_API_URL) throw new RedesignMedicalHeartbeatError("unavailable");
      const endpoint = new URL(env.MANUS_OAUTH_API_URL);
      if (endpoint.protocol !== "https:" || endpoint.username || endpoint.password || endpoint.search || endpoint.hash) {
        throw new RedesignMedicalHeartbeatError("unavailable");
      }
      endpoint.pathname = `${endpoint.pathname.replace(/\/$/, "")}/webdev.v1.WebDevAuthPublicService/GetUserInfoWithJwt`;
      const cookies = (req.headers.cookie ?? "").split(";").map(part => part.trim()).filter(part => part.startsWith("app_session_id="));
      if (cookies.length !== 1) throw new RedesignMedicalHeartbeatError("unauthorized");
      const jwt = cookies[0].slice("app_session_id=".length);
      const now = (deps.clock ?? Date.now)();
      if (!Number.isSafeInteger(now) || now < 0) throw new RedesignMedicalHeartbeatError("unavailable");
      let openId: string;
      try {
        const { payload } = await jwtVerify(jwt, new TextEncoder().encode(secret), {
          algorithms: ["HS256"], currentDate: new Date(now), requiredClaims: ["exp", "openId", "appId"],
        });
        if (payload.appId !== project || typeof payload.openId !== "string" || !payload.openId.startsWith("cron_")
          || payload.openId.length <= 5 || !Number.isSafeInteger(payload.exp)) throw Error("Invalid ticket");
        openId = payload.openId;
      } catch { throw new RedesignMedicalHeartbeatError("unauthorized"); }
      const raw = await resolveIdentity(deps.fetch ?? globalThis.fetch, endpoint.href, jwt, project);
      if (!raw || typeof raw !== "object" || Array.isArray(raw)) throw new RedesignMedicalHeartbeatError("forbidden");
      const identity = raw as { openId?: unknown; projectId?: unknown; taskUid?: unknown };
      if (identity.openId !== openId || identity.projectId !== project || !isRedesignMedicalTaskUid(identity.taskUid)) {
        throw new RedesignMedicalHeartbeatError("forbidden");
      }
      const registry = deps.registry ?? await loadRedesignMedicalRegistryStore();
      const counts = await registry.withRecord(REDESIGN_MEDICAL_REGISTRY_UUID, async locked => {
        const saved = await locked.read();
        if (!saved) throw new RedesignMedicalHeartbeatError("forbidden");
        const row = validateRedesignMedicalRegistry(saved);
        if (row.enabled !== true || row.taskUid !== identity.taskUid) throw new RedesignMedicalHeartbeatError("forbidden");
        // Callback body/query IDs are never inspected. Backend owns durable locks,
        // one-hour eligibility and deduplication; runner permits counts only.
        return createRedesignMedicalScheduleRunner({ env, now: () => now, sweep: deps.sweep })();
      });
      if (counts.failed > 0) throw new RedesignMedicalHeartbeatError("unavailable");
      res.status(200).json(counts);
    } catch (error) {
      const code = error instanceof RedesignMedicalHeartbeatError ? error.code : "unavailable";
      const status = code === "unauthorized" ? 401 : code === "forbidden" ? 403 : 503;
      // No logs, upstream error details, JWT, identity, taskUid or health data.
      res.status(status).json({ error: status === 401 ? "Unauthorized" : status === 403 ? "Forbidden" : "Schedule unavailable" });
    }
  };
}
