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
import type { TirzepatidePhase1 } from "../server/tirzepatideLpModel";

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
  useDeferred = true,
  onConfirmedPayment?: Parameters<
    typeof createTirzepatideLpNetvalveTransport
  >[0]["onConfirmedPayment"]
) {
  const dom = domHarness();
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
    config: { query: vi.fn(async () => CONFIG) },
    netvalveFields: { query: vi.fn(async () => FIELDS) },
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
    createOrder: { mutate: vi.fn(async () => ORDER) },
    capture: { mutate: vi.fn(async () => RECEIPT) },
    status: { mutate: vi.fn(async () => RECEIPT) },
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
  const pending = {orderId: INTERNAL, status: "pending_medical_review" as const, cardSaved: true, paymentVerified: false, totalCents: 16473, shippingCents: 1573, card: null, message: "No payment collected"};
  const deferredApi = {
    read: vi.fn(async () => ({mode: "sandbox" as const, enrollmentEnabled: true, chargingEnabled: false, message: ""})),
    begin: vi.fn(async () => ({...pending, status: "awaiting_card_setup" as const, cardSaved: false})),
    enroll: vi.fn(async () => pending),
    status: vi.fn(async () => pending),
    complete: vi.fn(async () => ({status: "completed" as const})),
    restore: vi.fn(async () => ({phase1: PHASE1, auth: AUTH, status: "pending" as const, deferred: pending})),
  };
  const displayed = {served: true, state: "Texas", plan: "monthly" as const, medication_cents: 14900, shipping_fee: "15.73", total: "164.73"};
  const input = structuredClone(PHASE1);
  const dependencies = {
    containers: { number: "#cardNum", expiry: "#cardExp", cvc: "#cardCvc" },
    getPhase1: vi.fn(() => input),
    onBusy: vi.fn(),
    onError: vi.fn(),
    onVerified: vi.fn(),
    onPaymentAttempt: vi.fn(),
    onCardSaved: vi.fn(),
    getDeferredConsent: vi.fn(() => true),
    getDisplayedQuote: vi.fn(() => displayed),
  };
  const api = createTirzepatideLpNetvalveTransport({
    rpc: rpc as TirzepatideLpNetvalveRpc,
    browser: dom.browser,
    onConfirmedPayment,
    ...(useDeferred ? {deferred: deferredApi} : {}),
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
    pending,
    deferredApi,
    displayed,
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

describe("patient deferred card saving — mocked SDK/RPC only", () => {
  it.each(["disabled", "missing", "failed"])("fails closed on %s readiness before config, SDK or order work", async kind => {
    const h = harness();
    if (kind === "failed") h.deferredApi.read.mockRejectedValueOnce(new Error("private"));
    else h.deferredApi.read.mockResolvedValueOnce(kind === "missing" ? {} as any : {mode: "sandbox", enrollmentEnabled: false, chargingEnabled: false, message: ""});
    expect(await h.api.init(h.dependencies)).toEqual({status: "unavailable"});
    expect(h.rpc.config.query).not.toHaveBeenCalled(); expect(h.rpc.netvalveFields.query).not.toHaveBeenCalled();
    expect(h.appendChild).not.toHaveBeenCalled(); expect(h.sdk.initTokenFields).not.toHaveBeenCalled();
    expect(h.rpc.createOrder.mutate).not.toHaveBeenCalled(); expect(h.rpc.capture.mutate).not.toHaveBeenCalled();
    expect(h.deferredApi.begin).not.toHaveBeenCalled(); expect(h.deferredApi.enroll).not.toHaveBeenCalled();
    expect(h.dependencies.onError).toHaveBeenCalledWith(expect.stringContaining("Card saving is unavailable"));
    expect(h.api.getReceipt()).toBeNull(); expect(h.dependencies.onCardSaved).not.toHaveBeenCalled();
  });
  it("single-flights readiness and does not call config while it is unresolved", async () => {
    const h = harness(), gate = deferred<any>(); h.deferredApi.read.mockReturnValueOnce(gate.promise);
    const first = h.api.getDeferredReadiness!(); const init = h.api.init(h.dependencies);
    await Promise.resolve(); expect(h.rpc.config.query).not.toHaveBeenCalled(); expect(h.appendChild).not.toHaveBeenCalled();
    gate.resolve({mode: "sandbox", enrollmentEnabled: false, chargingEnabled: false});
    expect((await first).enrollmentEnabled).toBe(false); expect((await init).status).toBe("unavailable");
    expect(h.deferredApi.read).toHaveBeenCalledOnce();
  });
  it("requires deliberate consent before validation, tokenization or enrollment", async () => {
    const h = harness(); await h.initialize(); h.dependencies.getDeferredConsent.mockReturnValue(false);
    expect(await h.api.submit(PHASE1)).toEqual({status: "error"});
    expect(h.methods.validateFields).not.toHaveBeenCalled(); expect(h.tokenize).not.toHaveBeenCalled();
    expect(h.rpc.createOrder.mutate).not.toHaveBeenCalled(); expect(h.deferredApi.begin).not.toHaveBeenCalled();
    expect(h.rpc.capture.mutate).not.toHaveBeenCalled(); expect(h.dependencies.onCardSaved).not.toHaveBeenCalled();
  });
  it("saves only after tokenization and exact consent/quote, never captures or claims payment", async () => {
    const confirmed = vi.fn(), h = harness(true, confirmed); await h.initialize();
    expect(await h.api.submit(PHASE1)).toEqual({status: "saved", orderID: ORDER.paypalOrderId});
    expect(h.deferredApi.begin).toHaveBeenCalledWith({auth: AUTH, consent: {accepted: true, version: "tirzepatide-deferred-v1", totalCents: 16473}});
    expect(h.deferredApi.enroll).toHaveBeenCalledWith({auth: AUTH, hpfToken: SESSION});
    expect(h.tokenize.mock.invocationCallOrder[0]).toBeLessThan(h.deferredApi.begin.mock.invocationCallOrder[0]);
    expect(h.deferredApi.begin.mock.invocationCallOrder[0]).toBeLessThan(h.deferredApi.enroll.mock.invocationCallOrder[0]);
    expect(h.rpc.capture.mutate).not.toHaveBeenCalled(); expect(h.rpc.status.mutate).not.toHaveBeenCalled();
    expect(h.rpc.retryDeclined.mutate).not.toHaveBeenCalled(); expect(h.dependencies.onVerified).not.toHaveBeenCalled();
    expect(confirmed).not.toHaveBeenCalled(); expect(h.api.getReceipt()).toBeNull();
    expect(h.dependencies.onCardSaved).toHaveBeenCalledWith(expect.objectContaining({cardSaved: true, paymentVerified: false, status: "pending_medical_review"}));
    expect(await h.api.submit(PHASE1)).toEqual({status: "blocked", reason: "verified"}); expect(h.deferredApi.enroll).toHaveBeenCalledOnce();
  });
  it("blocks changed displayed quote before tokenization and retains one immutable order", async () => {
    const h = harness(); await h.initialize(); h.displayed.total = "174.00"; h.displayed.shipping_fee = "25.00";
    expect((await h.api.submit(PHASE1)).status).toBe("error"); expect(h.tokenize).not.toHaveBeenCalled();
    expect(h.deferredApi.begin).not.toHaveBeenCalled(); expect(h.deferredApi.enroll).not.toHaveBeenCalled();
    h.displayed.total = ORDER.amount; h.displayed.shipping_fee = ORDER.shipping_fee;
    expect((await h.api.submit(PHASE1)).status).toBe("saved"); expect(h.rpc.createOrder.mutate).toHaveBeenCalledOnce();
  });
  it("rejects mismatched amount responses without pretending saved", async () => {
    const h = harness(); await h.initialize(); h.deferredApi.enroll.mockResolvedValueOnce({...h.pending, totalCents: 1});
    expect((await h.api.submit(PHASE1)).status).toBe("uncertain");
    expect(h.dependencies.onCardSaved).not.toHaveBeenCalled(); expect(h.dependencies.onVerified).not.toHaveBeenCalled();
    expect(h.api.getReceipt()).toBeNull(); expect(h.rpc.capture.mutate).not.toHaveBeenCalled(); await expect(h.api.complete({})).rejects.toThrow();
  });
  it("does not accept paid enrollment responses as saved", async () => {
    const h = harness(); await h.initialize(); h.deferredApi.enroll.mockResolvedValueOnce({...h.pending, status: "paid", paymentVerified: true} as any);
    expect((await h.api.submit(PHASE1)).status).toBe("uncertain");
    expect(h.dependencies.onVerified).not.toHaveBeenCalled(); expect(h.dependencies.onCardSaved).not.toHaveBeenCalled(); expect(h.api.getReceipt()).toBeNull();
  });
  it("fails closed on lost enrollment response and never retries, charges, or completes medical", async () => {
    const h = harness(); await h.initialize(); h.deferredApi.enroll.mockRejectedValueOnce(new Error("private provider details"));
    expect((await h.api.submit(PHASE1)).status).toBe("uncertain"); expect((await h.api.submit(PHASE1)).status).toBe("blocked");
    await expect(h.api.complete({})).rejects.toThrow(); expect(h.deferredApi.complete).not.toHaveBeenCalled();
    expect(h.deferredApi.enroll).toHaveBeenCalledOnce(); expect(h.rpc.capture.mutate).not.toHaveBeenCalled();
  });
  it("masks merchant secure card components and script before SDK attachment", async () => {
    const h = harness(); await h.initialize();
    for (const element of [...h.scripts, ...h.root.querySelectorAll("netvalve-cardnumber,netvalve-expiry,netvalve-cvv,form")]) {
      expect(element.hasAttribute("data-hj-suppress")).toBe(true); expect(element.hasAttribute("data-cs-mask")).toBe(true);
    }
    expect(h.number.querySelector("netvalve-cardnumber")?.hasAttribute("data-cs-mask")).toBe(true);
  });
  it("submits medical input through deferred completion only, remaining unpaid", async () => {
    const h = harness(); await expect(h.api.complete({})).rejects.toThrow(); await h.initialize(); await h.api.submit(PHASE1);
    const medical = {consent_telehealth: true, signature_typed_name: "Private Patient"};
    expect(await h.api.complete(medical)).toEqual({status: "completed"}); expect(h.deferredApi.complete).toHaveBeenCalledWith({auth: AUTH, medical});
    expect((h.deferredApi.complete.mock.calls[0] as any)[0].medical).not.toBe(medical);
    await h.api.complete(medical); expect(h.deferredApi.complete).toHaveBeenCalledOnce();
    expect(h.rpc.complete.mutate).not.toHaveBeenCalled(); expect(h.rpc.capture.mutate).not.toHaveBeenCalled(); expect(h.api.getReceipt()).toBeNull();
  });
  it("restores genuine pending capability without SDK or payment", async () => {
    const h = harness(); h.rpc.restore.mutate.mockRejectedValueOnce(new Error("not legacy paid"));
    const restored = await h.api.restore(AUTH_TOKEN); expect(restored.status).toBe("pending"); expect(restored.deferred?.status).toBe("pending_medical_review");
    expect(h.deferredApi.restore).toHaveBeenCalledWith({payment_token: AUTH_TOKEN});
    expect(h.rpc.config.query).not.toHaveBeenCalled(); expect(h.deferredApi.read).not.toHaveBeenCalled(); expect(h.appendChild).not.toHaveBeenCalled();
    expect(h.rpc.capture.mutate).not.toHaveBeenCalled(); expect(h.api.getReceipt()).toBeNull(); expect(await h.api.complete({})).toEqual({status: "completed"});
  });
  it("restores genuinely-paid capability without deferred readiness", async () => {
    const h = harness(); const restored = await h.api.restore(AUTH_TOKEN);
    expect(restored.status).toBe("paid"); expect(h.api.getReceipt()?.status).toBe("COMPLETED");
    expect(h.deferredApi.restore).not.toHaveBeenCalled(); expect(h.deferredApi.read).not.toHaveBeenCalled();
    await h.api.complete({}); expect(h.rpc.complete.mutate).toHaveBeenCalledOnce(); expect(h.deferredApi.complete).not.toHaveBeenCalled();
  });
  it("retains exact legacy checkout when no deferred dependency is passed", async () => {
    const h = harness(false); await h.initialize(); expect((await h.api.submit(PHASE1)).status).toBe("verified");
    expect(h.rpc.capture.mutate).toHaveBeenCalledOnce(); expect(h.dependencies.onVerified).toHaveBeenCalledOnce();
    expect(h.dependencies.onCardSaved).not.toHaveBeenCalled(); expect(h.deferredApi.read).not.toHaveBeenCalled();
    expect(h.api.getDeferredReadiness).toBeUndefined(); expect(h.api.getDeferredStatus).toBeUndefined();
  });
});
describe("safe deferred status copy", () => {
  it("does not promise no payment after an uncertain charge and never exposes raw server text", async () => {
    const h=harness();await h.initialize();await h.api.submit(PHASE1);
    h.deferredApi.status.mockResolvedValueOnce({...h.pending,status:"charge_uncertain",message:"private vault value"} as any);
    const state=await h.api.getDeferredStatus!();
    expect(state.message).toContain("Payment is unconfirmed");expect(state.message).not.toContain("No payment");expect(state.message).not.toContain("private");
    expect(h.api.getReceipt()).toBeNull();expect(h.dependencies.onVerified).not.toHaveBeenCalled();
  });
  it("rejects a pending restore whose order does not match its capability binding", async () => {
    const h=harness();h.rpc.restore.mutate.mockRejectedValueOnce(new Error("not legacy"));
    h.deferredApi.status.mockResolvedValueOnce({...h.pending,orderId:NEXT});
    await expect(h.api.restore(AUTH_TOKEN)).rejects.toThrow();expect(h.api.getReceipt()).toBeNull();
  });
});
