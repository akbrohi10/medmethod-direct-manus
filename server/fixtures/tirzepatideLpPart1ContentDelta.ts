import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { beforeTirzepatideLpFunnelFixes } from "./tirzepatideLpFunnelFixesDelta";

type ContentDelta = { beforeSHA256: string; afterSHA256: string; patches: Array<{ before: string; after: string }> };
const delta = JSON.parse(readFileSync(new URL("./tirzepatideLpPart1ContentDelta.json", import.meta.url), "utf8")) as ContentDelta;
const hash = (source: string) => createHash("sha256").update(source).digest("hex");

// Only the exact approved content checkpoint can pass through this inverse.
// Unknown edits, changed clinical/payment logic or an extra byte must still fail closed.
export function beforeTirzepatideLpPart1Content(source: string): string {
  if (hash(source) !== delta.beforeSHA256 && hash(source) !== delta.afterSHA256) {
    try {
      source = beforeTirzepatideLpFunnelFixes(source);
    } catch {
      throw new Error("Unrecognized Tirzepatide Part 1 content document");
    }
  }
  if (hash(source) === delta.beforeSHA256) return source;
  if (hash(source) !== delta.afterSHA256) throw new Error("Unrecognized Tirzepatide Part 1 content document");
  for (const patch of [...delta.patches].reverse()) {
    if (!patch.after || source.split(patch.after).length !== 2) throw new Error("Non-unique Part 1 content fragment");
    source = source.replace(patch.after, patch.before);
  }
  if (hash(source) !== delta.beforeSHA256) throw new Error("Content inverse did not reconstruct complete checkpoint");
  return source;
}
