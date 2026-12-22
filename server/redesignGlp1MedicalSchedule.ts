import type { runRedesignMedicalReminderSweep } from "./redesignGlp1Payment";

/** Application-native, finite work only. Importing this module never registers a
 * schedule, starts a timer, imports the application server, or opens storage.
 * A trusted deployed host may invoke scripts/sweep-redesign-medical.ts every five
 * minutes. The backend owns the >= one-hour predicate, encrypted durable event
 * log, record locking and deduplication; this module never delivers messages.
 * The separate redesignGlp1MedicalHeartbeat module supplies an inactive HTTP
 * callback with verified platform identity and an encrypted scheduler registry.
 * Cron-only JWT authentication is not sufficient authorization for a sweep.
 */
export const REDESIGN_MEDICAL_NATIVE_CRON = "*/5 * * * *";
export const REDESIGN_MEDICAL_SWEEP_ENABLE_ENV = "REDESIGN_MEDICAL_REMINDER_SWEEP_ENABLED";

export type RedesignMedicalReminderSweep = typeof runRedesignMedicalReminderSweep;
type SweepOptions = Parameters<RedesignMedicalReminderSweep>[0];
export type RedesignMedicalScheduleCounts = {
  scanned: number;
  logged: number;
  skipped: number;
  failed: number;
};
export type RedesignMedicalScheduleDependencies = {
  /** Detached tests may inject a synthetic environment and sweep with FakeStore.
   * Production CLI uses process.env and the isolated backend, without overrides. */
  env?: Readonly<NodeJS.ProcessEnv>;
  sweep?: RedesignMedicalReminderSweep;
  now?: () => number;
};
export type RedesignMedicalScheduleTestOptions = Pick<NonNullable<SweepOptions>, "store" | "allowMockRuntime">;

export class RedesignMedicalScheduleError extends Error {
  constructor(public readonly code: "inactive" | "production_required" | "untrusted_runtime" | "invalid_input" | "sweep_failed" | "invalid_counts") {
    super("Redesign medical reminder sweep unavailable.");
    this.name = "RedesignMedicalScheduleError";
  }
}

function assertNativeRuntime(env: Readonly<NodeJS.ProcessEnv>) {
  if (env.NODE_ENV !== "production") throw new RedesignMedicalScheduleError("production_required");
  // These are execution-environment markers, not provider sandbox-payment mode.
  // In particular, setting NODE_ENV=production in the shared Manus sandbox must
  // not authorize storage work. No caller/CLI switch can bypass this host gate.
  if (env.MANUS_ADDON_RUNTIME_PUBLIC_ORIGIN || env.MANUS_ADDON_PREVIEW_PUBLIC_ORIGIN
    || env.MANUS_CONFIG_RESULT_FILEPATH || env.MANUS_CONFIG_RESULT_PATH
    || env.MANUS_CONNECTOR_PROXY_REQUIRED || env.ADDON_ALLOW_MULTI_PROJECT_SANDBOX
    || env.MANUS_ADDON_REGISTRY_ENABLED === "1"
    || (env.REPL_ID && env.REPLIT_DEPLOYMENT !== "1")) {
    throw new RedesignMedicalScheduleError("untrusted_runtime");
  }
  if (env[REDESIGN_MEDICAL_SWEEP_ENABLE_ENV] !== "1") throw new RedesignMedicalScheduleError("inactive");
}

function countsOnly(result: Awaited<ReturnType<RedesignMedicalReminderSweep>>): RedesignMedicalScheduleCounts {
  const counts = { scanned: result.scanned, logged: result.logged, skipped: result.skipped, failed: result.failed };
  if (result.status !== "logged_only" || result.clinical_dispatch !== "disabled"
    || Object.values(counts).some(value => !Number.isSafeInteger(value) || value < 0)
    || counts.scanned > 5 || counts.logged + counts.skipped + counts.failed !== counts.scanned) {
    throw new RedesignMedicalScheduleError("invalid_counts");
  }
  // Construct a new allowlisted object; never return event payloads, capabilities,
  // patient identifiers, clinical answers, error messages or arbitrary metadata.
  return counts;
}

export function createRedesignMedicalScheduleRunner(deps: RedesignMedicalScheduleDependencies = {}) {
  return async (testOptions: RedesignMedicalScheduleTestOptions = {}): Promise<RedesignMedicalScheduleCounts> => {
    assertNativeRuntime(deps.env ?? process.env);
    // Mock-runtime access is possible only with both an injected sweep and store;
    // the native CLI never supplies these options or a medical reporter.
    if (Object.keys(testOptions).some(key => !["store", "allowMockRuntime"].includes(key))
      || ((testOptions.store || testOptions.allowMockRuntime) && !(deps.sweep && testOptions.store && testOptions.allowMockRuntime === true))) {
      throw new RedesignMedicalScheduleError("invalid_input");
    }
    const now = (deps.now ?? Date.now)();
    if (!Number.isSafeInteger(now) || now < 0) throw new RedesignMedicalScheduleError("invalid_input");
    // Import AFTER all authorization/configuration checks. No SDK, live worker,
    // provider API, OAuth lookup, schedule registration or application bootstrap.
    const sweep = deps.sweep ?? (await import("./redesignGlp1Payment")).runRedesignMedicalReminderSweep;
    let result: Awaited<ReturnType<RedesignMedicalReminderSweep>>;
    try {
      result = await sweep({ now, limit: 5, ...testOptions });
    } catch {
      throw new RedesignMedicalScheduleError("sweep_failed");
    }
    return countsOnly(result);
  };
}
