import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import postcss from "postcss";
import { beforeMasterclass3Split } from "./masterclass3SplitBaseline";
import { beforeMasterclass4Subhead } from "./masterclass4SubheadBaseline";

const root = new URL("../", import.meta.url);
const read = (path: string) => beforeMasterclass4Subhead(path, beforeMasterclass3Split(path, readFileSync(new URL(path, root), "utf8")));
const baseline = (path: string) => execFileSync("git", ["show", `ea37efab:${path}`], { cwd: root, encoding: "utf8" });
const path = "client/src/pages/Masterclass4.tsx";
const page = read(path);
const deltas: { old: string; new: string }[] = JSON.parse(read("server/fixtures/masterclass4/brand-deltas.json"));
const gradient = "linear-gradient(to right, #E2388E 0%, #7A1E7E 100%)";
const cssDelta = () => deltas.find(delta => delta.old === '      `}</style>')!;

// Frozen historical page assertions use this exact inverse, not looser comparisons.
describe("Masterclass4 approved brand pass only", () => {
  it("reverses exactly seven recorded edits to the full saved landscape page", () => {
    expect(deltas).toHaveLength(7);
    let inverse = page;
    for (const delta of [...deltas].reverse()) {
      expect(inverse.split(delta.new)).toHaveLength(2);
      inverse = inverse.replace(delta.new, delta.old);
    }
    expect(inverse).toBe(baseline(path));
  });

  it("leaves the tracker, V3, shared bio, modal, app routing and global styles byte-identical", () => {
    for (const protectedPath of [
      "client/src/lib/masterclass4VideoTracking.ts",
      "client/src/lib/masterclass3VideoTracking.ts",
      "client/src/pages/Masterclass3.tsx",
      "client/src/components/masterclass3/Masterclass3FullBio.tsx",
      "client/src/components/masterclass3/Masterclass3Credentials.tsx",
      "client/src/components/home1/LpConsultationModal2.tsx",
      "client/src/App.tsx", "client/src/index.css", "client/index.html",
      "server/fixtures/masterclass4/copy-deltas.json", "server/fixtures/masterclass4/protected-hashes.json",
    ]) expect(read(protectedPath)).toBe(baseline(protectedPath));
  });

  it("adds only V4 descendant color/background declarations, never typography or geometry", () => {
    const css = cssDelta().new.replace(cssDelta().old, "");
    const parsed = postcss.parse(css);
    parsed.walkRules(rule => {
      for (const selector of rule.selectors) expect(selector.trim()).toMatch(/^\[data-masterclass4\] /);
    });
    parsed.walkDecls(declaration => {
      expect(["background", "background-image", "color", "background-clip", "-webkit-background-clip", "-webkit-text-fill-color", "border-color"]).toContain(declaration.prop);
    });
    expect(css).not.toMatch(/!important|font-|padding|margin|width|height|position|display|line-height|letter-spacing/);
  });

  it("uses exact left-to-right brand gradient text for only the three approved headlines", () => {
    const parsed = postcss.parse(cssDelta().new.replace(cssDelta().old, ""));
    const textRules: string[] = [];
    parsed.walkRules(rule => {
      if (rule.nodes.some(node => node.type === "decl" && node.prop === "background-clip" && node.value === "text")) {
        textRules.push(...rule.selectors);
        expect(rule.toString()).toContain(`background-image: ${gradient}`);
        expect(rule.toString()).toContain("color: transparent");
        expect(rule.toString()).toContain("-webkit-text-fill-color: transparent");
      }
    });
    expect(textRules).toEqual([
      "[data-masterclass4] [data-masterclass-video-first-hero] h1",
      "[data-masterclass4] [data-webinar2-learning] h2",
      "[data-masterclass4] [data-masterclass4-full-masterclass] h2",
    ]);
  });

  it("uses the same gradient and white checks/text for the three discovery controls and six badges", () => {
    const css = cssDelta().new;
    expect(css).toContain(`[data-masterclass4] [data-masterclass3-primary-cta],\n        [data-masterclass4] [data-masterclass3-bio-discovery-cta],\n        [data-masterclass4] [data-masterclass4-mobile-booking] a,\n        [data-masterclass4] [data-webinar2-learning-check] {\n          background-image: ${gradient};\n          color: #FFFFFF;`);
    expect(css).not.toContain("data-masterclass-watch-button");
    expect(page).toContain('<Check className="h-5 w-5 stroke-[3] sm:h-6 sm:w-6" />');
  });

  it("uses Deep Purple for visit outlines/text and narrow eyebrow selectors without recoloring price paragraphs", () => {
    const css = cssDelta().new;
    expect(css).toContain("[data-masterclass4] [data-masterclass3-secondary-cta],\n        [data-masterclass4] [data-masterclass3-bio-visit-cta] {\n          border-color: #7A1E7E;\n          color: #7A1E7E;");
    expect(css).toContain("[data-webinar2-learning] > div > p:first-child");
    expect(css).toContain("[data-masterclass4-full-masterclass] > div > p:first-child");
    expect(css).toContain("[data-masterclass-video-first-pricing-details] > div.mt-7 > p:first-child");
    expect(css).not.toContain("[data-masterclass-video-first-pricing-details] > div > p:first-child");
  });

  it("shares one continuous vertical light-pink-to-white wash without altering section classes", () => {
    expect(page).toContain('<div data-masterclass4-hero-wash>\n        <section data-masterclass-video-first-hero');
    expect(cssDelta().new).toContain("background: linear-gradient(to bottom, #FDF2F8 0%, #FFFFFF 100%)");
    expect(cssDelta().new).toContain("[data-masterclass4] [data-masterclass-video-first-hero],\n        [data-masterclass4] [data-masterclass-video-first-player] {\n          background: transparent;");
    const classes = (source: string) => [...source.matchAll(/className=("[^"]*"|\{`[^`]*`\})/g)].map(match => match[0]);
    expect(classes(page)).toEqual(classes(baseline(path)));
  });

  it("keeps the landscape source, player controls and original tracker callbacks while bridging native looping", () => {
    expect(page).toContain('const HERO_VIDEO_URL = "/manus-storage/public/dr-al-deek-hero-wide_a37482b2.mp4";');
    const video = page.slice(page.indexOf("            <video"), page.indexOf("            />", page.indexOf("            <video")));
    for (const setting of ["autoPlay", "muted", "playsInline", "controls", "\n              loop\n", "object-contain"]) expect(video).toContain(setting);
    expect(video).not.toContain("loop={false}");
    expect(video).toContain("onPlay={() => trackerRef.current?.onPlay()}");
    expect(video).toContain("trackerRef.current?.onTimeUpdate(event.currentTarget);");
    expect(video).toContain("loopCompletionRef.current?.onTimeUpdate(event.currentTarget);");
    expect(video).toContain("onSeeked={(event) => loopCompletionRef.current?.onSeeked(event.currentTarget)}");
    expect(video).toContain("onEnded={(event) => trackerRef.current?.onEnded(event.currentTarget)}");
    expect(page).toContain("createMasterclass4LoopCompletion((media) => trackerRef.current?.onEnded(media))");
  });
});
