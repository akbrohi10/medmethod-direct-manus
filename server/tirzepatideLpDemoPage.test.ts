import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { createContext, runInContext } from "node:vm";
import { describe, expect, it, vi } from "vitest";
import { beforeTirzepatideLpPart1Content } from "./fixtures/tirzepatideLpPart1ContentDelta";
import { TIRZEPATIDE_LP_PLANS } from "../shared/tirzepatideLpPlans";

const page = readFileSync(resolve(import.meta.dirname, "../client/public/tirzepatide-lp.html"), "utf8");
const inlineScripts = [...page.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/g)].map(match => match[1]);
const bootstrap = inlineScripts.find(script => script.includes("var params = new URLSearchParams"))!;
const funnelScript = inlineScripts.find(script => script.includes("var QUIZ ="))!;
const demoInfo = () => ({ enabled: true, mode: "sandbox", expires_at: Date.now() + 60_000, checkout: "simulated" });

// Small, dependency-free DOM fixture. It runs inline code only: no network, browser,
// SDK, external scripts, tracker or provider posts are possible in these tests.
class Element {
  tagName: string;
  attrs = new Map<string, string>();
  children: Element[] = [];
  parent: Element | null = null;
  value = "";
  checked = false;
  disabled = false;
  hidden = false;
  style: Record<string, string> = {};
  scrollTop = 0;
  text = "";
  handlers = new Map<string, Array<(event: any) => void>>();
  constructor(tag: string) { this.tagName = tag.toLowerCase(); }
  get id() { return this.getAttribute("id") || ""; }
  set id(value: string) { this.setAttribute("id", value); }
  get parentNode() { return this.parent; }
  get className() { return this.getAttribute("class") || ""; }
  set className(value: string) { this.setAttribute("class", value); }
  classList = {
    contains: (name: string) => this.className.split(/\s+/).includes(name),
    add: (...names: string[]) => { this.className = [...new Set([...this.className.split(/\s+/).filter(Boolean), ...names])].join(" "); },
    remove: (...names: string[]) => { this.className = this.className.split(/\s+/).filter(name => !names.includes(name)).join(" "); },
    toggle: (name: string, force?: boolean) => { const on = force ?? !this.classList.contains(name); if (on) this.classList.add(name); else this.classList.remove(name); return on; },
  };
  setAttribute(key: string, value: string) { this.attrs.set(key, value); if (key === "value") this.value = value; if (key === "hidden") this.hidden = true; }
  getAttribute(key: string) { return this.attrs.get(key) ?? null; }
  hasAttribute(key: string) { return this.attrs.has(key); }
  removeAttribute(key: string) { this.attrs.delete(key); }
  toggleAttribute(key: string, force: boolean) { if (force) this.setAttribute(key, ""); else this.removeAttribute(key); return force; }
  appendChild(child: Element) { child.parent = this; this.children.push(child); return child; }
  insertAdjacentElement(position: string, child: Element) {
    if (position !== "afterend" || !this.parent) throw new Error("Fixture supports afterend insertion only");
    child.parent = this.parent; this.parent.children.splice(this.parent.children.indexOf(this) + 1, 0, child); return child;
  }
  prepend(child: Element) { child.remove(); child.parent = this; this.children.unshift(child); }
  replaceChildren(...children: Element[]) { this.children.forEach(child => child.parent = null); this.children = []; children.forEach(child => this.appendChild(child)); }
  remove() { if (this.parent) this.parent.children = this.parent.children.filter(child => child !== this); this.parent = null; }
  set innerHTML(html: string) { this.replaceChildren(...parseMarkup(html).children); }
  get innerHTML() { return this.textContent; }
  get textContent(): string { return this.text + this.children.map(child => child.textContent).join(""); }
  set textContent(text: string) { this.replaceChildren(); this.text = text; }
  querySelectorAll(selector: string): Element[] {
    const all: Element[] = [];
    const visit = (node: Element) => node.children.forEach(child => { if (matches(child, selector)) all.push(child); visit(child); });
    visit(this); return all;
  }
  querySelector(selector: string) { return this.querySelectorAll(selector)[0] || null; }
  closest(selector: string): Element | null { if (matches(this, selector)) return this; return this.parent?.closest(selector) || null; }
  addEventListener(type: string, callback: (event: any) => void) { this.handlers.set(type, [...(this.handlers.get(type) || []), callback]); }
  fire(type: string) { if (this.disabled && type === "click") return; (this.handlers.get(type) || []).forEach(callback => callback.call(this, { key: "", preventDefault() {} })); }
  dispatchEvent(event: Event) { (this.handlers.get(event.type) || []).forEach(callback => callback.call(this, event)); return true; }
  focus() {}
  scrollIntoView() {}
}
function matches(node: Element, selector: string): boolean {
  return selector.split(",").some(part => {
    const pieces = part.trim().split(/\s+(?![^\[]*\])/);
    const simple = (el: Element, piece: string) => {
      const tag = piece.match(/^[a-zA-Z][\w-]*/)?.[0];
      if (tag && el.tagName !== tag) return false;
      const id = piece.match(/#([\w-]+)/)?.[1]; if (id && el.id !== id) return false;
      for (const match of piece.matchAll(/\.([\w-]+)/g)) if (!el.classList.contains(match[1])) return false;
      for (const match of piece.matchAll(/\[([\w-]+)(?:=["']?([^"'\]]+)["']?)?\]/g)) {
        if (!el.hasAttribute(match[1]) || (match[2] !== undefined && el.getAttribute(match[1]) !== match[2])) return false;
      }
      return !piece.includes(":checked") || el.checked;
    };
    if (!simple(node, pieces.pop()!)) return false;
    let ancestor = node.parent;
    while (pieces.length) { const piece = pieces.pop()!; while (ancestor && !simple(ancestor, piece)) ancestor = ancestor.parent; if (!ancestor) return false; ancestor = ancestor.parent; }
    return true;
  });
}
function parseMarkup(html: string): Element {
  const root = new Element("document"), stack = [root];
  html = html.replace(/<script\b[^>]*>[\s\S]*?<\/script>/g, "").replace(/<style\b[^>]*>[\s\S]*?<\/style>/g, "").replace(/<!--[^]*?-->/g, "");
  for (const match of html.matchAll(/<[^>]+>|[^<]+/g)) {
    const part = match[0];
    if (part.startsWith("</")) { if (stack.length > 1) stack.pop(); continue; }
    if (part.startsWith("<!")) continue;
    if (!part.startsWith("<")) { stack[stack.length - 1].text += part; continue; }
    const tag = part.match(/^<([\w-]+)/)?.[1]; if (!tag) continue;
    const node = new Element(tag);
    for (const attr of part.slice(tag.length + 1).matchAll(/([\w-]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+)))?/g)) node.setAttribute(attr[1], attr[2] ?? attr[3] ?? attr[4] ?? "");
    stack[stack.length - 1].appendChild(node);
    if (!/\/>$/.test(part) && !["meta", "link", "input", "img", "br", "hr"].includes(tag)) stack.push(node);
  }
  return root;
}
const flush = async () => { for (let i = 0; i < 12; i++) await Promise.resolve(); };
function entryHarness(url: string) {
  const location = new URL(url);
  const document = parseMarkup(page.replace(/data:image\/[^"\s>]+/g, "data:,")) as Element & { documentElement: Element; body: Element; getElementById(id: string): Element | null; createElement(tag: string): Element };
  document.documentElement = document.querySelector("html")!;
  document.body = document.querySelector("body")!;
  document.getElementById = id => document.querySelector(`#${id}`);
  document.createElement = tag => new Element(tag);
  const history = { replaceState: vi.fn((_state, _title, path: string) => { location.href = new URL(path, location).href; }) };
  let monotonicTime = 0, timerId = 0;
  const timers = new Map<number, { due: number; run: () => void }>();
  const context = createContext({ document, location, history, URLSearchParams, Event, performance: { now: () => monotonicTime }, dispatchEvent: vi.fn(), console: { info: vi.fn() }, setTimeout: vi.fn((run: () => void, delay: number) => { timers.set(++timerId, { due: monotonicTime + delay, run }); return timerId; }), clearTimeout: vi.fn((id: number) => timers.delete(id)), Date, window: undefined as any });
  context.window = context;
  context.MmdTirzepatideLpPlans = TIRZEPATIDE_LP_PLANS;
  runInContext(bootstrap, context);
  return { context, document, location, history, tick: () => { monotonicTime += 400; for (const [id, timer] of [...timers]) { if (timer.due <= monotonicTime) { timers.delete(id); timer.run(); } } }, $: (id: string) => document.getElementById(id)! };
}
function harness(url = "https://example.test/tirzepatide-lp?demo=secret", authorization?: () => Promise<any>) {
  const h = entryHarness(url);
  let initialization: any;
  const api = {
    getDemoInfo: vi.fn(authorization || (async () => {
      const entry = h.context.MmdTirzepatideLpTakeDemoEntry();
      if (!entry.requested) return null;
      if (entry.token !== "secret") throw new Error("unauthorized");
      return demoInfo();
    })),
    quote: vi.fn(async ({ state, plan }: any) => ({ state, plan, served: state !== "Alaska", medication_cents: plan === "monthly" ? 14900 : 29900, shipping_fee: "25.00", total: plan === "monthly" ? "174.00" : "324.00", ...(state === "Alaska" ? { message: "This state is not served." } : {}) })),
    init: vi.fn(async (input: any) => { initialization = input; return { status: "ready" }; }),
    submit: vi.fn(async () => ({ status: "verified" })),
    complete: vi.fn(async () => ({ status: "completed" })),
    getReceipt: vi.fn(() => ({ status: "COMPLETED", shipping_fee: "25.00", amount: "174.00" })),
    resume: vi.fn(),
  };
  h.context.MmdTirzepatideLpApi = api;
  h.context.hj = vi.fn();
  h.context.MmdTirzepatideLpNeutralEvents = { emit: vi.fn(), screen: vi.fn() };
  runInContext(funnelScript, h.context);
  const screen = () => h.document.querySelectorAll(".fn-screen").find(element => !element.hidden)?.getAttribute("data-screen");
  const next = async () => { h.tick(); h.$("fnContinue").fire("click"); await flush(); };
  const checkout = async () => { await flush(); for (let i = 0; i < 20 && screen() !== "v-checkout"; i++) await next(); expect(screen()).toBe("v-checkout"); };
  return { ...h, api, screen, next, checkout, initialization: () => initialization };
}

describe("tirzepatide LP secret-gated HTML demo", () => {
  it("captures the capability before assets, strips all URL parameters and consumes once", () => {
    expect(page.indexOf(bootstrap)).toBeLessThan(page.indexOf('href="https://fonts.googleapis.com'));
    const h = entryHarness("https://example.test/tirzepatide-lp?demo=secret&utm_source=test#unused");
    expect(h.location.href).toBe("https://example.test/tirzepatide-lp");
    const take = h.context.MmdTirzepatideLpTakeDemoEntry;
    expect(take()).toEqual({ requested: true, token: "secret" });
    expect(h.context.MmdTirzepatideLpTakeDemoEntry).toBeUndefined();
    expect(take()).toEqual({ requested: false, token: null });
    expect(h.document.textContent).not.toContain("secret");
  });

  it("maps plain ?prefill=demo to the open marker and strips the query", () => {
    const h = entryHarness("https://example.test/tirzepatide-lp?prefill=demo");
    expect(h.location.search).toBe("");
    expect(h.context.MmdTirzepatideLpTakeDemoEntry()).toEqual({ requested: true, token: "open" });
  });
  it.each(["?demo=one&demo=two", "?prefill=demo&prefill=demo", "?demo=secret&prefill=demo&prefill=demo", "?demo="])("rejects duplicate, missing or legacy-only entry %s", async query => {
    const h = harness(`https://example.test/tirzepatide-lp${query}`); await flush();
    expect(h.location.search).toBe("");
    expect(h.$("demoUnavailable").hidden).toBe(false);
    expect(h.$("funnel").hidden).toBe(true);
    expect(h.$("fnContinue").disabled).toBe(true);
    expect(h.document.querySelector(".header-cta")!.getAttribute("aria-disabled")).toBe("true");
    h.document.querySelector(".header-cta")!.fire("click"); await flush();
    expect(h.$("funnel").hidden).toBe(true);
    expect(h.api.init).not.toHaveBeenCalled(); expect(h.api.quote).not.toHaveBeenCalled(); expect(h.api.submit).not.toHaveBeenCalled();
    expect(h.$("demoLandingBanner").hidden).toBe(true); expect(h.$("demoFunnelBanner").hidden).toBe(true);
  });

  it("awaits authorization before prefilling, quoting, or opening the first question", async () => {
    let authorize!: (info: unknown) => void;
    const h = harness(undefined, () => new Promise(resolve => authorize = resolve));
    expect(h.$("fFirst").value).toBe(""); expect(h.$("fnContinue").disabled).toBe(true); expect(h.$("funnel").hidden).toBe(true);
    expect(h.api.quote).not.toHaveBeenCalled(); expect(h.api.init).not.toHaveBeenCalled();
    authorize(demoInfo()); await flush();
    expect(h.screen()).toBe("q-goal"); expect(h.$("funnel").hidden).toBe(false);
    expect(h.api.quote).toHaveBeenCalled(); expect(h.api.init).not.toHaveBeenCalled();
    expect(h.$("fnContinue").disabled).toBe(false);
  });

  it("fails closed when the transport is missing or its demo authorization rejects", async () => {
    const missing = entryHarness("https://example.test/tirzepatide-lp?demo=secret");
    runInContext(funnelScript, missing.context); await flush();
    expect(missing.$("fnContinue").disabled).toBe(true); expect(missing.$("demoUnavailable").hidden).toBe(false);
    const rejected = harness(undefined, async () => { throw new Error("secret must not be echoed"); }); await flush();
    expect(rejected.$("demoUnavailable").textContent).not.toContain("secret must not be echoed");
    expect(rejected.api.init).not.toHaveBeenCalled(); expect(rejected.$("fnContinue").disabled).toBe(true);
  });

  it("blocks expiry during a walkthrough without initializing or submitting checkout", async () => {
    const info = demoInfo(); const h = harness(undefined, async () => info); await flush();
    info.expires_at = 1; await h.next();
    expect(h.$("fnContinue").disabled).toBe(true); expect(h.$("fnError").textContent).toContain("Demo unavailable");
    expect(h.api.init).not.toHaveBeenCalled(); expect(h.api.submit).not.toHaveBeenCalled();
  });

  it("keeps demo controls disabled when checkout initialization or simulated acknowledgement fails", async () => {
    const initFailure = harness();
    initFailure.api.init.mockImplementation(async () => ({ status: "error" })); await initFailure.checkout();
    expect(initFailure.$("fnContinue").disabled).toBe(true); expect(initFailure.$("demoUnavailable").hidden).toBe(false);
    const submitFailure = harness(); await submitFailure.checkout();
    submitFailure.api.submit.mockImplementation(async () => ({ status: "error" })); await submitFailure.next();
    expect(submitFailure.screen()).toBe("v-checkout"); expect(submitFailure.$("fnContinue").disabled).toBe(true);
    expect(submitFailure.$("fState").disabled).toBe(true); expect(submitFailure.api.complete).not.toHaveBeenCalled();
  });

  it.each([null, { ...demoInfo(), mode: "live" }, { ...demoInfo(), expires_at: 1 }, { ...demoInfo(), checkout: "live" }])("fails closed for unavailable or unsafe metadata %#", async info => {
    const h = harness(undefined, async () => info); await flush();
    expect(h.$("demoUnavailable").textContent).toContain("Demo unavailable");
    expect(h.$("fnContinue").disabled).toBe(true); expect(h.api.init).not.toHaveBeenCalled(); expect(h.api.quote).not.toHaveBeenCalled();
  });

  it("prefills all valid Phase 1 and Phase 2 options, exact identity, shipping, medications and signature", async () => {
    const h = harness(); await flush();
    for (const [id, value] of Object.entries({ fFirst: "Demo", fLast: "Patient", fEmail: "demo.patient@example.com", fPhone: "(404) 555-0123", fDob: "1985-01-15", fState: "Georgia", shipStreet: "123 Demo St", shipCity: "Atlanta", shipState: "Georgia", shipZip: "30301", sigName: "Demo Patient", moreText: "Demo data only — no clinical submission.", allergyText: "None", contraText: "None" })) expect(h.$(id).value).toBe(value);
    for (const [field, value] of Object.entries({ goal: "Sustainable Weight Loss", sex: "Female", preg: "No", surgery: "No", glp1: "Never Taken", med: "Not sure", gastro: "No", kidney: "No", eye: "No", wlsurgery: "No", pregplan: "No" })) {
      const group = h.document.querySelector(`[data-field="${field}"]`)!;
      const selected = group.querySelectorAll(".fn-opt.selected");
      expect(selected).toHaveLength(1); expect(selected[0].getAttribute("data-value")).toBe(value);
    }
    for (const id of ["condNone", "allergyNone", "consentTele", "consentComp", "consentTerms"]) expect(h.$(id).checked).toBe(true);
    expect(h.$("medNone").checked).toBe(false);
    expect(h.document.querySelectorAll(".med-name").map(el => el.value)).toEqual(["Metformin", "Vitamin D"]);
    expect(h.document.querySelectorAll(".med-dose").map(el => el.value)).toEqual(["500 mg", "1000 IU"]);
    expect(h.$("fState").querySelectorAll("option").some(el => el.value === "Georgia")).toBe(true);
    expect(h.context.setTimeout).not.toHaveBeenCalled();
  });

  it("keeps sandbox banners visible throughout the full quiz, checkout, Phase 2, consents, signature, confirmation and landing", async () => {
    const h = harness(); await flush(); const visited: string[] = [];
    for (let i = 0; i < 40; i++) {
      visited.push(h.screen()!);
      expect(h.$("demoFunnelBanner").hidden).toBe(false); expect(h.$("demoFunnelBanner").textContent).toBe("DEMO DATA — SANDBOX");
      expect(h.$("fnError").hidden).toBe(true);
      if (h.screen() === "v-confirm") break;
      await h.next();
    }
    for (const screen of ["q-goal", "q-sex", "q-preg", "q-bmi", "q-goalweight", "q-conditions", "q-surgery", "q-glp1", "q-state", "q-name", "q-email", "q-phone", "q-dob", "q-medchoice", "v-plan", "v-checkout", "p2-intro", "p2-meds", "p2-allergies", "p2-gastro", "p2-kidney", "p2-eye", "p2-wlsurgery", "p2-pregplan", "p2-more", "p2-consents", "p2-sign", "v-confirm"]) expect(visited).toContain(screen);
    expect(h.$("demoConfirmationNote").hidden).toBe(false);
    expect(h.$("demoConfirmationNote").textContent).toBe("Walkthrough complete. No payment, prescription, message, or medical submission was made.");
    const phase1 = h.api.submit.mock.calls[0][0] as any;
    const medical = h.api.complete.mock.calls[0][0] as any;
    expect(phase1.first_name).toBe("Demo"); expect(phase1.biological_sex).toBe("Female"); expect(phase1.pregnancy_breastfeeding).toBe("No");
    expect(medical.current_medications).toEqual([{ name: "Metformin", dosage: "500 mg", directions: "" }, { name: "Vitamin D", dosage: "1000 IU", directions: "" }]);
    expect(medical.allergies_none).toBe(true); expect(medical.allergies_text).toBe(""); expect(medical.signature_typed_name).toBe("Demo Patient");
    expect(h.$("p2PaymentStatus").textContent).toBe("Simulated checkout complete — thank you");
    await h.next(); expect(h.$("funnel").hidden).toBe(true); expect(h.$("demoLandingBanner").hidden).toBe(false);
  });

  it("renders non-editable dummy card displays only for simulation and never serializes them", async () => {
    const h = harness(); await h.checkout();
    for (const [id, value] of Object.entries({ cardNum: "4012 8888 8888 1881", cardExp: "06 / 28", cardCvc: "123" })) {
      expect(h.$(id).textContent).toBe(value); expect(h.$(id).querySelectorAll("input")).toHaveLength(0);
      expect(h.$(id).getAttribute("aria-label")).toContain("display only");
    }
    expect(h.$("demoCheckoutNote").textContent).toBe("Simulated checkout — no payment transaction or charge. Dummy card display only.");
    expect(h.$("fnFootNote").textContent).not.toContain("handled only by PayPal");
    await h.next();
    expect(JSON.stringify(h.api.submit.mock.calls)).not.toContain("4012");
    expect(JSON.stringify(h.api.submit.mock.calls)).not.toContain("06 / 28");
    expect(h.document.querySelectorAll("iframe")).toHaveLength(0);
  });

  it("preserves PayPal secure containers for an authorized sandbox-provider demo", async () => {
    const h = harness(undefined, async () => ({ ...demoInfo(), checkout: "paypal_sandbox" })); await h.checkout();
    expect(h.$("cardNum").textContent).toBe(""); expect(h.$("cardExp").textContent).toBe(""); expect(h.$("cardCvc").textContent).toBe("");
    expect(h.$("demoCheckoutNote").textContent).toContain("Secure card fields cannot be prefilled");
    expect(h.initialization().containers).toEqual({ number: "#cardNum", expiry: "#cardExp", cvc: "#cardCvc" });
  });

  it("supports shipping changes, unserved checkout blocking and neutral tracker logs without Hotjar calls", async () => {
    const h = harness(); await h.checkout();
    h.$("shipState").value = "Alaska"; h.$("shipState").fire("change"); await flush();
    expect(h.$("fnContinue").disabled).toBe(true); expect(h.$("quoteMessage").textContent).toBe("This state is not served.");
    expect(h.context.hj).not.toHaveBeenCalled(); expect(h.context.console.info).toHaveBeenCalledWith("[demo] would send Hotjar lp_state_unserved");
    await h.next(); expect(h.api.submit).not.toHaveBeenCalled();
    h.$("shipState").value = "Georgia"; h.$("shipState").fire("change"); await flush();
    expect(h.$("fnContinue").disabled).toBe(false); expect(h.$("sumTotal").textContent).toBe("$174.00");
  });

  it("fills newly revealed conditional answers and details, preserving edits even when deliberately cleared", async () => {
    const h = harness(); await flush();
    h.document.querySelector('[data-field="surgery"]')!.querySelector('[data-value="Yes"]')!.fire("click");
    expect(h.$("fSurgDetails").value).toContain("Demo procedure");
    h.$("fSurgDetails").value = "Edited surgical history";
    h.document.querySelector('[data-field="glp1"]')!.querySelector('[data-value="Taken in the past"]')!.fire("click");
    await h.checkout(); await h.next();
    const fields = h.$("detailFields").querySelectorAll(".fn-detail-ta"); expect(fields).toHaveLength(2);
    fields[0].value = "My own answer"; fields[1].value = "";
    h.document.querySelector('[data-field="wlsurgery"]')!.querySelector('[data-value="Yes"]')!.fire("click");
    expect(h.$("wlWhich").value).toBe("Demo gastric sleeve"); expect(h.$("wlWhen").value).toBe("2021 (demo)");
    expect(h.$("fSurgDetails").value).toBe("Edited surgical history");
    for (let i = 0; i < 15 && h.screen() !== "p2-details"; i++) await h.next();
    expect(h.screen()).toBe("p2-details");
    expect(h.$("detailFields").querySelectorAll(".fn-detail-ta").map(el => el.value)).toEqual(["My own answer", ""]);
    h.$("detailFields").querySelectorAll(".fn-detail-ta")[1].value = "User detail";
    await h.next(); expect(h.screen()).toBe("p2-more");
  });

  it("prefills a newly flagged condition only after its detail field is created", async () => {
    const h = harness(); await flush();
    const condition = h.document.querySelector('input[name="cond"][value="Pancreatitis"]')!;
    condition.checked = true; condition.fire("change");
    await h.checkout(); await h.next();
    const detail = h.$("detailFields").querySelector('[data-detail="conditions"]')!;
    expect(detail.value).toBe("Demo data only — no clinical submission.");
    for (let i = 0; i < 15 && h.screen() !== "p2-details"; i++) await h.next();
    expect(h.screen()).toBe("p2-details"); await h.next(); expect(h.screen()).toBe("p2-more");
  });

  it("leaves the normal path blank and uses local-only unserved events without Hotjar forwarding", async () => {
    const h = harness("https://example.test/tirzepatide-lp"); await flush();
    expect(h.$("funnel").hidden).toBe(true); expect(h.$("fFirst").value).toBe(""); expect(h.$("demoLandingBanner").hidden).toBe(true); expect(h.$("demoFunnelBanner").hidden).toBe(true); expect(h.$("demoCheckoutNote").hidden).toBe(true);
    h.document.querySelector(".header-cta")!.fire("click");
    h.$("fState").value = "Alaska"; h.$("fState").fire("change"); await flush();
    expect(h.context.MmdTirzepatideLpNeutralEvents.emit).toHaveBeenCalledWith("lp_state_unserved");
    expect(h.context.hj).not.toHaveBeenCalled(); expect(h.context.console.info).not.toHaveBeenCalled();
    expect(h.$("cardNum").textContent).toBe(""); expect(h.api.init).not.toHaveBeenCalled();
  });

  it("keeps embedded media byte-identical and banners in non-overlapping persistent chrome", () => {
    const media = beforeTirzepatideLpPart1Content(page).match(/data:image\/[^"\s>]+/g)!;
    expect(media).toHaveLength(14);
    expect(createHash("sha256").update(media.join("\n")).digest("hex")).toBe("7411e078b4db9ef19d850e4cc1dc7fc2a5eecfa1b22f88a2d325dafd07fdbc83");
    const h = entryHarness("https://example.test/tirzepatide-lp");
    expect(h.$("demoLandingBanner").parent!.className).toBe("site-header");
    expect(h.$("demoFunnelBanner").parent!.className).toBe("fn-top");
    expect(page).toContain(".demo-banner[hidden]"); expect(page).toContain(".fn-body{min-height:0;}");
    expect(page).not.toMatch(/(?:localStorage|sessionStorage|document\.cookie)/);
    expect(page).not.toMatch(/<input[^>]*id="card(?:Num|Exp|Cvc)"/);
    expect(page).not.toContain('params.get("prefill")==="demo"');
  });
  it("masks whole initial answer groups, checkbox rows, plan-card parents, summaries and secure card containers", () => {
    const h = entryHarness("https://example.test/Tirzepatide-LP");
    for (const selector of ["#funnel", ".fn-screen", ".fn-opts", ".fn-checks", ".fn-check", ".plan-card", '[role="radiogroup"]', ".fn-summary", ".securecontainer", ".shipping-per", "input", "select", "textarea", "label"]) {
      const nodes = h.document.querySelectorAll(selector);
      expect(nodes.length, selector).toBeGreaterThan(0);
      for (const node of nodes) {
        expect(node.hasAttribute("data-hj-suppress"), `${selector}/${node.id}`).toBe(true);
        expect(node.hasAttribute("data-cs-mask"), `${selector}/${node.id}`).toBe(true);
      }
    }
    expect(page).not.toMatch(/data-hj-allow|data-cs-unmask/);
  });
  it("masks generated medication rows and detail labels/fields before insertion", async () => {
    const h = harness(); await flush();
    const condition = h.document.querySelector('input[name="cond"][value="Pancreatitis"]')!;
    condition.checked = true; condition.fire("change");
    await h.checkout(); await h.next();
    for (const node of [...h.$("medRows").querySelectorAll(".fn-med-row, input"), ...h.$("detailFields").querySelectorAll(".fn-field, label, textarea")]) {
      expect(node.hasAttribute("data-hj-suppress")).toBe(true);
      expect(node.hasAttribute("data-cs-mask")).toBe(true);
    }
    expect(h.$("detailFields").querySelectorAll("textarea").length).toBeGreaterThan(0);
  });
  it("maps only fixed payment status strings and emits successful submission once", async () => {
    const h = harness(); await h.checkout();
    h.initialization().onPaymentAttempt("started");
    h.initialization().onPaymentAttempt("failed");
    h.initialization().onPaymentAttempt("private card details");
    expect(h.context.MmdTirzepatideLpNeutralEvents.emit.mock.calls.filter(([name]: [string]) => name.startsWith("payment_"))).toEqual([["payment_started"], ["payment_failed"]]);
    await h.next();
    for (let i = 0; i < 20 && h.screen() !== "v-confirm"; i++) await h.next();
    expect(h.screen()).toBe("v-confirm");
    expect(h.context.MmdTirzepatideLpNeutralEvents.emit.mock.calls.filter(([name]: [string]) => name === "payment_success")).toEqual([["payment_success"]]);
    expect(h.context.MmdTirzepatideLpNeutralEvents.emit.mock.calls.filter(([name]: [string]) => name === "form_submitted")).toEqual([["form_submitted"]]);
    expect(h.context.hj).not.toHaveBeenCalled();
  });
});


describe("Tirzepatide LP approved funnel fixes — current inline behavior", () => {
  it("starts with empty hidden demo-only nodes even before JavaScript or authorization", () => {
    for (const url of ["https://example.test/Tirzepatide-LP", "https://example.test/Tirzepatide-LP?prefill=demo"]) {
      const h = entryHarness(url);
      for (const id of ["demoLandingBanner", "demoFunnelBanner", "demoConfirmationNote"]) {
        expect(h.$(id).textContent).toBe("");
        expect(h.$(id).hidden).toBe(true);
      }
      expect(h.document.documentElement.hasAttribute("data-lp-demo-enabled")).toBe(false);
    }
    expect(page).toContain('html:not([data-lp-demo-enabled]) .demo-banner,html:not([data-lp-demo-enabled]) .demo-note{display:none!important;}');
  });

  it("adds demo rendering permission only after authorization and removes it on expiry", async () => {
    let authorize!: (info: unknown) => void;
    const info = demoInfo();
    const h = harness(undefined, () => new Promise(resolve => { authorize = resolve; }));
    expect(h.document.documentElement.hasAttribute("data-lp-demo-enabled")).toBe(false);
    expect(h.$("demoLandingBanner").textContent).toBe("");
    authorize(info); await flush();
    expect(h.document.documentElement.hasAttribute("data-lp-demo-enabled")).toBe(true);
    expect(h.$("demoFunnelBanner").textContent).toBe("DEMO DATA — SANDBOX");
    info.expires_at = 1; await h.next();
    expect(h.document.documentElement.hasAttribute("data-lp-demo-enabled")).toBe(false);
  });

  it("keeps all demo text empty and rendering permission absent on the non-demo path", async () => {
    const h = harness("https://example.test/Tirzepatide-LP"); await flush();
    for (const id of ["demoLandingBanner", "demoFunnelBanner", "demoCheckoutNote", "demoConfirmationNote", "demoUnavailable"]) {
      expect(h.$(id).textContent).toBe("");
      expect(h.$(id).hidden).toBe(true);
    }
    expect(h.document.documentElement.hasAttribute("data-lp-demo-enabled")).toBe(false);
  });

  it("renders every medication price from the shared config and uses honest unknown-shipping wording", async () => {
    const h = harness("https://example.test/Tirzepatide-LP"); await flush();
    for (const el of h.document.querySelectorAll("[data-lp-price]")) {
      const plan = el.getAttribute("data-lp-price") as keyof typeof TIRZEPATIDE_LP_PLANS;
      expect(el.textContent).toBe(`$${TIRZEPATIDE_LP_PLANS[plan].price}`);
    }
    for (const el of h.document.querySelectorAll(".shipping-per")) expect(el.textContent).toBe("Calculated at next step");
    expect(h.$("sumShipping").textContent).toBe("Calculated at next step");
    expect(h.$("sumTotal").textContent).toBe("Calculated at next step");
    const billed = h.document.querySelectorAll("[data-lp-billed]");
    expect(billed).toHaveLength(4);
    for (const el of billed) {
      const plan = el.getAttribute("data-lp-billed") as keyof typeof TIRZEPATIDE_LP_PLANS;
      expect(el.textContent).toBe(`Billed $${TIRZEPATIDE_LP_PLANS[plan].price} + shipping at checkout`);
      expect(el.hasAttribute("data-hj-suppress")).toBe(true);
      expect(el.hasAttribute("data-cs-mask")).toBe(true);
    }
    expect(page).not.toContain("$—");
    expect(page).not.toMatch(/price:\s*(?:149|299)\b/);
  });

  it("shows server-derived checkout and billed amounts, and accepts only the allowlisted updated order quote", async () => {
    const h = harness(); await h.checkout();
    expect(h.$("sumPlanPrice").textContent).toBe("$149.00");
    expect(h.$("sumShipping").textContent).toBe("$25.00");
    expect(h.$("sumTotal").textContent).toBe("$174.00");
    expect(h.initialization().getDisplayedQuote()).toMatchObject({ state: "Georgia", plan: "monthly", medication_cents: 14900, shipping_fee: "25.00", total: "174.00" });
    const update = Object.freeze({ served: true, state: "Georgia", plan: "monthly", medication_cents: 14900, shipping_fee: "30.00", total: "179.00" });
    h.initialization().onOrderQuoteChanged(update);
    expect(h.initialization().getDisplayedQuote()).toBe(update);
    expect(h.$("sumShipping").textContent).toBe("$30.00");
    expect(h.$("sumTotal").textContent).toBe("$179.00");
    for (const el of h.document.querySelectorAll('[data-lp-billed="monthly"]')) expect(el.textContent).toBe("Billed $179 at checkout");
    expect(h.api.submit).not.toHaveBeenCalled();
  });

  it.each(["Yes", "No", "Not sure"])("retains the exact new medication_choice answer %s in the unchanged payload field", async value => {
    const h = harness(); await flush();
    h.document.querySelector(`[data-field="med"] [data-value="${value}"]`)!.fire("click");
    await h.checkout(); await h.next();
    expect((h.api.submit.mock.calls[0][0] as any).medication_choice).toBe(value);
    expect(h.document.querySelector('[data-screen="q-medchoice"]')!.querySelector("h2")!.textContent).toBe("If our doctor recommends it, are you open to another GLP-1 option?");
  });

  it("uses the same five-minute Phase 2 estimate in its intro and every Phase 2 footer", async () => {
    const h = harness(); await h.checkout(); await h.next();
    expect(h.screen()).toBe("p2-intro");
    expect(h.document.querySelector("[data-phase2-time]")!.textContent).toBe("about 5 minutes");
    let screens = 0;
    while (h.screen()?.startsWith("p2-")) {
      expect(h.$("fnFootNote").textContent).toBe("Demo data only — no clinical submission.");
      screens++; await h.next();
    }
    expect(screens).toBeGreaterThan(9);
    expect(h.screen()).toBe("v-confirm");
    const P2 = JSON.parse(funnelScript.match(/var P2 = (\[[^;]+\]);/)![1]) as string[];
    const context = createContext({ demoEnabled: false, demoInfo: null, P2, FOOT_NOTES: {}, netvalveSandboxReceipt: () => false });
    const time = funnelScript.match(/var PHASE2_TIME = "[^"]+";/)![0];
    const note = funnelScript.slice(funnelScript.indexOf("        function defaultNote(id)"), funnelScript.indexOf("        function show()"));
    runInContext(time + note, context);
    for (const id of P2) expect(runInContext(`defaultNote(${JSON.stringify(id)})`, context)).toContain("Phase 2 · about 5 minutes ·");
  });
});
