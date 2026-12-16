import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";
import { redesignReserveFixture, removeApprovedRedesignReserveIntegration } from "./redesign-reserve-integration";

type RecordEntry = { baselineSha256: string; currentSha256: string; edits: { before: string; after: string }[] };
export const redesignPublicAccessFixture = JSON.parse(readFileSync(path.join(import.meta.dirname, "redesign-public-access-integration.json"), "utf8")) as { baseline: string; files: Record<string, RecordEntry> };
const sha = (source: string) => createHash("sha256").update(source).digest("hex");

export function removeApprovedRedesignPublicAccess(file: string, source: string): string {
  if (file in redesignReserveFixture.files) source = removeApprovedRedesignReserveIntegration(file, source);
  const record = redesignPublicAccessFixture.files[file];
  if (!record || sha(source) !== record.currentSha256) throw new Error(`Unrecorded public redesign integration bytes: ${file}`);
  for (const edit of record.edits) {
    if (source.split(edit.after).length !== 2) throw new Error(`Nonunique public redesign integration fragment: ${file}`);
    source = source.replace(edit.after, () => edit.before);
  }
  if (sha(source) !== record.baselineSha256) throw new Error(`Public redesign inverse failed: ${file}`);
  return source;
}
