import { createTRPCProxyClient, httpLink } from "@trpc/client";
import superjson from "superjson";
import type { AppRouter } from "../server/routers";
import { TIRZEPATIDE_LP_PLANS } from "../shared/tirzepatideLpPlans";
import { DEFERRED_BILLING_CONSENT, DEFERRED_BILLING_CONSENT_VERSION, type DeferredPatientResult, type DeferredReadiness } from "../shared/tirzepatideDeferred";
import { createTirzepatideLpDemoTransport } from "./tirzepatide-lp-demo-transport";
import { createTirzepatideDemoSimulationTransport, type TirzepatideDemoSimulationRpc } from "./tirzepatide-lp-demo-simulation";
import { createTirzepatideLpNetvalveTransport, type TirzepatideLpNetvalveRpc } from "./tirzepatide-lp-netvalve";
import {
  validateTirzepatidePhase1,
  type TirzepatidePhase1,
} from "../server/tirzepatideLpModel";
import type { TirzepatideLpMedical } from "../server/tirzepatideLpMedical";
import type {
  TirzepatideLpCaptureInput,
  TirzepatideLpCreateResult,
  TirzepatideLpMode,
  TirzepatideLpPlan,
  TirzepatideLpReceipt,
} from "../server/tirzepatideLpPayment";
import {
  setupTirzepatideLpCardFields,
  TIRZEPATIDE_LP_CARD_DECLINED_MESSAGE,
  TIRZEPATIDE_LP_CARD_ERROR_MESSAGE,
  TIRZEPATIDE_LP_CARD_UNAVAILABLE_MESSAGE,
  TIRZEPATIDE_LP_CARD_UNCERTAIN_MESSAGE,
  type TirzepatideLpCardFieldsController,
  type TirzepatideLpCardReadyResult,
  type TirzepatideLpCardSubmitResult,
  type TirzepatideLpPayPalSdk,
} from "./tirzepatide-lp-card-fields";

export type TirzepatideLpPublicConfig = Readonly<{
  clientId: string;
  mode: TirzepatideLpMode;
}>;
export type TirzepatideLpQuote = Readonly<{
  served: boolean;
  state: string;
  plan: TirzepatideLpPlan;
  medication_cents: number;
  shipping_fee: string;
  total: string;
  message?: string;
}>;
export type TirzepatideLpRestored = Readonly<{
  phase1: TirzepatidePhase1;
  auth: TirzepatideLpCaptureInput;
  medical?: TirzepatideLpMedical;
  deferred?: Readonly<DeferredPatientResult>;
  status: "paid" | "completed" | "pending" | "status";
}>;
/** Temporary narrow contract until the parent adds tirzepatideLp to AppRouter. */
export interface TirzepatideLpRpc {
  config: {
    query(input: { demo_mode: boolean }): Promise<TirzepatideLpPublicConfig>;
  };
  quote: {
    query(input: {
      state: string;
      plan: TirzepatideLpPlan;
    }): Promise<TirzepatideLpQuote>;
  };
  createOrder: {
    mutate(input: {
      checkout_uuid: string;
      phase1: TirzepatidePhase1;
      demo_mode: boolean;
    }): Promise<TirzepatideLpCreateResult>;
  };
  capture: {
    mutate(input: TirzepatideLpCaptureInput): Promise<TirzepatideLpReceipt>;
  };
  status: {
    mutate(input: TirzepatideLpCaptureInput): Promise<TirzepatideLpReceipt>;
  };
  retryDeclined: {
    mutate(
      input: TirzepatideLpCaptureInput
    ): Promise<{ checkout_uuid: string }>;
  };
  complete: {
    mutate(input: {
      auth: TirzepatideLpCaptureInput;
      medical: unknown;
    }): Promise<{ status: "completed" }>;
  };
  restore: {
    mutate(input: { payment_token: string }): Promise<TirzepatideLpRestored>;
  };
  resume: { mutate(input: { token: string }): Promise<TirzepatideLpRestored> };
}
export interface TirzepatideLpInitializeDependencies {
  containers: Readonly<{ number: string; expiry: string; cvc: string }>;
  getPhase1(): unknown;
  onBusy(busy: boolean): void;
  onError(message: string): void;
  onVerified(receipt: Readonly<TirzepatideLpReceipt>): void;
  /** Saving a card is not payment verification and must not emit paid events. */
  onCardSaved?(result: Readonly<DeferredPatientResult>): void;
  /** Explicit patient action; never auto-selected or inferred from other consents. */
  getDeferredConsent?(): boolean;
  /** Local neutral instrumentation only; never pass fields, errors or receipts. */
  onPaymentAttempt?(status: "started" | "failed"): void;
  /** Patient-visible server quote; never analytics or a source of charge amounts. */
  getDisplayedQuote?(): TirzepatideLpQuote | null;
  /** Render the immutable unpaid order and require a new deliberate payment click. */
  onOrderQuoteChanged?(quote: TirzepatideLpQuote): void;
}
export interface TirzepatideLpApi {
  getDemoInfo(): Promise<Readonly<{enabled: true; mode: "sandbox"; checkout: "paypal_sandbox" | "simulated"; expires_at: number}> | null>;
  quote(input: {
    state: string;
    plan: TirzepatideLpPlan;
  }): Promise<TirzepatideLpQuote>;
  initialize(
    dependencies?: TirzepatideLpInitializeDependencies
  ): Promise<TirzepatideLpCardReadyResult>;
  /** Alias for the standalone parent's init({...}) callback contract. */
  init(
    dependencies?: TirzepatideLpInitializeDependencies
  ): Promise<TirzepatideLpCardReadyResult>;
  submit(phase1?: unknown): Promise<TirzepatideLpCardSubmitResult>;
  complete(medical: unknown): Promise<Readonly<{ status: "completed" }>>;
  restore(paymentToken: string): Promise<TirzepatideLpRestored>;
  resume(token: string): Promise<TirzepatideLpRestored>;
  getReceipt(): Readonly<TirzepatideLpReceipt> | null;
  getDeferredReadiness?(): Promise<Readonly<DeferredReadiness>>;
  getDeferredStatus?(): Promise<Readonly<DeferredPatientResult>>;
}
interface PaymentWindow {
  location: Pick<Location, "search">;
  document: Document;
  crypto: Pick<Crypto, "randomUUID">;
  paypal?: TirzepatideLpPayPalSdk;
}
export interface TirzepatideLpTransportDependencies {
  rpc: TirzepatideLpRpc;
  browser: PaymentWindow;
  /** Chosen by the authorized wrapper, never inferred from an unsigned URL. */
  demoMode?: boolean;
  /** Dependency injection for mock-only tests; not exposed on the window API. */
  setupBridge?: typeof setupTirzepatideLpCardFields;
}

declare global {
  interface Window {
    MmdTirzepatideLpApi: Readonly<TirzepatideLpApi>;
    MmdTirzepatideLpPlans: typeof TIRZEPATIDE_LP_PLANS;
    MmdTirzepatideLpDeferredBillingConsent: Readonly<{text: string; version: string}>;
    MmdTirzepatideLpTakeDemoEntry?: () => {requested: boolean; token: string | null; keragon?: boolean};
    MmdTirzepatideLpTakeHotjarTestEntry?: () => {requested: boolean; token: string | null};
    MmdTirzepatideLpGetHotjarTestInfo?: () => Promise<Readonly<{enabled: true; site_id: 6736717; mode: "sandbox"; checkout: "simulated"; expires_at: number}> | null>;
    MmdTirzepatideLpPaidMeta?: { confirmed(receipt: Readonly<TirzepatideLpReceipt>, claim?: () => Promise<unknown>): Promise<boolean> };
  }
}

const SDK_URL = "https://www.paypal.com/sdk/js";
const SDK_TIMEOUT_MS = 10_000;
const UUID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const PROVIDER_ID = /^[A-Z0-9]{6,64}$/;
const CAPABILITY = /^[A-Za-z0-9_-]{43}$/;
const MONEY = /^(?:0|[1-9]\d*)\.\d{2}$/;
const SDK_ID = /^[A-Za-z0-9_-]{10,512}$/;
const sdkLoads = new WeakMap<
  Document,
  {
    config: TirzepatideLpPublicConfig;
    promise: Promise<TirzepatideLpPayPalSdk>;
  }
>();
const failure = (message = TIRZEPATIDE_LP_CARD_ERROR_MESSAGE) =>
  new Error(message);
function ownValue(value: unknown, key: string): unknown {
  if (!value || typeof value !== "object") return undefined;
  try {
    return Object.getOwnPropertyDescriptor(value, key)?.value;
  } catch {
    return undefined;
  }
}
function notify(callback: () => unknown): void {
  try {
    void Promise.resolve(callback()).catch(() => undefined);
  } catch {
    /* Presentation only. */
  }
}
function freeze<T>(value: T): T {
  if (value && typeof value === "object") {
    for (const child of Object.values(value)) freeze(child);
    Object.freeze(value);
  }
  return value;
}
function publicConfig(
  value: TirzepatideLpPublicConfig,
  demo: boolean
): TirzepatideLpPublicConfig {
  if (
    !value ||
    !["live", "sandbox"].includes(value.mode) ||
    !SDK_ID.test(value.clientId) ||
    (demo && value.mode !== "sandbox") ||
    Object.keys(value).some(key => !["clientId", "mode"].includes(key))
  ) {
    throw failure(TIRZEPATIDE_LP_CARD_UNAVAILABLE_MESSAGE);
  }
  return Object.freeze({ clientId: value.clientId, mode: value.mode });
}

/** One SDK binding per document; mismatches never replace somebody else's SDK. */
export function loadTirzepatideLpSdk(
  browser: PaymentWindow,
  config: TirzepatideLpPublicConfig
): Promise<TirzepatideLpPayPalSdk> {
  try {
    config = publicConfig(config, false);
  } catch {
    return Promise.reject(failure(TIRZEPATIDE_LP_CARD_UNAVAILABLE_MESSAGE));
  }
  const document = browser.document;
  const previous = sdkLoads.get(document);
  if (previous) {
    return previous.config.clientId === config.clientId &&
      previous.config.mode === config.mode
      ? previous.promise
      : Promise.reject(failure(TIRZEPATIDE_LP_CARD_UNAVAILABLE_MESSAGE));
  }
  let existing: HTMLScriptElement | undefined;
  for (const script of Array.from(document.scripts)) {
    let url: URL;
    try {
      url = new URL(script.src);
    } catch {
      continue;
    }
    if (!/(^|\.)paypal\.com$/.test(url.hostname) || url.pathname !== "/sdk/js")
      continue;
    if (
      existing ||
      url.origin + url.pathname !== SDK_URL ||
      url.searchParams.get("client-id") !== config.clientId ||
      url.searchParams.get("components") !== "card-fields" ||
      url.searchParams.get("intent") !== "capture" ||
      url.searchParams.get("currency") !== "USD"
    ) {
      return Promise.reject(failure(TIRZEPATIDE_LP_CARD_UNAVAILABLE_MESSAGE));
    }
    existing = script;
  }
  if (browser.paypal && !existing)
    return Promise.reject(failure(TIRZEPATIDE_LP_CARD_UNAVAILABLE_MESSAGE));
  // Start asynchronously so the single-flight record exists before append/load callbacks.
  const promise = Promise.resolve().then(
    () =>
      new Promise<TirzepatideLpPayPalSdk>((resolve, reject) => {
        const script = existing ?? document.createElement("script");
        let settled = false;
        let timer: ReturnType<typeof setTimeout> | undefined;
        const cleanup = () => {
          if (timer !== undefined) clearTimeout(timer);
          script.removeEventListener("load", loaded);
          script.removeEventListener("error", failed);
        };
        const failed = () => {
          if (settled) return;
          settled = true;
          cleanup();
          // Only our failed script is removed. Retain the rejected single-flight record
          // to prevent late SDK completion or rapid clicks from double-loading it.
          if (!existing) {
            try {
              script.remove();
            } catch {
              /* Already detached. */
            }
          }
          reject(failure(TIRZEPATIDE_LP_CARD_UNAVAILABLE_MESSAGE));
        };
        const loaded = () => {
          if (settled) return;
          if (typeof browser.paypal?.CardFields !== "function") {
            failed();
            return;
          }
          settled = true;
          cleanup();
          resolve(browser.paypal);
        };
        script.addEventListener("load", loaded);
        script.addEventListener("error", failed);
        timer = setTimeout(failed, SDK_TIMEOUT_MS);
        if (existing && browser.paypal) {
          loaded();
          return;
        }
        if (!existing) {
          const url = new URL(SDK_URL);
          url.searchParams.set("client-id", config.clientId);
          url.searchParams.set("components", "card-fields");
          url.searchParams.set("intent", "capture");
          url.searchParams.set("currency", "USD");
          script.src = url.toString();
          script.async = true;
          try {
            document.head.appendChild(script);
          } catch {
            failed();
          }
        }
      })
  );
  sdkLoads.set(document, { config, promise });
  return promise;
}

function validAuth(value: TirzepatideLpCaptureInput): boolean {
  return (
    !!value &&
    UUID.test(value.clientCheckoutUUID) &&
    CAPABILITY.test(value.paymentToken) &&
    PROVIDER_ID.test(value.paypalOrderId)
  );
}
function validOrder(
  value: TirzepatideLpCreateResult,
  config: TirzepatideLpPublicConfig
): boolean {
  return (
    !!value &&
    UUID.test(value.internalOrderUUID) &&
    PROVIDER_ID.test(value.paypalOrderId) &&
    CAPABILITY.test(value.paymentToken) &&
    MONEY.test(value.amount) &&
    MONEY.test(value.shipping_fee) &&
    value.mode === config.mode &&
    typeof value.is_test === "boolean" &&
    (value.mode !== "sandbox" || value.is_test)
  );
}
function matchesReceipt(
  value: TirzepatideLpReceipt,
  order: TirzepatideLpCreateResult
): boolean {
  return (
    !!value &&
    ["COMPLETED", "PENDING"].includes(value.status) &&
    value.internalOrderUUID === order.internalOrderUUID &&
    value.paypalOrderId === order.paypalOrderId &&
    value.amount === order.amount &&
    value.shipping_fee === order.shipping_fee &&
    value.mode === order.mode &&
    value.is_test === order.is_test &&
    (value.status === "COMPLETED"
      ? typeof value.captureId === "string" && PROVIDER_ID.test(value.captureId)
      : value.captureId === null)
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
    status: value.status,
  });
}

export function createTirzepatideLpTransport({
  rpc,
  browser,
  demoMode = false,
  setupBridge = setupTirzepatideLpCardFields,
}: TirzepatideLpTransportDependencies): Readonly<TirzepatideLpApi> {
  // The wrapper validates a secret capability before selecting Sandbox.
  const demo = demoMode === true;
  let dependencies: Readonly<TirzepatideLpInitializeDependencies> | undefined;
  let initialization: Promise<TirzepatideLpCardReadyResult> | undefined;
  let config: TirzepatideLpPublicConfig | undefined;
  let controller: TirzepatideLpCardFieldsController | undefined;
  let checkoutUUID: string | undefined;
  let snapshot: TirzepatidePhase1 | undefined;
  let order: Readonly<TirzepatideLpCreateResult> | undefined;
  let creation: Promise<string> | undefined;
  let auth: Readonly<TirzepatideLpCaptureInput> | undefined;
  let receipt: Readonly<TirzepatideLpReceipt> | null = null;
  let busy = false;
  let blockedUncertain = false;
  let confirmedDecline = false;
  let completionStatus: "paid" | "completed" | undefined;
  const error = (message: string) =>
    notify(() => dependencies?.onError(message));
  const setBusy = (value: boolean) => {
    busy = value;
    notify(() => dependencies?.onBusy(value));
  };
  const uncertain = () => {
    blockedUncertain = true;
    error(TIRZEPATIDE_LP_CARD_UNCERTAIN_MESSAGE);
  };

  function createOrder(): Promise<string> {
    if (!busy || !snapshot || !config) return Promise.reject(failure());
    if (order) return Promise.resolve(order.paypalOrderId);
    if (!creation) {
      const inputSnapshot = snapshot;
      checkoutUUID ??= browser.crypto.randomUUID();
      if (!UUID.test(checkoutUUID)) return Promise.reject(failure());
      const stableUUID = checkoutUUID;
      creation = rpc.createOrder
        .mutate({
          checkout_uuid: stableUUID,
          phase1: inputSnapshot,
          demo_mode: demo,
        })
        .then(result => {
          if (!config || !validOrder(result, config)) throw failure();
          order = Object.freeze({
            internalOrderUUID: result.internalOrderUUID,
            paypalOrderId: result.paypalOrderId,
            paymentToken: result.paymentToken,
            amount: result.amount,
            shipping_fee: result.shipping_fee,
            mode: result.mode,
            is_test: result.is_test,
          });
          auth = Object.freeze({
            clientCheckoutUUID: stableUUID,
            paymentToken: result.paymentToken,
            paypalOrderId: result.paypalOrderId,
          });
          return result.paypalOrderId;
        })
        .catch(() => {
          // A lost create response may still represent a provider order. Never
          // issue a fresh create automatically or discard its stable UUID/snapshot.
          blockedUncertain = true;
          throw failure(TIRZEPATIDE_LP_CARD_UNCERTAIN_MESSAGE);
        });
    }
    return creation;
  }

  function initialize(
    input?: TirzepatideLpInitializeDependencies
  ): Promise<TirzepatideLpCardReadyResult> {
    if (initialization) return initialization;
    if (!input)
      return Promise.resolve(Object.freeze({ status: "unavailable" }));
    if (busy) return Promise.resolve(Object.freeze({ status: "unavailable" }));
    dependencies = Object.freeze({
      ...input,
      containers: Object.freeze({ ...input.containers }),
    });
    setBusy(true);
    initialization = Promise.resolve().then(async () => {
      try {
        config = publicConfig(
          await rpc.config.query({ demo_mode: demo }),
          demo
        );
        const sdk = await loadTirzepatideLpSdk(browser, config);
        const callbacks = dependencies!;
        controller = setupBridge({
          // Secure-frame Enter goes through the same snapshot and retry guards
          // as the parent's button; it cannot bypass the transport busy lock.
          paypal: {
            CardFields: options =>
              sdk.CardFields({
                ...options,
                inputEvents: {
                  onInputSubmitRequest: () => {
                    void submit();
                  },
                },
              }),
          },
          containers: callbacks.containers,
          createOrder,
          async verify(reference) {
            if (!auth || !order || reference.orderID !== order.paypalOrderId)
              throw failure();
            try {
              const result = await rpc.capture.mutate(auth);
              if (!matchesReceipt(result, order)) throw failure();
              receipt = receiptCopy(result);
              if (result.status !== "COMPLETED") throw failure();
              completionStatus = "paid";
              return Object.freeze({
                status: "verified" as const,
                orderID: result.paypalOrderId,
              });
            } catch (cause: unknown) {
              // tRPC's exact sanitized message is the sole decline discriminator.
              if (
                ownValue(cause, "message") ===
                TIRZEPATIDE_LP_CARD_DECLINED_MESSAGE
              ) {
                return Object.freeze({ status: "declined" as const });
              }
              blockedUncertain = true;
              throw failure(TIRZEPATIDE_LP_CARD_UNCERTAIN_MESSAGE);
            }
          },
          onBusy: () => undefined, // Transport holds the lock through SDK settlement/reconciliation.
          onDeclined: () => {
            confirmedDecline = true;
            error(TIRZEPATIDE_LP_CARD_DECLINED_MESSAGE);
          },
          onError: message =>
            error(
              blockedUncertain ? TIRZEPATIDE_LP_CARD_UNCERTAIN_MESSAGE : message
            ),
          onVerified: () => {
            if (receipt?.status === "COMPLETED")
              notify(() => callbacks.onVerified(receipt!));
          },
        });
        return await controller.ready;
      } catch {
        error(TIRZEPATIDE_LP_CARD_UNAVAILABLE_MESSAGE);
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
    if (blockedUncertain)
      return Object.freeze({ status: "blocked", reason: "uncertain" });
    if (completionStatus)
      return Object.freeze({ status: "blocked", reason: "verified" });
    if (!controller || controller.getState().status === "loading")
      return Object.freeze({ status: "blocked", reason: "not-ready" });
    if (!controller.getState().canSubmit) return controller.submit();
    setBusy(true); // Synchronous: includes async retryDeclined and snapshot creation.
    let reconciliationStarted = false;
    try {
      // Read current form values before the first await. A definitive decline
      // permits a new strict snapshot; an in-flight/uncertain order never does.
      const nextSnapshot =
        !snapshot || confirmedDecline
          ? freeze(
              validateTirzepatidePhase1(phase1 ?? dependencies?.getPhase1())
            )
          : snapshot;
      if (confirmedDecline && order && auth) {
        // Only this authenticated server call may authorize replacing the old
        // order. It must also reconcile raw SDK declines before any capture.
        reconciliationStarted = true;
        const next = await rpc.retryDeclined.mutate(auth);
        if (
          !next ||
          !UUID.test(next.checkout_uuid) ||
          next.checkout_uuid === auth.clientCheckoutUUID
        )
          throw failure();
        const reset = (
          controller as TirzepatideLpCardFieldsController & {
            resetDeclinedOrder?: () => boolean;
          }
        ).resetDeclinedOrder;
        if (typeof reset !== "function" || reset.call(controller) !== true)
          throw failure();
        checkoutUUID = next.checkout_uuid;
        order = undefined;
        auth = undefined;
        creation = undefined;
        receipt = null;
        confirmedDecline = false;
      }
      snapshot = nextSnapshot;
      confirmedDecline = false;
      notify(() => dependencies?.onPaymentAttempt?.("started"));
      const result = await controller.submit();
      if (result.status === "uncertain" || blockedUncertain) {
        blockedUncertain = true;
        return Object.freeze({ status: "uncertain" });
      }
      if (result.status === "declined" || result.status === "error")
        notify(() => dependencies?.onPaymentAttempt?.("failed"));
      return result;
    } catch {
      if (reconciliationStarted || creation) {
        uncertain();
        return Object.freeze({ status: "uncertain" });
      }
      notify(() => dependencies?.onPaymentAttempt?.("failed"));
      error(TIRZEPATIDE_LP_CARD_ERROR_MESSAGE);
      return Object.freeze({ status: "error" });
    } finally {
      setBusy(false);
    }
  }

  async function restoreResult(
    work: () => Promise<TirzepatideLpRestored>
  ): Promise<TirzepatideLpRestored> {
    if (busy || order || snapshot || blockedUncertain)
      throw failure(TIRZEPATIDE_LP_CARD_UNCERTAIN_MESSAGE);
    setBusy(true);
    try {
      const result = await work();
      if (
        !result ||
        !validAuth(result.auth) ||
        !["paid", "completed"].includes(result.status)
      )
        throw failure();
      const restoredPhase1 = freeze(validateTirzepatidePhase1(result.phase1));
      // Reconcile on the server, never infer payment from a resume token alone.
      const checked = await rpc.status.mutate(result.auth);
      if (
        checked?.status !== "COMPLETED" ||
        checked.paypalOrderId !== result.auth.paypalOrderId ||
        !UUID.test(checked.internalOrderUUID) ||
        !checked.captureId ||
        !PROVIDER_ID.test(checked.captureId) ||
        !MONEY.test(checked.amount) ||
        !MONEY.test(checked.shipping_fee) ||
        !["live", "sandbox"].includes(checked.mode) ||
        typeof checked.is_test !== "boolean" ||
        (checked.mode === "sandbox" && !checked.is_test) ||
        (demo && checked.mode !== "sandbox") ||
        (config && checked.mode !== config.mode)
      )
        throw failure();
      auth = Object.freeze({
        clientCheckoutUUID: result.auth.clientCheckoutUUID,
        paymentToken: result.auth.paymentToken,
        paypalOrderId: result.auth.paypalOrderId,
      });
      checkoutUUID = auth.clientCheckoutUUID;
      snapshot = restoredPhase1;
      receipt = receiptCopy(checked);
      completionStatus = result.status as "paid" | "completed";
      return freeze({
        phase1: restoredPhase1,
        auth: { ...auth },
        ...(result.medical === undefined
          ? {}
          : { medical: structuredClone(result.medical) }),
        status: result.status,
      });
    } catch {
      uncertain();
      throw failure(TIRZEPATIDE_LP_CARD_UNCERTAIN_MESSAGE);
    } finally {
      setBusy(false);
    }
  }

  return Object.freeze({
    async getDemoInfo() { return null; },
    initialize,
    init: initialize,
    submit,
    async quote(input: { state: string; plan: TirzepatideLpPlan }) {
      try {
        if (
          !input ||
          typeof input.state !== "string" ||
          !["monthly", "quarter"].includes(input.plan)
        )
          throw failure();
        // All amounts and service availability are server-owned; no pharmacy or
        // clinical data is surfaced by the quote adapter.
        const quote = await rpc.quote.query({
          state: input.state,
          plan: input.plan,
        });
        return Object.freeze({
          served: quote.served,
          state: quote.state,
          plan: quote.plan,
          medication_cents: quote.medication_cents,
          shipping_fee: quote.shipping_fee,
          total: quote.total,
          ...(quote.message === undefined ? {} : { message: quote.message }),
        });
      } catch {
        error(TIRZEPATIDE_LP_CARD_ERROR_MESSAGE);
        throw failure();
      }
    },
    async complete(medical: unknown) {
      if (
        busy ||
        blockedUncertain ||
        !auth ||
        !receipt ||
        receipt.status !== "COMPLETED"
      )
        throw failure(TIRZEPATIDE_LP_CARD_UNCERTAIN_MESSAGE);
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
        error(TIRZEPATIDE_LP_CARD_ERROR_MESSAGE);
        throw failure();
      } finally {
        setBusy(false);
      }
    },
    restore: (paymentToken: string) =>
      restoreResult(() => {
        if (!CAPABILITY.test(paymentToken)) throw failure();
        return rpc.restore.mutate({ payment_token: paymentToken });
      }),
    resume: (token: string) =>
      restoreResult(() => {
        if (!CAPABILITY.test(token)) throw failure();
        return rpc.resume.mutate({ token });
      }),
    getReceipt: () => receipt,
  });
}

export interface TirzepatideLpPrivateRestoreRpc {
  restoreDeferred: { mutate(input: { payment_token: string }): Promise<TirzepatideLpRestored> };
  deferredStatus: { mutate(input: { auth: TirzepatideLpCaptureInput }): Promise<DeferredPatientResult> };
  completeDeferred: { mutate(input: { auth: TirzepatideLpCaptureInput; medical: unknown }): Promise<{ status: "completed" }> };
}

/** Private restore is not checkout or a paid receipt. Keep it outside the legacy
 * NetValve receipt reconciliation path, including when an administrator has paid
 * the order since the browser closed. The service owns vault/payment proof. */
export function createTirzepatideLpPrivateRestoreTransport(
  base: Readonly<TirzepatideLpApi>, rpc: TirzepatideLpPrivateRestoreRpc
): Readonly<TirzepatideLpApi> {
  let restored: TirzepatideLpRestored | undefined;
  let busy = false, checkoutStarted = false, medicalCompleted = false;
  let completionAttempt: Promise<{ status: "completed" }> | undefined, completionUncertain = false;
  const completionMessage = "We couldn't confirm your medical-file submission. Do not submit it again. Contact the Care Team to check your order status.";
  const bounded = async <T>(work: () => Promise<T>): Promise<T> => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    try { return await Promise.race([Promise.resolve().then(work), new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(failure()), 4000);
    })]); } finally { if (timer) clearTimeout(timer); }
  };
  function patient(value: DeferredPatientResult, phase1: TirzepatidePhase1, auth: TirzepatideLpCaptureInput): Readonly<DeferredPatientResult> {
    const pending = value && ["pending_medical_review", "pending_approval"].includes(value.status);
    if (!value || !UUID.test(value.orderId) || auth.paypalOrderId !== `NV${value.orderId.replace(/-/g, "").toUpperCase()}`
      || !["awaiting_card_setup", "setup_uncertain", "pending_medical_review", "pending_approval", "rejected", "charge_uncertain", "declined", "paid"].includes(value.status)
      || typeof value.cardSaved !== "boolean" || typeof value.paymentVerified !== "boolean"
      || !Number.isSafeInteger(value.totalCents) || !Number.isSafeInteger(value.shippingCents) || value.shippingCents < 0
      || value.totalCents !== TIRZEPATIDE_LP_PLANS[phase1.plan].price * 100 + value.shippingCents
      || (pending && (!value.cardSaved || value.paymentVerified))
      || value.paymentVerified !== (value.status === "paid")
      || typeof value.message !== "string" || !value.message.trim() || value.message.length > 1000) throw failure();
    // No vault, native transaction ID, or masked card details need to enter the page.
    return freeze({ orderId: value.orderId, status: value.status, cardSaved: value.cardSaved,
      paymentVerified: value.paymentVerified, totalCents: value.totalCents, shippingCents: value.shippingCents,
      card: null, message: value.message });
  }
  async function restore(token: string, legacy: () => Promise<TirzepatideLpRestored>) {
    if (!CAPABILITY.test(token) || busy || restored || checkoutStarted) throw failure();
    busy = true;
    try {
      let result: TirzepatideLpRestored;
      try { result = await bounded(() => rpc.restoreDeferred.mutate({ payment_token: token })); }
      catch { return await legacy(); } // Historical nondeferred paid files retain their existing route.
      if (!result || !validAuth(result.auth) || result.auth.paymentToken !== token || !result.deferred) throw failure();
      const phase1 = freeze(validateTirzepatidePhase1(result.phase1));
      const status = patient(result.deferred, phase1, result.auth);
      const pending = ["pending_medical_review", "pending_approval"].includes(status.status);
      if (result.status !== (pending ? "pending" : "status")) throw failure();
      restored = freeze({ phase1, auth: { clientCheckoutUUID: result.auth.clientCheckoutUUID,
        paymentToken: token, paypalOrderId: result.auth.paypalOrderId }, status: result.status, deferred: status });
      medicalCompleted = status.status === "pending_approval";
      return restored;
    } finally { busy = false; }
  }
  const initialize = (input?: TirzepatideLpInitializeDependencies) => {
    if (busy || restored) return Promise.resolve(Object.freeze({ status: "unavailable" as const }));
    checkoutStarted = true; return base.initialize(input);
  };
  return Object.freeze({ ...base, initialize, init: initialize,
    async submit(phase1?: unknown) {
      if (busy) return Object.freeze({ status: "blocked" as const, reason: "busy" as const });
      if (restored) return Object.freeze({ status: "blocked" as const, reason: "verified" as const });
      checkoutStarted = true; return base.submit(phase1);
    },
    restore: (token: string) => restore(token, () => base.restore(token)),
    resume: (token: string) => restore(token, () => base.resume(token)),
    getReceipt: () => restored ? null : base.getReceipt(),
    async getDeferredStatus() {
      if (!restored) { if (!base.getDeferredStatus) throw failure(); return base.getDeferredStatus(); }
      if (busy) throw failure();
      busy = true;
      try {
        const status = patient(await bounded(() => rpc.deferredStatus.mutate({ auth: restored!.auth })), restored.phase1, restored.auth);
        if (status.orderId !== restored.deferred!.orderId || status.totalCents !== restored.deferred!.totalCents
          || status.shippingCents !== restored.deferred!.shippingCents) throw failure();
        restored = freeze({ ...restored, deferred: status, status: ["pending_medical_review", "pending_approval"].includes(status.status) ? "pending" : "status" });
        if (status.status === "pending_approval") { medicalCompleted = true; completionUncertain = false; }
        return status;
      } finally { busy = false; }
    },
    async complete(medical: unknown) {
      if (!restored) return base.complete(medical);
      if (busy || !["pending_medical_review", "pending_approval"].includes(restored.deferred!.status)) throw failure();
      if (medicalCompleted) return Object.freeze({ status: "completed" as const });
      if (completionAttempt || completionUncertain) throw failure(completionMessage);
      busy = true;
      try {
        const submission = { auth: restored.auth, medical: structuredClone(medical) };
        completionAttempt = Promise.resolve().then(() => rpc.completeDeferred.mutate(submission)).then(result => {
          if (result?.status !== "completed") throw failure();
          medicalCompleted = true; completionUncertain = false;
          return Object.freeze({ status: "completed" as const });
        });
        return await bounded(() => completionAttempt!);
      } catch {
        if (!medicalCompleted) completionUncertain = true;
        throw failure(completionMessage);
      } finally { busy = false; }
    },
  });
}

// Official tRPC + SuperJSON only. POST queries require allowMethodOverride on the
// parent's tRPC HTTP adapter, keeping even state/plan input out of request URLs.
const demoEntry = typeof window !== "undefined" && window.MmdTirzepatideLpTakeDemoEntry
  ? window.MmdTirzepatideLpTakeDemoEntry() : {requested: false, token: null};
const hotjarTestEntry = typeof window !== "undefined" && window.MmdTirzepatideLpTakeHotjarTestEntry
  ? window.MmdTirzepatideLpTakeHotjarTestEntry() : {requested: false, token: null};
const client = createTRPCProxyClient<AppRouter>({
  links: [
    httpLink({
      url: "/api/tirzepatide-lp/trpc",
      transformer: superjson,
      methodOverride: "POST",
      headers: () => demoEntry.token ? ({"x-mmd-tirz-demo": demoEntry.token,
        ...(hotjarTestEntry.requested && hotjarTestEntry.token ? {"x-mmd-tirz-hjtest": hotjarTestEntry.token} : {}),
        ...(!hotjarTestEntry.requested && demoEntry.keragon && demoEntry.token !== "open" ? {"x-mmd-tirz-keragon": "1"} : {})}) : {},
    }),
  ],
});
if (typeof window !== "undefined") {
  Object.defineProperty(window, "MmdTirzepatideLpPlans", {
    value: TIRZEPATIDE_LP_PLANS, enumerable: true, configurable: false, writable: false,
  });
  Object.defineProperty(window, "MmdTirzepatideLpDeferredBillingConsent", {
    value: Object.freeze({ text: DEFERRED_BILLING_CONSENT, version: DEFERRED_BILLING_CONSENT_VERSION }),
    enumerable: false, configurable: false, writable: false,
  });
  const deferredRpc = client.tirzepatideLp as unknown as {
    deferredReadiness: { query(): Promise<DeferredReadiness> };
    beginDeferred: { mutate: NonNullable<Parameters<typeof createTirzepatideLpNetvalveTransport>[0]["deferred"]>["begin"] };
    enrollDeferred: { mutate: NonNullable<Parameters<typeof createTirzepatideLpNetvalveTransport>[0]["deferred"]>["enroll"] };
    deferredStatus: { mutate: NonNullable<Parameters<typeof createTirzepatideLpNetvalveTransport>[0]["deferred"]>["status"] };
    completeDeferred: { mutate: NonNullable<Parameters<typeof createTirzepatideLpNetvalveTransport>[0]["deferred"]>["complete"] };
    restoreDeferred: { mutate: NonNullable<Parameters<typeof createTirzepatideLpNetvalveTransport>[0]["deferred"]>["restore"] };
  };
  let normalTransport: Readonly<TirzepatideLpApi> | undefined;
  function normal(): Readonly<TirzepatideLpApi> {
    return normalTransport ??= createTirzepatideLpPrivateRestoreTransport(createTirzepatideLpNetvalveTransport({
      rpc: client.tirzepatideLp as unknown as TirzepatideLpNetvalveRpc, browser: window,
      deferred: {
        read: () => deferredRpc.deferredReadiness.query(),
        begin: input => deferredRpc.beginDeferred.mutate(input),
        enroll: input => deferredRpc.enrollDeferred.mutate(input),
        status: input => deferredRpc.deferredStatus.mutate(input),
        complete: input => deferredRpc.completeDeferred.mutate(input),
        restore: input => deferredRpc.restoreDeferred.mutate(input),
      },
      onConfirmedPayment: (receipt, auth) => window.MmdTirzepatideLpPaidMeta?.confirmed(receipt,
        () => client.tirzepatideLp.claimPaidLead.mutate({ clientCheckoutUUID: auth.clientCheckoutUUID, paymentToken: auth.paymentToken, paypalOrderId: auth.paypalOrderId })),
    }), deferredRpc);
  }
  Object.defineProperty(window, "MmdTirzepatideLpGetHotjarTestInfo", {
    value: () => hotjarTestEntry.requested && hotjarTestEntry.token && demoEntry.token && demoEntry.token !== "open"
      ? client.tirzepatideLp.hotjarTestInfo.query() : Promise.resolve(null),
    enumerable: false, configurable: false, writable: false,
  });
  Object.defineProperty(window, "MmdTirzepatideLpApi", {
    value: Object.freeze({ ...createTirzepatideLpDemoTransport({
      requested: demoEntry.requested,
      rpcDemoInfo: () => client.tirzepatideLp.demoInfo.query(),
      createNormal: normal,
      // The demo is simulated. A stale real-provider demo authorization fails closed.
      createSandbox: () => { throw failure(TIRZEPATIDE_LP_CARD_UNAVAILABLE_MESSAGE); },
      createSimulated: () => createTirzepatideDemoSimulationTransport({
        rpc: client.tirzepatideLp as unknown as TirzepatideDemoSimulationRpc,
        randomUUID: () => window.crypto.randomUUID(),
        onConfirmedPayment: receipt => window.MmdTirzepatideLpPaidMeta?.confirmed(receipt),
      }),
    }), ...(!demoEntry.requested ? {
      getDeferredReadiness: () => normal().getDeferredReadiness!(),
      getDeferredStatus: () => normal().getDeferredStatus!(),
    } : {}) }),
    enumerable: true,
    configurable: false,
    writable: false,
  });
}
