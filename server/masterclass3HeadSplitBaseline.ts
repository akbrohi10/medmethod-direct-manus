import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";

export const headSplitFixture: {
  baseline: string;
  headBlock: string;
  htmlBeforeSha256: string;
  htmlAfterSha256: string;
  v3BeforeSha256: string;
  v3AfterSha256: string;
  v3Deletions: { removed: string; anchor: string }[];
} = JSON.parse(readFileSync(new URL("./fixtures/masterclass3-head-split.json", import.meta.url), "utf8"));
const sha256 = (source: string) => createHash("sha256").update(source).digest("hex");

/** Test-only inverse of the authorized early-head splitter relocation from 79eda93e. */
export function beforeMasterclass3HeadSplit(path: string, source: string): string {
  if (path === "client/index.html") {
    if (!/MASTERCLASS3 HEAD SPLIT|mmd-masterclass3-split/.test(source)) return source;
    if (source.split(headSplitFixture.headBlock).length !== 2) throw new Error("Head split inverse requires the exact approved insertion once");
    return source.replace(headSplitFixture.headBlock, "");
  }
  if (path !== "client/src/pages/Masterclass3.tsx") return source;
  if (sha256(source) === headSplitFixture.v3BeforeSha256) return source;
  if (/MASTERCLASS3 SPLIT|masterclass3SplitRedirecting/.test(source)) return source;
  if (sha256(source) !== headSplitFixture.v3AfterSha256) throw new Error("Head split V3 inverse refuses unlisted page edits");
  if (headSplitFixture.v3Deletions.length !== 3) throw new Error("Head split V3 inverse requires exactly three removals");
  for (const { removed, anchor } of headSplitFixture.v3Deletions) {
    if (source.split(anchor).length !== 2) throw new Error("Head split V3 inverse requires each exact anchor once");
    source = source.replace(anchor, removed + anchor);
  }
  if (sha256(source) !== headSplitFixture.v3BeforeSha256) throw new Error("Head split V3 inverse failed its baseline hash");
  return source;
}
