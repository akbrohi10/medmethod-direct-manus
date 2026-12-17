import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { createContext, runInContext } from "node:vm";
import { describe, expect, it, vi } from "vitest";
import { DEFERRED_BILLING_CONSENT, DEFERRED_BILLING_CONSENT_VERSION } from "../shared/tirzepatideDeferred";
import { TIRZEPATIDE_LP_PLANS } from "../shared/tirzepatideLpPlans";

const page = readFileSync(resolve(import.meta.dirname, "../client/public/tirzepatide-lp.html"), "utf8");
const inlineScripts = [...page.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/g)].map(match => match[1]);
const bootstrap = inlineScripts.find(script => script.includes("var params = new URLSearchParams"))!;
const funnelScript = inlineScripts.find(script => script.includes("var QUIZ ="))!.replace("        bootstrapDeferredCheckout();", `
        window.__patientTest = {
          showCheckout: function(){idx=flow.indexOf("v-checkout");show();},
          cardSaved:cardSavedScreen, fillConfirm:fillConfirm, validate:validate,
          state:function(){return {cardSaved:cardSaved,orderVerified:orderVerified,flow:flow.slice(),idx:idx,completed:completed,normalDeferred:normalDeferred,statusOnly:deferredStatusOnly,saved:savedCardResult};},
          sign:function(){idx=flow.indexOf("p2-sign");$("sigName").value="Private Patient";advance();}
        };
        bootstrapDeferredCheckout();`).replace(".catch(function(){resumeUnavailable();});", ".catch(function(error){window.__restoreError=error.message;resumeUnavailable();});");
const demoInfo = () => ({ enabled: true, mode: "sandbox", expires_at: Date.now() + 60_000, checkout: "simulated" });

// Small, dependency-free DOM fixture. It runs inline code only: no network, browser,
// SDK, external scripts, tracker or provider posts are possible in these tests.
class Element {
  tagName: string;
  attrs = new Map<string, string>();
  children: Element[] = [];
  parent: Element | null = null;
  private inputValue = "";
  get value(): string { return this.inputValue; }
  set value(value: unknown) { this.inputValue = String(value); }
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
  get parentElement() { return this.parent; }
  get nextElementSibling(): Element | null { return this.parent?.children[this.parent.children.indexOf(this) + 1] || null; }
  get previousElementSibling(): Element | null { return this.parent?.children[this.parent.children.indexOf(this) - 1] || null; }
  append(...nodes: Element[]) { nodes.forEach(node => this.appendChild(node)); }
  insertBefore(node: Element, ref: Element) { node.parent = this; this.children.splice(this.children.indexOf(ref), 0, node); return node; }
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
      if (piece.includes(":last-child") && el.parent?.children.at(-1) !== el) return false;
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
const SAVED = {orderId: "0d8a95a3-7a9d-43ac-9f5b-d9f31ff718ec", status: "pending_medical_review", cardSaved: true, paymentVerified: false, totalCents: 17400, shippingCents: 2500, card: null, message: ""};
function patientPage(demo = false, ready = true, restored?: unknown, failRestore = false) {
  const h = entryHarness(restored !== undefined || failRestore ? "https://example.test/resume#" + "A".repeat(43) : demo ? "https://example.test/tirzepatide-lp?prefill=demo" : "https://example.test/tirzepatide-lp");
  let callbacks: any;
  const api = {getDemoInfo: vi.fn(async () => demo ? demoInfo() : null),
    quote: vi.fn(async ({state, plan}: any) => ({state,plan,served:true,medication_cents:14900,shipping_fee:"25.00",total:"174.00"})),
    init: vi.fn(async (input: any) => {callbacks = input; if(!ready) input.onError("Card saving is unavailable"); return {status: ready ? "ready" : "unavailable"};}),
    submit: vi.fn(async () => ({status:"saved"})), complete: vi.fn(async () => ({status:"completed"})), getReceipt: vi.fn(() => null),
    getDeferredReadiness: vi.fn(async () => ({mode:"sandbox",enrollmentEnabled:ready,chargingEnabled:false})), resume: vi.fn(async () => { if (failRestore) throw new Error("Unavailable"); return restored; })};
  h.context.MmdTirzepatideLpApi=api;
  h.context.MmdTirzepatideLpDeferredBillingConsent={text:DEFERRED_BILLING_CONSENT,version:DEFERRED_BILLING_CONSENT_VERSION};
  const events = {emit:vi.fn(),screen:vi.fn()};h.context.MmdTirzepatideLpNeutralEvents=events;
  runInContext(funnelScript,h.context);
  return {...h,api,events,test:h.context.__patientTest,callbacks:()=>callbacks};
}
describe("normal deferred patient page — inline mock DOM only", () => {
  it("renders exact shared consent unselected, masked before insertion, without changing green layout", async () => {
    const h=patientPage();await flush();const checkbox=h.$("deferredBillingConsent");
    expect(checkbox.checked).toBe(false);expect(checkbox.getAttribute("data-consent-version")).toBe(DEFERRED_BILLING_CONSENT_VERSION);
    expect(checkbox.parent!.textContent).toBe(DEFERRED_BILLING_CONSENT);
    for(const node of [checkbox,checkbox.parent!,...checkbox.parent!.children]) {
      expect(node.hasAttribute("data-hj-suppress")).toBe(true);expect(node.hasAttribute("data-cs-mask")).toBe(true);
    }
    expect(h.document.querySelectorAll("[data-lp-billed]").every(el=>el.textContent.includes("Only after approval"))).toBe(true);
    expect(h.$("sumTotal").previousElementSibling!.textContent).toBe("Total only after medical approval");
    expect(page).toContain('class="btn teal fn-continue"');
  });
  it("normal unavailable checkout cannot continue, submit, or pretend saved", async () => {
    const h=patientPage(false,false);await flush();h.$("shipState").value="Texas";h.test.showCheckout();await flush();
    expect(h.$("fnContinue").disabled).toBe(true);expect(h.$("fnError").textContent).toContain("Card saving is unavailable");
    h.$("fnContinue").fire("click");await flush();expect(h.api.submit).not.toHaveBeenCalled();
    expect(h.test.state().cardSaved).toBe(false);expect(h.test.state().orderVerified).toBe(false);
  });
  it("saved callback adds all original Phase 2 screens without paid events", async () => {
    const h=patientPage();await flush();h.test.cardSaved(SAVED);const state=h.test.state();
    expect(state.cardSaved).toBe(true);expect(state.orderVerified).toBe(false);expect(state.flow).toContain("p2-consents");expect(state.flow).toContain("p2-sign");
    expect(h.$("p2PaymentStatus").textContent).toBe("Card saved — no payment collected");
    expect(h.events.emit).not.toHaveBeenCalledWith("payment_success");expect(h.api.getReceipt()).toBeNull();
    expect(h.$("consentTele").checked).toBe(false);expect(h.$("consentComp").checked).toBe(false);expect(h.$("consentTerms").checked).toBe(false);
  });
  it("submits saved medical file then confirms awaiting approval, not payment or fulfillment", async () => {
    const h=patientPage();await flush();h.test.cardSaved(SAVED);h.test.sign();await flush();
    expect(h.api.complete).toHaveBeenCalledOnce();expect(h.test.state().completed).toBe(true);expect(h.test.state().orderVerified).toBe(false);
    const confirm=h.document.querySelector('[data-screen="v-confirm"]')!;
    expect(confirm.querySelector(".r-title")!.textContent).toBe("Medical file received — awaiting approval. No payment collected.");
    expect(confirm.textContent).not.toContain("full refund");expect(confirm.textContent).not.toContain("prescription goes to the pharmacy");
    expect(h.$("confTotal").textContent).toBe("$174.00");expect(h.api.getReceipt()).toBeNull();
  });
  it("rejects false saved/paid callbacks and cannot submit medical before card saving", async () => {
    const h=patientPage();await flush();h.test.cardSaved({...SAVED,paymentVerified:true,status:"paid"});
    expect(h.test.state().cardSaved).toBe(false);expect(h.test.state().orderVerified).toBe(false);
    h.test.sign();await flush();expect(h.api.complete).not.toHaveBeenCalled();
  });
  it("authorized demo retains original checkout copy, simulated display and consents", async () => {
    const h=patientPage(true);await flush();
    expect(h.document.getElementById("deferredBillingConsent")).toBeNull();expect(h.$("demoCheckoutNote").textContent).toContain("Simulated checkout");
    expect(h.$("cardNum").textContent).toBe("4012 8888 8888 1881");expect(h.$("consentTele").checked).toBe(true);
    expect(h.$("p2PaymentStatus").textContent).toBe("Simulated checkout complete — thank you");
    expect(h.document.querySelectorAll("[data-lp-billed]").some(el=>el.textContent.includes("at checkout"))).toBe(true);
  });
});
describe("missing transport fail closed", () => {
  it("still explains after-approval terms and shows disabled saving consent without any SDK or input fallback", async () => {
    const h=entryHarness("https://example.test/tirzepatide-lp");runInContext(funnelScript,h.context);await flush();
    expect(h.$("deferredBillingConsent").checked).toBe(false);expect(h.$("deferredBillingConsent").disabled).toBe(true);
    expect(h.$("deferredBillingConsent").parent!.textContent).toContain("Card saving is unavailable");
    expect(h.$("sumTotal").previousElementSibling!.textContent).toBe("Total only after medical approval");
    expect(h.document.querySelectorAll("[data-lp-billed]").every(el=>el.textContent.includes("Only after approval"))).toBe(true);
    h.context.__patientTest.showCheckout();expect(h.$("fnContinue").disabled).toBe(true);expect(h.$("fnError").textContent).toContain("Card saving is unavailable");
    expect(h.$("cardNum").querySelector("input")).toBeNull();expect(h.$("cardNum").querySelector("iframe")).toBeNull();
  });
});

const RESTORE_PHASE1 = { first_name:"Private",last_name:"Patient",email:"restore@example.invalid",phone:"+15555555555",date_of_birth:"1985-01-15",state:"Texas",biological_sex:"Male",primary_goal:"Sustainable Weight Loss",pregnancy_breastfeeding:"",height_feet:5,height_inches:10,weight_lbs:200,goal_weight_lbs:180,medical_conditions:[],recent_upcoming_surgery:"No",surgery_details:"",prior_glp1_use:"Never Taken",medication_choice:"Tirzepatide",plan:"monthly",shipping_address_line1:"123 Test Street",shipping_city:"Austin",shipping_state:"Texas",shipping_zip:"78701" };
function restoredFile(status:string) {
  const pending=["pending_medical_review","pending_approval"].includes(status);
  return { phase1:RESTORE_PHASE1,auth:{},status:pending?"pending":"status",deferred:{...SAVED,status,cardSaved:!["setup_uncertain","awaiting_card_setup"].includes(status),paymentVerified:status==="paid",message:`Service-confirmed ${status}. Contact the Care Team; not a fulfillment confirmation.`} };
}
describe("private resume — actual inline page behavior", () => {
  it("restores pending medical into original Phase 2 without setup, paid state, analytics or auto-consents", async () => {
    const result=restoredFile("pending_medical_review"),h=patientPage(false,false,result);await flush();
    expect(h.context.__restoreError).toBeUndefined();
    expect(h.api.resume).toHaveBeenCalledWith("A".repeat(43));expect(h.location.hash).toBe("");
    const state=h.test.state();expect(state.normalDeferred).toBe(true);expect(state.cardSaved).toBe(true);expect(state.orderVerified).toBe(false);
    expect(state.flow[state.idx]).toBe("p2-intro");expect(state.completed).toBe(false);
    expect(h.$("p2PaymentStatus").parentElement!.nextElementSibling!.textContent).toBe(result.deferred.message);
    for(const id of ["consentTele","consentComp","consentTerms","deferredBillingConsent"])expect(h.$(id).checked).toBe(false);
    expect(h.api.init).not.toHaveBeenCalled();expect(h.api.submit).not.toHaveBeenCalled();expect(h.api.complete).not.toHaveBeenCalled();expect(h.api.quote).not.toHaveBeenCalled();
    expect(h.events.emit).not.toHaveBeenCalled();expect(h.events.screen).not.toHaveBeenCalled();
  });
  it("restored pending medical continues to submit without checkout or restored analytics", async () => {
    const h=patientPage(false,true,restoredFile("pending_medical_review"));await flush();h.test.sign();await flush();
    expect(h.api.complete).toHaveBeenCalledOnce();expect(h.api.submit).not.toHaveBeenCalled();expect(h.api.init).not.toHaveBeenCalled();
    expect(h.test.state().completed).toBe(true);expect(h.test.state().orderVerified).toBe(false);
    const confirm=h.document.querySelector('[data-screen="v-confirm"]')!;
    expect(confirm.querySelector(".r-sub")!.textContent).toContain("submitted for review");
    expect(confirm.querySelector(".r-sub")!.textContent).not.toContain("pending_medical_review");
    expect(h.events.emit).not.toHaveBeenCalled();expect(h.events.screen).not.toHaveBeenCalled();
  });
  it.each(["pending_approval","paid","rejected","declined","charge_uncertain","setup_uncertain","awaiting_card_setup"])("restores %s as safe status only without opening checkout/medical or inventing fulfillment", async status => {
    const result=restoredFile(status),h=patientPage(false,false,result);await flush();const state=h.test.state();
    expect(state.flow).toEqual(["v-confirm"]);expect(state.statusOnly).toBe(true);expect(state.normalDeferred).toBe(true);expect(state.orderVerified).toBe(false);
    expect(state.cardSaved).toBe(result.deferred.cardSaved);expect(state.completed).toBe(status==="pending_approval");
    const confirm=h.document.querySelector('[data-screen="v-confirm"]')!;
    expect(confirm.querySelector(".r-title")!.textContent).toBe("Order status");expect(confirm.querySelector(".r-sub")!.textContent).toBe(result.deferred.message);
    expect(confirm.textContent).not.toContain("prescription goes to the pharmacy");expect(confirm.textContent).not.toContain("full refund");expect(confirm.textContent).not.toContain("nothing else is needed");
    expect(h.$("confTotal").textContent).toBe("$174.00");expect(h.$("fnStepLabel").textContent).toBe("Order status");
    h.$("fnBack").fire("click");h.$("fnContinue").fire("click");await flush();expect(h.test.state().flow).toEqual(["v-confirm"]);
    for(const fn of [h.api.init,h.api.submit,h.api.complete,h.api.quote,h.events.emit,h.events.screen])expect(fn).not.toHaveBeenCalled();expect(h.api.getReceipt()).toBeNull();
  });
  it("failed restore stays on a safe unavailable-status screen, not a fresh checkout", async () => {
    const h=patientPage(false,false,undefined,true);await flush();
    expect(h.test.state().flow).toEqual(["v-confirm"]);expect(h.test.state().orderVerified).toBe(false);expect(h.test.state().cardSaved).toBe(false);
    const confirm=h.document.querySelector('[data-screen="v-confirm"]')!;expect(confirm.textContent).toContain("Order status unavailable");expect(confirm.textContent).toContain("do not retry card setup or payment");
    expect(h.$("confTotal").textContent).toBe("Unconfirmed");expect(h.api.init).not.toHaveBeenCalled();expect(h.api.submit).not.toHaveBeenCalled();expect(h.events.screen).not.toHaveBeenCalled();
  });
  it("preserves historical nondeferred paid restore into Phase 2", async () => {
    const h=patientPage(false,true,{phase1:RESTORE_PHASE1,auth:{},status:"paid"});await flush();
    expect(h.context.__restoreError).toBeUndefined();
    expect(h.test.state().normalDeferred).toBe(false);expect(h.test.state().orderVerified).toBe(true);expect(h.test.state().cardSaved).toBe(false);expect(h.test.state().flow[h.test.state().idx]).toBe("p2-intro");
    expect(h.events.emit).not.toHaveBeenCalled();expect(h.api.init).not.toHaveBeenCalled();expect(h.api.submit).not.toHaveBeenCalled();
  });
});

describe("private resume medical feedback", () => {
  it("shows sanitized unconfirmed submission feedback and never claims completion", async () => {
    const h=patientPage(false,true,restoredFile("pending_medical_review"));await flush();
    h.api.complete.mockRejectedValue(new Error("PRIVATE MEDICAL CONTACT PROVIDER BODY"));
    h.test.sign();await flush();
    expect(h.$("fnError").textContent).toContain("We couldn't confirm your medical-file submission");
    expect(h.$("fnError").textContent).toContain("Do not submit it again");
    expect(h.$("fnError").textContent).not.toContain("PRIVATE MEDICAL");
    expect(h.test.state().completed).toBe(false);expect(h.api.complete).toHaveBeenCalledOnce();
    expect(h.events.emit).not.toHaveBeenCalled();expect(h.api.submit).not.toHaveBeenCalled();
  });
});
