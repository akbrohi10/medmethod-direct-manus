import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
type Delta = { beforeSHA256: string; afterSHA256: string; patches: Array<{ afterOffset: number; before: string; after: string }> };
const hash = (value: string | Buffer) => createHash("sha256").update(value).digest("hex");
const assets = (): Record<string, Delta> => JSON.parse(readFileSync(new URL("./paypalManualRetryDelta.json", import.meta.url), "utf8")).assets;
export const isPayPalManualRetryPath = (path: string) => Object.hasOwn(assets(), path);
/** Exact approved bytes only; never strip arbitrary features or normalize text. */
export function beforePayPalManualRetry(path: string, source: string): string {
  const map = assets();
  if (!Object.hasOwn(map, path)) throw new Error("Unrecognized PayPal retry path");
  const delta = map[path];
  if (hash(source) === delta.beforeSHA256) return source;
  if (hash(source) !== delta.afterSHA256) throw new Error("Unrecognized PayPal retry asset");
  let bytes = Buffer.from(source);
  for (const patch of [...delta.patches].reverse()) {
    const after = Buffer.from(patch.after);
    if (!Number.isSafeInteger(patch.afterOffset) || patch.afterOffset < 0 || !bytes.subarray(patch.afterOffset, patch.afterOffset + after.length).equals(after)) throw new Error("Unexpected exact PayPal retry fragment");
    bytes = Buffer.concat([bytes.subarray(0, patch.afterOffset), Buffer.from(patch.before), bytes.subarray(patch.afterOffset + after.length)]);
  }
  if (hash(bytes) !== delta.beforeSHA256) throw new Error("PayPal retry inverse failed to reconstruct checkpoint");
  return bytes.toString("utf8");
}
