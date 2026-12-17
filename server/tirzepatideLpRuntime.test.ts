import { createHash, randomBytes } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { TirzepatidePhase1 } from "./tirzepatideLpModel";
import type { TirzepatideLpLockedRecord, TirzepatideLpPaymentDependencies } from "./tirzepatideLpPayment";
import type { TirzepatideLpOrderRecord } from "./tirzepatideLpRecords";
import type { TirzepatideLpDeliveryDependencies } from "./tirzepatideLpDelivery";
import type { Glp1ShippingConfig } from "./tirzepatideLpShipping";
import type { TirzepatideLpPaymentService } from "./tirzepatideLpPayment";
import type { TirzepatideLpNetvalveDependencies } from "./tirzepatideLpNetvalve";

const h = vi.hoisted(() => {
  const records = new Map<string, TirzepatideLpOrderRecord>();
  const hash = vi.fn<(token: string) => string>();
  const save = vi.fn<(record: TirzepatideLpOrderRecord) => Promise<void>>();
  const store = {
    isConfigured: vi.fn(() => true), hashCapability: hash,
    withRecord: vi.fn(async <T>(id: string, work: (locked: TirzepatideLpLockedRecord<TirzepatideLpOrderRecord>) => Promise<T>) => work({
      read: async () => records.has(id) ? structuredClone(records.get(id)!) : null,
      save: async record => { await save(record); records.set(id, structuredClone(record)); },
    })),
    findByPaymentToken: vi.fn<(token: string) => Promise<string | null>>(),
    findByResumeToken: vi.fn<(token: string) => Promise<string | null>>(),
    findByOrderUUID: vi.fn(), candidates: vi.fn(), list: vi.fn(),
  };
  return { records, store, save, hash, provider: vi.fn<typeof fetch>(), network: vi.fn<typeof fetch>(),
    config: vi.fn(), shippingConfig: vi.fn(), quote: vi.fn(), factory: vi.fn(),
    process: vi.fn<(uuid: string) => Promise<void>>(), deliveryFactory: vi.fn(), documents: vi.fn(),
    netvalveConfig: vi.fn(), netvalveProvider: vi.fn<typeof fetch>(),
    legacy: undefined as TirzepatideLpPaymentService | undefined,
    netvalveDeps: undefined as TirzepatideLpNetvalveDependencies<TirzepatidePhase1> | undefined,
    deps: undefined as TirzepatideLpPaymentDependencies<TirzepatidePhase1> | undefined,
    deliveryDeps: undefined as TirzepatideLpDeliveryDependencies | undefined,
    providerState: "APPROVED" as "APPROVED" | "COMPLETED" | "DECLINED",
  };
});
vi.mock("./tirzepatideLpStore", () => ({ createTirzepatideLpStore: () => h.store }));
vi.mock("./tirzepatideLpConfiguration", () => ({ getTirzepatideShippingConfig: h.shippingConfig }));
vi.mock("./intakeTextPaymentService", () => ({ getIntakeTextPaymentConfig: h.config }));
vi.mock("./tirzepatideLpShipping", async importOriginal => {
  const actual = await importOriginal<typeof import("./tirzepatideLpShipping")>();
  return { ...actual, quoteTirzepatideLpShipping: (...args: Parameters<typeof actual.quoteTirzepatideLpShipping>) => {
    h.quote(...args); return actual.quoteTirzepatideLpShipping(...args);
  } };
});
vi.mock("./tirzepatideLpPayment", async importOriginal => {
  const actual = await importOriginal<typeof import("./tirzepatideLpPayment")>();
  return { ...actual, createTirzepatideLpPaymentService: (deps: TirzepatideLpPaymentDependencies<TirzepatidePhase1>) => {
    h.factory(deps); h.deps = { ...deps, fetch: h.provider, now: () => Date.now() };
    h.legacy = actual.createTirzepatideLpPaymentService(h.deps); return h.legacy;
  } };
});
vi.mock("./tirzepatideLpNetvalve", async importOriginal => {
  const actual = await importOriginal<typeof import("./tirzepatideLpNetvalve")>();
  return { ...actual, createTirzepatideLpNetvalvePaymentService: (deps: TirzepatideLpNetvalveDependencies<TirzepatidePhase1>) => {
    h.netvalveDeps = { ...deps, config: h.netvalveConfig, fetch: h.netvalveProvider, now: () => Date.now() };
    return actual.createTirzepatideLpNetvalvePaymentService(h.netvalveDeps);
  } };
});
vi.mock("./tirzepatideLpDelivery", () => ({ createTirzepatideLpDelivery: (deps: TirzepatideLpDeliveryDependencies) => {
  h.deliveryFactory(deps); h.deliveryDeps = deps;
  return { process: h.process, sweep: vi.fn(), resendFailed: vi.fn() };
} }));
vi.mock("./tirzepatideLpDocuments", () => ({ generateTirzepatideDocuments: h.documents, tirzepatideLpDocuments: { register: vi.fn() } }));

import { GLP1_ROUTING_STATES } from "./tirzepatideLpShipping";
import { validateTirzepatidePhase1 } from "./tirzepatideLpModel";
import { createTirzepatideOrder, completeTirzepatideFile, getTirzepatideDelivery, restoreTirzepatidePayment,
  resumeTirzepatideFile, retryTirzepatideDeclined, tirzepatideLpPayment } from "./tirzepatideLpRuntime";

const UUID = "00000000-0000-4000-8000-000000000001";
const ORDER_UUID = "00000000-0000-4000-8000-000000000002";
const TOKEN = "A".repeat(43);
const ORDER = "PAYPALORDER";
const ORIGIN = "https://medmethoddirect.com";
const NOW = Date.parse("2026-11-27T18:00:00.000Z");
const auth = { clientCheckoutUUID: UUID, paymentToken: TOKEN, paypalOrderId: ORDER };
const medical = { current_medications: [], medications_none: true, allergies_text: "", allergies_none: true,
  gastroparesis: "No", kidney_disease: "No", diabetic_retinopathy: "No", prior_weight_loss_surgery: "No",
  pregnancy_plans: "No", consent_telehealth: true, consent_compounded: true, consent_terms_privacy: true,
  signature_typed_name: "Test Patient" };
const documentFields = Object.fromEntries(["consent_telehealth", "consent_compounded", "consent_terms_privacy", "intake_summary"].flatMap(name => [
  [`${name}_url`, `${ORIGIN}/api/tirzepatide-lp/documents/${name}`], [`${name}_document_name`, `Test ${name}`],
]));
function phase1(change: Partial<TirzepatidePhase1> = {}): TirzepatidePhase1 {
  return validateTirzepatidePhase1({ first_name: "Test", last_name: "Patient", email: "runtime-fixture@example.invalid", phone: "5555550100",
    date_of_birth: "1985-01-15", state: "Texas", biological_sex: "Female", primary_goal: "Sustainable Weight Loss", pregnancy_breastfeeding: "No",
    height_feet: 5, height_inches: 6, weight_lbs: 200, goal_weight_lbs: 160, medical_conditions: [], recent_upcoming_surgery: "No", surgery_details: "",
    prior_glp1_use: "Never Taken", medication_choice: "Tirzepatide", plan: "monthly", shipping_address_line1: "123 Test Street", shipping_address_line2: "",
    shipping_city: "Raleigh", shipping_state: "North Carolina", shipping_zip: "27601", ...change });
}
function shippingConfig(): Glp1ShippingConfig {
  return { last_updated: "2026-11-27T17:00:00.000Z", priority: ["HoustonRx", "Promise", "West Egg"],
    routing: Object.fromEntries(GLP1_ROUTING_STATES.map(state => [state, {
      HoustonRx: state === "North Carolina" ? "PENDING" : "ACTIVE", Promise: "ACTIVE", "West Egg": "ACTIVE",
    }])) as Glp1ShippingConfig["routing"],
    fees: { HoustonRx: { shipping_service: "Overnight", per_shipment_cents: 2500 },
      Promise: { shipping_service: "Express Overnight", florida_per_shipment_cents: 2500, other_state_per_shipment_cents: 3000 },
      "West Egg": { shipping_service: "Overnight cold-chain", per_vial_per_strength_cents: 3000 } },
    plans: { monthly: { shipments_in_plan: 1, vials_per_shipment: 1 }, quarter: { shipments_in_plan: 2, vials_per_shipment: 3 } } };
}
function seed(change: Partial<TirzepatideLpOrderRecord> = {}): TirzepatideLpOrderRecord {
  const record: TirzepatideLpOrderRecord = { clientCheckoutUUID: UUID, internalOrderUUID: ORDER_UUID, fingerprint: "fixture", paymentToken: TOKEN,
    snapshot: phase1(), plan: "monthly", medicationCents: 14900, shippingCents: 3000, totalCents: 17900,
    shipping: { pharmacy_route: "Promise", shipping_service: "Express Overnight", shipments_in_plan: 1, vials_per_shipment: 1, config_updated_at: "2026-11-27T17:00:00.000Z" },
    mode: "live", is_test: false, demo_mode: false, createdAt: NOW - 1000, createRequestId: UUID, captureRequestId: ORDER_UUID,
    state: "ready", paypalOrderId: ORDER, createAttempts: 1, captureAttempts: 0, firstCreateAttemptAt: NOW - 1000, publicOrigin: ORIGIN, ...change };
  h.records.set(record.clientCheckoutUUID, structuredClone(record)); return record;
}
function paid(change: Partial<TirzepatideLpOrderRecord> = {}) {
  return seed({ state: "verified", verifiedPayment: { provider: "paypal", status: "COMPLETED", internalOrderUUID: ORDER_UUID,
    paypalOrderId: ORDER, captureId: "PAYPALCAPTURE", currency: "USD", amount: "179.00", shipping_fee: "30.00",
    mode: "live", is_test: false, verifiedAt: NOW - 1000 }, ...change });
}
const current = () => h.records.get(UUID)!;
const tick = () => new Promise<void>(resolve => setImmediate(resolve));
const response = (body: unknown) => new Response(JSON.stringify(body), { status: 200, headers: { "Content-Type": "application/json" } });

beforeEach(() => {
  vi.restoreAllMocks(); vi.clearAllMocks(); h.records.clear(); h.providerState = "APPROVED"; h.deliveryDeps = undefined;
  vi.spyOn(Date, "now").mockReturnValue(NOW);
  vi.spyOn(console, "info").mockImplementation(() => {});
  h.save.mockReset().mockResolvedValue(undefined); h.process.mockReset().mockResolvedValue(undefined);
  h.network.mockReset().mockImplementation(async () => { throw new Error("Real network forbidden in runtime tests"); });
  vi.stubGlobal("fetch", h.network);
  h.hash.mockImplementation(token => createHash("sha256").update(`test-only:${token}`).digest("hex"));
  h.store.findByPaymentToken.mockImplementation(async token => [...h.records.values()].find(record => record.paymentToken === token)?.clientCheckoutUUID ?? null);
  h.store.findByResumeToken.mockImplementation(async token => [...h.records.values()].find(record => record.resumeTokenHash === h.hash(token))?.clientCheckoutUUID ?? null);
  h.config.mockReset().mockImplementation(async options => ({ mode: options?.demo_mode ? "sandbox" : "live", clientId: "PUBLIC_FIXTURE", clientSecret: "LOCAL_TEST_ONLY" }));
  h.shippingConfig.mockReset().mockResolvedValue(shippingConfig()); h.documents.mockReset().mockResolvedValue(documentFields);
  h.netvalveConfig.mockReset().mockReturnValue({mode: "sandbox", apiKey: "MOCK_ONLY_API_KEY", clientId: "MOCK_ONLY_CLIENT", siteId: "MOCK_ONLY_SITE"});
  h.netvalveProvider.mockReset().mockImplementation(async (url, init) => {
    const path = String(url), r = [...h.records.values()].find(record => record.provider === "netvalve")!;
    if (path.endsWith("/sale") && init?.method === "POST") return response({transactionID: "123", responseCode: "GTW_1000", responseCodeType: "APPROVED"});
    if (path.includes("/inquiry?")) return response({transactionID: "123", siteId: "MOCK_ONLY_SITE", transactionType: "SALE", currency: "USD",
      amount: r.totalCents / 100, responseCode: "GTW_1000", responseCodeType: "APPROVED"});
    if (path.includes("/order?")) return response({clientOrderId: r.paypalOrderId, currency: "USD", orderAmount: r.totalCents / 100,
      transactions: [{transactionId: "123", transactionType: "SALE", currency: "USD", amount: r.totalCents / 100, status: "APPROVED"}]});
    throw new Error("Unexpected mocked NetValve request");
  });
  h.provider.mockReset().mockImplementation(async (url, init) => {
    const path = String(url);
    if (path.endsWith("/v1/oauth2/token")) return response({ access_token: "MOCK_ONLY" });
    if (path.endsWith("/v2/checkout/orders") && init?.method === "POST") {
      const body = JSON.parse(String(init.body)); return response({ id: ORDER, intent: "CAPTURE", status: "CREATED", purchase_units: body.purchase_units });
    }
    if (path.endsWith(`/v2/checkout/orders/${ORDER}`) && init?.method === "GET") {
      const r = [...h.records.values()].find(record => record.paypalOrderId === ORDER)!;
      const unit = { custom_id: r.internalOrderUUID, amount: { currency_code: "USD", value: (r.totalCents / 100).toFixed(2) },
        ...(h.providerState === "APPROVED" ? {} : { payments: { captures: [{ id: "PAYPALCAPTURE", status: h.providerState,
          final_capture: true, amount: { currency_code: "USD", value: (r.totalCents / 100).toFixed(2) } }] } }) };
      return response({ id: ORDER, intent: "CAPTURE", status: h.providerState === "APPROVED" ? "APPROVED" : "COMPLETED", purchase_units: [unit] });
    }
    throw new Error("Unexpected mocked provider request (capture POST is forbidden here)");
  });
});
afterEach(() => { expect(h.network).not.toHaveBeenCalled(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

describe("actual Tirzepatide LP runtime with mocked boundaries", () => {
  it("rejects browser amount/card and non-allowlisted phase-1 input before storage or provider calls", async () => {
    expect(h.netvalveDeps).toBeDefined();
    for (const input of [
      { checkout_uuid: UUID, phase1: phase1(), demo_mode: false, amount: "0.01" },
      { checkout_uuid: UUID, phase1: { ...phase1(), shipping_fee: "0.00" }, demo_mode: false },
      { checkout_uuid: UUID, phase1: { ...phase1(), card_number: "TEST-NOT-A-CARD" }, demo_mode: false },
      { checkout_uuid: UUID, phase1: { ...phase1(), browser_health_metadata: "untrusted" }, demo_mode: false },
    ]) await expect(createTirzepatideOrder(input, ORIGIN)).rejects.toMatchObject({ code: "invalid_input" });
    expect(h.store.withRecord).not.toHaveBeenCalled(); expect(h.provider).not.toHaveBeenCalled(); expect(h.netvalveProvider).not.toHaveBeenCalled();
  });

  it("quotes shipping_state, passes a frozen context, and freezes plan fees across an idempotent replay", async () => {
    const quoteShipping = h.netvalveDeps!.quoteShipping!;
    const quote = vi.spyOn(h.netvalveDeps!, "quoteShipping").mockImplementation(async context => {
      expect(Object.isFrozen(context)).toBe(true); expect(Object.isFrozen(context.snapshot)).toBe(true);
      expect(context).toMatchObject({ plan: "quarter", medicationCents: 29900, mode: "sandbox", is_test: true });
      expect(context.snapshot.state).toBe("Texas"); expect(context.snapshot.shipping_state).toBe("North Carolina");
      return quoteShipping(context);
    });
    const input = { checkout_uuid: UUID, phase1: phase1({ plan: "quarter" }), demo_mode: false };
    const first = await createTirzepatideOrder(input, ORIGIN);
    expect(first).toMatchObject({ amount: "359.00", shipping_fee: "60.00", mode: "sandbox", is_test: true });
    expect(Object.keys(first).sort()).toEqual(["amount", "internalOrderUUID", "is_test", "mode", "paymentToken", "paypalOrderId", "shipping_fee"].sort());
    expect(first.paymentToken).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(current()).toMatchObject({ provider: "netvalve", publicOrigin: ORIGIN, nextSweepAt: NOW, shippingCents: 6000,
      shipping: { pharmacy_route: "Promise", shipments_in_plan: 2, vials_per_shipment: 3 } });
    const changed = shippingConfig(); changed.fees.Promise.other_state_per_shipment_cents = 9900;
    changed.plans.quarter.shipments_in_plan = 4; h.shippingConfig.mockResolvedValue(changed);
    expect(await createTirzepatideOrder(input, ORIGIN)).toEqual(first);
    expect(quote).toHaveBeenCalledTimes(1); expect(h.quote).toHaveBeenCalledWith(expect.objectContaining({ state: "North Carolina", plan: "quarter" }));
    expect(h.provider).not.toHaveBeenCalled(); expect(h.netvalveProvider).not.toHaveBeenCalled(); expect(h.config).not.toHaveBeenCalled();
  });

  it("forces dummy email or explicit demo into sandbox/test and never prepares a live event", async () => {
    const onVerified = vi.spyOn(h.netvalveDeps!, "onVerified");
    for (const input of [
      { checkout_uuid: UUID, phase1: phase1({ email: "TEST+TIRZ@medmethoddirect.com" }), demo_mode: false },
      { checkout_uuid: UUID, phase1: phase1(), demo_mode: true },
    ]) {
      h.records.clear(); h.providerState = "APPROVED";
      const result = await createTirzepatideOrder(input, ORIGIN);
      expect(result).toMatchObject({ mode: "sandbox", is_test: true }); expect(current().demo_mode).toBe(true);
      const receipt = await tirzepatideLpPayment.capture({ ...auth, paypalOrderId: result.paypalOrderId, paymentToken: result.paymentToken, netvalvePaymentToken: ORDER_UUID });
      expect(receipt).toMatchObject({ status: "PENDING", mode: "sandbox", is_test: true });
      expect(current().outbox).toBeUndefined(); expect(current().verifiedPayment).toBeUndefined();
      expect(h.netvalveProvider.mock.calls.some(([url]) => String(url).endsWith("/sale"))).toBe(false);
    }
    expect(onVerified).not.toHaveBeenCalled();
    expect(h.provider).not.toHaveBeenCalled(); expect(h.config).not.toHaveBeenCalled();
    expect(h.netvalveProvider.mock.calls.every(([url]) => String(url).startsWith("https://payment-api.uat.sandbox-netvalve.com/"))).toBe(true);
  });

  it("preserves historical PayPal live paid outbox from verified server payment/clock without exposing clinical/card/capability receipt metadata", async () => {
    const log = vi.spyOn(console, "info").mockImplementation(() => {});
    // Historical fixture setup is explicit: new runtime orders are never sent to PayPal.
    const result = await h.legacy!.create({ checkout_uuid: UUID, phase1: phase1(), demo_mode: false });
    h.providerState = "COMPLETED";
    const receipt = await tirzepatideLpPayment.status({ ...auth, paymentToken: result.paymentToken });
    expect(receipt.status).toBe("COMPLETED");
    expect(current().outbox).toMatchObject({ state: "pending", createdAt: NOW, payload: {
      event: "mmd_lp.order_paid", order_id: result.internalOrderUUID, amount_paid: "179.00", shipping_fee: "30.00",
      pharmacy_route: "Promise", shipping_state: "North Carolina", paid_at: new Date(NOW).toISOString(), submitted_at: new Date(NOW).toISOString(),
    } });
    expect(Object.keys(receipt).sort()).toEqual(["internalOrderUUID", "paypalOrderId", "captureId", "amount", "shipping_fee", "mode", "is_test", "status"].sort());
    const payload = current().outbox!.payload!;
    expect(Object.keys(payload).filter(key => /card|cvv|cvc|token|browser/i.test(key))).toEqual([]);
    expect(log).toHaveBeenCalledWith("payment_verified", { amount: "179.00", shipping_fee: "30.00", mode: "live",
      internalOrderUUID: result.internalOrderUUID, captureId: "PAYPALCAPTURE" });
    expect(h.deliveryFactory).not.toHaveBeenCalled();
  });

  it("GET-reconciles a definitive decline before issuing one stable NEW retry UUID and never captures", async () => {
    seed({ state: "capture_uncertain", captureAttempts: 1 }); h.providerState = "DECLINED";
    const capture = vi.spyOn(tirzepatideLpPayment, "capture");
    const first = await retryTirzepatideDeclined(auth);
    expect(first.checkout_uuid).toMatch(/^[0-9a-f-]{36}$/); expect(first.checkout_uuid).not.toBe(UUID);
    expect(current()).toMatchObject({ state: "declined", retryCheckoutUUID: first.checkout_uuid, nextSweepAt: Number.MAX_SAFE_INTEGER });
    const getIndex = h.provider.mock.calls.findIndex(([url, init]) => String(url).endsWith(`/${ORDER}`) && init?.method === "GET");
    expect(getIndex).toBeGreaterThanOrEqual(0);
    const savedRetry = h.save.mock.calls.findIndex(([r]) => !!r.retryCheckoutUUID);
    expect(savedRetry).toBeGreaterThanOrEqual(0);
    expect(h.provider.mock.invocationCallOrder[getIndex]).toBeLessThan(h.save.mock.invocationCallOrder[savedRetry]);
    expect(await retryTirzepatideDeclined(auth)).toEqual(first); expect(capture).not.toHaveBeenCalled();
    expect(h.provider.mock.calls.some(([url]) => String(url).endsWith("/capture"))).toBe(false);
  });

  it("refuses replacement of verified, capture-uncertain, blocked, attempted-ready, or wrongly authenticated payments", async () => {
    for (const change of [
      { state: "capture_uncertain" as const, captureAttempts: 1 }, { state: "blocked" as const }, { state: "ready" as const, captureAttempts: 1 },
    ]) {
      seed(change); await expect(retryTirzepatideDeclined(auth)).rejects.toThrow(); expect(current().retryCheckoutUUID).toBeUndefined();
    }
    paid(); await expect(retryTirzepatideDeclined(auth)).rejects.toThrow("already confirmed");
    seed({ state: "declined" });
    await expect(retryTirzepatideDeclined({ ...auth, paymentToken: "B".repeat(43) })).rejects.toThrow();
    await expect(retryTirzepatideDeclined({ ...auth, paypalOrderId: "OTHERORDER" })).rejects.toThrow();
    expect(current().retryCheckoutUUID).toBeUndefined();
    expect(h.provider.mock.calls.some(([url]) => String(url).endsWith("/capture"))).toBe(false);
  });

  it("allows an SDK-declined ready order with zero server capture attempts only after authenticated unpaid GET", async () => {
    seed(); const result = await retryTirzepatideDeclined(auth);
    expect(result.checkout_uuid).not.toBe(UUID); expect(current().state).toBe("declined");
    expect(h.provider).toHaveBeenCalledWith(expect.stringContaining(`/orders/${ORDER}`), expect.objectContaining({ method: "GET" }));
    expect(current().captureAttempts).toBe(0);
  });

  it("requires COMPLETED receipt AND durable verified capability binding before accepting medical data", async () => {
    seed(); await expect(completeTirzepatideFile(auth, medical)).rejects.toThrow("complete payment");
    expect(h.save).not.toHaveBeenCalled(); expect(h.deliveryFactory).not.toHaveBeenCalled();
    const status = vi.spyOn(tirzepatideLpPayment, "status").mockResolvedValue({ internalOrderUUID: ORDER_UUID, paypalOrderId: ORDER,
      captureId: "PAYPALCAPTURE", amount: "179.00", shipping_fee: "30.00", mode: "live", is_test: false, status: "COMPLETED" });
    await expect(completeTirzepatideFile(auth, medical)).rejects.toThrow("saved file is unavailable");
    paid(); await expect(completeTirzepatideFile({ ...auth, paymentToken: "B".repeat(43) }, medical)).rejects.toThrow("saved file is unavailable");
    expect(status).toHaveBeenCalled(); expect(h.save).not.toHaveBeenCalled(); expect(h.deliveryFactory).not.toHaveBeenCalled();
  });

  it("commits medical/consent/signature before a detached kick, timestamps first completion only, and uses that server clock in documents", async () => {
    paid(); const capture = vi.spyOn(tirzepatideLpPayment, "capture");
    let release!: () => void; const gate = new Promise<void>(resolve => { release = resolve; });
    h.save.mockImplementationOnce(async () => gate);
    h.process.mockImplementationOnce(() => new Promise<void>(() => {})); // Delivery is deliberately never awaited by patient completion.
    const pending = completeTirzepatideFile(auth, medical);
    await tick(); expect(current().completedAt).toBeUndefined(); expect(h.deliveryFactory).not.toHaveBeenCalled();
    release(); expect(await pending).toEqual({ status: "completed" }); await tick();
    expect(current()).toMatchObject({ completedAt: NOW, nextSweepAt: NOW, resumeConsumedAt: NOW,
      medical: { consent_telehealth: true, consent_compounded: true, consent_terms_privacy: true, signature_typed_name: "Test Patient" } });
    expect(h.process).toHaveBeenCalledWith(UUID);
    vi.mocked(Date.now).mockReturnValue(NOW + 60000);
    expect(await completeTirzepatideFile(auth, { ...medical, optional_notes: "must not replace first submission" })).toEqual({ status: "completed" });
    await tick(); expect(current().completedAt).toBe(NOW); expect(current().medical?.optional_notes).toBe(""); expect(h.save).toHaveBeenCalledTimes(1);
    const payload = await h.deliveryDeps!.prepareMedicalPayload!(current());
    expect(h.documents).toHaveBeenCalledWith(expect.objectContaining({ submitted_at: new Date(NOW).toISOString(),
      payment: expect.objectContaining({ paid_at: new Date(NOW - 1000).toISOString() }) }), expect.anything(), ORIGIN);
    expect(payload).toMatchObject({ event: "mmd_lp.medical_file_completed", signature_timestamp: new Date(NOW).toISOString(),
      consents: expect.arrayContaining([expect.objectContaining({ agreed: true, timestamp: new Date(NOW).toISOString() })]) });
    expect(Object.keys(current().medical!).filter(key => /timestamp|signed_at|submitted_at|payment|card|token|browser/.test(key))).toEqual([]);
    expect(capture).not.toHaveBeenCalled();
  });

  it("rejects invalid required consents and incomplete signature without saving or kicking delivery", async () => {
    paid();
    for (const change of [{ consent_telehealth: false }, { consent_compounded: false }, { consent_terms_privacy: "true" }, { signature_typed_name: "Test" }])
      await expect(completeTirzepatideFile(auth, { ...medical, ...change })).rejects.toThrow("incomplete or invalid");
    expect(current().completedAt).toBeUndefined(); expect(h.save).not.toHaveBeenCalled(); expect(h.deliveryFactory).not.toHaveBeenCalled();
  });

  it("rejects browser timestamps, processor references, card fields, and extra health metadata instead of retaining them", async () => {
    paid();
    for (const key of ["submitted_at", "signature_timestamp", "payment", "card_number", "browser_health_metadata", "is_admin_test"])
      await expect(completeTirzepatideFile(auth, { ...medical, [key]: "untrusted" })).rejects.toThrow("incomplete or invalid");
    expect(current().medical).toBeUndefined(); expect(h.save).not.toHaveBeenCalled(); expect(h.deliveryFactory).not.toHaveBeenCalled();
  });

  it("consumes a random hashed unexpired resume capability once and restores only the authenticated paid file", async () => {
    const token = randomBytes(32).toString("base64url"); expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    const hash = h.hash(token); expect(hash).toMatch(/^[a-f0-9]{64}$/); expect(hash).not.toBe(token);
    paid({ resumeToken: token, resumeTokenHash: hash, resumeExpiresAt: NOW + 60000 });
    const resumed = await resumeTirzepatideFile(token);
    expect(resumed).toEqual({ phase1: phase1(), auth, status: "paid" });
    expect(current().resumeConsumedAt).toBe(NOW); expect(current().resumeToken).toBeUndefined(); expect(current().resumeTokenHash).toBeUndefined();
    expect(h.save).toHaveBeenCalledTimes(1);
    await expect(resumeTirzepatideFile(token)).rejects.toThrow("This resume link is unavailable or has expired.");
    expect(await restoreTirzepatidePayment(TOKEN)).toEqual(resumed);
    h.records.set(UUID, { ...current(), completedAt: NOW });
    expect(await restoreTirzepatidePayment(TOKEN)).toMatchObject({ auth, status: "completed" });
    expect(h.provider).not.toHaveBeenCalled(); expect(h.deliveryFactory).not.toHaveBeenCalled();
  });

  it("rechecks resume hash/expiry/consumption/payment/completion under lock and gives safe unavailable-token errors", async () => {
    const token = "R".repeat(43);
    h.store.findByResumeToken.mockResolvedValue(UUID); // Even a stale index must not authorize a file.
    for (const change of [{ resumeExpiresAt: NOW }, { resumeConsumedAt: NOW - 1 }, { resumeTokenHash: h.hash("S".repeat(43)) },
      { verifiedPayment: undefined }, { completedAt: NOW - 1 }]) {
      paid({ resumeToken: token, resumeTokenHash: h.hash(token), resumeExpiresAt: NOW + 1000, ...change });
      await expect(resumeTirzepatideFile(token)).rejects.toThrow("This resume link is unavailable or has expired.");
    }
    h.records.clear(); await expect(resumeTirzepatideFile(token)).rejects.toThrow("This resume link is unavailable or has expired.");
    await expect(restoreTirzepatidePayment(TOKEN)).rejects.toThrow("Your saved file is unavailable.");
    paid(); h.store.findByPaymentToken.mockResolvedValue(UUID);
    await expect(restoreTirzepatidePayment("B".repeat(43))).rejects.toThrow("Your saved file is unavailable.");
    expect(h.save).not.toHaveBeenCalled(); expect(h.provider).not.toHaveBeenCalled();
  });
});
