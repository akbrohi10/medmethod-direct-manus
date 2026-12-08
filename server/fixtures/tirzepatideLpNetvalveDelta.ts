import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { beforeTirzepatideLpPart1Content } from "./tirzepatideLpPart1ContentDelta";

type Delta = { beforeSHA256: string; afterSHA256: string; patches: Array<{ before: string; after: string }> };
const delta = JSON.parse(readFileSync(new URL("./tirzepatideLpNetvalveDelta.json", import.meta.url), "utf8")) as Delta;
const hash = (source: string) => createHash("sha256").update(source).digest("hex");

// Exact payment-copy/cache inverse only. Do not normalize unknown HTML changes.
export function beforeTirzepatideLpNetvalve(source: string): string {
  if (hash(source) !== delta.beforeSHA256 && hash(source) !== delta.afterSHA256) source = beforeTirzepatideLpPart1Content(source);
  if (hash(source) === delta.beforeSHA256) return source;
  if (hash(source) !== delta.afterSHA256) throw new Error("Unrecognized Tirzepatide NetValve document");
  for (const patch of [...delta.patches].reverse()) {
    if (source.split(patch.after).length !== 2) throw new Error("Non-unique NetValve delta fragment");
    source = source.replace(patch.after, patch.before);
  }
  if (hash(source) !== delta.beforeSHA256) throw new Error("NetValve inverse did not reconstruct baseline");
  return source;
}
