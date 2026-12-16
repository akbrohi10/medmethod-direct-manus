import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import path from "node:path";
import { applyRedesignSemaglutideScience } from "./redesignGlp1Science";

const project = path.resolve(import.meta.dirname, "..");
const sourceRoot = path.join(project, "client/src/redesign/standalone/website");
const source = readFileSync(path.join(sourceRoot, "semaglutide.html"), "utf8");
const catalog = JSON.parse(readFileSync(path.join(project, "client/src/redesign/components/glp1-catalog.json"), "utf8"));
const manifest = JSON.parse(readFileSync(path.join(project, "client/src/redesign/import-manifest.json"), "utf8"));

describe("Redesign-only compounded catalog", () => {
  it("offers exactly the five requested compounded medications", () => {
    expect(Object.keys(catalog)).toEqual(["tirzepatide", "tirzepatide-drops", "semaglutide", "semaglutide-drops", "liraglutide"]);
    for (const medication of Object.values(catalog) as any[]) expect(medication.name).toContain("Compounded");
  });
  it.each([
    ["tirzepatide", "monthly", "", 14900], ["tirzepatide", "quarter", "", 29900],
    ["tirzepatide-drops", "monthly", "10ml", 14900], ["tirzepatide-drops", "monthly", "15ml", 19900],
    ["semaglutide", "monthly", "", 12900], ["semaglutide", "quarter", "", 34900],
    ["semaglutide-drops", "monthly", "15ml", 11900],
    ["liraglutide", "monthly", "5ml", 11500], ["liraglutide", "quarter", "5ml", 34500],
    ["liraglutide", "monthly", "10ml", 17000], ["liraglutide", "quarter", "10ml", 51000],
  ])("binds exact %s %s %s price", (id, plan, size, cents) => {
    expect(catalog[id].variants.filter((v: any) => v.plan === plan && v.size === size)).toHaveLength(1);
    expect(catalog[id].variants.find((v: any) => v.plan === plan && v.size === size).priceCents).toBe(cents);
  });
  it("does not add unsupported three-month drops plans", () => {
    for (const id of ["tirzepatide-drops", "semaglutide-drops"]) expect(catalog[id].variants.every((v: any) => v.plan === "monthly")).toBe(true);
  });
  it("maps the source link plans explicitly", () => {
    for (const medication of Object.values(catalog) as any[]) for (const variant of medication.variants) expect(variant.queryPlan).toBe(variant.plan === "monthly" ? "1-month" : "3-month");
  });
});

describe("Semaglutide injection science", () => {
  const output = applyRedesignSemaglutideScience(source);
  it("uses only the three requested trials in the stat cards", () => {
    expect(output).toContain("14.9%"); expect(output).toContain("2.4 mg weekly versus 2.4% on placebo"); expect(output).toContain("1,961 adults");
    expect(output).toContain("15.2%"); expect(output).toContain("2 years (104 weeks)"); expect(output).toContain("2.6% on placebo");
    expect(output).not.toContain("one-thirds");
    expect(output).toContain("about two-thirds of the weight they had lost");
    const start = output.indexOf('<section class="science">'), end = output.indexOf("</section>", start);
    const section = output.slice(start, end);
    expect(section).not.toContain("STEP 4"); expect(section).not.toContain("SELECT"); expect(section).not.toContain("7.9%"); expect(section).not.toContain("Heart Health");
  });
  it("preserves the exact existing card layout and CTA", () => {
    expect((output.match(/<article class="study">/g) || [])).toHaveLength(3);
    expect(output).toContain('<div class="study-grid">');
    const cta = source.slice(source.indexOf('<div class="mid-cta">'), source.indexOf('<div class="refs">'));
    expect(output).toContain(cta);
  });
  it("preserves all bytes outside the science section", () => {
    const before = source.indexOf('<section class="science">'), after = source.indexOf("</section>", before) + 10;
    const newBefore = output.indexOf('<section class="science">'), newAfter = output.indexOf("</section>", newBefore) + 10;
    expect(output.slice(0, newBefore)).toBe(source.slice(0, before)); expect(output.slice(newAfter)).toBe(source.slice(after));
  });
  it("includes exact references, working source links and the injection disclaimer", () => {
    for (const pmid of ["33567185", "36216945", "35441470"]) expect(output).toContain(`https://pubmed.ncbi.nlm.nih.gov/${pmid}/`);
    expect(output).toContain("These trials studied FDA-approved semaglutide injection. Compounded semaglutide was not evaluated in these trials. Individual results vary.");
    expect(output).not.toContain("Compared With Tirzepatide");
  });
  it("fails honestly if the source section contract changes", () => { expect(() => applyRedesignSemaglutideScience("<html></html>")).toThrow(); });
});

describe("Uploaded source provenance", () => {
  it.each(manifest.files.map((file: any) => [file.path, file.bytes, file.sha256] as [string, number, string]))("preserves uploaded %s", (...[file, bytes, sha]: any[]) => {
    const actual = readFileSync(path.join(sourceRoot, file)); expect(actual.length).toBe(bytes);
    expect(createHash("sha256").update(actual).digest("hex")).toBe(sha);
  });
});
