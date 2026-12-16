import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { prepareRedesignPreviewHtml } from "./redesignPreview";
import { applyRedesignSupplementsLink, REDESIGN_SUPPLEMENTS_URL } from "./redesignSupplementsLink";
import { redesignSupplementsFixture, removeApprovedRedesignSupplementsIntegration } from "./fixtures/redesign-supplements-integration";

const root = path.resolve(import.meta.dirname, "../client/src/redesign");
const source = readFileSync(path.join(root, "standalone/website/index.html"), "utf8");
const manifest = JSON.parse(readFileSync(path.join(root, "import-manifest.json"), "utf8")) as { files: {path: string}[] };
const files = new Set(manifest.files.map(f => f.path));
const baseline = prepareRedesignPreviewHtml(source, files);
const html = prepareRedesignPreviewHtml(source, files, "index.html");
const marker = 'data-mmd-redesign-supplements="approved"';
const exception = `    if (link.getAttribute("data-mmd-redesign-supplements") === "approved" && target.href === "${REDESIGN_SUPPLEMENTS_URL}") return;\n`;
function guard(page = html) {
  const handlers: Record<string, (e: any) => void> = {};
  vm.runInNewContext(page.match(/<script data-mmd-redesign-preview>([\s\S]*?)<\/script>/)![1], {
    URL, location: { origin: "https://preview.example" }, alert() {},
    document: { baseURI: "https://preview.example/redesign/", addEventListener: (event: string, handler: any) => { handlers[event] = handler; } },
  });
  return {
    blocked(href: string, approved = true) {
      let prevented = false;
      handlers.click({ target: { closest: () => ({ getAttribute: (name: string) => name === "href" ? href : approved ? "approved" : null }) }, preventDefault() { prevented = true; }, stopImmediatePropagation() {} });
      return prevented;
    },
    submitBlocked() { let prevented = false; handlers.submit({ preventDefault() { prevented = true; }, stopImmediatePropagation() {} }); return prevented; },
  };
}

describe("Homepage Supplements card only", () => {
  it("uses exactly the owner-supplied URL for one unchanged service card", () => {
    expect(REDESIGN_SUPPLEMENTS_URL).toBe("https://us.fullscript.com/s/medmethoddirect/shop");
    const cards = html.match(/<a\b[^>]*data-track="service_card"[^>]*>/g)!;
    expect(cards).toHaveLength(6);
    expect(cards.filter(a => a.includes(marker))).toHaveLength(1);
    expect(cards.find(a => a.includes(marker))).toContain(`href="${REDESIGN_SUPPLEMENTS_URL}"`);
    expect(cards.find(a => a.includes(marker))).not.toContain('target=');
    expect(html.replace(` href="${REDESIGN_SUPPLEMENTS_URL}" ${marker}`, ' href="#supplements"').replace(exception, "")).toBe(baseline);
  });
  it("leaves all original scripts, styles, card contents and other hrefs unchanged", () => {
    const changed = applyRedesignSupplementsLink(source, "index.html");
    expect(changed.replace(` href="${REDESIGN_SUPPLEMENTS_URL}" ${marker}`, ' href="#supplements"')).toBe(source);
    const blocks = (s: string) => s.match(/<script\b[\s\S]*?<\/script>|<style\b[\s\S]*?<\/style>/g);
    expect(blocks(changed)).toEqual(blocks(source));
    expect(applyRedesignSupplementsLink(changed, "index.html")).toBe(changed);
  });
  it("does not touch script/style/comment anchor decoys", () => {
    const anchor = '<a href="#supplements" data-track="service_card" data-service="supplements">Learn more</a>';
    const decoys = '<script>var sample='+JSON.stringify(anchor)+';</script><style>/*'+anchor+'*/</style><!--'+anchor+'-->';
    expect(applyRedesignSupplementsLink(decoys+source,"index.html")).toBe(decoys+applyRedesignSupplementsLink(source,"index.html"));
  });
  it.each(manifest.files.filter(f => f.path.endsWith(".html") && f.path !== "index.html"))("leaves every other page unchanged: $path", file => {
    const original = readFileSync(path.join(root,"standalone/website",file.path),"utf8");
    expect(applyRedesignSupplementsLink(original,file.path)).toBe(original);
    expect(applyRedesignSupplementsLink(source,file.path)).toBe(source);
  });
  it("requires explicit homepage source context", () => { expect(applyRedesignSupplementsLink(source)).toBe(source); });
  it("allows the exact marked destination but keeps submissions blocked", () => {
    const h = guard(); expect(h.blocked(REDESIGN_SUPPLEMENTS_URL)).toBe(false);
    expect(h.blocked(REDESIGN_SUPPLEMENTS_URL,false)).toBe(true); expect(h.submitBlocked()).toBe(true);
    expect(guard(baseline).blocked(REDESIGN_SUPPLEMENTS_URL)).toBe(true);
  });
  it.each([REDESIGN_SUPPLEMENTS_URL+'?x=1', REDESIGN_SUPPLEMENTS_URL+'#x', REDESIGN_SUPPLEMENTS_URL+'/', 'https://us.fullscript.com/s/jal-deek/shop', 'http://us.fullscript.com/s/medmethoddirect/shop', 'https://us.fullscript.com.evil.example/s/medmethoddirect/shop', 'https://us.fullscript.com/s/other/shop', 'https://other.example/', '/care-team-booking', 'tel:+18883627011', '/'])('blocks unrelated or altered destinations even when marked: %s', href => {
    expect(guard().blocked(href)).toBe(true);
  });
  it("continues allowing local redesign navigation", () => { expect(guard().blocked('/redesign/menopause',false)).toBe(false); });
  it("pins a strict two-fragment integration inverse", () => {
    expect(redesignSupplementsFixture.baseline).toBe("76fb238b17af9d8d80f6d456ff02ca7c7b915cdf");
    expect(Object.keys(redesignSupplementsFixture.files)).toEqual(["server/redesignPreview.ts"]);
    const current=readFileSync(path.join(import.meta.dirname,"redesignPreview.ts"),"utf8");
    expect(removeApprovedRedesignSupplementsIntegration("server/redesignPreview.ts",current)).not.toContain('import { applyRedesignSupplementsLink }');
    expect(() => removeApprovedRedesignSupplementsIntegration("server/redesignPreview.ts",current+'\n')).toThrow('Unrecorded');
  });
});
