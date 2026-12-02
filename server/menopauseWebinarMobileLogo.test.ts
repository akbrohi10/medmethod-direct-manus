import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  beforeMobileLogo,
  BEFORE_MOBILE_LOGO_SHA256,
  MOBILE_LOGO_DELTAS,
} from "./testHelpers/menopauseWebinarMobileLogo";

const current = readFileSync(
  path.resolve(import.meta.dirname, "../client/public/menopause-webinar/index.html"),
  "utf8",
);
const approved = [
  {
    before: "  header.site .wrap{padding-top:10px;padding-bottom:10px}",
    after: "  header.site .wrap{justify-content:center;padding-top:8px;padding-bottom:8px}",
  },
  {
    before: "  .hero{padding:22px 0 48px}",
    after: "  .hero{padding:16px 0 48px}",
  },
];
const baselineHash = "c8d08460ed69c576be7a583291fbe6d58a8384aeaf122cb8c24e4a99c17c39e5";
const mobileMarker = "/* Mobile balance pass: retain the copied funnel, copy and desktop treatment. */";
const stylePattern = /<style\b[^>]*>[\s\S]*?<\/style>/g;
const hash = (value: string) => createHash("sha256").update(value, "utf8").digest("hex");

function mobileBlock(source: string): string {
  expect(source.split(mobileMarker)).toHaveLength(2);
  const block = source.slice(source.indexOf(mobileMarker)).match(
    /@media \(max-width:720px\)\{\n[\s\S]*?\n\}/,
  );
  expect(block).not.toBeNull();
  return block![0];
}

function section(source: string, start: string, end: string): string {
  expect(source.split(start)).toHaveLength(2);
  const from = source.indexOf(start);
  const to = source.indexOf(end, from + start.length);
  expect(to).toBeGreaterThan(from);
  return source.slice(from, to);
}

function withoutApprovedRules(source: string, side: "before" | "after"): string {
  return approved.reduce((value, delta) => value.replace(delta[side], ""), source);
}

describe("approved menopause webinar mobile logo/header cleanup", () => {
  it("recovers the pinned entire HTML through exactly two unique CSS-line deltas", () => {
    const before = beforeMobileLogo(current);
    expect(MOBILE_LOGO_DELTAS).toEqual(approved);
    expect(BEFORE_MOBILE_LOGO_SHA256).toBe(baselineHash);
    expect(hash(before)).toBe(baselineHash);
    const previousLines = before.split("\n");
    const currentLines = current.split("\n");
    expect(currentLines).toHaveLength(previousLines.length);
    expect(currentLines.flatMap((line, index) => line === previousLines[index]
      ? [] : [{ before: previousLines[index], after: line }])).toEqual(approved);
    for (const delta of approved) {
      expect(current.split(delta.after)).toHaveLength(2);
      expect(before.split(delta.before)).toHaveLength(2);
      expect(current).not.toContain(delta.before);
      expect(before).not.toContain(delta.after);
    }
    expect(approved.reduce((value, delta) => value.replace(delta.before, delta.after), before))
      .toBe(current);
  });

  it("centers the header with 8px padding and reduces hero top padding to 16px only in the marked 720px block", () => {
    const before = beforeMobileLogo(current);
    const block = mobileBlock(current);
    for (const delta of approved) {
      expect(block.split(delta.after)).toHaveLength(2);
      expect(current.replace(block, "")).not.toContain(delta.after);
    }
    expect(withoutApprovedRules(block, "after"))
      .toBe(withoutApprovedRules(mobileBlock(before), "before"));
    expect(current.replace(block, "")).toBe(before.replace(mobileBlock(before), ""));
  });

  it("preserves every byte outside CSS and all other stylesheet bytes", () => {
    const before = beforeMobileLogo(current);
    expect(current.match(stylePattern)).toHaveLength(1);
    expect(before.match(stylePattern)).toHaveLength(1);
    expect(current.replace(stylePattern, "")).toBe(before.replace(stylePattern, ""));
    expect(withoutApprovedRules(current.match(stylePattern)![0], "after"))
      .toBe(withoutApprovedRules(before.match(stylePattern)![0], "before"));
  });

  it("retains header markup, logo URL and all image attributes, full tagline and 42px logo sizing", () => {
    const before = beforeMobileLogo(current);
    const headers = current.match(/<header\b[^>]*>[\s\S]*?<\/header>/g);
    expect(headers).toHaveLength(1);
    expect(headers).toEqual(before.match(/<header\b[^>]*>[\s\S]*?<\/header>/g));
    expect(headers![0].match(/<img\b[^>]*>/g)).toEqual([
      '<img src="/manus-storage/medmethod-logo-navbar_99a2ea82.png" alt="MedMethod Direct">',
    ]);
    expect(headers![0]).toContain('<a href="/" aria-label="MedMethod Direct home">');
    expect(headers![0]).toContain('<a class="header-link" href="#watch">Watch now</a>');
    const tagline = '<p class="tag-line">Understand your hormones. <strong>Start with the whole picture.</strong></p>';
    for (const source of [before, current]) {
      expect(source).toContain(tagline);
      expect(source.match(/header\.site img\{[^}]*\}/g))
        .toEqual(["header.site img{height:42px;width:auto}"]);
    }
  });

  it("preserves desktop header/hero styling and every preexisting rule before the mobile balance pass", () => {
    const before = beforeMobileLogo(current);
    const styles = current.match(stylePattern)![0];
    const previousStyles = before.match(stylePattern)![0];
    expect(styles.slice(0, styles.indexOf(mobileMarker)))
      .toBe(previousStyles.slice(0, previousStyles.indexOf(mobileMarker)));
    expect(styles).toContain("header.site .wrap{display:flex;justify-content:space-between;align-items:center;padding-top:14px;padding-bottom:14px;gap:16px}");
    expect(styles).toContain(".hero{position:relative;padding:48px 0 72px;overflow:hidden}");
    expect(styles).toContain("  .header-link{display:none}");
  });

  it("leaves the full script, registration/configuration logic and both complete forms byte-identical", () => {
    const before = beforeMobileLogo(current);
    const scriptPattern = /<script\b[^>]*>[\s\S]*?<\/script>/g;
    const scripts = current.match(scriptPattern);
    expect(scripts).toHaveLength(1);
    expect(scripts).toEqual(before.match(scriptPattern));
    const formsPattern = /<form\b[^>]*data-reg[\s\S]*?<\/form>/g;
    const forms = current.match(formsPattern);
    expect(forms).toHaveLength(2);
    expect(forms).toEqual(before.match(formsPattern));
    for (const form of forms!) {
      expect(form).toContain('method="post" action="/api/menopause-webinar/register" novalidate');
    }
    for (const [start, end] of [
      ["/* ===== CONFIG:", "/* Hero preview:"],
      ["/* Registration:", "/* Sticky mobile button"],
    ]) {
      expect(section(current, start, end)).toBe(section(before, start, end));
    }
  });

  it.each([
    ["missing approved rule", () => current.replace(approved[0].after, approved[0].before)],
    ["duplicate approved rule", () => current.replace("</style>", `${approved[0].after}\n</style>`)],
    ["wrong media scope", () => current.replace(mobileBlock(current), mobileBlock(current).replace("max-width:720px", "max-width:721px"))],
    ["unrelated markup change", () => current.replace('alt="MedMethod Direct"', 'alt="Changed logo"')],
  ] as const)("fails closed on %s", (_label, mutate) => {
    expect(() => beforeMobileLogo(mutate())).toThrow(/Mobile logo/);
  });
});
