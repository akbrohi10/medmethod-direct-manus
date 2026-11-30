import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { createRequire } from "node:module";
import { transformSync } from "esbuild";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeMasterclass3Split } from "./masterclass3SplitBaseline";
import { beforeMasterclass4Subhead } from "./masterclass4SubheadBaseline";

const root = new URL("../", import.meta.url);
const read = (p: string) => beforeMasterclass4Subhead(p, beforeMasterclass3Split(p, readFileSync(new URL(p, root), "utf8")));
// Keep all original copy/media assertions frozen through the approved brand delta lens.
// The companion brand-pass suite checks current CSS, native loop and exact full-file inverse.
const brandChanges: { old: string; new: string }[] = JSON.parse(read("server/fixtures/masterclass4/brand-deltas.json"));
let page = read("client/src/pages/Masterclass4.tsx");
expect(brandChanges).toHaveLength(7);
for (const change of [...brandChanges].reverse()) {
  expect(page.split(change.new)).toHaveLength(2);
  page = page.replace(change.new, change.old);
}
expect(page).toBe(execFileSync("git", ["show", "ea37efab:client/src/pages/Masterclass4.tsx"], { cwd: root, encoding: "utf8" }));
const source = read("client/src/pages/Masterclass3.tsx");
const changes: { old: string; new: string }[] = JSON.parse(read("server/fixtures/masterclass4/copy-deltas.json"));
const hashes: Record<string, string> = JSON.parse(read("server/fixtures/masterclass4/protected-hashes.json"));
const slice = (s: string, a: string, b: string) => {
  const start = s.indexOf(a);
  const end = s.indexOf(b, start + a.length);
  expect(start).toBeGreaterThanOrEqual(0);
  expect(end).toBeGreaterThan(start);
  return s.slice(start, end);
};
const pricing = (s: string) => slice(s, "function PricingDetails()", "export default function");
const benefits = [
  ["Sleep Through the Night Again", "No more 3 AM wake-ups drenched in sweat — deeper, steadier sleep."],
  ["Fewer Hot Flashes & Night Sweats", "The sudden heat waves that hijack your day can calm down."],
  ["A Steadier Mood", "Less anxiety, less irritability, fewer tears out of nowhere."],
  ["Energy & Focus Back", "Brain fog lifts — think clearly and get through the day without crashing."],
  ["Your Libido & Comfort Return", "Feel like yourself again in your own body — and in your relationship."],
  ["A Body That Responds Again", "When hormones are balanced, the effort you put in starts working again."],
];
const summary = "These symptoms don't just resolve on their own for most women — and the years around menopause are when hormone therapy tends to help most. You don't have to white-knuckle through it. Dr. Al-Deek prescribes hormone therapy and adjusts it with you over time, so your plan fits your body — not a template.";

function renderPricing(s: string) {
  const compiled = transformSync(pricing(s) + "\nmodule.exports = PricingDetails;", { loader: "tsx", format: "cjs", jsx: "automatic" }).code;
  const module: { exports: any } = { exports: {} };
  const wrapper = ({ children, ...props }: any) => React.createElement("div", props, children);
  new Function("require", "module", "Accordion", "AccordionItem", "AccordionTrigger", "AccordionContent", "Video", compiled)(createRequire(import.meta.url), module, wrapper, wrapper, wrapper, wrapper, () => null);
  return renderToStaticMarkup(React.createElement(module.exports));
}

describe("Masterclass4 — actual V3 copy plus only six approved changes", () => {
  it("reconstructs the entire actual source with the recorded exact deltas", () => {
    let inverse = page;
    for (const change of [...changes].reverse()) {
      expect(inverse.split(change.new)).toHaveLength(2);
      inverse = inverse.replace(change.new, change.old);
    }
    expect(inverse).toBe(source);
    expect(changes).toHaveLength(17);
  });

  for (const [path, expected] of Object.entries(hashes)) {
    it(`leaves ${path} byte-identical to the approved baseline`, () => {
      expect(createHash("sha256").update(read(path)).digest("hex")).toBe(expected);
    });
  }

  it("adds only the lazy import, route and source-equivalent overlay exclusion", () => {
    let app = read("client/src/App.tsx");
    for (const line of [
      'const Masterclass4 = lazy(() => import("@/pages/Masterclass4"));\n',
      '        <Route path="/masterclass4" component={Masterclass4} />\n',
      '  if (location === "/masterclass4") return null;\n',
    ]) {
      expect(app.split(line)).toHaveLength(2);
      app = app.replace(line, "");
    }
    expect(app).toBe(execFileSync("git", ["show", "a693251e:client/src/App.tsx"], { cwd: root, encoding: "utf8" }));
  });

  it("retains the exact hero copy, fonts, colors, arrow and outer video frame", () => {
    expect(slice(page, "        <section data-masterclass-video-first-hero", "        <section ref={videoRef}")).toBe(slice(source, "        <section data-masterclass-video-first-hero", "        <section ref={videoRef}"));
    expect(slice(page, "        <section ref={videoRef}", "            <video")).toBe(slice(source, "        <section ref={videoRef}", "            <iframe"));
    expect(slice(page, "      <style>{`", "      <article")).toBe(slice(source, "      <style>{`", "      <article"));
  });

  it("uses the hosted original video with all requested native settings and no hotlink", () => {
    const hero = slice(page, "            <video", "          </div>");
    expect(hero).toContain("src={HERO_VIDEO_URL}");
    for (const prop of ["autoPlay", "muted", "playsInline", "controls", "loop={false}", 'preload="auto"', "object-contain"]) expect(hero).toContain(prop);
    expect(page).toContain('const HERO_VIDEO_URL = "/manus-storage/public/dr-al-deek-hero-wide_a37482b2.mp4";');
    expect(page).not.toMatch(/muse\.ai|video3-web|new api\.Player|loadMasterclass3YouTubeAPI|createMasterclass3VideoTracker/);
    expect(page.match(/<video\b/g)).toHaveLength(1);
  });

  it("changes only the hero source from the saved V4 checkpoint, preserving every other byte", () => {
    const oldURL = "/manus-storage/public/dr-al-deek-hero_f3d8fec2.mp4";
    const newURL = "/manus-storage/public/dr-al-deek-hero-wide_a37482b2.mp4";
    const baseline = (path: string) => execFileSync("git", ["show", `d898dd8f:${path}`], { cwd: root, encoding: "utf8" });
    expect(page.split(newURL)).toHaveLength(2);
    expect(page).not.toContain(oldURL);
    expect(page.replace(newURL, oldURL)).toBe(baseline("client/src/pages/Masterclass4.tsx"));
    expect(read("server/fixtures/masterclass4/copy-deltas.json").replace(newURL, oldURL)).toBe(baseline("server/fixtures/masterclass4/copy-deltas.json"));
    for (const path of ["client/src/lib/masterclass4VideoTracking.ts", "client/src/App.tsx"]) expect(read(path)).toBe(baseline(path));
  });

  it("keeps the primary first and filled, with the exact new label and destination", () => {
    const booking = slice(page, "        <section data-masterclass-video-first-booking", "        <section data-masterclass3-pricing");
    expect(booking).toContain('href="https://medmethoddirect.com/care-team-booking" data-masterclass3-primary-cta');
    expect(booking).toContain("BOOK YOUR FREE DISCOVERY CALL");
    expect(booking).toContain("bg-gradient-to-r from-[#e8339e] to-[#7a1e7e]");
    expect(booking.indexOf("data-masterclass3-primary-cta")).toBeLessThan(booking.indexOf("data-masterclass3-secondary-cta"));
    expect(booking).toBe(slice(source, "        <section data-masterclass-video-first-booking", "        <section data-masterclass3-pricing").replace('href="/care-team-booking" data-masterclass3-primary-cta', 'href="https://medmethoddirect.com/care-team-booking" data-masterclass3-primary-cta').replace("Book Your Free 15-Minute Discovery Call", "BOOK YOUR FREE DISCOVERY CALL"));
  });

  it("preserves the $199 secondary button, exact subtext, modal and all other button actions", () => {
    expect(page).toContain('data-masterclass3-secondary-cta onClick={() => setConsultationOpen(true)}');
    expect(page).toContain("Book Your 45-Minute Visit with Dr. Al-Deek — $199");
    expect(page).toContain("first visit $199, up to 45 minutes — $50 deposit today, remaining $149 due on the day of your visit.");
    expect(slice(page, "          <div className=\"mt-7 flex justify-center", "        <section data-masterclass-video-first-bio")).toBe(slice(source, "          <div className=\"mt-7 flex justify-center", "        <section data-masterclass-video-first-bio"));
    expect(page).toContain('<LpConsultationModal2 open={consultationOpen} onClose={() => setConsultationOpen(false)} landingPage="/masterclass" startAtPayment />');
    expect(page).not.toContain("/book-a-visit");
  });

  it("preserves the entire pricing dropdown as exact source and rendered markup", () => {
    expect(pricing(page)).toBe(pricing(source));
    expect(renderPricing(page)).toBe(renderPricing(source));
    expect(page.match(/<PricingDetails \/>/g)).toHaveLength(1);
    expect(page.match(/See Full Pricing Details/g)).toHaveLength(1);
  });

  it("uses every exact benefits title/body in order and the exact paragraph", () => {
    const list = slice(page, "const learningChecklist = [", "const FEATURED_OUTLETS");
    expect(list.match(/title:/g)).toHaveLength(6);
    let previous = -1;
    for (const [title, body] of benefits) {
      const at = list.indexOf(`title: "${title}"`);
      expect(at).toBeGreaterThan(previous);
      expect(list).toContain(`body: "${body}"`);
      previous = at;
    }
    expect(page).toContain("WHY WOMEN START HORMONE THERAPY");
    expect(page).toContain("Feel Like Yourself Again.");
    expect(page.split(summary)).toHaveLength(2);
    expect(page).not.toMatch(/Because You Deserve to Know\.|What You Will Learn in the Above Video|Why You Can’t Lose Weight Like You Used To/);
    expect(slice(page, "              <ul data-webinar2-learning-checklist", "              </ul>")).toBe(slice(source, "              <ul data-webinar2-learning-checklist", "              </ul>"));
  });

  it("adds a mobile-only fixed bar with safe-area clearance and the exact link", () => {
    const bar = slice(page, "      <aside data-masterclass4-mobile-booking", "      <LpConsultationModal2");
    expect(bar).toContain("fixed inset-x-0 bottom-0 z-40");
    expect(bar).toContain("md:hidden");
    expect(bar).toContain('href="https://medmethoddirect.com/care-team-booking"');
    expect(bar).toContain("BOOK YOUR FREE DISCOVERY CALL");
    expect(bar).toContain('paddingBottom: "calc(12px + env(safe-area-inset-bottom))"');
    expect(page).toContain("pb-[calc(96px+env(safe-area-inset-bottom))]");
    expect(page).toContain("md:pb-0");
  });

  it("adds a standard non-autoplay full masterclass after bio and immediately before footer", () => {
    const section = slice(page, "        <section data-masterclass4-full-masterclass", "        <footer");
    expect(section).toContain("WANT THE FULL STORY?");
    expect(section).toContain("Watch the Full Masterclass");
    expect(section).toContain("https://www.youtube-nocookie.com/embed/${MASTERCLASS_YOUTUBE_ID}?rel=0&playsinline=1");
    expect(section).not.toMatch(/autoplay|enablejsapi|origin=/i);
    expect(page).toContain('const MASTERCLASS_YOUTUBE_ID = "UNYMLkd61z8";');
    expect(page.match(/<iframe\b/g)).toHaveLength(1);
    expect(page).toContain('<Masterclass3FullBio onBookVisit={() => setConsultationOpen(true)} />\n        <section data-masterclass4-full-masterclass');
    expect(section.endsWith("        </section>\n")).toBe(true);
    expect(page).not.toMatch(/data-masterclass4-faq|Frequently Asked Questions/);
  });

  it("preserves credentials, family photo, featured strip, full bio and footer", () => {
    expect(slice(page, "        <section data-masterclass-video-first-bio", "        <section data-masterclass4-full-masterclass")).toBe(slice(source, "        <section data-masterclass-video-first-bio", "        <footer"));
    expect(slice(page, "        <footer", "      </article>")).toBe(slice(source, "        <footer", "      </article>"));
  });

  it("binds only the requested native video events to a pageview-lifetime tracker", () => {
    expect(page).toContain("useRef<ReturnType<typeof createMasterclass4VideoTracker> | null>(null)");
    expect(page).toContain("if (!trackerRef.current) trackerRef.current = createMasterclass4VideoTracker();");
    expect(page).toContain("onPlay={() => trackerRef.current?.onPlay()}");
    expect(page).toContain("onTimeUpdate={(event) => trackerRef.current?.onTimeUpdate(event.currentTarget)}");
    expect(page).toContain("onEnded={(event) => trackerRef.current?.onEnded(event.currentTarget)}");
    expect(page).not.toMatch(/fbq\(|hj\(|gtag\(|createElement\(["']script|fetch\(/);
    expect(page.match(/https:\/\/medmethoddirect.com\/masterclass4/g)).toHaveLength(2);
  });
});
