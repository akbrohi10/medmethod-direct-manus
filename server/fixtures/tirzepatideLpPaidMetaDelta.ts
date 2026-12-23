import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { beforeTirzepatideLpDoctorReviews } from "./tirzepatideLpDoctorReviewsDelta";
import { beforeTirzepatideLpLiveMode } from "./tirzepatideLpLiveModeDelta";
const hash = (v: string | Buffer) => createHash("sha256").update(v).digest("hex");
type Delta = { beforeSHA256: string; afterSHA256: string; patches: Array<{ afterOffset: number; before: string; after: string }> };
/** Test-only inverse for exact approved files. No stripping, normalization or arbitrary edits. */
export function beforeTirzepatideLpPaidMeta(path: string, source: string): string {
  const assets = JSON.parse(readFileSync(new URL("./tirzepatideLpPaidMetaDelta.json", import.meta.url), "utf8")).assets as Record<string, Delta>;
  if (!Object.prototype.hasOwnProperty.call(assets, path)) throw new Error("Unrecognized paid Meta asset path");
  const d = assets[path];
  if (![d.beforeSHA256, d.afterSHA256].includes(hash(source))) {
    try { source = beforeTirzepatideLpLiveMode(path, source); } catch { /* Unknown edits still fail the historical hash guard. */ }
  }
  if (![d.beforeSHA256, d.afterSHA256].includes(hash(source))) {
    try { source = beforeTirzepatideLpDoctorReviews(path, source); } catch { /* Preserve the historical fail-closed hash guard. */ }
  }
  if (hash(source) === d.beforeSHA256) return source;
  if (hash(source) !== d.afterSHA256) throw new Error("Unrecognized paid Meta asset");
  let bytes = Buffer.from(source);
  for (const p of [...d.patches].reverse()) {
    const after = Buffer.from(p.after);
    if (!Number.isSafeInteger(p.afterOffset) || p.afterOffset < 0 || !bytes.subarray(p.afterOffset, p.afterOffset + after.length).equals(after)) throw new Error("Unexpected paid Meta fragment");
    bytes = Buffer.concat([bytes.subarray(0, p.afterOffset), Buffer.from(p.before), bytes.subarray(p.afterOffset + after.length)]);
  }
  if (hash(bytes) !== d.beforeSHA256) throw new Error("Paid Meta inverse did not reconstruct checkpoint");
  return bytes.toString("utf8");
}
