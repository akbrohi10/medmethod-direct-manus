import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";
import { removeApprovedRedesignGlp1Integration } from "./redesign-glp1-integration";

type RecordEntry = { baselineSha256: string; currentSha256: string; edits: { before: string; after: string }[] };
export const redesignSupplementsFixture = JSON.parse(readFileSync(path.join(import.meta.dirname, "redesign-supplements-integration.json"), "utf8")) as { baseline: string; files: Record<string, RecordEntry> };
const sha = (source: string) => createHash("sha256").update(source).digest("hex");
export function removeApprovedRedesignSupplementsIntegration(file: string, source: string): string {
  source = removeApprovedRedesignGlp1Integration(file, source);
  const record = redesignSupplementsFixture.files[file];
  if (!record || sha(source) !== record.currentSha256) throw new Error(`Unrecorded Supplements integration bytes: ${file}`);
  for (const edit of record.edits) {
    if (source.split(edit.after).length !== 2) throw new Error(`Nonunique Supplements integration fragment: ${file}`);
    source = source.replace(edit.after, () => edit.before);
  }
  if (sha(source) !== record.baselineSha256) throw new Error(`Supplements inverse failed: ${file}`);
  return source;
}
