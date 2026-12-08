import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { createContext, runInContext } from "node:vm";
import { describe, expect, it, vi } from "vitest";
import { beforeTirzepatideLpPhase1Ux } from "./fixtures/tirzepatideLpPhase1UxDelta";

const html = readFileSync(resolve(import.meta.dirname, "../client/public/tirzepatide-lp.html"), "utf8");
const scripts = [...html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/g)].map(x => x[1]);
const flowScript = scripts.find(x => x.includes("function phase1AutoChoice"))!;
const helpers = flowScript.slice(flowScript.indexOf("        function phase1AutoChoice"), flowScript.indexOf('        document.querySelectorAll(".fn-opts")', flowScript.indexOf("        function phase1AutoChoice")));
const quiz = JSON.parse(flowScript.match(/var QUIZ = (\[[^;]+\]);/)![1]);
function harness(reduce = false) {
  const attrs = new Set<string>();
  const timers = new Map<number, () => void>();
  let nextTimer = 0;
  const advance = vi.fn();
  const animation: { cancel: ReturnType<typeof vi.fn>; onfinish?: () => void } = { cancel: vi.fn() };
  const animate = vi.fn((_frames: Array<{ opacity: number; transform: string }>, _options: { duration: number; easing: string }) => animation);
  const overlay = { hidden: false, setAttribute: (key: string) => attrs.add(key), removeAttribute: (key: string) => attrs.delete(key) };
  const context = createContext({
    S: { surgery: "" }, QUIZ: quiz, flow: quiz, idx: 0,
    autoTimer: null, phase1Animation: null, phase1Direction: 1, phase1NavigationUntil: 0, performance: { now: () => 1000 },
    overlay, screens: Object.fromEntries(quiz.map((id: string) => [id, { animate }])),
    window: { matchMedia: vi.fn(() => ({ matches: reduce })) }, advance,
    setTimeout: vi.fn((fn: () => void, ms: number) => { expect(ms).toBe(300); timers.set(++nextTimer, fn); return nextTimer; }),
    clearTimeout: vi.fn((id: number) => timers.delete(id)),
  });
  runInContext(helpers, context);
  const call = (s: string) => runInContext(s, context);
  const tick = () => { for (const [key, fn] of [...timers]) { timers.delete(key); fn(); } };
  return { context, attrs, timers, advance, animation, animate, overlay, call, tick };
}

describe("Tirzepatide LP Phase 1 UX", () => {
  it("exactly reverses only this approved delta for earlier frozen assertions", () => {
    const original = beforeTirzepatideLpPhase1Ux(html);
    expect(original).not.toContain("function phase1AutoChoice");
    expect(original).toContain('"q-state","q-name","q-email","q-phone","q-dob","q-medchoice"');
    expect(beforeTirzepatideLpPhase1Ux(original)).toBe(original);
  });
  it("rejects unrelated changes rather than broadly normalizing historical sources", () => {
    expect(() => beforeTirzepatideLpPhase1Ux(html + "\n")).toThrow("Unrecognized");
    expect(() => beforeTirzepatideLpPhase1Ux(html.replace("<title>", "<title>Unrelated"))).toThrow("Unrecognized");
  });
  it.each(["q-goal", "q-sex", "q-preg", "q-glp1", "q-state", "q-medchoice"])("hides manual Continue on single-choice %s", id => {
    expect(harness().call(`phase1AutoChoice(${JSON.stringify(id)})`)).toBe(true);
  });
  it.each(["q-bmi", "q-goalweight", "q-conditions", "q-dob", "q-name", "q-email", "q-phone", "p2-gastro", "v-plan", "v-checkout"])("keeps manual navigation on %s", id => {
    expect(harness().call(`phase1AutoChoice(${JSON.stringify(id)})`)).toBe(false);
  });
  it("keeps manual double-tap protection active without animation and on arrival at plan", () => {
    const h = harness(true); h.call("phase1NavigationUntil=1300");
    expect(h.call("phase1TransitionRunning()")).toBe(true);
    h.call('idx=13;phase1NavigationUntil=999'); expect(h.call("phase1TransitionRunning()")).toBe(false);
    expect(flowScript).toContain('if (QUIZ.indexOf(id) > -1) phase1NavigationUntil = performance.now() + 300;');
  });
  it("renders re-tappable state cards with initial dual masks before insertion", () => {
    expect(flowScript).toContain('$("fState").dispatchEvent(new Event("change"));');
    expect(flowScript).toContain('button.setAttribute("data-hj-suppress", ""); button.setAttribute("data-cs-mask", "");');
    expect(flowScript.indexOf('button.setAttribute("data-hj-suppress", "");')).toBeLessThan(flowScript.indexOf('stateChoices.appendChild(button)'));
  });
  it("keeps surgery details manual only when the existing Yes branch reveals text", () => {
    const h = harness();
    expect(h.call('phase1AutoChoice("q-surgery")')).toBe(true);
    h.call('S.surgery="Yes"');
    expect(h.call('phase1AutoChoice("q-surgery")')).toBe(false);
    h.call('S.surgery="No"');
    expect(h.call('phase1AutoChoice("q-surgery")')).toBe(true);
    expect(flowScript).toContain('if (S.surgery === "Yes" && !val("fSurgDetails"))');
  });
  it("holds the selected state for 300ms and unlocks before calling original advance once", () => {
    const h = harness();h.call("schedulePhase1Advance()");
    expect(h.advance).not.toHaveBeenCalled();expect(h.call("phase1TransitionRunning()")).toBe(true);
    expect(h.attrs.has("data-phase1-transition")).toBe(true);
    h.tick();expect(h.advance).toHaveBeenCalledOnce();expect(h.call("phase1TransitionRunning()")).toBe(false);
    h.tick();expect(h.advance).toHaveBeenCalledOnce();
  });
  it.each(["back", "close", "new-screen"])("cancels pending advancement when %s interrupts", () => {
    const h = harness();h.call("schedulePhase1Advance();cancelPhase1Transition()");h.tick();
    expect(h.advance).not.toHaveBeenCalled();expect(h.timers.size).toBe(0);
    expect(h.attrs.has("data-phase1-transition")).toBe(false);
  });
  it("does not advance a hidden or different screen if a stale timer fires", () => {
    const h = harness();h.call("schedulePhase1Advance();idx=1");h.tick();expect(h.advance).not.toHaveBeenCalled();
    h.call("schedulePhase1Advance()");h.overlay.hidden=true;h.tick();expect(h.advance).not.toHaveBeenCalled();
  });
  it("locks the slide/fade for 180ms and clears only its own completed animation", () => {
    const h = harness();h.call('animatePhase1("q-goal")');
    expect(h.call("phase1TransitionRunning()")).toBe(true);
    expect(h.animate).toHaveBeenCalledWith([{ opacity: 0, transform: "translateX(12px)" }, { opacity: 1, transform: "translateX(0)" }], { duration: 180, easing: "cubic-bezier(0.23, 1, 0.32, 1)" });
    h.animation.onfinish!();expect(h.call("phase1TransitionRunning()")).toBe(false);
  });
  it("uses the opposite slide direction for Back", () => {
    const h = harness();h.call('phase1Direction=-1;animatePhase1("q-goal")');
    expect(h.animate.mock.calls[0][0][0].transform).toBe("translateX(-12px)");
  });
  it("cancels incoming animation as well as the answer timer", () => {
    const h = harness();h.call('animatePhase1("q-goal");cancelPhase1Transition()');
    expect(h.animation.cancel).toHaveBeenCalledOnce();expect(h.call("phase1TransitionRunning()")).toBe(false);
  });
  it("has no question animation for reduced motion, Phase 2, checkout, or closed overlay", () => {
    const reduced = harness(true);reduced.call('animatePhase1("q-goal")');expect(reduced.animate).not.toHaveBeenCalled();
    const h = harness();h.call('animatePhase1("p2-gastro");animatePhase1("v-checkout")');h.overlay.hidden=true;h.call('animatePhase1("q-goal")');
    expect(h.animate).not.toHaveBeenCalled();
    expect(html).toContain('@media(prefers-reduced-motion:reduce)');
    expect(html).toContain('#funnel[data-phase1] .fn-progress-bar,#funnel[data-phase1] .fn-opt{transition:none;}');
  });
  it("puts unchanged contact questions last without altering the fixed neutral screen mapping", () => {
    expect(quiz.slice(-4)).toEqual(["q-name", "q-email", "q-phone", "q-dob"]);
    expect(quiz.indexOf("q-state")).toBe(8);
    expect(quiz[9]).toBe("q-medchoice");
    expect(new Set(quiz).size).toBe(14);
    const neutral = readFileSync(resolve(import.meta.dirname, "../client/public/assets/tirzepatide-lp-neutral-events.js"), "utf8");
    expect(neutral).toContain('"q-state", "q-name", "q-email", "q-phone", "q-dob", "q-medchoice"');
    expect(flowScript).toContain('if (!overlay.hidden && neutralEvents) neutralEvents.screen(id);');
    expect(flowScript).toContain('if (idx === 0) { emitNeutral("form_back"); closeFunnel(); return; }');
  });
  it("limits the requested reassurance and decorative goal icons to Phase 1", () => {
    expect(html.match(/Your information is private and protected under HIPAA\./g)).toHaveLength(3);
    const markup = html.slice(html.indexOf('data-screen="q-goal"'), html.indexOf('data-screen="q-sex"'));
    expect(markup.match(/class="fn-goal-icon" aria-hidden="true" data-hj-suppress data-cs-mask/g)).toHaveLength(5);
    expect(html.match(/class="fn-goal-icon"/g)).toHaveLength(5);
  });
  it("guards extra taps, Enter repeats and composition without adding analytics payloads", () => {
    expect(flowScript).toContain('(isPhase1 && phase1TransitionRunning())');
    expect(flowScript).toContain('if(paymentBusy || phase1TransitionRunning()) return;');
    expect(flowScript).toContain('e.isComposing || e.repeat');
    expect(flowScript).toContain('if (!phase1AutoChoice(flow[idx])) advance();');
    expect(flowScript).toContain('if (isPhase1) contBtn.hidden = phase1AutoChoice(flow[idx]);');
    expect(flowScript).toContain('if (id === "q-preg") return S.sex === "Male";');
    expect(flowScript).not.toMatch(/fbq\(|identify\(|localStorage\.setItem/);
  });
});
