import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { beforeTirzepatideLpPaidMeta } from "./tirzepatideLpPaidMetaDelta";

type Delta = { beforeSHA256: string; afterSHA256: string; patches: Array<{ beforeOffset: number; afterOffset: number; before: string; after: string }> };
const hash = (value: string | Buffer) => createHash("sha256").update(value).digest("hex");

// Exact byte offsets and whole-file hashes. This only reverses the approved
// cleanup; it does not normalize HTML or accept additional edits.
export function beforeTirzepatideLpFinalCleanupAsset(path: string, source: string): string {
  const fixture = JSON.parse(readFileSync(new URL("./tirzepatideLpFinalCleanupDelta.json", import.meta.url), "utf8")) as { assets: Record<string, Delta> };
  if (!Object.prototype.hasOwnProperty.call(fixture.assets, path)) throw new Error("Unrecognized final cleanup asset path");
  const delta = fixture.assets[path];
  if (![delta.beforeSHA256, delta.afterSHA256].includes(hash(source))) {
    try { source = beforeTirzepatideLpPaidMeta(path, source); } catch { /* Retain historical fail-closed error below. */ }
  }
  if (hash(source) === delta.beforeSHA256) return source;
  if (hash(source) !== delta.afterSHA256) throw new Error("Unrecognized final cleanup asset");
  let bytes = Buffer.from(source);
  for (const patch of [...delta.patches].reverse()) {
    const after = Buffer.from(patch.after);
    if (!Number.isSafeInteger(patch.afterOffset) || patch.afterOffset < 0 || !bytes.subarray(patch.afterOffset, patch.afterOffset + after.length).equals(after)) throw new Error("Unexpected final cleanup fragment");
    bytes = Buffer.concat([bytes.subarray(0, patch.afterOffset), Buffer.from(patch.before), bytes.subarray(patch.afterOffset + after.length)]);
  }
  if (hash(bytes) !== delta.beforeSHA256) throw new Error("Final cleanup inverse did not reconstruct checkpoint");
  return bytes.toString("utf8");
}
export const beforeTirzepatideLpFinalCleanup = (source: string) => beforeTirzepatideLpFinalCleanupAsset("client/public/tirzepatide-lp.html", source);
