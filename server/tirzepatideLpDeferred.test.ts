import { createHash, randomBytes, randomUUID } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DEFERRED_BILLING_CONSENT, DEFERRED_BILLING_CONSENT_VERSION } from "../shared/tirzepatideDeferred";
import { validateTirzepatidePhase1 } from "./tirzepatideLpModel";
import { validateTirzepatideMedical } from "./tirzepatideLpMedical";
import { type TirzepatideLpLockedRecord } from "./tirzepatideLpPayment";
import {
  createTirzepatideLpDeferredService, type DeferredAuth, type DeferredBinding,
  type DeferredChargeRequest, type DeferredChargeResult, type DeferredEnrollmentRequest,
  type DeferredEnrollmentResult, type DeferredReconcileRequest, type DeferredReconcileResult,
  type DeferredStore, type TirzepatideLpDeferredAdapter, type TirzepatideLpDeferredRecord,
} from "./tirzepatideLpDeferred";

// Entirely synthetic fixtures. No real store, provider, network, runtime singleton, or app startup.
const NOW = Date.parse("2026-12-17T12:00:00Z");
const HPF = "735be51c-350a-4d91-af8a-f26300804a9b";
const VAULT = "MOCK_GATEWAY_VAULT_ONLY_001";
const ACTOR = "oauth:medical-reviewer-1";
const CHARGER = "superadmin:2";
const MERCHANT = { mode: "sandbox" as const, siteId: "synthetic-site-001", clientIdHash: createHash("sha256").update("synthetic-client").digest("hex") };
const consent = { accepted: true as const, version: DEFERRED_BILLING_CONSENT_VERSION, totalCents: 16134 };
const medical = {
  current_medications: [], medications_none: true, allergies_text: "", allergies_none: true,
  gastroparesis: "No", kidney_disease: "No", diabetic_retinopathy: "No", prior_weight_loss_surgery: "No",
  pregnancy_plans: "No", consent_telehealth: true, consent_compounded: true, consent_terms_privacy: true,
  signature_typed_name: "Synthetic Patient",
};
const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v));
function record(): TirzepatideLpDeferredRecord {
  const internalOrderUUID = randomUUID();
  return {
    internalOrderUUID, clientCheckoutUUID: randomUUID(), paymentToken: randomBytes(32).toString("base64url"), fingerprint: "synthetic-fingerprint",
    provider: "netvalve", snapshot: validateTirzepatidePhase1({
      first_name: "Synthetic", last_name: "Patient", email: "synthetic@example.invalid", phone: "(555) 555-0100", date_of_birth: "1985-01-15",
      state: "Georgia", biological_sex: "Female", primary_goal: "Sustainable Weight Loss", pregnancy_breastfeeding: "No",
      height_feet: 5, height_inches: 6, weight_lbs: 200, goal_weight_lbs: 160, medical_conditions: [],
      recent_upcoming_surgery: "No", surgery_details: "", prior_glp1_use: "Never Taken", medication_choice: "Tirzepatide", plan: "monthly",
      shipping_address_line1: "123 Synthetic Street", shipping_address_line2: "", shipping_city: "Atlanta", shipping_state: "Georgia", shipping_zip: "30301",
    }),
    plan: "monthly", medicationCents: 14900, shippingCents: 1234, totalCents: 16134,
    mode: "sandbox", is_test: true, demo_mode: false, createdAt: NOW, createRequestId: randomUUID(), captureRequestId: randomUUID(),
    state: "ready", paypalOrderId: `NV${internalOrderUUID.replace(/-/g, "").toUpperCase()}`, createAttempts: 0, captureAttempts: 0,
    firstCreateAttemptAt: NOW, netvalve: { siteId: MERCHANT.siteId, clientIdHash: MERCHANT.clientIdHash },
  };
}
class MemoryStore implements DeferredStore {
  records = new Map<string, string>();
  saves: TirzepatideLpDeferredRecord[] = [];
  queues = new Map<string, Promise<unknown>>();
  configured = true;
  sourceCap = 1000;
  failSave?: (r: TirzepatideLpDeferredRecord) => boolean;
  seed(r: TirzepatideLpDeferredRecord) { this.records.set(r.clientCheckoutUUID, JSON.stringify(r)); }
  get(key: string) { return JSON.parse(this.records.get(key)!) as TirzepatideLpDeferredRecord; }
  isConfigured() { return this.configured; }
  async findByOrderUUID(id: string) {
    return [...this.records.keys()].find(key => this.get(key).internalOrderUUID === id) ?? null;
  }
  async list(limit: number) {
    return [...this.records.keys()].map(key => this.get(key)).sort((a, b) => b.createdAt - a.createdAt).slice(0, Math.min(limit, this.sourceCap));
  }
  async withRecord<T>(key: string, work: (l: TirzepatideLpLockedRecord<TirzepatideLpDeferredRecord>) => Promise<T>): Promise<T> {
    const pending = (this.queues.get(key) ?? Promise.resolve()).catch(() => undefined).then(() => work({
      read: async () => this.records.has(key) ? this.get(key) : null,
      save: async r => {
        if (this.failSave?.(r)) throw new Error("PRIVATE ENCRYPTED STORAGE FAILURE");
        // Each save commits its serialized copy immediately, including when work later throws.
        this.seed(r); this.saves.push(clone(r));
      },
    }));
    this.queues.set(key, pending); return pending;
  }
}
const extractBinding = (r: DeferredBinding): DeferredBinding => ({ mode: r.mode, siteId: r.siteId, clientIdHash: r.clientIdHash,
  orderId: r.orderId, paypalOrderId: r.paypalOrderId, totalCents: r.totalCents, shippingCents: r.shippingCents, currency: r.currency });
function harness() {
  const store = new MemoryStore(), seed = record(); store.seed(seed);
  const auth: DeferredAuth = { clientCheckoutUUID: seed.clientCheckoutUUID, paymentToken: seed.paymentToken, paypalOrderId: seed.paypalOrderId! };
  let ready = { ...MERCHANT, verifiedEnrollment: true, verifiedCharging: true };
  let enrollmentOverride: ((r: DeferredEnrollmentResult) => unknown) | undefined;
  let chargeOverride: ((r: DeferredChargeResult) => unknown) | undefined;
  let reconcileOverride: ((r: DeferredReconcileResult) => unknown) | undefined;
  let enrollmentFailure = false, chargeFailure = false, inquiryFailure = false;
  let enrollmentHang = false, chargeHang = false;
  const enrollment = vi.fn(async (input: DeferredEnrollmentRequest) => {
    const committed = store.get(seed.clientCheckoutUUID);
    expect(committed.deferred?.status).toBe("setup_uncertain"); expect(committed.state).toBe("ready");
    expect(committed.deferred?.setupAttemptId).toBe(input.attemptId); expect(committed.deferred?.setupClaimedAt).toBe(NOW);
    expect(JSON.stringify(committed)).not.toContain(HPF); expect(input.hpfToken).toBe(HPF); expect(Object.isFrozen(input)).toBe(true);
    if (enrollmentHang) return new Promise<DeferredEnrollmentResult>(() => {});
    if (enrollmentFailure) throw new Error("PRIVATE PROVIDER CARD PAN 4111111111111111");
    const result: DeferredEnrollmentResult = { kind: "vault_enrollment_no_payment", binding: extractBinding(input),
      proof: { noAuthorization: true, noCharge: true, noHold: true }, token: VAULT, tokenType: "GATEWAY_TOKEN",
      card: { brand: "Visa", last4: "1111", expiryMonth: "12", expiryYear: "2028" } };
    return (enrollmentOverride ? enrollmentOverride(result) : result) as DeferredEnrollmentResult;
  });
  const charge = vi.fn(async (input: DeferredChargeRequest) => {
    const committed = store.get(seed.clientCheckoutUUID);
    expect(committed.deferred?.status).toBe("charge_uncertain"); expect(committed.state).toBe("capture_uncertain");
    expect(committed.captureAttempts).toBe(1); expect(committed.deferred?.chargeAttemptId).toBe(input.attemptId);
    expect(input.vaultToken).toBe(VAULT); expect(input.tokenType).toBe("GATEWAY_TOKEN"); expect(Object.isFrozen(input)).toBe(true);
    if (chargeHang) return new Promise<DeferredChargeResult>(() => {});
    if (chargeFailure) throw new Error("PRIVATE LOST ACKNOWLEDGMENT");
    const result: DeferredChargeResult = { binding: extractBinding(input), outcome: "approved", transactionId: "100001" };
    return (chargeOverride ? chargeOverride(result) : result) as DeferredChargeResult;
  });
  const inquiry = vi.fn(async (input: DeferredReconcileRequest) => {
    expect(store.get(seed.clientCheckoutUUID).netvalveTransactionId).toBe(input.transactionId);
    expect(Object.keys(input)).not.toContain("vaultToken"); expect(Object.isFrozen(input)).toBe(true);
    if (inquiryFailure) throw new Error("PRIVATE INQUIRY BODY");
    const transactionId = input.transactionId ?? "100001";
    const result: DeferredReconcileResult = { kind: "independent_payment_verification", independentlyVerified: true, binding: extractBinding(input),
      transactionId, outcome: "paid", payment: { provider: "netvalve", status: "COMPLETED", internalOrderUUID: input.orderId,
        paypalOrderId: input.paypalOrderId, captureId: transactionId, amount: (input.totalCents / 100).toFixed(2),
        shipping_fee: (input.shippingCents / 100).toFixed(2), currency: "USD", mode: "sandbox", is_test: true, verifiedAt: NOW } };
    return (reconcileOverride ? reconcileOverride(result) : result) as DeferredReconcileResult;
  });
  const adapter: TirzepatideLpDeferredAdapter = { readiness: vi.fn(async () => clone(ready)), enroll: enrollment, charge, reconcile: inquiry };
  const deps = { store, adapter, now: () => NOW, timeoutMs: 20 };
  const service = createTirzepatideLpDeferredService(deps);
  return { store, seed, auth, adapter, service, deps, enrollment, charge, inquiry,
    get current() { return store.get(seed.clientCheckoutUUID); },
    replace(change: Partial<TirzepatideLpDeferredRecord>) { store.seed({ ...store.get(seed.clientCheckoutUUID), ...change }); },
    ready(change: Partial<typeof ready>) { ready = { ...ready, ...change }; },
    enrollmentOverride(fn: typeof enrollmentOverride) { enrollmentOverride = fn; }, chargeOverride(fn: typeof chargeOverride) { chargeOverride = fn; },
    reconcileOverride(fn: typeof reconcileOverride) { reconcileOverride = fn; },
    failEnrollment(hang = false) { enrollmentFailure = true; enrollmentHang = hang; }, failCharge(hang = false) { chargeFailure = true; chargeHang = hang; },
    failInquiry(fail = true) { inquiryFailure = fail; },
  };
}
async function enrolled(h: ReturnType<typeof harness>) { await h.service.begin(h.auth, consent); return h.service.enroll(h.auth, HPF); }
async function medicalReady(h: ReturnType<typeof harness>) { await enrolled(h); return h.service.submitMedical(h.auth, medical); }
async function approvedMedical(h: ReturnType<typeof harness>) {
  await medicalReady(h); return h.service.recordMedicalApproval(h.seed.internalOrderUUID, ACTOR, { reference: "clinical-review-001" });
}
afterEach(() => { vi.unstubAllEnvs(); vi.restoreAllMocks(); });

describe("fail-closed readiness and immutable consent", () => {
  it("never enables the missing adapter from environment or performs network calls", async () => {
    const h = harness(), network = vi.spyOn(globalThis, "fetch").mockRejectedValue(new Error("NO NETWORK"));
    vi.stubEnv("TIRZ_LP_DEFERRED_ENABLED", "true"); vi.stubEnv("TIRZ_LP_NETVALVE_SANDBOX_API_KEY", "fake-key");
    const service = createTirzepatideLpDeferredService({ store: h.store });
    expect(await service.readiness()).toMatchObject({ mode: "sandbox", enrollmentEnabled: false, chargingEnabled: false });
    await expect(service.begin(h.auth, consent)).rejects.toMatchObject({ code: "not_configured" });
    expect(h.current.deferred).toBeUndefined(); expect(h.store.saves).toHaveLength(0); expect(network).not.toHaveBeenCalled();
  });
  it("begin stores exact consent but no notification, card, claim, or checkout payment", async () => {
    const h = harness(); const result = await h.service.begin(h.auth, consent);
    expect(result).toMatchObject({ status: "awaiting_card_setup", cardSaved: false, paymentVerified: false, totalCents: 16134, shippingCents: 1234 });
    expect(h.current.deferred?.consent).toEqual({ version: DEFERRED_BILLING_CONSENT_VERSION, text: DEFERRED_BILLING_CONSENT, acceptedAt: NOW, totalCents: 16134, currency: "USD" });
    expect(h.current.state).toBe("ready"); expect(h.current.deferred?.notifications).toEqual([]);
    expect(h.enrollment).not.toHaveBeenCalled(); expect(h.charge).not.toHaveBeenCalled(); expect(h.inquiry).not.toHaveBeenCalled();
    const persisted = h.current; await h.service.begin(h.auth, consent); expect(h.current).toEqual(persisted);
  });
  it.each([{ accepted: false }, { accepted: "true" }, { totalCents: 0 }, { totalCents: -1 }, { totalCents: 16135 }, { version: "old" }, { actor: "superadmin:1" }])
    ("rejects false, stale, changed or client-injected consent %j", async change => {
      const h = harness(); await expect(h.service.begin(h.auth, { ...consent, ...change } as any)).rejects.toBeDefined();
      expect(h.current.deferred).toBeUndefined(); expect(h.enrollment).not.toHaveBeenCalled();
    });
  it.each([{ paymentToken: "a".repeat(43) }, { clientCheckoutUUID: randomUUID() }, { paypalOrderId: `NV${"A".repeat(32)}` }, { actor: CHARGER }])
    ("denies wrong or extra auth %j without modifying the order", async change => {
      const h = harness(); await expect(h.service.begin({ ...h.auth, ...change } as any, consent)).rejects.toBeDefined(); expect(h.store.saves).toHaveLength(0);
    });
  it("uses capabilities for enrollment, status and medical submission, not a provider order ID alone", async () => {
    const h = harness(); await enrolled(h); const wrong = { ...h.auth, paymentToken: "x".repeat(43) };
    for (const call of [() => h.service.enroll(wrong, HPF), () => h.service.patientStatus(wrong), () => h.service.submitMedical(wrong, medical)])
      await expect(call()).rejects.toMatchObject({ code: "invalid_token" });
    expect(h.enrollment).toHaveBeenCalledTimes(1); expect(h.current.medical).toBeUndefined();
  });
  it("unavailable enrollment does not create an uncertain claim or pretend card saved", async () => {
    const h = harness(); await h.service.begin(h.auth, consent); h.ready({ verifiedEnrollment: false });
    await expect(h.service.enroll(h.auth, HPF)).rejects.toMatchObject({ code: "not_configured" });
    expect(h.current.deferred?.status).toBe("awaiting_card_setup"); expect(h.current.deferred?.setupAttemptId).toBeUndefined();
    expect((await h.service.patientStatus(h.auth)).cardSaved).toBe(false);
  });
  it("cross-merchant readiness is rejected before setup or charge claim", async () => {
    const h = harness(); h.ready({ siteId: "other-merchant" });
    await expect(h.service.begin(h.auth, consent)).rejects.toMatchObject({ code: "payment_binding_rejected" }); expect(h.store.saves).toHaveLength(0);
    h.ready({ siteId: MERCHANT.siteId }); await approvedMedical(h); h.ready({ clientIdHash: "f".repeat(64) });
    await expect(h.service.approve(h.seed.internalOrderUUID, CHARGER)).rejects.toMatchObject({ code: "payment_binding_rejected" });
    expect(h.current.deferred?.chargeAttemptId).toBeUndefined(); expect(h.charge).not.toHaveBeenCalled();
  });
});

describe("no-authorization enrollment and durable notifications", () => {
  it("persists a genuine gateway vault once; produces order received only after enrollment and no money operation", async () => {
    const h = harness(); const result = await enrolled(h);
    expect(result).toMatchObject({ status: "pending_medical_review", cardSaved: true, paymentVerified: false, card: { brand: "visa", last4: "1111" } });
    expect(h.current.state).toBe("ready"); expect(h.current.deferred?.vault).toMatchObject({ token: VAULT, tokenType: "GATEWAY_TOKEN", siteId: MERCHANT.siteId });
    expect(h.current.deferred?.notifications).toEqual([{ key: `${h.seed.internalOrderUUID}:order_received:v1`, kind: "order_received", status: "mocked", createdAt: NOW }]);
    expect(h.store.saves.some(r => r.deferred?.notifications.some(n => n.status === "queued"))).toBe(true);
    expect(JSON.stringify(h.store.saves)).not.toContain(HPF); expect(h.charge).not.toHaveBeenCalled(); expect(h.inquiry).not.toHaveBeenCalled();
    await h.service.enroll(h.auth, HPF); expect(h.enrollment).toHaveBeenCalledTimes(1); expect(h.current.deferred?.notifications).toHaveLength(1);
  });
  it.each([
    (r: any) => ({ ...r, proof: { ...r.proof, noAuthorization: false } }),
    (r: any) => ({ ...r, proof: { ...r.proof, noCharge: false } }),
    (r: any) => ({ ...r, proof: { ...r.proof, noHold: false } }),
    (r: any) => ({ ...r, kind: "zero_dollar_authorization" }),
    (r: any) => ({ ...r, tokenType: "HPF_TOKEN" }),
    (r: any) => ({ ...r, token: HPF }),
    (r: any) => ({ ...r, token: "4111111111111111" }),
    (r: any) => ({ ...r, binding: { ...r.binding, siteId: "other-merchant" } }),
    (r: any) => ({ ...r, binding: { ...r.binding, totalCents: -1 } }),
    (r: any) => ({ ...r, binding: { ...r.binding, currency: "EUR" } }),
    (r: any) => ({ ...r, card: { ...r.card, cvv: "123", pan: "4111111111111111" } }),
    (r: any) => ({ ...r, card: [] }),
    (r: any) => ({ ...r, card: { ...r.card, brand: "unverified_brand" } }),
    (r: any) => ({ ...r, card: { ...r.card, last4: "abcd" } }),
    (r: any) => ({ ...r, card: { ...r.card, expiryMonth: "13" } }),
    (r: any) => ({ ...r, card: { ...r.card, expiryYear: "2025" } }),
    (r: any) => ({ ...r, raw: { pan: "4111111111111111" } }),
  ])("keeps malformed or false-proof setup permanently uncertain %#", async mutate => {
    const h = harness(); h.enrollmentOverride(mutate); expect(await enrolled(h)).toMatchObject({ status: "setup_uncertain", cardSaved: false });
    expect(h.current.deferred?.vault).toBeUndefined(); expect(h.current.deferred?.notifications).toEqual([]); expect(h.current.state).toBe("ready");
    const restart = createTirzepatideLpDeferredService(h.deps); await restart.enroll(h.auth, HPF); expect(h.enrollment).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(h.store.saves)).not.toContain("4111111111111111"); expect(JSON.stringify(h.store.saves)).not.toContain(HPF);
  });
  it.each([false, true])("unknown enrollment is never retried, even on restart (hang=%s)", async hang => {
    const h = harness(); h.failEnrollment(hang); await enrolled(h);
    const restart = createTirzepatideLpDeferredService(h.deps); await restart.begin(h.auth, consent); await restart.enroll(h.auth, HPF);
    expect(h.enrollment).toHaveBeenCalledTimes(1); expect(h.current.deferred?.status).toBe("setup_uncertain");
  });
  it("serializes concurrent enrollments across service instances", async () => {
    const h = harness(); await h.service.begin(h.auth, consent); const other = createTirzepatideLpDeferredService(h.deps);
    await Promise.all([h.service.enroll(h.auth, HPF), other.enroll(h.auth, HPF), h.service.enroll(h.auth, HPF)]);
    expect(h.enrollment).toHaveBeenCalledTimes(1); expect(h.current.deferred?.notifications).toHaveLength(1);
  });
  it("does not call enrollment when durable setup save fails", async () => {
    const h = harness(); await h.service.begin(h.auth, consent); h.store.failSave = r => r.deferred?.status === "setup_uncertain";
    await expect(h.service.enroll(h.auth, HPF)).rejects.toMatchObject({ code: "storage_unavailable" }); expect(h.enrollment).not.toHaveBeenCalled();
  });
});

describe("actual medical validator and separate recorded medical approval", () => {
  it("requires a genuine vault before clinical submission", async () => {
    const h = harness(); await h.service.begin(h.auth, consent);
    await expect(h.service.submitMedical(h.auth, medical)).rejects.toMatchObject({ code: "medical_required" }); expect(h.current.medical).toBeUndefined();
  });
  it("stores only the real validator result and submits idempotently", async () => {
    const h = harness(); await enrolled(h); await h.service.submitMedical(h.auth, medical);
    expect(h.current.medical).toEqual(validateTirzepatideMedical(medical, h.seed.snapshot)); expect(h.current.state).toBe("ready");
    const before = h.current; await h.service.submitMedical(h.auth, medical); expect(h.current).toEqual(before);
    await expect(h.service.submitMedical(h.auth, { ...medical, optional_notes: "changed file" })).rejects.toMatchObject({ code: "terminal_order" });
  });
  it.each([{ signature_typed_name: "One" }, { pregnancy_plans: "" }, { consent_compounded: false }, { medications_none: false }, { cvv: "123" }, { flagged_details: [] }])
    ("rejects invalid real-schema medical fixture %j", async change => {
      const h = harness(); await enrolled(h); await expect(h.service.submitMedical(h.auth, { ...medical, ...change })).rejects.toMatchObject({ code: "invalid_input" });
      expect(h.current.medical).toBeUndefined(); expect(h.current.deferred?.medicalSubmittedAt).toBeUndefined();
    });
  it("honors conditional Phase 1 details required by the real validator", async () => {
    const h = harness(); h.replace({ snapshot: { ...h.seed.snapshot, medical_conditions: ["Pancreatitis"] } }); await enrolled(h);
    await expect(h.service.submitMedical(h.auth, medical)).rejects.toMatchObject({ code: "invalid_input" });
    await h.service.submitMedical(h.auth, { ...medical, flagged_details: { conditions: "Managed by doctor" } });
    expect(h.current.deferred?.status).toBe("pending_approval");
  });
  it("blocks payment until medical data and a separate actor/reference review are recorded", async () => {
    const h = harness(); await enrolled(h);
    await expect(h.service.approve(h.seed.internalOrderUUID, CHARGER)).rejects.toMatchObject({ code: "medical_required" });
    await h.service.submitMedical(h.auth, medical);
    expect((await h.service.detail(h.seed.internalOrderUUID)).canApprove).toBe(false);
    await expect(h.service.approve(h.seed.internalOrderUUID, CHARGER)).rejects.toMatchObject({ code: "medical_approval_required" });
    await expect(h.service.recordMedicalApproval(h.seed.internalOrderUUID, ACTOR, { reference: " " })).rejects.toMatchObject({ code: "invalid_input" });
    await h.service.recordMedicalApproval(h.seed.internalOrderUUID, ACTOR, { reference: "review-001" });
    expect(h.current.deferred?.medicalApproval).toEqual({ at: NOW, actor: ACTOR, reference: "review-001" }); expect(h.charge).not.toHaveBeenCalled();
    expect((await h.service.detail(h.seed.internalOrderUUID)).canApprove).toBe(true);
  });
  it("revalidates stored clinical data before approval and never trusts a timestamp alone", async () => {
    const h = harness(); await approvedMedical(h); h.replace({ medical: { ...h.current.medical, consent_telehealth: false } });
    await expect(h.service.approve(h.seed.internalOrderUUID, CHARGER)).rejects.toMatchObject({ code: "medical_required" }); expect(h.charge).not.toHaveBeenCalled();
  });
  it.each(["patient", "system", "oauth:bad\nactor", "", "A".repeat(129)])("rejects unsafe server actor syntax %j", async actor => {
    const h = harness(); await medicalReady(h);
    await expect(h.service.recordMedicalApproval(h.seed.internalOrderUUID, actor, { reference: "review-001" })).rejects.toMatchObject({ code: "invalid_input" });
    await expect(h.service.approve(h.seed.internalOrderUUID, actor)).rejects.toMatchObject({ code: "invalid_input" });
    expect(h.current.deferred?.medicalApproval).toBeUndefined();
  });
});

describe("single durable charge and independent verification", () => {
  it("charges once only after medical approval and queues payment receipt only when independently paid", async () => {
    const h = harness(); await approvedMedical(h); const result = await h.service.approve(h.seed.internalOrderUUID, CHARGER);
    expect(result).toMatchObject({ status: "paid", canApprove: false, canReject: false }); expect(h.current.state).toBe("verified");
    expect(h.charge).toHaveBeenCalledTimes(1); expect(h.inquiry).toHaveBeenCalledTimes(1);
    expect(h.current.deferred?.notifications.map(n => [n.kind, n.status])).toEqual([["order_received", "mocked"], ["payment_received", "mocked"]]);
    for (const saved of h.store.saves) if (saved.deferred?.notifications.some(n => n.kind === "payment_received")) expect(saved.verifiedPayment).toBeDefined();
    expect(await h.service.patientStatus(h.auth)).toMatchObject({ status: "paid", cardSaved: true, paymentVerified: true });
    const before = h.current; await h.service.submitMedical(h.auth, { invalid: true }); expect(h.current).toEqual(before);
    const restart = createTirzepatideLpDeferredService(h.deps);
    await restart.approve(h.seed.internalOrderUUID, CHARGER); await restart.reconcile(h.seed.internalOrderUUID, CHARGER);
    expect(h.charge).toHaveBeenCalledTimes(1); expect(h.inquiry).toHaveBeenCalledTimes(1); expect(h.current.deferred?.notifications).toHaveLength(2);
    expect(h.current.deferred?.activities.filter(a => a.action === "payment_verified")).toHaveLength(1);
  });
  it("concurrent approve requests and restart can claim only one charge under the same store lock", async () => {
    const h = harness(); await approvedMedical(h); const other = createTirzepatideLpDeferredService(h.deps);
    const results = await Promise.all([h.service.approve(h.seed.internalOrderUUID, CHARGER), other.approve(h.seed.internalOrderUUID, "oauth:3"), h.service.approve(h.seed.internalOrderUUID, CHARGER)]);
    expect(results.every(r => r.status === "paid")).toBe(true); expect(h.charge).toHaveBeenCalledTimes(1);
    expect(h.current.deferred?.activities.filter(a => a.action === "charge_claimed")).toHaveLength(1);
  });
  it("unavailable charging leaves pending approval, not charge uncertain", async () => {
    const h = harness(); await approvedMedical(h); h.ready({ verifiedCharging: false });
    await expect(h.service.approve(h.seed.internalOrderUUID, CHARGER)).rejects.toMatchObject({ code: "not_configured" });
    expect(h.current.deferred?.status).toBe("pending_approval"); expect(h.current.deferred?.chargeAttemptId).toBeUndefined(); expect(h.current.captureAttempts).toBe(0);
  });
  it("a failed durable charge claim prevents any adapter charge", async () => {
    const h = harness(); await approvedMedical(h); h.store.failSave = r => r.deferred?.status === "charge_uncertain";
    await expect(h.service.approve(h.seed.internalOrderUUID, CHARGER)).rejects.toMatchObject({ code: "storage_unavailable" }); expect(h.charge).not.toHaveBeenCalled();
    expect(h.current.deferred?.status).toBe("pending_approval");
  });
  it.each([false, true])("unknown charge is permanently non-replayable even after restart (hang=%s)", async hang => {
    const h = harness(); await approvedMedical(h); h.failCharge(hang); h.failInquiry();
    expect((await h.service.approve(h.seed.internalOrderUUID, CHARGER)).status).toBe("charge_uncertain");
    const restart = createTirzepatideLpDeferredService(h.deps); await restart.approve(h.seed.internalOrderUUID, CHARGER); await restart.reconcile(h.seed.internalOrderUUID, CHARGER);
    expect(h.charge).toHaveBeenCalledTimes(1); expect(h.inquiry).toHaveBeenCalledTimes(1); expect(h.current.deferred?.notifications).toHaveLength(1);
    await expect(restart.reject(h.seed.internalOrderUUID, CHARGER, "Not approved")).rejects.toMatchObject({ code: "terminal_order" });
  });
  it("recovers a lost charge response by committed order/attempt, saving its reference before paid without replay", async () => {
    const h = harness(); await approvedMedical(h); h.failCharge();
    expect((await h.service.approve(h.seed.internalOrderUUID, CHARGER)).status).toBe("charge_uncertain");
    expect(h.current.netvalveTransactionId).toBeUndefined();
    const attemptId = h.current.deferred!.chargeAttemptId;
    const restart = createTirzepatideLpDeferredService(h.deps);
    expect((await restart.reconcile(h.seed.internalOrderUUID, CHARGER)).status).toBe("paid");
    expect(h.inquiry).toHaveBeenCalledWith(expect.objectContaining({ orderId: h.seed.internalOrderUUID, attemptId }));
    expect(h.inquiry.mock.calls[0][0]).not.toHaveProperty("transactionId");
    expect(h.store.saves.some(r => r.netvalveTransactionId === "100001" && r.deferred?.status === "charge_uncertain" && !r.verifiedPayment)).toBe(true);
    await restart.approve(h.seed.internalOrderUUID, CHARGER); await restart.reconcile(h.seed.internalOrderUUID, CHARGER);
    expect(h.charge).toHaveBeenCalledTimes(1); expect(h.inquiry).toHaveBeenCalledTimes(1);
    expect(h.current.deferred?.activities.filter(a => a.action === "transaction_reference_recovered")).toHaveLength(1);
  });
  it.each([
    (r: any) => ({ ...r, transactionId: "not-native" }),
    (r: any) => ({ ...r, independentlyVerified: false }),
    (r: any) => ({ ...r, binding: { ...r.binding, orderId: randomUUID() } }),
    (r: any) => ({ ...r, payment: { ...r.payment, amount: "1.00" } }),
    (r: any) => ({ ...r, payment: { ...r.payment, captureId: "100002" } }),
  ])("never pins an invalid recovered paid reference %#", async mutate => {
    const h = harness(); await approvedMedical(h); h.failCharge(); await h.service.approve(h.seed.internalOrderUUID, CHARGER);
    h.reconcileOverride(mutate); expect((await h.service.reconcile(h.seed.internalOrderUUID, CHARGER)).status).toBe("charge_uncertain");
    expect(h.current.netvalveTransactionId).toBeUndefined(); expect(h.current.verifiedPayment).toBeUndefined(); expect(h.charge).toHaveBeenCalledTimes(1);
  });
  it("an approved charge envelope is not paid; only explicit reconciliation can resolve a lost inquiry", async () => {
    const h = harness(); await approvedMedical(h); h.failInquiry(); await h.service.approve(h.seed.internalOrderUUID, CHARGER);
    expect(h.current.deferred?.status).toBe("charge_uncertain"); expect(h.current.verifiedPayment).toBeUndefined();
    const inquiryCount = h.inquiry.mock.calls.length; await h.service.approve(h.seed.internalOrderUUID, CHARGER); await h.service.patientStatus(h.auth);
    expect(h.inquiry).toHaveBeenCalledTimes(inquiryCount); h.failInquiry(false);
    const restart = createTirzepatideLpDeferredService(h.deps); expect((await restart.reconcile(h.seed.internalOrderUUID, CHARGER)).status).toBe("paid");
    expect(h.charge).toHaveBeenCalledTimes(1); expect(h.current.deferred?.notifications).toHaveLength(2);
  });
  it.each([
    (r: any) => ({ ...r, independentlyVerified: false }), (r: any) => ({ ...r, kind: "charge_response" }),
    (r: any) => ({ ...r, binding: { ...r.binding, siteId: "other-merchant" } }),
    (r: any) => ({ ...r, binding: { ...r.binding, orderId: randomUUID() } }),
    (r: any) => ({ ...r, binding: { ...r.binding, currency: "EUR" } }),
    (r: any) => ({ ...r, binding: { ...r.binding, totalCents: 0 } }),
    (r: any) => ({ ...r, transactionId: "100002" }),
    (r: any) => ({ ...r, payment: { ...r.payment, amount: "-161.34" } }),
    (r: any) => ({ ...r, payment: { ...r.payment, shipping_fee: "0.00" } }),
    (r: any) => ({ ...r, payment: { ...r.payment, currency: "EUR" } }),
    (r: any) => ({ ...r, payment: { ...r.payment, captureId: "100002" } }),
    (r: any) => ({ ...r, payment: { ...r.payment, internalOrderUUID: randomUUID() } }),
    (r: any) => ({ ...r, payment: { ...r.payment, mode: "live", is_test: false } }),
    (r: any) => ({ ...r, payment: { ...r.payment, pan: "4111111111111111" } }),
  ])("never marks paid for malformed independent verification %#", async mutate => {
    const h = harness(); await approvedMedical(h); h.reconcileOverride(mutate); await h.service.approve(h.seed.internalOrderUUID, CHARGER);
    expect(h.current.deferred?.status).toBe("charge_uncertain"); expect(h.current.verifiedPayment).toBeUndefined();
    expect(h.current.deferred?.notifications).toHaveLength(1); expect((await h.service.patientStatus(h.auth)).paymentVerified).toBe(false);
  });
  it("does not trust a cross-merchant charge response or persist its reference", async () => {
    const h = harness(); await approvedMedical(h); h.chargeOverride(r => ({ ...r, binding: { ...r.binding, siteId: "other-site" } }));
    await h.service.approve(h.seed.internalOrderUUID, CHARGER); expect(h.current.netvalveTransactionId).toBeUndefined();
    expect(h.current.deferred?.status).toBe("charge_uncertain"); expect(h.inquiry).not.toHaveBeenCalled();
  });
  it("durably retains the reference even if final verified save fails, then reconciles without another charge", async () => {
    const h = harness(); await approvedMedical(h); h.store.failSave = r => !!r.verifiedPayment;
    await expect(h.service.approve(h.seed.internalOrderUUID, CHARGER)).rejects.toMatchObject({ code: "storage_unavailable" });
    expect(h.current.netvalveTransactionId).toBe("100001"); expect(h.current.deferred?.status).toBe("charge_uncertain");
    h.store.failSave = undefined; await createTirzepatideLpDeferredService(h.deps).reconcile(h.seed.internalOrderUUID, CHARGER);
    expect(h.current.deferred?.status).toBe("paid"); expect(h.charge).toHaveBeenCalledTimes(1);
  });
  it("a definitive decline is terminal and never generates a payment receipt", async () => {
    const h = harness(); await approvedMedical(h); h.chargeOverride(r => ({ ...r, outcome: "declined" }));
    expect((await h.service.approve(h.seed.internalOrderUUID, CHARGER)).status).toBe("declined");
    await h.service.approve(h.seed.internalOrderUUID, CHARGER); await h.service.reconcile(h.seed.internalOrderUUID, CHARGER);
    expect(h.current.state).toBe("declined"); expect(h.current.deferred?.notifications).toHaveLength(1); expect(h.charge).toHaveBeenCalledTimes(1); expect(h.inquiry).not.toHaveBeenCalled();
  });
});

describe("terminal rejection, legacy preservation, pagination and privacy", () => {
  it("rejection before charge is terminal with no money operation, including cancellation", async () => {
    const h = harness(); await enrolled(h); const result = await h.service.reject(h.seed.internalOrderUUID, CHARGER, "Medical review not approved");
    expect(result.status).toBe("rejected"); expect(h.current.state).toBe("ready");
    const before = h.current; await h.service.reject(h.seed.internalOrderUUID, CHARGER, "Medical review not approved"); expect(h.current).toEqual(before);
    await expect(h.service.enroll(h.auth, HPF)).rejects.toMatchObject({ code: "terminal_order" });
    await expect(h.service.submitMedical(h.auth, medical)).rejects.toMatchObject({ code: "terminal_order" });
    await expect(h.service.approve(h.seed.internalOrderUUID, CHARGER)).rejects.toMatchObject({ code: "terminal_order" });
    await expect(h.service.reconcile(h.seed.internalOrderUUID, CHARGER)).rejects.toMatchObject({ code: "terminal_order" });
    expect(h.charge).not.toHaveBeenCalled(); expect(h.inquiry).not.toHaveBeenCalled();
  });
  it("rejection winning the lock prevents a concurrent charge", async () => {
    const h = harness(); await approvedMedical(h);
    const result = await Promise.allSettled([h.service.reject(h.seed.internalOrderUUID, CHARGER, "Rejected before charge"), h.service.approve(h.seed.internalOrderUUID, CHARGER)]);
    expect(result[0].status).toBe("fulfilled"); expect(result[1].status).toBe("rejected"); expect(h.charge).not.toHaveBeenCalled(); expect(h.current.deferred?.status).toBe("rejected");
  });
  it("legacy records remain visible and read-only, preserving their exact serialized contents", async () => {
    const h = harness(), legacy = { ...record(), provider: "netvalve" as const, state: "verified" as const, captureAttempts: 1, netvalveTransactionId: "100001" };
    legacy.verifiedPayment = { provider: "netvalve", status: "COMPLETED", internalOrderUUID: legacy.internalOrderUUID, paypalOrderId: legacy.paypalOrderId!, captureId: "100001",
      currency: "USD", amount: "161.34", shipping_fee: "12.34", mode: "sandbox", is_test: true, verifiedAt: NOW };
    h.store.seed(legacy); const before = h.store.records.get(legacy.clientCheckoutUUID);
    const detail = await h.service.detail(legacy.internalOrderUUID);
    expect(detail).toMatchObject({ status: "legacy_paid", canApprove: false, canReject: false, canRecordMedicalApproval: false });
    for (const call of [() => h.service.approve(legacy.internalOrderUUID, CHARGER), () => h.service.reject(legacy.internalOrderUUID, CHARGER, "No"),
      () => h.service.recordMedicalApproval(legacy.internalOrderUUID, ACTOR, { reference: "No" }), () => h.service.reconcile(legacy.internalOrderUUID, CHARGER)])
      await expect(call()).rejects.toMatchObject({ code: "legacy_read_only" });
    expect(h.store.records.get(legacy.clientCheckoutUUID)).toBe(before); expect(h.charge).not.toHaveBeenCalled();
    expect((await h.service.list({ page: 1, pageSize: 10 })).items.map(r => r.status)).toContain("legacy_paid");
  });
  it.each([
    { provider: "paypal" }, { mode: "live", is_test: false }, { currency: "EUR" }, { amount: "1.00" },
    { shipping_fee: "0.00" }, { captureId: "100002" }, { internalOrderUUID: randomUUID() }, { paypalOrderId: "UNBOUND" },
  ])("never labels an inconsistent historical verification as Paid %j", async change => {
    const h = harness(), legacy = { ...record(), state: "verified" as const, captureAttempts: 1, netvalveTransactionId: "100001" };
    legacy.verifiedPayment = { provider: "netvalve", status: "COMPLETED", internalOrderUUID: legacy.internalOrderUUID, paypalOrderId: legacy.paypalOrderId!, captureId: "100001",
      currency: "USD", amount: "161.34", shipping_fee: "12.34", mode: "sandbox", is_test: true, verifiedAt: NOW, ...change } as any;
    h.store.seed(legacy); const before = h.store.records.get(legacy.clientCheckoutUUID);
    expect(await h.service.detail(legacy.internalOrderUUID)).toMatchObject({ status: "legacy_unpaid", canApprove: false });
    expect(h.store.records.get(legacy.clientCheckoutUUID)).toBe(before); expect(h.charge).not.toHaveBeenCalled();
  });
  it("requires verified record state and a matching native reference for historical Paid", async () => {
    const h = harness(), legacy = record();
    legacy.verifiedPayment = { provider: "netvalve", status: "COMPLETED", internalOrderUUID: legacy.internalOrderUUID, paypalOrderId: legacy.paypalOrderId!, captureId: "100001",
      currency: "USD", amount: "161.34", shipping_fee: "12.34", mode: "sandbox", is_test: true, verifiedAt: NOW };
    h.store.seed(legacy); expect((await h.service.detail(legacy.internalOrderUUID)).status).toBe("legacy_unpaid");
    legacy.state = "verified"; h.store.seed(legacy); expect((await h.service.detail(legacy.internalOrderUUID)).status).toBe("legacy_unpaid");
  });
  it("excludes PayPal, live, walkthrough and admin sample records from sandbox lists", async () => {
    const h = harness();
    const excluded: TirzepatideLpDeferredRecord[] = [
      { ...record(), provider: "paypal" }, { ...record(), mode: "live", is_test: false },
      { ...record(), demoSimulation: { status: "checkout_complete" } },
      { ...record(), adminSample: { paid: {}, medical: {}, paid_status: 0, medical_status: 0, paid_attempted: false, medical_attempted: false } },
    ];
    for (const r of excluded) h.store.seed(r);
    const list = await h.service.list({ page: 1, pageSize: 20 }); expect(list.items.map(r => r.orderId)).toEqual([h.seed.internalOrderUUID]);
    for (const r of excluded) {
      await expect(h.service.detail(r.internalOrderUUID)).rejects.toMatchObject({ code: "legacy_read_only" });
      expect(h.store.get(r.clientCheckoutUUID)).toEqual(r);
    }
    expect(h.charge).not.toHaveBeenCalled();
  });
  it("rejects tampered cached paid binding instead of reporting a false paid confirmation", async () => {
    const h = harness(); await approvedMedical(h); await h.service.approve(h.seed.internalOrderUUID, CHARGER);
    h.replace({ verifiedPayment: { ...h.current.verifiedPayment!, amount: "1.00" } });
    await expect(h.service.patientStatus(h.auth)).rejects.toMatchObject({ code: "payment_binding_rejected" });
    expect(await h.service.detail(h.seed.internalOrderUUID)).toMatchObject({ status: "charge_uncertain", canApprove: false }); expect(h.charge).toHaveBeenCalledTimes(1);
  });
  it("lists real pages and bounded status slices, not the same first page repeatedly", async () => {
    const h = harness(); for (let i = 0; i < 46; i++) h.store.seed({ ...record(), createdAt: NOW + i + 1 });
    const one = await h.service.list({ page: 1, pageSize: 20 }), two = await h.service.list({ page: 2, pageSize: 20 }), three = await h.service.list({ page: 3, pageSize: 20 });
    expect(one.items).toHaveLength(20); expect(two.items).toHaveLength(20); expect(three.items).toHaveLength(7);
    expect(one.hasMore).toBe(true); expect(two.hasMore).toBe(true); expect(three.hasMore).toBe(false); expect(three.total).toBe(47);
    expect(new Set([...one.items, ...two.items, ...three.items].map(r => r.orderId)).size).toBe(47);
    await enrolled(h); expect((await h.service.list({ page: 1, pageSize: 20, status: "pending_medical_review" })).items).toHaveLength(1);
  });
  it("does not claim truncation for an exactly 100-record exhausted source", async () => {
    const h = harness(); for (let i = 0; i < 99; i++) h.store.seed({ ...record(), createdAt: NOW + i + 1 });
    const page = await h.service.list({ page: 5, pageSize: 20 });
    expect(page).toMatchObject({ sourceCount: 100, sourceLimit: 1000, sourceTruncated: false, hasMore: false, total: 100 });
  });
  it("retains an older eligible order behind 100 newer excluded records", async () => {
    const h = harness(); await enrolled(h);
    for (let i = 0; i < 110; i++) h.store.seed({ ...record(), provider: "paypal", createdAt: NOW + i + 1 });
    const page = await h.service.list({ page: 1, pageSize: 20, status: "pending_medical_review" });
    expect(page.items.map(r => r.orderId)).toEqual([h.seed.internalOrderUUID]);
    expect(page).toMatchObject({ sourceCount: 111, sourceLimit: 1000, sourceTruncated: false, total: 1 });
  });
  it("bounds the source to 1000 and warns about truncation separately from available pages", async () => {
    const h = harness(); for (let i = 0; i < 1001; i++) h.store.seed({ ...record(), createdAt: NOW + i + 1 });
    const page = await h.service.list({ page: 1, pageSize: 20, status: "paid" }); expect(page.items).toEqual([]);
    expect(page).toMatchObject({ sourceCount: 1000, sourceTruncated: true, hasMore: false, total: null });
  });
  it("patient returns no contact data; admin returns only shared row allowlist, no secrets, clinical dump or raw adapter data", async () => {
    const h = harness(); await approvedMedical(h);
    const patient = await h.service.patientStatus(h.auth), detail = await h.service.detail(h.seed.internalOrderUUID), list = await h.service.list({ page: 1, pageSize: 20 });
    expect(Object.keys(patient).sort()).toEqual(["orderId", "status", "cardSaved", "paymentVerified", "totalCents", "shippingCents", "card", "message"].sort());
    expect(Object.keys(detail).sort()).toEqual(["orderId", "name", "email", "phone", "plan", "medicationCents", "shippingCents", "totalCents", "currency", "environment", "status", "card", "transactionId", "createdAt", "medicalSubmitted", "medicalApproved", "canApprove", "canReject", "canRecordMedicalApproval", "activities", "notifications"].sort());
    for (const value of [patient, detail, list]) {
      const json = JSON.stringify(value); for (const secret of [h.auth.paymentToken, VAULT, HPF, "signature_typed_name", "date_of_birth", "shipping_address", "clientIdHash", "medicalApproval", "clinical-review-001"])
        expect(json).not.toContain(secret);
    }
    expect(JSON.stringify(patient)).not.toContain(h.seed.snapshot.email); expect(JSON.stringify(patient)).not.toContain(h.seed.snapshot.phone);
    expect(detail.activities.find(a => a.action === "medical_approval_recorded")?.actor).toBe(ACTOR);
  });
  it("detects stale stored consent or changed order total before any new operation", async () => {
    const h = harness(); await approvedMedical(h); h.replace({ deferred: { ...h.current.deferred!, consent: { ...h.current.deferred!.consent, version: "old-version" } } });
    await expect(h.service.approve(h.seed.internalOrderUUID, CHARGER)).rejects.toMatchObject({ code: "consent_mismatch" });
    await expect(h.service.patientStatus(h.auth)).rejects.toMatchObject({ code: "consent_mismatch" }); expect(h.charge).not.toHaveBeenCalled();
  });
});

describe("durable confirmation dispatch and full activity retention", () => {
  it("commits a non-replayable claim before the sender and excludes its message ID from projections", async () => {
    const h = harness();
    const send = vi.fn(async (order: { orderId: string }, kind: string) => {
      expect(order.orderId).toBe(h.seed.internalOrderUUID); expect(kind).toBe("order_received");
      expect(h.current.deferred?.notifications[0]).toMatchObject({ status: "unknown", attemptedAt: NOW });
      return { status: "sent" as const, messageId: "private-provider-message" };
    });
    const service = createTirzepatideLpDeferredService({ ...h.deps, notifications: { send } });
    await service.begin(h.auth, consent); await service.enroll(h.auth, HPF);
    expect(h.current.deferred?.notifications[0]).toMatchObject({ status: "sent", attemptedAt: NOW, sentAt: NOW, providerMessageId: "private-provider-message" });
    expect(JSON.stringify(await service.detail(h.seed.internalOrderUUID))).not.toContain("private-provider-message");
    expect(JSON.stringify(await service.patientStatus(h.auth))).not.toContain("notifications");
    await service.enroll(h.auth, HPF); expect(send).toHaveBeenCalledTimes(1); expect(h.enrollment).toHaveBeenCalledTimes(1);
  });
  it.each(["failed", "unknown", "skipped", "mocked"] as const)("retains %s without falsely marking sent or automatically replaying", async status => {
    const h = harness(), send = vi.fn(async () => ({ status }));
    const service = createTirzepatideLpDeferredService({ ...h.deps, notifications: { send } });
    await service.begin(h.auth, consent); await service.enroll(h.auth, HPF); await service.enroll(h.auth, HPF);
    expect(h.current.deferred?.notifications[0]).toMatchObject({ status, attemptedAt: NOW });
    expect(h.current.deferred?.notifications[0].sentAt).toBeUndefined(); expect(send).toHaveBeenCalledTimes(1);
  });
  it.each(["throw", "hang", "bad-result"])("keeps durable uncertainty after a %s and never resends", async failure => {
    const h = harness();
    const send = vi.fn(async () => {
      if (failure === "throw") throw new Error("PRIVATE_PROVIDER_BODY");
      if (failure === "hang") return new Promise<{ status: "sent" }>(() => {});
      return { status: "sent", rawBody: "PRIVATE_PROVIDER_BODY" } as { status: "sent" };
    });
    const service = createTirzepatideLpDeferredService({ ...h.deps, notifications: { send } });
    await service.begin(h.auth, consent); await service.enroll(h.auth, HPF); await service.enroll(h.auth, HPF);
    expect(h.current.deferred?.notifications[0]).toMatchObject({ status: "unknown", attemptedAt: NOW });
    expect(h.current.deferred?.notifications[0].sentAt).toBeUndefined(); expect(send).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(h.current)).not.toContain("PRIVATE_PROVIDER_BODY");
  });
  it("never dispatches when the durable claim cannot be saved", async () => {
    const h = harness(); await enrolled(h);
    h.replace({ deferred: { ...h.current.deferred!, notifications: [{ key: `${h.seed.internalOrderUUID}:order_received:v1`, kind: "order_received", status: "queued", createdAt: NOW }] } });
    h.store.failSave = r => r.deferred?.notifications[0]?.status === "unknown";
    const send = vi.fn(async () => ({ status: "sent" as const }));
    const service = createTirzepatideLpDeferredService({ ...h.deps, notifications: { send } });
    await expect(service.enroll(h.auth, HPF)).rejects.toMatchObject({ code: "storage_unavailable" });
    expect(send).not.toHaveBeenCalled(); expect(h.current.deferred?.notifications[0].status).toBe("queued");
  });
  it("does not replay a provider-accepted message when final persistence fails", async () => {
    const h = harness(); await enrolled(h);
    h.replace({ deferred: { ...h.current.deferred!, notifications: [{ key: `${h.seed.internalOrderUUID}:order_received:v1`, kind: "order_received", status: "queued", createdAt: NOW }] } });
    h.store.failSave = r => r.deferred?.notifications[0]?.status === "sent";
    const send = vi.fn(async () => ({ status: "sent" as const }));
    const service = createTirzepatideLpDeferredService({ ...h.deps, notifications: { send } });
    await expect(service.enroll(h.auth, HPF)).rejects.toMatchObject({ code: "storage_unavailable" });
    expect(h.current.deferred?.notifications[0].status).toBe("unknown");
    h.store.failSave = undefined; await service.enroll(h.auth, HPF); expect(send).toHaveBeenCalledTimes(1);
  });
  it("dispatches payment confirmation only after exact independently verified payment", async () => {
    const h = harness(), send = vi.fn(async (_order, kind) => {
      if (kind === "payment_received") { expect(h.current.state).toBe("verified"); expect(h.current.verifiedPayment?.amount).toBe("161.34"); }
      return { status: "sent" as const };
    });
    const service = createTirzepatideLpDeferredService({ ...h.deps, notifications: { send } });
    await service.begin(h.auth, consent); await service.enroll(h.auth, HPF); await service.submitMedical(h.auth, medical);
    await service.recordMedicalApproval(h.seed.internalOrderUUID, ACTOR, { reference: "clinical-review-001" });
    expect(send).toHaveBeenCalledTimes(1); await service.approve(h.seed.internalOrderUUID, CHARGER);
    await service.reconcile(h.seed.internalOrderUUID, CHARGER); await service.approve(h.seed.internalOrderUUID, CHARGER);
    expect(send.mock.calls.map(call => call[1])).toEqual(["order_received", "payment_received"]);
    expect(h.charge).toHaveBeenCalledTimes(1);
  });
  it("preserves more than 100 committed activities instead of discarding earlier history", async () => {
    const h = harness(); await h.service.begin(h.auth, consent);
    const initial = Array.from({ length: 120 }, (_v, i) => ({ id: `synthetic-activity-${i}`, at: NOW + i, actor: "patient", action: "synthetic_historical_activity" }));
    h.replace({ deferred: { ...h.current.deferred!, activities: initial } });
    await h.service.enroll(h.auth, HPF);
    expect(h.current.deferred?.activities).toHaveLength(122);
    expect(h.current.deferred?.activities.slice(0, 120)).toEqual(initial);
    expect((await h.service.detail(h.seed.internalOrderUUID)).activities).toHaveLength(122);
  });
});

describe("email sender and durable service integration", () => {
  it.each(["failed", "skipped", "unknown"] as const)("retains the actual sender %s result with safe diagnostic fields", async status => {
    const h = harness(), send = vi.fn(async () => ({ status, reason: "safe_internal_code", httpStatus: 503 }));
    const service = createTirzepatideLpDeferredService({ ...h.deps, notifications: { send } });
    await service.begin(h.auth, consent); await service.enroll(h.auth, HPF);
    expect(h.current.deferred?.notifications[0].status).toBe(status);
    expect(JSON.stringify(h.current.deferred?.notifications)).not.toContain("safe_internal_code");
    expect(JSON.stringify(h.current.deferred?.notifications)).not.toContain("httpStatus");
  });
  it("runs the actual default sender in mock-only mode without network or email-settings reads", async () => {
    const { createTirzepatideLpDeferredEmailDelivery } = await import("./tirzepatideLpDeferredEmailDelivery");
    const h = harness(), readSettings = vi.fn(), network = vi.spyOn(globalThis, "fetch").mockRejectedValue(new Error("NO NETWORK"));
    const sender = createTirzepatideLpDeferredEmailDelivery({ readSettings });
    const service = createTirzepatideLpDeferredService({ ...h.deps, notifications: sender });
    await service.begin(h.auth, consent); await service.enroll(h.auth, HPF);
    expect(h.current.deferred?.notifications[0]).toMatchObject({ status: "mocked", attemptedAt: NOW });
    expect(readSettings).not.toHaveBeenCalled(); expect(network).not.toHaveBeenCalled();
  });
});

describe("actual email sender durable outcomes", () => {
  it.each(["failed", "skipped", "unknown"] as const)("persists %s without re-dispatching the actual sender", async status => {
    const { createTirzepatideLpDeferredEmailDelivery } = await import("./tirzepatideLpDeferredEmailDelivery");
    const h = harness(), transport = vi.fn(async () => new Response("", { status: status === "failed" ? 422 : 503 }));
    const sender = createTirzepatideLpDeferredEmailDelivery({ policy: "provider", transport,
      readSettings: async () => status === "skipped" ? null : { enabled: 1,
        resendApiKeyEncrypted: "SYNTHETIC_ENCRYPTED_ONLY", senderEmail: "sender@example.invalid", senderName: null, replyToEmail: null },
      decryptCredential: () => "re_synthetic_test_only_123456",
    });
    const service = createTirzepatideLpDeferredService({ ...h.deps, notifications: sender });
    await service.begin(h.auth, consent); await service.enroll(h.auth, HPF);
    expect(h.current.deferred?.notifications[0]).toMatchObject({ status, attemptedAt: NOW });
    expect(h.current.deferred?.notifications[0]).not.toHaveProperty("reason");
    expect(h.current.deferred?.notifications[0]).not.toHaveProperty("httpStatus");
    await service.enroll(h.auth, HPF);
    expect(transport).toHaveBeenCalledTimes(status === "skipped" ? 0 : 1);
    expect(h.enrollment).toHaveBeenCalledTimes(1);
  });
});
