import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";

type Delta = { beforeSHA256: string; afterSHA256: string; patches: Array<{ afterOffset: number; before: string; after: string }> };
const hash = (value: string | Buffer) => createHash("sha256").update(value).digest("hex");
const assets = (): Record<string, Delta> => JSON.parse(readFileSync(new URL("./homepageApplePayDelta.json", import.meta.url), "utf8")).assets;
export const isHomepageApplePayPath = (path: string) => Object.hasOwn(assets(), path);

/** Recognizes only the recorded full-file hashes and exact UTF-8 byte offsets. */
export function beforeHomepageApplePay(path: string, source: string): string {
  const map = assets();
  if (!Object.hasOwn(map, path)) throw new Error("Unrecognized homepage Apple Pay path");
  const delta = map[path];
  if (hash(source) === delta.beforeSHA256) return source;
  if (hash(source) !== delta.afterSHA256) throw new Error("Unrecognized homepage Apple Pay asset");
  let bytes = Buffer.from(source);
  for (const patch of [...delta.patches].reverse()) {
    const after = Buffer.from(patch.after);
    if (!Number.isSafeInteger(patch.afterOffset) || patch.afterOffset < 0 || !bytes.subarray(patch.afterOffset, patch.afterOffset + after.length).equals(after)) throw new Error("Unexpected exact homepage Apple Pay fragment");
    bytes = Buffer.concat([bytes.subarray(0, patch.afterOffset), Buffer.from(patch.before), bytes.subarray(patch.afterOffset + after.length)]);
  }
  if (hash(bytes) !== delta.beforeSHA256) throw new Error("Homepage Apple Pay inverse failed to reconstruct checkpoint");
  return bytes.toString("utf8");
}

export const homepageApplePaySource = (path: string, source: string) => isHomepageApplePayPath(path) ? beforeHomepageApplePay(path, source) : source;
export const homepageApplePayBytes = (path: string, source: Buffer) => isHomepageApplePayPath(path) ? Buffer.from(beforeHomepageApplePay(path, source.toString("utf8"))) : source;
