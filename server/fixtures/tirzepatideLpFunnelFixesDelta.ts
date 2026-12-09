import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { beforeTirzepatideLpPatientReviews } from "./tirzepatideLpPatientReviewsDelta";
import { beforeTirzepatideLpPaidMeta } from "./tirzepatideLpPaidMetaDelta";

type DocumentDelta = {
  beforeSHA256: string;
  afterSHA256: string;
  patches: Array<{ before: string; after: string; count: number }>;
};
type AssetDelta = {
  beforeSHA256: string;
  afterSHA256: string;
  patches: Array<{
    beforeOffset: number;
    afterOffset: number;
    before: string;
    after: string;
  }>;
};
type AssetFixture = { baselineCheckpoint: string; assets: Record<string, AssetDelta> };
const hash = (source: string) => createHash("sha256").update(source).digest("hex");

// Read on each call: the approved document fixture may be regenerated alongside
// final HTML timing changes. Never infer an allowlist from production contents.
export function beforeTirzepatideLpFunnelFixes(source: string): string {
  const delta = JSON.parse(
    readFileSync(new URL("./tirzepatideLpFunnelFixesDelta.json", import.meta.url), "utf8")
  ) as DocumentDelta;
  if (hash(source) !== delta.beforeSHA256 && hash(source) !== delta.afterSHA256) {
    source = beforeTirzepatideLpPatientReviews(source);
  }
  const sourceHash = hash(source);
  if (sourceHash === delta.beforeSHA256) return source;
  if (sourceHash !== delta.afterSHA256) throw new Error("Unrecognized Tirzepatide funnel fixes document");
  for (const patch of [...delta.patches].reverse()) {
    if (!patch.before || !patch.after || !Number.isSafeInteger(patch.count) || patch.count < 1) {
      throw new Error("Invalid funnel fixes counted fragment");
    }
    const fragments = source.split(patch.after);
    if (fragments.length !== patch.count + 1) throw new Error("Unexpected funnel fixes fragment count");
    source = fragments.join(patch.before);
  }
  if (hash(source) !== delta.beforeSHA256) throw new Error("Funnel fixes inverse did not reconstruct complete Part 1 checkpoint");
  return source;
}

// This is an exact, per-path inverse, not a general source normalizer. Offsets
// are UTF-16 string offsets, and each replaced byte range plus the entire input
// and output hashes are checked. Unlisted paths and unknown edits fail closed.
export function beforeTirzepatideLpFunnelFixesAsset(path: string, source: string): string {
  const fixture = JSON.parse(
    readFileSync(new URL("./tirzepatideLpFunnelFixesDelta.assets.json", import.meta.url), "utf8")
  ) as AssetFixture;
  if (!Object.prototype.hasOwnProperty.call(fixture.assets, path)) {
    throw new Error("Unrecognized Tirzepatide funnel fixes asset path");
  }
  const delta = fixture.assets[path];
  if (![delta.beforeSHA256, delta.afterSHA256].includes(hash(source))) {
    try { source = beforeTirzepatideLpPaidMeta(path, source); } catch { /* Preserve historical rejection below. */ }
  }
  const sourceHash = hash(source);
  if (sourceHash === delta.beforeSHA256) return source;
  if (sourceHash !== delta.afterSHA256) throw new Error(`Unrecognized Tirzepatide funnel fixes asset: ${path}`);
  for (const patch of [...delta.patches].reverse()) {
    if (!Number.isSafeInteger(patch.afterOffset) || patch.afterOffset < 0 ||
        source.slice(patch.afterOffset, patch.afterOffset + patch.after.length) !== patch.after) {
      throw new Error(`Unexpected funnel fixes asset fragment: ${path}`);
    }
    source = source.slice(0, patch.afterOffset) + patch.before + source.slice(patch.afterOffset + patch.after.length);
  }
  if (hash(source) !== delta.beforeSHA256) throw new Error(`Funnel fixes asset inverse did not reconstruct checkpoint: ${path}`);
  return source;
}
