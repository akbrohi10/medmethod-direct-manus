import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { replaceRedesignReserveForm } from "./redesignReserveActions";
import { prepareRedesignPreviewHtml } from "./redesignPreview";
import { redesignReserveFixture, removeApprovedRedesignReserveIntegration } from "./fixtures/redesign-reserve-integration";

const root = path.resolve(import.meta.dirname, "../client/src/redesign");
const manifest = JSON.parse(readFileSync(path.join(root, "import-manifest.json"), "utf8")) as { files: { path: string }[] };
const source = (file: string) => readFileSync(path.join(root, "standalone/website", file), "utf8");
const section = (html: string) => /<section\b[^>]*\bid="book"[^>]*>[\s\S]*?<\/section>/.exec(html)?.[0] || "";

describe("Reserve section uses existing hero actions only", () => {
  it("pins and strictly reverses only the two approved response integration lines", () => {
    expect(redesignReserveFixture.baseline).toBe("5ff2d415544d25bb6fb8d13d65d9031d2a024b7e");
    expect(Object.keys(redesignReserveFixture.files)).toEqual(["server/redesignPreview.ts"]);
    const current = readFileSync(path.join(import.meta.dirname, "redesignPreview.ts"), "utf8");
    expect(removeApprovedRedesignReserveIntegration("server/redesignPreview.ts", current)).not.toContain('import { replaceRedesignReserveForm }');
    expect(() => removeApprovedRedesignReserveIntegration("server/redesignPreview.ts", current + "\n")).toThrow("Unrecorded");
  });
  for (const file of ["hormone-therapy.html", "menopause.html"]) {
    const original = source(file);
    const updated = replaceRedesignReserveForm(original, file);
    it(`${file}: removes only the original booking card and retains all outside bytes`, () => {
      const before = section(original); const after = section(updated);
      expect(before).toContain('<form class="sv-form"');
      expect(after).not.toMatch(/<form\b|<input\b|<select\b|<textarea\b|sv-thanks/);
      expect(original.replace(before, after)).toBe(updated);
      const start = before.indexOf('  <div class="sv-card">');
      expect(after.slice(0, start)).toBe(before.slice(0, start));
      expect(after).toContain("Reserve your first visit");
      expect(after).toContain("No bloodwork needed upfront");
      expect(after).toContain("We usually reply within one business day");
      expect(after).toContain("support@medmethoddirect.com");
    });
    it(`${file}: copies both hero anchor bytes and classes`, () => {
      const anchors = (html: string) => [...html.matchAll(/<a\b[^>]*>[\s\S]*?<\/a>/g)].map(m => m[0]);
      const hero = anchors(original).filter(a => /class="sv-btn(?: ghost)?"/.test(a) && /data-track="(?:hormone-therapy|menopause)_(?:book|call)"/.test(a)).slice(0, 2);
      const reserve = anchors(section(updated)).filter(a => /class="sv-btn(?: ghost)?"/.test(a));
      expect(reserve).toEqual(hero);
      expect(reserve).toHaveLength(2);
      expect(section(updated)).toContain('data-mmd-redesign-reserve-actions');
    });
    it(`${file}: renders the same deposit and care-call destinations with all guards`, () => {
      const rendered = prepareRedesignPreviewHtml(original, new Set(manifest.files.map(f => f.path)), file);
      const reserve = section(rendered);
      expect(reserve).toContain('href="/redesign/_deposit" data-mmd-redesign-deposit="approved"');
      expect(reserve).toContain('href="/care-team-booking" data-mmd-redesign-care-call="approved"');
      expect(reserve).not.toContain('<form');
      expect(rendered).toContain('data-mmd-redesign-hormone-booking');
      expect(rendered).toContain('data-mmd-redesign-preview');
      expect(rendered).toContain('data-mmd-redesign-flow-theme');
      const a = rendered.match(/<a\b[^>]*>/g) || [];
      expect(a.filter(s => s.includes('data-mmd-redesign-deposit="approved"'))).toHaveLength(4);
      expect(a.filter(s => s.includes('data-mmd-redesign-care-call="approved"'))).toHaveLength(4);
    });
    it(`${file}: preserves every original script/style and safely disables absent form script`, () => {
      const blocks = (html: string) => html.match(/<script\b[\s\S]*?<\/script>|<style\b[\s\S]*?<\/style>/g);
      expect(blocks(updated)).toEqual(blocks(original));
      expect(updated).toContain("var form=document.getElementById('sv-form'); if(!form) return;");
      expect(replaceRedesignReserveForm(updated, file)).toBe(updated);
    });
    it(`${file}: does not rewrite script, style or comment decoys`, () => {
      const decoys = '<script>var sample = '+JSON.stringify(section(original))+';</script><style>/* '+section(original)+' */</style><!--'+section(original)+'-->';
      expect(replaceRedesignReserveForm(decoys+original, file)).toBe(decoys+updated);
    });
  }
  it.each(manifest.files.filter(f => f.path.endsWith('.html') && !['hormone-therapy.html','menopause.html'].includes(f.path)))('leaves every other uploaded document unchanged: $path', file => {
    const html = source(file.path); expect(replaceRedesignReserveForm(html,file.path)).toBe(html);
  });
  it.each([undefined, 'unknown.html', 'menopause', 'hormone-therapy'])('never applies without an exact approved source file: %s', file => {
    const html = source('menopause.html'); expect(replaceRedesignReserveForm(html,file)).toBe(html);
  });
});
