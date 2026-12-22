// CHECKPOINT ONLY: do not run in the shared sandbox, create a job, or publish.
// Only after owner-approved publication, the operator creates ONE Heartbeat:
// POST https://<published-host>/api/scheduled/redesign-medical-reminders.
// Five-minute expression is REDESIGN_MEDICAL_HEARTBEAT_CRON (0 */5 * * * *).
/** The operator receives taskUid, then runs this CLI on the trusted deployed host
 * with NODE_ENV=production, REDESIGN_MEDICAL_REMINDER_SWEEP_ENABLED=1 and
 * REDESIGN_MEDICAL_REMINDER_TASK_UID=<returned taskUid>. Use installed tsx or build:
 * pnpm exec esbuild scripts/bind-redesign-medical-schedule.ts --platform=node \
 *   --packages=external --bundle --format=esm --outfile=dist/bind-redesign-medical-schedule.js
 * node dist/bind-redesign-medical-schedule.js
 * Uses only existing redesign_glp1_orders encrypted storage: no DDL. Repeating the
 * same binding is safe; another task UID or disabled/corrupt record fails closed.
 * To roll back, pause the platform job and unset the enable flag. Replacement is
 * deliberately not supported: review the existing workflow rather than overwrite.
 */
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { assertRedesignMedicalHeartbeatRuntime, isRedesignMedicalTaskUid,
  loadRedesignMedicalRegistryStore, REDESIGN_MEDICAL_REGISTRY_UUID,
  RedesignMedicalHeartbeatError, validateRedesignMedicalRegistry,
  type RedesignMedicalRegistryRecord, type RedesignMedicalRegistryStore } from "../server/redesignGlp1MedicalHeartbeat";

export function createRedesignMedicalScheduleBinder(deps: {
  env?: Readonly<NodeJS.ProcessEnv>;
  clock?: () => number;
  store?: RedesignMedicalRegistryStore;
} = {}) {
  return async (): Promise<{ status: "bound" | "already_bound" }> => {
    const env = deps.env ?? process.env;
    assertRedesignMedicalHeartbeatRuntime(env);
    const taskUid = env.REDESIGN_MEDICAL_REMINDER_TASK_UID;
    const now = (deps.clock ?? Date.now)();
    if (!isRedesignMedicalTaskUid(taskUid) || !Number.isSafeInteger(now) || now < 0) {
      throw new RedesignMedicalHeartbeatError("unavailable");
    }
    // No storage/provider import until the trusted runtime and inputs pass.
    const store = deps.store ?? await loadRedesignMedicalRegistryStore();
    return store.withRecord(REDESIGN_MEDICAL_REGISTRY_UUID, async locked => {
      const saved = await locked.read();
      if (saved) {
        const row = validateRedesignMedicalRegistry(saved);
        if (row.taskUid !== taskUid || row.enabled !== true) throw new RedesignMedicalHeartbeatError("registry_conflict");
        return { status: "already_bound" };
      }
      const row: RedesignMedicalRegistryRecord = {
        clientCheckoutUUID: REDESIGN_MEDICAL_REGISTRY_UUID, kind: "medical-reminder-schedule",
        taskUid, enabled: true, createdAt: now, state: "blocked", nextSweepAt: Number.MAX_SAFE_INTEGER,
      };
      await locked.save(row);
      return { status: "bound" };
    });
  };
}
export async function runRedesignMedicalScheduleBindCli(deps: {
  bind?: () => Promise<{ status: "bound" | "already_bound" }>;
  stdout?: (text: string) => void;
  stderr?: (text: string) => void;
} = {}): Promise<number> {
  try {
    const result = await (deps.bind ?? createRedesignMedicalScheduleBinder())();
    (deps.stdout ?? (text => { process.stdout.write(text); }))(`${JSON.stringify({ status: result.status })}\n`);
    return 0;
  } catch {
    (deps.stderr ?? (text => { process.stderr.write(text); }))('{"error":"Schedule binding unavailable"}\n');
    return 1;
  }
}
// Importing for detached tests is inert. Binding is an explicit finite operator
// action, never application startup; process exit releases the production pool.
if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  void runRedesignMedicalScheduleBindCli().then(code => { process.exit(code); });
}
