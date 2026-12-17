import { createHash, randomUUID, timingSafeEqual } from "node:crypto";
import {
  DEFERRED_BILLING_CONSENT, DEFERRED_BILLING_CONSENT_VERSION,
  type DeferredCardMetadata, type DeferredPaymentData, type DeferredPaymentRow,
  type DeferredPaymentStatus, type DeferredPatientResult, type DeferredReadiness,
} from "../shared/tirzepatideDeferred";
import { TIRZEPATIDE_LP_MEDICATION_CENTS, type TirzepatideLpLockedRecord, type TirzepatideLpVerifiedPayment } from "./tirzepatideLpPayment";
import { validateTirzepatideMedical } from "./tirzepatideLpMedical";
import type { TirzepatideLpOrderRecord } from "./tirzepatideLpRecords";
import type { TirzepatideLpNetvalveMetadata } from "./tirzepatideLpNetvalve";
import type { TirzepatideLpStore } from "./tirzepatideLpStore";
import { deferredEmailContent } from "./tirzepatideLpDeferredNotifications";

/** Optional intersections allow the parent to add these fields to the shared record independently. */
export type TirzepatideLpDeferredRecord = TirzepatideLpOrderRecord & {
  deferred?: DeferredPaymentData; netvalve?: TirzepatideLpNetvalveMetadata;
};
export type DeferredAuth = { clientCheckoutUUID: string; paymentToken: string; paypalOrderId: string };
export type DeferredConsentInput = { accepted: true; version: string; totalCents: number };
export type DeferredMerchant = { mode: "sandbox"; siteId: string; clientIdHash: string };
export type DeferredBinding = DeferredMerchant & {
  orderId: string; paypalOrderId: string; totalCents: number; shippingCents: number; currency: "USD";
};
export type DeferredAdapterReadiness = DeferredMerchant & { verifiedEnrollment: boolean; verifiedCharging: boolean };
export type DeferredEnrollmentRequest = Readonly<DeferredBinding & { attemptId: string; hpfToken: string }>;
export type DeferredEnrollmentResult = {
  kind: "vault_enrollment_no_payment"; binding: DeferredBinding;
  proof: { noAuthorization: true; noCharge: true; noHold: true };
  token: string; tokenType: "GATEWAY_TOKEN"; card: DeferredCardMetadata;
};
export type DeferredChargeRequest = Readonly<DeferredBinding & { attemptId: string; vaultToken: string; tokenType: "GATEWAY_TOKEN" }>;
export type DeferredChargeResult = { binding: DeferredBinding; outcome: "approved" | "declined" | "unknown"; transactionId?: string };
export type DeferredReconcileRequest = Readonly<DeferredBinding & { attemptId: string; transactionId?: string }>;
export type DeferredReconcileResult = {
  kind: "independent_payment_verification"; independentlyVerified: true;
  binding: DeferredBinding; transactionId: string; outcome: "paid" | "declined" | "pending";
  payment?: TirzepatideLpVerifiedPayment;
};
/** This is an internal normalized contract, NOT a claim about NetValve endpoints or HPF->vault support.
 * There is deliberately no default implementation, environment switch, fetch, or provider request.
 * Only a server-injected, independently audited adapter may assert the readiness/proof discriminators.
 */
export interface TirzepatideLpDeferredAdapter {
  readiness(): Promise<DeferredAdapterReadiness>;
  enroll(input: DeferredEnrollmentRequest): Promise<DeferredEnrollmentResult>;
  charge(input: DeferredChargeRequest): Promise<DeferredChargeResult>;
  reconcile(input: DeferredReconcileRequest): Promise<DeferredReconcileResult>;
}
export type DeferredStore = Pick<TirzepatideLpStore<TirzepatideLpDeferredRecord>, "withRecord" | "findByOrderUUID" | "list" | "isConfigured">;
export interface DeferredNotificationSender {
  send(order: DeferredPaymentRow, kind: "order_received" | "payment_received"): Promise<{
    status: "mocked" | "sent" | "failed" | "unknown" | "skipped"; messageId?: string;
  }>;
}
export type TirzepatideLpDeferredDependencies = {
  /** Existing encrypted store and cross-process lock; save MUST commit before resolving. */
  store: DeferredStore; adapter?: TirzepatideLpDeferredAdapter; now?: () => number; timeoutMs?: number;
  /** No sender means mock only. Runtime Sandbox delivery also uses an explicit mock policy. */
  notifications?: DeferredNotificationSender;
};
export type DeferredErrorCode = "invalid_input" | "invalid_token" | "not_configured" | "payment_binding_rejected"
  | "consent_mismatch" | "legacy_read_only" | "medical_required" | "medical_approval_required" | "terminal_order" | "storage_unavailable";
export class TirzepatideLpDeferredError extends Error {
  constructor(public readonly code: DeferredErrorCode) {
    super(code === "not_configured" ? "Secure card saving is unavailable. No payment has been requested."
      : "The requested order action is unavailable. Contact the Care Team; do not make another payment.");
    this.name = "TirzepatideLpDeferredError";
  }
}
function fail(code: DeferredErrorCode): never { throw new TirzepatideLpDeferredError(code); }
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const CAPABILITY = /^[A-Za-z0-9_-]{43}$/;
const ORDER = /^NV[A-F0-9]{32}$/;
const SITE = /^[A-Za-z0-9_-]{1,100}$/;
const HASH = /^[a-f0-9]{64}$/;
const STATUSES: DeferredPaymentStatus[] = ["awaiting_card_setup", "setup_uncertain", "pending_medical_review", "pending_approval", "rejected", "charge_uncertain", "declined", "paid"];
const BRANDS = new Set(["visa", "mastercard", "amex", "discover", "diners", "jcb", "unionpay"]);
const money = (cents: number) => (cents / 100).toFixed(2);
const equal = (a: string, b: string) => timingSafeEqual(createHash("sha256").update(a).digest(), createHash("sha256").update(b).digest());
function object(value: unknown, allowed: readonly string[]): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)
    || ![Object.prototype, null].includes(Object.getPrototypeOf(value))) fail("invalid_input");
  for (const key of Reflect.ownKeys(value)) {
    const descriptor = Object.getOwnPropertyDescriptor(value, key)!;
    if (typeof key !== "string" || !allowed.includes(key) || !descriptor.enumerable || !Object.hasOwn(descriptor, "value")) fail("invalid_input");
  }
  return value as Record<string, unknown>;
}
function nativeId(value: unknown): value is string {
  return typeof value === "string" && /^[1-9][0-9]{0,18}$/.test(value) && BigInt(value) <= BigInt("9223372036854775807");
}
function actorId(actor: unknown): string {
  if (typeof actor !== "string" || !/^[A-Za-z0-9][A-Za-z0-9_.:@-]{0,127}$/.test(actor)
    || ["patient", "system"].includes(actor.toLowerCase())) fail("invalid_input");
  return actor;
}
function reference(value: unknown, max = 200): string {
  if (typeof value !== "string" || !value.trim() || value !== value.trim() || value.length > max || /[\x00-\x1f\x7f]/.test(value)) fail("invalid_input");
  return value;
}
function cardMetadata(value: unknown, now: number): DeferredCardMetadata {
  const card = object(value, ["brand", "last4", "expiryMonth", "expiryYear"]);
  if (typeof card.brand !== "string" || !BRANDS.has(card.brand.toLowerCase())
    || typeof card.last4 !== "string" || !/^\d{4}$/.test(card.last4)) fail("payment_binding_rejected");
  const result: DeferredCardMetadata = { brand: card.brand.toLowerCase(), last4: card.last4 };
  if (card.expiryMonth !== undefined || card.expiryYear !== undefined) {
    if (typeof card.expiryMonth !== "string" || !/^(0[1-9]|1[0-2])$/.test(card.expiryMonth)
      || typeof card.expiryYear !== "string" || !/^\d{4}$/.test(card.expiryYear)) fail("payment_binding_rejected");
    const date = new Date(now), year = Number(card.expiryYear), month = Number(card.expiryMonth);
    if (year < date.getUTCFullYear() || year > date.getUTCFullYear() + 30
      || (year === date.getUTCFullYear() && month < date.getUTCMonth() + 1)) fail("payment_binding_rejected");
    result.expiryMonth = card.expiryMonth; result.expiryYear = card.expiryYear;
  }
  return result;
}
const bindingKeys = ["mode", "siteId", "clientIdHash", "orderId", "paypalOrderId", "totalCents", "shippingCents", "currency"] as const;

export function createTirzepatideLpDeferredService(deps: TirzepatideLpDeferredDependencies) {
  const clock = deps.now ?? Date.now, timeout = deps.timeoutMs ?? 4000;
  if (!Number.isInteger(timeout) || timeout < 1 || timeout > 4000) fail("invalid_input");
  const bounded = async <T>(work: () => Promise<T>): Promise<T> => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    try { return await Promise.race([Promise.resolve().then(work), new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new TirzepatideLpDeferredError("not_configured")), timeout);
    })]); } finally { if (timer) clearTimeout(timer); }
  };
  const adapterStatus = async (): Promise<DeferredAdapterReadiness | null> => {
    try {
      if (!deps.store.isConfigured() || !deps.adapter) return null;
      const raw = object(await bounded(() => deps.adapter!.readiness()), ["mode", "siteId", "clientIdHash", "verifiedEnrollment", "verifiedCharging"]);
      if (raw.mode !== "sandbox" || typeof raw.siteId !== "string" || !SITE.test(raw.siteId)
        || typeof raw.clientIdHash !== "string" || !HASH.test(raw.clientIdHash)
        || typeof raw.verifiedEnrollment !== "boolean" || typeof raw.verifiedCharging !== "boolean") return null;
      return raw as DeferredAdapterReadiness;
    } catch { return null; }
  };
  const readiness = async (): Promise<DeferredReadiness> => {
    const status = await adapterStatus();
    return { mode: "sandbox", enrollmentEnabled: status?.verifiedEnrollment === true, chargingEnabled: status?.verifiedCharging === true,
      message: status?.verifiedEnrollment ? "Sandbox card saving is enabled by a verified server adapter. No checkout charge, authorization or hold is permitted."
        : "Secure card saving is unavailable: the NetValve HPF-to-vault no-authorization contract has not been verified. No payment will be requested." };
  };
  const lock = async <T>(key: string, work: (l: TirzepatideLpLockedRecord<TirzepatideLpDeferredRecord>) => Promise<T>) => {
    try { return await deps.store.withRecord(key, work); }
    catch (e) { if (e instanceof TirzepatideLpDeferredError) throw e; return fail("storage_unavailable"); }
  };
  const binding = (r: TirzepatideLpDeferredRecord): DeferredBinding => {
    if (r.provider !== "netvalve" || r.mode !== "sandbox" || r.is_test !== true || r.demoSimulation || r.adminSample || !UUID.test(r.internalOrderUUID)
      || r.paypalOrderId !== `NV${r.internalOrderUUID.replace(/-/g, "").toUpperCase()}` || !r.netvalve
      || !SITE.test(r.netvalve.siteId) || !HASH.test(r.netvalve.clientIdHash)
      || !["monthly", "quarter"].includes(r.plan) || r.medicationCents !== TIRZEPATIDE_LP_MEDICATION_CENTS[r.plan]
      || !Number.isSafeInteger(r.shippingCents) || r.shippingCents < 0 || !Number.isSafeInteger(r.totalCents)
      || r.totalCents !== r.medicationCents + r.shippingCents || r.totalCents > 999_999_999
      || !Number.isInteger(r.captureAttempts) || r.captureAttempts < 0 || r.captureAttempts > 1) fail("payment_binding_rejected");
    if (r.deferred && (r.deferred.version !== 1 || !STATUSES.includes(r.deferred.status)
      || r.deferred.consent.version !== DEFERRED_BILLING_CONSENT_VERSION || r.deferred.consent.text !== DEFERRED_BILLING_CONSENT
      || r.deferred.consent.totalCents !== r.totalCents || r.deferred.consent.currency !== "USD"
      || !Number.isSafeInteger(r.deferred.consent.acceptedAt) || r.deferred.consent.acceptedAt < 0)) fail("consent_mismatch");
    if (r.deferred?.status === "paid" && (r.state !== "verified" || r.captureAttempts !== 1 || !r.deferred.chargeAttemptId
      || !paymentMatches(r.verifiedPayment, r, r.netvalveTransactionId))) fail("payment_binding_rejected");
    return { mode: "sandbox", siteId: r.netvalve.siteId, clientIdHash: r.netvalve.clientIdHash,
      orderId: r.internalOrderUUID, paypalOrderId: r.paypalOrderId!, totalCents: r.totalCents, shippingCents: r.shippingCents, currency: "USD" };
  };
  const matches = (raw: unknown, expected: DeferredBinding): boolean => {
    try { const o = object(raw, bindingKeys); return bindingKeys.every(key => o[key] === expected[key]); } catch { return false; }
  };
  const requireAdapter = async (r: TirzepatideLpDeferredRecord, operation: "enroll" | "charge") => {
    const status = await adapterStatus();
    if (!status || !(operation === "enroll" ? status.verifiedEnrollment : status.verifiedCharging)) fail("not_configured");
    if (status.siteId !== r.netvalve!.siteId || status.clientIdHash !== r.netvalve!.clientIdHash) fail("payment_binding_rejected");
    return deps.adapter!;
  };
  const genuineVault = (r: TirzepatideLpDeferredRecord): boolean => {
    try {
      const b = binding(r), d = r.deferred, v = d?.vault;
      if (!d?.setupAttemptId || d.setupClaimedAt === undefined || !v || v.tokenType !== "GATEWAY_TOKEN"
        || typeof v.token !== "string" || !/^[A-Za-z0-9_-]{8,512}$/.test(v.token) || /^\d{12,19}$/.test(v.token)
        || v.siteId !== b.siteId || v.clientIdHash !== b.clientIdHash || !Number.isSafeInteger(v.enrolledAt)) return false;
      cardMetadata(v.card, v.enrolledAt); return true;
    } catch { return false; }
  };
  const validMedical = (r: TirzepatideLpDeferredRecord): boolean => {
    if (r.deferred?.medicalSubmittedAt === undefined || !r.medical) return false;
    try { validateTirzepatideMedical(r.medical, r.snapshot); return true; } catch { return false; }
  };
  const validMedicalApproval = (r: TirzepatideLpDeferredRecord): boolean => {
    const a = r.deferred?.medicalApproval;
    if (!a || !Number.isSafeInteger(a.at) || a.at < (r.deferred?.medicalSubmittedAt ?? Infinity)) return false;
    try { actorId(a.actor); reference(a.reference); return validMedical(r); } catch { return false; }
  };
  const activity = (r: TirzepatideLpDeferredRecord, actor: string, action: string, extra: { reason?: string; transactionId?: string } = {}) => {
    const d = r.deferred!;
    d.activities.push({ id: randomUUID(), at: clock(), actor, action, ...extra });
    // Preserve every committed activity; the existing encrypted-record size limit still applies.
  };
  const queue = (r: TirzepatideLpDeferredRecord, kind: "order_received" | "payment_received") => {
    const key = `${r.internalOrderUUID}:${kind}:v1`, d = r.deferred!;
    if (!d.notifications.some(n => n.key === key)) d.notifications.push({ key, kind, status: "queued", createdAt: clock() });
  };
  const processNotifications = async (r: TirzepatideLpDeferredRecord, l: TirzepatideLpLockedRecord<TirzepatideLpDeferredRecord>) => {
    for (const n of r.deferred!.notifications) if (n.status === "queued") {
      let safeOrder: DeferredPaymentRow;
      try { safeOrder = row(r, null); deferredEmailContent(safeOrder, n.kind); }
      catch { n.status = "failed"; await l.save(r); continue; }
      if (!deps.notifications) { n.status = "mocked"; await l.save(r); continue; }
      // Commit uncertainty BEFORE dispatch. A lost acknowledgement or crashed
      // process cannot resend a message that the provider may have accepted.
      n.status = "unknown"; n.attemptedAt = clock(); await l.save(r);
      try {
        const result = object(await bounded(() => deps.notifications!.send(safeOrder, n.kind)), ["status", "messageId", "reason", "httpStatus"]);
        if (["mocked", "sent", "failed", "unknown", "skipped"].includes(String(result.status))) {
          n.status = result.status as DeferredPaymentData["notifications"][number]["status"];
          if (n.status === "sent") {
            n.sentAt = clock();
            if (typeof result.messageId === "string" && /^[A-Za-z0-9_-]{1,128}$/.test(result.messageId)) n.providerMessageId = result.messageId;
          }
        }
      } catch { /* Keep durable uncertainty; never log provider bodies or replay. */ }
      await l.save(r);
    }
  };
  const patient = (r: TirzepatideLpDeferredRecord): DeferredPatientResult => {
    if (!r.deferred) fail("legacy_read_only");
    const d = r.deferred, saved = genuineVault(r);
    const verified = d.status === "paid" && r.state === "verified" && !!r.verifiedPayment && paymentMatches(r.verifiedPayment, r, r.netvalveTransactionId);
    const messages: Record<DeferredPaymentStatus, string> = {
      awaiting_card_setup: "Your card has not been saved. No charge, authorization or hold has been requested.",
      setup_uncertain: "Card setup is unconfirmed. Do not retry setup; contact the Care Team. No checkout payment was requested.",
      pending_medical_review: "Your payment method is securely saved. No payment has been taken. Complete your medical file for review.",
      pending_approval: "Your medical file is awaiting review and payment approval. No payment has been taken.",
      rejected: "Your order was rejected and will not be charged.",
      charge_uncertain: "Payment is unconfirmed. Do not make another payment; the Care Team must verify the result.",
      declined: "The payment was declined. This order will not be charged again.",
      paid: "Payment has been independently verified in the sandbox. This is not a fulfillment confirmation.",
    };
    return { orderId: r.internalOrderUUID, status: d.status, cardSaved: saved, paymentVerified: verified,
      totalCents: r.totalCents, shippingCents: r.shippingCents, card: saved ? cardMetadata(d.vault!.card, d.vault!.enrolledAt) : null, message: messages[d.status] };
  };
  const authorized = async <T>(raw: DeferredAuth, work: (r: TirzepatideLpDeferredRecord, l: TirzepatideLpLockedRecord<TirzepatideLpDeferredRecord>) => Promise<T>) => {
    const a = object(raw, ["clientCheckoutUUID", "paymentToken", "paypalOrderId"]);
    if (typeof a.clientCheckoutUUID !== "string" || !UUID.test(a.clientCheckoutUUID) || typeof a.paymentToken !== "string"
      || !CAPABILITY.test(a.paymentToken) || typeof a.paypalOrderId !== "string" || !ORDER.test(a.paypalOrderId)) fail("invalid_token");
    const key = a.clientCheckoutUUID.toLowerCase(), token = a.paymentToken, order = a.paypalOrderId;
    return lock(key, async l => {
      const r = await l.read();
      // Compare every capability component, with fixed-size digests and no early equality shortcut.
      const tokenOk = equal(typeof r?.paymentToken === "string" ? r.paymentToken : "", token);
      const keyOk = equal(r?.clientCheckoutUUID ?? "", key), orderOk = equal(r?.paypalOrderId ?? "", order);
      if (!r || !tokenOk || !keyOk || !orderOk) fail("invalid_token");
      binding(r); return work(r, l);
    });
  };
  const byOrder = async <T>(orderId: string, work: (r: TirzepatideLpDeferredRecord, l: TirzepatideLpLockedRecord<TirzepatideLpDeferredRecord>) => Promise<T>) => {
    if (typeof orderId !== "string" || !UUID.test(orderId)) fail("invalid_input");
    let key: string | null;
    try { key = await deps.store.findByOrderUUID(orderId.toLowerCase()); } catch { return fail("storage_unavailable"); }
    if (!key) fail("invalid_input");
    return lock(key, async l => {
      const r = await l.read();
      if (!r || !equal(r.internalOrderUUID.toLowerCase(), orderId.toLowerCase())) fail("invalid_input");
      if (r.provider !== "netvalve" || r.mode !== "sandbox" || r.demoSimulation || r.adminSample) fail("legacy_read_only");
      return work(r, l);
    });
  };
  const paymentMatches = (value: unknown, r: TirzepatideLpDeferredRecord, id?: string): boolean => {
    try {
      const p = object(value, ["provider", "status", "internalOrderUUID", "paypalOrderId", "captureId", "currency", "amount", "shipping_fee", "mode", "is_test", "verifiedAt", "shipping"]);
      return nativeId(id) && p.provider === "netvalve" && p.status === "COMPLETED" && p.internalOrderUUID === r.internalOrderUUID
        && p.paypalOrderId === r.paypalOrderId && p.captureId === id && p.currency === "USD" && p.amount === money(r.totalCents)
        && p.shipping_fee === money(r.shippingCents) && p.mode === "sandbox" && p.is_test === true
        && typeof p.verifiedAt === "number" && Number.isSafeInteger(p.verifiedAt) && p.verifiedAt >= 0;
    } catch { return false; }
  };
  const row = (r: TirzepatideLpDeferredRecord, available: DeferredAdapterReadiness | null): DeferredPaymentRow => {
    const d = r.deferred;
    let safe = false, bound = false;
    try { binding(r); bound = true; safe = genuineVault(r); } catch { /* Historical or corrupt binding: display only, no actions. */ }
    const active = bound && !!d && !d.chargeAttemptId && r.captureAttempts === 0 && r.firstCaptureAttemptAt === undefined && r.state === "ready";
    const chargeReady = !!available?.verifiedCharging && available.siteId === r.netvalve?.siteId && available.clientIdHash === r.netvalve?.clientIdHash;
    const legacyPaid = bound && r.state === "verified" && paymentMatches(r.verifiedPayment, r, r.netvalveTransactionId);
    // The only contact-bearing return is this explicit shared-contract allowlist. Never spread records.
    return { orderId: r.internalOrderUUID, name: `${r.snapshot.first_name} ${r.snapshot.last_name}`,
      email: typeof r.snapshot.email === "string" ? r.snapshot.email : "", phone: typeof r.snapshot.phone === "string" ? r.snapshot.phone : "", plan: r.plan,
      medicationCents: r.medicationCents, shippingCents: r.shippingCents, totalCents: r.totalCents, currency: "USD", environment: "sandbox",
      status: d?.status === "paid" && !bound ? "charge_uncertain" : d?.status ?? (legacyPaid ? "legacy_paid" : "legacy_unpaid"), card: safe ? cardMetadata(d!.vault!.card, d!.vault!.enrolledAt) : null,
      transactionId: nativeId(r.netvalveTransactionId) ? r.netvalveTransactionId : null, createdAt: r.createdAt,
      medicalSubmitted: !!d && validMedical(r), medicalApproved: !!d && validMedicalApproval(r),
      canApprove: active && safe && chargeReady && d?.status === "pending_approval" && validMedicalApproval(r),
      canReject: active && !!d && !["rejected", "paid", "declined", "charge_uncertain"].includes(d.status),
      canRecordMedicalApproval: active && safe && d?.status === "pending_approval" && validMedical(r) && !d.medicalApproval,
      activities: (d?.activities ?? []).map(a => ({ id: a.id, at: a.at, actor: a.actor, action: a.action,
        ...(a.reason !== undefined ? { reason: a.reason } : {}), ...(a.transactionId !== undefined ? { transactionId: a.transactionId } : {}) })),
      notifications: (d?.notifications ?? []).map(n => ({ key: n.key, kind: n.kind, status: n.status, createdAt: n.createdAt,
        ...(n.attemptedAt !== undefined ? { attemptedAt: n.attemptedAt } : {}),
        ...(n.sentAt !== undefined ? { sentAt: n.sentAt } : {}) })) };
  };
  const assertDeferred = (r: TirzepatideLpDeferredRecord) => { if (!r.deferred) fail("legacy_read_only"); binding(r); return r.deferred; };
  const assertUnclaimed = (r: TirzepatideLpDeferredRecord) => {
    const d = assertDeferred(r);
    if (d.chargeAttemptId || r.captureAttempts !== 0 || r.firstCaptureAttemptAt !== undefined
      || r.state !== "ready" || ["paid", "declined", "charge_uncertain", "rejected"].includes(d.status)) fail("terminal_order");
    return d;
  };
  const reconcileLocked = async (r: TirzepatideLpDeferredRecord, l: TirzepatideLpLockedRecord<TirzepatideLpDeferredRecord>, actor: string) => {
    const d = assertDeferred(r);
    if (d.status !== "charge_uncertain" || !d.chargeAttemptId) return;
    const adapter = await requireAdapter(r, "charge"), b = binding(r);
    const knownId = nativeId(r.netvalveTransactionId) ? r.netvalveTransactionId : undefined;
    let reply: Record<string, unknown>;
    try {
      // A verified adapter may resolve the unique committed order/attempt without a
      // response ID. This normalized hook is not an invented NetValve API endpoint.
      reply = object(await bounded(() => adapter.reconcile(Object.freeze({ ...b, attemptId: d.chargeAttemptId!, ...(knownId ? { transactionId: knownId } : {}) }))),
        ["kind", "independentlyVerified", "binding", "transactionId", "outcome", "payment"]);
    } catch { return; }
    if (reply.kind !== "independent_payment_verification" || reply.independentlyVerified !== true || !matches(reply.binding, b)
      || !nativeId(reply.transactionId) || (knownId !== undefined && reply.transactionId !== knownId)
      || !["paid", "declined", "pending"].includes(String(reply.outcome))) return;
    const resolvedId = reply.transactionId;
    if (reply.outcome === "paid" && (!validMedicalApproval(r) || !genuineVault(r) || !paymentMatches(reply.payment, r, resolvedId))) return;
    if (!knownId) { r.netvalveTransactionId = resolvedId; activity(r, actor, "transaction_reference_recovered", { transactionId: resolvedId }); await l.save(r); }
    if (reply.outcome === "pending") return;
    if (reply.outcome === "declined") {
      d.status = "declined"; r.state = "declined"; activity(r, actor, "payment_declined", { transactionId: r.netvalveTransactionId });
      await l.save(r); return;
    }
    r.verifiedPayment = { provider: "netvalve", status: "COMPLETED", internalOrderUUID: r.internalOrderUUID, paypalOrderId: r.paypalOrderId!,
      captureId: r.netvalveTransactionId!, currency: "USD", amount: money(r.totalCents), shipping_fee: money(r.shippingCents), mode: "sandbox",
      is_test: true, verifiedAt: clock(), ...(r.shipping ? { shipping: structuredClone(r.shipping) } : {}) };
    d.status = "paid"; r.state = "verified"; r.netvalve!.reconciliationReason = undefined;
    activity(r, actor, "payment_verified", { transactionId: r.netvalveTransactionId }); queue(r, "payment_received");
    await l.save(r); await processNotifications(r, l);
  };

  return {
    readiness,
    async begin(auth: DeferredAuth, input: DeferredConsentInput): Promise<DeferredPatientResult> {
      const c = object(input, ["accepted", "version", "totalCents"]);
      if (c.accepted !== true || c.version !== DEFERRED_BILLING_CONSENT_VERSION || !Number.isSafeInteger(c.totalCents)) fail("consent_mismatch");
      return authorized(auth, async (r, l) => {
        if (c.totalCents !== r.totalCents) fail("consent_mismatch");
        if (r.deferred) return patient(r); // Immutable consent and setup claim; never reset either on replay.
        if (r.state !== "ready" || r.captureAttempts !== 0 || r.firstCaptureAttemptAt !== undefined || r.verifiedPayment) fail("legacy_read_only");
        await requireAdapter(r, "enroll");
        r.deferred = { version: 1, status: "awaiting_card_setup", consent: { version: DEFERRED_BILLING_CONSENT_VERSION,
          text: DEFERRED_BILLING_CONSENT, acceptedAt: clock(), totalCents: r.totalCents, currency: "USD" }, activities: [], notifications: [] };
        activity(r, "patient", "billing_consent_accepted"); await l.save(r); return patient(r);
      });
    },
    async enroll(auth: DeferredAuth, hpfToken: string): Promise<DeferredPatientResult> {
      if (typeof hpfToken !== "string" || !UUID.test(hpfToken)) fail("invalid_input");
      return authorized(auth, async (r, l) => {
        const d = assertDeferred(r);
        if (d.status === "rejected") fail("terminal_order");
        if (d.setupAttemptId || d.setupClaimedAt !== undefined) {
          await processNotifications(r, l); return patient(r); // Recover queued notifications, never replay setup or unknown delivery.
        }
        assertUnclaimed(r);
        if (d.status !== "awaiting_card_setup") fail("terminal_order");
        const adapter = await requireAdapter(r, "enroll"), b = binding(r);
        d.setupAttemptId = randomUUID(); d.setupClaimedAt = clock(); d.status = "setup_uncertain";
        activity(r, "patient", "card_setup_claimed"); await l.save(r); // Durable claim BEFORE the adapter receives the ephemeral HPF token.
        let reply: Record<string, unknown>, card: DeferredCardMetadata;
        try {
          reply = object(await bounded(() => adapter.enroll(Object.freeze({ ...b, attemptId: d.setupAttemptId!, hpfToken }))),
            ["kind", "binding", "proof", "token", "tokenType", "card"]);
          const proof = object(reply.proof, ["noAuthorization", "noCharge", "noHold"]);
          if (reply.kind !== "vault_enrollment_no_payment" || !matches(reply.binding, b) || reply.tokenType !== "GATEWAY_TOKEN"
            || proof.noAuthorization !== true || proof.noCharge !== true || proof.noHold !== true
            || typeof reply.token !== "string" || reply.token === hpfToken || !/^[A-Za-z0-9_-]{8,512}$/.test(reply.token) || /^\d{12,19}$/.test(reply.token)) return patient(r);
          card = cardMetadata(reply.card, clock());
        } catch { return patient(r); }
        d.vault = { token: reply.token as string, tokenType: "GATEWAY_TOKEN", siteId: b.siteId, clientIdHash: b.clientIdHash, enrolledAt: clock(), card };
        d.status = "pending_medical_review"; activity(r, "patient", "card_saved_without_payment"); queue(r, "order_received");
        await l.save(r); await processNotifications(r, l); return patient(r);
      });
    },
    patientStatus: (auth: DeferredAuth): Promise<DeferredPatientResult> => authorized(auth, async r => patient(r)),
    submitMedical(auth: DeferredAuth, raw: unknown): Promise<DeferredPatientResult> {
      return authorized(auth, async (r, l) => {
        const d = assertDeferred(r);
        if (d.status === "paid") return patient(r); // A current paid record is never rewritten by medical submission.
        assertUnclaimed(r);
        if (!genuineVault(r) || !["pending_medical_review", "pending_approval"].includes(d.status)) fail("medical_required");
        let parsed;
        try { parsed = validateTirzepatideMedical(raw, r.snapshot); } catch { return fail("invalid_input"); }
        if (d.medicalSubmittedAt !== undefined) {
          if (JSON.stringify(parsed) !== JSON.stringify(r.medical)) fail("terminal_order");
          return patient(r);
        }
        r.medical = parsed; d.medicalSubmittedAt = clock(); d.status = "pending_approval";
        activity(r, "patient", "medical_submitted"); await l.save(r); return patient(r);
      });
    },
    async list(input: { page: number; pageSize: number; status?: DeferredPaymentRow["status"] }) {
      const q = object(input, ["page", "pageSize", "status"]);
      if (!Number.isSafeInteger(q.page) || (q.page as number) < 1 || (q.page as number) > 1000
        || !Number.isSafeInteger(q.pageSize) || (q.pageSize as number) < 1 || (q.pageSize as number) > 100
        || (q.status !== undefined && ![...STATUSES, "legacy_paid", "legacy_unpaid"].includes(q.status as string))) fail("invalid_input");
      let records: TirzepatideLpDeferredRecord[];
      try { records = (await deps.store.list(1000)).slice(0, 1000); } catch { return fail("storage_unavailable"); }
      const available = await adapterStatus(), rows = records.filter(r => r.provider === "netvalve" && r.mode === "sandbox" && !r.demoSimulation && !r.adminSample).map(r => row(r, available)).filter(r => !input.status || r.status === input.status);
      const start = (input.page - 1) * input.pageSize, items = rows.slice(start, start + input.pageSize);
      // hasMore concerns available rows only. The encrypted store and service share
      // a 1000-record source bound; reaching it cannot prove history exhaustion.
      const sourceTruncated = records.length === 1000;
      return { items, page: input.page, pageSize: input.pageSize, hasMore: start + items.length < rows.length,
        total: sourceTruncated ? null : rows.length, sourceCount: records.length, sourceLimit: 1000, sourceTruncated };
    },
    async detail(orderId: string): Promise<DeferredPaymentRow> {
      return byOrder(orderId, async r => {
        if (r.provider !== "netvalve" || r.mode !== "sandbox" || r.demoSimulation || r.adminSample) fail("legacy_read_only");
        return row(r, await adapterStatus());
      });
    },
    async recordMedicalApproval(orderId: string, actor: string, input: { reference: string }): Promise<DeferredPaymentRow> {
      const who = actorId(actor), value = object(input, ["reference"]), ref = reference(value.reference);
      return byOrder(orderId, async (r, l) => {
        const d = assertUnclaimed(r);
        if (!genuineVault(r) || d.status !== "pending_approval" || !validMedical(r)) fail("medical_required");
        if (d.medicalApproval) {
          if (d.medicalApproval.reference !== ref || d.medicalApproval.actor !== who) fail("terminal_order");
        } else {
          d.medicalApproval = { at: clock(), actor: who, reference: ref }; activity(r, who, "medical_approval_recorded"); await l.save(r);
        }
        return row(r, await adapterStatus());
      });
    },
    async approve(orderId: string, actor: string): Promise<DeferredPaymentRow> {
      const who = actorId(actor);
      return byOrder(orderId, async (r, l) => {
        const d = assertDeferred(r);
        if (d.status === "rejected") fail("terminal_order");
        if (d.chargeAttemptId) return row(r, await adapterStatus()); // No replay and no implicit inquiry on approval.
        assertUnclaimed(r);
        if (!genuineVault(r) || d.status !== "pending_approval" || !validMedical(r)) fail("medical_required");
        if (!validMedicalApproval(r)) fail("medical_approval_required");
        const adapter = await requireAdapter(r, "charge"), b = binding(r);
        d.chargeAttemptId = randomUUID(); d.chargeClaimedAt = clock(); d.status = "charge_uncertain";
        r.captureAttempts = 1; r.firstCaptureAttemptAt = clock(); r.state = "capture_uncertain"; r.netvalve!.reconciliationReason = "sale_outcome_unknown";
        activity(r, who, "charge_claimed"); await l.save(r); // Single durable claim, held under the existing cross-process lock.
        let reply: Record<string, unknown>;
        try {
          reply = object(await bounded(() => adapter.charge(Object.freeze({ ...b, attemptId: d.chargeAttemptId!, vaultToken: d.vault!.token, tokenType: "GATEWAY_TOKEN" }))),
            ["binding", "outcome", "transactionId"]);
        } catch { return row(r, await adapterStatus()); }
        if (!matches(reply.binding, b) || !["approved", "declined", "unknown"].includes(String(reply.outcome))) return row(r, await adapterStatus());
        if (reply.transactionId !== undefined && !nativeId(reply.transactionId)) return row(r, await adapterStatus());
        if (nativeId(reply.transactionId)) { r.netvalveTransactionId = reply.transactionId; await l.save(r); }
        if (reply.outcome === "declined") {
          d.status = "declined"; r.state = "declined"; activity(r, who, "payment_declined", { transactionId: r.netvalveTransactionId }); await l.save(r);
        } else if (r.netvalveTransactionId) await reconcileLocked(r, l, who);
        return row(r, await adapterStatus());
      });
    },
    async reject(orderId: string, actor: string, reason: string): Promise<DeferredPaymentRow> {
      const who = actorId(actor), why = reference(reason, 500);
      return byOrder(orderId, async (r, l) => {
        const d = assertDeferred(r);
        if (d.status === "rejected") return row(r, await adapterStatus());
        assertUnclaimed(r); d.status = "rejected"; activity(r, who, "order_rejected", { reason: why });
        await l.save(r); return row(r, await adapterStatus()); // No cancellation, refund, authorization, hold, or other money operation.
      });
    },
    async reconcile(orderId: string, actor: string): Promise<DeferredPaymentRow> {
      const who = actorId(actor);
      return byOrder(orderId, async (r, l) => {
        const d = assertDeferred(r);
        if (d.status === "rejected") fail("terminal_order");
        await reconcileLocked(r, l, who); await processNotifications(r, l); return row(r, await adapterStatus());
      });
    },
  };
}
export type TirzepatideLpDeferredService = ReturnType<typeof createTirzepatideLpDeferredService>;
