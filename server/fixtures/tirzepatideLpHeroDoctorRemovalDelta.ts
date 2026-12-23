import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { beforeTirzepatideLpLiveMode } from "./tirzepatideLpLiveModeDelta";
const hash = (source: string) => createHash("sha256").update(source).digest("hex");
/** Only the approved one-block removal; unknown edits fail closed. */
export function beforeTirzepatideLpHeroDoctorRemoval(source: string): string {
  const delta = JSON.parse(readFileSync(new URL("./tirzepatideLpHeroDoctorRemovalDelta.json", import.meta.url), "utf8")) as { beforeSHA256: string; afterSHA256: string; offset: number; removed: string };
  if (![delta.beforeSHA256, delta.afterSHA256].includes(hash(source))) {
    try { source = beforeTirzepatideLpLiveMode("client/public/tirzepatide-lp.html", source); } catch { /* Unknown edits still fail the original full-file guard. */ }
  }
  if (hash(source) === delta.beforeSHA256) return source;
  if (hash(source) !== delta.afterSHA256 || !Number.isSafeInteger(delta.offset) || delta.offset < 0) throw new Error("Unrecognized hero doctor removal document");
  const original = source.slice(0, delta.offset) + delta.removed + source.slice(delta.offset);
  if (hash(original) !== delta.beforeSHA256) throw new Error("Hero doctor removal inverse did not reconstruct checkpoint");
  return original;
}
