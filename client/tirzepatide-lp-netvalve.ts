/**
 * Dormant, Sandbox-only NetValve Token Fields adapter. No entrypoint side effects.
 * Official contract (reviewed 2026-12-08):
 * https://docs.netvalve.com/guides/integration-methods/token-fields/sdk-integration
 * https://docs.netvalve.com/guides/integration-methods/token-fields/js-sdk-conf
 * https://docs.netvalve.com/guides/integration-methods/token-fields/form-submission
 * https://docs.netvalve.com/guides/integration-methods/token-fields/sdk-methods
 * https://docs.netvalve.com/guides/integration-methods/token-fields/events
 * https://docs.netvalve.com/guides/integration-methods/token-fields/validation
 * https://docs.netvalve.com/guides/integration-methods/token-fields/styling
 * Initialization docs show an obsolete development host and UUID "integrity".
 * Only the parent's verified UAT host and real browser-enforced SRI are accepted.
 * No documented reset/session-rotation method exists. Declined fields stay mounted;
 * a subsequent user submit revalidates/tokenizes through the same SDK. If a consumed
 * session cannot tokenize, stop safely rather than invent a reset or clear fields.
 */
import type {
  TirzepatideLpApi,
  TirzepatideLpInitializeDependencies,
  TirzepatideLpQuote,
  TirzepatideLpRestored,
  TirzepatideLpRpc,
} from "./tirzepatide-lp-transport";
import type {
  TirzepatideLpCaptureInput,
  TirzepatideLpCreateResult,
  TirzepatideLpReceipt,
} from "../server/tirzepatideLpPayment";
import {
  validateTirzepatidePhase1,
  type TirzepatidePhase1,
} from "../server/tirzepatideLpModel";
import { DEFERRED_BILLING_CONSENT_VERSION, type DeferredPatientResult, type DeferredReadiness } from "../shared/tirzepatideDeferred";
import {
  TIRZEPATIDE_LP_CARD_DECLINED_MESSAGE as DECLINED,
  TIRZEPATIDE_LP_CARD_ERROR_MESSAGE as ERROR,
  TIRZEPATIDE_LP_CARD_UNAVAILABLE_MESSAGE as UNAVAILABLE,
  TIRZEPATIDE_LP_CARD_UNCERTAIN_MESSAGE as UNCERTAIN,
  type TirzepatideLpCardReadyResult,
  type TirzepatideLpCardSubmitResult,
} from "./tirzepatide-lp-card-fields";

export const TIRZEPATIDE_LP_NETVALVE_QUOTE_CHANGED_MESSAGE =
  "Your total changed. Please review the updated order summary and click Complete Order again.";

export type TirzepatideLpNetvalveConfig = Readonly<{
  provider: "netvalve";
  mode: "sandbox";
}>;
export type TirzepatideLpNetvalveFields = TirzepatideLpNetvalveConfig &
  Readonly<{
    scriptSrc: string;
    integrity: string;
    /** SDK session identifier, NOT authorization and NOT proof of tokenization. */
    paymentToken: string;
  }>;
export interface TirzepatideLpNetvalveRpc
  extends Omit<TirzepatideLpRpc, "config" | "capture"> {
  config: {
    query(input: { demo_mode: false }): Promise<TirzepatideLpNetvalveConfig>;
  };
  netvalveFields: { query(): Promise<TirzepatideLpNetvalveFields> };
  capture: {
    mutate(
      input: TirzepatideLpCaptureInput & { netvalvePaymentToken: string }
    ): Promise<TirzepatideLpReceipt>;
  };
}
export interface TirzepatideLpNetvalveMethods {
  validateFields(): Promise<boolean>;
  allFieldsTokenized(): boolean;
}
export interface TirzepatideLpNetvalveOptions {
  formSelector: string;
  payButtonId: string;
  interceptFormSubmit: true;
  debug: false;
  fields: {
    cardNumber: { containerSelector: string };
    cardCvv: { containerSelector: string };
    cardExpiry: { containerSelector: string };
  };
  inputStyles: Record<string, string>;
  invalidStyles: Record<string, string>;
  defaultIframeHeight: string;
  onValidate(data: unknown): void;
  onSubmitPayment(paymentToken: unknown): void;
}
export interface TirzepatideLpNetvalveSdk {
  initTokenFields(
    options: TirzepatideLpNetvalveOptions
  ): Promise<TirzepatideLpNetvalveMethods> | TirzepatideLpNetvalveMethods;
}
export interface TirzepatideLpNetvalveBrowser {
  document: Document;
  crypto: Pick<Crypto, "randomUUID">;
  Netvalve?: TirzepatideLpNetvalveSdk;
  MutationObserver: typeof MutationObserver;
  addEventListener: Window["addEventListener"];
  removeEventListener: Window["removeEventListener"];
}
export interface TirzepatideLpNetvalveDependencies {
  rpc: TirzepatideLpNetvalveRpc;
  browser: TirzepatideLpNetvalveBrowser;
  /** Only the original patient route injects this. Absence retains legacy behavior. */
  deferred?: TirzepatideLpDeferredDependencies;
  onConfirmedPayment?(receipt: Readonly<TirzepatideLpReceipt>, auth: Readonly<TirzepatideLpCaptureInput>): unknown;
}
export interface TirzepatideLpDeferredDependencies {
  read(): Promise<DeferredReadiness>;
  begin(input: { auth: TirzepatideLpCaptureInput; consent: { accepted: true; version: typeof DEFERRED_BILLING_CONSENT_VERSION; totalCents: number } }): Promise<DeferredPatientResult>;
  enroll(input: { auth: TirzepatideLpCaptureInput; hpfToken: string }): Promise<DeferredPatientResult>;
  status(input: { auth: TirzepatideLpCaptureInput }): Promise<DeferredPatientResult>;
  complete(input: { auth: TirzepatideLpCaptureInput; medical: unknown }): Promise<{ status: "completed" }>;
  restore(input: { payment_token: string }): Promise<TirzepatideLpRestored>;
}
export const TIRZEPATIDE_LP_CARD_SAVING_UNAVAILABLE_MESSAGE =
  "Card saving is unavailable. No charge, authorization or funds hold has been made. Please try again later.";
export const TIRZEPATIDE_LP_DEFERRED_CONSENT_REQUIRED_MESSAGE =
  "Please agree to save your card and to payment only after medical approval before continuing.";
const DEFERRED_ERROR = "We couldn't confirm that your card was saved. Do not try again; please contact the Care Team. No payment has been collected at checkout.";

const ORIGIN = "https://tokenfield.uat.sandbox-netvalve.com";
const UUID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const CAPABILITY = /^[A-Za-z0-9_-]{43}$/;
const MONEY = /^(?:0|[1-9]\d*)\.\d{2}$/;
const DECIMAL_ID = /^[1-9]\d{0,63}$/;
const LEGACY_PROVIDER_ID = /^[A-Z0-9]{6,64}$/;
const TIMEOUT_MS = 15_000;
// Durable row guards and verified provider reads span several database round trips.
// Give the one in-flight server operation time to finish; never replay it on timeout.
const SERVER_TIMEOUT_MS = 60_000;
const SELECTORS = Object.freeze({
  number: "#cardNum",
  expiry: "#cardExp",
  cvc: "#cardCvc",
});
const FORM_ID = "mmd-netvalve-card-form";
const BUTTON_ID = "mmd-netvalve-sdk-submit";
const loads = new WeakMap<
  Document,
  {
    fields: TirzepatideLpNetvalveFields;
    promise: Promise<TirzepatideLpNetvalveSdk>;
  }
>();
const claims = new WeakSet<Document>();
const failure = (message = ERROR) => new Error(message);
function own(value: unknown, key: string): unknown {
  try {
    return value && typeof value === "object"
      ? Object.getOwnPropertyDescriptor(value, key)?.value
      : undefined;
  } catch {
    return undefined;
  }
}
function notify(callback: () => unknown): void {
  try {
    void Promise.resolve(callback()).catch(() => undefined);
  } catch {
    /* UI only. */
  }
}
function freeze<T>(value: T): T {
  if (value && typeof value === "object") {
    for (const child of Object.values(value)) freeze(child);
    Object.freeze(value);
  }
  return value;
}
function bounded<T>(work: Promise<T>, timeoutMs = TIMEOUT_MS): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(failure(UNCERTAIN)), timeoutMs);
    work.then(
      value => {
        clearTimeout(timer);
        resolve(value);
      },
      () => {
        clearTimeout(timer);
        reject(failure(UNCERTAIN));
      }
    );
  });
}
function publicConfig(value: unknown): TirzepatideLpNetvalveConfig {
  if (
    !value ||
    typeof value !== "object" ||
    own(value, "provider") !== "netvalve" ||
    own(value, "mode") !== "sandbox" ||
    Object.keys(value).some(key => !["provider", "mode"].includes(key))
  )
    throw failure(UNAVAILABLE);
  return Object.freeze({ provider: "netvalve", mode: "sandbox" });
}
function fieldsConfig(
  value: TirzepatideLpNetvalveFields
): TirzepatideLpNetvalveFields {
  publicConfig({ provider: own(value, "provider"), mode: own(value, "mode") });
  if (
    !value ||
    Object.keys(value).some(
      key =>
        ![
          "provider",
          "mode",
          "scriptSrc",
          "integrity",
          "paymentToken",
        ].includes(key)
    ) ||
    typeof value.scriptSrc !== "string" ||
    value.scriptSrc.length > 8192 ||
    typeof value.paymentToken !== "string" ||
    !UUID.test(value.paymentToken) ||
    typeof value.integrity !== "string" ||
    !/^(?:sha256-[A-Za-z0-9+/]{43}=|sha384-[A-Za-z0-9+/]{64}|sha512-[A-Za-z0-9+/]{86}==)$/.test(
      value.integrity
    )
  )
    throw failure(UNAVAILABLE);
  let url: URL;
  try {
    url = new URL(value.scriptSrc);
  } catch {
    throw failure(UNAVAILABLE);
  }
  if (
    url.origin !== ORIGIN ||
    url.username ||
    url.password ||
    url.hash ||
    !/^\/sdk\/index\.[A-Za-z0-9_-]+\.js$/.test(url.pathname) ||
    url.searchParams.get("paymentToken") !== value.paymentToken ||
    [...url.searchParams.keys()].some(
      key =>
        !["version", "paymentToken", "jwtToken", "correlationId"].includes(key)
    ) ||
    [...url.searchParams.keys()].some(
      key => url.searchParams.getAll(key).length !== 1
    )
  )
    throw failure(UNAVAILABLE);
  return Object.freeze({
    provider: "netvalve",
    mode: "sandbox",
    scriptSrc: value.scriptSrc,
    integrity: value.integrity,
    paymentToken: value.paymentToken,
  });
}

/** Exact server-minted URL, one load per document, no wildcard hosts or SRI fallback. */
export function loadTirzepatideLpNetvalveSdk(
  browser: TirzepatideLpNetvalveBrowser,
  input: TirzepatideLpNetvalveFields
): Promise<TirzepatideLpNetvalveSdk> {
  let fields: TirzepatideLpNetvalveFields;
  try {
    fields = fieldsConfig(input);
  } catch {
    return Promise.reject(failure(UNAVAILABLE));
  }
  const previous = loads.get(browser.document);
  if (previous)
    return previous.fields.scriptSrc === fields.scriptSrc &&
      previous.fields.integrity === fields.integrity &&
      previous.fields.paymentToken === fields.paymentToken
      ? previous.promise
      : Promise.reject(failure(UNAVAILABLE));
  // Do not adopt an unrelated/preloaded SDK or load two independent field sessions.
  if (
    browser.Netvalve ||
    Array.from(browser.document.scripts).some(script => {
      try {
        return /(^|\.)sandbox-netvalve\.com$/.test(
          new URL(script.src).hostname
        );
      } catch {
        return false;
      }
    })
  )
    return Promise.reject(failure(UNAVAILABLE));
  const promise = Promise.resolve().then(
    () =>
      new Promise<TirzepatideLpNetvalveSdk>((resolve, reject) => {
        const script = browser.document.createElement("script");
        let settled = false;
        const cleanup = () => {
          clearTimeout(timer);
          script.removeEventListener("load", loaded);
          script.removeEventListener("error", failed);
        };
        const failed = () => {
          if (settled) return;
          settled = true;
          cleanup();
          script.remove();
          reject(failure(UNAVAILABLE));
        };
        const loaded = () => {
          if (settled) return;
          if (typeof browser.Netvalve?.initTokenFields !== "function") {
            failed();
            return;
          }
          settled = true;
          cleanup();
          resolve(browser.Netvalve);
        };
        const timer = setTimeout(failed, TIMEOUT_MS);
        script.addEventListener("load", loaded);
        script.addEventListener("error", failed);
        script.src = fields.scriptSrc;
        script.integrity = fields.integrity;
        script.crossOrigin = "anonymous";
        script.referrerPolicy = "no-referrer";
        script.type = "text/javascript";
        script.async = true;
        mask(script);
        try {
          browser.document.head.appendChild(script);
        } catch {
          failed();
        }
      })
  );
  loads.set(browser.document, { fields, promise });
  return promise;
}
function mask(node: Element): void {
  if (!node.hasAttribute("data-hj-suppress"))
    node.setAttribute("data-hj-suppress", "");
  if (!node.hasAttribute("data-cs-mask")) node.setAttribute("data-cs-mask", "");
}
function nativeOrderId(uuid: string): string {
  return `NV${uuid.replace(/-/g, "").toUpperCase()}`;
}
function moneyCents(value: unknown): number | undefined {
  if (typeof value !== "string" || !MONEY.test(value)) return undefined;
  // Parse the decimal digits as integer cents, never through floating dollars.
  const cents = Number(value.replace(".", ""));
  return Number.isSafeInteger(cents) ? cents : undefined;
}
function validRestoredAuth(value: TirzepatideLpCaptureInput): boolean {
  return (
    !!value &&
    UUID.test(value.clientCheckoutUUID) &&
    CAPABILITY.test(value.paymentToken) &&
    LEGACY_PROVIDER_ID.test(value.paypalOrderId)
  );
}
function validOrder(value: TirzepatideLpCreateResult): boolean {
  return (
    !!value &&
    UUID.test(value.internalOrderUUID) &&
    value.paypalOrderId === nativeOrderId(value.internalOrderUUID) &&
    CAPABILITY.test(value.paymentToken) &&
    MONEY.test(value.amount) &&
    MONEY.test(value.shipping_fee) &&
    value.mode === "sandbox" &&
    value.is_test === true
  );
}
function validReceipt(value: TirzepatideLpReceipt): boolean {
  const provider = own(value, "provider");
  return (
    !!value &&
    value.status === "COMPLETED" &&
    UUID.test(value.internalOrderUUID) &&
    value.paypalOrderId === nativeOrderId(value.internalOrderUUID) &&
    typeof value.captureId === "string" &&
    DECIMAL_ID.test(value.captureId) &&
    MONEY.test(value.amount) &&
    MONEY.test(value.shipping_fee) &&
    value.mode === "sandbox" &&
    value.is_test === true &&
    (provider === undefined || provider === "netvalve") &&
    own(value, "simulated") !== true &&
    own(value, "payment_verified") !== false
  );
}
/** Historical paid records only. This never authorizes creating/capturing PayPal. */
function validLegacyRestoredReceipt(value: TirzepatideLpReceipt): boolean {
  const provider = own(value, "provider");
  return (
    !!value &&
    value.status === "COMPLETED" &&
    UUID.test(value.internalOrderUUID) &&
    LEGACY_PROVIDER_ID.test(value.paypalOrderId) &&
    !/^NV[A-F0-9]{32}$/.test(value.paypalOrderId) &&
    typeof value.captureId === "string" &&
    LEGACY_PROVIDER_ID.test(value.captureId) &&
    MONEY.test(value.amount) &&
    MONEY.test(value.shipping_fee) &&
    ["live", "sandbox"].includes(value.mode) &&
    typeof value.is_test === "boolean" &&
    (value.mode !== "sandbox" || value.is_test === true) &&
    (provider === undefined || provider === "paypal") &&
    own(value, "simulated") !== true &&
    own(value, "payment_verified") !== false
  );
}
function receiptCopy(
  value: TirzepatideLpReceipt
): Readonly<TirzepatideLpReceipt> {
  return Object.freeze({
    internalOrderUUID: value.internalOrderUUID,
    paypalOrderId: value.paypalOrderId,
    captureId: value.captureId,
    amount: value.amount,
    shipping_fee: value.shipping_fee,
    mode: value.mode,
    is_test: value.is_test,
    status: "COMPLETED" as const,
    ...(own(value, "provider") === "netvalve"
      ? { provider: "netvalve" as const }
      : own(value, "provider") === "paypal"
        ? { provider: "paypal" as const }
        : {}),
  });
}

/** Parent selects this factory only for its authorized NetValve Sandbox route. */
export function createTirzepatideLpNetvalveTransport({
  rpc,
  browser,
  deferred,
  onConfirmedPayment,
}: TirzepatideLpNetvalveDependencies): Readonly<TirzepatideLpApi> {
  let dependencies: Readonly<TirzepatideLpInitializeDependencies> | undefined;
  let initialization: Promise<TirzepatideLpCardReadyResult> | undefined;
  let sdk: TirzepatideLpNetvalveMethods | undefined;
  let cardForm: HTMLFormElement | undefined;
  let ready = false;
  let busy = false;
  let uncertain = false;
  let declined = false;
  let quoteReviewPending = false;
  let checkoutUUID: string | undefined;
  let snapshot: TirzepatidePhase1 | undefined;
  let order: Readonly<TirzepatideLpCreateResult> | undefined;
  let auth: Readonly<TirzepatideLpCaptureInput> | undefined;
  let receipt: Readonly<TirzepatideLpReceipt> | null = null;
  let restoredLegacy = false;
  let completionStatus: "paid" | "completed" | undefined;
  let cardSaved = false;
  let deferredResult: Readonly<DeferredPatientResult> | undefined;
  let readiness: Promise<Readonly<DeferredReadiness>> | undefined;
  let sessionToken: string | undefined;
  let active:
    | { resolve(token: string): void; reject(): void; received: boolean }
    | undefined;
  const error = (message: string) =>
    notify(() => dependencies?.onError(message));
  const setBusy = (value: boolean) => {
    busy = value;
    notify(() => dependencies?.onBusy(value));
  };
  const blockUncertain = () => {
    uncertain = true;
    error(deferred && !receipt ? DEFERRED_ERROR : UNCERTAIN);
  };

  function getDeferredReadiness(): Promise<Readonly<DeferredReadiness>> {
    readiness ??= Promise.resolve().then(async () => {
      try {
        const result = await bounded(deferred!.read());
        if (own(result, "mode") !== "sandbox" ||
          typeof own(result, "enrollmentEnabled") !== "boolean" ||
          typeof own(result, "chargingEnabled") !== "boolean") throw failure();
        return Object.freeze({ mode: "sandbox" as const,
          enrollmentEnabled: result.enrollmentEnabled === true,
          chargingEnabled: result.chargingEnabled === true,
          message: result.enrollmentEnabled ? "" : TIRZEPATIDE_LP_CARD_SAVING_UNAVAILABLE_MESSAGE });
      } catch {
        return Object.freeze({ mode: "sandbox" as const, enrollmentEnabled: false,
          chargingEnabled: false, message: TIRZEPATIDE_LP_CARD_SAVING_UNAVAILABLE_MESSAGE });
      }
    });
    return readiness;
  }
  function consentAccepted(): boolean {
    try {
      return dependencies?.getDeferredConsent
        ? dependencies.getDeferredConsent() === true
        : (browser.document.getElementById("deferredBillingConsent") as HTMLInputElement | null)?.checked === true;
    } catch { return false; }
  }
  function patientResult(value: DeferredPatientResult): Readonly<DeferredPatientResult> {
    if (!value || !UUID.test(value.orderId) ||
      !["awaiting_card_setup", "setup_uncertain", "pending_medical_review", "pending_approval", "rejected", "charge_uncertain", "declined", "paid"].includes(value.status) ||
      typeof value.cardSaved !== "boolean" || typeof value.paymentVerified !== "boolean" ||
      !Number.isSafeInteger(value.totalCents) || value.totalCents < 0 ||
      !Number.isSafeInteger(value.shippingCents) || value.shippingCents < 0 || value.shippingCents > value.totalCents ||
      (value.paymentVerified && value.status !== "paid") ||
      (order && (value.orderId !== order.internalOrderUUID || value.totalCents !== moneyCents(order.amount) || value.shippingCents !== moneyCents(order.shipping_fee)))) throw failure();
    const messages: Record<DeferredPatientResult["status"], string> = {
      awaiting_card_setup: "Your card has not been saved. No checkout payment was requested.",
      setup_uncertain: "Card saving is unconfirmed. Do not retry; contact the Care Team.",
      pending_medical_review: "Your card is saved. No payment collected. Complete your medical file.",
      pending_approval: "Medical file received — awaiting approval. No payment collected.",
      rejected: "Your order was rejected and will not be charged.",
      charge_uncertain: "Payment is unconfirmed. Do not make another payment; contact the Care Team.",
      declined: "The payment was declined. This order will not be charged again.",
      paid: value.paymentVerified ? "Payment independently verified after approval. Fulfillment is not confirmed." : "Payment has not been independently verified. Contact the Care Team.",
    };
    // Card/vault metadata is neither read nor exposed by this patient adapter.
    return Object.freeze({ orderId: value.orderId, status: value.status,
      cardSaved: value.cardSaved, paymentVerified: value.paymentVerified,
      totalCents: value.totalCents, shippingCents: value.shippingCents, card: null,
      message: messages[value.status] });
  }

  function displayedQuoteMatchesOrder(): boolean {
    // Existing consumers without a displayed-quote contract retain their flow.
    if (dependencies?.getDisplayedQuote === undefined) return !deferred;
    try {
      const displayed = dependencies.getDisplayedQuote();
      const medicationCents = own(displayed, "medication_cents");
      const total = own(displayed, "total");
      const shippingFee = own(displayed, "shipping_fee");
      const totalCents = moneyCents(total);
      const shippingCents = moneyCents(shippingFee);
      const orderCents = moneyCents(order?.amount);
      const orderShippingCents = moneyCents(order?.shipping_fee);
      if (
        !snapshot ||
        !order ||
        own(displayed, "served") !== true ||
        // Phase-one validation already requires canonical full state names.
        own(displayed, "state") !== snapshot.shipping_state ||
        own(displayed, "plan") !== snapshot.plan ||
        typeof medicationCents !== "number" ||
        !Number.isSafeInteger(medicationCents) ||
        medicationCents < 0 ||
        totalCents === undefined ||
        shippingCents === undefined ||
        !Number.isSafeInteger(medicationCents + shippingCents) ||
        medicationCents + shippingCents !== totalCents ||
        orderCents === undefined ||
        orderShippingCents === undefined ||
        orderShippingCents > orderCents
      )
        return false;
      if (total === order.amount && shippingFee === order.shipping_fee)
        return true;
      dependencies.onOrderQuoteChanged?.(
        Object.freeze({
          served: true,
          state: snapshot.shipping_state,
          plan: snapshot.plan,
          medication_cents: orderCents - orderShippingCents,
          shipping_fee: order.shipping_fee,
          total: order.amount,
        })
      );
    } catch {
      // Quote/UI failures cannot authorize tokenization or make a known order uncertain.
    }
    return false;
  }

  function prepareDom(): HTMLFormElement {
    const document = browser.document;
    const number = document.querySelector(SELECTORS.number);
    const expiry = document.querySelector(SELECTORS.expiry);
    const cvc = document.querySelector(SELECTORS.cvc);
    // Existing HTML: number's .fn-field followed by the expiry/CVC .fn-row.
    const numberRoot = number?.parentElement;
    const row = expiry?.parentElement?.parentElement;
    const parent = numberRoot?.parentElement;
    if (
      !number ||
      !expiry ||
      !cvc ||
      !numberRoot ||
      !row ||
      !parent ||
      !numberRoot.classList.contains("fn-field") ||
      !row.classList.contains("fn-row") ||
      row.parentElement !== parent ||
      !row.contains(cvc) ||
      numberRoot.closest("form") ||
      row.closest("form") ||
      document.getElementById(FORM_ID) ||
      document.querySelector(
        "netvalve-tokenfields,netvalve-cardnumber,netvalve-expiry,netvalve-cvv"
      ) ||
      [numberRoot, row].some(root =>
        root.querySelector("input,select,textarea,iframe,netvalve-tokenfields")
      ) ||
      [number, expiry, cvc].some(node => node.children.length !== 0)
    )
      throw failure(UNAVAILABLE);
    const form = document.createElement("form");
    form.id = FORM_ID;
    form.setAttribute("aria-label", deferred ? "Secure card saving" : "Secure card payment");
    form.noValidate = true;
    mask(form);
    // Observe only the dedicated card form and its SDK wrapper, never patient fields.
    const observed = new WeakSet<Node>();
    const maskTree = (root: Element) => {
      mask(root);
      for (const child of Array.from(root.children)) maskTree(child);
      const shadow = root.shadowRoot;
      if (shadow) {
        for (const child of Array.from(shadow.children)) maskTree(child);
        observe(shadow);
      }
    };
    const observer = new browser.MutationObserver(records => {
      for (const record of records)
        for (const node of Array.from(record.addedNodes)) {
          if (node.nodeType !== 1) continue;
          // SDK style detection can insert then remove a temporary node alongside
          // its wrapper. Mask added nodes even if detached before this microtask.
          maskTree(node as Element);
        }
    });
    function observe(root: Node) {
      if (!observed.has(root)) {
        observed.add(root);
        observer.observe(root, { childList: true, subtree: true });
      }
    }
    // Observing the immediate parent also catches the SDK's wrapper around this form.
    observe(parent);
    const notice = document.createElement("p");
    notice.className = "payment-sandbox-note";
    notice.setAttribute("role", "note");
    notice.textContent = deferred ? "Secure card saving only. No charge, authorization or funds hold at checkout." : "NetValve Sandbox — test cards only. No real charge.";
    mask(notice);
    const button = document.createElement("button");
    button.id = BUTTON_ID;
    button.type = "submit";
    button.hidden = true;
    button.tabIndex = -1;
    mask(button);
    // Pre-mask each merchant web component before the SDK can attach secure frames.
    for (const [container, tag] of [
      [number, "netvalve-cardnumber"],
      [expiry, "netvalve-expiry"],
      [cvc, "netvalve-cvv"],
    ] as const) {
      const component = document.createElement(tag);
      mask(component);
      mask(container);
      container.replaceChildren(component);
    }
    parent.insertBefore(form, numberRoot);
    form.append(numberRoot, row, notice, button);
    maskTree(form);
    // Enter from any merchant-side card node must pass through snapshot/busy guards.
    form.addEventListener("keydown", event => {
      if (event.key === "Enter") {
        event.preventDefault();
        void submit();
      }
    });
    return form;
  }

  function initialize(
    input?: TirzepatideLpInitializeDependencies
  ): Promise<TirzepatideLpCardReadyResult> {
    if (initialization) return initialization;
    if (!input || busy || completionStatus)
      return Promise.resolve(Object.freeze({ status: "unavailable" }));
    dependencies = Object.freeze({
      ...input,
      containers: Object.freeze({ ...input.containers }),
    });
    setBusy(true);
    initialization = Promise.resolve().then(async () => {
      try {
        if (
          Object.keys(SELECTORS).some(
            key =>
              dependencies!.containers[key as keyof typeof SELECTORS] !==
              SELECTORS[key as keyof typeof SELECTORS]
          ) ||
          claims.has(browser.document)
        )
          throw failure(UNAVAILABLE);
        if (deferred && (await getDeferredReadiness()).enrollmentEnabled !== true) {
          error(TIRZEPATIDE_LP_CARD_SAVING_UNAVAILABLE_MESSAGE);
          return Object.freeze({ status: "unavailable" as const });
        }
        publicConfig(await bounded(rpc.config.query({ demo_mode: false })));
        const fields = fieldsConfig(await bounded(rpc.netvalveFields.query()));
        sessionToken = fields.paymentToken;
        claims.add(browser.document);
        cardForm = prepareDom();
        const netvalve = await loadTirzepatideLpNetvalveSdk(browser, fields);
        let removeReadyListener = () => undefined;
        const fieldsReady = new Promise<void>(resolve => {
          const loaded: EventListener = event => {
            // Read only the documented lifecycle flag, never event metadata.
            try {
              if (
                own((event as CustomEvent<unknown>).detail, "success") === true
              )
                resolve();
            } catch {
              /* Ignore malformed lifecycle notifications. */
            }
          };
          browser.addEventListener("all-fields-ready", loaded);
          removeReadyListener = () => {
            browser.removeEventListener("all-fields-ready", loaded);
            return undefined;
          };
        });
        try {
          sdk = await bounded(
            Promise.resolve(
              netvalve.initTokenFields({
                formSelector: `#${FORM_ID}`,
                payButtonId: BUTTON_ID,
                interceptFormSubmit: true,
                debug: false,
                fields: {
                  cardNumber: { containerSelector: SELECTORS.number },
                  cardCvv: { containerSelector: SELECTORS.cvc },
                  cardExpiry: { containerSelector: SELECTORS.expiry },
                },
                inputStyles: {
                  "font-size": "16px",
                  "font-family": "Arial, sans-serif",
                  color: "#113A3A",
                  padding: "12px",
                  border: "0",
                  "box-shadow": "none",
                },
                invalidStyles: { color: "#a52c35" },
                defaultIframeHeight: "46px",
                onValidate(data: unknown) {
                  // Only boolean success is read. Never inspect text, card metadata or values.
                  if (own(data, "success") === false) active?.reject();
                },
                onSubmitPayment(value: unknown) {
                  const attempt = active;
                  if (!attempt || attempt.received || !busy || !order || !auth)
                    return;
                  if (
                    typeof value !== "string" ||
                    !UUID.test(value) ||
                    value !== sessionToken ||
                    sdk?.allFieldsTokenized() !== true
                  ) {
                    attempt.reject();
                    return;
                  }
                  attempt.received = true;
                  attempt.resolve(value);
                },
              })
            )
          );
          if (
            typeof sdk?.validateFields !== "function" ||
            typeof sdk?.allFieldsTokenized !== "function"
          )
            throw failure(UNAVAILABLE);
          await bounded(fieldsReady);
        } finally {
          removeReadyListener();
        }
        // The SDK owns iframe creation and its internal message handling. We never
        // consume postMessage, per-field/card-type events, or iframe documents.
        // Programmatic dispatch cannot navigate; this also prevents accidental native submits.
        cardForm.addEventListener("submit", event => event.preventDefault());
        mask(cardForm);
        for (const element of Array.from(cardForm.querySelectorAll("*")))
          mask(element);
        const wrapper = cardForm.parentElement;
        if (wrapper?.tagName.toLowerCase() === "netvalve-tokenfields")
          mask(wrapper);
        ready = true;
        return Object.freeze({ status: "ready" as const });
      } catch {
        error(deferred ? TIRZEPATIDE_LP_CARD_SAVING_UNAVAILABLE_MESSAGE : UNAVAILABLE);
        return Object.freeze({ status: deferred ? "unavailable" as const : "error" as const });
      } finally {
        setBusy(false);
      }
    });
    return initialization;
  }

  async function submit(
    phase1?: unknown
  ): Promise<TirzepatideLpCardSubmitResult> {
    if (busy) return Object.freeze({ status: "blocked", reason: "busy" });
    if (uncertain)
      return Object.freeze({ status: "blocked", reason: "uncertain" });
    if (completionStatus || cardSaved)
      return Object.freeze({ status: "blocked", reason: "verified" });
    if (!ready || !sdk || !cardForm)
      return Object.freeze({ status: "blocked", reason: "not-ready" });
    if (deferred && !consentAccepted()) {
      error(TIRZEPATIDE_LP_DEFERRED_CONSENT_REQUIRED_MESSAGE);
      return Object.freeze({ status: "error" });
    }
    setBusy(true); // Synchronous, before validation, reconciliation, or any await.
    let sensitiveWorkStarted = false;
    try {
      if (deferred && (await getDeferredReadiness()).enrollmentEnabled !== true) {
        error(TIRZEPATIDE_LP_CARD_SAVING_UNAVAILABLE_MESSAGE);
        return Object.freeze({ status: "blocked", reason: "unavailable" });
      }
      // This flag is set only at the pre-tokenization quote stop below. The old
      // order cannot have a Sale. Edits must get a new immutable order rather
      // than silently charging against stale contact, address or clinical data.
      if (quoteReviewPending && snapshot && order) {
        const current = freeze(validateTirzepatidePhase1(phase1 ?? dependencies?.getPhase1()));
        if (JSON.stringify(current) !== JSON.stringify(snapshot)) {
          checkoutUUID = undefined;
          snapshot = undefined;
          order = undefined;
          auth = undefined;
          receipt = null;
          quoteReviewPending = false;
        }
      }
      const nextSnapshot =
        !snapshot || declined
          ? freeze(
              validateTirzepatidePhase1(phase1 ?? dependencies?.getPhase1())
            )
          : snapshot;
      if (deferred && snapshot && JSON.stringify(freeze(validateTirzepatidePhase1(phase1 ?? dependencies?.getPhase1()))) !== JSON.stringify(snapshot)) {
        error("Your details changed. Please contact the Care Team before saving a card for this order.");
        return Object.freeze({ status: "error" });
      }
      if ((await bounded(Promise.resolve(sdk.validateFields()))) !== true) {
        error(ERROR);
        return Object.freeze({ status: "error" });
      }
      notify(() => dependencies?.onPaymentAttempt?.("started"));
      if (declined) {
        if (!auth || !order) throw failure();
        sensitiveWorkStarted = true;
        const next = await bounded(rpc.retryDeclined.mutate(auth), SERVER_TIMEOUT_MS);
        if (
          !next ||
          !UUID.test(next.checkout_uuid) ||
          next.checkout_uuid === checkoutUUID
        )
          throw failure();
        checkoutUUID = next.checkout_uuid;
        order = undefined;
        auth = undefined;
        receipt = null;
        declined = false;
      }
      snapshot = nextSnapshot;
      if (!order) {
        checkoutUUID ??= browser.crypto.randomUUID();
        if (!UUID.test(checkoutUUID)) throw failure();
        sensitiveWorkStarted = true;
        const created = await bounded(
          rpc.createOrder.mutate({
            checkout_uuid: checkoutUUID,
            phase1: snapshot,
            demo_mode: false,
          }),
          SERVER_TIMEOUT_MS
        );
        if (!validOrder(created)) throw failure();
        order = Object.freeze({
          internalOrderUUID: created.internalOrderUUID,
          paypalOrderId: created.paypalOrderId,
          paymentToken: created.paymentToken,
          amount: created.amount,
          shipping_fee: created.shipping_fee,
          mode: "sandbox",
          is_test: true,
        });
        auth = Object.freeze({
          clientCheckoutUUID: checkoutUUID,
          paymentToken: created.paymentToken,
          paypalOrderId: created.paypalOrderId,
        });
      }
      if (!displayedQuoteMatchesOrder()) {
        quoteReviewPending = true;
        error(deferred ? "Your total changed. Please review the updated order summary and agree again before saving your card." : TIRZEPATIDE_LP_NETVALVE_QUOTE_CHANGED_MESSAGE);
        notify(() => dependencies?.onPaymentAttempt?.("failed"));
        return Object.freeze({ status: "error" });
      }
      if (deferred && !consentAccepted()) {
        error(TIRZEPATIDE_LP_DEFERRED_CONSENT_REQUIRED_MESSAGE);
        return Object.freeze({ status: "error" });
      }
      quoteReviewPending = false;
      sensitiveWorkStarted = true;
      // Only the documented post-validation callback can release this gate. The
      // initializeSession paymentToken alone can never initiate a server Sale.
      const token = await bounded(
        new Promise<string>((resolve, reject) => {
          active = {
            resolve,
            reject: () => reject(failure()),
            received: false,
          };
          const event = browser.document.createEvent("Event");
          event.initEvent("submit", true, true);
          cardForm!.dispatchEvent(event);
        })
      );
      active = undefined;
      if (deferred) {
        // Tokenization is not authorization. Never call capture/Sale on this path.
        // Consent and the displayed quote are rechecked before persisting enrollment.
        if (!consentAccepted() || !displayedQuoteMatchesOrder()) throw failure();
        const totalCents = moneyCents(order.amount);
        if (totalCents === undefined) throw failure();
        const begun = patientResult(await bounded(deferred.begin({ auth: auth!, consent: {
          accepted: true, version: DEFERRED_BILLING_CONSENT_VERSION, totalCents,
        } }), SERVER_TIMEOUT_MS));
        if (begun.status !== "awaiting_card_setup" || begun.cardSaved || begun.paymentVerified) throw failure();
        const saved = patientResult(await bounded(deferred.enroll({ auth: auth!, hpfToken: token }), SERVER_TIMEOUT_MS));
        if (!saved.cardSaved || saved.paymentVerified || saved.status !== "pending_medical_review") throw failure();
        cardSaved = true;
        deferredResult = saved;
        notify(() => dependencies?.onCardSaved?.(saved));
        return Object.freeze({ status: "saved" as const, orderID: order.paypalOrderId });
      }
      let checked: TirzepatideLpReceipt;
      try {
        // Keep exact server decline discrimination; timeout is sanitized separately.
        checked = await new Promise<TirzepatideLpReceipt>((resolve, reject) => {
          const timer = setTimeout(
            () => reject(failure(UNCERTAIN)),
            SERVER_TIMEOUT_MS
          );
          rpc.capture.mutate({ ...auth!, netvalvePaymentToken: token }).then(
            value => {
              clearTimeout(timer);
              resolve(value);
            },
            cause => {
              clearTimeout(timer);
              reject(cause);
            }
          );
        });
      } catch (cause: unknown) {
        if (own(cause, "message") === DECLINED) {
          declined = true;
          error(DECLINED);
          notify(() => dependencies?.onPaymentAttempt?.("failed"));
          return Object.freeze({ status: "declined" });
        }
        throw failure();
      }
      if (
        !validReceipt(checked) ||
        checked.internalOrderUUID !== order.internalOrderUUID ||
        checked.paypalOrderId !== order.paypalOrderId ||
        checked.amount !== order.amount ||
        checked.shipping_fee !== order.shipping_fee
      )
        throw failure();
      receipt = receiptCopy(checked);
      completionStatus = "paid";
      notify(() => onConfirmedPayment?.(receipt!, auth!));
      notify(() => dependencies?.onVerified(receipt!));
      return Object.freeze({
        status: "verified",
        orderID: receipt.paypalOrderId,
      });
    } catch {
      if (sensitiveWorkStarted) {
        blockUncertain();
        return Object.freeze({ status: "uncertain" });
      }
      error(ERROR);
      notify(() => dependencies?.onPaymentAttempt?.("failed"));
      return Object.freeze({ status: "error" });
    } finally {
      active = undefined;
      setBusy(false);
    }
  }

  async function restoreResult(
    work: () => Promise<TirzepatideLpRestored>
  ): Promise<TirzepatideLpRestored> {
    if (busy || order || snapshot || uncertain || completionStatus)
      throw failure(UNCERTAIN);
    setBusy(true);
    try {
      if (!deferred) publicConfig(await bounded(rpc.config.query({ demo_mode: false })));
      const restored = await bounded(work(), SERVER_TIMEOUT_MS);
      if (
        !restored ||
        !validRestoredAuth(restored.auth) ||
        !["paid", "completed", ...(deferred ? ["pending"] : [])].includes(restored.status)
      )
        throw failure();
      const restoredPhase1 = freeze(validateTirzepatidePhase1(restored.phase1));
      if (deferred && restored.status === "pending") {
        const pending = patientResult(await bounded(deferred.status({ auth: restored.auth }), SERVER_TIMEOUT_MS));
        if (!pending.cardSaved || pending.paymentVerified ||
          restored.auth.paypalOrderId !== nativeOrderId(pending.orderId) ||
          !["pending_medical_review", "pending_approval"].includes(pending.status)) throw failure();
        auth = Object.freeze({ ...restored.auth });
        checkoutUUID = auth.clientCheckoutUUID;
        snapshot = restoredPhase1;
        deferredResult = pending;
        cardSaved = true;
        if (pending.status === "pending_approval") completionStatus = "completed";
        return freeze({ phase1: restoredPhase1, auth: { ...auth }, status: "pending" as const, deferred: pending,
          ...(restored.medical === undefined ? {} : { medical: structuredClone(restored.medical) }) });
      }
      if (restored.status === "pending") throw failure();
      const checked = await bounded(rpc.status.mutate(restored.auth), SERVER_TIMEOUT_MS);
      if (
        (!validReceipt(checked) && !validLegacyRestoredReceipt(checked)) ||
        checked.paypalOrderId !== restored.auth.paypalOrderId
      )
        throw failure();
      auth = Object.freeze({
        clientCheckoutUUID: restored.auth.clientCheckoutUUID,
        paymentToken: restored.auth.paymentToken,
        paypalOrderId: restored.auth.paypalOrderId,
      });
      checkoutUUID = auth.clientCheckoutUUID;
      snapshot = restoredPhase1;
      receipt = receiptCopy(checked);
      restoredLegacy = validLegacyRestoredReceipt(checked);
      completionStatus = restored.status;
      return freeze({
        phase1: restoredPhase1,
        auth: { ...auth },
        status: restored.status,
        ...(restored.medical === undefined
          ? {}
          : { medical: structuredClone(restored.medical) }),
      });
    } catch {
      blockUncertain();
      throw failure(UNCERTAIN);
    } finally {
      setBusy(false);
    }
  }
  return Object.freeze({
    getDemoInfo: async () => null,
    initialize,
    init: initialize,
    submit,
    async quote(input): Promise<TirzepatideLpQuote> {
      try {
        if (
          !input ||
          typeof input.state !== "string" ||
          !["monthly", "quarter"].includes(input.plan)
        )
          throw failure();
        const result = await rpc.quote.query({
          state: input.state,
          plan: input.plan,
        });
        if (
          !result ||
          typeof result.served !== "boolean" ||
          result.state !== input.state ||
          result.plan !== input.plan ||
          !Number.isSafeInteger(result.medication_cents) ||
          result.medication_cents < 0 ||
          !MONEY.test(result.shipping_fee) ||
          !MONEY.test(result.total) ||
          (result.message !== undefined && typeof result.message !== "string")
        )
          throw failure();
        return Object.freeze({
          served: result.served,
          state: result.state,
          plan: result.plan,
          medication_cents: result.medication_cents,
          shipping_fee: result.shipping_fee,
          total: result.total,
          ...(result.message === undefined ? {} : { message: result.message }),
        });
      } catch {
        error(ERROR);
        throw failure();
      }
    },
    async complete(medical: unknown) {
      if (deferred && cardSaved && !receipt) {
        if (busy || uncertain || !auth || !deferredResult || !deferredResult.cardSaved || deferredResult.paymentVerified) throw failure(DEFERRED_ERROR);
        if (completionStatus === "completed") return Object.freeze({ status: "completed" as const });
        setBusy(true);
        try {
          const result = await bounded(deferred.complete({ auth, medical: structuredClone(medical) }), SERVER_TIMEOUT_MS);
          if (result?.status !== "completed") throw failure();
          completionStatus = "completed";
          return Object.freeze({ status: "completed" as const });
        } catch {
          error("Your medical file could not be confirmed. Please try submitting again or contact the Care Team. No payment collected.");
          throw failure();
        } finally { setBusy(false); }
      }
      if (
        busy ||
        uncertain ||
        !auth ||
        !receipt ||
        !(restoredLegacy
          ? validLegacyRestoredReceipt(receipt)
          : validReceipt(receipt))
      )
        throw failure(UNCERTAIN);
      if (completionStatus === "completed")
        return Object.freeze({ status: "completed" as const });
      setBusy(true);
      try {
        const result = await rpc.complete.mutate({
          auth,
          medical: structuredClone(medical),
        });
        if (result?.status !== "completed") throw failure();
        completionStatus = "completed";
        return Object.freeze({ status: "completed" as const });
      } catch {
        error(ERROR);
        throw failure();
      } finally {
        setBusy(false);
      }
    },
    restore: (token: string) =>
      restoreResult(() => {
        if (!CAPABILITY.test(token)) throw failure();
        const work = rpc.restore.mutate({ payment_token: token });
        return deferred ? work.catch(() => deferred.restore({ payment_token: token })) : work;
      }),
    resume: (token: string) =>
      restoreResult(() => {
        if (!CAPABILITY.test(token)) throw failure();
        const work = rpc.resume.mutate({ token });
        return deferred ? work.catch(() => deferred.restore({ payment_token: token })) : work;
      }),
    getReceipt: () => receipt,
    ...(deferred ? { getDeferredReadiness, async getDeferredStatus() {
      if (busy || uncertain || !auth) throw failure(DEFERRED_ERROR);
      const result = patientResult(await bounded(deferred.status({ auth }), SERVER_TIMEOUT_MS));
      if (deferredResult && (result.orderId !== deferredResult.orderId || result.totalCents !== deferredResult.totalCents || result.shippingCents !== deferredResult.shippingCents)) throw failure();
      deferredResult = result;
      return result;
    } } : {}),
  } satisfies TirzepatideLpApi);
}
