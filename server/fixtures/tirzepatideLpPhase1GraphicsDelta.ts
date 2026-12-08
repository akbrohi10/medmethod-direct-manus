import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { beforeTirzepatideLpNetvalve } from "./tirzepatideLpNetvalveDelta";

type Delta = { beforeSHA256: string; afterSHA256: string; patches: Array<{ before: string; after: string }> };
const delta = JSON.parse(readFileSync(new URL("./tirzepatideLpPhase1GraphicsDelta.json", import.meta.url), "utf8")) as Delta;
const hash = (source: string) => createHash("sha256").update(source).digest("hex");

// Test-only, exact approved Part 2 inverse. Unknown edits fail closed rather than
// normalizing arbitrary source or weakening any frozen historical expectation.
export function beforeTirzepatideLpPhase1Graphics(source: string): string {
  if (hash(source) !== delta.beforeSHA256 && hash(source) !== delta.afterSHA256) source = beforeTirzepatideLpNetvalve(source);
  if (hash(source) === delta.beforeSHA256) return source;
  if (hash(source) !== delta.afterSHA256) throw new Error("Unrecognized Tirzepatide Phase 1 graphics document");
  for (const patch of [...delta.patches].reverse()) {
    if (source.split(patch.after).length !== 2) throw new Error("Non-unique Phase 1 graphics delta fragment");
    source = source.replace(patch.after, patch.before);
  }
  if (hash(source) !== delta.beforeSHA256) throw new Error("Phase 1 graphics inverse did not reconstruct baseline");
  return source;
}
