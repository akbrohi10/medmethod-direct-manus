import { readFileSync } from "node:fs";
import { beforeMasterclass3HeadSplit } from "./masterclass3HeadSplitBaseline";

const additions: string[] = JSON.parse(readFileSync(new URL("./fixtures/masterclass3-split-additions.json", import.meta.url), "utf8"));

/** Test-only lens: remove only the three exact approved V3 split additions. */
export function beforeMasterclass3Split(path: string, source: string): string {
  source = beforeMasterclass3HeadSplit(path, source);
  if (path !== "client/src/pages/Masterclass3.tsx") return source;
  if (!/MASTERCLASS3 SPLIT|masterclass3SplitRedirecting/.test(source)) return source;
  if (additions.length !== 3) throw new Error("V3 split inverse requires exactly three additions");
  for (const addition of additions) {
    if (source.split(addition).length !== 2) throw new Error("V3 split inverse requires each exact approved addition once");
    source = source.replace(addition, "");
  }
  return source;
}
