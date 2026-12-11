import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { createContext, runInContext } from "node:vm";
import { describe, expect, it } from "vitest";
import { beforeTirzepatideLpDoctorReviews } from "./fixtures/tirzepatideLpDoctorReviewsDelta";
import { beforeTirzepatideLpHeroDoctorRemoval } from "./fixtures/tirzepatideLpHeroDoctorRemovalDelta";

const read = (path: string) => readFileSync(path, "utf8");
const baseline = (path: string) => execFileSync("git", ["show", `1a608210d0416a0ed269a9ddd1b2249b2299c712:${path}`], { encoding: "utf8", maxBuffer: 8 * 1024 * 1024 });
const htmlPath = "client/public/tirzepatide-lp.html";
const html = read(htmlPath), previous = baseline(htmlPath);
const asset = (name: string) => `client/public/assets/tirzepatide-lp-${name}`;
const config = JSON.parse(read(asset("patient-reviews-config.json")));
const oldConfig = JSON.parse(baseline(asset("patient-reviews-config.json")));
const fixture = JSON.parse(read("server/fixtures/tirzepatideLpDoctorReviewsDelta.json"));
const hash = (value: string) => createHash("sha256").update(value).digest("hex");
const director = html.slice(html.indexOf('<div class="team-showcase lp-director"'), html.indexOf('          </div>\n          <div>', html.indexOf('<div class="team-showcase lp-director"')));

class Node {
  children: Node[] = [];
  attributes = new Map<string, string>();
  className = "";
  hidden = true;
  content = "";
  classList = { toggle: (cls: string, enabled: boolean) => { this.className = this.className.split(/\s+/).filter(value => value && value !== cls).concat(enabled ? [cls] : []).join(" "); } };
  setAttribute(key: string, value: string) { this.attributes.set(key, value); }
  set textContent(value: string) { this.content = value; this.children = []; }
  get textContent(): string { return this.content + this.children.map(child => child.textContent).join(""); }
  set innerHTML(_value: string) { throw Error("Unsafe HTML sink"); }
  append(...children: Node[]) {
    for (const child of children) {
      if (!child.attributes.has("data-hj-suppress") || !child.attributes.has("data-cs-mask")) throw Error("Unmasked node attached");
      this.children.push(child);
    }
  }
  replaceChildren() { this.children = []; }
}
function runtime() {
  const section = new Node(), grid = new Node();
  const doc = { getElementById: (id: string) => id === "lpPatientReviews" ? section : id === "lpPatientReviewGrid" ? grid : null, createElement: () => new Node(), createElementNS: () => new Node() };
  const window: Record<string, any> = {};
  runInContext(read(asset("patient-reviews.js")), createContext({ window }));
  return { section, grid, mount: (reviews: unknown[]) => window.MmdTirzepatideLpPatientReviews.mount(doc, { reviews }) };
}

describe("Current Tirzepatide doctor and two-review presentation", () => {
  it.each(Object.keys(fixture.assets))("round-trips only the approved exact file and rejects extra edits: %s", path => {
    const current = path === htmlPath ? beforeTirzepatideLpHeroDoctorRemoval(read(path)) : read(path), original = baseline(path);
    expect(hash(current)).toBe(fixture.assets[path].afterSHA256);
    expect(beforeTirzepatideLpDoctorReviews(path, current)).toBe(original);
    expect(beforeTirzepatideLpDoctorReviews(path, original)).toBe(original);
    expect(() => beforeTirzepatideLpDoctorReviews(path, current + "\n")).toThrow(/Unrecognized/);
    expect(() => beforeTirzepatideLpDoctorReviews(path, original + "\n")).toThrow(/Unrecognized/);
  });
  it("rejects any unapproved asset path", () => {
    expect(() => beforeTirzepatideLpDoctorReviews("client/src/App.tsx", "")).toThrow(/asset path/);
  });
  it("has the exact doctor eyebrow, headline and complete title line", () => {
    expect(director).toContain('<p class="eyebrow">Meet your medical director</p>');
    expect(director).toContain('Certified in both obesity medicine and menopause care.</h2>');
    expect(director).toContain('Dr. Al-Deek, DO · Board-Certified in Obesity Medicine (ABOM) · Menopause Society Certified Practitioner (MSCP) · 50,000+ patients seen</p>');
    expect(director.match(/class="lp-credential-badge"/g)).toHaveLength(2);
    expect(director).toContain('Menopause Society Certified Practitioner (MSCP)</span>');
    expect(director).toContain('Board-certified in Obesity Medicine (ABOM)</span>');
  });
  it("has no director or hero headshot, biography or broken badge source", () => {
    expect(director).not.toMatch(/<img|With 50,000\+ patients cared for|whole-health perspective|Co-Founder/);
    expect(html).not.toContain("Jumana");
    expect(html).not.toMatch(/Dr\. Al-Deek(?!, DO)/);
    expect(html).not.toContain('lp-director-chip');
    expect(html.match(/<img[^>]+alt="Dr\. Al-Deek, DO"/g)).toBeNull();
    expect(director).toContain('aria-labelledby="medical-director-heading"');
  });
  it("keeps Diane and Cassie records exactly unchanged and removes only Maryam", () => {
    expect(config).toEqual({ ...oldConfig, reviews: oldConfig.reviews.slice(1) });
    expect(config.reviews.map((review: any) => review.name)).toEqual(["Diane M.", "Cassie R."]);
    expect(JSON.stringify(config)).not.toMatch(/Maryam|maryam/);
  });
  it("preserves every inline script, inline style, disclaimer and legacy review slot", () => {
    for (const pattern of [/<script\b(?![^>]*\bsrc=)[^>]*>[\s\S]*?<\/script>/g, /<style\b[^>]*>[\s\S]*?<\/style>/g, /<p class="pr-disclaimer"[^>]*>[\s\S]*?<\/p>/g, /<section id="lpReviews"[\s\S]*?<\/section>/g]) {
      expect(previous.match(pattern), String(pattern)).not.toBeNull();
      expect(html.match(pattern)).toEqual(previous.match(pattern));
    }
    const marker = '<div>\n            <p class="eyebrow">How It Works';
    expect(html.indexOf(marker)).toBeGreaterThan(0);
    expect(previous.indexOf(marker)).toBeGreaterThan(0);
    const rightColumn = (source: string) => source.slice(source.indexOf(marker), source.indexOf('</section>', source.indexOf(marker)));
    expect(rightColumn(html)).toBe(rightColumn(previous));
  });
  it("renders the actual two current cards, mask-first, with the centered-count class", () => {
    const sample = runtime();
    expect(sample.mount(config.reviews)).toBe(2);
    expect(sample.grid.children).toHaveLength(2);
    expect(sample.grid.className).toContain("pr-grid-two");
    expect(sample.grid.textContent).toContain("Diane M.");
    expect(sample.grid.textContent).toContain("Cassie R.");
    expect(sample.grid.textContent).not.toContain("Maryam");
    expect(sample.section.hidden).toBe(false);
  });
  it("can later render a third valid review without the two-card class or a stale previous card", () => {
    const sample = runtime();
    sample.mount(config.reviews);
    // Historical owner-supplied third record used only in this offline test, never public config.
    expect(sample.mount(oldConfig.reviews)).toBe(3);
    expect(sample.grid.children).toHaveLength(3);
    expect(sample.grid.className).not.toContain("pr-grid-two");
    expect(sample.mount([])).toBe(0);
    expect(sample.grid.children).toHaveLength(0);
    expect(sample.section.hidden).toBe(true);
  });
  it("uses scoped desktop two-card styling, the original mobile stack and content-versioned changed files", () => {
    const css = read(asset("patient-reviews.css"));
    expect(css).toContain('.pr-grid.pr-grid-two{grid-template-columns:repeat(2,minmax(0,1fr))');
    expect(css).toContain('.pr-grid,#lpPatientReviews .pr-grid.pr-grid-two{grid-template-columns:1fr;max-width:520px;}');
    expect(read(asset("trust.css"))).toContain('#medical-director .lp-credential-badges{display:grid;grid-template-columns:repeat(2,minmax(0,1fr))');
    for (const name of ["trust.css", "patient-reviews-config.js", "patient-reviews.css", "patient-reviews.js"]) {
      expect(html).toContain(`/assets/tirzepatide-lp-${name}?v=${hash(read(asset(name))).slice(0, 8)}`);
    }
    expect(read(asset("patient-reviews-config.js"))).toContain(`patient-reviews-config.json?v=${hash(read(asset("patient-reviews-config.json"))).slice(0, 8)}`);
  });
});
