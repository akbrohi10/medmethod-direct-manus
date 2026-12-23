import { readFileSync } from "node:fs";
import { SignJWT } from "jose";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { TrpcContext } from "./_core/context";
import type { TirzepatideLpLockedRecord } from "./tirzepatideLpPayment";
import type { TirzepatideLpOrderRecord } from "./tirzepatideLpRecords";
import type { TirzepatideLpDeliveryDependencies } from "./tirzepatideLpDelivery";
import type { Glp1ShippingConfig } from "./tirzepatideLpShipping";

const h = vi.hoisted(() => {
  const records = new Map<string, TirzepatideLpOrderRecord>();
  const store = {
    isConfigured: vi.fn(() => true), hashCapability: vi.fn(),
    withRecord: vi.fn(async <T>(id: string, work: (locked: TirzepatideLpLockedRecord<TirzepatideLpOrderRecord>) => Promise<T>) => work({
      read: async () => records.has(id) ? structuredClone(records.get(id)!) : null,
      save: async record => { records.set(id, structuredClone(record)); },
    })),
    findByPaymentToken: vi.fn(), findByResumeToken: vi.fn(), findByOrderUUID: vi.fn(), candidates: vi.fn(), list: vi.fn(),
  };
  return { records, store, config: vi.fn(), getShipping: vi.fn(), updateShipping: vi.fn(),
    create: vi.fn(), capture: vi.fn(), status: vi.fn(), network: vi.fn<typeof fetch>(),
    netvalveConfig: vi.fn(), fields: vi.fn(), netvalveCreate: vi.fn(), netvalveCapture: vi.fn(), netvalveStatus: vi.fn(),
    process: vi.fn(), resend: vi.fn(), deliveryFactory: vi.fn(), samples: vi.fn(), documents: vi.fn() };
});
vi.mock("./_core/env", () => ({ ENV: { cookieSecret: "router-test-only-not-a-production-secret" } }));
vi.mock("./tirzepatideLpStore", () => ({ createTirzepatideLpStore: () => h.store }));
vi.mock("./tirzepatideLpConfiguration", () => ({ getTirzepatideShippingConfig: h.getShipping, updateTirzepatideShippingConfig: h.updateShipping }));
vi.mock("./intakeTextPaymentService", () => ({ getIntakeTextPaymentConfig: h.config }));
vi.mock("./tirzepatideLpPayment", async importOriginal => {
  const actual = await importOriginal<typeof import("./tirzepatideLpPayment")>();
  return { ...actual, createTirzepatideLpPaymentService: () => ({ create: h.create, capture: h.capture, status: h.status }) };
});
vi.mock("./tirzepatideLpNetvalve", () => ({getTirzepatideLpNetvalveConfig: h.netvalveConfig,
  initializeTirzepatideLpNetvalveFields: h.fields,
  createTirzepatideLpNetvalvePaymentService: () => ({create: h.netvalveCreate, capture: h.netvalveCapture, status: h.netvalveStatus})}));
vi.mock("./tirzepatideLpDelivery", async importOriginal => {
  const actual = await importOriginal<typeof import("./tirzepatideLpDelivery")>();
  return { ...actual, createTirzepatideLpDelivery: (deps: TirzepatideLpDeliveryDependencies) => {
    h.deliveryFactory(deps);
    const delivery = actual.createTirzepatideLpDelivery({ ...deps, fetch: h.network });
    return { process: h.process, sweep: vi.fn(), resendFailed: async (uuid: string) => { h.resend(uuid); return delivery.resendFailed(uuid); } };
  } };
});
vi.mock("./tirzepatideLpDocuments", () => ({ generateTirzepatideDocuments: h.documents, tirzepatideLpDocuments: { register: vi.fn() } }));
vi.mock("./tirzepatideLpAdminSamples", () => ({ sendTirzepatideAdminSamples: h.samples }));

import { tirzepatideLpRouter } from "./routers/tirzepatideLp";
import { GLP1_ROUTING_STATES } from "./tirzepatideLpShipping";
import { TirzepatideLpPaymentError } from "./tirzepatideLpPayment";
import { validateTirzepatidePhase1 } from "./tirzepatideLpModel";
import { issueTirzepatideDemoCapability } from "./tirzepatideLpDemo";
const UUID = "00000000-0000-4000-8000-000000000001";
const ORDER_UUID = "00000000-0000-4000-8000-000000000002";
const TOKEN = "A".repeat(43);
const ORIGIN = "https://medmethoddirect.com";
const NOW = Date.parse("2026-11-27T18:00:00.000Z");
const auth = { clientCheckoutUUID: UUID, paymentToken: TOKEN, paypalOrderId: "PAYPALORDER" };
const receipt = { internalOrderUUID: ORDER_UUID, paypalOrderId: auth.paypalOrderId, captureId: null,
  amount: "179.00", shipping_fee: "30.00", mode: "live" as const, is_test: false, status: "PENDING" as const };
function fixtureConfig(): Glp1ShippingConfig {
  return { last_updated: "2026-11-27T17:00:00.000Z", priority: ["HoustonRx", "Promise", "West Egg"],
    routing: Object.fromEntries(GLP1_ROUTING_STATES.map(state => [state, { HoustonRx: "ACTIVE", Promise: "ACTIVE", "West Egg": "ACTIVE" }])) as Glp1ShippingConfig["routing"],
    fees: { HoustonRx: { shipping_service: "Overnight", per_shipment_cents: 2500 },
      Promise: { shipping_service: "Express Overnight", florida_per_shipment_cents: 2500, other_state_per_shipment_cents: 3000 },
      "West Egg": { shipping_service: "Overnight cold-chain", per_vial_per_strength_cents: 3000 } },
    plans: { monthly: { shipments_in_plan: 1, vials_per_shipment: 1 }, quarter: { shipments_in_plan: 1, vials_per_shipment: 3 } } };
}
function seed(change: Partial<TirzepatideLpOrderRecord> = {}) {
  const snapshot = validateTirzepatidePhase1({ first_name: "Test", last_name: "Patient", email: "router-fixture@example.invalid", phone: "5555550100",
    date_of_birth: "1985-01-15", state: "Texas", biological_sex: "Female", primary_goal: "Sustainable Weight Loss", pregnancy_breastfeeding: "No",
    height_feet: 5, height_inches: 6, weight_lbs: 200, goal_weight_lbs: 160, medical_conditions: [], recent_upcoming_surgery: "No", surgery_details: "",
    prior_glp1_use: "Never Taken", medication_choice: "Tirzepatide", plan: "monthly", shipping_address_line1: "123 Test Street", shipping_address_line2: "",
    shipping_city: "Raleigh", shipping_state: "North Carolina", shipping_zip: "27601" });
  const record: TirzepatideLpOrderRecord = { clientCheckoutUUID: UUID, internalOrderUUID: ORDER_UUID, fingerprint: "fixture", paymentToken: TOKEN,
    snapshot, plan: "monthly", medicationCents: 14900, shippingCents: 3000, totalCents: 17900,
    shipping: { pharmacy_route: "Promise", shipping_service: "Express Overnight", shipments_in_plan: 1, vials_per_shipment: 1, config_updated_at: "2026-11-27T17:00:00.000Z" },
    mode: "live", is_test: false, demo_mode: false, createdAt: NOW - 1000, createRequestId: UUID, captureRequestId: ORDER_UUID,
    state: "ready", paypalOrderId: auth.paypalOrderId, createAttempts: 1, captureAttempts: 0, firstCreateAttemptAt: NOW - 1000,
    publicOrigin: ORIGIN, ...change };
  h.records.set(record.clientCheckoutUUID, structuredClone(record)); return record;
}
function caller(options: { role?: "admin" | "user"; cookie?: string; origin?: string; demoHeader?: string | string[] } = {}) {
  const setHeader = vi.fn();
  const ctx = { req: { headers: { origin: options.origin ?? ORIGIN, cookie: options.cookie, "x-mmd-tirz-demo": options.demoHeader } }, res: { setHeader },
    user: options.role ? { role: options.role } : null } as unknown as TrpcContext;
  return { api: tirzepatideLpRouter.createCaller(ctx), setHeader };
}
const admin = () => caller({ role: "admin" }).api;
const tick = () => new Promise<void>(resolve => setImmediate(resolve));

beforeEach(() => {
  vi.restoreAllMocks(); vi.clearAllMocks(); h.records.clear(); vi.spyOn(Date, "now").mockReturnValue(NOW);
  h.network.mockReset().mockImplementation(async () => { throw new Error("Network forbidden in router tests"); }); vi.stubGlobal("fetch", h.network);
  h.config.mockReset().mockResolvedValue({ mode: "live", clientId: "PUBLIC_FIXTURE", clientSecret: "LOCAL_TEST_ONLY" });
  h.netvalveConfig.mockReset().mockReturnValue({mode: "sandbox", apiKey: "MOCK_API_KEY", clientId: "MOCK_CLIENT", siteId: "MOCK_SITE"});
  h.fields.mockReset().mockResolvedValue({provider: "netvalve", mode: "sandbox", scriptSrc: "https://sdk.sandbox-netvalve.com/fields.js", integrity: "MOCK", paymentToken: ORDER_UUID});
  h.netvalveCreate.mockReset(); h.netvalveCapture.mockReset(); h.netvalveStatus.mockReset();
  h.getShipping.mockReset().mockResolvedValue(fixtureConfig()); h.updateShipping.mockReset().mockResolvedValue(fixtureConfig());
  h.store.isConfigured.mockReturnValue(true); h.store.list.mockReset().mockImplementation(async () => [...h.records.values()]);
  h.store.findByPaymentToken.mockReset().mockResolvedValue(null); h.store.findByResumeToken.mockReset().mockResolvedValue(null);
  h.store.findByOrderUUID.mockReset().mockResolvedValue(UUID);
  h.create.mockReset().mockResolvedValue({ ...receipt, paymentToken: TOKEN });
  h.capture.mockReset().mockResolvedValue(receipt); h.status.mockReset().mockResolvedValue(receipt); h.process.mockReset().mockResolvedValue(undefined);
  h.samples.mockReset().mockResolvedValue({ order_id: ORDER_UUID, paid_http_status: 0, medical_http_status: 0,
    paid_payload: { is_test: true, payment_verified: false }, medical_payload: { is_test: true, payment_verified: false }, documents: {} });
});
afterEach(() => { expect(h.network).not.toHaveBeenCalled(); expect(h.documents).not.toHaveBeenCalled(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

describe("actual Tirzepatide LP router callers", () => {
  it("public ACTIVE-route quotes have exact server totals and no pharmacy/contact/internal metadata", async () => {
    const config = fixtureConfig(); config.routing.Michigan.HoustonRx = "PENDING";
    config.routing.Virginia = { HoustonRx: "PENDING", Promise: "PENDING", "West Egg": "ACTIVE" };
    h.getShipping.mockResolvedValue(config);
    const { api, setHeader } = caller();
    expect(await api.quote({ state: "mi", plan: "monthly" })).toEqual({ served: true, state: "Michigan", plan: "monthly",
      medication_cents: 14900, shipping_fee: "30.00", total: "179.00" });
    expect(await api.quote({ state: "VA", plan: "quarter" })).toEqual({ served: true, state: "Virginia", plan: "quarter",
      medication_cents: 29900, shipping_fee: "90.00", total: "389.00" });
    expect(await api.quote({ state: "Texas", plan: "quarter" })).toEqual({ served: true, state: "Texas", plan: "quarter",
      medication_cents: 29900, shipping_fee: "25.00", total: "324.00" });
    expect(setHeader).toHaveBeenCalledWith("Cache-Control", "no-store, private"); expect(setHeader).toHaveBeenCalledWith("Referrer-Policy", "no-referrer");
  });

  it("unserved quotes return served=false, zero payable total, and the exact Care Team message", async () => {
    const config = fixtureConfig(); config.routing.Texas = { HoustonRx: "PENDING", Promise: "NO", "West Egg": "NO" }; h.getShipping.mockResolvedValue(config);
    for (const state of ["Texas", "California"]) expect(await caller().api.quote({ state, plan: "monthly" })).toEqual({
      served: false, state, plan: "monthly", medication_cents: 14900, shipping_fee: "0.00", total: "0.00",
      message: `We don't ship to ${state} yet. Questions? Call our Care Team at (888) 362-7011.`,
    });
    expect(h.create).not.toHaveBeenCalled();
  });

  it("rejects hostile/non-TLS patient origins before any configuration or payment operation", async () => {
    for (const origin of ["https://evil.invalid", "https://medmethoddirect.com.evil.invalid", "http://medmethoddirect.com", "null"]) {
      const { api } = caller({ origin });
      await expect(api.quote({ state: "Texas", plan: "monthly" })).rejects.toMatchObject({ code: "FORBIDDEN", message: "Checkout origin is unavailable." });
      await expect(api.status(auth)).rejects.toMatchObject({ code: "FORBIDDEN" });
      await expect(api.resume({ token: TOKEN })).rejects.toMatchObject({ code: "FORBIDDEN" });
    }
    expect(h.getShipping).not.toHaveBeenCalled(); expect(h.status).not.toHaveBeenCalled(); expect(h.store.findByResumeToken).not.toHaveBeenCalled();
  });

  it("returns only NetValve Sandbox identity, demands secure storage and keeps shared PayPal configuration untouched", async () => {
    expect(await caller().api.config({ demo_mode: false })).toEqual({ provider: "netvalve", mode: "sandbox" });
    expect(h.netvalveConfig).toHaveBeenCalledWith(); expect(h.config).not.toHaveBeenCalled();
    await expect(caller().api.config({ demo_mode: true })).rejects.toMatchObject({ code: "FORBIDDEN" });
    const demoCaller = caller({demoHeader: issueTirzepatideDemoCapability().token}).api;
    await expect(demoCaller.config({ demo_mode: true })).rejects.toMatchObject({ code: "FORBIDDEN" });
    h.store.isConfigured.mockReturnValue(false); await expect(caller().api.config({ demo_mode: false })).rejects.toMatchObject({ code: "BAD_REQUEST" });
  });

  it("returns only selected Live identity without exposing the separate credentials", async () => {
    h.netvalveConfig.mockReturnValue({mode: "live", apiKey: "PRIVATE_LIVE_FIXTURE", clientId: "PRIVATE_LIVE_CLIENT", siteId: "PRIVATE_LIVE_SITE"});
    const result = await caller().api.config({demo_mode: false});
    expect(result).toEqual({provider: "netvalve", mode: "live"});
    expect(JSON.stringify(result)).not.toContain("PRIVATE_LIVE");
    expect(h.config).not.toHaveBeenCalled();
    expect(h.fields).not.toHaveBeenCalled();
  });

  it("sanitizes missing or invalid selected configuration without falling back to another processor", async () => {
    h.netvalveConfig.mockRejectedValue(new Error("PRIVATE_CONFIGURATION_DETAILS"));
    await expect(caller().api.config({demo_mode: false})).rejects.toMatchObject({code: "BAD_REQUEST", message: "This request could not be completed. Please check your information or contact the Care Team; do not make another payment."});
    expect(h.config).not.toHaveBeenCalled();
    expect(h.fields).not.toHaveBeenCalled();
  });

  it("strictly gates browser envelopes, safely masks failures, and kicks delivery only for COMPLETED capture/status receipts", async () => {
    const { api } = caller(); seed();
    await expect(api.createOrder({ checkout_uuid: UUID, phase1: {}, demo_mode: false, amount: "0.01" } as never)).rejects.toMatchObject({ code: "BAD_REQUEST" });
    await expect(api.capture({ ...auth, browser_health_metadata: "forbidden" } as never)).rejects.toMatchObject({ code: "BAD_REQUEST" });
    await expect(api.status({ ...auth, card_number: "NOT-A-CARD" } as never)).rejects.toMatchObject({ code: "BAD_REQUEST" });
    expect(h.create).not.toHaveBeenCalled(); expect(h.capture).not.toHaveBeenCalled(); expect(h.status).not.toHaveBeenCalled();
    expect(await api.status(auth)).toEqual(receipt); expect(await api.capture(auth)).toEqual(receipt); await tick(); expect(h.process).not.toHaveBeenCalled();
    h.status.mockResolvedValue({ ...receipt, status: "COMPLETED", captureId: "PAYPALCAPTURE" });
    h.capture.mockResolvedValue({ ...receipt, status: "COMPLETED", captureId: "PAYPALCAPTURE" });
    expect((await api.status(auth)).status).toBe("COMPLETED");
    await vi.waitFor(() => expect(h.process).toHaveBeenCalledTimes(1));
    expect((await api.capture(auth)).status).toBe("COMPLETED");
    await vi.waitFor(() => expect(h.process).toHaveBeenCalledTimes(2)); expect(h.process).toHaveBeenCalledWith(UUID);
    h.capture.mockRejectedValue(new TirzepatideLpPaymentError("declined"));
    await expect(api.capture(auth)).rejects.toMatchObject({ code: "BAD_REQUEST", message: "Your card was declined. Please check the details or try a different card." });
    h.status.mockRejectedValue(new Error("sensitive-provider-debug@example.invalid"));
    await expect(api.status(auth)).rejects.toMatchObject({ code: "BAD_REQUEST", message: "This request could not be completed. Please check your information or contact the Care Team; do not make another payment." });
    await expect(api.restore({ payment_token: TOKEN })).rejects.toMatchObject({ code: "BAD_REQUEST", message: "This request could not be completed. Please check your information or contact the Care Team; do not make another payment." });
    await expect(api.resume({ token: TOKEN })).rejects.toMatchObject({ code: "BAD_REQUEST", message: "This request could not be completed. Please check your information or contact the Care Team; do not make another payment." });
  });

  it("requires admin authorization for ALL admin functions; anonymous, ordinary OAuth user, and invalid sa_session fail", async () => {
    for (const options of [{}, { role: "user" as const }, { cookie: "sa_session=invalid-test-token" }]) {
      const { api } = caller(options);
      for (const work of [() => api.getShippingConfig(), () => api.updateShippingConfig({ config: fixtureConfig() }), () => api.getOrders(),
        () => api.resendKeragon({ order_id: ORDER_UUID }), () => api.sendTestEvents({ request_id: ORDER_UUID }), () => api.issueDemoLink()])
        await expect(work()).rejects.toMatchObject({ code: "FORBIDDEN" });
    }
    expect(h.getShipping).not.toHaveBeenCalled(); expect(h.updateShipping).not.toHaveBeenCalled(); expect(h.store.list).not.toHaveBeenCalled();
    expect(h.store.findByOrderUUID).not.toHaveBeenCalled(); expect(h.samples).not.toHaveBeenCalled();
  });

  it("accepts OAuth admin or a cryptographically valid expiring sa_session but rejects wrong-type/expired signed sessions", async () => {
    const key = new TextEncoder().encode("router-test-only-not-a-production-secret_super_admin");
    const signed = (type: string, expiration: number) => new SignJWT({ email: "admin-fixture@example.invalid", type }).setProtectedHeader({ alg: "HS256" })
      .setExpirationTime(expiration).sign(key);
    const future = Math.floor(new Date().getTime() / 1000) + 600;
    const token = await signed("super_admin", future);
    expect(await admin().getShippingConfig()).toEqual(fixtureConfig());
    expect(await caller({ cookie: `sa_session=${token}` }).api.getShippingConfig()).toEqual(fixtureConfig());
    for (const bad of [await signed("user", future), await signed("super_admin", 1)])
      await expect(caller({ cookie: `sa_session=${bad}` }).api.getOrders()).rejects.toMatchObject({ code: "FORBIDDEN" });
  });

  it("admin getOrders omits admin samples and ALL capabilities/clinical/private record fields", async () => {
    const r = seed({ completedAt: NOW, keragonFailed: true, resumeToken: "R".repeat(43), resumeTokenHash: "b".repeat(64),
      medical: { optional_notes: "PRIVATE_MEDICAL" }, deliveries: { paid: { status: "sent", attempts: 1, nextAttemptAt: NOW, httpStatus: 200 },
        medical: { status: "failed", attempts: 4, nextAttemptAt: NOW, httpStatus: 503 } } });
    const sample = { ...r, clientCheckoutUUID: ORDER_UUID, internalOrderUUID: UUID, adminSample: {
      paid: {}, medical: {}, paid_status: 0, medical_status: 0, paid_attempted: false, medical_attempted: false } };
    h.records.set(ORDER_UUID, sample);
    expect(await admin().getOrders()).toEqual([{ order_id: ORDER_UUID, name: "Test Patient", email: r.snapshot.email,
      plan: "Monthly", amount: "179.00", pharmacy_route: "Promise", status: "ready_for_review", is_test: false, keragon_failed: true,
      delivery_status: "sent / failed" }]);
    expect(h.store.list).toHaveBeenCalledWith(100);
  });

  it("admin resend queues only failed paid/medical deliveries via the real resend gate, without replaying successes or sending", async () => {
    seed({ state: "verified", verifiedPayment: { provider: "paypal", status: "COMPLETED", internalOrderUUID: ORDER_UUID,
      paypalOrderId: auth.paypalOrderId, captureId: "PAYPALCAPTURE", currency: "USD", amount: "179.00", shipping_fee: "30.00",
      mode: "live", is_test: false, verifiedAt: NOW - 1000 },
      deliveries: { paid: { status: "sent", attempts: 1, nextAttemptAt: Number.MAX_SAFE_INTEGER, httpStatus: 200 },
        medical: { status: "failed", attempts: 4, nextAttemptAt: Number.MAX_SAFE_INTEGER, httpStatus: 503 },
        reminder: { status: "failed", attempts: 4, nextAttemptAt: Number.MAX_SAFE_INTEGER, httpStatus: 503 } } });
    expect(await admin().resendKeragon({ order_id: ORDER_UUID })).toEqual({ queued: true });
    expect(h.resend).toHaveBeenCalledWith(UUID);
    expect(h.records.get(UUID)!.deliveries).toEqual({
      paid: { status: "sent", attempts: 1, nextAttemptAt: Number.MAX_SAFE_INTEGER, httpStatus: 200 },
      medical: { status: "pending", attempts: 0, nextAttemptAt: NOW, httpStatus: 0 },
      reminder: { status: "failed", attempts: 4, nextAttemptAt: Number.MAX_SAFE_INTEGER, httpStatus: 503 },
    });
    expect(h.process).not.toHaveBeenCalled();
    h.store.findByOrderUUID.mockResolvedValue(null); await expect(admin().resendKeragon({ order_id: ORDER_UUID })).rejects.toMatchObject({ code: "BAD_REQUEST" });
  });

  it("admin sample procedure delegates only the admin-authorized request UUID/origin to a mocked sender, with no actual send/provider", async () => {
    const result = await admin().sendTestEvents({ request_id: ORDER_UUID });
    expect(h.samples).toHaveBeenCalledTimes(1); expect(h.samples).toHaveBeenCalledWith(ORDER_UUID, ORIGIN);
    expect(result).toMatchObject({ order_id: ORDER_UUID, paid_http_status: 0, medical_http_status: 0,
      paid_payload: { is_test: true, payment_verified: false }, medical_payload: { is_test: true, payment_verified: false } });
    expect(h.create).not.toHaveBeenCalled(); expect(h.capture).not.toHaveBeenCalled(); expect(h.status).not.toHaveBeenCalled(); expect(h.process).not.toHaveBeenCalled();
  });

  it("structurally preserves the prepared-only disabled worker, own cron UID gate, test skips and GET-only reconciliation", () => {
    // Deliberately do not import/register the Express worker, authenticate with SDK, read DB or execute network jobs.
    const source = readFileSync(new URL("./tirzepatideLpRoutes.ts", import.meta.url), "utf8");
    expect(source).toContain('app.post("/api/scheduled/tirzepatide-lp"');
    expect(source).toContain("!user.isCron || !user.taskUid");
    expect(source).toContain("eq(tirzepatideLpConfig.scheduleCronTaskUid, taskUid)");
    expect(source).toContain("!rows[0] || rows[0].workerEnabled !== 1");
    expect(source.indexOf("workerEnabled !== 1")).toBeLessThan(source.indexOf("const delivery = await getTirzepatideDelivery()"));
    expect(source).toContain('record.is_test || record.mode !== "live" || record.adminSample');
    expect(source).toContain("tirzepatideLpPayment.status(");
    expect(source).not.toMatch(/tirzepatideLpPayment\.(capture|create)\s*\(|setInterval\s*\(|createHeartbeatJob|createSchedule|scheduleTask/);
    expect(source).toContain("allowMethodOverride: true");
  });
});

describe("secret-gated simulated walkthrough router", () => {
  const demoApi = () => caller({demoHeader: issueTirzepatideDemoCapability().token}).api;
  const phase1 = () => { const p = seed().snapshot; h.records.clear(); return {...p, first_name: "Demo", last_name: "Patient", email: "demo.patient@example.com", phone: "+14045550123", state: "Georgia", shipping_state: "Georgia", shipping_city: "Atlanta", shipping_address_line1: "123 Demo St", shipping_zip: "30301"}; };
  const medical = {current_medications: [{name: "Metformin", dosage: "500 mg", directions: ""}, {name: "Vitamin D", dosage: "1000 IU", directions: ""}],
    medications_none: false, allergies_text: "", allergies_none: true, gastroparesis: "No", kidney_disease: "No", diabetic_retinopathy: "No", prior_weight_loss_surgery: "No",
    pregnancy_plans: "No", contraception: "", flagged_details: {}, optional_notes: "Demo only", consent_telehealth: true, consent_compounded: true, consent_terms_privacy: true, signature_typed_name: "Demo Patient"};

  it("issues links only to admins and recognizes the signed demo header", async () => {
    await expect(caller().api.issueDemoLink()).rejects.toMatchObject({code: "FORBIDDEN"});
    const issued = await admin().issueDemoLink();
    expect(issued.expires_at).toBeGreaterThan(NOW);
    expect(await caller({demoHeader: issued.token}).api.demoInfo()).toEqual({enabled: true, mode: "sandbox", checkout: "simulated", expires_at: issued.expires_at});
    expect(h.config).not.toHaveBeenCalled(); expect(h.create).not.toHaveBeenCalled();
  });
  it("rejects missing, forged, expired and multi-value demo headers before any work", async () => {
    for (const header of [undefined, "forged-token", ["one", "two"], issueTirzepatideDemoCapability(NOW - 91 * 86400000).token]) {
      const api = caller({demoHeader: header}).api;
      await expect(api.demoInfo()).rejects.toMatchObject({code: "FORBIDDEN"});
      await expect(api.demoCheckout({checkout_uuid: UUID, phase1: {}})).rejects.toMatchObject({code: "FORBIDDEN"});
    }
    expect(h.config).not.toHaveBeenCalled(); expect(h.create).not.toHaveBeenCalled(); expect(h.records.size).toBe(0);
  });
  it("denies provider configuration for signed demo even with a false browser demo flag", async () => {
    await expect(demoApi().config({demo_mode: false})).rejects.toMatchObject({code: "FORBIDDEN"});
    await expect(demoApi().netvalveFields()).rejects.toMatchObject({code: "FORBIDDEN"});
    expect(h.config).not.toHaveBeenCalled(); expect(h.netvalveConfig).not.toHaveBeenCalled(); expect(h.fields).not.toHaveBeenCalled();
  });
  it("persists a duplicate-safe dummy walkthrough with no provider capture, outbox, PDFs or deliveries", async () => {
    const api = demoApi(), input = {checkout_uuid: UUID, phase1: phase1()};
    const checkout = await api.demoCheckout(input);
    expect(checkout.receipt).toMatchObject({amount: "174.00", shipping_fee: "25.00", captureId: null, mode: "sandbox", is_test: true, simulated: true, payment_verified: false});
    expect(await api.demoCheckout(input)).toEqual(checkout);
    expect(await api.demoComplete({auth: checkout.auth, medical})).toEqual({status: "completed"});
    expect(await api.demoComplete({auth: checkout.auth, medical})).toEqual({status: "completed"});
    const stored = h.records.get(UUID)!;
    expect(stored).toMatchObject({is_test: true, demo_mode: true, mode: "sandbox", createAttempts: 0, captureAttempts: 0, demoSimulation: {status: "completed"}, nextSweepAt: Number.MAX_SAFE_INTEGER});
    expect(stored.verifiedPayment).toBeUndefined(); expect(stored.outbox).toBeUndefined(); expect(stored.deliveries).toBeUndefined(); expect(stored.documents).toBeUndefined();
    expect(h.config).not.toHaveBeenCalled(); expect(h.create).not.toHaveBeenCalled(); expect(h.capture).not.toHaveBeenCalled(); expect(h.status).not.toHaveBeenCalled(); expect(h.process).not.toHaveBeenCalled();
  });
  it("never routes a synthetic demo record through the actual provider endpoints", async () => {
    const api = demoApi(), result = await api.demoCheckout({checkout_uuid: UUID, phase1: phase1()});
    for (const [patient, code] of [[api, "FORBIDDEN"], [caller().api, "BAD_REQUEST"]] as const) {
      await expect(patient.capture(result.auth)).rejects.toMatchObject({code});
      await expect(patient.status(result.auth)).rejects.toMatchObject({code});
      await expect(patient.complete({auth: result.auth, medical})).rejects.toMatchObject({code});
    }
    expect(h.capture).not.toHaveBeenCalled(); expect(h.status).not.toHaveBeenCalled(); expect(h.process).not.toHaveBeenCalled();
  });
  it("prevents secret demo callers from capturing or restoring real patient orders", async () => {
    seed(); const api = demoApi();
    await expect(api.capture(auth)).rejects.toMatchObject({code: "FORBIDDEN"});
    await expect(api.status(auth)).rejects.toMatchObject({code: "FORBIDDEN"});
    await expect(api.restore({payment_token: TOKEN})).rejects.toMatchObject({code: "FORBIDDEN"});
    await expect(api.resume({token: TOKEN})).rejects.toMatchObject({code: "FORBIDDEN"});
    expect(h.capture).not.toHaveBeenCalled(); expect(h.status).not.toHaveBeenCalled(); expect(h.store.findByPaymentToken).not.toHaveBeenCalled(); expect(h.store.findByResumeToken).not.toHaveBeenCalled();
  });
  it("still blocks unserved shipping states before saving any demo order", async () => {
    const p = phase1();
    await expect(demoApi().demoCheckout({checkout_uuid: UUID, phase1: {...p, shipping_state: "California"}})).rejects.toMatchObject({code: "BAD_REQUEST"});
    expect(h.records.size).toBe(0); expect(h.create).not.toHaveBeenCalled();
  });
});
