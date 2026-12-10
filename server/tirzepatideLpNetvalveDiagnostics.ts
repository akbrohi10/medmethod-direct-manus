import { randomUUID } from "node:crypto";
import { performance } from "node:perf_hooks";

type Phase = "config" | "fetch" | "body" | "json" | "validate";
type Outcome = "config_invalid" | "http_error" | "deadline" | "network_error"
  | "body_too_large" | "json_invalid" | "guard_rejected" | "success";

/** Internal initializer-only state. Never accept provider strings or arbitrary log fields. */
export function createNetvalveFieldsDiagnostic(timeoutMs: number) {
  const id = randomUUID();
  const started = performance.now();
  let finished = false;
  return {
    phase: "config" as Phase,
    outcome: undefined as Outcome | undefined,
    httpStatus: null as number | null,
    deadlineFired: false,
    finish(success = false): void {
      if (finished) return;
      finished = true;
      const outcome: Outcome = success ? "success" : this.deadlineFired ? "deadline"
        : this.outcome ?? (this.phase === "config" ? "config_invalid"
          : this.phase === "validate" ? "guard_rejected" : "network_error");
      // Construct each field explicitly. No spread of request, response, config or error objects.
      const event = {
        event: "netvalve_hpf_initialize",
        diagnostic_id: id,
        phase: this.phase,
        outcome,
        http_status: Number.isInteger(this.httpStatus) && this.httpStatus! >= 100 && this.httpStatus! <= 599 ? this.httpStatus : null,
        elapsed_ms: Math.max(0, Math.round(performance.now() - started)),
        timeout_ms: Number.isInteger(timeoutMs) && timeoutMs >= 1 && timeoutMs <= 4_000 ? timeoutMs : null,
        deadline_fired: this.deadlineFired,
      };
      try { console.info("[NetValveFields] " + JSON.stringify(event)); }
      catch { /* Diagnostics must never change an initialization result. */ }
    },
  };
}
export type NetvalveFieldsDiagnostic = ReturnType<typeof createNetvalveFieldsDiagnostic>;
