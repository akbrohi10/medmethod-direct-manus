import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  createTirzepatideLpNetvalveTransport,
  loadTirzepatideLpNetvalveSdk,
  type TirzepatideLpNetvalveBrowser,
  type TirzepatideLpNetvalveFields,
  type TirzepatideLpNetvalveOptions,
  type TirzepatideLpNetvalveRpc,
} from "../client/tirzepatide-lp-netvalve";
import {
  TIRZEPATIDE_LP_CARD_DECLINED_MESSAGE as DECLINED,
  TIRZEPATIDE_LP_CARD_ERROR_MESSAGE as ERROR,
  TIRZEPATIDE_LP_CARD_UNCERTAIN_MESSAGE as UNCERTAIN,
} from "../client/tirzepatide-lp-card-fields";
import type { TirzepatidePhase1 } from "./tirzepatideLpModel";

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
const PHASE1: TirzepatidePhase1 = {
  first_name: "Private",
  last_name: "Patient",
  email: "private@example.test",
  phone: "+15555555555",
  date_of_birth: "1990-01-01",
  state: "Texas",
  biological_sex: "Male",
  primary_goal: "Sustainable Weight Loss",
  pregnancy_breastfeeding: "",
  height_feet: 5,
  height_inches: 10,
  weight_lbs: 200,
  goal_weight_lbs: 180,
  medical_conditions: [],
  recent_upcoming_surgery: "No",
  surgery_details: "",
  prior_glp1_use: "Never Taken",
  medication_choice: "Tirzepatide",
  plan: "monthly",
  shipping_address_line1: "123 Private Street",
  shipping_address_line2: "",
  shipping_city: "Austin",
  shipping_state: "Texas",
  shipping_zip: "78701",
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
    crypto: { randomUUID: vi.fn(() => CHECKOUT) },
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
        state: "Texas",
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
  const api = createTirzepatideLpNetvalveTransport({
    rpc: rpc as TirzepatideLpNetvalveRpc,
    browser: dom.browser,
    onConfirmedPayment,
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
    get callbacks() {
      return callbacks;
    },
  };
}
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("isolated NetValve Sandbox checkout transport", () => {
  it("is pure and dormant; initialization single-flights with no create or capture", async () => {
    const h = harness();
    expect(Object.isFrozen(h.api)).toBe(true);
    expect(h.rpc.config.query).not.toHaveBeenCalled();
    expect(h.appendChild).not.toHaveBeenCalled();
    expect(h.api.getReceipt()).toBeNull();
    expect(await h.api.getDemoInfo()).toBeNull();
    const first = h.api.init(h.dependencies);
    expect(h.api.initialize(h.dependencies)).toBe(first);
    expect(await h.api.submit(PHASE1)).toEqual({
      status: "blocked",
      reason: "busy",
    });
    await vi.waitFor(() => expect(h.scripts).toHaveLength(1));
    h.browser.Netvalve = h.sdk;
    h.scripts[0].dispatchEvent(new Event("load"));
    expect(await first).toEqual({ status: "ready" });
    expect(h.rpc.config.query).toHaveBeenCalledWith({ demo_mode: false });
    expect(h.rpc.netvalveFields.query).toHaveBeenCalledWith();
    expect(h.rpc.createOrder.mutate).not.toHaveBeenCalled();
    expect(h.rpc.capture.mutate).not.toHaveBeenCalled();
  });

  it("loads only the exact server-minted URL with real SRI and no patient/referrer data", async () => {
    const h = harness();
    await h.initialize();
    expect(h.scripts[0].src).toBe(FIELDS.scriptSrc);
    expect(h.scripts[0].integrity).toBe(FIELDS.integrity);
    expect(h.scripts[0].crossOrigin).toBe("anonymous");
    expect(h.scripts[0].referrerPolicy).toBe("no-referrer");
    expect(h.callbacks.debug).toBe(false);
    expect(h.callbacks.fields).toEqual({
      cardNumber: { containerSelector: "#cardNum" },
      cardCvv: { containerSelector: "#cardCvc" },
      cardExpiry: { containerSelector: "#cardExp" },
    });
    for (const value of [
      PHASE1.email,
      PHASE1.shipping_address_line1,
      AUTH_TOKEN,
    ])
      expect(h.scripts[0].src).not.toContain(value);
  });

  it("keeps field IDs/labels, renders only web components, and directly dual-masks generated nodes", async () => {
    const h = harness();
    await h.initialize();
    const form = h.root.querySelector("form")!;
    expect(form.contains(h.shipping)).toBe(false);
    expect(h.parent.contains(h.shipping)).toBe(true);
    expect(h.number.children[0].tagName).toBe("NETVALVE-CARDNUMBER");
    expect(h.expiry.children[0].tagName).toBe("NETVALVE-EXPIRY");
    expect(h.cvc.children[0].tagName).toBe("NETVALVE-CVV");
    expect(form.querySelector("p")!.textContent).toBe(
      "NetValve Sandbox — test cards only. No real charge."
    );
    expect(form.querySelectorAll("label")).toHaveLength(3);
    expect(form.querySelectorAll("input,iframe")).toHaveLength(0);
    for (const element of [form, ...form.querySelectorAll("*")]) {
      expect(element.hasAttribute("data-hj-suppress")).toBe(true);
      expect(element.hasAttribute("data-cs-mask")).toBe(true);
    }
    const errorLabel = new ElementMock("LABEL");
    form.append(errorLabel);
    h.observers[0].callback(
      [
        { addedNodes: [errorLabel], target: form },
      ] as unknown as MutationRecord[],
      {} as MutationObserver
    );
    expect(errorLabel.hasAttribute("data-hj-suppress")).toBe(true);
    expect(errorLabel.hasAttribute("data-cs-mask")).toBe(true);
  });

  it("rejects unknown-mode/key-bearing config without minting or loading fields", async () => {
    for (const config of [
      { ...CONFIG, mode: "production" },
      { ...CONFIG, clientId: "not-public" },
      { ...CONFIG, apiKey: "never-browser" },
    ]) {
      const h = harness();
      h.rpc.config.query.mockResolvedValue(config as typeof CONFIG);
      expect(await h.api.initialize(h.dependencies)).toEqual({
        status: "error",
      });
      expect(h.rpc.netvalveFields.query).not.toHaveBeenCalled();
      expect(h.appendChild).not.toHaveBeenCalled();
    }
  });

  it("never treats initialization, tokenization events, callback-before-submit, or SDK flags alone as payment", async () => {
    const h = harness();
    await h.initialize();
    h.callbacks.onSubmitPayment(SESSION);
    h.callbacks.onValidate({
      success: true,
      paymentToken: SESSION,
      cardNumber: "never read",
    });
    expect(h.rpc.capture.mutate).not.toHaveBeenCalled();
    expect(h.rpc.createOrder.mutate).not.toHaveBeenCalled();
    expect(h.dependencies.onVerified).not.toHaveBeenCalled();
    await expect(h.api.complete({ medical: true })).rejects.toThrow(UNCERTAIN);
  });

  it("takes a strict frozen snapshot on submit and sends a distinct SDK token only in capture", async () => {
    const h = harness();
    await h.initialize();
    expect(await h.api.submit(h.input)).toEqual({
      status: "verified",
      orderID: ORDER.paypalOrderId,
    });
    expect(h.rpc.createOrder.mutate).toHaveBeenCalledWith({
      checkout_uuid: CHECKOUT,
      phase1: PHASE1,
      demo_mode: false,
    });
    const sent = (
      h.rpc.createOrder.mutate.mock.calls as unknown as [
        { phase1: TirzepatidePhase1 },
      ][]
    )[0][0];
    expect(Object.isFrozen(sent.phase1)).toBe(true);
    expect(Object.isFrozen(sent.phase1.medical_conditions)).toBe(true);
    expect(h.rpc.capture.mutate).toHaveBeenCalledWith({
      ...AUTH,
      netvalvePaymentToken: SESSION,
    });
    expect(h.dependencies.onVerified).toHaveBeenCalledOnce();
    expect(h.api.getReceipt()).toEqual({
      internalOrderUUID: INTERNAL,
      paypalOrderId: ORDER.paypalOrderId,
      provider: "netvalve",
      captureId: "1",
      amount: ORDER.amount,
      shipping_fee: ORDER.shipping_fee,
      mode: "sandbox",
      is_test: true,
      status: "COMPLETED",
    });
    expect(h.api.getReceipt()).not.toHaveProperty("paymentToken");
    expect(Object.isFrozen(h.api.getReceipt())).toBe(true);
    expect(h.dependencies.onPaymentAttempt.mock.calls).toEqual([["started"]]);
    expect(await h.api.submit(PHASE1)).toEqual({
      status: "blocked",
      reason: "verified",
    });
  });

  it("locks rapid clicks and clones patient state before asynchronous validation", async () => {
    const h = harness();
    await h.initialize();
    const validated = deferred<boolean>();
    h.methods.validateFields.mockReturnValue(validated.promise);
    const capture = deferred<typeof RECEIPT>();
    h.rpc.capture.mutate.mockReturnValue(capture.promise);
    const first = h.api.submit(h.input);
    h.input.shipping_city = "late mutation";
    expect(await h.api.submit(h.input)).toEqual({
      status: "blocked",
      reason: "busy",
    });
    validated.resolve(true);
    await vi.waitFor(() => expect(h.rpc.capture.mutate).toHaveBeenCalledOnce());
    expect(h.dependencies.onVerified).not.toHaveBeenCalled();
    expect(await h.api.submit(PHASE1)).toEqual({
      status: "blocked",
      reason: "busy",
    });
    expect(
      (
        h.rpc.createOrder.mutate.mock.calls as unknown as [
          { phase1: TirzepatidePhase1 },
        ][]
      )[0][0].phase1.shipping_city
    ).toBe("Austin");
    capture.resolve(RECEIPT);
    expect((await first).status).toBe("verified");
  });

  it("requires SDK validation before order creation and rejects extra form/card/amount properties", async () => {
    const h = harness();
    await h.initialize();
    h.methods.validateFields.mockResolvedValue(false);
    expect((await h.api.submit(PHASE1)).status).toBe("error");
    expect(h.rpc.createOrder.mutate).not.toHaveBeenCalled();
    expect(h.tokenize).not.toHaveBeenCalled();
    h.methods.validateFields.mockResolvedValue(true);
    expect(
      (
        await h.api.submit({
          ...PHASE1,
          card_number: "4111111111111111",
          amount: "0.01",
        })
      ).status
    ).toBe("error");
    expect(h.rpc.createOrder.mutate).not.toHaveBeenCalled();
  });

  it.each([
    { ...RECEIPT, status: "PENDING", captureId: null },
    { ...RECEIPT, amount: "0.01" },
    { ...RECEIPT, shipping_fee: "0.00" },
    { ...RECEIPT, captureId: "CAPTURE123" },
    { ...RECEIPT, provider: "paypal" },
    { ...RECEIPT, mode: "live" },
    { ...RECEIPT, is_test: false },
    { ...RECEIPT, simulated: true },
    { ...RECEIPT, paypalOrderId: "NVFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFF" },
  ])("blocks phase two and retry for unverified receipt %#", async invalid => {
    const h = harness();
    await h.initialize();
    h.rpc.capture.mutate.mockResolvedValue(invalid as typeof RECEIPT);
    expect(await h.api.submit(PHASE1)).toEqual({ status: "uncertain" });
    expect(h.dependencies.onVerified).not.toHaveBeenCalled();
    expect(h.api.getReceipt()).toBeNull();
    expect(await h.api.submit(PHASE1)).toEqual({
      status: "blocked",
      reason: "uncertain",
    });
    await expect(h.api.complete({})).rejects.toThrow(UNCERTAIN);
    expect(h.rpc.retryDeclined.mutate).not.toHaveBeenCalled();
  });

  it("ignores token payload objects/getters and never captures from an unvalidated token", async () => {
    const h = harness();
    await h.initialize();
    const getter = vi.fn(() => "do not read");
    h.tokenize.mockImplementation(() =>
      h.callbacks.onSubmitPayment(
        Object.defineProperty({}, "paymentToken", { get: getter })
      )
    );
    expect((await h.api.submit(PHASE1)).status).toBe("uncertain");
    expect(getter).not.toHaveBeenCalled();
    expect(h.rpc.capture.mutate).not.toHaveBeenCalled();
    expect(h.dependencies.onError).toHaveBeenCalledWith(UNCERTAIN);
  });

  it("requires allFieldsTokenized true in the validated callback", async () => {
    const h = harness();
    await h.initialize();
    h.methods.allFieldsTokenized.mockReturnValue(false);
    expect((await h.api.submit(PHASE1)).status).toBe("uncertain");
    expect(h.rpc.capture.mutate).not.toHaveBeenCalled();
  });

  it("settles a missing SDK callback at a bound and ignores a late callback", async () => {
    const h = harness();
    await h.initialize();
    vi.useFakeTimers();
    h.tokenize.mockImplementation(() => undefined);
    const submitted = h.api.submit(PHASE1);
    await vi.advanceTimersByTimeAsync(15_000);
    expect(await submitted).toEqual({ status: "uncertain" });
    h.callbacks.onSubmitPayment(SESSION);
    expect(h.rpc.capture.mutate).not.toHaveBeenCalled();
    expect(await h.api.submit(PHASE1)).toEqual({
      status: "blocked",
      reason: "uncertain",
    });
    expect(vi.getTimerCount()).toBe(0);
  });

  it("only exact server decline allows authenticated retry without replacing secure fields or patient form", async () => {
    const h = harness();
    await h.initialize();
    const numberComponent = h.number.children[0];
    h.rpc.capture.mutate.mockRejectedValueOnce(new Error(DECLINED));
    expect(await h.api.submit(PHASE1)).toEqual({ status: "declined" });
    expect(h.dependencies.onError).toHaveBeenLastCalledWith(DECLINED);
    expect(h.number.children[0]).toBe(numberComponent);
    expect(h.parent.contains(h.shipping)).toBe(true);
    h.input.shipping_city = "Dallas";
    expect((await h.api.submit(h.input)).status).toBe("verified");
    expect(h.rpc.retryDeclined.mutate).toHaveBeenCalledWith(AUTH);
    expect(h.rpc.createOrder.mutate).toHaveBeenLastCalledWith({
      checkout_uuid: NEXT,
      phase1: { ...PHASE1, shipping_city: "Dallas" },
      demo_mode: false,
    });
    expect(h.sdk.initTokenFields).toHaveBeenCalledOnce();
    expect(h.rpc.netvalveFields.query).toHaveBeenCalledOnce();
    expect(h.number.children[0]).toBe(numberComponent);
    expect(h.dependencies.onPaymentAttempt.mock.calls).toEqual([
      ["started"],
      ["failed"],
      ["started"],
    ]);
  });

  it("never retries a lost capture/create response or partial provider error", async () => {
    for (const operation of ["createOrder", "capture"] as const) {
      const h = harness();
      await h.initialize();
      h.rpc[operation].mutate.mockRejectedValue(
        new Error(`PRIVATE CARD_DECLINED ${PHASE1.email}`)
      );
      expect(await h.api.submit(PHASE1)).toEqual({ status: "uncertain" });
      expect(await h.api.submit(PHASE1)).toEqual({
        status: "blocked",
        reason: "uncertain",
      });
      expect(h.dependencies.onError.mock.calls).toEqual([[UNCERTAIN]]);
      expect(h.rpc.createOrder.mutate).toHaveBeenCalledOnce();
      expect(h.rpc.retryDeclined.mutate).not.toHaveBeenCalled();
    }
  });

  it("retains the lock and blocks a new order if server decline reconciliation fails", async () => {
    const h = harness();
    await h.initialize();
    h.rpc.capture.mutate.mockRejectedValueOnce(new Error(DECLINED));
    expect((await h.api.submit(PHASE1)).status).toBe("declined");
    h.rpc.retryDeclined.mutate.mockRejectedValue(new Error("private"));
    expect((await h.api.submit(PHASE1)).status).toBe("uncertain");
    expect(h.rpc.createOrder.mutate).toHaveBeenCalledOnce();
    expect(h.rpc.capture.mutate).toHaveBeenCalledOnce();
  });

  it("returns server quote amounts unchanged, strips extra metadata, and never trusts browser prices", async () => {
    const h = harness();
    h.rpc.quote.query.mockResolvedValue({
      served: true,
      state: "Texas",
      plan: "monthly",
      medication_cents: 87654,
      shipping_fee: "17.91",
      total: "894.45",
      pharmacy: "private",
    } as Awaited<ReturnType<typeof h.rpc.quote.query>>);
    expect(await h.api.quote({ state: "Texas", plan: "monthly" })).toEqual({
      served: true,
      state: "Texas",
      plan: "monthly",
      medication_cents: 87654,
      shipping_fee: "17.91",
      total: "894.45",
    });
    expect(h.rpc.quote.query).toHaveBeenCalledWith({
      state: "Texas",
      plan: "monthly",
    });
    expect(h.rpc.createOrder.mutate).not.toHaveBeenCalled();
  });

  it("requires a server-verified receipt for completion and sends only stable internal auth", async () => {
    const h = harness();
    await expect(h.api.complete({})).rejects.toThrow(UNCERTAIN);
    await h.initialize();
    await h.api.submit(PHASE1);
    const done = deferred<{ status: "completed" }>();
    h.rpc.complete.mutate.mockReturnValue(done.promise);
    const medical = { private_notes: "initial" };
    const first = h.api.complete(medical);
    medical.private_notes = "late";
    await expect(h.api.complete(medical)).rejects.toThrow(UNCERTAIN);
    expect(h.rpc.complete.mutate).toHaveBeenCalledWith({
      auth: AUTH,
      medical: { private_notes: "initial" },
    });
    done.resolve({ status: "completed" });
    expect(await first).toEqual({ status: "completed" });
    await h.api.complete({});
    expect(h.rpc.complete.mutate).toHaveBeenCalledOnce();
  });

  it.each(["restore", "resume"] as const)(
    "%s reconciles explicit auth server-side without loading the SDK",
    async method => {
      const h = harness();
      const restored = await h.api[method](AUTH_TOKEN);
      expect(h.rpc[method].mutate).toHaveBeenCalledWith(
        method === "restore"
          ? { payment_token: AUTH_TOKEN }
          : { token: AUTH_TOKEN }
      );
      expect(h.rpc.status.mutate).toHaveBeenCalledWith(AUTH);
      expect(Object.isFrozen(restored.phase1)).toBe(true);
      expect(h.api.getReceipt()?.captureId).toBe("1");
      expect(h.appendChild).not.toHaveBeenCalled();
      expect(h.rpc.netvalveFields.query).not.toHaveBeenCalled();
      expect(h.dependencies.onVerified).not.toHaveBeenCalled();
      expect(await h.api.submit(PHASE1)).toEqual({
        status: "blocked",
        reason: "verified",
      });
      expect(await h.api.complete({})).toEqual({ status: "completed" });
    }
  );

  it("rejects a paid restore flag without matching server status", async () => {
    const h = harness();
    h.rpc.status.mutate.mockResolvedValue({ ...RECEIPT, captureId: "ABC" });
    await expect(h.api.restore(AUTH_TOKEN)).rejects.toThrow(UNCERTAIN);
    expect(h.api.getReceipt()).toBeNull();
    await expect(h.api.complete({})).rejects.toThrow(UNCERTAIN);
  });

  it("does not read card data, storage, arbitrary events, analytics, or log provider errors", async () => {
    const forbidden = vi.fn(() => {
      throw new Error("forbidden");
    });
    for (const key of ["fetch", "fbq", "gtag", "hj"])
      vi.stubGlobal(key, forbidden);
    vi.stubGlobal("localStorage", { getItem: forbidden, setItem: forbidden });
    vi.stubGlobal("sessionStorage", { getItem: forbidden, setItem: forbidden });
    const log = vi.spyOn(console, "log").mockImplementation(() => undefined);
    const error = vi
      .spyOn(console, "error")
      .mockImplementation(() => undefined);
    const h = harness();
    await h.initialize();
    await h.api.submit(PHASE1);
    await h.api.complete({ notes: "private" });
    expect(forbidden).not.toHaveBeenCalled();
    expect(log).not.toHaveBeenCalled();
    expect(error).not.toHaveBeenCalled();
    const source = readFileSync(
      new URL("../client/tirzepatide-lp-netvalve.ts", import.meta.url),
      "utf8"
    );
    expect(source).toMatch(
      /import type \{[\s\S]*?\} from "\.\/tirzepatide-lp-transport"/
    );
    expect(source).not.toMatch(
      /console\s*\.|\b(?:fetch|axios)\s*\(|\b(?:localStorage|sessionStorage|sendBeacon|contentDocument|contentWindow)\b/
    );
    expect(source).not.toMatch(/createElement\(["'](?:input|iframe)["']/);
    expect(
      source.replace("Object.getOwnPropertyDescriptor(value, key)?.value", "")
    ).not.toMatch(/\.value\b/);
    expect(source).not.toMatch(
      /window\s*\.|searchParams\.set|addEventListener\(["']message/
    );
  });
});

describe("strict server-minted Sandbox SDK loader", () => {
  it.each([
    { ...FIELDS, scriptSrc: FIELDS.scriptSrc.replace("https:", "http:") },
    {
      ...FIELDS,
      scriptSrc: FIELDS.scriptSrc.replace(
        "tokenfield.uat",
        "tokenfieldsdk.dev"
      ),
    },
    {
      ...FIELDS,
      scriptSrc: FIELDS.scriptSrc.replace(
        "sandbox-netvalve.com",
        "sandbox-netvalve.com.evil.test"
      ),
    },
    {
      ...FIELDS,
      scriptSrc: FIELDS.scriptSrc.replace("https://", "https://user:password@"),
    },
    { ...FIELDS, scriptSrc: `${FIELDS.scriptSrc}#fragment` },
    { ...FIELDS, scriptSrc: `${FIELDS.scriptSrc}&email=private` },
    { ...FIELDS, scriptSrc: `${FIELDS.scriptSrc}&paymentToken=${SESSION}` },
    { ...FIELDS, integrity: SESSION },
    { ...FIELDS, integrity: "sha384-invalid" },
    { ...FIELDS, paymentToken: AUTH_TOKEN },
    { ...FIELDS, apiKey: "private" },
  ])(
    "rejects unsafe SDK configuration %# before any script append",
    async invalid => {
      const h = domHarness();
      await expect(
        loadTirzepatideLpNetvalveSdk(h.browser, invalid)
      ).rejects.toThrow();
      expect(h.appendChild).not.toHaveBeenCalled();
    }
  );

  it("single-flights exact configuration and rejects session changes", async () => {
    const h = harness();
    const first = loadTirzepatideLpNetvalveSdk(h.browser, FIELDS);
    expect(loadTirzepatideLpNetvalveSdk(h.browser, FIELDS)).toBe(first);
    await expect(
      loadTirzepatideLpNetvalveSdk(h.browser, {
        ...FIELDS,
        integrity: `sha384-${"B".repeat(64)}`,
      })
    ).rejects.toThrow();
    await vi.waitFor(() => expect(h.scripts).toHaveLength(1));
    h.browser.Netvalve = h.sdk;
    h.scripts[0].dispatchEvent(new Event("load"));
    expect(await first).toBe(h.sdk);
    expect(h.appendChild).toHaveBeenCalledOnce();
  });

  it("rejects preexisting globals or scripts rather than adopting unverified code", async () => {
    const h = harness();
    h.browser.Netvalve = h.sdk;
    await expect(
      loadTirzepatideLpNetvalveSdk(h.browser, FIELDS)
    ).rejects.toThrow();
    expect(h.appendChild).not.toHaveBeenCalled();
    delete h.browser.Netvalve;
    const other = new ElementMock("SCRIPT");
    other.src = FIELDS.scriptSrc;
    h.scripts.push(other);
    await expect(
      loadTirzepatideLpNetvalveSdk(h.browser, FIELDS)
    ).rejects.toThrow();
    expect(h.appendChild).not.toHaveBeenCalled();
  });

  it("times out without double-loading or honoring late SDK completion", async () => {
    vi.useFakeTimers();
    const h = domHarness();
    const first = loadTirzepatideLpNetvalveSdk(h.browser, FIELDS);
    const rejected = expect(first).rejects.toThrow();
    await vi.advanceTimersByTimeAsync(15_000);
    await rejected;
    expect(h.scripts[0].remove).toHaveBeenCalledOnce();
    h.scripts[0].dispatchEvent(new Event("load"));
    await expect(
      loadTirzepatideLpNetvalveSdk(h.browser, FIELDS)
    ).rejects.toThrow();
    expect(h.appendChild).toHaveBeenCalledOnce();
    expect(vi.getTimerCount()).toBe(0);
  });
});

describe("NetValve lifecycle timing guards", () => {
  it("does not report ready before the documented secure-frame lifecycle flag", async () => {
    vi.useFakeTimers();
    const h = harness();
    h.sdk.initTokenFields.mockImplementation(async () => h.methods);
    let settled = false;
    const initialized = h.api.initialize(h.dependencies).then(result => {
      settled = true;
      return result;
    });
    await vi.advanceTimersByTimeAsync(0);
    expect(h.scripts).toHaveLength(1);
    h.browser.Netvalve = h.sdk;
    h.scripts[0].dispatchEvent(new Event("load"));
    await vi.advanceTimersByTimeAsync(0);
    expect(settled).toBe(false);
    const failureEvent = new Event("all-fields-ready");
    Object.defineProperty(failureEvent, "detail", {
      value: { success: false, message: "never read" },
    });
    h.events.dispatchEvent(failureEvent);
    await vi.advanceTimersByTimeAsync(0);
    expect(settled).toBe(false);
    const readyEvent = new Event("all-fields-ready");
    Object.defineProperty(readyEvent, "detail", { value: { success: true } });
    h.events.dispatchEvent(readyEvent);
    expect(await initialized).toEqual({ status: "ready" });
    expect(vi.getTimerCount()).toBe(0);
  });

  it("fails closed if SDK init resolves but secure frames never become ready", async () => {
    vi.useFakeTimers();
    const h = harness();
    h.sdk.initTokenFields.mockImplementation(async () => h.methods);
    const initialized = h.api.initialize(h.dependencies);
    await vi.advanceTimersByTimeAsync(0);
    h.browser.Netvalve = h.sdk;
    h.scripts[0].dispatchEvent(new Event("load"));
    await vi.advanceTimersByTimeAsync(15_000);
    expect(await initialized).toEqual({ status: "error" });
    expect(h.rpc.createOrder.mutate).not.toHaveBeenCalled();
    expect(h.rpc.capture.mutate).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
  });

  it("keeps one busy operation through slow durable create and capture acknowledgements", async () => {
    const h = harness();
    await h.initialize();
    vi.useFakeTimers();
    const created = deferred<typeof ORDER>();
    const captured = deferred<typeof RECEIPT>();
    h.rpc.createOrder.mutate.mockReturnValue(created.promise);
    h.rpc.capture.mutate.mockReturnValue(captured.promise);
    const submitted = h.api.submit(PHASE1);
    await vi.advanceTimersByTimeAsync(25_000);
    expect(await h.api.submit(PHASE1)).toEqual({ status: "blocked", reason: "busy" });
    expect(h.rpc.createOrder.mutate).toHaveBeenCalledOnce();
    expect(h.rpc.capture.mutate).not.toHaveBeenCalled();
    expect(h.dependencies.onError).not.toHaveBeenCalled();
    created.resolve(ORDER);
    await vi.advanceTimersByTimeAsync(25_000);
    expect(h.rpc.capture.mutate).toHaveBeenCalledOnce();
    expect(await h.api.submit(PHASE1)).toEqual({ status: "blocked", reason: "busy" });
    expect(h.dependencies.onVerified).not.toHaveBeenCalled();
    captured.resolve(RECEIPT);
    expect((await submitted).status).toBe("verified");
    expect(h.dependencies.onVerified).toHaveBeenCalledOnce();
    expect(vi.getTimerCount()).toBe(0);
  });

  it("ignores capture success arriving after the server uncertainty timeout", async () => {
    const h = harness();
    await h.initialize();
    vi.useFakeTimers();
    const capture = deferred<typeof RECEIPT>();
    h.rpc.capture.mutate.mockReturnValue(capture.promise);
    const submitted = h.api.submit(PHASE1);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(await submitted).toEqual({ status: "uncertain" });
    capture.resolve(RECEIPT);
    await vi.advanceTimersByTimeAsync(0);
    expect(h.dependencies.onVerified).not.toHaveBeenCalled();
    expect(h.api.getReceipt()).toBeNull();
    expect(await h.api.submit(PHASE1)).toEqual({
      status: "blocked",
      reason: "uncertain",
    });
    expect(vi.getTimerCount()).toBe(0);
  });
});

describe("actual Sandbox initialization shape", () => {
  it("accepts the server-minted correlationId parameter without rewriting or persisting the SDK URL", async () => {
    const h = harness();
    const actualShape = {
      ...FIELDS,
      scriptSrc: `https://tokenfield.uat.sandbox-netvalve.com/sdk/index.Nyitz3U2.js?version=Nyitz3U2&correlationId=trace-only&paymentToken=${SESSION}&jwtToken=sdk-session-only`,
    };
    const pending = loadTirzepatideLpNetvalveSdk(h.browser, actualShape);
    await vi.waitFor(() => expect(h.scripts).toHaveLength(1));
    expect(h.scripts[0].src).toBe(actualShape.scriptSrc);
    h.browser.Netvalve = h.sdk;
    h.scripts[0].dispatchEvent(new Event("load"));
    expect(await pending).toBe(h.sdk);
  });

  it("keeps its DOM fixture aligned with the existing checkout field wrappers", () => {
    const html = readFileSync(
      new URL("../client/public/tirzepatide-lp.html", import.meta.url),
      "utf8"
    );
    expect(html).not.toMatch(/<form\b/i);
    expect(html).toMatch(
      /<div class="fn-field"[^>]*>\s*<label[^>]*>Card number<\/label><div[^>]*id="cardNum"[^>]*><\/div>\s*<\/div>\s*<div class="fn-row"[^>]*>\s*<div class="fn-field"[^>]*><label[^>]*>Expiry \(MM\/YYYY\)<\/label><div[^>]*id="cardExp"[^>]*><\/div><\/div>\s*<div class="fn-field"[^>]*><label[^>]*>CVC<\/label><div[^>]*id="cardCvc"[^>]*><\/div><\/div>/
    );
  });
});

describe("historical paid PayPal restore only", () => {
  const legacyAuth = { ...AUTH, paypalOrderId: "OLDPAYPALORDER123" };
  const legacyReceipt = {
    internalOrderUUID: INTERNAL,
    paypalOrderId: legacyAuth.paypalOrderId,
    captureId: "OLDCAPTURE123",
    amount: ORDER.amount,
    shipping_fee: ORDER.shipping_fee,
    mode: "live" as const,
    is_test: false,
    status: "COMPLETED" as const,
  };

  it.each(["restore", "resume"] as const)(
    "%s reconciles a legacy paid record without SDK or any new payment",
    async method => {
      const h = harness();
      h.rpc[method].mutate.mockResolvedValue({
        phase1: PHASE1,
        auth: legacyAuth,
        status: "paid",
      });
      h.rpc.status.mutate.mockResolvedValue(legacyReceipt as typeof RECEIPT);
      const restored = await h.api[method](AUTH_TOKEN);
      expect(restored.auth).toEqual(legacyAuth);
      expect(h.rpc.status.mutate).toHaveBeenCalledWith(legacyAuth);
      expect(h.api.getReceipt()).toEqual(legacyReceipt);
      expect(await h.api.complete({ notes: "medical" })).toEqual({
        status: "completed",
      });
      expect(h.rpc.complete.mutate).toHaveBeenCalledWith({
        auth: legacyAuth,
        medical: { notes: "medical" },
      });
      expect(h.rpc.createOrder.mutate).not.toHaveBeenCalled();
      expect(h.rpc.capture.mutate).not.toHaveBeenCalled();
      expect(h.rpc.netvalveFields.query).not.toHaveBeenCalled();
      expect(h.appendChild).not.toHaveBeenCalled();
      expect(await h.api.submit(PHASE1)).toEqual({
        status: "blocked",
        reason: "verified",
      });
    }
  );

  it.each([undefined, "paypal"] as const)(
    "accepts explicit or historical absent PayPal provider for Sandbox paid restore",
    async provider => {
      const h = harness();
      h.rpc.resume.mutate.mockResolvedValue({
        phase1: PHASE1,
        auth: legacyAuth,
        status: "paid",
      });
      h.rpc.status.mutate.mockResolvedValue({
        ...legacyReceipt,
        provider,
        mode: "sandbox",
        is_test: true,
      } as typeof RECEIPT);
      await expect(h.api.resume(AUTH_TOKEN)).resolves.toMatchObject({
        status: "paid",
      });
      expect(h.api.getReceipt()).toMatchObject({
        mode: "sandbox",
        is_test: true,
      });
    }
  );

  it.each([
    { ...legacyReceipt, provider: "netvalve" },
    { ...legacyReceipt, simulated: true },
    { ...legacyReceipt, mode: "sandbox", is_test: false },
    { ...legacyReceipt, paypalOrderId: "MISMATCHEDORDER123" },
  ])("rejects unbound or simulated legacy restore %#", async invalid => {
    const h = harness();
    h.rpc.resume.mutate.mockResolvedValue({
      phase1: PHASE1,
      auth: legacyAuth,
      status: "paid",
    });
    h.rpc.status.mutate.mockResolvedValue(invalid as typeof RECEIPT);
    await expect(h.api.resume(AUTH_TOKEN)).rejects.toThrow(UNCERTAIN);
    expect(h.api.getReceipt()).toBeNull();
    expect(h.rpc.capture.mutate).not.toHaveBeenCalled();
  });

  it("never accepts a legacy PayPal receipt during a new NetValve capture", async () => {
    const h = harness();
    await h.initialize();
    h.rpc.capture.mutate.mockResolvedValue(legacyReceipt as typeof RECEIPT);
    expect(await h.api.submit(PHASE1)).toEqual({ status: "uncertain" });
    expect(h.dependencies.onVerified).not.toHaveBeenCalled();
    expect(h.api.getReceipt()).toBeNull();
  });
});

import { TIRZEPATIDE_LP_NETVALVE_QUOTE_CHANGED_MESSAGE as QUOTE_CHANGED } from "../client/tirzepatide-lp-netvalve";
import type {
  TirzepatideLpInitializeDependencies,
  TirzepatideLpQuote,
} from "../client/tirzepatide-lp-transport";

describe("NetValve displayed-quote capture safety", () => {
  const displayedQuote: TirzepatideLpQuote = Object.freeze({
    served: true,
    state: "Texas",
    plan: "monthly",
    medication_cents: 14900,
    shipping_fee: ORDER.shipping_fee,
    total: ORDER.amount,
  });
  const staleQuote: TirzepatideLpQuote = Object.freeze({
    ...displayedQuote,
    shipping_fee: "10.00",
    total: "159.00",
  });
  function withQuote(
    callbacks: Pick<
      TirzepatideLpInitializeDependencies,
      "getDisplayedQuote" | "onOrderQuoteChanged"
    >
  ) {
    const h = harness();
    // initialize copies these optional callbacks, just as the parent does.
    Object.assign(h.dependencies, callbacks);
    return h;
  }

  it("stops SDK submission and capture on price mismatch and requires another deliberate click", async () => {
    const getDisplayedQuote = vi.fn(() => staleQuote);
    const onOrderQuoteChanged = vi.fn();
    const h = withQuote({ getDisplayedQuote, onOrderQuoteChanged });
    await h.initialize();
    expect(await h.api.submit(PHASE1)).toEqual({ status: "error" });
    expect(getDisplayedQuote).toHaveBeenCalledWith();
    expect(h.rpc.createOrder.mutate).toHaveBeenCalledWith({
      checkout_uuid: CHECKOUT,
      phase1: PHASE1,
      demo_mode: false,
    });
    expect(onOrderQuoteChanged).toHaveBeenCalledOnce();
    expect(onOrderQuoteChanged).toHaveBeenCalledWith(displayedQuote);
    expect(Object.isFrozen(onOrderQuoteChanged.mock.calls[0][0])).toBe(true);
    expect(h.dependencies.onError.mock.calls).toEqual([[QUOTE_CHANGED]]);
    expect(h.dependencies.onBusy).toHaveBeenLastCalledWith(false);
    expect(h.dependencies.onVerified).not.toHaveBeenCalled();
    expect(h.api.getReceipt()).toBeNull();
    expect(h.tokenize).not.toHaveBeenCalled();
    expect(h.methods.allFieldsTokenized).not.toHaveBeenCalled();
    h.callbacks.onSubmitPayment(SESSION);
    expect(h.rpc.capture.mutate).not.toHaveBeenCalled();
    expect(h.rpc.retryDeclined.mutate).not.toHaveBeenCalled();
    expect(h.rpc.status.mutate).not.toHaveBeenCalled();
    await expect(h.api.complete({})).rejects.toThrow(UNCERTAIN);
    expect(h.rpc.complete.mutate).not.toHaveBeenCalled();
    expect(await h.api.submit(PHASE1)).toEqual({ status: "error" });
    expect(h.rpc.createOrder.mutate).toHaveBeenCalledOnce();
    expect(h.rpc.capture.mutate).not.toHaveBeenCalled();
  });

  it("updates only from immutable order and frozen shipping snapshot, then reuses UUID/auth to capture once", async () => {
    const created = { ...ORDER };
    let displayed = staleQuote;
    let h!: ReturnType<typeof harness>;
    const getDisplayedQuote = vi.fn(() => {
      // Mutate the external RPC result and form only after the order is stored.
      created.amount = "999.99";
      created.shipping_fee = "99.99";
      created.paymentToken = "b".repeat(43);
      created.paypalOrderId = "NVFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFF";
      h.input.shipping_state = "California";
      h.input.plan = "quarter";
      return displayed;
    });
    const onOrderQuoteChanged = vi.fn((quote: TirzepatideLpQuote) => {
      expect(Object.isFrozen(quote)).toBe(true);
      expect(Object.keys(quote).sort()).toEqual([
        "medication_cents",
        "plan",
        "served",
        "shipping_fee",
        "state",
        "total",
      ]);
      displayed = quote;
    });
    h = withQuote({ getDisplayedQuote, onOrderQuoteChanged });
    h.rpc.createOrder.mutate.mockResolvedValue(created);
    await h.initialize();
    expect(await h.api.submit(h.input)).toEqual({ status: "error" });
    expect(displayed).toEqual(displayedQuote);
    expect(onOrderQuoteChanged).toHaveBeenCalledOnce();
    expect(h.tokenize).not.toHaveBeenCalled();
    expect(h.rpc.capture.mutate).not.toHaveBeenCalled();
    expect(await h.api.submit(PHASE1)).toEqual({
      status: "verified",
      orderID: ORDER.paypalOrderId,
    });
    expect(getDisplayedQuote).toHaveBeenCalledTimes(2);
    expect(h.browser.crypto.randomUUID).toHaveBeenCalledOnce();
    expect(h.rpc.createOrder.mutate).toHaveBeenCalledOnce();
    expect(h.rpc.createOrder.mutate).toHaveBeenCalledWith({
      checkout_uuid: CHECKOUT,
      phase1: PHASE1,
      demo_mode: false,
    });
    expect(h.rpc.capture.mutate).toHaveBeenCalledOnce();
    expect(h.rpc.capture.mutate).toHaveBeenCalledWith({
      ...AUTH,
      netvalvePaymentToken: SESSION,
    });
    expect(h.tokenize).toHaveBeenCalledOnce();
    expect(h.rpc.retryDeclined.mutate).not.toHaveBeenCalled();
    expect(h.sdk.initTokenFields).toHaveBeenCalledOnce();
    expect(h.dependencies.onVerified).toHaveBeenCalledOnce();
    expect(h.dependencies.onError.mock.calls).toEqual([[QUOTE_CHANGED]]);
    expect(h.dependencies.onPaymentAttempt.mock.calls).toEqual([
      ["started"],
      ["failed"],
      ["started"],
    ]);
    expect(await h.api.submit(h.input)).toEqual({
      status: "blocked",
      reason: "verified",
    });
    expect(h.rpc.capture.mutate).toHaveBeenCalledOnce();
  });

  it.each([
    { shipping_fee: "15.73", total: "165.73", medication_cents: 15000 },
    { shipping_fee: "14.73", total: "164.73", medication_cents: 15000 },
  ])(
    "requires exact order total and shipping even for a consistent displayed quote %#",
    async prices => {
      const onOrderQuoteChanged = vi.fn();
      const h = withQuote({
        getDisplayedQuote: () => ({ ...displayedQuote, ...prices }),
        onOrderQuoteChanged,
      });
      await h.initialize();
      expect(await h.api.submit(PHASE1)).toEqual({ status: "error" });
      expect(onOrderQuoteChanged).toHaveBeenCalledOnce();
      expect(onOrderQuoteChanged).toHaveBeenCalledWith(displayedQuote);
      expect(h.tokenize).not.toHaveBeenCalled();
      expect(h.rpc.capture.mutate).not.toHaveBeenCalled();
    }
  );

  it.each([
    { state: "California" },
    { state: "TX" },
    { state: "texas" },
    { plan: "quarter" },
  ])(
    "blocks nonmatching canonical shipping state or plan without rewriting the summary %#",
    async mismatch => {
      const onOrderQuoteChanged = vi.fn();
      const h = withQuote({
        getDisplayedQuote: () =>
          ({ ...displayedQuote, ...mismatch }) as TirzepatideLpQuote,
        onOrderQuoteChanged,
      });
      await h.initialize();
      expect(await h.api.submit(PHASE1)).toEqual({ status: "error" });
      expect(h.dependencies.onError).toHaveBeenLastCalledWith(QUOTE_CHANGED);
      expect(onOrderQuoteChanged).not.toHaveBeenCalled();
      expect(h.tokenize).not.toHaveBeenCalled();
      expect(h.rpc.capture.mutate).not.toHaveBeenCalled();
    }
  );

  it.each([
    null,
    undefined,
    {},
    { ...displayedQuote, served: false },
    { ...displayedQuote, served: "true" },
    { ...displayedQuote, state: undefined },
    { ...displayedQuote, plan: undefined },
    { ...displayedQuote, medication_cents: -1 },
    { ...displayedQuote, medication_cents: 14900.5 },
    { ...displayedQuote, medication_cents: "14900" },
    { ...displayedQuote, medication_cents: Number.NaN },
    { ...displayedQuote, medication_cents: Number.MAX_SAFE_INTEGER + 1 },
    { ...displayedQuote, medication_cents: 14901 },
    { ...displayedQuote, shipping_fee: 15.73 },
    { ...displayedQuote, shipping_fee: "015.73" },
    { ...displayedQuote, shipping_fee: "15.730" },
    { ...displayedQuote, total: 164.73 },
    { ...displayedQuote, total: "164.7" },
    { ...displayedQuote, total: "90071992547409.92" },
    {
      ...displayedQuote,
      medication_cents: Number.MAX_SAFE_INTEGER,
      shipping_fee: "0.01",
      total: "90071992547409.91",
    },
  ])(
    "fails closed on missing, unserved, malformed, inconsistent or unsafe quote %#",
    async invalid => {
      let displayed: unknown = invalid;
      const onOrderQuoteChanged = vi.fn();
      const h = withQuote({
        getDisplayedQuote: () => displayed as TirzepatideLpQuote | null,
        onOrderQuoteChanged,
      });
      await h.initialize();
      expect(await h.api.submit(PHASE1)).toEqual({ status: "error" });
      expect(onOrderQuoteChanged).not.toHaveBeenCalled();
      expect(h.tokenize).not.toHaveBeenCalled();
      expect(h.rpc.capture.mutate).not.toHaveBeenCalled();
      expect(h.dependencies.onError.mock.calls).toEqual([[QUOTE_CHANGED]]);
      displayed = displayedQuote;
      expect((await h.api.submit(PHASE1)).status).toBe("verified");
      expect(h.rpc.createOrder.mutate).toHaveBeenCalledOnce();
      expect(h.rpc.capture.mutate).toHaveBeenCalledOnce();
      expect(h.rpc.retryDeclined.mutate).not.toHaveBeenCalled();
    }
  );

  it.each(["getDisplayedQuote", "onOrderQuoteChanged"] as const)(
    "fails closed when %s throws and retains a retryable known order",
    async throwingCallback => {
      let throws = true;
      const h = withQuote({
        getDisplayedQuote: () => {
          if (throws && throwingCallback === "getDisplayedQuote")
            throw new Error("private callback failure");
          return throws ? staleQuote : displayedQuote;
        },
        onOrderQuoteChanged: () => {
          if (throws) throw new Error("private callback failure");
        },
      });
      await h.initialize();
      expect(await h.api.submit(PHASE1)).toEqual({ status: "error" });
      expect(h.tokenize).not.toHaveBeenCalled();
      expect(h.rpc.capture.mutate).not.toHaveBeenCalled();
      expect(h.dependencies.onError.mock.calls).toEqual([[QUOTE_CHANGED]]);
      throws = false;
      expect((await h.api.submit(PHASE1)).status).toBe("verified");
      expect(h.rpc.createOrder.mutate).toHaveBeenCalledOnce();
      expect(h.rpc.capture.mutate).toHaveBeenCalledOnce();
      expect(h.rpc.capture.mutate).toHaveBeenCalledWith({
        ...AUTH,
        netvalvePaymentToken: SESSION,
      });
    }
  );

  it("never invokes quote property getters or treats one as a usable displayed amount", async () => {
    const getter = vi.fn(() => ORDER.amount);
    const h = withQuote({
      getDisplayedQuote: () =>
        Object.defineProperty({ ...displayedQuote }, "total", { get: getter }),
      onOrderQuoteChanged: vi.fn(),
    });
    await h.initialize();
    expect(await h.api.submit(PHASE1)).toEqual({ status: "error" });
    expect(getter).not.toHaveBeenCalled();
    expect(h.tokenize).not.toHaveBeenCalled();
    expect(h.rpc.capture.mutate).not.toHaveBeenCalled();
  });

  it.each([
    { amount: "90071992547409.92", shipping_fee: "15.73" },
    { amount: "164.73", shipping_fee: "165.73" },
  ])(
    "cannot derive an updated quote from unsafe or negative-medication order amounts %#",
    async prices => {
      const onOrderQuoteChanged = vi.fn();
      const h = withQuote({
        getDisplayedQuote: () => displayedQuote,
        onOrderQuoteChanged,
      });
      h.rpc.createOrder.mutate.mockResolvedValue({ ...ORDER, ...prices });
      await h.initialize();
      expect(await h.api.submit(PHASE1)).toEqual({ status: "error" });
      expect(onOrderQuoteChanged).not.toHaveBeenCalled();
      expect(h.tokenize).not.toHaveBeenCalled();
      expect(h.rpc.capture.mutate).not.toHaveBeenCalled();
      expect(h.dependencies.onError).toHaveBeenLastCalledWith(QUOTE_CHANGED);
    }
  );

  it("accepts an equal canonical quote for shipping state rather than residence state", async () => {
    const onOrderQuoteChanged = vi.fn();
    const h = withQuote({
      getDisplayedQuote: () => displayedQuote,
      onOrderQuoteChanged,
    });
    h.input.state = "California";
    await h.initialize();
    expect((await h.api.submit(h.input)).status).toBe("verified");
    expect(onOrderQuoteChanged).not.toHaveBeenCalled();
    expect(h.dependencies.onError).not.toHaveBeenCalled();
    expect(h.tokenize).toHaveBeenCalledOnce();
    expect(h.rpc.capture.mutate).toHaveBeenCalledOnce();
    expect(h.rpc.capture.mutate).toHaveBeenCalledWith({
      ...AUTH,
      netvalvePaymentToken: SESSION,
    });
  });

  it("preserves duplicate-click busy locks during quote reconciliation and deliberate retry capture", async () => {
    let displayed = staleQuote;
    const reentrantClicks: Promise<unknown>[] = [];
    let h!: ReturnType<typeof harness>;
    h = withQuote({
      getDisplayedQuote: () => displayed,
      onOrderQuoteChanged: quote => {
        reentrantClicks.push(h.api.submit(PHASE1));
        displayed = quote;
      },
    });
    await h.initialize();
    const created = deferred<typeof ORDER>();
    h.rpc.createOrder.mutate.mockReturnValue(created.promise);
    const first = h.api.submit(PHASE1);
    await vi.waitFor(() =>
      expect(h.rpc.createOrder.mutate).toHaveBeenCalledOnce()
    );
    expect(await h.api.submit(PHASE1)).toEqual({
      status: "blocked",
      reason: "busy",
    });
    created.resolve(ORDER);
    expect(await first).toEqual({ status: "error" });
    expect(await Promise.all(reentrantClicks)).toEqual([
      { status: "blocked", reason: "busy" },
    ]);
    expect(h.tokenize).not.toHaveBeenCalled();
    const captured = deferred<typeof RECEIPT>();
    h.rpc.capture.mutate.mockReturnValue(captured.promise);
    const retry = h.api.submit(PHASE1);
    await vi.waitFor(() => expect(h.rpc.capture.mutate).toHaveBeenCalledOnce());
    expect(await h.api.submit(PHASE1)).toEqual({
      status: "blocked",
      reason: "busy",
    });
    captured.resolve(RECEIPT);
    expect((await retry).status).toBe("verified");
    expect(h.rpc.createOrder.mutate).toHaveBeenCalledOnce();
    expect(h.browser.crypto.randomUUID).toHaveBeenCalledOnce();
    expect(h.tokenize).toHaveBeenCalledOnce();
    expect(h.rpc.capture.mutate).toHaveBeenCalledOnce();
  });

  it("does not add a quote contract for consumers that only provide the update callback", async () => {
    const onOrderQuoteChanged = vi.fn();
    const h = withQuote({ onOrderQuoteChanged });
    await h.initialize();
    expect((await h.api.submit(PHASE1)).status).toBe("verified");
    expect(onOrderQuoteChanged).not.toHaveBeenCalled();
    expect(h.rpc.capture.mutate).toHaveBeenCalledOnce();
  });

  it.each([
    ["shipping_address_line1", "456 Corrected Street"],
    ["shipping_city", "Dallas"],
    ["shipping_zip", "75201"],
    ["first_name", "Corrected"],
    ["email", "corrected@example.test"],
    ["phone", "+15555555556"],
    ["weight_lbs", 205],
    ["medication_choice", "No"],
    ["shipping_state", "California"],
    ["plan", "quarter"],
  ] as const)("never captures a stale immutable order after a reviewed-quote edit to %s", async (field, value) => {
    let displayed = staleQuote;
    const h = withQuote({ getDisplayedQuote: () => displayed, onOrderQuoteChanged: quote => { displayed = quote; } });
    vi.mocked(h.browser.crypto.randomUUID).mockReturnValueOnce(CHECKOUT).mockReturnValueOnce(NEXT);
    await h.initialize();
    expect((await h.api.submit(h.input)).status).toBe("error");
    expect(h.rpc.capture.mutate).not.toHaveBeenCalled();
    expect(h.tokenize).not.toHaveBeenCalled();
    Object.assign(h.input, { [field]: value });
    const medication = h.input.plan === "quarter" ? 29900 : 14900;
    displayed = { served: true, state: h.input.shipping_state, plan: h.input.plan, medication_cents: medication, shipping_fee: ORDER.shipping_fee, total: ((medication + 1573) / 100).toFixed(2) };
    const nextOrder = { ...ORDER, internalOrderUUID: NEXT, paypalOrderId: `NV${NEXT.replace(/-/g, "").toUpperCase()}`, paymentToken: "b".repeat(43), amount: displayed.total };
    h.rpc.createOrder.mutate.mockResolvedValue(nextOrder);
    h.rpc.capture.mutate.mockResolvedValue({ ...RECEIPT, ...nextOrder, captureId: "2" });
    expect((await h.api.submit(h.input)).status).toBe("verified");
    expect(h.rpc.createOrder.mutate).toHaveBeenCalledTimes(2);
    expect(h.rpc.createOrder.mutate.mock.calls[0][0].phase1).toEqual(PHASE1);
    expect(h.rpc.createOrder.mutate).toHaveBeenLastCalledWith({ checkout_uuid: NEXT, phase1: h.input, demo_mode: false });
    expect(h.rpc.capture.mutate.mock.calls).toEqual([[{ clientCheckoutUUID: NEXT, paymentToken: nextOrder.paymentToken, paypalOrderId: nextOrder.paypalOrderId, netvalvePaymentToken: SESSION }]]);
    expect(h.tokenize).toHaveBeenCalledOnce();
    expect(h.rpc.retryDeclined.mutate).not.toHaveBeenCalled();
  });

  it("validates edited details before any new order and lets corrected original details reuse the unpaid order", async () => {
    let displayed = staleQuote;
    const h = withQuote({ getDisplayedQuote: () => displayed, onOrderQuoteChanged: quote => { displayed = quote; } });
    await h.initialize();
    expect((await h.api.submit(h.input)).status).toBe("error");
    h.input.shipping_zip = "invalid";
    expect((await h.api.submit(h.input)).status).toBe("error");
    expect(h.rpc.createOrder.mutate).toHaveBeenCalledOnce();
    expect(h.rpc.capture.mutate).not.toHaveBeenCalled();
    expect(h.tokenize).not.toHaveBeenCalled();
    h.input.shipping_zip = PHASE1.shipping_zip;
    expect((await h.api.submit(h.input)).status).toBe("verified");
    expect(h.rpc.createOrder.mutate).toHaveBeenCalledOnce();
    expect(h.rpc.capture.mutate).toHaveBeenCalledWith({ ...AUTH, netvalvePaymentToken: SESSION });
  });

  it("requires another explicit click if an edited-details order also changes the displayed shipping quote", async () => {
    let displayed = staleQuote;
    const h = withQuote({ getDisplayedQuote: () => displayed, onOrderQuoteChanged: quote => { displayed = quote; } });
    vi.mocked(h.browser.crypto.randomUUID).mockReturnValueOnce(CHECKOUT).mockReturnValueOnce(NEXT);
    await h.initialize();
    expect((await h.api.submit(h.input)).status).toBe("error");
    h.input.shipping_state = "California";
    displayed = { ...displayedQuote, state: "California", shipping_fee: "25.00", total: "174.00" };
    const nextOrder = { ...ORDER, internalOrderUUID: NEXT, paypalOrderId: `NV${NEXT.replace(/-/g, "").toUpperCase()}`, paymentToken: "b".repeat(43), shipping_fee: "30.00", amount: "179.00" };
    h.rpc.createOrder.mutate.mockResolvedValue(nextOrder);
    h.rpc.capture.mutate.mockResolvedValue({ ...RECEIPT, ...nextOrder, captureId: "2" });
    expect((await h.api.submit(h.input)).status).toBe("error");
    expect(displayed).toEqual({ served: true, state: "California", plan: "monthly", medication_cents: 14900, shipping_fee: "30.00", total: "179.00" });
    expect(h.rpc.capture.mutate).not.toHaveBeenCalled();
    expect(h.tokenize).not.toHaveBeenCalled();
    expect((await h.api.submit(h.input)).status).toBe("verified");
    expect(h.rpc.createOrder.mutate).toHaveBeenCalledTimes(2);
    expect(h.browser.crypto.randomUUID).toHaveBeenCalledTimes(2);
    expect(h.rpc.capture.mutate).toHaveBeenCalledOnce();
    expect(h.tokenize).toHaveBeenCalledOnce();
    expect(h.rpc.capture.mutate).toHaveBeenCalledWith({ clientCheckoutUUID: NEXT, paymentToken: nextOrder.paymentToken, paypalOrderId: nextOrder.paypalOrderId, netvalvePaymentToken: SESSION });
  });
});

describe("NetValve factory-only confirmed-payment hook", () => {
  it("waits for validated capture, runs once before onVerified, and never replays on duplicate clicks or completion", async () => {
    const sequence: string[] = [];
    const onConfirmedPayment = vi.fn(() => { sequence.push("confirmed"); });
    const h = harness(onConfirmedPayment);
    h.dependencies.onVerified.mockImplementation(() => { sequence.push("verified"); });
    expect(h.dependencies).not.toHaveProperty("onConfirmedPayment");
    await h.initialize();
    h.callbacks.onSubmitPayment(SESSION);
    expect(onConfirmedPayment).not.toHaveBeenCalled();
    const capture = deferred<typeof RECEIPT>();
    h.rpc.capture.mutate.mockReturnValue(capture.promise);
    const submitted = h.api.submit(PHASE1);
    await vi.waitFor(() => expect(h.rpc.capture.mutate).toHaveBeenCalledOnce());
    expect(onConfirmedPayment).not.toHaveBeenCalled();
    expect(h.dependencies.onVerified).not.toHaveBeenCalled();
    expect(await h.api.submit(PHASE1)).toEqual({ status: "blocked", reason: "busy" });
    expect(onConfirmedPayment).not.toHaveBeenCalled();
    capture.resolve(RECEIPT);
    expect(await submitted).toEqual({ status: "verified", orderID: ORDER.paypalOrderId });
    expect(sequence).toEqual(["confirmed", "verified"]);
    expect(onConfirmedPayment).toHaveBeenCalledOnce();
    const [confirmedReceipt, confirmedAuth] = onConfirmedPayment.mock.calls[0] as unknown as [unknown, unknown];
    expect(confirmedReceipt).toBe(h.api.getReceipt());
    expect(confirmedAuth).toEqual(AUTH);
    expect(Object.isFrozen(confirmedReceipt)).toBe(true);
    expect(Object.isFrozen(confirmedAuth)).toBe(true);
    expect(confirmedReceipt).not.toHaveProperty("paymentToken");
    expect(await h.api.submit(PHASE1)).toEqual({ status: "blocked", reason: "verified" });
    h.callbacks.onSubmitPayment(SESSION);
    await h.api.complete({});
    await h.api.complete({});
    expect(onConfirmedPayment).toHaveBeenCalledOnce();
    expect(h.dependencies.onVerified).toHaveBeenCalledOnce();
    expect(h.rpc.capture.mutate).toHaveBeenCalledOnce();
  });

  it.each([
    { ...RECEIPT, status: "PENDING", captureId: null },
    { ...RECEIPT, status: "DECLINED" },
    { ...RECEIPT, internalOrderUUID: NEXT },
    { ...RECEIPT, paypalOrderId: "NVFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFF" },
    { ...RECEIPT, amount: "0.01" },
    { ...RECEIPT, shipping_fee: "0.00" },
    { ...RECEIPT, captureId: null },
    { ...RECEIPT, captureId: "NOTACAPTURE" },
    { ...RECEIPT, provider: "paypal" },
    { ...RECEIPT, mode: "live", is_test: false },
    { ...RECEIPT, simulated: true },
  ])("does not confirm invalid or mismatched capture %#", async invalid => {
    const onConfirmedPayment = vi.fn();
    const h = harness(onConfirmedPayment);
    await h.initialize();
    h.rpc.capture.mutate.mockResolvedValue(invalid as typeof RECEIPT);
    expect(await h.api.submit(PHASE1)).toEqual({ status: "uncertain" });
    expect(onConfirmedPayment).not.toHaveBeenCalled();
    expect(h.dependencies.onVerified).not.toHaveBeenCalled();
    expect(h.api.getReceipt()).toBeNull();
    await expect(h.api.complete({})).rejects.toThrow(UNCERTAIN);
    expect(await h.api.submit(PHASE1)).toEqual({ status: "blocked", reason: "uncertain" });
    expect(onConfirmedPayment).not.toHaveBeenCalled();
  });

  it.each([DECLINED, "Lost capture response"])("does not confirm a rejected capture: %s", async message => {
    const onConfirmedPayment = vi.fn();
    const h = harness(onConfirmedPayment);
    await h.initialize();
    h.rpc.capture.mutate.mockRejectedValueOnce(new Error(message));
    expect((await h.api.submit(PHASE1)).status).toBe(message === DECLINED ? "declined" : "uncertain");
    expect(onConfirmedPayment).not.toHaveBeenCalled();
    expect(h.dependencies.onVerified).not.toHaveBeenCalled();
    expect(h.api.getReceipt()).toBeNull();
  });

  it("does not confirm late capture success after uncertainty has settled", async () => {
    const onConfirmedPayment = vi.fn();
    const h = harness(onConfirmedPayment);
    await h.initialize();
    vi.useFakeTimers();
    const capture = deferred<typeof RECEIPT>();
    h.rpc.capture.mutate.mockReturnValue(capture.promise);
    const submitted = h.api.submit(PHASE1);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(await submitted).toEqual({ status: "uncertain" });
    capture.resolve(RECEIPT);
    await vi.advanceTimersByTimeAsync(0);
    expect(onConfirmedPayment).not.toHaveBeenCalled();
    expect(h.dependencies.onVerified).not.toHaveBeenCalled();
    expect(h.api.getReceipt()).toBeNull();
  });

  it.each(["restore", "resume"] as const)("never confirms %s reconciliation or its completion", async method => {
    const onConfirmedPayment = vi.fn();
    const h = harness(onConfirmedPayment);
    expect((await h.api[method](AUTH_TOKEN)).status).toBe("paid");
    expect(h.api.getReceipt()?.status).toBe("COMPLETED");
    await h.api.complete({});
    expect(await h.api.submit(PHASE1)).toEqual({ status: "blocked", reason: "verified" });
    expect(onConfirmedPayment).not.toHaveBeenCalled();
    expect(h.dependencies.onVerified).not.toHaveBeenCalled();
    expect(h.rpc.capture.mutate).not.toHaveBeenCalled();
    expect(h.appendChild).not.toHaveBeenCalled();
  });

  it.each(["throw", "reject", "pending"] as const)("a %s hook cannot delay or fail verified payment", async behavior => {
    const sequence: string[] = [];
    const pending = deferred<void>();
    const onConfirmedPayment = vi.fn(() => {
      sequence.push("confirmed");
      if (behavior === "throw") throw new Error("Measurement failed");
      if (behavior === "reject") return Promise.reject(new Error("Measurement failed"));
      return pending.promise;
    });
    const h = harness(onConfirmedPayment);
    h.dependencies.onVerified.mockImplementation(() => { sequence.push("verified"); });
    await h.initialize();
    expect(await h.api.submit(PHASE1)).toEqual({ status: "verified", orderID: ORDER.paypalOrderId });
    expect(sequence).toEqual(["confirmed", "verified"]);
    expect(onConfirmedPayment).toHaveBeenCalledOnce();
    expect(h.dependencies.onError).not.toHaveBeenCalled();
    expect(h.dependencies.onBusy).toHaveBeenLastCalledWith(false);
    expect(h.api.getReceipt()?.status).toBe("COMPLETED");
    expect(await h.api.complete({})).toEqual({ status: "completed" });
    pending.resolve();
  });
});

/** Every case uses the actual adapter with injected RPC/FakeDOM; no provider code runs. */
describe("normal NetValve server-selected Live and Sandbox mode binding", () => {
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
      expect(note).toBe("Secure card payment processed by Corepay / NetValve.");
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
      served: true, state: "Texas", plan: "monthly", medication_cents: 14900,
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
    expect(h.dependencies.onError).toHaveBeenLastCalledWith(QUOTE_CHANGED);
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
