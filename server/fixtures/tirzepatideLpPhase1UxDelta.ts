import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { beforeTirzepatideLpPhase1Graphics } from "./tirzepatideLpPhase1GraphicsDelta";

type Delta = { beforeSHA256: string; afterSHA256: string; patches: Array<{ before: string; after: string }> };
const delta = JSON.parse(readFileSync(new URL("./tirzepatideLpPhase1UxDelta.json", import.meta.url), "utf8")) as Delta;
const hash = (source: string) => createHash("sha256").update(source).digest("hex");

// Test-only. Preserve earlier frozen assertions by undoing the exact approved Phase 1
// delta, never by stripping arbitrary markup, replacing an expected hash, or ignoring failures.
export function beforeTirzepatideLpPhase1Ux(source: string): string {
  if (hash(source) === delta.beforeSHA256) return source;
  source = beforeTirzepatideLpPhase1Graphics(source);
  if (hash(source) !== delta.afterSHA256) throw new Error("Unrecognized Tirzepatide Phase 1 document");
  for (const patch of delta.patches) {
    if (source.split(patch.after).length !== 2) throw new Error("Non-unique Phase 1 delta fragment");
    source = source.replace(patch.after, patch.before);
  }
  if (hash(source) !== delta.beforeSHA256) throw new Error("Phase 1 inverse did not reconstruct baseline");
  return source;
}
