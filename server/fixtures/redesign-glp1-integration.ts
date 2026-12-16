import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";

type Entry = { baselineSha256: string; currentSha256: string; edits: { before: string; after: string }[] };
const fixture = JSON.parse(readFileSync(path.join(import.meta.dirname, "redesign-glp1-integration.json"), "utf8")) as { files: Record<string, Entry> };
const sha = (source: string) => createHash("sha256").update(source).digest("hex");
export function removeApprovedRedesignGlp1Integration(file: string, source: string): string {
  const record = fixture.files[file];
  if (!record) return source;
  if (sha(source) !== record.currentSha256) throw new Error(`Unrecorded shared GLP-1 integration bytes: ${file}`);
  for (const edit of record.edits) {
    if (source.split(edit.after).length !== 2) throw new Error(`Nonunique shared GLP-1 integration fragment: ${file}`);
    source = source.replace(edit.after, () => edit.before);
  }
  if (sha(source) !== record.baselineSha256) throw new Error(`Shared GLP-1 integration inverse failed: ${file}`);
  return source;
}
