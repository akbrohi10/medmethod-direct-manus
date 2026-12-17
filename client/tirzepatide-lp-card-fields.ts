/**
 * Dormant standalone bridge for the current paypal.CardFields integration.
 * Importing this module does not load an SDK, render a page, or make a request.
 * The parent owns SDK configuration, checkout snapshots, authoritative capture
 * verification, and the button (disable it while onBusy(true)). Shipping is not
 * inferred here. Only PayPal's secure frames receive card input.
 */
export const TIRZEPATIDE_LP_CARD_DECLINED_MESSAGE =
  "Your card was declined. Please check the details or try a different card.";
export const TIRZEPATIDE_LP_CARD_ERROR_MESSAGE =
  "We couldn't process your card. Please try again.";
export const TIRZEPATIDE_LP_CARD_UNAVAILABLE_MESSAGE =
  "Secure card payment is unavailable. Please try again later.";
export const TIRZEPATIDE_LP_CARD_UNCERTAIN_MESSAGE =
  "We couldn't confirm your payment. Please contact the Care Team before trying again.";

/** Matches the secure input styling in the current standalone checkout. */
export const TIRZEPATIDE_LP_CARD_STYLE = Object.freeze({
  input: Object.freeze({
    "font-size": "16px",
    "font-family": "Arial, sans-serif",
    color: "#113A3A",
    padding: "12px",
    border: "0",
    "box-shadow": "none",
  }),
  ":focus": Object.freeze({ color: "#113A3A" }),
  ".invalid": Object.freeze({ color: "#a52c35" }),
});

export interface TirzepatideLpSecureCardField {
  render(containerSelector: string): Promise<void> | void;
}

export interface TirzepatideLpCardFieldsInstance {
  isEligible(): boolean;
  NumberField(options: { placeholder: string }): TirzepatideLpSecureCardField;
  ExpiryField(options: { placeholder: string }): TirzepatideLpSecureCardField;
  CVVField(options: { placeholder: string }): TirzepatideLpSecureCardField;
  submit(options?: {
    billingAddress: { countryCode: "US" };
  }): Promise<void> | void;
}

export interface TirzepatideLpCardFieldsSdkOptions {
  createOrder(): Promise<string>;
  onApprove(data: unknown): Promise<void>;
  onError(error: unknown): void;
  style: Record<string, Record<string, string>>;
  inputEvents: { onInputSubmitRequest(data: unknown): void };
}

/** Deliberately excludes legacy HostedFields, NameField, and SDK data access. */
export interface TirzepatideLpPayPalSdk {
  CardFields(options: TirzepatideLpCardFieldsSdkOptions): TirzepatideLpCardFieldsInstance;
}

export interface TirzepatideLpOrderReference {
  readonly orderID: string;
}

/**
 * The parent must validate capture status, order binding, amount, currency and
 * payment environment against its immutable server-side payment snapshot.
 * "declined" is only for a definitive server-confirmed decline, never a network
 * failure. Adapt the server response to this minimal result; do not pass PII.
 */
export type TirzepatideLpCardVerification =
  | { readonly status: "verified"; readonly orderID: string }
  | { readonly status: "declined" };

export interface TirzepatideLpCardFieldsDependencies {
  paypal: TirzepatideLpPayPalSdk;
  containers: Readonly<{ number: string; expiry: string; cvc: string }>;
  /** Returns the existing provider order ID, not a new order on every retry. */
  createOrder(): Promise<string> | string;
  verify(order: Readonly<TirzepatideLpOrderReference>):
    | Promise<TirzepatideLpCardVerification>
    | TirzepatideLpCardVerification;
  /** Optional static SDK billing country; no name/email/address is accepted. */
  billingCountryUS?: boolean;
  onBusy(busy: boolean): void;
  onDeclined(message: typeof TIRZEPATIDE_LP_CARD_DECLINED_MESSAGE): void;
  onError(message: string): void;
  onVerified(order: Readonly<TirzepatideLpOrderReference>): void;
}

export type TirzepatideLpCardReadyResult = Readonly<{
  status: "ready" | "unavailable" | "error";
}>;
export type TirzepatideLpCardOutcome =
  | Readonly<{ status: "verified"; orderID: string }>
  | Readonly<{ status: "declined" }>
  | Readonly<{ status: "error" }>
  | Readonly<{ status: "uncertain" }>;
export type TirzepatideLpCardSubmitResult =
  | TirzepatideLpCardOutcome
  | Readonly<{ status: "saved"; orderID: string }>
  | Readonly<{
      status: "blocked";
      reason: "busy" | "not-ready" | "unavailable" | "verified" | "uncertain" | "error";
    }>;
export interface TirzepatideLpCardState {
  readonly status:
    | "loading"
    | "ready"
    | "processing"
    | "declined"
    | "verified"
    | "uncertain"
    | "unavailable"
    | "error";
  readonly busy: boolean;
  readonly canSubmit: boolean;
}
export interface TirzepatideLpCardFieldsController {
  /** Always resolves with a safe lifecycle result, including SDK/render failure. */
  readonly ready: Promise<TirzepatideLpCardReadyResult>;
  submit(): Promise<TirzepatideLpCardSubmitResult>;
  getState(): Readonly<TirzepatideLpCardState>;
  /** Caller must first obtain server confirmation that the prior order is definitively unpaid. */
  resetDeclinedOrder(): boolean;
}

/** Read only a plain own property; never stringify errors or invoke getters. */
function ownValue(value: unknown, key: string): unknown {
  if (value === null || typeof value !== "object") return undefined;
  try {
    return Object.getOwnPropertyDescriptor(value, key)?.value;
  } catch {
    return undefined;
  }
}

/** Only exact, known decline codes qualify; arbitrary SDK text stays private. */
export function isTirzepatideLpCardDecline(error: unknown): boolean {
  const known = (value: unknown) =>
    value === "INSTRUMENT_DECLINED" ||
    value === "CARD_DECLINED" ||
    value === "CARD_REFUSED";
  if (known(error)) return true;
  if (["code", "issue", "name", "message"].some(key => known(ownValue(error, key)))) {
    return true;
  }
  const details = ownValue(error, "details");
  if (!Array.isArray(details)) return false;
  // Bounded inspection of structured SDK codes, without reading descriptions.
  for (let index = 0; index < Math.min(details.length, 20); index += 1) {
    if (known(ownValue(ownValue(details, String(index)), "issue"))) return true;
  }
  return false;
}

/** Isolate presentation callbacks; their failures must not leak or unlock work. */
function notify(callback: () => unknown): void {
  try {
    void Promise.resolve(callback()).catch(() => undefined);
  } catch {
    // No raw SDK errors, logging, storage or tracking in this bridge.
  }
}

export function setupTirzepatideLpCardFields(
  dependencies: TirzepatideLpCardFieldsDependencies,
): TirzepatideLpCardFieldsController {
  // Snapshot dependencies/selectors; no contact or shipping snapshot is accepted.
  const {
    paypal, createOrder, verify, onBusy, onDeclined, onError, onVerified,
  } = dependencies;
  const containers = Object.freeze({ ...dependencies.containers });
  const billingCountryUS = dependencies.billingCountryUS === true;
  let status: TirzepatideLpCardState["status"] = "loading";
  let busy = false;
  let rendered = false;
  let instance: TirzepatideLpCardFieldsInstance | undefined;
  let immutableOrderID: string | undefined;
  let orderCreation: Promise<string> | undefined;
  type Attempt = {
    sdkSettled: boolean;
    approvalStarted: boolean;
    outcome?: TirzepatideLpCardOutcome;
    resolve(result: TirzepatideLpCardSubmitResult): void;
  };
  let active: Attempt | undefined;

  const canSubmit = () => rendered && !busy &&
    (status === "ready" || status === "declined" || status === "error");
  const getState = (): Readonly<TirzepatideLpCardState> =>
    Object.freeze({ status, busy, canSubmit: canSubmit() });

  function finish(attempt: Attempt): void {
    // Retain the busy lock until both verification and SDK submission settle.
    if (active !== attempt || !attempt.sdkSettled || !attempt.outcome) return;
    const outcome = attempt.outcome;
    status = outcome.status;
    active = undefined;
    busy = false;
    notify(() => onBusy(false));
    if (outcome.status === "verified") {
      notify(() => onVerified(Object.freeze({ orderID: outcome.orderID })));
    } else if (outcome.status === "declined") {
      notify(() => onDeclined(TIRZEPATIDE_LP_CARD_DECLINED_MESSAGE));
    } else {
      notify(() => onError(outcome.status === "uncertain"
        ? TIRZEPATIDE_LP_CARD_UNCERTAIN_MESSAGE
        : TIRZEPATIDE_LP_CARD_ERROR_MESSAGE));
    }
    attempt.resolve(outcome);
  }

  function setOutcome(attempt: Attempt, outcome: TirzepatideLpCardOutcome): void {
    if (active !== attempt || attempt.outcome) return;
    attempt.outcome = Object.freeze(outcome);
    finish(attempt);
  }

  async function sdkCreateOrder(): Promise<string> {
    if (!active || active.outcome || active.approvalStarted) {
      throw new Error(TIRZEPATIDE_LP_CARD_ERROR_MESSAGE);
    }
    if (immutableOrderID !== undefined) return immutableOrderID;
    if (!orderCreation) {
      orderCreation = Promise.resolve().then(() => createOrder()).then(value => {
        if (typeof value !== "string" || value.length === 0 ||
            value.length > 128 || value.trim() !== value) {
          throw new Error(TIRZEPATIDE_LP_CARD_ERROR_MESSAGE);
        }
        // Never replace an existing order binding, including after a decline.
        immutableOrderID = value;
        return value;
      }).catch(() => {
        orderCreation = undefined;
        throw new Error(TIRZEPATIDE_LP_CARD_ERROR_MESSAGE);
      });
    }
    return orderCreation;
  }

  async function sdkOnApprove(data: unknown): Promise<void> {
    const attempt = active;
    if (!attempt || attempt.outcome || attempt.approvalStarted) return;
    attempt.approvalStarted = true;
    const orderID = ownValue(data, "orderID");
    if (immutableOrderID === undefined || orderID !== immutableOrderID) {
      setOutcome(attempt, { status: "uncertain" });
      return;
    }
    const reference = Object.freeze({ orderID: immutableOrderID });
    try {
      const result = await verify(reference);
      if (ownValue(result, "status") === "verified" &&
          ownValue(result, "orderID") === reference.orderID) {
        setOutcome(attempt, { status: "verified", orderID: reference.orderID });
      } else if (ownValue(result, "status") === "declined") {
        setOutcome(attempt, { status: "declined" });
      } else {
        setOutcome(attempt, { status: "uncertain" });
      }
    } catch {
      // A capture/network failure is NOT evidence that the card was declined.
      setOutcome(attempt, { status: "uncertain" });
    }
  }

  function sdkOnError(error: unknown): void {
    const attempt = active;
    if (!attempt || attempt.outcome) return;
    // Once approval starts, only authoritative verification decides the outcome.
    if (attempt.approvalStarted) return;
    setOutcome(attempt, { status: isTirzepatideLpCardDecline(error) ? "declined" : "error" });
  }

  function submit(): Promise<TirzepatideLpCardSubmitResult> {
    if (!canSubmit() || !instance) {
      const reason = busy ? "busy" : status === "loading" ? "not-ready"
        : status === "verified" ? "verified" : status === "uncertain" ? "uncertain"
        : status === "unavailable" ? "unavailable" : "error";
      return Promise.resolve(Object.freeze({ status: "blocked", reason }));
    }
    let resolve!: Attempt["resolve"];
    const completion = new Promise<TirzepatideLpCardSubmitResult>(done => { resolve = done; });
    const attempt: Attempt = { sdkSettled: false, approvalStarted: false, resolve };
    active = attempt;
    busy = true; // Acquired synchronously: rapid clicks/Enter cannot submit twice.
    status = "processing";
    notify(() => onBusy(true));
    const fields = instance;
    void Promise.resolve().then(() => billingCountryUS
      ? fields.submit({ billingAddress: { countryCode: "US" } })
      : fields.submit()).then(() => {
        attempt.sdkSettled = true;
        if (!attempt.outcome && !attempt.approvalStarted) {
          // SDK promise resolution alone must never mean payment success.
          setOutcome(attempt, { status: "uncertain" });
        }
        finish(attempt);
      }, error => {
        attempt.sdkSettled = true;
        sdkOnError(error);
        finish(attempt);
      });
    return completion;
  }

  const ready: Promise<TirzepatideLpCardReadyResult> = Promise.resolve().then(async () => {
    try {
      const selectors = [containers.number, containers.expiry, containers.cvc];
      if (selectors.some(selector => typeof selector !== "string" || !selector.trim()) ||
          new Set(selectors).size !== 3 || typeof paypal?.CardFields !== "function") {
        throw new Error(TIRZEPATIDE_LP_CARD_UNAVAILABLE_MESSAGE);
      }
      instance = paypal.CardFields({
        createOrder: sdkCreateOrder,
        onApprove: sdkOnApprove,
        onError: sdkOnError,
        style: {
          input: { ...TIRZEPATIDE_LP_CARD_STYLE.input },
          ":focus": { ...TIRZEPATIDE_LP_CARD_STYLE[":focus"] },
          ".invalid": { ...TIRZEPATIDE_LP_CARD_STYLE[".invalid"] },
        },
        inputEvents: { onInputSubmitRequest: () => { void submit(); } },
      });
      if (!instance.isEligible()) {
        status = "unavailable";
        notify(() => onError(TIRZEPATIDE_LP_CARD_UNAVAILABLE_MESSAGE));
        return Object.freeze({ status: "unavailable" as const });
      }
      // Parent supplies selectors only. No DOM lookup, .value, or manual iframe.
      await Promise.all([
        instance.NumberField({ placeholder: "Card number" }).render(containers.number),
        instance.ExpiryField({ placeholder: "MM / YY" }).render(containers.expiry),
        instance.CVVField({ placeholder: "Security code" }).render(containers.cvc),
      ]);
      rendered = true;
      status = "ready";
      return Object.freeze({ status: "ready" as const });
    } catch {
      status = "error";
      notify(() => onError(TIRZEPATIDE_LP_CARD_UNAVAILABLE_MESSAGE));
      return Object.freeze({ status: "error" as const });
    }
  });
  function resetDeclinedOrder(): boolean {
    if (busy || active || status !== "declined") return false;
    immutableOrderID = undefined;
    orderCreation = undefined;
    status = "ready";
    return true;
  }
  return Object.freeze({ ready, submit, getState, resetDeclinedOrder });
}
