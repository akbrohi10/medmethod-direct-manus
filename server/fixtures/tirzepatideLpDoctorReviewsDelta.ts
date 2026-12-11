import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { beforeTirzepatideLpHeroDoctorRemoval } from "./tirzepatideLpHeroDoctorRemovalDelta";

type Delta = { beforeSHA256: string; afterSHA256: string; patches: Array<{ afterOffset: number; before: string; after: string }> };
const hash = (source: string) => createHash("sha256").update(source).digest("hex");

/** Exact approved presentation inverse only. Unknown paths, edits and offsets fail closed. */
export function beforeTirzepatideLpDoctorReviews(path: string, source: string): string {
  const fixture = JSON.parse(readFileSync(new URL("./tirzepatideLpDoctorReviewsDelta.json", import.meta.url), "utf8")) as { assets: Record<string, Delta> };
  if (!Object.prototype.hasOwnProperty.call(fixture.assets, path)) throw new Error("Unrecognized doctor/reviews asset path");
  const delta = fixture.assets[path];
  if (path === "client/public/tirzepatide-lp.html" && ![delta.beforeSHA256, delta.afterSHA256].includes(hash(source))) {
    try { source = beforeTirzepatideLpHeroDoctorRemoval(source); } catch { /* Preserve the full-file fail-closed guard. */ }
  }
  if (hash(source) === delta.beforeSHA256) return source;
  if (hash(source) !== delta.afterSHA256) throw new Error("Unrecognized doctor/reviews asset");
  for (const patch of [...delta.patches].reverse()) {
    if (!Number.isSafeInteger(patch.afterOffset) || patch.afterOffset < 0 || source.slice(patch.afterOffset, patch.afterOffset + patch.after.length) !== patch.after) throw new Error("Unexpected doctor/reviews exact fragment");
    source = source.slice(0, patch.afterOffset) + patch.before + source.slice(patch.afterOffset + patch.after.length);
  }
  if (hash(source) !== delta.beforeSHA256) throw new Error("Doctor/reviews inverse did not reconstruct checkpoint");
  return source;
}
