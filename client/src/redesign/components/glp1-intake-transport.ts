/** Isolated /redesign adapter derived from the existing live adapter. Live source is never edited. */
/**
 * Dormant, server-mode-selected NetValve Token Fields adapter. No entrypoint side effects.
 * Official contract (reviewed 2026-12-08):
 * https://docs.netvalve.com/guides/integration-methods/token-fields/sdk-integration
 * https://docs.netvalve.com/guides/integration-methods/token-fields/js-sdk-conf
 * https://docs.netvalve.com/guides/integration-methods/token-fields/form-submission
 * https://docs.netvalve.com/guides/integration-methods/token-fields/sdk-methods
 * https://docs.netvalve.com/guides/integration-methods/token-fields/events
 * https://docs.netvalve.com/guides/integration-methods/token-fields/validation
 * https://docs.netvalve.com/guides/integration-methods/token-fields/styling
 * Initialization docs show an obsolete development host and UUID "integrity".
 * Only the shared exact per-mode SDK hosts and real browser-enforced SRI are accepted.
 * No documented reset/session-rotation method exists. Declined fields stay mounted;
 * a subsequent user submit revalidates/tokenizes through the same SDK. If a consumed
 * session cannot tokenize, stop safely rather than invent a reset or clear fields.
 */
import type {
  TirzepatideLpApi as LegacyApi,
  TirzepatideLpInitializeDependencies,
  TirzepatideLpQuote,
  TirzepatideLpRestored as LegacyRestored,
  TirzepatideLpRpc,
} from "../../../tirzepatide-lp-transport";
import type {
  TirzepatideLpCaptureInput,
  TirzepatideLpCreateResult,
  TirzepatideLpReceipt,
} from "../../../../server/tirzepatideLpPayment";
import { isRedesignGlp1EmailValid, validateRedesignGlp1Phase1, type RedesignGlp1Phase1 } from "./glp1-intake-validation";
import {
  type TirzepatideLpCardReadyResult,
  type TirzepatideLpCardSubmitResult,
} from "../../../tirzepatide-lp-card-fields";
import {
  TIRZEPATIDE_LP_NETVALVE_ENVIRONMENTS,
  type TirzepatideLpNetvalveMode,
} from "../../../../shared/tirzepatideLpNetvalveEnvironments";

type TirzepatideLpRestored = Omit<LegacyRestored, "phase1"> & { phase1: RedesignGlp1Phase1 };
type TirzepatideLpApi = Omit<LegacyApi, "restore" | "resume"> & {
  restore(token: string): Promise<TirzepatideLpRestored>;
  resume(token: string): Promise<TirzepatideLpRestored>;
};
const DECLINED = "Your card was declined. You were not charged. Please try another card or call us at (888) 362-7011.";
const ERROR = "Please check your card details or try another card. If you need help, call (888) 362-7011.";
const UNAVAILABLE = "Secure payment is unavailable. Please call (888) 362-7011 for help.";
const UNCERTAIN = "We could not confirm your payment yet. Do not pay again. Check payment status or call (888) 362-7011.";

export const TIRZEPATIDE_LP_NETVALVE_QUOTE_CHANGED_MESSAGE =
  "Your total changed. Please review the updated order summary and click Complete Order again.";

export type TirzepatideLpNetvalveConfig = Readonly<{
  provider: "netvalve";
  mode: TirzepatideLpNetvalveMode;
}>;
export type TirzepatideLpNetvalveFields = TirzepatideLpNetvalveConfig &
  Readonly<{
    scriptSrc: string;
    integrity: string;
    /** SDK session identifier, NOT authorization and NOT proof of tokenization. */
    paymentToken: string;
  }>;
export interface TirzepatideLpNetvalveRpc
  extends Omit<TirzepatideLpRpc, "config" | "capture" | "createOrder" | "restore" | "resume"> {
  config: {
    query(input: { demo_mode: false }): Promise<TirzepatideLpNetvalveConfig>;
  };
  netvalveFields: { query(): Promise<TirzepatideLpNetvalveFields> };
  createOrder: { mutate(input: { checkout_uuid: string; phase1: RedesignGlp1Phase1; demo_mode: false }): Promise<TirzepatideLpCreateResult> };
  restore: { mutate(input: { payment_token: string }): Promise<TirzepatideLpRestored> };
  resume: { mutate(input: { token: string }): Promise<TirzepatideLpRestored> };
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
  getCheckoutUUID?(): string;
  onAbandonUnchargedOrder?(): void;
  onConfirmedPayment?(receipt: Readonly<TirzepatideLpReceipt>, auth: Readonly<TirzepatideLpCaptureInput>): unknown;
}

// Browser flags and server-returned URLs cannot add an environment or host.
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
    !["sandbox", "live"].includes(own(value, "mode") as string) ||
    Object.keys(value).some(key => !["provider", "mode"].includes(key))
  )
    throw failure(UNAVAILABLE);
  return Object.freeze({ provider: "netvalve", mode: own(value, "mode") as TirzepatideLpNetvalveMode });
}
function fieldsConfig(
  value: TirzepatideLpNetvalveFields
): TirzepatideLpNetvalveFields {
  const config = publicConfig({ provider: own(value, "provider"), mode: own(value, "mode") });
  const scriptSrc = own(value, "scriptSrc");
  const paymentToken = own(value, "paymentToken");
  const integrity = own(value, "integrity");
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
    typeof scriptSrc !== "string" ||
    scriptSrc.length > 8192 ||
    typeof paymentToken !== "string" ||
    !UUID.test(paymentToken) ||
    typeof integrity !== "string" ||
    !/^(?:sha256-[A-Za-z0-9+/]{43}=|sha384-[A-Za-z0-9+/]{64}|sha512-[A-Za-z0-9+/]{86}==)$/.test(
      integrity
    )
  )
    throw failure(UNAVAILABLE);
  let url: URL;
  try {
    url = new URL(scriptSrc);
  } catch {
    throw failure(UNAVAILABLE);
  }
  if (
    url.origin !== TIRZEPATIDE_LP_NETVALVE_ENVIRONMENTS[config.mode].sdkOrigin ||
    url.username ||
    url.password ||
    url.hash ||
    !/^\/sdk\/index\.[A-Za-z0-9_-]+\.js$/.test(url.pathname) ||
    url.searchParams.get("paymentToken") !== paymentToken ||
    Array.from(url.searchParams.keys()).some(
      key =>
        !["version", "paymentToken", "jwtToken", "correlationId"].includes(key)
    ) ||
    Array.from(url.searchParams.keys()).some(
      key => url.searchParams.getAll(key).length !== 1
    )
  )
    throw failure(UNAVAILABLE);
  return Object.freeze({
    provider: "netvalve",
    mode: config.mode,
    scriptSrc,
    integrity,
    paymentToken,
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
    return previous.fields.mode === fields.mode &&
      previous.fields.provider === fields.provider &&
      previous.fields.scriptSrc === fields.scriptSrc &&
      previous.fields.integrity === fields.integrity &&
      previous.fields.paymentToken === fields.paymentToken
      ? previous.promise
      : Promise.reject(failure(UNAVAILABLE));
  // Do not adopt an unrelated/preloaded SDK or load two independent field sessions.
  if (
    browser.Netvalve ||
    Array.from(browser.document.scripts).some(script => {
      try {
        const url = new URL(script.src);
        return /(^|\.)sandbox-netvalve\.com$/.test(url.hostname) ||
          Object.values(TIRZEPATIDE_LP_NETVALVE_ENVIRONMENTS).some(
            environment => new URL(environment.sdkOrigin).hostname === url.hostname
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
function validOrder(value: TirzepatideLpCreateResult, mode: TirzepatideLpNetvalveMode): boolean {
  return (
    !!value &&
    UUID.test(value.internalOrderUUID) &&
    value.paypalOrderId === nativeOrderId(value.internalOrderUUID) &&
    CAPABILITY.test(value.paymentToken) &&
    MONEY.test(value.amount) &&
    MONEY.test(value.shipping_fee) &&
    value.mode === mode &&
    value.is_test === (mode === "sandbox")
  );
}
function validReceipt(value: TirzepatideLpReceipt, mode: TirzepatideLpNetvalveMode): boolean {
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
    value.mode === mode &&
    value.is_test === (mode === "sandbox") &&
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
    value.is_test === (value.mode === "sandbox") &&
    (provider === undefined || provider === "paypal") &&
    own(value, "simulated") !== true &&
    own(value, "payment_verified") !== false
  );
}
/** Verified original paid records are independent of the current selector. */
function validRestoredReceipt(value: TirzepatideLpReceipt): boolean {
  return !!value && (
    (["sandbox", "live"].includes(value.mode) && validReceipt(value, value.mode)) ||
    validLegacyRestoredReceipt(value)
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

/** The server public configuration alone selects the redesign checkout mode. */
export function createTirzepatideLpNetvalveTransport({
  rpc,
  browser,
  onConfirmedPayment,
  getCheckoutUUID,
  onAbandonUnchargedOrder,
}: TirzepatideLpNetvalveDependencies): Readonly<TirzepatideLpApi & {
  adoptRecovery(value: RedesignRecovery): void;
  getPaymentMode(): TirzepatideLpNetvalveMode | null;
}> {
  let dependencies: Readonly<TirzepatideLpInitializeDependencies> | undefined;
  let initialization: Promise<TirzepatideLpCardReadyResult> | undefined;
  let config: TirzepatideLpNetvalveConfig | undefined;
  let sdk: TirzepatideLpNetvalveMethods | undefined;
  let cardForm: HTMLFormElement | undefined;
  let ready = false;
  let busy = false;
  let uncertain = false;
  let declined = false;
  let quoteReviewPending = false;
  let checkoutUUID: string | undefined;
  let snapshot: RedesignGlp1Phase1 | undefined;
  let order: Readonly<TirzepatideLpCreateResult> | undefined;
  let auth: Readonly<TirzepatideLpCaptureInput> | undefined;
  let receipt: Readonly<TirzepatideLpReceipt> | null = null;
  let restoredPayment = false;
  let completionStatus: "paid" | "completed" | undefined;
  let sessionToken: string | undefined;
  let sessionMode: TirzepatideLpNetvalveMode | undefined;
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
    error(UNCERTAIN);
  };

  function displayedQuoteMatchesOrder(): boolean {
    // Existing consumers without a displayed-quote contract retain their flow.
    if (dependencies?.getDisplayedQuote === undefined) return true;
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
    form.setAttribute("aria-label", "Secure card payment");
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
    notice.textContent = config?.mode === "sandbox"
      ? "NetValve Sandbox — test cards only. No real charge."
      : "Secure card payment — live checkout. Your card will be charged when you complete your order.";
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
    if (!input || busy || uncertain || completionStatus)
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
        config = publicConfig(await bounded(rpc.config.query({ demo_mode: false })));
        if (order && !validOrder(order, config.mode)) throw failure(UNAVAILABLE);
        const fields = fieldsConfig(await bounded(rpc.netvalveFields.query()));
        if (fields.mode !== config.mode || fields.provider !== config.provider)
          throw failure(UNAVAILABLE);
        sessionToken = fields.paymentToken;
        sessionMode = fields.mode;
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
                    !config || sessionMode !== config.mode ||
                    !validOrder(order, config.mode) ||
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
        error(UNAVAILABLE);
        return Object.freeze({ status: "error" as const });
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
    if (completionStatus)
      return Object.freeze({ status: "blocked", reason: "verified" });
    if (!ready || !config || sessionMode !== config.mode || !sdk || !cardForm)
      return Object.freeze({ status: "blocked", reason: "not-ready" });
    setBusy(true); // Synchronous, before validation, reconciliation, or any await.
    let sensitiveWorkStarted = false;
    try {
      // Check recovered unpaid identity before quote edits, retry or tokenization.
      if (order && !validOrder(order, config.mode)) throw failure();
      // This flag is set only at the pre-tokenization quote stop below. The old
      // order cannot have a Sale. Edits must get a new immutable order rather
      // than silently charging against stale contact, address or clinical data.
      if (quoteReviewPending && snapshot && order) {
        const current = freeze(validateRedesignGlp1Phase1(phase1 ?? dependencies?.getPhase1()));
        if (JSON.stringify(current) !== JSON.stringify(snapshot)) {
          onAbandonUnchargedOrder?.();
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
              validateRedesignGlp1Phase1(phase1 ?? dependencies?.getPhase1())
            )
          : snapshot;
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
        checkoutUUID ??= getCheckoutUUID?.() ?? browser.crypto.randomUUID();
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
        if (!validOrder(created, config.mode)) throw failure();
        order = Object.freeze({
          internalOrderUUID: created.internalOrderUUID,
          paypalOrderId: created.paypalOrderId,
          paymentToken: created.paymentToken,
          amount: created.amount,
          shipping_fee: created.shipping_fee,
          mode: created.mode,
          is_test: created.is_test,
        });
        auth = Object.freeze({
          clientCheckoutUUID: checkoutUUID,
          paymentToken: created.paymentToken,
          paypalOrderId: created.paypalOrderId,
        });
      }
      if (!displayedQuoteMatchesOrder()) {
        quoteReviewPending = true;
        error(TIRZEPATIDE_LP_NETVALVE_QUOTE_CHANGED_MESSAGE);
        notify(() => dependencies?.onPaymentAttempt?.("failed"));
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
      if (sessionMode !== config.mode || !validOrder(order, config.mode)) throw failure();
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
        !validReceipt(checked, config.mode) ||
        checked.mode !== order.mode ||
        checked.is_test !== order.is_test ||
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
      const restored = await bounded(work(), SERVER_TIMEOUT_MS);
      if (
        !restored ||
        !validRestoredAuth(restored.auth) ||
        !["paid", "completed"].includes(restored.status)
      )
        throw failure();
      const restoredPhase1 = freeze(validateRedesignGlp1Phase1(restored.phase1));
      const checked = await bounded(rpc.status.mutate(restored.auth), SERVER_TIMEOUT_MS);
      if (
        !validRestoredReceipt(checked) ||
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
      restoredPayment = true;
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
  function adoptRecovery(value: RedesignRecovery): void {
    if (busy || !value || !["ready", "paid", "completed", "pending", "declined"].includes(value.status)) throw failure(UNCERTAIN);
    const recovered = freeze(validateRedesignGlp1Phase1(value.phase1));
    const savedOrder = value.order;
    const savedAuth = value.auth;
    if (!savedOrder || !savedAuth || !["sandbox", "live"].includes(savedOrder.mode) || !validOrder(savedOrder, savedOrder.mode) || !validRestoredAuth(savedAuth) || savedAuth.paypalOrderId !== savedOrder.paypalOrderId || savedAuth.paymentToken !== savedOrder.paymentToken) throw failure(UNCERTAIN);
    if (checkoutUUID && checkoutUUID !== savedAuth.clientCheckoutUUID) throw failure(UNCERTAIN);
    if (order && (order.internalOrderUUID !== savedOrder.internalOrderUUID || order.paypalOrderId !== savedOrder.paypalOrderId || order.paymentToken !== savedOrder.paymentToken || order.mode !== savedOrder.mode || order.is_test !== savedOrder.is_test || order.amount !== savedOrder.amount || order.shipping_fee !== savedOrder.shipping_fee)) throw failure(UNCERTAIN);
    const paid = value.status === "paid" || value.status === "completed";
    // A definitive same-identity decline clears uncertainty, never replays payment.
    // Only a subsequent user submit can request the server's declined retry lineage.
    if (uncertain && !paid && value.status !== "pending" && (value.status !== "declined" || !order || !auth || savedOrder.mode !== config?.mode)) throw failure(UNCERTAIN);
    if (completionStatus && (!paid || (completionStatus === "completed" && value.status !== "completed"))) throw failure(UNCERTAIN);
    if (!paid && value.status !== "pending" && config && savedOrder.mode !== config.mode) throw failure(UNCERTAIN);
    if (paid) {
      if (!value.receipt || !validReceipt(value.receipt, savedOrder.mode) || value.receipt.mode !== savedOrder.mode || value.receipt.is_test !== savedOrder.is_test || value.receipt.paypalOrderId !== savedOrder.paypalOrderId || value.receipt.internalOrderUUID !== savedOrder.internalOrderUUID || value.receipt.amount !== savedOrder.amount || value.receipt.shipping_fee !== savedOrder.shipping_fee) throw failure(UNCERTAIN);
      if (receipt && receipt.captureId !== value.receipt.captureId) throw failure(UNCERTAIN);
      receipt = receiptCopy(value.receipt);
      completionStatus = value.status as "paid" | "completed";
      restoredPayment = true;
    } else {
      receipt = null;
      completionStatus = undefined;
    }
    checkoutUUID = savedAuth.clientCheckoutUUID;
    snapshot = recovered;
    order = freeze({ ...savedOrder });
    auth = freeze({ ...savedAuth });
    uncertain = value.status === "pending";
    declined = value.status === "declined";
    quoteReviewPending = value.status === "ready";
  }
  return Object.freeze({
    adoptRecovery,
    getDemoInfo: async () => null,
    getPaymentMode: () => config?.mode ?? null,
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
      if (
        busy ||
        uncertain ||
        !auth ||
        !receipt ||
        !(restoredPayment
          ? validRestoredReceipt(receipt)
          : config && validReceipt(receipt, config.mode))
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
        return rpc.restore.mutate({ payment_token: token });
      }),
    resume: (token: string) =>
      restoreResult(() => {
        if (!CAPABILITY.test(token)) throw failure();
        return rpc.resume.mutate({ token });
      }),
    getReceipt: () => receipt,
  } satisfies TirzepatideLpApi & { adoptRecovery(value: RedesignRecovery): void; getPaymentMode(): TirzepatideLpNetvalveMode | null });
}

export interface RedesignRecovery {
  status: "ready" | "paid" | "completed" | "pending" | "declined";
  phase1: unknown;
  auth: TirzepatideLpCaptureInput;
  order: TirzepatideLpCreateResult;
  receipt?: TirzepatideLpReceipt;
}

if (typeof window !== "undefined") {
  Object.defineProperty(window, "MmdRedesignNetvalveTransport", { value: createTirzepatideLpNetvalveTransport, writable: false, configurable: false });
  Object.defineProperty(window, "MmdRedesignGlp1EmailValid", { value: isRedesignGlp1EmailValid, writable: false, configurable: false });
}
