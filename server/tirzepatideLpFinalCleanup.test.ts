import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { TIRZEPATIDE_LP_PLANS } from "../shared/tirzepatideLpPlans";
import { beforeTirzepatideLpFinalCleanup, beforeTirzepatideLpFinalCleanupAsset } from "./fixtures/tirzepatideLpFinalCleanupDelta";
import { beforeTirzepatideLpDoctorReviews } from "./fixtures/tirzepatideLpDoctorReviewsDelta";

const html = beforeTirzepatideLpDoctorReviews("client/public/tirzepatide-lp.html", readFileSync(new URL("../client/public/tirzepatide-lp.html", import.meta.url), "utf8"));
const baseline = beforeTirzepatideLpFinalCleanup(html);
const hash = (s: string) => createHash("sha256").update(s).digest("hex");
const refund = "If our doctor finds tirzepatide isn't right for you, you get a full refund. Payment doesn't guarantee a prescription.";
const fragment = (s: string, start: string, end: string) => s.slice(s.indexOf(start), s.indexOf(end, s.indexOf(start)));

describe("approved Tirzepatide final cleanup", () => {
  it("reconstructs the entire exact saved reviews checkpoint", () => {
    expect(hash(baseline)).toBe("9942a05da74a144c1ac8b6d8aaa6a9cac01296fde2d78c129cb46fc33874f20a");
    expect(beforeTirzepatideLpFinalCleanup(baseline)).toBe(baseline);
  });
  it.each(["\n", "unapproved"])('rejects unknown document changes: %s', extra => expect(() => beforeTirzepatideLpFinalCleanup(html + extra)).toThrow(/Unrecognized/));
  it("rejects unlisted paths", () => expect(() => beforeTirzepatideLpFinalCleanupAsset("client/src/App.tsx", html)).toThrow(/path/));
  it.each(["[SUPPORT PHONE]", "[SUPPORT EMAIL]", "[BUSINESS ADDRESS]", "Draft —", "approval required before publishing", "Loading price"])("does not expose %s in public HTML", text => expect(html).not.toContain(text));
  it("keeps one support section, dormant until real details are supplied", () => {
    expect(html.match(/Questions\? Text or call us/g)).toHaveLength(1);
    expect(html).toContain('id="support" aria-labelledby="lpSupportHeading" data-contact-status="pending" hidden inert');
    expect(html).toContain('class="lp-footer-contact" data-contact-status="pending" hidden inert');
    expect(html).toContain('<li hidden inert><a href="#support">Contact support</a></li>');
    expect(html).not.toContain('class="lp-contact-question"');
  });
  it("keeps the unapproved doctor note hidden and inert without a draft notice", () => expect(html).toContain('data-approval="pending-medical-director" hidden inert'));
  it("includes an actual space after Doctor-led comma", () => expect(html).toContain('<strong>Doctor-led, </strong><span>100% telehealth</span>'));
  it("retains only the two approved guarantee positions", () => {
    expect(html.split(refund)).toHaveLength(3);
    const hero = fragment(html, '<section class="hero">', '<!-- Owner-approved patient reviews');
    expect(hero.indexOf('class="hero-micro lp-refund-line"')).toBeLessThan(hero.indexOf('class="btn teal hero-cta"'));
    const final = fragment(html, '<div class="final-light">', '</main>');
    expect(final.indexOf(refund)).toBeGreaterThan(final.indexOf('class="btn"'));
    expect(html).not.toContain('<p class="lp-dock-refund"');
    expect(fragment(html, '<div class="final-card">', '<div class="final-light">')).not.toContain(refund);
  });
  it.each(Object.entries(TIRZEPATIDE_LP_PLANS))("has real static fallback prices for %s", (key, plan) => {
    const labels = [...html.matchAll(new RegExp('<(?:strong|span)\\b[^>]*data-lp-price="'+key+'"[^>]*>([^<]+)', 'g'))];
    expect(labels.length).toBeGreaterThan(1);
    for (const label of labels) expect(label[1]).toBe('$'+plan.price);
    expect(html).toContain('Billed $'+plan.price+' + shipping at checkout');
  });
  it("retains server-rendered price text when the transport bundle is unavailable", () => {
    expect(html).toContain('if (plan) el.textContent = shortMoney(plan.price);');
    expect(html).toContain(': p ? "Billed " + shortMoney(p.price) + " + shipping at checkout" : el.textContent;');
  });
  it("keeps all six quiz-opening CTAs labeled consistently", () => {
    const landing = html.slice(0, html.indexOf('<div id="funnel"'));
    const matches = [...landing.matchAll(/<a class="(?:header-cta|btn[^\"]*)" href="#"[^>]*>([\s\S]*?)<\/a>/g)];
    expect(matches).toHaveLength(6);
    for (const m of matches) expect(m[1].replace(/<[^>]+>/g, '').replace(/&rarr;/g, '').trim()).toBe('See If You Qualify');
  });
  it("preserves the full patient reviews section and its existing script references", () => {
    expect(fragment(html, '<!-- Owner-approved patient reviews', '<!-- Marquee -->')).toBe(fragment(baseline, '<!-- Owner-approved patient reviews', '<!-- Marquee -->'));
    for (const name of ['patient-reviews-config.js','patient-reviews.js','patient-reviews.css']) expect(html.split('\n').find(line => line.includes('tirzepatide-lp-'+name))).toBe(baseline.split('\n').find(line => line.includes('tirzepatide-lp-'+name)));
  });
  it("preserves Part 2 order, wording, and one time estimate", () => {
    expect(html).toContain('var QUIZ = ["q-goal","q-sex","q-preg","q-bmi","q-goalweight","q-conditions","q-surgery","q-glp1","q-state","q-medchoice","q-name","q-email","q-phone","q-dob"];');
    expect(html).toContain('If our doctor recommends it, are you open to another GLP-1 option?');
    expect(html).toContain('var PHASE2_TIME = "about 5 minutes";');
    const estimates = [...html.matchAll(/<span\b[^>]*data-phase2-time[^>]*>([^<]+)<\/span>/g)];
    expect(estimates.length).toBeGreaterThan(0);
    for (const estimate of estimates) expect(estimate[1]).toBe('about 5 minutes');
  });
  it("preserves clinical screens and payload construction byte-for-byte", () => {
    expect(fragment(html, '<!-- ===== PLAN / PRE-APPROVAL ===== -->', '          <p class="fn-error"')).not.toContain('Loading price');
    const from = '        function phase1(){'; const to = '        function setBusy(b)';
    expect(fragment(html, from, to)).toBe(fragment(baseline, from, to));
    expect(fragment(html, '<section class="fn-screen" data-screen="p2-intro"', '          <p class="fn-error"')).toBe(fragment(baseline, '<section class="fn-screen" data-screen="p2-intro"', '          <p class="fn-error"'));
  });
});
