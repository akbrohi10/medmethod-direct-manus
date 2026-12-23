import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { beforeRedesignGlp1Mode, isRedesignGlp1ModePath } from "./redesignGlp1ModeDelta";
const hash = (source: string | Buffer) => createHash("sha256").update(source).digest("hex");
type Delta = {beforeSHA256: string; afterSHA256: string; patches: Array<{afterOffset: number; before: string; after: string}>};

/** Exact mode-change inverse only; no normalization, broad stripping or unknown edits. */
export function beforeTirzepatideLpLiveMode(path: string, source: string): string {
  const assets = JSON.parse(readFileSync(new URL("./tirzepatideLpLiveModeDelta.json", import.meta.url), "utf8")).assets as Record<string, Delta>;
  if (!Object.hasOwn(assets, path)) throw new Error("Unrecognized Live-mode asset path");
  const delta = assets[path];
  if (hash(source) === delta.beforeSHA256) return source;
  if (isRedesignGlp1ModePath(path)) source = beforeRedesignGlp1Mode(path, source);
  if (hash(source) !== delta.afterSHA256) throw new Error("Unrecognized Live-mode asset");
  let bytes = Buffer.from(source);
  for (const patch of [...delta.patches].reverse()) {
    const after = Buffer.from(patch.after);
    if (!Number.isSafeInteger(patch.afterOffset) || patch.afterOffset < 0 || !bytes.subarray(patch.afterOffset, patch.afterOffset + after.length).equals(after)) throw new Error("Unexpected Live-mode exact fragment");
    bytes = Buffer.concat([bytes.subarray(0, patch.afterOffset), Buffer.from(patch.before), bytes.subarray(patch.afterOffset + after.length)]);
  }
  if (hash(bytes) !== delta.beforeSHA256) throw new Error("Live-mode inverse did not reconstruct prior checkpoint");
  return bytes.toString("utf8");
}
