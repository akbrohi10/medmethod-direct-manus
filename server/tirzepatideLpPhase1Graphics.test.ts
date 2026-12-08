import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { createContext, runInContext } from "node:vm";
import { describe, expect, it, vi } from "vitest";
import { beforeTirzepatideLpPhase1Graphics } from "./fixtures/tirzepatideLpPhase1GraphicsDelta";
import { beforeTirzepatideLpNetvalve } from "./fixtures/tirzepatideLpNetvalveDelta";
import { beforeTirzepatideLpFunnelFixesAsset } from "./fixtures/tirzepatideLpFunnelFixesDelta";

// Inspect scripts / small target fragments only: the page contains large embedded images.
const publicDir = resolve(import.meta.dirname, "../client/public");
const currentHtml = readFileSync(resolve(publicDir, "tirzepatide-lp.html"), "utf8");
const html = beforeTirzepatideLpNetvalve(currentHtml);
const currentGraphics = readFileSync(resolve(publicDir, "assets/tirzepatide-lp-phase1-graphics.js"), "utf8");
const graphics = beforeTirzepatideLpFunnelFixesAsset("client/public/assets/tirzepatide-lp-phase1-graphics.js", currentGraphics);
const css = readFileSync(resolve(publicDir, "assets/tirzepatide-lp-phase1-graphics.css"), "utf8");
const baseline = beforeTirzepatideLpPhase1Graphics(html);
const scripts = (source: string) => [...source.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/g)].map(match => match[1]);
const flowScript = scripts(html).find(source => source.includes("function phase1AutoChoice"))!;
const originalFlow = scripts(baseline).find(source => source.includes("function phase1AutoChoice"))!;
const hash = (source: string) => createHash("sha256").update(source).digest("hex");
const quiz = JSON.parse(flowScript.match(/var QUIZ = (\[[^;]+\]);/)![1]) as string[];

// These are declaration extracts, not production numeric hooks or reimplementations.
function declaration(source: string, name: string, indent = "        ") {
  const start = new RegExp(`^${indent}function ${name}\\([^\\n]*`, "m").exec(source);
  if (!start) throw new Error(`Missing declaration: ${name}`);
  const firstLine = start[0];
  if (/\}\s*$/.test(firstLine)) return firstLine.trim();
  const tail = source.slice(start.index);
  const end = new RegExp(`^${indent}\\}`, "m").exec(tail);
  if (!end) throw new Error(`Missing declaration end: ${name}`);
  return tail.slice(0, end.index + end[0].length).trim();
}
function element(source: string, id: string) {
  const opening = new RegExp(`<([a-z][\\w-]*)\\b[^>]*\\bid="${id}"[^>]*>`, "i").exec(source);
  if (!opening) throw new Error(`Missing element: ${id}`);
  const tail = source.slice(opening.index);
  const tags = new RegExp(`<(/?)${opening[1]}\\b[^>]*>`, "gi");
  let depth = 0;
  for (const tag of tail.matchAll(tags)) {
    depth += tag[1] ? -1 : 1;
    if (!depth) return tail.slice(0, tag.index! + tag[0].length);
  }
  throw new Error(`Unclosed element: ${id}`);
}
const section = (source: string, id: string) => source.match(new RegExp(`<section\\b[^>]*data-screen="${id}"[\\s\\S]*?</section>`))![0];
const graphicMarkup = [element(html, "fnComparisonGraphic"), element(html, "fnBmiGraphic"), section(html, "q-projection")];
function expectMasks(markup: string) {
  const tags = [...markup.matchAll(/<[a-z][^>]*>/gi)].map(match => match[0]);
  expect(tags.length).toBeGreaterThan(0);
  for (const tag of tags) {
    expect(tag, tag).toMatch(/\bdata-hj-suppress(?:\s|=|\/?>)/);
    expect(tag, tag).toMatch(/\bdata-cs-mask(?:\s|=|\/?>)/);
  }
}
function mathHarness(values: Record<string, string> = {}) {
  const inputs = { fFt: "5", fIn: "6", fWt: "200", ...values };
  const context = createContext({ $: (id: keyof typeof inputs) => ({ value: inputs[id] }) });
  runInContext(["input", "format", "measurements", "projection"].map(name => declaration(graphics, name, "  ")).join("\n"), context);
  return { inputs, call: (expression: string) => runInContext(expression, context) };
}

class NodeStub {
  value = "";
  textContent = "";
  innerHTML = "";
  hidden = false;
  style: Record<string, string> = {};
  attrs = new Map<string, string>();
  listeners = new Map<string, Array<() => void>>();
  animate = vi.fn(() => ({ cancel: vi.fn() }));
  setAttribute(name: string, value: string) { this.attrs.set(name, value); }
  getAttribute(name: string) { return this.attrs.get(name) ?? null; }
  hasAttribute(name: string) { return this.attrs.has(name); }
  addEventListener(name: string, callback: () => void) {
    this.listeners.set(name, [...(this.listeners.get(name) || []), callback]);
  }
  fire(name: string) { this.listeners.get(name)?.forEach(callback => callback()); }
  querySelector() { return null; }
  querySelectorAll() { return [] as NodeStub[]; }
}
function graphicsHarness(reduced = true, observe = false, source = graphics, markup = graphicMarkup,
  values: Record<string, string> = {}) {
  const nodes = new Map<string, NodeStub>();
  const get = (id: string) => {
    if (!nodes.has(id)) nodes.set(id, new NodeStub());
    return nodes.get(id)!;
  };
  for (const fragment of markup) {
    for (const match of fragment.matchAll(/<[a-z][^>]*\bid="([^"]+)"[^>]*>/gi)) {
      const node = get(match[1]);
      node.hidden = /\shidden(?:\s|>)/.test(match[0]);
      for (const attr of match[0].matchAll(/\b(data-hj-suppress|data-cs-mask)\b/g)) node.setAttribute(attr[1], "");
    }
  }
  Object.entries({ fFt: "5", fIn: "6", fWt: "200", fGoalWt: "160", ...values }).forEach(([id, value]) => { get(id).value = value; });
  const buttons = [0, 13, 26].map(week => {
    const button = new NodeStub();
    button.setAttribute("data-projection-weeks", String(week));
    return button;
  });
  const motion = { matches: reduced, addEventListener: vi.fn() };
  let onIntersection: ((entries: Array<{ target: NodeStub; isIntersecting: boolean }>) => void) | undefined;
  const observer = { observe: vi.fn() };
  const raf = vi.fn(() => 1), cancelRaf = vi.fn();
  const window: Record<string, any> = {
    matchMedia: vi.fn(() => motion), requestAnimationFrame: raf, cancelAnimationFrame: cancelRaf,
  };
  if (observe) window.IntersectionObserver = class {
    constructor(callback: typeof onIntersection) { onIntersection = callback; }
    observe = observer.observe;
  };
  const context = createContext({ window, document: { getElementById: get, querySelectorAll: () => buttons } });
  runInContext(source, context);
  const show = (id: string) => window.MmdTirzepatideLpPhase1Graphics.show(id);
  const click = (week: number) => buttons.find(button => Number(button.getAttribute("data-projection-weeks")) === week)!.fire("click");
  return { context, window, nodes, get, buttons, motion, raf, cancelRaf, observer, show, click,
    intersect: (id: string, isIntersecting: boolean) => onIntersection!([{ target: get(id), isIntersecting }]) };
}
function flowHarness() {
  const context = createContext({
    window: {}, QUIZ: quiz, P2: [], S: { surgery: "", sex: "Female" }, flow: [], idx: 0,
    performance: { now: () => 1000 }, autoTimer: null, phase1Animation: null, phase1NavigationUntil: 0,
    overlay: { hidden: false, removeAttribute: vi.fn(), setAttribute: vi.fn() },
    demoAccessAllowed: () => true, paymentBusy: false, orderVerified: false,
    collect: vi.fn(), validate: vi.fn(() => ""), hideError: vi.fn(), emitNeutral: vi.fn(),
    show: vi.fn(), closeFunnel: vi.fn(), hasFlags: () => false,
  });
  const init = flowScript.slice(flowScript.indexOf("        var flow ="), flowScript.indexOf("        var idx ="));
  runInContext(init, context);
  for (const name of ["skip", "phase1AutoChoice", "phase1NavigationLocked", "phase1TransitionRunning", "cancelPhase1Transition", "segInfo", "goTo", "goBack", "advance"]) {
    runInContext(declaration(flowScript, name), context);
  }
  return { context, call: (expression: string) => runInContext(expression, context) };
}

describe("Tirzepatide LP funnel fixes: current BMI visibility", () => {
  const currentMarkup = [element(currentHtml, "fnBmiGraphic")];
  const currentHarness = (values: Record<string, string> = {}) =>
    graphicsHarness(true, false, currentGraphics, currentMarkup, { fFt: "", fIn: "", fWt: "", ...values });

  it("ships hidden empty numeric outputs and a hidden result label before measurements exist", () => {
    expect(element(currentHtml, "fnBmiNumber")).toMatch(/<strong\b[^>]*\shidden\b[^>]*><\/strong>/);
    expect(element(currentHtml, "fnBmiResult")).toMatch(/<strong\b[^>]*\shidden\b/);
    expect(element(currentHtml, "fnBmiResultValue")).toMatch(/<span\b[^>]*><\/span>/);
    expect(element(currentHtml, "bmiVal")).toBe('<span id="bmiVal"></span>');
    expectMasks(currentMarkup[0]);
    const h = currentHarness();
    for (const id of ["fnBmiNumber", "fnBmiResult"]) expect(h.get(id).hidden).toBe(true);
    h.show("q-bmi");
    for (const id of ["fnBmiNumber", "fnBmiResult"]) expect(h.get(id).hidden).toBe(true);
    for (const id of ["fnBmiNumber", "fnBmiResultValue"]) expect(h.get(id).textContent).toBe("");
    expect(h.get("fnBmiEmpty").hidden).toBe(false);
    expect(h.get("fnBmiScale").hidden).toBe(true);
  });

  it("reveals only calculated BMI values after all measurements become valid and refreshes edits", () => {
    const h = currentHarness();
    h.show("q-bmi");
    h.get("fFt").value = "5"; h.get("fFt").fire("input");
    h.get("fIn").value = "6"; h.get("fIn").fire("input");
    expect(h.get("fnBmiNumber").hidden).toBe(true);
    expect(h.get("fnBmiResultValue").textContent).toBe("");
    h.get("fWt").value = "200"; h.get("fWt").fire("input");
    for (const id of ["fnBmiNumber", "fnBmiResult"]) expect(h.get(id).hidden).toBe(false);
    for (const id of ["fnBmiNumber", "fnBmiResultValue"]) expect(h.get(id).textContent).toBe((703 * 200 / 66 ** 2).toFixed(1));
    expect(h.get("fnBmiEmpty").hidden).toBe(true);
    expect(h.get("fnBmiScale").hidden).toBe(false);
    h.get("fWt").value = "175.5"; h.get("fWt").fire("input");
    for (const id of ["fnBmiNumber", "fnBmiResultValue"]) expect(h.get(id).textContent).toBe((703 * 175.5 / 66 ** 2).toFixed(1));
  });

  it.each([
    ["fFt", ""], ["fIn", ""], ["fWt", ""], ["fIn", "   "],
    ["fFt", "2"], ["fIn", "12"], ["fWt", "49"], ["fWt", "901"],
    ["fWt", "200lbs"], ["fWt", "NaN"], ["fWt", "Infinity"],
  ])("hides and empties stale calculated values when %s becomes %j", (id, value) => {
    const h = currentHarness({ fFt: "5", fIn: "6", fWt: "200" });
    h.show("q-bmi");
    expect(h.get("fnBmiNumber").hidden).toBe(false);
    h.get(id).value = value; h.get(id).fire("input");
    for (const output of ["fnBmiNumber", "fnBmiResult"]) expect(h.get(output).hidden).toBe(true);
    for (const output of ["fnBmiNumber", "fnBmiResultValue"]) expect(h.get(output).textContent).toBe("");
    expect(h.get("fnBmiEmpty").hidden).toBe(false);
    expect(h.get("fnBmiScale").hidden).toBe(true);
    expect(h.get("fnBmiArc").style.strokeDashoffset).toBe("100");
    h.get(id).value = { fFt: "5", fIn: "6", fWt: "200" }[id]!;
    h.get(id).fire("input");
    for (const output of ["fnBmiNumber", "fnBmiResult"]) expect(h.get(output).hidden).toBe(false);
    expect(h.get("fnBmiResultValue").textContent).toBe((703 * 200 / 66 ** 2).toFixed(1));
  });
});

describe("Tirzepatide LP Phase 1 graphics: exact browser-only math", () => {
  it.each([
    ["5", "6", "200"], ["3", "0", "50"], ["8", "11", "900"], ["5", "11", "203.5"],
  ])("calculates BMI from %s feet, %s inches, %s pounds", (ft, inch, weight) => {
    const result = mathHarness({ fFt: ft, fIn: inch, fWt: weight }).call("measurements()");
    expect(result.weight).toBe(Number(weight));
    expect(result.bmi).toBeCloseTo(703 * Number(weight) / (Number(ft) * 12 + Number(inch)) ** 2, 12);
  });
  it.each([
    ["fFt", ""], ["fIn", ""], ["fWt", ""], ["fIn", "   "],
    ["fFt", "2.99"], ["fFt", "8.01"], ["fIn", "-0.01"], ["fIn", "11.01"],
    ["fWt", "49.99"], ["fWt", "900.01"], ["fWt", "200lbs"],
    ...["fFt", "fIn", "fWt"].flatMap(id => ["Infinity", "-Infinity", "NaN", "not-a-number"].map(value => [id, value])),
  ])("requires finite in-range nonempty %s=%j", (id, value) => {
    expect(mathHarness({ [id]: value }).call("measurements()")).toBeNull();
  });
  it("requires inches explicitly, while accepting zero and trimmed numeric input", () => {
    const h = mathHarness({ fFt: " 5 ", fIn: "0", fWt: " 200.5 " });
    expect(h.call("measurements().bmi")).toBeCloseTo(703 * 200.5 / 60 ** 2, 12);
    expect(h.call("format(measurements().bmi, 1)")).toBe("39.2");
    expect(h.call("format(1234.5, 1)")).toBe("1,234.5");
  });
  it.each([0, 13, 26, 72])("uses the rounded 20%% / 72-week illustration at week %s", weeks => {
    const point = mathHarness().call(`projection(200, 50, ${weeks})`);
    const lost = 200 * 0.20 * weeks / 72;
    expect(point.lost).toBeCloseTo(lost, 12);
    expect(point.weight).toBeCloseTo(200 - lost, 12);
    expect(point.rate).toBeCloseTo(weeks ? lost / weeks : 0, 12);
  });
  it("does not turn the 72-week mean into 20% loss at six months", () => {
    const h = mathHarness();
    expect(h.call("projection(200, 50, 26).lost / 200 * 100")).toBeCloseTo(20 * 26 / 72, 12);
    expect(h.call("projection(200, 50, 26).lost")).toBeLessThan(40);
    expect(h.call("projection(200, 50, 72).lost")).toBe(40);
    expect(h.call("projection(200, 50, 13).lost * 2")).toBeCloseTo(h.call("projection(200, 50, 26).lost"), 12);
  });
  it.each([50, 160, 195, 200, 220])("is monotonic and never passes the entered goal %s", goal => {
    const h = mathHarness();
    let previous = 200;
    for (let week = 0; week <= 90; week++) {
      const point = h.call(`projection(200, ${goal}, ${week})`);
      expect(point.weight).toBeLessThanOrEqual(previous);
      expect(point.weight).toBeGreaterThanOrEqual(Math.min(200, goal));
      expect(point.lost).toBeGreaterThanOrEqual(0);
      expect(point.lost).toBeLessThanOrEqual(40);
      expect(point.rate).toBeCloseTo(week ? point.lost / week : 0, 12);
      previous = point.weight;
    }
  });
  it("caps at close goals and produces no negative loss for goals at/above current", () => {
    const h = mathHarness();
    expect(h.call("projection(200, 195, 26)")).toEqual({ weight: 195, lost: 5, rate: 5 / 26 });
    for (const goal of [200, 201, 900]) expect(h.call(`projection(200, ${goal}, 26)`)).toEqual({ weight: 200, lost: 0, rate: 0 });
  });
  it("clamps loss time to 0..72 weeks while reporting average loss per requested week", () => {
    const h = mathHarness();
    expect(h.call("projection(200, 50, -13)")).toEqual({ weight: 200, lost: 0, rate: 0 });
    expect(h.call("projection(200, 50, 144)")).toEqual({ weight: 160, lost: 40, rate: 40 / 144 });
  });
});

describe("Tirzepatide LP Phase 1 graphics: masked rendering and local lifecycle", () => {
  it("masks every actual initial graphic element, not just its ancestor", () => {
    graphicMarkup.forEach(expectMasks);
  });
  it("exposes only frozen show(), never a public numeric API", () => {
    const h = graphicsHarness();
    const api = h.window.MmdTirzepatideLpPhase1Graphics;
    expect(Object.keys(api)).toEqual(["show"]);
    expect(Object.isFrozen(api)).toBe(true);
    expect(Object.getOwnPropertyDescriptor(h.window, "MmdTirzepatideLpPhase1Graphics")).toMatchObject({ writable: false, configurable: false });
    expect(Object.keys(h.window).filter(key => /measurement|projection|bmi|format/i.test(key))).toEqual([]);
  });
  it("renders correct live BMI, handles edited/invalid inputs and caps the ring only visually", () => {
    const h = graphicsHarness();
    h.show("q-bmi");
    expect(h.get("fnBmiNumber").textContent).toBe((703 * 200 / 66 ** 2).toFixed(1));
    expect(h.get("fnBmiEmpty").hidden).toBe(true);
    h.get("fWt").value = "900"; h.get("fWt").fire("input");
    expect(h.get("fnBmiNumber").textContent).toBe((703 * 900 / 66 ** 2).toFixed(1));
    expect(Number(h.get("fnBmiArc").style.strokeDashoffset)).toBe(0);
    h.get("fIn").value = ""; h.get("fIn").fire("input");
    expect(h.get("fnBmiNumber").textContent).toBe("—");
    expect(h.get("fnBmiEmpty").hidden).toBe(false);
    expect(h.get("fnBmiScale").hidden).toBe(true);
    expect(h.get("fnBmiArc").style.strokeDashoffset).toBe("100");
  });
  it("renders 0/13/26 week toggles, goal percentage and average rate with masked SVG descendants", () => {
    const h = graphicsHarness();
    h.show("q-projection");
    for (const week of [0, 13, 26]) {
      h.click(week);
      const weight = 200 - 40 * week / 72;
      expect(h.get("fnProjectionSummary").textContent).toContain(`${weight.toFixed(1)} lbs`);
      expect(h.get("fnLbsToGoal").textContent).toBe("40.0");
      expect(h.get("fnPctToGoal").textContent).toBe("20.0%");
      expect(h.get("fnWeekly").textContent).toBe(week ? (40 / 72).toFixed(2) : "—");
      expectMasks(h.get("fnProjectionSvg").innerHTML);
      expect(h.get("fnProjectionSvg").innerHTML).not.toMatch(/NaN|Infinity/);
      expect(h.buttons.map(button => button.getAttribute("aria-pressed"))).toEqual([0, 13, 26].map(value => String(value === week)));
    }
    expect(h.get("fnProjectionSummary").textContent).toContain("6 Months");
    h.click(13); expect(h.get("fnProjectionSummary").textContent).toContain("3 Months");
    h.click(0); expect(h.get("fnProjectionSummary").textContent).toContain("Today");
  });
  it("uses entered-goal distance/percentage but capped illustrated rate, including decimal goals", () => {
    const h = graphicsHarness();
    h.get("fGoalWt").value = "195.5"; h.show("q-projection");
    expect(h.get("fnProjectionTitle").textContent).toContain("195.5 lbs");
    expect(h.get("fnLbsToGoal").textContent).toBe("4.5");
    expect(h.get("fnPctToGoal").textContent).toBe("2.3%");
    expect(h.get("fnWeekly").textContent).toBe((4.5 / 26).toFixed(2));
    expect(h.get("fnProjectionSummary").textContent).toContain("195.5 lbs");
  });
  it.each(["200", "220"])("shows a flat illustration and contextual explanation for goal %s", goal => {
    const h = graphicsHarness(); h.get("fGoalWt").value = goal; h.show("q-projection");
    expect(h.get("fnProjectionContext").textContent).toMatch(/at or above your current weight/i);
    expect(h.get("fnLbsToGoal").textContent).toBe("0.0");
    expect(h.get("fnPctToGoal").textContent).toBe("0.0%");
    expect(h.get("fnWeekly").textContent).toBe("0.00");
    expect(h.get("fnProjectionSummary").textContent).toContain("200.0 lbs");
    expectMasks(h.get("fnProjectionSvg").innerHTML);
  });
  it.each(["", " ", "NaN", "Infinity", "160lbs", "49.9", "900.1"])("clears stale projections for invalid goal %j", goal => {
    const h = graphicsHarness(); h.show("q-projection");
    expect(h.get("fnProjectionSvg").innerHTML).not.toBe("");
    h.get("fGoalWt").value = goal; h.show("q-projection");
    expect(h.get("fnProjectionSvg").innerHTML).toBe("");
    for (const id of ["fnLbsToGoal", "fnPctToGoal", "fnWeekly"]) expect(h.get(id).textContent).toBe("—");
  });
  it("clears projection when a required measurement is missing", () => {
    const h = graphicsHarness(); h.show("q-projection"); h.get("fIn").value = ""; h.show("q-projection");
    expect(h.get("fnProjectionSvg").innerHTML).toBe("");
  });
  it("ignores stale, hidden, and transitioning toggle clicks", () => {
    const h = graphicsHarness(); h.show("q-projection");
    const summary = h.get("fnProjectionSummary").textContent;
    h.get("funnel").hidden = true; h.click(0);
    expect(h.get("fnProjectionSummary").textContent).toBe(summary);
    h.get("funnel").hidden = false; h.get("funnel").setAttribute("data-phase1-transition", ""); h.click(0);
    expect(h.get("fnProjectionSummary").textContent).toBe(summary);
    h.get("funnel").attrs.clear(); h.show("q-conditions"); h.click(0);
    expect(h.get("fnProjectionSummary").textContent).toBe(summary);
  });
  it("gates animation to visible panels and cancels frames on hide, screen change and reduced motion", () => {
    const h = graphicsHarness(false, true);
    expect(h.observer.observe).toHaveBeenCalledTimes(3);
    h.show("q-bmi"); expect(h.raf).not.toHaveBeenCalled();
    h.intersect("fnBmiGraphic", true); expect(h.raf).toHaveBeenCalledOnce();
    h.intersect("fnBmiGraphic", false); expect(h.cancelRaf).toHaveBeenCalled();
    h.intersect("fnBmiGraphic", true); h.cancelRaf.mockClear();
    h.show("p2-intro"); expect(h.cancelRaf).toHaveBeenCalledOnce();
    const reduced = graphicsHarness(true, true);
    reduced.intersect("fnBmiGraphic", true); reduced.show("q-bmi");
    expect(reduced.raf).not.toHaveBeenCalled();
    expect(reduced.get("fnBmiNumber").textContent).toBe((703 * 200 / 66 ** 2).toFixed(1));
    expect(reduced.motion.addEventListener).toHaveBeenCalledWith("change", expect.any(Function));
    expect(css).toMatch(/@media\s*\(prefers-reduced-motion:\s*reduce\)/);
  });
  it("adds no network, storage, analytics, executable imports, or dependencies", () => {
    const executable = graphics.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
    expect(executable).not.toMatch(/\b(?:fetch|XMLHttpRequest|WebSocket|EventSource|sendBeacon|localStorage|sessionStorage|indexedDB|cookie|fbq|gtag|dataLayer|hotjar|clarity|analytics|require|import)\b/);
    expect(executable).not.toMatch(/\bhj\s*\(/); // data-hj-suppress is required, not an analytics call.
    expect(executable).not.toMatch(/\bconsole\s*\.|\b(?:eval|Function)\s*\(/);
    expect(css).not.toMatch(/@import|url\s*\(/i);
    const originalSources = [...baseline.matchAll(/<script\b[^>]*\bsrc="([^"]+)"/g)].map(match => match[1]);
    const currentSources = [...html.matchAll(/<script\b[^>]*\bsrc="([^"]+)"/g)].map(match => match[1]);
    expect(currentSources.filter(src => !originalSources.includes(src))).toEqual([expect.stringMatching(/^\/assets\/tirzepatide-lp-phase1-graphics\.js(?:\?[^"\s]+)?$/)]);
    expect(html).toMatch(/<link\b[^>]*href="\/assets\/tirzepatide-lp-phase1-graphics\.css(?:\?[^"\s]+)?"/);
  });
  it("qualifies both trial graphic and illustrative timeline without claiming six-month trial results", () => {
    const comparison = graphicMarkup[0];
    expect(comparison).toContain("3.1%"); expect(comparison).toContain("20.9%");
    expect(comparison).toMatch(/72 weeks/); expect(comparison).toMatch(/placebo \+ diet\/activity/);
    expect(comparison).toMatch(/tirzepatide 15 mg/); expect(comparison).toMatch(/without diabetes/);
    for (const markup of [comparison, graphicMarkup[2]]) {
      expect(markup).toContain("https://pubmed.ncbi.nlm.nih.gov/35658024/");
      expect(markup).toMatch(/Compounded medications are not FDA-approved/);
      expect(markup).toMatch(/Individual results vary/);
    }
    expect(graphicMarkup[2]).toMatch(/20% at 72 weeks/);
    expect(graphicMarkup[2]).toMatch(/13\/26 weeks/);
    expect(graphicMarkup[2]).toMatch(/not measured trial results or a prediction/);
  });
});

describe("Tirzepatide LP Phase 1 graphics: nonquestion flow and frozen boundaries", () => {
  it("strictly reconstructs the approved Part 1 baseline and rejects unknown document edits", () => {
    expect(hash(baseline)).toBe("05a71aba4bcca8321c1e7c3adbe7f29964259693b4273a188261699782224c56");
    expect(beforeTirzepatideLpPhase1Graphics(baseline)).toBe(baseline);
    expect(() => beforeTirzepatideLpPhase1Graphics(html + "\n")).toThrow(/Unrecognized/);
    expect(() => beforeTirzepatideLpPhase1Graphics(html.replace("<title>", "<title>unapproved"))).toThrow(/Unrecognized/);
    expect(() => beforeTirzepatideLpPhase1Graphics(html.replace("fnProjectionGraphic", "unapprovedGraphic"))).toThrow(/Unrecognized/);
  });
  it("keeps the exact 14-question QUIZ and inserts projection only in normal flow after goalweight", () => {
    expect(flowScript.match(/var QUIZ = (\[[^;]+\]);/)![1]).toBe(originalFlow.match(/var QUIZ = (\[[^;]+\]);/)![1]);
    expect(quiz).toHaveLength(14); expect(new Set(quiz).size).toBe(14);
    expect(quiz).not.toContain("q-projection");
    const h = flowHarness();
    expect(h.context.flow).toEqual([...quiz.slice(0, 5), "q-projection", ...quiz.slice(5), "v-plan", "v-checkout"]);
    expect(h.call('skip("q-projection")')).toBe(false);
    expect(h.call('phase1AutoChoice("q-projection")')).toBe(false);
    expect(h.context.flow.indexOf("v-plan")).toBe(15);
  });
  it("gives illustration special progress without adding a question or changing question counts", () => {
    const h = flowHarness();
    const original = h.call('segInfo("q-goalweight")');
    const illustration = h.call('segInfo("q-projection")');
    expect(illustration.label).toMatch(/illustration/i); expect(illustration.label).not.toMatch(/Question/);
    expect(illustration.pct).toBe(original.pct);
    expect(h.call('segInfo("q-conditions").label')).toBe("Phase 1 · Question 6 of 14");
    h.call('S.sex="Male"');
    expect(h.call('segInfo("q-projection").pct')).toBe(h.call('segInfo("q-goalweight").pct'));
    expect(h.call('segInfo("q-conditions").label')).toBe("Phase 1 · Question 5 of 13");
  });
  it("supports manual Continue through projection and locks duplicate taps even without motion", () => {
    const h = flowHarness(); h.call('idx=flow.indexOf("q-goalweight");advance()');
    expect(h.context.flow[h.context.idx]).toBe("q-projection");
    h.call("advance()"); expect(h.context.flow[h.context.idx]).toBe("q-projection");
    h.call("phase1NavigationUntil=0;advance()");
    expect(h.context.flow[h.context.idx]).toBe("q-conditions");
    expect(h.context.phase1NavigationUntil).toBe(1300);
    h.call("advance()"); expect(h.context.flow[h.context.idx]).toBe("q-conditions");
  });
  it("supports Back from/to illustration, preserves values and debounces duplicate Back", () => {
    const h = flowHarness(); h.call('idx=flow.indexOf("q-conditions");goBack()');
    expect(h.context.flow[h.context.idx]).toBe("q-projection");
    h.call("goBack()"); expect(h.context.flow[h.context.idx]).toBe("q-projection");
    h.call("phase1NavigationUntil=0;goBack()");
    expect(h.context.flow[h.context.idx]).toBe("q-goalweight");
    expect(h.context.phase1NavigationUntil).toBe(1300);
    expect(h.context.validate).not.toHaveBeenCalled();
    expect(h.context.collect).toHaveBeenCalledWith("q-conditions");
    expect(h.context.collect).not.toHaveBeenCalledWith("q-projection");
  });
  it("preserves every non-navigation original function including callbacks, validation, payload and payment", () => {
    const allowed = new Set(["segInfo", "show", "goBack", "animatePhase1", "advance", "closeFunnel"]);
    const names = [...originalFlow.matchAll(/^        function (\w+)\(/gm)].map(match => match[1]);
    expect(names).toEqual(expect.arrayContaining(["collect", "validate", "phase1", "medical", "paidScreen", "initializePayment", "renderPlan", "renderSummary", "fillCarryover", "buildDetails", "emitNeutral"]));
    for (const name of names.filter(name => !allowed.has(name))) {
      expect(declaration(flowScript, name), name).toBe(declaration(originalFlow, name));
    }
  });
  it("preserves all other inline scripts and the exact resume initialization path", () => {
    expect(scripts(html).filter(source => source.trim() && source !== flowScript)).toEqual(scripts(baseline).filter(source => source.trim() && source !== originalFlow));
    const resumeTail = (source: string) => source.slice(source.indexOf("        var token=window.MmdTirzepatideLpTakeResumeEntry"));
    expect(resumeTail(flowScript)).toBe(resumeTail(originalFlow));
    expect(flowScript.match(/var P2 = (\[[^;]+\]);/)![1]).toBe(originalFlow.match(/var P2 = (\[[^;]+\]);/)![1]);
  });
  it("preserves original plan, checkout and every Phase 2 screen byte for byte", () => {
    const ids = [...baseline.matchAll(/<section\b[^>]*data-screen="([^"]+)"/g)].map(match => match[1]);
    const preserved = ids.filter(id => !["q-goal", "q-bmi"].includes(id));
    expect(preserved).toEqual(expect.arrayContaining(["q-goalweight", "v-plan", "v-checkout", "p2-intro", "p2-sign", "v-confirm"]));
    for (const id of preserved) expect(section(html, id), id).toBe(section(baseline, id));
  });
  it("keeps the neutral mapping/helper unchanged, with no projection values in event calls", () => {
    const neutral = readFileSync(resolve(publicDir, "assets/tirzepatide-lp-neutral-events.js"), "utf8");
    expect(hash(neutral)).toBe("94ceb67955cb03527b945f2466f3455a50694e548beabb9c170dd75d945dfba0");
    expect(neutral).not.toContain("q-projection");
    const eventCalls = (source: string) => source.match(/(?:emitNeutral|neutralEvents\.(?:screen|emit))\([^;\n]*\)/g);
    expect(eventCalls(flowScript)).toEqual(eventCalls(originalFlow));
    expect(graphics).not.toMatch(/neutralEvents|emitNeutral/);
  });
  it("hooks graphics into show/close and keeps projection manual for Enter, Continue and Back", () => {
    expect(declaration(flowScript, "show")).toMatch(/phase1Graphics\.show\(overlay\.hidden \? "" : id\)/);
    expect(declaration(flowScript, "closeFunnel")).toMatch(/phase1Graphics\.show\(""\)/);
    expect(declaration(flowScript, "show")).toContain("contBtn.hidden = isPhase1 && phase1AutoChoice(id)");
    expect(flowScript).toContain('contBtn.addEventListener("click", advance)');
    expect(flowScript).toContain('backBtn.addEventListener("click", goBack)');
    const keys = flowScript.slice(flowScript.indexOf('document.addEventListener("keydown"'), flowScript.indexOf("        syncDemoControls();", flowScript.indexOf('document.addEventListener("keydown"')));
    expect(keys).toContain('flow[idx] !== "q-projection"');
    expect(keys).toContain("e.isComposing || e.repeat");
    expect(keys).toContain("if (!phase1AutoChoice(flow[idx])) advance()");
  });
});
