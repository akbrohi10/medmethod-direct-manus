import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";
import { redesignSupplementsFixture, removeApprovedRedesignSupplementsIntegration } from "./redesign-supplements-integration";

type RecordEntry = { baselineSha256: string; currentSha256: string; edits: { before: string; after: string }[] };
export const redesignReserveFixture = JSON.parse(readFileSync(path.join(import.meta.dirname, "redesign-reserve-integration.json"), "utf8")) as { baseline: string; files: Record<string, RecordEntry> };
const sha = (source: string) => createHash("sha256").update(source).digest("hex");

export function removeApprovedRedesignReserveIntegration(file: string, source: string): string {
  if (file in redesignSupplementsFixture.files) source = removeApprovedRedesignSupplementsIntegration(file, source);
  const record = redesignReserveFixture.files[file];
  if (!record || sha(source) !== record.currentSha256) throw new Error(`Unrecorded Reserve integration bytes: ${file}`);
  for (const edit of record.edits) {
    if (source.split(edit.after).length !== 2) throw new Error(`Nonunique Reserve integration fragment: ${file}`);
    source = source.replace(edit.after, () => edit.before);
  }
  if (sha(source) !== record.baselineSha256) throw new Error(`Reserve inverse failed: ${file}`);
  return source;
}
