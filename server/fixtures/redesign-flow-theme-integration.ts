import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";
import { redesignPublicAccessFixture, removeApprovedRedesignPublicAccess } from "./redesign-public-access-integration";

type RecordEntry = { baselineSha256: string; currentSha256: string; edits: { before: string; after: string }[] };
export const redesignThemeIntegrationFixture = JSON.parse(readFileSync(path.join(import.meta.dirname, "redesign-flow-theme-integration.json"), "utf8")) as { baseline: string; files: Record<string, RecordEntry> };
const sha = (source: string) => createHash("sha256").update(source).digest("hex");

export function removeApprovedRedesignThemeIntegration(file: string, source: string): string {
  if (file in redesignPublicAccessFixture.files) source = removeApprovedRedesignPublicAccess(file, source);
  const record = redesignThemeIntegrationFixture.files[file];
  if (!record || sha(source) !== record.currentSha256) throw new Error(`Unrecorded theme integration bytes: ${file}`);
  for (const edit of record.edits) {
    if (source.split(edit.after).length !== 2) throw new Error(`Nonunique theme integration fragment: ${file}`);
    source = source.replace(edit.after, () => edit.before);
  }
  if (sha(source) !== record.baselineSha256) throw new Error(`Theme inverse failed: ${file}`);
  return source;
}
