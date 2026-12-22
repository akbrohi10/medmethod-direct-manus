/**
 * CHECKPOINT ONLY: nothing is registered, deployed, activated or migrated here.
 *
 * Later rollout, only after owner approval on a trusted deployed host:
 * 1. Deploy the matching isolated backend and this entrypoint. Provision/verify
 *    its existing redesign_glp1_orders storage contract separately; this script
 *    does no DDL and uses only the host's existing DATABASE_URL and JWT_SECRET.
 * 2. Build without executing the sweep:
 *    pnpm exec esbuild scripts/sweep-redesign-medical.ts --platform=node \
 *      --packages=external --bundle --format=esm --outfile=dist/sweep-redesign-medical.js
 * 3. On that host ONLY, configure NODE_ENV=production and
 *    REDESIGN_MEDICAL_REMINDER_SWEEP_ENABLED=1. The switch is configuration, not
 *    a credential. It is deliberately absent/inactive by default. Shared Manus
 *    sandbox and Replit development contexts remain denied even with this switch.
 * 4. Manually configure a Replit Scheduled Deployment (or native host cron) for
 *    every five minutes using REDESIGN_MEDICAL_NATIVE_CRON (five fields), command:
 *      node dist/sweep-redesign-medical.js
 *    Or use `pnpm exec tsx scripts/sweep-redesign-medical.ts` if tsx/source are
 *    intentionally installed in that production deployment. Do not use the
 *    application's existing `pnpm sweep`: that is an unrelated balance worker.
 * 5. Inspect count-only output and exit status; nonzero/failed counts need operator
 *    review. Disable the host schedule and unset the enable switch to roll back.
 *
 * The backend logs an encrypted incomplete-file event at >= one hour after saved
 * verified payment, if still eligible. Five-minute polling is not exact one-hour
 * timing; host downtime/backlog may delay work, and expired/completed sessions
 * are skipped. Record locks and durable event markers handle repeated invocations.
 * No patient visit/browser is required. No GHL/pipeline/Keragon/SMS/email/payment
 * delivery is added. The alternative managed callback is implemented separately
 * in redesignGlp1MedicalHeartbeat.ts with verified JWT, GetUserInfoWithJwt lookup
 * and taskUid bound to an actual stored scheduler business row. Neither schedule
 * is registered here. See
 * bind-redesign-medical-schedule.ts for its owner-controlled, post-publication
 * setup. Never authorize from unchecked request-body IDs or activate both runners.
 */
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { createRedesignMedicalScheduleRunner, type RedesignMedicalScheduleCounts } from "../server/redesignGlp1MedicalSchedule";

export async function runRedesignMedicalSweepCli(deps: {
  runner?: () => Promise<RedesignMedicalScheduleCounts>;
  stdout?: (text: string) => void;
  stderr?: (text: string) => void;
} = {}): Promise<number> {
  const stdout = deps.stdout ?? (text => { process.stdout.write(text); });
  const stderr = deps.stderr ?? (text => { process.stderr.write(text); });
  try {
    const result = await (deps.runner ?? createRedesignMedicalScheduleRunner())();
    stdout(`${JSON.stringify({ scanned: result.scanned, logged: result.logged, skipped: result.skipped, failed: result.failed })}\n`);
    return result.failed > 0 ? 1 : 0;
  } catch {
    // Numeric-only failure output; never print raw storage errors or health data.
    stderr(`${JSON.stringify({ scanned: 0, logged: 0, skipped: 0, failed: 1 })}\n`);
    return 1;
  }
}

// Importing this file for detached tests is inert. A one-shot process exits after
// the durable sweep settles, so backend connection pools do not keep cron alive.
if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  void runRedesignMedicalSweepCli().then(code => { process.exit(code); });
}
