import { createHash, randomBytes, randomUUID, timingSafeEqual } from "node:crypto";
import { createNetvalveFieldsDiagnostic, type NetvalveFieldsDiagnostic } from "./tirzepatideLpNetvalveDiagnostics";
import { TIRZEPATIDE_LP_NETVALVE_ENVIRONMENTS, selectTirzepatideLpNetvalveMode,
  type TirzepatideLpNetvalveMode } from "../shared/tirzepatideLpNetvalveEnvironments";
import {
  TirzepatideLpPaymentError, TIRZEPATIDE_LP_MEDICATION_CENTS,
  type TirzepatideLpPaymentDependencies, type TirzepatideLpPaymentRecord,
  type TirzepatideLpPaymentService, type TirzepatideLpPaymentErrorCode,
  type TirzepatideLpSnapshot, type TirzepatideLpJson, type TirzepatideLpValidatedInput,
  type TirzepatideLpCaptureInput, type TirzepatideLpReceipt, type TirzepatideLpLockedRecord,
  type TirzepatideLpShippingReference, type TirzepatideLpVerifiedPayment,
} from "./tirzepatideLpPayment";

/** Documentation reviewed 2026-12-08. The OpenAPI source resolves conflicting guide examples:
 * https://docs.netvalve.com/download/openapi.json
 * GET /hpf/initializeSession -> HostedPaymentFieldsResponseDTO
 * POST /sale -> AuthAndSaleTransactionResponseDTO; HPF uses paymentToken, never card data.
 * GET /inquiry?transactionId= -> InquiryTransactionResponseDTO (site, status, amount, native ID)
 * GET /order?transactionId= -> OrderOutputDTO (clientOrderId, transactions[].transactionId)
 * https://docs.netvalve.com/guides/reference/errorcodes defines definitive decline code ranges.
 * No documented replay/idempotency guarantee is assumed. One durable Sale attempt, ever.
 */
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const CAPABILITY = /^[A-Za-z0-9_-]{43}$/;
const ORDER = /^NV[A-F0-9]{32}$/;
const SITE = /^[A-Za-z0-9_-]{1,100}$/;
const TIMEOUT_MS = 4_000;
const MAX_CENTS = 999_999_999;
const MAX_JSON = 256_000;
function fail(code: TirzepatideLpPaymentErrorCode): never { throw new TirzepatideLpPaymentError(code); }
const money = (c: number) => `${Math.floor(c / 100)}.${String(c % 100).padStart(2, "0")}`;
const recordObject = (v: unknown): Record<string, unknown> => {
  if (!v || typeof v !== "object" || Array.isArray(v)) fail("payment_binding_rejected");
  return v as Record<string, unknown>;
};

export type TirzepatideLpNetvalveConfig = {
  mode: TirzepatideLpNetvalveMode; apiKey: string; clientId: string; siteId: string;
};
/** Read only the selected dedicated triplet, lazily; never shared payment configuration or fallback.
 * An explicit saved-order mode is for read-only reconciliation, never selection of a Sale mode. */
export function getTirzepatideLpNetvalveConfig(savedOrderMode?: TirzepatideLpNetvalveConfig["mode"]): TirzepatideLpNetvalveConfig {
  let mode: TirzepatideLpNetvalveMode;
  try { mode = selectTirzepatideLpNetvalveMode(savedOrderMode === undefined ? process.env.TIRZ_LP_NETVALVE_MODE : savedOrderMode); }
  catch { return fail("not_configured"); }
  return checkedConfig(mode === "live"
    ? { mode, apiKey: process.env.TIRZ_LP_NETVALVE_LIVE_API_KEY ?? "",
      clientId: process.env.TIRZ_LP_NETVALVE_LIVE_CLIENT_ID ?? "", siteId: process.env.TIRZ_LP_NETVALVE_LIVE_SITE_ID ?? "" }
    : { mode, apiKey: process.env.TIRZ_LP_NETVALVE_SANDBOX_API_KEY ?? "",
      clientId: process.env.TIRZ_LP_NETVALVE_SANDBOX_CLIENT_ID ?? "", siteId: process.env.TIRZ_LP_NETVALVE_SANDBOX_SITE_ID ?? "" });
}
function checkedConfig(c: TirzepatideLpNetvalveConfig): TirzepatideLpNetvalveConfig {
  if (!c || (c.mode !== "sandbox" && c.mode !== "live") || ![c.apiKey, c.clientId].every(v => typeof v === "string" && v.length > 0
    && v.length <= 8192 && v.trim() === v && !/[\r\n]/.test(v)) || typeof c.siteId !== "string" || !SITE.test(c.siteId)) fail("not_configured");
  return Object.freeze({ mode: c.mode, apiKey: c.apiKey, clientId: c.clientId, siteId: c.siteId });
}
export type TirzepatideLpNetvalveFields = {
  provider: "netvalve"; mode: TirzepatideLpNetvalveConfig["mode"]; scriptSrc: string; integrity: string; paymentToken: string;
};
type TransportDependencies = {
  config?: (savedOrderMode?: TirzepatideLpNetvalveConfig["mode"]) => TirzepatideLpNetvalveConfig | Promise<TirzepatideLpNetvalveConfig>;
  fetch?: typeof globalThis.fetch;
  providerTimeoutMs?: number;
};
export type TirzepatideLpNetvalveReconciliationReason = "sale_outcome_unknown" | "transaction_id_missing"
  | "inquiry_unavailable" | "inquiry_not_final" | "transaction_id_mismatch" | "transaction_type_mismatch"
  | "amount_mismatch" | "currency_mismatch" | "site_mismatch" | "order_binding_missing"
  | "order_binding_mismatch" | "order_transaction_mismatch" | "record_binding_mismatch";
export type TirzepatideLpNetvalveMetadata = {
  /** Immutable quote-time merchant binding; never store the API key or HPF payment token. */
  siteId: string; clientIdHash: string;
  reconciliationReason?: TirzepatideLpNetvalveReconciliationReason;
};
export type TirzepatideLpNetvalvePaymentRecord<T extends TirzepatideLpSnapshot = TirzepatideLpSnapshot> =
  TirzepatideLpPaymentRecord<T> & { netvalve?: TirzepatideLpNetvalveMetadata };
export type TirzepatideLpNetvalveDependencies<T extends TirzepatideLpSnapshot> =
  Omit<TirzepatideLpPaymentDependencies<T>, "config"> & TransportDependencies;
export type TirzepatideLpNetvalveCaptureInput = TirzepatideLpCaptureInput & { netvalvePaymentToken?: string };

function transport(deps: TransportDependencies, diagnostic?: NetvalveFieldsDiagnostic) {
  const timeout = deps.providerTimeoutMs ?? TIMEOUT_MS;
  if (!Number.isInteger(timeout) || timeout < 1 || timeout > TIMEOUT_MS) fail("invalid_input");
  const bounded = async <R>(work: (signal: AbortSignal) => Promise<R>, code: TirzepatideLpPaymentErrorCode): Promise<R> => {
    const controller = new AbortController(); let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      return await Promise.race([work(controller.signal), new Promise<never>((_, reject) => {
        timer = setTimeout(() => {
          if (diagnostic) diagnostic.deadlineFired = true;
          controller.abort(); reject(new TirzepatideLpPaymentError(code));
        }, timeout);
      })]);
    } finally { if (timer) clearTimeout(timer); }
  };
  const config = async (savedOrderMode?: TirzepatideLpNetvalveConfig["mode"]) => {
    try {
      const c = checkedConfig(await bounded(async () => (deps.config ?? getTirzepatideLpNetvalveConfig)(savedOrderMode), "not_configured"));
      if (savedOrderMode !== undefined && c.mode !== savedOrderMode) fail("not_configured");
      return c;
    }
    catch { return fail("not_configured"); }
  };
  const request = async (c: TirzepatideLpNetvalveConfig, path: string, body?: object): Promise<unknown> => {
    try {
      return await bounded(async signal => {
        if (diagnostic) diagnostic.phase = "fetch";
        const response = await (deps.fetch ?? globalThis.fetch)(`${TIRZEPATIDE_LP_NETVALVE_ENVIRONMENTS[c.mode].apiOrigin}${path}`, {
          method: body ? "POST" : "GET", redirect: "error", signal,
          headers: { "netvalve-api-key": c.apiKey, "netvalve-client-id": c.clientId,
            Accept: "application/json", ...(body ? { "Content-Type": "application/json" } : {}) },
          ...(body ? { body: JSON.stringify(body) } : {}),
        });
        // HTTP errors are uncertain, not a definitive issuer decline. Never return provider bodies.
        if (diagnostic) diagnostic.httpStatus = response.status;
        if (!response.ok) {
          if (diagnostic) diagnostic.outcome = "http_error";
          fail("provider_unavailable");
        }
        if (diagnostic) diagnostic.phase = "body";
        const text = await response.text();
        if (Buffer.byteLength(text) > MAX_JSON) {
          if (diagnostic) diagnostic.outcome = "body_too_large";
          fail("provider_unavailable");
        }
        if (diagnostic) diagnostic.phase = "json";
        try { return JSON.parse(text) as unknown; }
        catch (e) { if (diagnostic) diagnostic.outcome = "json_invalid"; throw e; }
      }, "provider_unavailable");
    } catch (e) { if (e instanceof TirzepatideLpPaymentError) throw e; return fail("provider_unavailable"); }
  };
  return { bounded, config, request };
}
function validIntegrity(v: unknown): v is string {
  if (typeof v !== "string") return false;
  const match = /^(sha256|sha384|sha512)-([A-Za-z0-9+/]+={0,2})$/.exec(v);
  if (!match) return false;
  const bytes = Buffer.from(match[2], "base64");
  return bytes.length === ({ sha256: 32, sha384: 48, sha512: 64 } as const)[match[1] as "sha256" | "sha384" | "sha512"]
    && bytes.toString("base64") === match[2];
}
/** Backend-only initialization; return neither credential, response text, nor standalone jwtToken. */
export async function initializeTirzepatideLpNetvalveFields(deps: TransportDependencies = {}): Promise<TirzepatideLpNetvalveFields> {
  const diagnostic = createNetvalveFieldsDiagnostic(deps.providerTimeoutMs ?? TIMEOUT_MS);
  try {
    const api = transport(deps, diagnostic), c = await api.config();
    const sdkOrigin = TIRZEPATIDE_LP_NETVALVE_ENVIRONMENTS[c.mode].sdkOrigin;
    const response = await api.request(c, "/hpf/initializeSession");
    diagnostic.phase = "validate";
    const raw = recordObject(response);
    if (raw.responseCode !== "GTW_1003" || typeof raw.netvalveScriptSrc !== "string" || raw.netvalveScriptSrc.length > 8192
      || typeof raw.paymentToken !== "string" || !UUID.test(raw.paymentToken) || !validIntegrity(raw.integrity)) fail("payment_binding_rejected");
    let src: URL;
    try { src = new URL(raw.netvalveScriptSrc); } catch { return fail("payment_binding_rejected"); }
    if (src.origin !== sdkOrigin || src.username || src.password || src.hash
      || !/^\/sdk\/index\.[A-Za-z0-9_-]+\.js$/.test(src.pathname)
      || src.searchParams.get("paymentToken") !== raw.paymentToken
      || Array.from(src.searchParams.keys()).some(key => !["version", "correlationId", "paymentToken", "jwtToken"].includes(key))
      || Array.from(src.searchParams.keys()).some(key => src.searchParams.getAll(key).length !== 1)) fail("payment_binding_rejected");
    diagnostic.finish(true);
    return { provider: "netvalve", mode: c.mode, scriptSrc: src.href, integrity: raw.integrity, paymentToken: raw.paymentToken };
  } catch (e) { diagnostic.finish(); throw e; }
}

const forbidden = new Set([
  "amount", "amountcents", "currency", "currencycode", "total", "totalcents", "price", "pricecents", "medicationcents", "shippingcents", "shippingfee",
  "card", "creditcard", "debitcard", "carddata", "carddetails", "cardnumber", "creditcardnumber", "pan", "cvv", "cvc", "cardcvv", "cardcvc", "securitycode", "cardsecuritycode",
  "expiry", "expirationdate", "expirymonth", "expiryyear", "cardexpiry", "cardexpiration", "cardexpiremonth", "cardexpireyear", "cardholdername", "billingzip", "paymentsource", "paymenttoken", "netvalvepaymenttoken",
]);
function strictJson(v: unknown, depth = 0, seen = new Set<object>()): asserts v is TirzepatideLpJson {
  if (depth > 24) fail("invalid_input");
  if (v === null || typeof v === "string" || typeof v === "boolean" || (typeof v === "number" && Number.isFinite(v))) return;
  if (!v || typeof v !== "object" || seen.has(v)) fail("invalid_input");
  if (!Array.isArray(v) && Object.getPrototypeOf(v) !== Object.prototype && Object.getPrototypeOf(v) !== null) fail("invalid_input");
  seen.add(v);
  for (const key of Reflect.ownKeys(v)) {
    if (Array.isArray(v) && key === "length") continue;
    if (typeof key !== "string" || ["__proto__", "constructor", "prototype"].includes(key)) fail("invalid_input");
    const d = Object.getOwnPropertyDescriptor(v, key)!;
    if (!d.enumerable || !Object.hasOwn(d, "value") || forbidden.has(key.toLowerCase().replace(/[^a-z0-9]/g, ""))) fail("invalid_input");
    strictJson(d.value, depth + 1, seen);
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
  strictJson(v); const o = recordObject(v);
  if (Object.keys(o).some(k => !["clientCheckoutUUID", "plan", "snapshot", "is_test", "demo_mode"].includes(k))
    || typeof o.clientCheckoutUUID !== "string" || !UUID.test(o.clientCheckoutUUID) || !["monthly", "quarter"].includes(String(o.plan))
    || typeof o.is_test !== "boolean" || (o.demo_mode !== undefined && typeof o.demo_mode !== "boolean")
    || !o.snapshot || typeof o.snapshot !== "object" || Array.isArray(o.snapshot)) fail("invalid_input");
}
const clientHash = (c: TirzepatideLpNetvalveConfig) => createHash("sha256").update(c.clientId).digest("hex");
const clientOrderId = (id: string) => `NV${id.replace(/-/g, "").toUpperCase()}`;
function nativeId(v: unknown): string | undefined {
  if (typeof v === "number" && Number.isSafeInteger(v) && v > 0) return String(v);
  // Exact decimal strings preserve native int64 IDs that must not be rounded in JavaScript.
  if (typeof v === "string" && /^[1-9][0-9]{0,18}$/.test(v) && BigInt(v) <= BigInt("9223372036854775807")) return v;
}
function equalAmount(v: unknown, cents: number): boolean {
  if (typeof v === "number") return Number.isFinite(v) && v === cents / 100;
  return typeof v === "string" && /^\d+(?:\.\d{1,2})?$/.test(v) && Number(v) === cents / 100;
}
/** Defined code ranges, not English response text or an arbitrary error, establish unpaid status. */
function definiteDecline(o: Record<string, unknown>): boolean {
  return typeof o.responseCode === "string" && /^(?:BNK|GTW|3DS|FRD)_[23]\d{3}$/.test(o.responseCode)
    && typeof o.responseCodeType === "string" && ["DECLINED", "SOFT_DECLINE", "HARD_DECLINE", "SOFT DECLINE", "HARD DECLINE"].includes(o.responseCodeType);
}
/** Only minimal allowlisted contact data is sent. Clinical snapshot and shipping routing never leave this service. */
function contact(snapshot: TirzepatideLpSnapshot): Record<string, string> {
  const fields: [string, string, number][] = [["first_name", "customerFirstName", 128], ["last_name", "customerLastName", 128],
    ["email", "customerEmail", 128], ["phone", "customerPhone", 20]];
  const result: Record<string, string> = {};
  for (const [source, target, max] of fields) {
    const value = snapshot[source];
    if (typeof value === "string" && value && value.length <= max && !/[\r\n]/.test(value)) result[target] = value;
  }
  return result;
}

/** No singleton, routes, real store, delivery, or shared configuration. */
export function createTirzepatideLpNetvalvePaymentService<T extends TirzepatideLpSnapshot>(
  deps: TirzepatideLpNetvalveDependencies<T>,
): TirzepatideLpPaymentService {
  type PaymentRecord = TirzepatideLpNetvalvePaymentRecord<T>;
  type Locked = TirzepatideLpLockedRecord<TirzepatideLpPaymentRecord<T>>;
  const api = transport(deps), clock = deps.now ?? Date.now;
  const lockedWork = async <R>(key: string, work: (locked: Locked) => Promise<R>): Promise<R> => {
    try { return await deps.store.withRecord(key, work); }
    catch (e) { if (e instanceof TirzepatideLpPaymentError) throw e; return fail("storage_unavailable"); }
  };
  const receipt = (r: PaymentRecord): TirzepatideLpReceipt => ({ provider: "netvalve", internalOrderUUID: r.internalOrderUUID,
    paypalOrderId: r.paypalOrderId!, captureId: r.verifiedPayment?.captureId ?? null, amount: money(r.totalCents), shipping_fee: money(r.shippingCents),
    mode: r.mode, is_test: r.mode === "sandbox" || r.is_test || r.demo_mode, status: r.verifiedPayment ? "COMPLETED" : "PENDING" });
  const reason = async (r: PaymentRecord, locked: Locked, why: TirzepatideLpNetvalveReconciliationReason, block = false) => {
    r.netvalve!.reconciliationReason = why;
    if (block) r.state = "blocked";
    await locked.save(r);
  };
  const rejectBinding = async (r: PaymentRecord, locked: Locked, why: TirzepatideLpNetvalveReconciliationReason): Promise<never> => {
    await reason(r, locked, why, true); return fail("payment_binding_rejected");
  };
  const recordBinding = (r: PaymentRecord) => {
    if (r.provider !== "netvalve" || (r.mode !== "sandbox" && r.mode !== "live") || typeof r.is_test !== "boolean"
      || typeof r.demo_mode !== "boolean" || ((r.mode === "sandbox" || r.demo_mode) && !r.is_test) || !r.netvalve || !SITE.test(r.netvalve.siteId)
      || !/^[0-9a-f]{64}$/.test(r.netvalve.clientIdHash) || !UUID.test(r.internalOrderUUID)
      || r.paypalOrderId !== clientOrderId(r.internalOrderUUID) || !Number.isSafeInteger(r.shippingCents) || r.shippingCents < 0
      || !["monthly", "quarter"].includes(r.plan) || r.medicationCents !== TIRZEPATIDE_LP_MEDICATION_CENTS[r.plan]
      || r.totalCents !== r.medicationCents + r.shippingCents || r.totalCents > MAX_CENTS
      || !Number.isInteger(r.captureAttempts) || r.captureAttempts < 0 || r.captureAttempts > 1) fail("payment_binding_rejected");
    if (r.verifiedPayment && (r.verifiedPayment.provider !== "netvalve" || r.verifiedPayment.mode !== r.mode
      || r.verifiedPayment.is_test !== (r.mode === "sandbox" || r.is_test || r.demo_mode)
      || r.verifiedPayment.internalOrderUUID !== r.internalOrderUUID || r.verifiedPayment.paypalOrderId !== r.paypalOrderId
      || r.verifiedPayment.currency !== "USD" || r.verifiedPayment.amount !== money(r.totalCents)
      || r.verifiedPayment.shipping_fee !== money(r.shippingCents) || r.verifiedPayment.status !== "COMPLETED"
      || r.verifiedPayment.captureId !== r.netvalveTransactionId || !nativeId(r.verifiedPayment.captureId))) fail("payment_binding_rejected");
  };
  const reconcile = async (r: PaymentRecord, locked: Locked, c: TirzepatideLpNetvalveConfig) => {
    const id = nativeId(r.netvalveTransactionId);
    if (!id) { await reason(r, locked, "transaction_id_missing"); return; }
    let inquiry: Record<string, unknown>, order: Record<string, unknown>;
    try {
      inquiry = recordObject(await api.request(c, `/inquiry?transactionId=${encodeURIComponent(id)}`));
      order = recordObject(await api.request(c, `/order?transactionId=${encodeURIComponent(id)}&collectBillingInfo=false&collectShippingInfo=false`));
    } catch { await reason(r, locked, "inquiry_unavailable"); return; }
    if (nativeId(inquiry.transactionID) !== id) return rejectBinding(r, locked, "transaction_id_mismatch");
    if (inquiry.siteId !== r.netvalve!.siteId) return rejectBinding(r, locked, "site_mismatch");
    if (Object.hasOwn(inquiry, "transactionType") && inquiry.transactionType !== "SALE" && inquiry.transactionType !== "CAPTURE")
      return rejectBinding(r, locked, "transaction_type_mismatch");
    if (inquiry.currency !== "USD") return rejectBinding(r, locked, "currency_mismatch");
    if (!equalAmount(inquiry.amount, r.totalCents)) return rejectBinding(r, locked, "amount_mismatch");
    if (order.clientOrderId === undefined) return rejectBinding(r, locked, "order_binding_missing");
    if (order.clientOrderId !== r.paypalOrderId) return rejectBinding(r, locked, "order_binding_mismatch");
    if (order.currency !== "USD" || !equalAmount(order.orderAmount, r.totalCents)) return rejectBinding(r, locked, "amount_mismatch");
    if (!Array.isArray(order.transactions)) return rejectBinding(r, locked, "order_transaction_mismatch");
    const linked = order.transactions.filter(v => v && typeof v === "object" && nativeId((v as {transactionId?: unknown}).transactionId) === id);
    if (linked.length !== 1) return rejectBinding(r, locked, "order_transaction_mismatch");
    const transaction = recordObject(linked[0]);
    // Sandbox inquiry may omit its optional type. The uniquely linked native transaction supplies it;
    // any type present on either read envelope must agree, never override the linked transaction.
    if ((transaction.transactionType !== "SALE" && transaction.transactionType !== "CAPTURE")
      || transaction.currency !== "USD" || !equalAmount(transaction.amount, r.totalCents))
      return rejectBinding(r, locked, "order_transaction_mismatch");
    if ((Object.hasOwn(inquiry, "transactionType") && inquiry.transactionType !== transaction.transactionType)
      || (Object.hasOwn(order, "transactionType") && order.transactionType !== transaction.transactionType))
      return rejectBinding(r, locked, "transaction_type_mismatch");
    if (definiteDecline(inquiry) && transaction.status === "DECLINED") {
      r.state = "declined"; r.netvalve!.reconciliationReason = undefined; await locked.save(r); return fail("declined");
    }
    // InquiryTransactionResponseDTO documents SUCCESS; guide examples use APPROVED.
    // Observed Sold is accepted only for SALE with its own exact approval, plus successful inquiry.
    const finalTransaction = transaction.status === "APPROVED" || (transaction.status === "Sold"
      && transaction.transactionType === "SALE" && transaction.responseCode === "GTW_1000" && transaction.responseCodeType === "APPROVED");
    if (!["APPROVED", "SUCCESS"].includes(String(inquiry.responseCodeType)) || inquiry.responseCode !== "GTW_1000" || !finalTransaction) {
      await reason(r, locked, "inquiry_not_final"); return;
    }
    const payment: TirzepatideLpVerifiedPayment = { provider: "netvalve", status: "COMPLETED", internalOrderUUID: r.internalOrderUUID,
      paypalOrderId: r.paypalOrderId!, captureId: id, currency: "USD", amount: money(r.totalCents), shipping_fee: money(r.shippingCents),
      mode: r.mode, is_test: r.mode === "sandbox" || r.is_test || r.demo_mode, verifiedAt: clock(), ...(r.shipping ? { shipping: r.shipping } : {}) };
    r.verifiedPayment = payment; r.state = "verified"; r.outbox = undefined; r.netvalve!.reconciliationReason = undefined;
    await locked.save(r); // Success only after atomic durable payment commit; no clinical outbox in either mode.
    try { deps.log?.("payment_verified", { amount: payment.amount, shipping_fee: payment.shipping_fee,
      mode: payment.mode, internalOrderUUID: payment.internalOrderUUID, captureId: id }); } catch { /* Never log provider bodies. */ }
  };
  const process = async (input: TirzepatideLpNetvalveCaptureInput, charge: boolean) => {
    if (!input || typeof input !== "object" || Array.isArray(input) || ![Object.prototype, null].includes(Object.getPrototypeOf(input))
      || Reflect.ownKeys(input).some(k => typeof k !== "string" || !["clientCheckoutUUID", "paymentToken", "paypalOrderId", "netvalvePaymentToken"].includes(k)
        || !Object.hasOwn(Object.getOwnPropertyDescriptor(input, k)!, "value"))
      || typeof input.clientCheckoutUUID !== "string" || !UUID.test(input.clientCheckoutUUID)
      || typeof input.paymentToken !== "string" || !CAPABILITY.test(input.paymentToken)) fail("invalid_token");
    if (typeof input.paypalOrderId !== "string" || !ORDER.test(input.paypalOrderId)) fail("payment_binding_rejected");
    if (input.netvalvePaymentToken !== undefined && (typeof input.netvalvePaymentToken !== "string" || !UUID.test(input.netvalvePaymentToken))) fail("invalid_input");
    return lockedWork(input.clientCheckoutUUID.toLowerCase(), async locked => {
      const r = await locked.read() as PaymentRecord | null;
      if (!r || !CAPABILITY.test(r.paymentToken) || !timingSafeEqual(Buffer.from(r.paymentToken), Buffer.from(input.paymentToken))) fail("invalid_token");
      if (r.paypalOrderId !== input.paypalOrderId || r.clientCheckoutUUID !== input.clientCheckoutUUID.toLowerCase()) fail("payment_binding_rejected");
      recordBinding(r);
      if (charge && r.mode === "live" && (r.is_test || r.demo_mode)) fail("mode_mismatch");
      if (r.verifiedPayment) return receipt(r); // Cached verified success needs neither credentials nor another network call.
      if (r.state === "blocked") fail("payment_binding_rejected");
      if (r.state === "declined") fail("declined");
      freeze(r.snapshot);
      if (!r.captureAttempts && !charge) return receipt(r); // Status is always read-only.
      if (!r.captureAttempts && !input.netvalvePaymentToken) fail("invalid_input");
      // Only status may resolve saved-mode credentials. Capture must use today's selected mode,
      // even when a previous Sale attempt would make it read-only. Reject before any mutation.
      const c = await api.config(charge ? undefined : r.mode);
      if (c.mode !== r.mode || c.siteId !== r.netvalve!.siteId || clientHash(c) !== r.netvalve!.clientIdHash) fail("mode_mismatch");
      // Every previously claimed attempt is read-only forever, even after restart or any elapsed time.
      if (r.captureAttempts || r.firstCaptureAttemptAt !== undefined || r.state === "capture_uncertain") {
        if (r.netvalveTransactionId) await reconcile(r, locked, c);
        return receipt(r);
      }
      if (r.state !== "ready") fail("payment_binding_rejected");
      r.captureAttempts = 1; r.firstCaptureAttemptAt = clock(); r.state = "capture_uncertain";
      r.netvalve!.reconciliationReason = "sale_outcome_unknown";
      await locked.save(r); // Durable cross-process single-attempt claim BEFORE the one and only Sale POST.
      let sale: Record<string, unknown>;
      try {
        sale = recordObject(await api.request(c, "/sale", { amount: r.totalCents / 100, currency: "USD", siteId: r.netvalve!.siteId,
          clientOrderId: r.paypalOrderId, orderDesc: "MedMethod Direct", paymentType: "CARD",
          paymentToken: input.netvalvePaymentToken!, ...contact(r.snapshot) }));
      } catch { return receipt(r); } // Timeout, lost acknowledgment, non-2xx or malformed body remains permanently uncertain.
      const id = nativeId(sale.transactionID);
      if (id) { r.netvalveTransactionId = id; await locked.save(r); } // Retain native ID before any inquiry/read.
      if (definiteDecline(sale)) {
        r.state = "declined"; r.netvalve!.reconciliationReason = undefined; await locked.save(r); return fail("declined");
      }
      if (!id) { await reason(r, locked, "transaction_id_missing"); return receipt(r); }
      // An APPROVED Sale envelope alone NEVER establishes verified payment.
      await reconcile(r, locked, c);
      return receipt(r);
    });
  };
  return {
    async create(raw) {
      let input: TirzepatideLpValidatedInput<T>;
      try {
        strictJson(raw); if (Buffer.byteLength(JSON.stringify(raw)) > MAX_JSON) fail("invalid_input");
        input = await deps.validate(raw); validateEnvelope(input);
        if (Buffer.byteLength(JSON.stringify(input)) > MAX_JSON) fail("invalid_input");
        input = freeze(structuredClone(input));
      } catch { return fail("invalid_input"); }
      const fingerprint = createHash("sha256").update(canonical({ ...input, clientCheckoutUUID: input.clientCheckoutUUID.toLowerCase(),
        demo_mode: input.demo_mode === true })).digest("hex");
      return lockedWork(input.clientCheckoutUUID.toLowerCase(), async locked => {
        let r = await locked.read() as PaymentRecord | null;
        if (r) {
          if (r.fingerprint !== fingerprint) fail("changed_input");
          recordBinding(r);
          if (r.state === "blocked") fail("payment_binding_rejected");
        } else {
          if (!deps.quoteShipping) fail("shipping_not_configured");
          const c = await api.config(), medicationCents = TIRZEPATIDE_LP_MEDICATION_CENTS[input.plan];
          if (c.mode === "live" && (input.is_test || input.demo_mode)) fail("mode_mismatch");
          const isTest = c.mode === "sandbox" || input.is_test || input.demo_mode === true;
          let shippingCents: number, shipping: TirzepatideLpShippingReference | undefined;
          try {
            const q = await api.bounded(() => deps.quoteShipping!(freeze({ snapshot: input.snapshot, plan: input.plan, medicationCents,
              mode: c.mode, is_test: isTest })), "shipping_unavailable");
            shippingCents = q.shippingCents;
            if (!Number.isSafeInteger(shippingCents) || shippingCents < 0 || shippingCents > MAX_CENTS - medicationCents) fail("shipping_unavailable");
            if (q.shipping) {
              if (!["HoustonRx", "Promise", "West Egg"].includes(q.shipping.pharmacy_route) || !Number.isSafeInteger(q.shipping.shipments_in_plan)
                || q.shipping.shipments_in_plan < 1 || !Number.isSafeInteger(q.shipping.vials_per_shipment) || q.shipping.vials_per_shipment < 1
                || typeof q.shipping.shipping_service !== "string" || !q.shipping.shipping_service || !Number.isFinite(Date.parse(q.shipping.config_updated_at))) fail("shipping_unavailable");
              shipping = freeze(structuredClone(q.shipping));
            }
          } catch { return fail("shipping_unavailable"); }
          const internalOrderUUID = randomUUID(), at = clock();
          r = { internalOrderUUID, clientCheckoutUUID: input.clientCheckoutUUID.toLowerCase(), fingerprint, paymentToken: randomBytes(32).toString("base64url"),
            snapshot: input.snapshot, plan: input.plan, medicationCents, shippingCents, totalCents: medicationCents + shippingCents,
            ...(shipping ? { shipping } : {}), mode: c.mode, is_test: isTest, demo_mode: input.demo_mode === true, createdAt: at,
            createRequestId: randomUUID(), captureRequestId: randomUUID(), state: "ready", paypalOrderId: clientOrderId(internalOrderUUID),
            provider: "netvalve", createAttempts: 0, captureAttempts: 0, firstCreateAttemptAt: at,
            netvalve: { siteId: c.siteId, clientIdHash: clientHash(c) } };
          await locked.save(r); // Local preparation only; no provider call, card collection or charge at create.
        }
        return { internalOrderUUID: r.internalOrderUUID, paypalOrderId: r.paypalOrderId!, paymentToken: r.paymentToken,
          amount: money(r.totalCents), shipping_fee: money(r.shippingCents), mode: r.mode, is_test: r.mode === "sandbox" || r.is_test || r.demo_mode };
      });
    },
    capture: input => process(input, true),
    status: input => process(input, false),
  };
}
