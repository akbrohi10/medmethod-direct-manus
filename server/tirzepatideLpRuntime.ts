import { randomUUID, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { createTirzepatideLpStore } from "./tirzepatideLpStore";
import { createTirzepatideLpPaymentService, TirzepatideLpPaymentError, type TirzepatideLpCaptureInput, type TirzepatideLpPaymentDependencies, type TirzepatideLpPaymentService } from "./tirzepatideLpPayment";
import { createTirzepatideLpNetvalvePaymentService } from "./tirzepatideLpNetvalve";
import { validateTirzepatidePhase1, tirzepatidePaidPayload } from "./tirzepatideLpModel";
import { getTirzepatideShippingConfig } from "./tirzepatideLpConfiguration";
import { quoteTirzepatideLpShipping } from "./tirzepatideLpShipping";
import type { TirzepatideLpOrderRecord } from "./tirzepatideLpRecords";
import { createTirzepatideLpDeferredService } from "./tirzepatideLpDeferred";
import { createTirzepatideLpDeferredEmailDelivery } from "./tirzepatideLpDeferredEmailDelivery";

export const TIRZ_LP_PREVIEW_ORIGIN = "https://3000-iwgocu23tbk4fbm4omk8n-541ff8d3.sg2.manus.computer";
const origins = new Set(["https://medmethoddirect.com", "https://www.medmethoddirect.com", "https://medmethod-kywclyds.manus.space", TIRZ_LP_PREVIEW_ORIGIN]);
export function tirzepatideLpOrigin(req: {headers: {origin?: string; host?: string; referer?: string; "x-forwarded-host"?: string | string[]}}): string {
  const supplied = req.headers.origin;
  if (supplied && origins.has(supplied)) return supplied;
  if (supplied && process.env.NODE_ENV === "development" && /^http:\/\/(localhost|127\.0\.0\.1):\d+$/.test(supplied)) return TIRZ_LP_PREVIEW_ORIGIN;
  if (supplied) throw new Error("Checkout origin is unavailable.");
  for (const value of [req.headers.host, req.headers["x-forwarded-host"]]) {
    if (typeof value === "string" && origins.has(`https://${value}`)) return `https://${value}`;
  }
  if (process.env.NODE_ENV === "development" && /^(localhost|127\.0\.0\.1):\d+$/.test(req.headers.host || "")) return TIRZ_LP_PREVIEW_ORIGIN;
  throw new Error("Checkout origin is unavailable.");
}
const envelope = z.object({checkout_uuid: z.string().uuid(), phase1: z.unknown(), demo_mode: z.boolean().default(false)}).strict();
export const tirzepatideLpStore = createTirzepatideLpStore<TirzepatideLpOrderRecord>();
// No default provider adapter: unverified HPF-to-vault enrollment is fail-closed.
// Existing email configuration is reused, but Sandbox never dispatches patient messages.
export const tirzepatideLpDeferred = createTirzepatideLpDeferredService({
  store: tirzepatideLpStore, notifications: createTirzepatideLpDeferredEmailDelivery({ policy: "mock" }),
});
const cents = (value: string) => { if (!/^\d+\.\d{2}$/.test(value)) throw new Error("Payment amount is unavailable."); const [a,b] = value.split("."); return Number(a)*100+Number(b); };
const paymentDependencies = {
  store: tirzepatideLpStore,
  validate: async raw => {
    const input = envelope.parse(raw);
    const snapshot = validateTirzepatidePhase1(input.phase1);
    const dummy = snapshot.email.toLowerCase() === "test+tirz@medmethoddirect.com";
    return {clientCheckoutUUID: input.checkout_uuid, plan: snapshot.plan, snapshot, demo_mode: input.demo_mode || dummy, is_test: input.demo_mode || dummy};
  },
  quoteShipping: async context => {
    const quote = quoteTirzepatideLpShipping({state: context.snapshot.shipping_state, plan: context.plan, config: await getTirzepatideShippingConfig()});
    const {shippingCents, ...shipping} = quote;
    return {shippingCents, shipping};
  },
  onVerified: event => tirzepatidePaidPayload(event.snapshot, event.eventId, {
    order_id: event.payment.paypalOrderId, capture_id: event.payment.captureId,
    amount_cents: cents(event.payment.amount), shipping_fee_cents: cents(event.payment.shipping_fee), currency: event.payment.currency,
    payment_processor: event.payment.provider,
    environment: event.payment.mode, capture_status: event.payment.status, is_test: event.payment.is_test,
    paid_at: new Date(event.payment.verifiedAt).toISOString(), shipping: event.payment.shipping,
  }, new Date(event.payment.verifiedAt).toISOString()),
  log: (event, metadata) => console.info(event, metadata),
} satisfies TirzepatideLpPaymentDependencies<ReturnType<typeof validateTirzepatidePhase1>>;
// Both processors use the same validation, immutable shipping quote and safe logging.
// Legacy PayPal is retained ONLY for records already present before this migration.
const legacyPayment = createTirzepatideLpPaymentService(paymentDependencies);
const netvalvePayment = createTirzepatideLpNetvalvePaymentService(paymentDependencies);
const authSchema = z.object({clientCheckoutUUID: z.string().uuid(), paymentToken: z.string().regex(/^[A-Za-z0-9_-]{43}$/), paypalOrderId: z.string().regex(/^[A-Z0-9]{6,64}$/)}).strict();
const captureSchema = authSchema.extend({netvalvePaymentToken: z.string().uuid().optional()}).strict();
const providerOf = (record: TirzepatideLpOrderRecord) => record.provider ?? "paypal";
function verifiedRecord(record: TirzepatideLpOrderRecord): boolean {
  const payment = record.verifiedPayment;
  return !!payment && !record.demoSimulation && payment.provider === providerOf(record)
    && payment.internalOrderUUID === record.internalOrderUUID && payment.paypalOrderId === record.paypalOrderId
    && payment.status === "COMPLETED" && payment.currency === "USD" && !!payment.captureId
    && payment.mode === record.mode && payment.is_test === record.is_test
    && cents(payment.amount) === record.totalCents && cents(payment.shipping_fee) === record.shippingCents;
}
async function paymentService(input: TirzepatideLpCaptureInput, capture: boolean) {
  const parsed = (capture ? captureSchema : authSchema).safeParse(input);
  if (!parsed.success) throw new TirzepatideLpPaymentError("invalid_token");
  const provider = await tirzepatideLpStore.withRecord(input.clientCheckoutUUID.toLowerCase(), async locked => {
    const record = await locked.read();
    if (!record || !/^[A-Za-z0-9_-]{43}$/.test(record.paymentToken)
      || !timingSafeEqual(Buffer.from(record.paymentToken), Buffer.from(input.paymentToken))) throw new TirzepatideLpPaymentError("invalid_token");
    if (record.paypalOrderId !== input.paypalOrderId || record.demoSimulation || record.deferred
      || (record.verifiedPayment && !verifiedRecord(record))) throw new TirzepatideLpPaymentError("payment_binding_rejected");
    const provider = providerOf(record);
    if (provider === "paypal" && input.netvalvePaymentToken !== undefined) throw new TirzepatideLpPaymentError("invalid_token");
    if (provider !== "paypal" && provider !== "netvalve") throw new TirzepatideLpPaymentError("payment_binding_rejected");
    return provider;
  });
  // Release the store lock before delegation: each processor acquires its own lock.
  return provider === "netvalve" ? netvalvePayment : legacyPayment;
}
export const tirzepatideLpPayment: TirzepatideLpPaymentService = {
  async create(raw) {
    let input: Awaited<ReturnType<typeof paymentDependencies.validate>>;
    try { input = await paymentDependencies.validate(raw); }
    catch { throw new TirzepatideLpPaymentError("invalid_input"); }
    const provider = await tirzepatideLpStore.withRecord(input.clientCheckoutUUID.toLowerCase(), async locked => {
      const record = await locked.read();
      if (record?.demoSimulation) throw new TirzepatideLpPaymentError("payment_binding_rejected");
      return record ? providerOf(record) : "netvalve";
    });
    if (provider !== "paypal" && provider !== "netvalve") throw new TirzepatideLpPaymentError("payment_binding_rejected");
    return (provider === "paypal" ? legacyPayment : netvalvePayment).create(raw);
  },
  async capture(input) {
    const service = await paymentService(input, true);
    // NetValve checkout is now save-card-only. Historical claims may be reconciled,
    // but no patient call can create a Sale, including a stale old browser bundle.
    return service === netvalvePayment ? service.status(input) : service.capture(input);
  },
  async status(input) { return (await paymentService(input, false)).status(input); },
};

export async function createTirzepatideOrder(input: unknown, origin: string) {
  const result = await tirzepatideLpPayment.create(input);
  const raw = envelope.parse(input);
  await tirzepatideLpStore.withRecord(raw.checkout_uuid, async locked => {
    const record = await locked.read(); if (!record) throw new Error("Checkout is unavailable.");
    record.publicOrigin = origin; record.nextSweepAt = Date.now(); await locked.save(record);
  });
  return result;
}

export async function retryTirzepatideDeclined(auth: TirzepatideLpCaptureInput) {
  try {
    const receipt = await tirzepatideLpPayment.status(auth);
    if (receipt.status === "COMPLETED") throw new Error("The payment is already confirmed. Do not make another payment.");
  } catch (error) {
    if (!(error instanceof TirzepatideLpPaymentError && error.code === "declined")) throw error;
  }
  return tirzepatideLpStore.withRecord(auth.clientCheckoutUUID, async locked => {
    const record = await locked.read();
    if (!record || record.paymentToken !== auth.paymentToken || record.paypalOrderId !== auth.paypalOrderId || record.verifiedPayment
      || record.state === "capture_uncertain" || record.state === "blocked" || (record.captureAttempts > 0 && record.state !== "declined")) {
      throw new Error("The prior payment is not confirmed unpaid. Do not make another payment.");
    }
    record.state = "declined"; record.retryCheckoutUUID ??= randomUUID(); record.nextSweepAt = Number.MAX_SAFE_INTEGER;
    await locked.save(record); return {checkout_uuid: record.retryCheckoutUUID};
  });
}

export async function restoreTirzepatidePayment(paymentToken: string) {
  if (!/^[A-Za-z0-9_-]{43}$/.test(paymentToken)) throw new Error("Your saved file is unavailable.");
  const uuid = await tirzepatideLpStore.findByPaymentToken(paymentToken);
  if (!uuid) throw new Error("Your saved file is unavailable.");
  return tirzepatideLpStore.withRecord(uuid, async locked => {
    const record = await locked.read();
    if (!record || record.deferred || !verifiedRecord(record) || record.paymentToken !== paymentToken) throw new Error("Your saved file is unavailable.");
    return {phase1: record.snapshot, auth: {clientCheckoutUUID: uuid, paymentToken, paypalOrderId: record.paypalOrderId!}, status: record.completedAt ? "completed" as const : "paid" as const};
  });
}

export async function restoreTirzepatideDeferred(paymentToken: string) {
  if (!/^[A-Za-z0-9_-]{43}$/.test(paymentToken)) throw new Error("Your saved file is unavailable.");
  const uuid = await tirzepatideLpStore.findByPaymentToken(paymentToken);
  if (!uuid) throw new Error("Your saved file is unavailable.");
  const restored = await tirzepatideLpStore.withRecord(uuid, async locked => {
    const record = await locked.read();
    if (!record || record.demoSimulation || !record.deferred || record.paymentToken !== paymentToken
      || record.adminSample) throw new Error("Your saved file is unavailable.");
    return { phase1: record.snapshot, auth: { clientCheckoutUUID: uuid, paymentToken, paypalOrderId: record.paypalOrderId! } };
  });
  // Release the lock before the service performs its independent capability/vault validation.
  // This is a read only status lookup: never enroll, reconcile, pay, deliver or replay medical data.
  const deferred = await tirzepatideLpDeferred.patientStatus(restored.auth);
  const pending = ["pending_medical_review", "pending_approval"].includes(deferred.status);
  if ((pending && (!deferred.cardSaved || deferred.paymentVerified))
    || (deferred.status === "paid" && !deferred.paymentVerified)) throw new Error("Your saved file is unavailable.");
  return { ...restored, status: pending ? "pending" as const : "status" as const, deferred };
}

export async function resumeTirzepatideFile(token: string) {
  if (!/^[A-Za-z0-9_-]{43}$/.test(token)) throw new Error("This resume link is unavailable or has expired.");
  const uuid = await tirzepatideLpStore.findByResumeToken(token);
  if (!uuid) throw new Error("This resume link is unavailable or has expired.");
  return tirzepatideLpStore.withRecord(uuid, async locked => {
    const record = await locked.read();
    if (!record || record.deferred || !verifiedRecord(record) || record.completedAt || record.resumeConsumedAt || !record.resumeExpiresAt || record.resumeExpiresAt <= Date.now()
      || record.resumeTokenHash !== tirzepatideLpStore.hashCapability(token)) throw new Error("This resume link is unavailable or has expired.");
    record.resumeConsumedAt = Date.now(); record.resumeTokenHash = undefined; record.resumeToken = undefined;
    await locked.save(record);
    return {phase1: record.snapshot, auth: {clientCheckoutUUID: uuid, paymentToken: record.paymentToken, paypalOrderId: record.paypalOrderId!}, status: "paid" as const};
  });
}

export function tirzepatidePaymentReference(record: TirzepatideLpOrderRecord) {
  const payment = record.verifiedPayment;
  if (!payment) throw new Error("Payment is not confirmed.");
  return {order_id: payment.paypalOrderId, capture_id: payment.captureId, amount_cents: cents(payment.amount),
    ...(record.provider ? {payment_processor: record.provider} : {}),
    shipping_fee_cents: cents(payment.shipping_fee), currency: payment.currency, environment: payment.mode,
    capture_status: payment.status, is_test: payment.is_test, paid_at: new Date(payment.verifiedAt).toISOString(), shipping: payment.shipping};
}

export async function completeTirzepatideFile(auth: TirzepatideLpCaptureInput, rawMedical: unknown) {
  const receipt = await tirzepatideLpPayment.status(auth);
  if (receipt.status !== "COMPLETED") throw new Error("Please complete payment before submitting your medical file.");
  const {validateTirzepatideMedical} = await import("./tirzepatideLpMedical");
  const deliver = await tirzepatideLpStore.withRecord(auth.clientCheckoutUUID, async locked => {
    const record = await locked.read();
    if (!record || record.deferred || !verifiedRecord(record) || record.paymentToken !== auth.paymentToken || record.paypalOrderId !== auth.paypalOrderId) throw new Error("Your saved file is unavailable.");
    const deliver = record.verifiedPayment!.mode === "live" && !record.verifiedPayment!.is_test && receipt.mode === "live" && !receipt.is_test;
    if (record.completedAt) return deliver;
    record.medical = validateTirzepatideMedical(rawMedical, record.snapshot);
    record.completedAt = Date.now(); record.nextSweepAt = deliver ? Date.now() : Number.MAX_SAFE_INTEGER;
    record.resumeToken = undefined; record.resumeTokenHash = undefined; record.resumeConsumedAt ??= Date.now();
    await locked.save(record); // Durable medical/consent/signature data before patient confirmation.
    return deliver;
  });
  if (deliver) kickTirzepatideDelivery(auth.clientCheckoutUUID);
  return {status: "completed" as const};
}

export async function getTirzepatideDelivery() {
  const {createTirzepatideLpDelivery} = await import("./tirzepatideLpDelivery");
  const {generateTirzepatideDocuments, tirzepatideLpDocuments} = await import("./tirzepatideLpDocuments");
  const {completedPayload, validateTirzepatideMedical} = await import("./tirzepatideLpMedical");
  return createTirzepatideLpDelivery({store: tirzepatideLpStore,
    keragonUrl: () => process.env.KERAGON_TIRZ_LP_WEBHOOK_URL, ghlUrl: () => process.env.GHL_INTAKE_WEBHOOK_URL,
    preparePaidPayload: async record => {
      if (!record.verifiedPayment) throw new Error("Payment is not confirmed.");
      return tirzepatidePaidPayload(record.snapshot, record.internalOrderUUID, tirzepatidePaymentReference(record),
        new Date(record.verifiedPayment.verifiedAt).toISOString());
    },
    prepareMedicalPayload: async record => {
      if (!record.completedAt || !record.publicOrigin) throw new Error("Medical file is unavailable.");
      const input = {phase1: record.snapshot, medical: validateTirzepatideMedical(record.medical, record.snapshot),
        order_id: record.internalOrderUUID, payment: tirzepatidePaymentReference(record), submitted_at: new Date(record.completedAt).toISOString()};
      const documents = await generateTirzepatideDocuments(input, tirzepatideLpDocuments, record.publicOrigin);
      record.documents = {...documents}; return completedPayload({...input, documents});
    },
  });
}

export function kickTirzepatideDelivery(uuid: string) {
  // Immediate start is best effort, not a retry timer. Durable deadlines are swept after publish.
  void getTirzepatideDelivery().then(delivery => delivery.process(uuid)).catch(() => {
    /* Record remains due for the authenticated worker; no PHI/error logging. */
  });
}
