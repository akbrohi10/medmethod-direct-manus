import { afterEach, describe, expect, it, vi } from "vitest";
import {
  createTirzepatideLpNetvalveTransport,
  TIRZEPATIDE_LP_NETVALVE_QUOTE_CHANGED_MESSAGE,
  loadTirzepatideLpNetvalveSdk,
  type TirzepatideLpNetvalveBrowser,
  type TirzepatideLpNetvalveFields,
  type TirzepatideLpNetvalveOptions,
  type TirzepatideLpNetvalveRpc,
  type RedesignRecovery,
} from "../client/src/redesign/components/glp1-intake-transport";
import type { RedesignGlp1Phase1 } from "../client/src/redesign/components/glp1-intake-validation";
import type { TirzepatideLpQuote } from "../client/tirzepatide-lp-transport";
import { TIRZEPATIDE_LP_NETVALVE_ENVIRONMENTS } from "../shared/tirzepatideLpNetvalveEnvironments";

const DECLINED = "Your card was declined. You were not charged. Please try another card or call us at (888) 362-7011.";
const UNCERTAIN = "We could not confirm your payment yet. Do not pay again. Check payment status or call (888) 362-7011.";
const CHECKOUT = "7c7a399f-0dcc-49a5-81f3-fcc7d58ec215";
const NEXT = "078d6c5f-0b3f-4d6b-9f39-b2dc12ef8617";
const INTERNAL = "0d8a95a3-7a9d-43ac-9f5b-d9f31ff718ec";
const SESSION = "735be51c-350a-4d91-af8a-f26300804a9b";
const AUTH_TOKEN = "a".repeat(43);
const CONFIG = { provider: "netvalve" as const, mode: "sandbox" as const };
const FIELDS: TirzepatideLpNetvalveFields = {
  ...CONFIG,
  scriptSrc: `https://tokenfield.uat.sandbox-netvalve.com/sdk/index.Nyitz3U2.js?version=Nyitz3U2&paymentToken=${SESSION}&jwtToken=sdk-session-only`,
  integrity: `sha384-${"A".repeat(64)}`,
  paymentToken: SESSION,
};
const ORDER = {
  internalOrderUUID: INTERNAL,
  paypalOrderId: `NV${INTERNAL.replace(/-/g, "").toUpperCase()}`,
  paymentToken: AUTH_TOKEN,
  amount: "164.73",
  shipping_fee: "15.73",
  mode: "sandbox" as const,
  is_test: true,
};
const RECEIPT = {
  ...ORDER,
  provider: "netvalve" as const,
  captureId: "1",
  status: "COMPLETED" as const,
};
const AUTH = {
  clientCheckoutUUID: CHECKOUT,
  paymentToken: AUTH_TOKEN,
  paypalOrderId: ORDER.paypalOrderId,
};
const PHASE1: RedesignGlp1Phase1 = {
  first_name: "Synthetic", last_name: "Patient", email: "synthetic@example.invalid", phone: "+14045550123", date_of_birth: "1985-01-15",
  state: "Georgia", biological_sex: "Female", primary_goal: "Improve Metabolic Health", pregnancy_breastfeeding: "No",
  height_feet: 5, height_inches: 6, weight_lbs: 220, goal_weight_lbs: 170, medical_conditions: [],
  recent_upcoming_surgery: "No", surgery_details: "", prior_glp1_use: "Never Taken", medication_choice: "semaglutide",
  drug: "semaglutide", plan: "monthly", size: "", source: "redesign", shipping_address_line1: "123 Synthetic St",
  shipping_address_line2: "", shipping_city: "Atlanta", shipping_state: "Georgia", shipping_zip: "30301", care_selection: "weight-only",
};
function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((yes, no) => {
    resolve = yes;
    reject = no;
  });
  return { promise, resolve, reject };
}
/** Deliberately no .value, iframe internals, storage, network, or native navigation. */
class ElementMock extends EventTarget {
  readonly nodeType = 1;
  readonly attributes = new Map<string, string>();
  readonly children: ElementMock[] = [];
  parentElement: ElementMock | null = null;
  shadowRoot: null = null;
  textContent = "";
  src = "";
  integrity = "";
  crossOrigin = "";
  referrerPolicy = "";
  type = "";
  async = false;
  hidden = false;
  tabIndex = 0;
  noValidate = false;
  constructor(readonly tagName: string) {
    super();
  }
  get id() {
    return this.attributes.get("id") ?? "";
  }
  set id(value: string) {
    this.attributes.set("id", value);
  }
  get className() {
    return this.attributes.get("class") ?? "";
  }
  set className(value: string) {
    this.attributes.set("class", value);
  }
  classList = {
    contains: (name: string) => this.className.split(" ").includes(name),
  };
  setAttribute(name: string, value: string) {
    this.attributes.set(name, value);
  }
  hasAttribute(name: string) {
    return this.attributes.has(name);
  }
  remove = vi.fn(() => {
    if (this.parentElement) {
      const siblings = this.parentElement.children;
      siblings.splice(siblings.indexOf(this), 1);
    }
    this.parentElement = null;
  });
  append(...nodes: ElementMock[]) {
    for (const node of nodes) {
      if (node.parentElement) node.remove();
      node.parentElement = this;
      this.children.push(node);
    }
  }
  appendChild(node: ElementMock) {
    this.append(node);
    return node;
  }
  insertBefore(node: ElementMock, reference: ElementMock) {
    node.parentElement = this;
    this.children.splice(this.children.indexOf(reference), 0, node);
  }
  replaceChildren(...nodes: ElementMock[]) {
    for (const old of this.children) old.parentElement = null;
    this.children.splice(0);
    this.append(...nodes);
  }
  contains(node: ElementMock): boolean {
    return this === node || this.children.some(child => child.contains(node));
  }
  matches(selector: string): boolean {
    return (
      selector === "*" ||
      (selector.startsWith("#") && this.id === selector.slice(1)) ||
      this.tagName.toLowerCase() === selector.toLowerCase()
    );
  }
  closest(selector: string): ElementMock | null {
    return this.matches(selector)
      ? this
      : (this.parentElement?.closest(selector) ?? null);
  }
  querySelectorAll(selector: string): ElementMock[] {
    const selectors = selector.split(",");
    return this.children.flatMap(child => [
      ...(selectors.some(value => child.matches(value)) ? [child] : []),
      ...child.querySelectorAll(selector),
    ]);
  }
  querySelector(selector: string) {
    return this.querySelectorAll(selector)[0] ?? null;
  }
}
function domHarness() {
  const root = new ElementMock("MAIN");
  const head = new ElementMock("HEAD");
  const parent = new ElementMock("SECTION");
  const shipping = new ElementMock("INPUT");
  shipping.id = "shipAddress";
  const numberRoot = new ElementMock("DIV");
  numberRoot.className = "fn-field";
  const row = new ElementMock("DIV");
  row.className = "fn-row";
  const number = new ElementMock("DIV");
  number.id = "cardNum";
  const expiry = new ElementMock("DIV");
  expiry.id = "cardExp";
  const cvc = new ElementMock("DIV");
  cvc.id = "cardCvc";
  numberRoot.append(new ElementMock("LABEL"), number);
  for (const node of [expiry, cvc]) {
    const field = new ElementMock("DIV");
    field.className = "fn-field";
    field.append(new ElementMock("LABEL"), node);
    row.append(field);
  }
  parent.append(shipping, numberRoot, row);
  root.append(parent);
  const scripts: ElementMock[] = [];
  const appendChild = vi.fn((script: ElementMock) => {
    scripts.push(script);
    return head.appendChild(script);
  });
  const observers: {
    callback: MutationCallback;
    observe: ReturnType<typeof vi.fn>;
  }[] = [];
  class Observer {
    constructor(callback: MutationCallback) {
      observers.push({ callback, observe: this.observe });
    }
    observe = vi.fn();
    disconnect = vi.fn();
    takeRecords() {
      return [];
    }
  }
  const document = {
    scripts,
    head: { appendChild },
    createElement: vi.fn((name: string) => new ElementMock(name.toUpperCase())),
    querySelector: (selector: string) => root.querySelector(selector),
    getElementById: (id: string) => root.querySelector(`#${id}`),
    createEvent: () => new Event("submit", { bubbles: true, cancelable: true }),
  } as unknown as Document;
  const events = new EventTarget();
  const browser: TirzepatideLpNetvalveBrowser = {
    document,
    crypto: { randomUUID: vi.fn((): ReturnType<Crypto["randomUUID"]> => CHECKOUT) },
    MutationObserver: Observer as unknown as typeof MutationObserver,
    addEventListener: events.addEventListener.bind(
      events
    ) as Window["addEventListener"],
    removeEventListener: events.removeEventListener.bind(
      events
    ) as Window["removeEventListener"],
  };
  return {
    browser,
    root,
    parent,
    numberRoot,
    row,
    number,
    expiry,
    cvc,
    shipping,
    scripts,
    appendChild,
    observers,
    events,
  };
}
function harness(
  onConfirmedPayment?: Parameters<
    typeof createTirzepatideLpNetvalveTransport
  >[0]["onConfirmedPayment"],
  mode: TirzepatideLpNetvalveFields["mode"] = "sandbox"
) {
  const dom = domHarness();
  const config = { ...CONFIG, mode };
  const fields = {
    ...FIELDS,
    mode,
    scriptSrc: mode === "sandbox" ? FIELDS.scriptSrc : FIELDS.scriptSrc.replace(
      "https://tokenfield.uat.sandbox-netvalve.com",
      "https://tokenfield.netvalve.com"
    ),
  };
  const order = { ...ORDER, mode, is_test: mode === "sandbox" };
  const receipt = { ...RECEIPT, mode, is_test: mode === "sandbox" };
  let callbacks!: TirzepatideLpNetvalveOptions;
  const methods = {
    validateFields: vi.fn(async () => true),
    allFieldsTokenized: vi.fn(() => true),
  };
  const tokenize = vi.fn(() => callbacks.onSubmitPayment(SESSION));
  const sdk = {
    initTokenFields: vi.fn(async (options: TirzepatideLpNetvalveOptions) => {
      callbacks = options;
      const form = dom.root.querySelector(options.formSelector)!;
      // Mock documented SDK submit interception; only the SDK callback returns a token.
      form.addEventListener("submit", event => {
        event.preventDefault();
        tokenize();
      });
      const event = new Event("all-fields-ready");
      Object.defineProperty(event, "detail", { value: { success: true } });
      dom.events.dispatchEvent(event);
      return methods;
    }),
  };
  const rpc = {
    config: { query: vi.fn(async () => config) },
    netvalveFields: { query: vi.fn(async () => fields) },
    quote: {
      query: vi.fn(async () => ({
        served: true,
        state: "Georgia",
        plan: "monthly" as const,
        medication_cents: 14900,
        shipping_fee: "15.73",
        total: "164.73",
      })),
    },
    createOrder: { mutate: vi.fn(async () => order) },
    capture: { mutate: vi.fn(async () => receipt) },
    status: { mutate: vi.fn(async () => receipt) },
    retryDeclined: { mutate: vi.fn(async () => ({ checkout_uuid: NEXT })) },
    complete: { mutate: vi.fn(async () => ({ status: "completed" as const })) },
    restore: {
      mutate: vi.fn(async () => ({
        phase1: PHASE1,
        auth: AUTH,
        status: "paid" as const,
      })),
    },
    resume: {
      mutate: vi.fn(async () => ({
        phase1: PHASE1,
        auth: AUTH,
        status: "paid" as const,
      })),
    },
  };
  const input = structuredClone(PHASE1);
  const dependencies = {
    containers: { number: "#cardNum", expiry: "#cardExp", cvc: "#cardCvc" },
    getPhase1: vi.fn(() => input),
    onBusy: vi.fn(),
    onError: vi.fn(),
    onVerified: vi.fn(),
    onPaymentAttempt: vi.fn(),
  };
  const onAbandonUnchargedOrder = vi.fn();
  const getCheckoutUUID = vi.fn(() => CHECKOUT);
  const api = createTirzepatideLpNetvalveTransport({
    rpc: rpc as TirzepatideLpNetvalveRpc,
    browser: dom.browser,
    onConfirmedPayment,
    onAbandonUnchargedOrder,
    getCheckoutUUID,
  });
  async function initialize() {
    const ready = api.initialize(dependencies);
    await vi.waitFor(() => expect(dom.scripts).toHaveLength(1));
    dom.browser.Netvalve = sdk;
    dom.scripts[0].dispatchEvent(new Event("load"));
    expect(await ready).toEqual({ status: "ready" });
  }
  return {
    ...dom,
    api,
    config,
    fields,
    order,
    receipt,
    rpc,
    sdk,
    methods,
    tokenize,
    input,
    dependencies,
    initialize,
    onAbandonUnchargedOrder,
    getCheckoutUUID,
    get callbacks() {
      return callbacks;
    },
  };
}
// All RPC, browser and SDK calls below are mocked; there is no provider,
// database, credentials, script download, payment, message or network dependency.
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

describe("real redesign adapter server-selected Live and Sandbox mode binding", () => {
  const modes = ["sandbox", "live"] as const;
  const otherMode = (mode: (typeof modes)[number]) => mode === "live" ? "sandbox" : "live";
  const liveFields: TirzepatideLpNetvalveFields = {
    ...FIELDS,
    mode: "live",
    scriptSrc: FIELDS.scriptSrc.replace(
      "https://tokenfield.uat.sandbox-netvalve.com",
      "https://tokenfield.netvalve.com"
    ),
  };

  it.each(modes)("creates and captures only exact %s mode/is_test and confirms once", async mode => {
    const confirmed = vi.fn();
    const h = harness(confirmed, mode);
    expect(h.api.getPaymentMode()).toBeNull();
    expect(h.rpc.config.query).not.toHaveBeenCalled();
    await h.initialize();
    expect(h.api.getPaymentMode()).toBe(mode);
    expect(h.scripts[0].src).toBe(h.fields.scriptSrc);
    expect(h.scripts[0].integrity).toBe(FIELDS.integrity);
    expect(h.scripts[0].crossOrigin).toBe("anonymous");
    expect(h.scripts[0].referrerPolicy).toBe("no-referrer");
    expect(h.rpc.config.query.mock.calls).toEqual([[{ demo_mode: false }]]);
    expect(h.rpc.netvalveFields.query.mock.calls).toEqual([[]]);
    const note = h.root.querySelector("form")!.querySelector("p")!.textContent;
    if (mode === "sandbox") expect(note).toBe("NetValve Sandbox — test cards only. No real charge.");
    else {
      expect(note).toBe("Secure card payment — live checkout. Your card will be charged when you complete your order.");
      expect(note).not.toMatch(/Sandbox|test cards|No real charge/i);
    }
    expect(await h.api.submit(PHASE1)).toEqual({ status: "verified", orderID: ORDER.paypalOrderId });
    expect(h.rpc.createOrder.mutate.mock.calls).toEqual([[{
      checkout_uuid: CHECKOUT, phase1: PHASE1, demo_mode: false,
    }]]);
    expect(h.rpc.capture.mutate.mock.calls).toEqual([[{ ...AUTH, netvalvePaymentToken: SESSION }]]);
    expect(h.api.getReceipt()).toMatchObject({ provider: "netvalve", mode, is_test: mode === "sandbox", status: "COMPLETED" });
    expect(h.api.getReceipt()).not.toHaveProperty("paymentToken");
    expect(confirmed).toHaveBeenCalledOnce();
    expect(h.dependencies.onVerified).toHaveBeenCalledOnce();
    h.callbacks.onSubmitPayment(SESSION);
    expect(await h.api.submit(PHASE1)).toEqual({ status: "blocked", reason: "verified" });
    await h.api.complete({});
    await h.api.complete({});
    expect(h.rpc.createOrder.mutate).toHaveBeenCalledOnce();
    expect(h.rpc.capture.mutate).toHaveBeenCalledOnce();
    expect(h.rpc.complete.mutate).toHaveBeenCalledOnce();
    expect(confirmed).toHaveBeenCalledOnce();
    expect(h.appendChild).toHaveBeenCalledOnce();
  });

  it.each(modes)("rejects %s config with the opposite fields mode before any DOM or SDK work", async mode => {
    const h = harness(undefined, mode);
    h.rpc.netvalveFields.query.mockResolvedValue(mode === "live" ? FIELDS : liveFields);
    expect(await h.api.initialize(h.dependencies)).toEqual({ status: "error" });
    expect(h.rpc.config.query).toHaveBeenCalledOnce();
    expect(h.rpc.netvalveFields.query).toHaveBeenCalledOnce();
    expect(h.appendChild).not.toHaveBeenCalled();
    expect(h.sdk.initTokenFields).not.toHaveBeenCalled();
    expect(h.number.children).toHaveLength(0);
    expect(h.root.querySelector("form")).toBeNull();
    expect(h.rpc.createOrder.mutate).not.toHaveBeenCalled();
    expect(h.rpc.capture.mutate).not.toHaveBeenCalled();
    expect(await h.api.submit(PHASE1)).toEqual({ status: "blocked", reason: "not-ready" });
  });

  it.each(modes)("ignores URL, global and extra client flags rather than selecting %s authority", async mode => {
    const h = harness(undefined, mode);
    const readLocation = vi.fn(() => { throw new Error("unsigned URL must not be read"); });
    Object.defineProperty(h.browser, "location", { get: readLocation });
    const readMode = vi.fn(() => { throw new Error("client mode must not be read"); });
    Object.defineProperty(h.browser, "NETVALVE_MODE", { get: readMode });
    const api = createTirzepatideLpNetvalveTransport({
      rpc: h.rpc as TirzepatideLpNetvalveRpc,
      browser: h.browser,
      ...{ mode: otherMode(mode), demoMode: true, is_test: mode !== "sandbox" },
    });
    const initialized = api.initialize(h.dependencies);
    await vi.waitFor(() => expect(h.scripts).toHaveLength(1));
    h.browser.Netvalve = h.sdk;
    h.scripts[0].dispatchEvent(new Event("load"));
    expect(await initialized).toEqual({ status: "ready" });
    expect((await api.submit(PHASE1)).status).toBe("verified");
    expect(api.getReceipt()).toMatchObject({ mode, is_test: mode === "sandbox" });
    expect(readLocation).not.toHaveBeenCalled();
    expect(readMode).not.toHaveBeenCalled();
    expect(h.rpc.config.query).toHaveBeenCalledWith({ demo_mode: false });
  });

  it.each(modes)("freezes the validated %s config rather than rebinding a mutated response", async mode => {
    const h = harness(undefined, mode);
    await h.initialize();
    h.config.mode = otherMode(mode);
    h.fields.mode = otherMode(mode);
    h.rpc.config.query.mockResolvedValue({ ...CONFIG, mode: otherMode(mode) });
    expect(h.api.getPaymentMode()).toBe(mode);
    expect((await h.api.submit(PHASE1)).status).toBe("verified");
    expect(h.api.getReceipt()).toMatchObject({ mode, is_test: mode === "sandbox" });
    expect(h.rpc.config.query).toHaveBeenCalledOnce();
    expect(h.sdk.initTokenFields).toHaveBeenCalledOnce();
    expect(h.rpc.netvalveFields.query).toHaveBeenCalledOnce();
  });

  for (const mode of modes) {
    it.each([
      { mode: otherMode(mode), is_test: otherMode(mode) === "sandbox" },
      { mode, is_test: mode !== "sandbox" },
      { mode, is_test: "false" },
      { mode, is_test: undefined },
    ])(`rejects unbound ${mode} order %# before SDK tokenization or capture`, async invalid => {
      const h = harness(undefined, mode);
      await h.initialize();
      h.rpc.createOrder.mutate.mockResolvedValue({ ...h.order, ...invalid } as typeof h.order);
      expect(await h.api.submit(PHASE1)).toEqual({ status: "uncertain" });
      expect(h.tokenize).not.toHaveBeenCalled();
      expect(h.rpc.capture.mutate).not.toHaveBeenCalled();
      expect(h.api.getReceipt()).toBeNull();
      expect(await h.api.submit(PHASE1)).toEqual({ status: "blocked", reason: "uncertain" });
      expect(h.rpc.createOrder.mutate).toHaveBeenCalledOnce();
      expect(h.rpc.retryDeclined.mutate).not.toHaveBeenCalled();
    });

    it.each([
      { mode: otherMode(mode), is_test: otherMode(mode) === "sandbox" },
      { mode, is_test: mode !== "sandbox" },
      { mode, is_test: "false" },
      { simulated: true },
      { payment_verified: false },
      { provider: "paypal" },
    ])(`never promotes cross-mode or synthetic ${mode} receipt %#`, async invalid => {
      const confirmed = vi.fn();
      const h = harness(confirmed, mode);
      await h.initialize();
      h.rpc.capture.mutate.mockResolvedValue({ ...h.receipt, ...invalid } as typeof h.receipt);
      expect(await h.api.submit(PHASE1)).toEqual({ status: "uncertain" });
      expect(h.api.getReceipt()).toBeNull();
      expect(h.dependencies.onVerified).not.toHaveBeenCalled();
      expect(confirmed).not.toHaveBeenCalled();
      expect(await h.api.submit(PHASE1)).toEqual({ status: "blocked", reason: "uncertain" });
      await expect(h.api.complete({})).rejects.toThrow(UNCERTAIN);
      expect(h.rpc.capture.mutate).toHaveBeenCalledOnce();
      expect(h.rpc.complete.mutate).not.toHaveBeenCalled();
    });
  }

  it("retains one Live order/capture through rapid clicks and duplicate SDK callbacks", async () => {
    const confirmed = vi.fn();
    const h = harness(confirmed, "live");
    await h.initialize();
    h.tokenize.mockImplementation(() => {
      h.callbacks.onSubmitPayment(SESSION);
      h.callbacks.onSubmitPayment(SESSION);
    });
    const captured = deferred<typeof h.receipt>();
    h.rpc.capture.mutate.mockReturnValue(captured.promise);
    const first = h.api.submit(PHASE1);
    expect(await h.api.submit(PHASE1)).toEqual({ status: "blocked", reason: "busy" });
    await vi.waitFor(() => expect(h.rpc.capture.mutate).toHaveBeenCalledOnce());
    h.callbacks.onSubmitPayment(SESSION);
    expect(await h.api.submit(PHASE1)).toEqual({ status: "blocked", reason: "busy" });
    captured.resolve(h.receipt);
    expect((await first).status).toBe("verified");
    h.callbacks.onSubmitPayment(SESSION);
    expect(await h.api.submit(PHASE1)).toEqual({ status: "blocked", reason: "verified" });
    expect(h.rpc.createOrder.mutate).toHaveBeenCalledOnce();
    expect(h.rpc.capture.mutate).toHaveBeenCalledOnce();
    expect(h.tokenize).toHaveBeenCalledOnce();
    expect(confirmed).toHaveBeenCalledOnce();
  });

  it("stops Live capture before tokenization until the displayed order quote is reviewed", async () => {
    const h = harness(undefined, "live");
    let displayed: TirzepatideLpQuote = {
      served: true, state: "Georgia", plan: "monthly", medication_cents: 14900,
      shipping_fee: "10.00", total: "159.00",
    };
    Object.assign(h.dependencies, {
      getDisplayedQuote: () => displayed,
      onOrderQuoteChanged: (quote: TirzepatideLpQuote) => { displayed = quote; },
    });
    await h.initialize();
    expect(await h.api.submit(PHASE1)).toEqual({ status: "error" });
    expect(h.tokenize).not.toHaveBeenCalled();
    expect(h.rpc.capture.mutate).not.toHaveBeenCalled();
    expect(h.dependencies.onError).toHaveBeenLastCalledWith(TIRZEPATIDE_LP_NETVALVE_QUOTE_CHANGED_MESSAGE);
    expect(displayed).toMatchObject({ shipping_fee: ORDER.shipping_fee, total: ORDER.amount });
    expect((await h.api.submit(PHASE1)).status).toBe("verified");
    expect(h.rpc.createOrder.mutate).toHaveBeenCalledOnce();
    expect(h.rpc.capture.mutate).toHaveBeenCalledOnce();
    expect(h.api.getReceipt()).toMatchObject({ mode: "live", is_test: false });
  });

  it("allows only an exact Live decline to reconcile once without a second field session", async () => {
    const h = harness(undefined, "live");
    await h.initialize();
    h.rpc.capture.mutate.mockRejectedValueOnce(new Error(DECLINED));
    expect(await h.api.submit(PHASE1)).toEqual({ status: "declined" });
    expect((await h.api.submit(PHASE1)).status).toBe("verified");
    expect(h.rpc.retryDeclined.mutate).toHaveBeenCalledWith(AUTH);
    expect(h.rpc.createOrder.mutate).toHaveBeenLastCalledWith({
      checkout_uuid: NEXT, phase1: PHASE1, demo_mode: false,
    });
    expect(h.api.getReceipt()).toMatchObject({ mode: "live", is_test: false });
    expect(h.sdk.initTokenFields).toHaveBeenCalledOnce();
    expect(h.rpc.netvalveFields.query).toHaveBeenCalledOnce();
  });

  it.each(["createOrder", "capture"] as const)("never replays a lost Live %s response", async operation => {
    const h = harness(undefined, "live");
    await h.initialize();
    h.rpc[operation].mutate.mockRejectedValue(new Error("Lost response"));
    expect(await h.api.submit(PHASE1)).toEqual({ status: "uncertain" });
    expect(await h.api.submit(PHASE1)).toEqual({ status: "blocked", reason: "uncertain" });
    expect(h.rpc[operation].mutate).toHaveBeenCalledOnce();
    expect(h.rpc.retryDeclined.mutate).not.toHaveBeenCalled();
    expect(h.api.getReceipt()).toBeNull();
  });

  it("does not promote a Live capture arriving after the acknowledgement deadline", async () => {
    const confirmed = vi.fn();
    const h = harness(confirmed, "live");
    await h.initialize();
    vi.useFakeTimers();
    const captured = deferred<typeof h.receipt>();
    h.rpc.capture.mutate.mockReturnValue(captured.promise);
    const submitted = h.api.submit(PHASE1);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(await submitted).toEqual({ status: "uncertain" });
    captured.resolve(h.receipt);
    await vi.advanceTimersByTimeAsync(0);
    expect(h.api.getReceipt()).toBeNull();
    expect(confirmed).not.toHaveBeenCalled();
    expect(await h.api.submit(PHASE1)).toEqual({ status: "blocked", reason: "uncertain" });
    expect(h.rpc.capture.mutate).toHaveBeenCalledOnce();
    expect(vi.getTimerCount()).toBe(0);
  });

  it.each([
    { scriptSrc: liveFields.scriptSrc.replace("https:", "http:") },
    { scriptSrc: liveFields.scriptSrc.replace("tokenfield.netvalve.com", "tokenfield.netvalve.com.evil.test") },
    { scriptSrc: liveFields.scriptSrc.replace("tokenfield.netvalve.com", "sub.tokenfield.netvalve.com") },
    { scriptSrc: liveFields.scriptSrc.replace("tokenfield.netvalve.com", "tokenfield.netvalve.com:444") },
    { scriptSrc: liveFields.scriptSrc.replace("tokenfield.netvalve.com", "tokenfield.netvalve.com.") },
    { scriptSrc: liveFields.scriptSrc.replace("tokenfield.netvalve.com", "arbitrary.example.test") },
    { scriptSrc: FIELDS.scriptSrc },
    { scriptSrc: liveFields.scriptSrc.replace("https://", "https://user:password@") },
    { scriptSrc: liveFields.scriptSrc.replace("/sdk/index.", "/assets/index-") },
    { scriptSrc: `${liveFields.scriptSrc}#fragment` },
    { scriptSrc: `${liveFields.scriptSrc}&mode=live` },
    { scriptSrc: `${liveFields.scriptSrc}&paymentToken=${SESSION}` },
    { scriptSrc: `${liveFields.scriptSrc}&jwtToken=duplicate` },
    { scriptSrc: liveFields.scriptSrc.replace(SESSION, NEXT) },
    { integrity: SESSION },
    { integrity: "sha384-invalid" },
    { integrity: `sha384-${"A".repeat(64)} sha384-${"B".repeat(64)}` },
    { integrity: "" },
    { paymentToken: AUTH_TOKEN },
    { apiKey: "not-public" },
    { provider: "paypal" },
  ])("rejects unsafe Live SDK URL/SRI/fields %# with zero SDK work", async invalid => {
    const h = harness(undefined, "live");
    h.rpc.netvalveFields.query.mockResolvedValue({ ...liveFields, ...invalid } as typeof h.fields);
    expect(await h.api.initialize(h.dependencies)).toEqual({ status: "error" });
    expect(h.appendChild).not.toHaveBeenCalled();
    expect(h.sdk.initTokenFields).not.toHaveBeenCalled();
    expect(h.rpc.createOrder.mutate).not.toHaveBeenCalled();
    expect(h.rpc.capture.mutate).not.toHaveBeenCalled();
    expect(h.number.children).toHaveLength(0);
  });

  it.each(["scriptSrc", "integrity", "paymentToken", "mode"] as const)("rejects a fields %s getter without invoking it", async key => {
    const h = harness(undefined, "live");
    const getter = vi.fn(() => liveFields[key]);
    const invalid = Object.defineProperty({ ...liveFields }, key, { get: getter });
    h.rpc.netvalveFields.query.mockResolvedValue(invalid);
    expect(await h.api.initialize(h.dependencies)).toEqual({ status: "error" });
    expect(getter).not.toHaveBeenCalled();
    expect(h.appendChild).not.toHaveBeenCalled();
  });

  for (const mode of modes) {
    it.each([
      FIELDS.scriptSrc,
      liveFields.scriptSrc,
      "http://tokenfield.netvalve.com/already-present.js",
    ])(`rejects either known preloaded SDK host for ${mode} initialization: %s`, async src => {
      const h = harness(undefined, mode);
      const existing = new ElementMock("SCRIPT");
      existing.src = src;
      h.scripts.push(existing);
      expect(await h.api.initialize(h.dependencies)).toEqual({ status: "error" });
      expect(h.appendChild).not.toHaveBeenCalled();
      expect(h.sdk.initTokenFields).not.toHaveBeenCalled();
      expect(existing.remove).not.toHaveBeenCalled();
    });
  }

  it("does not adopt preexisting Live global SDK methods", async () => {
    const h = harness(undefined, "live");
    h.browser.Netvalve = h.sdk;
    expect(await h.api.initialize(h.dependencies)).toEqual({ status: "error" });
    expect(h.appendChild).not.toHaveBeenCalled();
    expect(h.sdk.initTokenFields).not.toHaveBeenCalled();
  });

  it("single-flights one Live document and refuses a second mode/session or transport", async () => {
    const h = harness(undefined, "live");
    const first = loadTirzepatideLpNetvalveSdk(h.browser, liveFields);
    expect(loadTirzepatideLpNetvalveSdk(h.browser, { ...liveFields })).toBe(first);
    await expect(loadTirzepatideLpNetvalveSdk(h.browser, FIELDS)).rejects.toThrow();
    await expect(loadTirzepatideLpNetvalveSdk(h.browser, {
      ...liveFields, paymentToken: NEXT, scriptSrc: liveFields.scriptSrc.replace(SESSION, NEXT),
    })).rejects.toThrow();
    await vi.waitFor(() => expect(h.scripts).toHaveLength(1));
    h.browser.Netvalve = h.sdk;
    h.scripts[0].dispatchEvent(new Event("load"));
    expect(await first).toBe(h.sdk);
    expect(h.appendChild).toHaveBeenCalledOnce();

    // A fresh adapter cannot claim an already-initialized card document.
    const mounted = harness(undefined, "live");
    await mounted.initialize();
    const other = createTirzepatideLpNetvalveTransport({ rpc: mounted.rpc as TirzepatideLpNetvalveRpc, browser: mounted.browser });
    expect(await other.initialize(mounted.dependencies)).toEqual({ status: "error" });
    expect(mounted.appendChild).toHaveBeenCalledOnce();
    expect(mounted.sdk.initTokenFields).toHaveBeenCalledOnce();
    expect(mounted.rpc.config.query).toHaveBeenCalledOnce();
  });
});

describe("verified historical restore is independent of the current checkout mode", () => {
  for (const mode of ["sandbox", "live"] as const) {
    for (const provider of ["netvalve", "paypal"] as const) {
      it.each(["restore", "resume"] as const)(`%s original paid ${provider} ${mode} record without reading current config or loading fields`, async method => {
        const confirmed = vi.fn();
        const h = harness(confirmed, mode === "sandbox" ? "live" : "sandbox");
        const legacy = provider === "paypal";
        const auth = { ...AUTH, paypalOrderId: legacy ? "OLDPAYPALORDER123" : ORDER.paypalOrderId };
        const checked = {
          internalOrderUUID: INTERNAL, paypalOrderId: auth.paypalOrderId,
          captureId: legacy ? "OLDCAPTURE123" : "12345", amount: ORDER.amount,
          shipping_fee: ORDER.shipping_fee, provider, mode, is_test: mode === "sandbox", status: "COMPLETED" as const,
        };
        h.rpc.config.query.mockRejectedValue(new Error("Current credentials unavailable"));
        h.rpc[method].mutate.mockResolvedValue({ phase1: PHASE1, auth, status: "paid" });
        h.rpc.status.mutate.mockResolvedValue(checked as unknown as typeof h.receipt);
        expect((await h.api[method](AUTH_TOKEN)).status).toBe("paid");
        expect(h.rpc.status.mutate).toHaveBeenCalledWith(auth);
        expect(h.api.getReceipt()).toEqual(checked);
        expect(h.api.getPaymentMode()).toBeNull();
        expect(await h.api.initialize(h.dependencies)).toEqual({ status: "unavailable" });
        expect(await h.api.submit(PHASE1)).toEqual({ status: "blocked", reason: "verified" });
        expect(await h.api.complete({ notes: "synthetic medical details" })).toEqual({ status: "completed" });
        expect(h.rpc.complete.mutate).toHaveBeenCalledWith({ auth, medical: { notes: "synthetic medical details" } });
        expect(h.rpc.config.query).not.toHaveBeenCalled();
        expect(h.rpc.netvalveFields.query).not.toHaveBeenCalled();
        expect(h.appendChild).not.toHaveBeenCalled();
        expect(h.rpc.createOrder.mutate).not.toHaveBeenCalled();
        expect(h.rpc.capture.mutate).not.toHaveBeenCalled();
        expect(confirmed).not.toHaveBeenCalled();
        expect(h.dependencies.onVerified).not.toHaveBeenCalled();
      });
    }
  }

  it.each(["sandbox", "live"] as const)("returns original completed %s record without re-completing or starting a checkout", async mode => {
    const h = harness(undefined, mode === "sandbox" ? "live" : "sandbox");
    h.rpc.resume.mutate.mockResolvedValue({ phase1: PHASE1, auth: AUTH, status: "completed" } as unknown as Awaited<ReturnType<typeof h.rpc.resume.mutate>>);
    h.rpc.status.mutate.mockResolvedValue({ ...RECEIPT, mode, is_test: mode === "sandbox" });
    expect((await h.api.resume(AUTH_TOKEN)).status).toBe("completed");
    expect(await h.api.complete({})).toEqual({ status: "completed" });
    expect(h.rpc.complete.mutate).not.toHaveBeenCalled();
    expect(h.rpc.config.query).not.toHaveBeenCalled();
    expect(h.appendChild).not.toHaveBeenCalled();
    expect(h.rpc.createOrder.mutate).not.toHaveBeenCalled();
    expect(h.rpc.capture.mutate).not.toHaveBeenCalled();
  });

  it.each([
    { mode: "live", is_test: true },
    { mode: "sandbox", is_test: false },
    { mode: "live", is_test: false, simulated: true },
    { mode: "sandbox", is_test: true, simulated: true },
    { mode: "live", is_test: false, payment_verified: false },
    { mode: "live", is_test: false, paypalOrderId: "NVFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFF" },
  ])("rejects unverified or synthetic original NetValve records %#", async invalid => {
    const h = harness(undefined, "live");
    h.rpc.status.mutate.mockResolvedValue({ ...RECEIPT, ...invalid } as typeof h.receipt);
    await expect(h.api.restore(AUTH_TOKEN)).rejects.toThrow(UNCERTAIN);
    expect(h.api.getReceipt()).toBeNull();
    expect(h.rpc.config.query).not.toHaveBeenCalled();
    expect(h.rpc.capture.mutate).not.toHaveBeenCalled();
    expect(h.appendChild).not.toHaveBeenCalled();
    await expect(h.api.complete({})).rejects.toThrow(UNCERTAIN);
  });

  it("rejects a legacy Live test receipt rather than promoting it under new Live configuration", async () => {
    const h = harness(undefined, "live");
    const auth = { ...AUTH, paypalOrderId: "OLDPAYPALORDER123" };
    h.rpc.restore.mutate.mockResolvedValue({ phase1: PHASE1, auth, status: "paid" });
    h.rpc.status.mutate.mockResolvedValue({
      ...RECEIPT, paypalOrderId: auth.paypalOrderId, captureId: "OLDCAPTURE123",
      provider: "paypal", mode: "live", is_test: true,
    } as unknown as typeof h.receipt);
    await expect(h.api.restore(AUTH_TOKEN)).rejects.toThrow(UNCERTAIN);
    expect(h.api.getReceipt()).toBeNull();
    expect(h.rpc.config.query).not.toHaveBeenCalled();
    expect(h.rpc.capture.mutate).not.toHaveBeenCalled();
  });
});

function recovered(h: ReturnType<typeof harness>, status: RedesignRecovery["status"]): RedesignRecovery {
  const { paymentToken: _private, ...receipt } = h.receipt;
  return { phase1: structuredClone(PHASE1), auth: { ...AUTH }, order: { ...h.order }, status,
    ...(status === "paid" || status === "completed" ? { receipt } : {}) };
}
describe("redesign adoptRecovery retains original mode and status-only pending safety", () => {
  const modes = ["sandbox", "live"] as const;
  const opposite = (mode: (typeof modes)[number]): (typeof modes)[number] => mode === "live" ? "sandbox" : "live";
  for (const mode of modes) {
    it.each(["paid", "completed"] as const)(`adopts original ${mode} %s with opposite initialized selector and no capture/hook replay`, async status => {
      const confirmed = vi.fn(); const h = harness(confirmed, opposite(mode)); await h.initialize();
      const envelope = recovered(harness(undefined, mode), status); h.api.adoptRecovery(envelope);
      expect(h.api.getReceipt()).toEqual(envelope.receipt); expect(h.api.getPaymentMode()).toBe(opposite(mode));
      expect(await h.api.submit(PHASE1)).toEqual({ status: "blocked", reason: "verified" }); await h.api.complete({});
      expect(h.rpc.complete.mutate).toHaveBeenCalledTimes(status === "completed" ? 0 : 1);
      expect(h.rpc.createOrder.mutate).not.toHaveBeenCalled(); expect(h.rpc.capture.mutate).not.toHaveBeenCalled();
      expect(confirmed).not.toHaveBeenCalled(); expect(h.dependencies.onVerified).not.toHaveBeenCalled();
    });
    it.each(["ready", "declined"] as const)(`rejects unpaid ${mode} %s adoption after opposite fields initialize`, async status => {
      const h = harness(undefined, opposite(mode)); await h.initialize();
      expect(() => h.api.adoptRecovery(recovered(harness(undefined, mode), status))).toThrow(UNCERTAIN);
      expect(h.rpc.retryDeclined.mutate).not.toHaveBeenCalled(); expect(h.rpc.capture.mutate).not.toHaveBeenCalled();
    });
    it.each(["ready", "declined"] as const)(`blocks saved unpaid ${mode} %s initialization under opposite selector`, async status => {
      const h = harness(undefined, opposite(mode)); h.api.adoptRecovery(recovered(harness(undefined, mode), status));
      expect(await h.api.initialize(h.dependencies)).toEqual({ status: "error" }); expect(h.rpc.netvalveFields.query).not.toHaveBeenCalled();
      expect(h.appendChild).not.toHaveBeenCalled(); expect(await h.api.submit(PHASE1)).toEqual({ status: "blocked", reason: "not-ready" });
      expect(h.rpc.createOrder.mutate).not.toHaveBeenCalled(); expect(h.rpc.retryDeclined.mutate).not.toHaveBeenCalled(); expect(h.rpc.capture.mutate).not.toHaveBeenCalled();
    });
    it(`keeps original ${mode} pending outcome status-only across selector change`, async () => {
      const confirmed = vi.fn(); const h = harness(confirmed, opposite(mode)); await h.initialize(); const original = harness(undefined, mode);
      h.api.adoptRecovery(recovered(original, "pending"));
      expect(await h.api.submit(PHASE1)).toEqual({ status: "blocked", reason: "uncertain" });
      expect(() => h.api.adoptRecovery(recovered(original, "ready"))).toThrow(UNCERTAIN);
      expect(() => h.api.adoptRecovery(recovered(original, "declined"))).toThrow(UNCERTAIN);
      h.api.adoptRecovery(recovered(original, "paid")); expect(h.api.getReceipt()).toMatchObject({ mode, is_test: mode === "sandbox" });
      expect(h.rpc.createOrder.mutate).not.toHaveBeenCalled(); expect(h.rpc.capture.mutate).not.toHaveBeenCalled();
      expect(h.rpc.retryDeclined.mutate).not.toHaveBeenCalled(); expect(confirmed).not.toHaveBeenCalled(); expect(h.dependencies.onVerified).not.toHaveBeenCalled();
    });
    it.each(["pending", "capture-timeout"] as const)(`allows authenticated same-mode ${mode} %s decline recovery only through explicit user retry`, async origin => {
      const confirmed = vi.fn(); const h = harness(confirmed, mode); await h.initialize();
      const captured = deferred<typeof h.receipt>();
      if (origin === "capture-timeout") {
        vi.useFakeTimers(); h.rpc.capture.mutate.mockReturnValueOnce(captured.promise);
        const first = h.api.submit(PHASE1); await vi.advanceTimersByTimeAsync(60_000);
        expect(await first).toEqual({ status: "uncertain" });
      } else h.api.adoptRecovery(recovered(h, "pending"));
      const initialCaptures = origin === "capture-timeout" ? 1 : 0;
      const initialCreates = origin === "capture-timeout" ? 1 : 0;
      expect(await h.api.submit(PHASE1)).toEqual({ status: "blocked", reason: "uncertain" });
      expect(() => h.api.adoptRecovery(recovered(h, "ready"))).toThrow(UNCERTAIN);
      const decline = recovered(h, "declined");
      for (const invalid of [
        { ...decline, auth: { ...AUTH, clientCheckoutUUID: NEXT } },
        { ...decline, order: { ...h.order, internalOrderUUID: NEXT, paypalOrderId: `NV${NEXT.replace(/-/g, "").toUpperCase()}` }, auth: { ...AUTH, paypalOrderId: `NV${NEXT.replace(/-/g, "").toUpperCase()}` } },
        { ...decline, order: { ...h.order, paymentToken: "b".repeat(43) }, auth: { ...AUTH, paymentToken: "b".repeat(43) } },
        { ...decline, order: { ...h.order, mode: opposite(mode), is_test: opposite(mode) === "sandbox" } },
        { ...decline, order: { ...h.order, amount: "165.73" } },
        { ...decline, order: { ...h.order, shipping_fee: "16.73" } },
      ]) expect(() => h.api.adoptRecovery(invalid)).toThrow(UNCERTAIN);
      expect(await h.api.submit(PHASE1)).toEqual({ status: "blocked", reason: "uncertain" });
      expect(() => h.api.adoptRecovery(decline)).not.toThrow();
      h.callbacks.onSubmitPayment(SESSION);
      if (origin === "capture-timeout") {
        captured.resolve(h.receipt); await vi.advanceTimersByTimeAsync(0);
        expect(vi.getTimerCount()).toBe(0);
      }
      expect(h.api.getReceipt()).toBeNull(); expect(confirmed).not.toHaveBeenCalled(); expect(h.dependencies.onVerified).not.toHaveBeenCalled();
      expect(h.rpc.retryDeclined.mutate).not.toHaveBeenCalled();
      expect(h.rpc.createOrder.mutate).toHaveBeenCalledTimes(initialCreates);
      expect(h.rpc.capture.mutate).toHaveBeenCalledTimes(initialCaptures);
      const retryOrder = { ...h.order, internalOrderUUID: NEXT, paypalOrderId: `NV${NEXT.replace(/-/g, "").toUpperCase()}`, paymentToken: "b".repeat(43) };
      h.rpc.createOrder.mutate.mockResolvedValue(retryOrder);
      h.rpc.capture.mutate.mockResolvedValue({ ...h.receipt, ...retryOrder, captureId: "2" });
      const retried = h.api.submit(PHASE1);
      expect(await h.api.submit(PHASE1)).toEqual({ status: "blocked", reason: "busy" });
      expect(await retried).toEqual({ status: "verified", orderID: retryOrder.paypalOrderId });
      expect(h.rpc.retryDeclined.mutate.mock.calls).toEqual([[AUTH]]);
      expect(h.rpc.createOrder.mutate).toHaveBeenCalledTimes(initialCreates + 1);
      expect(h.rpc.createOrder.mutate).toHaveBeenLastCalledWith({ checkout_uuid: NEXT, phase1: PHASE1, demo_mode: false });
      expect(h.rpc.capture.mutate).toHaveBeenCalledTimes(initialCaptures + 1);
      expect(h.rpc.capture.mutate).toHaveBeenLastCalledWith({ clientCheckoutUUID: NEXT, paymentToken: retryOrder.paymentToken, paypalOrderId: retryOrder.paypalOrderId, netvalvePaymentToken: SESSION });
      expect(h.api.getReceipt()).toMatchObject({ internalOrderUUID: NEXT, captureId: "2", mode, is_test: mode === "sandbox" });
      expect(h.sdk.initTokenFields).toHaveBeenCalledOnce(); expect(h.rpc.netvalveFields.query).toHaveBeenCalledOnce();
      expect(confirmed).toHaveBeenCalledOnce(); expect(h.dependencies.onVerified).toHaveBeenCalledOnce();
      expect(await h.api.submit(PHASE1)).toEqual({ status: "blocked", reason: "verified" });
    });
    it(`never loads fields for previously saved ${mode} pending outcome`, async () => {
      const h = harness(undefined, opposite(mode)); h.api.adoptRecovery(recovered(harness(undefined, mode), "pending"));
      expect(await h.api.initialize(h.dependencies)).toEqual({ status: "unavailable" }); expect(h.rpc.config.query).not.toHaveBeenCalled(); expect(h.appendChild).not.toHaveBeenCalled();
      expect(await h.api.submit(PHASE1)).toEqual({ status: "blocked", reason: "uncertain" }); expect(h.rpc.capture.mutate).not.toHaveBeenCalled();
    });
    it(`reuses same-mode ${mode} ready identity without a new order`, async () => {
      const h = harness(undefined, mode); h.api.adoptRecovery(recovered(h, "ready")); await h.initialize();
      expect((await h.api.submit(PHASE1)).status).toBe("verified"); expect(h.rpc.createOrder.mutate).not.toHaveBeenCalled();
      expect(h.getCheckoutUUID).not.toHaveBeenCalled(); expect(h.browser.crypto.randomUUID).not.toHaveBeenCalled(); expect(h.rpc.capture.mutate).toHaveBeenCalledOnce();
    });
    it.each([{ mode: "demo", is_test: true }, { is_test: "false" }, { is_test: undefined }])(`rejects ${mode} demo or nonboolean test capture receipt %#`, async change => {
      const h = harness(undefined, mode); await h.initialize(); h.rpc.capture.mutate.mockResolvedValue({ ...h.receipt, ...change } as any);
      expect(await h.api.submit(PHASE1)).toEqual({ status: "uncertain" }); expect(h.api.getReceipt()).toBeNull();
      expect(h.dependencies.onVerified).not.toHaveBeenCalled(); expect(await h.api.submit(PHASE1)).toEqual({ status: "blocked", reason: "uncertain" });
    });
  }
  it("cannot downgrade paid/completed recovery or replace its identity or mode", () => {
    const h = harness(undefined, "live"); h.api.adoptRecovery(recovered(h, "paid"));
    expect(() => h.api.adoptRecovery(recovered(h, "ready"))).toThrow(UNCERTAIN);
    expect(() => h.api.adoptRecovery(recovered(h, "declined"))).toThrow(UNCERTAIN);
    expect(() => h.api.adoptRecovery(recovered(h, "pending"))).toThrow(UNCERTAIN);
    expect(() => h.api.adoptRecovery(recovered(harness(undefined, "sandbox"), "paid"))).toThrow(UNCERTAIN);
    expect(() => h.api.adoptRecovery({ ...recovered(h, "paid"), auth: { ...AUTH, clientCheckoutUUID: NEXT } })).toThrow(UNCERTAIN);
    h.api.adoptRecovery(recovered(h, "completed")); expect(() => h.api.adoptRecovery(recovered(h, "paid"))).toThrow(UNCERTAIN);
    expect(h.rpc.capture.mutate).not.toHaveBeenCalled();
  });
  it("retains redesign phase-one validation and dual masking without changing HSA/FSA or shipping nodes", async () => {
    const h = harness(undefined, "live"); const hsa = new ElementMock("P"); hsa.textContent = "HSA/FSA accepted"; h.parent.append(hsa);
    await h.initialize(); const form = h.root.querySelector("form")!;
    expect(form.contains(h.shipping)).toBe(false); expect(form.contains(hsa)).toBe(false); expect(hsa.textContent).toBe("HSA/FSA accepted");
    for (const element of [form, ...form.querySelectorAll("*")]) { expect(element.hasAttribute("data-hj-suppress")).toBe(true); expect(element.hasAttribute("data-cs-mask")).toBe(true); }
    const added = new ElementMock("LABEL"); h.observers[0].callback([{ addedNodes: [added] }] as any, {} as any);
    expect(added.hasAttribute("data-hj-suppress")).toBe(true); expect(added.hasAttribute("data-cs-mask")).toBe(true); expect(form.querySelectorAll("input,iframe")).toHaveLength(0);
    expect(await h.api.submit({ ...PHASE1, date_of_birth: "2015-01-01" })).toEqual({ status: "error" });
    expect(await h.api.submit({ ...PHASE1, card_number: "FORBIDDEN" })).toEqual({ status: "error" });
    expect(h.rpc.createOrder.mutate).not.toHaveBeenCalled(); expect(h.rpc.capture.mutate).not.toHaveBeenCalled();
    h.methods.validateFields.mockResolvedValue(false); expect((await h.api.submit(PHASE1)).status).toBe("error"); expect(h.rpc.createOrder.mutate).not.toHaveBeenCalled();
  });
  it("guards UI callback exceptions without replaying a confirmed Live payment", async () => {
    const confirmed = vi.fn(() => { throw new Error("Synthetic UI error"); }); const h = harness(confirmed, "live");
    h.dependencies.onVerified.mockImplementation(() => { throw new Error("Synthetic UI error"); }); await h.initialize();
    expect((await h.api.submit(PHASE1)).status).toBe("verified"); expect(h.rpc.capture.mutate).toHaveBeenCalledOnce();
    expect(await h.api.submit(PHASE1)).toEqual({ status: "blocked", reason: "verified" });
  });
  it("preserves the 15-second SDK callback deadline and ignores late tokens without capture", async () => {
    const h = harness(undefined, "live"); await h.initialize(); vi.useFakeTimers(); h.tokenize.mockImplementation(() => undefined);
    const first = h.api.submit(PHASE1); await vi.advanceTimersByTimeAsync(15_000);
    expect(await first).toEqual({ status: "uncertain" }); h.callbacks.onSubmitPayment(SESSION);
    expect(h.rpc.capture.mutate).not.toHaveBeenCalled(); expect(await h.api.submit(PHASE1)).toEqual({ status: "blocked", reason: "uncertain" });
  });
  it("preserves the 15-second SDK load deadline without a second load", async () => {
    const h = harness(undefined, "live"); vi.useFakeTimers(); const first = h.api.initialize(h.dependencies);
    await vi.advanceTimersByTimeAsync(15_000); expect(await first).toEqual({ status: "error" }); expect(h.appendChild).toHaveBeenCalledOnce();
    expect(h.api.initialize(h.dependencies)).toBe(first); expect(h.rpc.createOrder.mutate).not.toHaveBeenCalled(); expect(h.rpc.capture.mutate).not.toHaveBeenCalled();
  });
});
