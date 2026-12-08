import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { beforeTirzepatideLpFinalCleanup } from "./tirzepatideLpFinalCleanupDelta";

const hash = (source: string) => createHash("sha256").update(source).digest("hex");
type Delta = { beforeSHA256: string; afterSHA256: string; patches: Array<{ before: string; after: string }> };

// Exact approved insertions only. Unknown edits, relocated or duplicated sections
// fail the whole-document hash check; this is not a general HTML normalizer.
export function beforeTirzepatideLpPatientReviews(source: string): string {
  const delta = JSON.parse(readFileSync(new URL("./tirzepatideLpPatientReviewsDelta.json", import.meta.url), "utf8")) as Delta;
  if (hash(source) !== delta.beforeSHA256 && hash(source) !== delta.afterSHA256) {
    try { source = beforeTirzepatideLpFinalCleanup(source); }
    catch { throw new Error("Unrecognized Tirzepatide patient reviews document"); }
  }
  const inputHash = hash(source);
  if (inputHash === delta.beforeSHA256) return source;
  if (inputHash !== delta.afterSHA256) throw new Error("Unrecognized Tirzepatide patient reviews document");
  if (delta.patches.length !== 3) throw new Error("Unexpected patient reviews insertion count");
  for (const patch of [...delta.patches].reverse()) {
    if (!patch.before || !patch.after || source.split(patch.after).length !== 2) {
      throw new Error("Unexpected patient reviews exact fragment");
    }
    source = source.replace(patch.after, patch.before);
  }
  if (hash(source) !== delta.beforeSHA256) throw new Error("Patient reviews inverse did not reconstruct complete checkpoint");
  return source;
}
