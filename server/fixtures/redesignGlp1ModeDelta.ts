import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
const hash = (source: string | Buffer) => createHash("sha256").update(source).digest("hex");
type Delta = { beforeSHA256: string; afterSHA256: string; patches: Array<{ afterOffset: number; before: string; after: string }> };
function assets(): Record<string, Delta> {
  const fixture = JSON.parse(readFileSync(new URL("./redesignGlp1ModeDelta.json", import.meta.url), "utf8"));
  return { ...fixture.assets, ...fixture.testAssets };
}
export const isRedesignGlp1ModePath = (path: string) => Object.hasOwn(assets(), path);
/** Only the exact owner-approved redesign mode delta; no broad stripping or normalization. */
export function beforeRedesignGlp1Mode(path: string, source: string): string {
  const map = assets();
  if (!Object.hasOwn(map, path)) throw new Error("Unrecognized redesign mode path");
  const delta = map[path];
  if (hash(source) === delta.beforeSHA256) return source;
  if (hash(source) !== delta.afterSHA256) throw new Error("Unrecognized redesign mode asset");
  let bytes = Buffer.from(source);
  for (const patch of [...delta.patches].reverse()) {
    const after = Buffer.from(patch.after);
    if (!Number.isSafeInteger(patch.afterOffset) || patch.afterOffset < 0 || !bytes.subarray(patch.afterOffset, patch.afterOffset + after.length).equals(after)) throw new Error("Unexpected exact redesign mode fragment");
    bytes = Buffer.concat([bytes.subarray(0, patch.afterOffset), Buffer.from(patch.before), bytes.subarray(patch.afterOffset + after.length)]);
  }
  if (hash(bytes) !== delta.beforeSHA256) throw new Error("Redesign mode inverse did not reconstruct the prior checkpoint");
  return bytes.toString("utf8");
}
