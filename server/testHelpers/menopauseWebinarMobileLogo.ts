import { createHash } from "node:crypto";

export const BEFORE_MOBILE_LOGO_SHA256 =
  "c8d08460ed69c576be7a583291fbe6d58a8384aeaf122cb8c24e4a99c17c39e5";

export const MOBILE_LOGO_DELTAS = [
  {
    before: "  header.site .wrap{padding-top:10px;padding-bottom:10px}",
    after: "  header.site .wrap{justify-content:center;padding-top:8px;padding-bottom:8px}",
  },
  {
    before: "  .hero{padding:22px 0 48px}",
    after: "  .hero{padding:16px 0 48px}",
  },
] as const;

const marker =
  "/* Mobile balance pass: retain the copied funnel, copy and desktop treatment. */";
const media = "@media (max-width:720px){";

function uniqueIndex(source: string, value: string): number {
  const index = source.indexOf(value);
  if (index < 0 || source.indexOf(value, index + value.length) !== -1) {
    throw new Error(`Mobile logo recovery requires exactly one occurrence of: ${value}`);
  }
  return index;
}

/**
 * Recover the complete approved pre-cleanup document, never a permissive baseline.
 * Only a page containing both exact, uniquely scoped CSS deltas may be recovered;
 * the whole-document hash rejects every additional change, including whitespace.
 * This helper deliberately has no file access or test-runner dependency.
 */
export function beforeMobileLogo(source: string): string {
  const styleStart = uniqueIndex(source, "<style>") + "<style>".length;
  const styleEnd = uniqueIndex(source, "</style>");
  const markerStart = uniqueIndex(source, marker);
  const mediaStart = source.indexOf(media, markerStart + marker.length);
  if (markerStart < styleStart || mediaStart < markerStart || mediaStart >= styleEnd) {
    throw new Error("Mobile logo rules must be in the marked 720px stylesheet media block");
  }

  // Match the actual media closing brace rather than the first nested rule's brace.
  const bodyStart = mediaStart + media.length;
  let depth = 1;
  let mediaEnd = bodyStart;
  for (; mediaEnd < styleEnd && depth > 0; mediaEnd++) {
    if (source[mediaEnd] === "{") depth++;
    if (source[mediaEnd] === "}") depth--;
  }
  if (depth !== 0) throw new Error("Mobile logo media block is not balanced");

  for (const delta of MOBILE_LOGO_DELTAS) {
    const index = uniqueIndex(source, delta.after);
    if (source.includes(delta.before)) {
      throw new Error("Mobile logo recovery must not contain an original rule");
    }
    if (index < bodyStart || index + delta.after.length >= mediaEnd) {
      throw new Error("Mobile logo rules must stay inside the marked 720px media block");
    }
    let ruleDepth = 1;
    for (const char of source.slice(bodyStart, index)) {
      if (char === "{") ruleDepth++;
      if (char === "}") ruleDepth--;
    }
    if (ruleDepth !== 1) {
      throw new Error("Mobile logo rules must be direct children of the 720px media block");
    }
  }

  const recovered = MOBILE_LOGO_DELTAS.reduce(
    (value, delta) => value.replace(delta.after, delta.before),
    source,
  );
  const actualHash = createHash("sha256").update(recovered, "utf8").digest("hex");
  if (actualHash !== BEFORE_MOBILE_LOGO_SHA256) {
    throw new Error(`Mobile logo recovery failed the full HTML SHA-256 pin: ${actualHash}`);
  }
  return recovered;
}
