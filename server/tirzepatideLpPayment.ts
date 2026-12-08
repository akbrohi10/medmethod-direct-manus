import { createHash, randomBytes, randomUUID, timingSafeEqual } from "node:crypto";
import { getIntakeTextPaymentConfig, type TextIntakePaymentConfig, type TextIntakePaymentOptions } from "./intakeTextPaymentService";
import { TIRZEPATIDE_LP_MEDICATION_CENTS } from "../shared/tirzepatideLpPlans";

export { TIRZEPATIDE_LP_MEDICATION_CENTS } from "../shared/tirzepatideLpPlans";

export type TirzepatideLpMode = "sandbox" | "live";
export type TirzepatideLpPlan = "monthly" | "quarter";
export type TirzepatideLpJson = null | boolean | number | string | readonly TirzepatideLpJson[] | TirzepatideLpSnapshot;
/** Parent validation owns the phase-1 clinical/consent schema. Only strict JSON objects are retained. */
export type TirzepatideLpSnapshot = { readonly [key: string]: TirzepatideLpJson };
export const TIRZEPATIDE_LP_IDEMPOTENCY_MS = 6 * 60 * 60_000;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const PROVIDER_ID = /^[A-Z0-9]{6,64}$/;
const CAPABILITY = /^[A-Za-z0-9_-]{43}$/;
const MAX_CENTS = 999_999_999;
const TIMEOUT_MS = 4_000;

export type TirzepatideLpValidatedInput<T extends TirzepatideLpSnapshot = TirzepatideLpSnapshot> = {
  clientCheckoutUUID: string;
  plan: TirzepatideLpPlan;
  snapshot: T;
  /** Must be classified by the parent validator, not trusted from the browser. */
  is_test: boolean;
  demo_mode?: boolean;
};
export type TirzepatideLpShippingReference = {
  pharmacy_route: "HoustonRx" | "Promise" | "West Egg";
  shipping_service: string; shipments_in_plan: number; vials_per_shipment: number; config_updated_at: string;
};
export type TirzepatideLpVerifiedPayment = {
  provider: "paypal" | "netvalve"; status: "COMPLETED"; internalOrderUUID: string;
  paypalOrderId: string; captureId: string; currency: "USD";
  amount: string; shipping_fee: string; mode: TirzepatideLpMode; is_test: boolean; verifiedAt: number;
  shipping?: TirzepatideLpShippingReference;
};
export type TirzepatideLpReceipt = {
  provider?: "paypal" | "netvalve";
  internalOrderUUID: string; paypalOrderId: string; captureId: string | null;
  amount: string; shipping_fee: string; mode: TirzepatideLpMode; is_test: boolean;
  /** Payment status only; never a fulfillment/clinical confirmation. */
  status: "COMPLETED" | "PENDING";
  /** Set only by the isolated admin walkthrough, never by the PayPal service. */
  simulated?: true;
  payment_verified?: false;
};
export type TirzepatideLpVerifiedEvent<T extends TirzepatideLpSnapshot> = {
  readonly eventId: string; readonly snapshot: T; readonly payment: Readonly<TirzepatideLpVerifiedPayment>;
};
export type TirzepatideLpOutbox = {
  eventId: string; state: "pending" | "preparation_failed"; createdAt: number;
  /** Internal only. No delivery is performed by this service. */
  payload?: TirzepatideLpSnapshot;
};
export type TirzepatideLpPaymentRecord<T extends TirzepatideLpSnapshot = TirzepatideLpSnapshot> = {
  readonly internalOrderUUID: string;
  readonly clientCheckoutUUID: string;
  readonly fingerprint: string;
  /** Missing on pre-migration records means PayPal. Never infer from global settings. */
  readonly provider?: "paypal" | "netvalve";
  /** Native NetValve transaction reference, persisted before reconciliation. */
  netvalveTransactionId?: string;
  readonly paymentToken: string;
  readonly snapshot: T;
  readonly plan: TirzepatideLpPlan;
  readonly medicationCents: number;
  readonly shippingCents: number;
  readonly totalCents: number;
  readonly shipping?: TirzepatideLpShippingReference;
  readonly mode: TirzepatideLpMode;
  readonly is_test: boolean;
  readonly demo_mode: boolean;
  readonly createdAt: number;
  readonly createRequestId: string;
  readonly captureRequestId: string;
  state: "create_uncertain" | "ready" | "capture_uncertain" | "declined" | "blocked" | "verified";
  paypalOrderId?: string;
  createAttempts: number;
  captureAttempts: number;
  firstCreateAttemptAt: number;
  firstCaptureAttemptAt?: number;
  verifiedPayment?: TirzepatideLpVerifiedPayment;
  outbox?: TirzepatideLpOutbox;
};
export type TirzepatideLpLockedRecord<R> = {
  read(): Promise<R | null>;
  /** MUST durably commit before resolving, including when the enclosing callback later throws. */
  save(record: R): Promise<void>;
};
export type TirzepatideLpPaymentStore<R = TirzepatideLpPaymentRecord> = {
  /** MUST serialize this key across processes and hold the lock until callback completion.
   * Do not implement as one rollback-on-error transaction: save commits before external POSTs.
   * Each save atomically persists the entire record, including payment and outbox together.
   * Parent must supply private/encrypted storage; this module has no production store. */
  withRecord<U>(checkoutKey: string, callback: (locked: TirzepatideLpLockedRecord<R>) => Promise<U>): Promise<U>;
};
export type TirzepatideLpShippingContext<T extends TirzepatideLpSnapshot> = {
  readonly snapshot: T; readonly plan: TirzepatideLpPlan; readonly medicationCents: number;
  readonly mode: TirzepatideLpMode; readonly is_test: boolean;
};
export type TirzepatideLpPaymentDependencies<T extends TirzepatideLpSnapshot> = {
  validate(input: unknown): Promise<TirzepatideLpValidatedInput<T>>;
  store: TirzepatideLpPaymentStore<TirzepatideLpPaymentRecord<T>>;
  /** REQUIRED for new orders. No fallback/free-shipping/test rate exists in production code. */
  quoteShipping?: (context: TirzepatideLpShippingContext<T>) => Promise<{ shippingCents: number; shipping?: TirzepatideLpShippingReference }>;
  config?: (options?: TextIntakePaymentOptions) => Promise<TextIntakePaymentConfig>;
  fetch?: typeof globalThis.fetch;
  now?: () => number;
  /** Pure, synchronous OUTBOX PREPARATION ONLY: no network, delivery, or side effects.
   * A failure is saved as preparation_failed alongside the verified payment. A separate,
   * parent-owned worker may later deliver/dedupe eventId; this module never calls Keragon. */
  onVerified?: (event: TirzepatideLpVerifiedEvent<T>) => TirzepatideLpSnapshot;
  log?: (event: "payment_verified", metadata: {
    amount: string; shipping_fee: string; mode: TirzepatideLpMode; internalOrderUUID: string; captureId: string;
  }) => void;
  /** Bounded timeout override for deterministic mock tests; maximum is 4 seconds. */
  providerTimeoutMs?: number;
};
export type TirzepatideLpCaptureInput = {
  clientCheckoutUUID: string; paymentToken: string; paypalOrderId: string;
  /** Ephemeral token from NetValve's secure fields; never a raw card value. */
  netvalvePaymentToken?: string;
};
export type TirzepatideLpCreateResult = {
  internalOrderUUID: string; paypalOrderId: string; paymentToken: string;
  amount: string; shipping_fee: string; mode: TirzepatideLpMode; is_test: boolean;
};
export type TirzepatideLpPaymentService = {
  create(input: unknown): Promise<TirzepatideLpCreateResult>;
  capture(input: TirzepatideLpCaptureInput): Promise<TirzepatideLpReceipt>;
  /** Authenticated reconciliation only. Never sends a capture POST. */
  status(input: TirzepatideLpCaptureInput): Promise<TirzepatideLpReceipt>;
};
export type TirzepatideLpPaymentErrorCode = "invalid_input" | "invalid_token" | "changed_input" | "not_configured"
  | "shipping_not_configured" | "shipping_unavailable" | "mode_mismatch" | "storage_unavailable"
  | "provider_unavailable" | "payment_binding_rejected" | "idempotency_expired" | "declined";
export class TirzepatideLpPaymentError extends Error {
  constructor(public readonly code: TirzepatideLpPaymentErrorCode) {
    super(code === "declined" ? "Your card was declined. Please check the details or try a different card."
      : "Payment confirmation is unavailable. Please retry or contact the Care Team; do not make another payment.");
    this.name = "TirzepatideLpPaymentError";
  }
}
function fail(code: TirzepatideLpPaymentErrorCode): never { throw new TirzepatideLpPaymentError(code); }
const money = (cents: number) => `${Math.floor(cents / 100)}.${String(cents % 100).padStart(2, "0")}`;
const object = (v: unknown): Record<string, unknown> => {
  if (!v || typeof v !== "object" || Array.isArray(v)) return fail("payment_binding_rejected");
  return v as Record<string, unknown>;
};
const forbidden = new Set([
  "amount", "amountcents", "currency", "currencycode", "total", "totalcents", "price", "pricecents", "medicationcents", "shippingcents", "shippingfee",
  "card", "creditcard", "debitcard", "carddata", "carddetails", "cardnumber", "creditcardnumber", "pan", "cvv", "cvc", "cardcvv", "cardcvc", "securitycode",
  "expiry", "expirationdate", "expirymonth", "expiryyear", "cardexpiry", "cardexpiration", "cardholdername", "billingzip", "paymentsource", "paymenttoken",
]);
/** Enforce bounded, plain JSON; reject payment/card input before invoking parent validation. */
function strictJson(v: unknown, depth = 0, seen = new Set<object>(), allowPaymentMetadata = false): asserts v is TirzepatideLpJson {
  if (depth > 24) fail("invalid_input");
  if (v === null || typeof v === "string" || typeof v === "boolean" || (typeof v === "number" && Number.isFinite(v))) return;
  if (!v || typeof v !== "object" || seen.has(v)) fail("invalid_input");
  if (!Array.isArray(v) && Object.getPrototypeOf(v) !== Object.prototype && Object.getPrototypeOf(v) !== null) fail("invalid_input");
  seen.add(v);
  for (const key of Reflect.ownKeys(v)) {
    if (Array.isArray(v) && key === "length") continue;
    if (typeof key !== "string" || ["__proto__", "constructor", "prototype"].includes(key)) fail("invalid_input");
    const descriptor = Object.getOwnPropertyDescriptor(v, key)!;
    if (!descriptor.enumerable || !Object.hasOwn(descriptor, "value")) fail("invalid_input");
    const normalized = key.toLowerCase().replace(/[^a-z0-9]/g, "");
    if (!allowPaymentMetadata && forbidden.has(normalized)) fail("invalid_input");
    strictJson(descriptor.value, depth + 1, seen, allowPaymentMetadata);
  }
  seen.delete(v);
}
function freeze<T>(v: T): T {
  if (v && typeof v === "object") { for (const child of Object.values(v)) freeze(child); Object.freeze(v); }
  return v;
}
function canonical(v: TirzepatideLpJson): string {
  if (v === null || typeof v !== "object") return JSON.stringify(v);
  if (Array.isArray(v)) return `[${v.map(canonical).join(",")}]`;
  const o = v as TirzepatideLpSnapshot;
  return `{${Object.keys(o).sort().map(k => `${JSON.stringify(k)}:${canonical(o[k])}`).join(",")}}`;
}
function validateEnvelope(v: unknown): asserts v is TirzepatideLpValidatedInput {
  strictJson(v);
  const input = object(v);
  if (Object.keys(input).some(k => !["clientCheckoutUUID", "plan", "snapshot", "is_test", "demo_mode"].includes(k))
    || typeof input.clientCheckoutUUID !== "string" || !UUID.test(input.clientCheckoutUUID)
    || (input.plan !== "monthly" && input.plan !== "quarter") || typeof input.is_test !== "boolean"
    || (input.demo_mode !== undefined && typeof input.demo_mode !== "boolean")
    || !input.snapshot || typeof input.snapshot !== "object" || Array.isArray(input.snapshot)) fail("invalid_input");
}
/** Isolated preparation only: no routes, settings mutations, clinical delivery, or real store. */
export function createTirzepatideLpPaymentService<T extends TirzepatideLpSnapshot>(
  deps: TirzepatideLpPaymentDependencies<T>,
): TirzepatideLpPaymentService {
  const clock = deps.now ?? Date.now;
  const http = deps.fetch ?? globalThis.fetch;
  const getConfig = deps.config ?? getIntakeTextPaymentConfig;
  const timeout = deps.providerTimeoutMs ?? TIMEOUT_MS;
  if (!Number.isInteger(timeout) || timeout < 1 || timeout > TIMEOUT_MS) fail("invalid_input");
  const bounded = async <U>(work: (signal: AbortSignal) => Promise<U>, code: TirzepatideLpPaymentErrorCode): Promise<U> => {
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      return await Promise.race([work(controller.signal), new Promise<never>((_, reject) => {
        timer = setTimeout(() => { controller.abort(); reject(new TirzepatideLpPaymentError(code)); }, timeout);
      })]);
    } finally { if (timer) clearTimeout(timer); }
  };
  const config = async (demo: boolean, expected?: TirzepatideLpMode) => {
    let c: TextIntakePaymentConfig;
    try { c = await bounded(() => demo ? getConfig({ demo_mode: true }) : getConfig(), "not_configured"); }
    catch { return fail("not_configured"); }
    if (!c || !["live", "sandbox"].includes(c.mode) || typeof c.clientId !== "string" || !c.clientId.trim()
      || typeof c.clientSecret !== "string" || !c.clientSecret.trim()) fail("not_configured");
    if ((demo && c.mode !== "sandbox") || (expected && c.mode !== expected)) fail("mode_mismatch");
    return c;
  };
  const lockedWork = async <U>(id: string, work: (locked: TirzepatideLpLockedRecord<TirzepatideLpPaymentRecord<T>>) => Promise<U>) => {
    try { return await deps.store.withRecord(id, work); }
    catch (e) { if (e instanceof TirzepatideLpPaymentError) throw e; return fail("storage_unavailable"); }
  };
  const request = async (url: string, init: RequestInit): Promise<unknown> => {
    try {
      return await bounded(async signal => {
        const response = await http(url, { ...init, signal, redirect: "error" });
        if (!response.ok) {
          // Only the documented safe decline discriminator is exposed; bodies are never logged/returned.
          if (response.status === 422 && url.endsWith("/capture")) {
            try {
              const raw = await response.json();
              if (raw && Array.isArray(raw.details) && raw.details.some((d: unknown) =>
                d && typeof d === "object" && (d as Record<string, unknown>).issue === "INSTRUMENT_DECLINED")) fail("declined");
            } catch (e) { if (e instanceof TirzepatideLpPaymentError) throw e; }
          }
          return fail("provider_unavailable");
        }
        return await response.json();
      }, "provider_unavailable");
    } catch (e) { if (e instanceof TirzepatideLpPaymentError) throw e; return fail("provider_unavailable"); }
  };
  const client = async (c: TextIntakePaymentConfig) => {
    const base = c.mode === "live" ? "https://api-m.paypal.com" : "https://api-m.sandbox.paypal.com";
    const raw = object(await request(`${base}/v1/oauth2/token`, {
      method: "POST", headers: { Authorization: `Basic ${Buffer.from(`${c.clientId}:${c.clientSecret}`).toString("base64")}`, "Content-Type": "application/x-www-form-urlencoded" },
      body: "grant_type=client_credentials",
    }));
    if (typeof raw.access_token !== "string" || !raw.access_token || raw.access_token.length > 8192) fail("provider_unavailable");
    let calls = 0;
    return async (path: string, method = "GET", body?: object, requestId?: string) => {
      if (++calls > 3) fail("provider_unavailable");
      return request(`${base}${path}`, {
        method, headers: { Authorization: `Bearer ${raw.access_token}`, "Content-Type": "application/json", Prefer: "return=representation",
          ...(requestId ? { "PayPal-Request-Id": requestId } : {}) },
        ...(body ? { body: JSON.stringify(body) } : {}),
      });
    };
  };
  const binding = (raw: unknown, r: TirzepatideLpPaymentRecord<T>, creating = false) => {
    const order = object(raw);
    if (typeof order.id !== "string" || !PROVIDER_ID.test(order.id) || (!creating && order.id !== r.paypalOrderId)
      || order.intent !== "CAPTURE" || !Array.isArray(order.purchase_units) || order.purchase_units.length !== 1
      || !["CREATED", "SAVED", "APPROVED", "PAYER_ACTION_REQUIRED", "COMPLETED", "VOIDED"].includes(String(order.status))) fail("payment_binding_rejected");
    const unit = object(order.purchase_units[0]);
    const amount = object(unit.amount);
    if (unit.custom_id !== r.internalOrderUUID || amount.currency_code !== "USD" || amount.value !== money(r.totalCents)) fail("payment_binding_rejected");
    let captures: unknown[] = [];
    if (unit.payments !== undefined) {
      const payments = object(unit.payments);
      if (payments.authorizations !== undefined && (!Array.isArray(payments.authorizations) || payments.authorizations.length)) fail("payment_binding_rejected");
      if (payments.captures !== undefined) {
        if (!Array.isArray(payments.captures) || payments.captures.length > 1) fail("payment_binding_rejected");
        captures = payments.captures;
      }
    }
    return { id: order.id, status: String(order.status), captures };
  };
  const compactCapture = (raw: unknown, r: TirzepatideLpPaymentRecord<T>) => {
    const order = object(raw);
    if (!Array.isArray(order.purchase_units) || order.purchase_units.length !== 1) return;
    const unit = object(order.purchase_units[0]);
    const missingIntent = !Object.hasOwn(order, "intent"), missingAmount = !Object.hasOwn(unit, "amount"), missingCustomId = !Object.hasOwn(unit, "custom_id");
    if (!missingIntent && !missingAmount && !missingCustomId) return;
    if (order.status !== "COMPLETED") fail("payment_binding_rejected");
    // Only documented representation omissions qualify. Present null/malformed/mismatched
    // fields, nonfinal captures, authorizations and extra units/captures never get a recovery GET.
    // Filling omissions here validates the envelope only; this response is NEVER accepted.
    const checked = binding({ ...order, ...(missingIntent ? { intent: "CAPTURE" } : {}), purchase_units: [{ ...unit,
      ...(missingAmount ? { amount: { currency_code: "USD", value: money(r.totalCents) } } : {}),
      ...(missingCustomId ? { custom_id: r.internalOrderUUID } : {}),
    }] }, r);
    if (checked.status !== "COMPLETED" || checked.captures.length !== 1) fail("payment_binding_rejected");
    const capture = object(checked.captures[0]), amount = object(capture.amount);
    if ((capture.status !== "COMPLETED" && capture.status !== "DECLINED") || capture.final_capture !== true
      || typeof capture.id !== "string" || !PROVIDER_ID.test(capture.id)
      || amount.currency_code !== "USD" || amount.value !== money(r.totalCents)
      || (capture.custom_id !== undefined && capture.custom_id !== r.internalOrderUUID)) fail("payment_binding_rejected");
    return { id: capture.id, status: String(capture.status) };
  };
  const verified = (raw: unknown, r: TirzepatideLpPaymentRecord<T>): TirzepatideLpVerifiedPayment => {
    const checked = binding(raw, r);
    if (checked.status !== "COMPLETED" || checked.captures.length !== 1) fail("payment_binding_rejected");
    const capture = object(checked.captures[0]);
    // PayPal may mark the order COMPLETED even when the single capture was DECLINED.
    if (capture.status === "DECLINED") fail("declined");
    const amount = object(capture.amount);
    if (capture.status !== "COMPLETED" || capture.final_capture !== true || typeof capture.id !== "string" || !PROVIDER_ID.test(capture.id)
      || amount.currency_code !== "USD" || amount.value !== money(r.totalCents)
      || (capture.custom_id !== undefined && capture.custom_id !== r.internalOrderUUID)) fail("payment_binding_rejected");
    return { provider: "paypal", status: "COMPLETED", internalOrderUUID: r.internalOrderUUID, paypalOrderId: checked.id,
      captureId: capture.id, currency: "USD", amount: money(r.totalCents), shipping_fee: money(r.shippingCents),
      mode: r.mode, is_test: r.is_test, verifiedAt: clock(), ...(r.shipping ? {shipping: r.shipping} : {}) };
  };
  const receipt = (r: TirzepatideLpPaymentRecord<T>): TirzepatideLpReceipt => ({
    internalOrderUUID: r.internalOrderUUID, paypalOrderId: r.paypalOrderId!, captureId: r.verifiedPayment?.captureId ?? null,
    amount: money(r.totalCents), shipping_fee: money(r.shippingCents), mode: r.mode, is_test: r.is_test,
    status: r.verifiedPayment ? "COMPLETED" : "PENDING",
  });
  const accept = async (raw: unknown, r: TirzepatideLpPaymentRecord<T>, locked: TirzepatideLpLockedRecord<TirzepatideLpPaymentRecord<T>>) => {
    if (r.verifiedPayment) return;
    const payment = verified(raw, r);
    // Sandbox/test payments can be verified for QA but never queue a patient Keragon event.
    const outbox: TirzepatideLpOutbox | undefined = payment.mode === "live" && !payment.is_test
      ? { eventId: r.internalOrderUUID, state: "pending", createdAt: clock() } : undefined;
    if (outbox && deps.onVerified) {
      try {
        const payload = deps.onVerified(freeze({ eventId: outbox.eventId, snapshot: structuredClone(r.snapshot), payment: { ...payment } }));
        // Preparation is synchronous strict JSON, never a delivery Promise.
        strictJson(payload, 0, new Set(), true);
        if (!payload || typeof payload !== "object" || Array.isArray(payload)) throw new Error();
        if (Buffer.byteLength(JSON.stringify(payload)) > 256_000) throw new Error();
        outbox.payload = structuredClone(payload);
      } catch { outbox.state = "preparation_failed"; }
    }
    r.verifiedPayment = payment; r.state = "verified"; r.outbox = outbox;
    await locked.save(r); // Atomic payment + outbox commit. Never claim success before this returns.
    try { deps.log?.("payment_verified", { amount: payment.amount, shipping_fee: payment.shipping_fee, mode: payment.mode,
      internalOrderUUID: payment.internalOrderUUID, captureId: payment.captureId }); } catch { /* Safe logging cannot undo payment. */ }
  };
  const reconcile = async (api: Awaited<ReturnType<typeof client>>, r: TirzepatideLpPaymentRecord<T>, locked: TirzepatideLpLockedRecord<TirzepatideLpPaymentRecord<T>>,
    expectedCapture?: { id: string; status: string }) => {
    const raw = await api(`/v2/checkout/orders/${r.paypalOrderId}`);
    try {
      const checked = binding(raw, r);
      if (expectedCapture) {
        if (checked.status !== "COMPLETED" || checked.captures.length !== 1) fail("payment_binding_rejected");
        const capture = object(checked.captures[0]), amount = object(capture.amount);
        if (capture.id !== expectedCapture.id || capture.status !== expectedCapture.status || capture.final_capture !== true
          || amount.currency_code !== "USD" || amount.value !== money(r.totalCents)
          || (capture.custom_id !== undefined && capture.custom_id !== r.internalOrderUUID)) fail("payment_binding_rejected");
      }
      if (checked.status === "COMPLETED") await accept(raw, r, locked);
      else if (checked.captures.length || checked.status === "VOIDED") { r.state = "blocked"; await locked.save(r); }
      return checked;
    } catch (e) {
      if (e instanceof TirzepatideLpPaymentError && e.code === "payment_binding_rejected") { r.state = "blocked"; await locked.save(r); }
      if (e instanceof TirzepatideLpPaymentError && e.code === "declined") { r.state = "declined"; await locked.save(r); }
      throw e;
    }
  };
  const insideWindow = (at: number) => { const elapsed = clock() - at; if (elapsed < 0 || elapsed >= TIRZEPATIDE_LP_IDEMPOTENCY_MS) fail("idempotency_expired"); };
  const process = async (input: TirzepatideLpCaptureInput, charge: boolean) => {
    if (!input || typeof input !== "object" || Array.isArray(input)
      || Object.keys(input).some(k => !["clientCheckoutUUID", "paymentToken", "paypalOrderId"].includes(k))
      || typeof input.clientCheckoutUUID !== "string" || !UUID.test(input.clientCheckoutUUID)
      || typeof input.paymentToken !== "string" || !CAPABILITY.test(input.paymentToken)) fail("invalid_token");
    if (typeof input.paypalOrderId !== "string" || !PROVIDER_ID.test(input.paypalOrderId)) fail("payment_binding_rejected");
    return lockedWork(input.clientCheckoutUUID.toLowerCase(), async locked => {
      const r = await locked.read();
      if (!r || !CAPABILITY.test(r.paymentToken) || !timingSafeEqual(Buffer.from(r.paymentToken), Buffer.from(input.paymentToken))) fail("invalid_token");
      if (input.paypalOrderId !== r.paypalOrderId) fail("payment_binding_rejected");
      if (r.demo_mode && r.mode !== "sandbox") fail("mode_mismatch");
      if (r.verifiedPayment) return receipt(r); // Never repeat config, OAuth, or capture for already verified records.
      freeze(r.snapshot);
      const api = await client(await config(r.demo_mode, r.mode));
      const checked = await reconcile(api, r, locked); // GET first, including after timeouts/restarts.
      if (r.verifiedPayment) return receipt(r);
      if (r.state === "blocked") fail("payment_binding_rejected");
      if (r.state === "declined") fail("declined");
      if (!charge || checked.status !== "APPROVED") return receipt(r);
      if (r.firstCaptureAttemptAt !== undefined) insideWindow(r.firstCaptureAttemptAt);
      r.firstCaptureAttemptAt ??= clock(); r.captureAttempts++; r.state = "capture_uncertain";
      await locked.save(r); // Durable claim + SAME captureRequestId before every capture POST.
      let raw: unknown;
      try { raw = await api(`/v2/checkout/orders/${r.paypalOrderId}/capture`, "POST", {}, r.captureRequestId); }
      catch (e) {
        if (!(e instanceof TirzepatideLpPaymentError)) throw e;
        // Lost response/non-2xx is not proof of nonpayment. Reconcile before returning or any future replay.
        await reconcile(api, r, locked);
        if (r.verifiedPayment) return receipt(r);
        if ((r.state as TirzepatideLpPaymentRecord<T>["state"]) === "blocked") fail("payment_binding_rejected");
        if (e.code === "declined") { r.state = "declined"; await locked.save(r); throw e; }
        return receipt(r); // Still uncertain: only a later verified GET + same in-window key can replay.
      }
      try {
        const compact = compactCapture(raw, r);
        if (compact) await reconcile(api, r, locked, compact);
        else await accept(raw, r, locked);
      }
      catch (e) {
        if (e instanceof TirzepatideLpPaymentError && e.code === "payment_binding_rejected") { r.state = "blocked"; await locked.save(r); }
        if (e instanceof TirzepatideLpPaymentError && e.code === "declined") { r.state = "declined"; await locked.save(r); }
        throw e;
      }
      return receipt(r);
    });
  };
  return {
    async create(raw) {
      let input: TirzepatideLpValidatedInput<T>;
      try {
        strictJson(raw);
        if (Buffer.byteLength(JSON.stringify(raw)) > 256_000) fail("invalid_input");
        input = await deps.validate(raw);
        validateEnvelope(input);
        if (Buffer.byteLength(JSON.stringify(input)) > 256_000) fail("invalid_input");
        input = freeze(structuredClone(input));
      } catch { return fail("invalid_input"); }
      const fingerprint = createHash("sha256").update(canonical({ ...input, clientCheckoutUUID: input.clientCheckoutUUID.toLowerCase(), demo_mode: input.demo_mode === true })).digest("hex");
      return lockedWork(input.clientCheckoutUUID.toLowerCase(), async locked => {
        let r = await locked.read();
        if (r && r.fingerprint !== fingerprint) fail("changed_input");
        if (r?.state === "blocked") fail("payment_binding_rejected");
        if (!r?.paypalOrderId) {
          if (!deps.quoteShipping) fail("shipping_not_configured");
          const c = await config(input.demo_mode === true, r?.mode);
          if (!r) {
            const medicationCents = TIRZEPATIDE_LP_MEDICATION_CENTS[input.plan];
            let shippingCents: number;
            let shipping: TirzepatideLpShippingReference | undefined;
            try {
              const quote = await bounded(() => deps.quoteShipping!(freeze({ snapshot: input.snapshot, plan: input.plan, medicationCents,
                mode: c.mode, is_test: c.mode === "sandbox" || input.is_test })), "shipping_unavailable");
              shippingCents = quote.shippingCents;
              if (!Number.isSafeInteger(shippingCents) || shippingCents < 0 || shippingCents > MAX_CENTS - medicationCents) fail("shipping_unavailable");
              if (quote.shipping) {
                if (!["HoustonRx", "Promise", "West Egg"].includes(quote.shipping.pharmacy_route)
                  || !Number.isSafeInteger(quote.shipping.shipments_in_plan) || quote.shipping.shipments_in_plan < 1
                  || !Number.isSafeInteger(quote.shipping.vials_per_shipment) || quote.shipping.vials_per_shipment < 1
                  || typeof quote.shipping.shipping_service !== "string" || !quote.shipping.shipping_service
                  || !Number.isFinite(Date.parse(quote.shipping.config_updated_at))) fail("shipping_unavailable");
                shipping = freeze(structuredClone(quote.shipping));
              }
            } catch { return fail("shipping_unavailable"); }
            const at = clock();
            r = { internalOrderUUID: randomUUID(), clientCheckoutUUID: input.clientCheckoutUUID.toLowerCase(), fingerprint,
              paymentToken: randomBytes(32).toString("base64url"), snapshot: input.snapshot, plan: input.plan,
              medicationCents, shippingCents, totalCents: medicationCents + shippingCents, mode: c.mode, ...(shipping ? {shipping} : {}),
              is_test: c.mode === "sandbox" || input.is_test, demo_mode: input.demo_mode === true, createdAt: at,
              createRequestId: randomUUID(), captureRequestId: randomUUID(), state: "create_uncertain", createAttempts: 0, captureAttempts: 0, firstCreateAttemptAt: at };
          }
          insideWindow(r.firstCreateAttemptAt);
          r.createAttempts++; r.state = "create_uncertain";
          await locked.save(r); // Persist snapshot, immutable quote, capability and intent BEFORE even OAuth POST.
          const api = await client(c);
          const response = await api("/v2/checkout/orders", "POST", {
            intent: "CAPTURE", purchase_units: [{ custom_id: r.internalOrderUUID, description: "MedMethod Direct",
              amount: { currency_code: "USD", value: money(r.totalCents) } }],
          }, r.createRequestId);
          try {
            const checked = binding(response, r, true);
            r.paypalOrderId = checked.id;
            if (checked.status === "COMPLETED") await accept(response, r, locked);
            else { r.state = checked.captures.length || checked.status === "VOIDED" ? "blocked" : "ready"; await locked.save(r); }
            if (r.state === "blocked") fail("payment_binding_rejected");
          } catch (e) {
            if (e instanceof TirzepatideLpPaymentError && e.code === "payment_binding_rejected") { r.state = "blocked"; await locked.save(r); }
            if (e instanceof TirzepatideLpPaymentError && e.code === "declined") { r.state = "declined"; await locked.save(r); }
            throw e;
          }
        }
        return { internalOrderUUID: r.internalOrderUUID, paypalOrderId: r.paypalOrderId!, paymentToken: r.paymentToken,
          amount: money(r.totalCents), shipping_fee: money(r.shippingCents), mode: r.mode, is_test: r.is_test };
      });
    },
    capture: input => process(input, true),
    status: input => process(input, false),
  };
}
