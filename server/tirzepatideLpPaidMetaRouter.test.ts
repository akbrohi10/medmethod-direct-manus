import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { TrpcContext } from "./_core/context";
import type { TirzepatideLpLockedRecord } from "./tirzepatideLpPayment";
import type { TirzepatideLpOrderRecord } from "./tirzepatideLpRecords";
import { COOKIE_NAME } from "../shared/const";

// Same caller/store/provider harness as tirzepatideLpRouter.test.ts, with a
// per-record queue so concurrent claims exercise the real durable-claim gate.
const h = vi.hoisted(() => {
  const records = new Map<string, TirzepatideLpOrderRecord>();
  const queues = new Map<string, Promise<unknown>>();
  const save = vi.fn(async (record: TirzepatideLpOrderRecord) => {
    records.set(record.clientCheckoutUUID, structuredClone(record));
  });
  const store = {
    isConfigured: vi.fn(() => true), hashCapability: vi.fn(),
    withRecord: vi.fn(<T>(id: string, work: (locked: TirzepatideLpLockedRecord<TirzepatideLpOrderRecord>) => Promise<T>) => {
      const task = (queues.get(id) ?? Promise.resolve()).then(() => work({
        read: async () => records.has(id) ? structuredClone(records.get(id)!) : null,
        save,
      }));
      queues.set(id, task.then(() => undefined, () => undefined));
      return task;
    }),
    findByPaymentToken: vi.fn(), findByResumeToken: vi.fn(), findByOrderUUID: vi.fn(), candidates: vi.fn(), list: vi.fn(),
  };
  return { records, queues, store, save, getShipping: vi.fn(), updateShipping: vi.fn(),
    create: vi.fn(), capture: vi.fn(), status: vi.fn(), network: vi.fn<typeof fetch>(),
    netvalveConfig: vi.fn(), fields: vi.fn(), netvalveCreate: vi.fn(), netvalveCapture: vi.fn(), netvalveStatus: vi.fn(),
    deliveryFactory: vi.fn(), samples: vi.fn(), documents: vi.fn() };
});
vi.mock("./_core/env", () => ({ ENV: { cookieSecret: "router-test-only-not-a-production-secret" } }));
vi.mock("./tirzepatideLpStore", () => ({ createTirzepatideLpStore: () => h.store }));
vi.mock("./tirzepatideLpConfiguration", () => ({ getTirzepatideShippingConfig: h.getShipping, updateTirzepatideShippingConfig: h.updateShipping }));
vi.mock("./tirzepatideLpPayment", async importOriginal => {
  const actual = await importOriginal<typeof import("./tirzepatideLpPayment")>();
  return { ...actual, createTirzepatideLpPaymentService: () => ({ create: h.create, capture: h.capture, status: h.status }) };
});
vi.mock("./tirzepatideLpNetvalve", () => ({ getTirzepatideLpNetvalveConfig: h.netvalveConfig,
  initializeTirzepatideLpNetvalveFields: h.fields,
  createTirzepatideLpNetvalvePaymentService: () => ({ create: h.netvalveCreate, capture: h.netvalveCapture, status: h.netvalveStatus }) }));
vi.mock("./tirzepatideLpDelivery", () => ({ createTirzepatideLpDelivery: h.deliveryFactory }));
vi.mock("./tirzepatideLpDocuments", () => ({ generateTirzepatideDocuments: h.documents, tirzepatideLpDocuments: { register: vi.fn() } }));
vi.mock("./tirzepatideLpAdminSamples", () => ({ sendTirzepatideAdminSamples: h.samples }));

import { tirzepatideLpRouter } from "./routers/tirzepatideLp";
import { validateTirzepatidePhase1 } from "./tirzepatideLpModel";
import { issueTirzepatideDemoCapability } from "./tirzepatideLpDemo";
import { issueTirzepatideHotjarTestCapability } from "./tirzepatideLpHotjarTest";

const UUID = "00000000-0000-4000-8000-000000000001";
const ORDER_UUID = "00000000-0000-4000-8000-000000000002";
const TOKEN = "A".repeat(43);
const ORIGIN = "https://medmethoddirect.com";
const NOW = Date.parse("2026-11-27T18:00:00.000Z");
const NATIVE_ORDER = `NV${ORDER_UUID.replace(/-/g, "").toUpperCase()}`;
const auth = { clientCheckoutUUID: UUID, paymentToken: TOKEN, paypalOrderId: NATIVE_ORDER };
const RPC_PATH = "/api/trpc/tirzepatideLp.claimPaidLead";
function seed(change: Partial<TirzepatideLpOrderRecord> = {}) {
  const snapshot = validateTirzepatidePhase1({ first_name: "Test", last_name: "Patient", email: "router-fixture@example.invalid", phone: "5555550100",
    date_of_birth: "1985-01-15", state: "Texas", biological_sex: "Female", primary_goal: "Sustainable Weight Loss", pregnancy_breastfeeding: "No",
    height_feet: 5, height_inches: 6, weight_lbs: 200, goal_weight_lbs: 160, medical_conditions: [], recent_upcoming_surgery: "No", surgery_details: "",
    prior_glp1_use: "Never Taken", medication_choice: "Tirzepatide", plan: "monthly", shipping_address_line1: "123 Test Street", shipping_address_line2: "",
    shipping_city: "Raleigh", shipping_state: "North Carolina", shipping_zip: "27601" });
  // Live appears ONLY in mocked historical records; current NetValve config stays Sandbox.
  const record: TirzepatideLpOrderRecord = { clientCheckoutUUID: UUID, internalOrderUUID: ORDER_UUID, fingerprint: "fixture", paymentToken: TOKEN,
    snapshot, plan: "monthly", medicationCents: 14900, shippingCents: 3000, totalCents: 17900,
    shipping: { pharmacy_route: "Promise", shipping_service: "Express Overnight", shipments_in_plan: 1, vials_per_shipment: 1, config_updated_at: "2026-11-27T17:00:00.000Z" },
    provider: "netvalve", mode: "live", is_test: false, demo_mode: false, createdAt: NOW - 1000, createRequestId: UUID, captureRequestId: ORDER_UUID,
    state: "verified", paypalOrderId: NATIVE_ORDER, netvalveTransactionId: "1234567", createAttempts: 1, captureAttempts: 1, firstCreateAttemptAt: NOW - 1000,
    publicOrigin: ORIGIN, verifiedPayment: { provider: "netvalve", status: "COMPLETED", internalOrderUUID: ORDER_UUID,
      paypalOrderId: NATIVE_ORDER, captureId: "1234567", currency: "USD", amount: "179.00", shipping_fee: "30.00", mode: "live", is_test: false, verifiedAt: NOW - 1000 },
    outbox: { eventId: ORDER_UUID, state: "pending", createdAt: NOW - 1000, payload: { fixture: "Existing paid payload" } },
    deliveries: { paid: { status: "sent", attempts: 1, nextAttemptAt: Number.MAX_SAFE_INTEGER, httpStatus: 204 } },
    nextSweepAt: Number.MAX_SAFE_INTEGER, ...change };
  h.records.set(record.clientCheckoutUUID, structuredClone(record));
  return record;
}
function caller(options: { role?: "admin" | "user"; cookie?: string; origin?: string; originalUrl?: string;
  demoHeader?: string | string[]; hotjarHeader?: string | string[] } = {}) {
  const setHeader = vi.fn();
  const ctx = { req: { originalUrl: options.originalUrl ?? RPC_PATH,
    headers: { origin: options.origin ?? ORIGIN, cookie: options.cookie, "x-mmd-tirz-demo": options.demoHeader, "x-mmd-tirz-hjtest": options.hotjarHeader } },
    res: { setHeader }, user: options.role ? { role: options.role } : null } as unknown as TrpcContext;
  return { api: tirzepatideLpRouter.createCaller(ctx), setHeader };
}
beforeEach(() => {
  vi.restoreAllMocks(); vi.clearAllMocks(); h.records.clear(); h.queues.clear();
  vi.spyOn(Date, "now").mockReturnValue(NOW); vi.stubEnv("NODE_ENV", "production");
  h.network.mockReset().mockImplementation(async () => { throw new Error("Network forbidden in router tests"); });
  vi.stubGlobal("fetch", h.network);
  h.netvalveConfig.mockReset().mockReturnValue({ mode: "sandbox", apiKey: "MOCK_API_KEY", clientId: "MOCK_CLIENT", siteId: "MOCK_SITE" });
  h.store.isConfigured.mockReturnValue(true);
  h.save.mockReset().mockImplementation(async record => { h.records.set(record.clientCheckoutUUID, structuredClone(record)); });
});
afterEach(() => {
  for (const forbidden of [h.network, h.documents, h.deliveryFactory, h.samples, h.create, h.capture, h.status,
    h.netvalveConfig, h.fields, h.netvalveCreate, h.netvalveCapture, h.netvalveStatus, h.getShipping, h.updateShipping,
    h.store.findByPaymentToken, h.store.findByResumeToken, h.store.findByOrderUUID, h.store.list]) expect(forbidden).not.toHaveBeenCalled();
  vi.unstubAllEnvs(); vi.unstubAllGlobals(); vi.restoreAllMocks();
});

function expectUnchanged(before: TirzepatideLpOrderRecord) {
  expect(h.records.get(before.clientCheckoutUUID)).toEqual(before);
  expect(h.save).not.toHaveBeenCalled();
}
describe("paid-only Meta RPC through the actual isolated router", () => {
  it("returns only an independent event ID after durable verification and changes only the claim flag", async () => {
    const before = seed();
    const { api, setHeader } = caller();
    const result = await api.claimPaidLead(auth);
    expect(result).toEqual({ eligible: true, eventId: expect.stringMatching(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i) });
    if (!result.eligible) throw new Error("Expected mocked paid record to be eligible");
    expect([UUID, ORDER_UUID, NATIVE_ORDER, "1234567", TOKEN]).not.toContain(result.eventId);
    expect(h.store.withRecord).toHaveBeenCalledWith(UUID, expect.any(Function));
    expect(h.save).toHaveBeenCalledOnce();
    const { paidMetaClaim, ...unchanged } = h.records.get(UUID)!;
    expect(paidMetaClaim).toEqual({ eventId: result.eventId, claimedAt: NOW });
    expect(unchanged).toEqual(before);
    expect(setHeader).toHaveBeenCalledWith("Cache-Control", "no-store, private");
    expect(setHeader).toHaveBeenCalledWith("Referrer-Policy", "no-referrer");
    expect(await api.claimPaidLead(auth)).toEqual({ eligible: false });
    expect(await caller().api.claimPaidLead(auth)).toEqual({ eligible: false });
    expect(h.save).toHaveBeenCalledOnce();
  });

  it("does not return permission until the claim save resolves", async () => {
    const before = seed();
    let release!: () => void;
    const durable = new Promise<void>(resolve => { release = resolve; });
    h.save.mockImplementation(async record => { await durable; h.records.set(record.clientCheckoutUUID, structuredClone(record)); });
    let settled = false;
    const result = caller().api.claimPaidLead(auth).then(value => { settled = true; return value; });
    await vi.waitFor(() => expect(h.save).toHaveBeenCalledOnce());
    expect(settled).toBe(false);
    expect(h.records.get(UUID)).toEqual(before);
    release();
    expect(await result).toMatchObject({ eligible: true });
    expect(h.records.get(UUID)!.paidMetaClaim).toBeDefined();
  });

  it("allows exactly one of simultaneous callers and never reissues the committed claim", async () => {
    seed();
    const results = await Promise.all(Array.from({ length: 6 }, () => caller().api.claimPaidLead(auth)));
    expect(results.filter(value => value.eligible)).toHaveLength(1);
    expect(results.filter(value => !value.eligible)).toHaveLength(5);
    expect(h.save).toHaveBeenCalledOnce();
    expect(await caller().api.claimPaidLead(auth)).toEqual({ eligible: false });
  });

  it.each([
    { ...auth, email: "private@example.invalid" }, { ...auth, amount: "0.01" },
    { ...auth, eventId: ORDER_UUID }, { ...auth, netvalvePaymentToken: ORDER_UUID },
    { ...auth, clientCheckoutUUID: "invalid" }, { ...auth, paymentToken: "invalid" },
  ])("rejects strict malformed or extra browser input %# before storage", async input => {
    const before = seed();
    await expect(caller().api.claimPaidLead(input as never)).rejects.toMatchObject({ code: "BAD_REQUEST" });
    expect(h.store.withRecord).not.toHaveBeenCalled();
    expectUnchanged(before);
  });

  it.each([
    { ...auth, paymentToken: "B".repeat(43) },
    { ...auth, paypalOrderId: "OTHERORDER" },
    { ...auth, clientCheckoutUUID: ORDER_UUID },
  ])("denies valid-shaped forged capability/order binding %#", async input => {
    const before = seed();
    expect(await caller().api.claimPaidLead(input)).toEqual({ eligible: false });
    expectUnchanged(before);
  });

  it("denies missing records without saving or querying the provider", async () => {
    expect(await caller().api.claimPaidLead(auth)).toEqual({ eligible: false });
    expect(h.records.size).toBe(0);
    expect(h.save).not.toHaveBeenCalled();
  });

  it.each([
    ["Sandbox/test", { mode: "sandbox", is_test: true }], ["test flag", { is_test: true }],
    ["demo flag", { demo_mode: true }], ["simulation", { demoSimulation: { status: "checkout_complete" } }],
    ["admin sample", { adminSample: {} }], ["legacy PayPal", { provider: "paypal" }],
    ["pending", { state: "ready", verifiedPayment: undefined }], ["declined", { state: "declined" }],
    ["uncertain", { state: "capture_uncertain" }], ["unverified", { verifiedPayment: undefined }],
    ["capture mismatch", { netvalveTransactionId: "7654321" }],
    ["already claimed", { paidMetaClaim: { eventId: ORDER_UUID, claimedAt: NOW } }],
  ] as const)("denies %s records with no payment/outbox mutation", async (_name, change) => {
    const before = seed(change as Partial<TirzepatideLpOrderRecord>);
    expect(await caller().api.claimPaidLead(auth)).toEqual({ eligible: false });
    expectUnchanged(before);
  });

  it.each([
    { amount: "0.01" }, { shipping_fee: "0.00" }, { captureId: "NOTACAPTURE" }, { mode: "sandbox" },
    { is_test: true }, { internalOrderUUID: UUID }, { paypalOrderId: "OTHERORDER" },
    { currency: "EUR" }, { status: "PENDING" }, { provider: "paypal" },
  ])("denies mismatched persisted verification %#", async change => {
    const initial = seed();
    const before = seed({ verifiedPayment: { ...initial.verifiedPayment!, ...change } as NonNullable<TirzepatideLpOrderRecord["verifiedPayment"]> });
    expect(await caller().api.claimPaidLead(auth)).toEqual({ eligible: false });
    expectUnchanged(before);
  });

  it.each([{ role: "user" }, { role: "admin" }, { cookie: `${COOKIE_NAME}=fixture` },
    { cookie: "sa_session=fixture" }, { cookie: "manus-cookie=fixture" }] as const)("denies authenticated/admin contexts %# before storage", async options => {
    const before = seed();
    expect(await caller(options).api.claimPaidLead(auth)).toEqual({ eligible: false });
    expect(h.store.withRecord).not.toHaveBeenCalled();
    expectUnchanged(before);
  });

  it.each(["prefill=demo", "demo=secret", "preview=1", "test=1", "is_test=1", "admin=1", "qa=1", "test_event_code=fixture", "mode=demo"])(
    "denies request exclusion %s before storage", async query => {
      const before = seed();
      expect(await caller({ originalUrl: `${RPC_PATH}?${query}` }).api.claimPaidLead(auth)).toEqual({ eligible: false });
      expect(h.store.withRecord).not.toHaveBeenCalled();
      expectUnchanged(before);
    });

  it.each(["development", "test", "staging"])("denies %s environment before storage", async environment => {
    vi.stubEnv("NODE_ENV", environment);
    const before = seed();
    expect(await caller().api.claimPaidLead(auth)).toEqual({ eligible: false });
    expect(h.store.withRecord).not.toHaveBeenCalled();
    expectUnchanged(before);
  });

  it("preserves signed demo, open demo, forged header and QA denial before storage", async () => {
    const before = seed();
    const demo = issueTirzepatideDemoCapability().token;
    const hotjar = issueTirzepatideHotjarTestCapability(demo).token;
    for (const options of [{ demoHeader: demo }, { demoHeader: "open" }, { demoHeader: "forged" },
      { demoHeader: [demo, demo] }, { demoHeader: demo, hotjarHeader: hotjar }, { hotjarHeader: "forged" }]) {
      await expect(caller(options).api.claimPaidLead(auth)).rejects.toMatchObject({ code: "FORBIDDEN" });
    }
    expect(h.store.withRecord).not.toHaveBeenCalled();
    expectUnchanged(before);
  });

  it.each(["https://evil.invalid", "http://medmethoddirect.com", "https://medmethoddirect.com.evil.invalid"])(
    "preserves hostile origin denial for %s", async origin => {
      const before = seed();
      await expect(caller({ origin }).api.claimPaidLead(auth)).rejects.toMatchObject({ code: "FORBIDDEN", message: "Checkout origin is unavailable." });
      expect(h.store.withRecord).not.toHaveBeenCalled();
      expectUnchanged(before);
    });

  it("denies failed durable claim save without corrupting verified payment or the existing outbox", async () => {
    const before = seed();
    h.save.mockRejectedValueOnce(new Error("Private storage error"));
    expect(await caller().api.claimPaidLead(auth)).toEqual({ eligible: false });
    expect(h.records.get(UUID)).toEqual(before);
    expect(h.save).toHaveBeenCalledOnce();
  });
});
