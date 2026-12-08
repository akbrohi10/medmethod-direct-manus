import { createHash } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { TrpcContext } from "./_core/context";
import type { TirzepatidePhase1 } from "./tirzepatideLpModel";
import type { TirzepatideLpOrderRecord } from "./tirzepatideLpRecords";
import type { TirzepatideLpLockedRecord, TirzepatideLpPaymentDependencies, TirzepatideLpPaymentService } from "./tirzepatideLpPayment";
import type { TirzepatideLpNetvalveDependencies } from "./tirzepatideLpNetvalve";

const h = vi.hoisted(() => {
  const records = new Map<string, TirzepatideLpOrderRecord>();
  const active = new Set<string>();
  const save = vi.fn();
  const store = {
    isConfigured: vi.fn(() => true), hashCapability: vi.fn(),
    withRecord: vi.fn(async <T>(id: string, work: (locked: TirzepatideLpLockedRecord<TirzepatideLpOrderRecord>) => Promise<T>) => {
      if (active.has(id)) throw new Error("Nested record lock is forbidden");
      active.add(id);
      try { return await work({read: async () => records.has(id) ? structuredClone(records.get(id)!) : null,
        save: async record => { await save(record); records.set(id, structuredClone(record)); }}); }
      finally { active.delete(id); }
    }),
    findByPaymentToken: vi.fn(), findByResumeToken: vi.fn(), findByOrderUUID: vi.fn(), list: vi.fn(), candidates: vi.fn(),
  };
  return {records, active, save, store, config: vi.fn(), paypalConfig: vi.fn(), nvFetch: vi.fn<typeof fetch>(),
    paypalFetch: vi.fn<typeof fetch>(), network: vi.fn<typeof fetch>(), delivery: vi.fn(), documents: vi.fn(), process: vi.fn(),
    samples: vi.fn(), legacyDeps: undefined as TirzepatideLpPaymentDependencies<TirzepatidePhase1> | undefined,
    nvDeps: undefined as TirzepatideLpNetvalveDependencies<TirzepatidePhase1> | undefined,
    legacyOriginalDeps: undefined as unknown, nvOriginalDeps: undefined as unknown,
    legacy: undefined as TirzepatideLpPaymentService | undefined, inquiryApproved: true, saleUncertain: false};
});
vi.mock("./_core/env", () => ({ENV: {cookieSecret: "netvalve-runtime-test-only-signing-key"}}));
vi.mock("./tirzepatideLpStore", () => ({createTirzepatideLpStore: () => h.store}));
vi.mock("./intakeTextPaymentService", () => ({getIntakeTextPaymentConfig: h.paypalConfig}));
vi.mock("./tirzepatideLpConfiguration", async () => {
  const {GLP1_ROUTING_STATES} = await import("./tirzepatideLpShipping");
  return {getTirzepatideShippingConfig: vi.fn(async () => ({last_updated: "2026-12-01T00:00:00.000Z",
    priority: ["HoustonRx", "Promise", "West Egg"], routing: Object.fromEntries(GLP1_ROUTING_STATES.map(state => [state,
      {HoustonRx: "ACTIVE", Promise: "ACTIVE", "West Egg": "ACTIVE"}])),
    fees: {HoustonRx: {shipping_service: "Overnight", per_shipment_cents: 2500},
      Promise: {shipping_service: "Express Overnight", florida_per_shipment_cents: 2500, other_state_per_shipment_cents: 3000},
      "West Egg": {shipping_service: "Overnight cold-chain", per_vial_per_strength_cents: 3000}},
    plans: {monthly: {shipments_in_plan: 1, vials_per_shipment: 1}, quarter: {shipments_in_plan: 2, vials_per_shipment: 3}}})),
    updateTirzepatideShippingConfig: vi.fn()};
});
vi.mock("./tirzepatideLpPayment", async importOriginal => {
  const actual = await importOriginal<typeof import("./tirzepatideLpPayment")>();
  return {...actual, createTirzepatideLpPaymentService: (deps: TirzepatideLpPaymentDependencies<TirzepatidePhase1>) => {
    h.legacyOriginalDeps = deps; h.legacyDeps = {...deps, fetch: h.paypalFetch};
    h.legacy = actual.createTirzepatideLpPaymentService(h.legacyDeps); return h.legacy;
  }};
});
vi.mock("./tirzepatideLpNetvalve", async importOriginal => {
  const actual = await importOriginal<typeof import("./tirzepatideLpNetvalve")>();
  return {...actual, getTirzepatideLpNetvalveConfig: h.config,
    initializeTirzepatideLpNetvalveFields: () => actual.initializeTirzepatideLpNetvalveFields({config: h.config, fetch: h.nvFetch}),
    createTirzepatideLpNetvalvePaymentService: (deps: TirzepatideLpNetvalveDependencies<TirzepatidePhase1>) => {
      h.nvOriginalDeps = deps; h.nvDeps = {...deps, config: h.config, fetch: h.nvFetch};
      return actual.createTirzepatideLpNetvalvePaymentService(h.nvDeps);
    }};
});
vi.mock("./tirzepatideLpDelivery", () => ({createTirzepatideLpDelivery: (...args: unknown[]) => {
  h.delivery(...args); return {process: h.process};
}}));
vi.mock("./tirzepatideLpDocuments", () => ({generateTirzepatideDocuments: h.documents, tirzepatideLpDocuments: {}}));
vi.mock("./tirzepatideLpAdminSamples", () => ({sendTirzepatideAdminSamples: h.samples}));

import { validateTirzepatidePhase1 } from "./tirzepatideLpModel";
import { completeTirzepatideFile, createTirzepatideOrder, restoreTirzepatidePayment, resumeTirzepatideFile,
  tirzepatideLpPayment, tirzepatidePaymentReference } from "./tirzepatideLpRuntime";
import { tirzepatideLpRouter } from "./routers/tirzepatideLp";
import { issueTirzepatideDemoCapability } from "./tirzepatideLpDemo";
import { issueTirzepatideHotjarTestCapability } from "./tirzepatideLpHotjarTest";

const UUID = "00000000-0000-4000-8000-000000000001";
const SDK_TOKEN = "00000000-0000-4000-8000-000000000002";
const ORIGIN = "https://medmethoddirect.com";
const NOW = Date.parse("2026-12-08T15:00:00.000Z");
const body = (value: unknown) => new Response(JSON.stringify(value), {status: 200, headers: {"Content-Type": "application/json"}});
const phase1 = () => validateTirzepatidePhase1({first_name: "Test", last_name: "Patient", email: "netvalve-runtime@example.invalid", phone: "5555550100",
  date_of_birth: "1985-01-15", state: "Texas", biological_sex: "Female", primary_goal: "Sustainable Weight Loss", pregnancy_breastfeeding: "No",
  height_feet: 5, height_inches: 6, weight_lbs: 200, goal_weight_lbs: 160, medical_conditions: [], recent_upcoming_surgery: "No", surgery_details: "",
  prior_glp1_use: "Never Taken", medication_choice: "Tirzepatide", plan: "monthly", shipping_address_line1: "123 Test Street", shipping_address_line2: "",
  shipping_city: "Austin", shipping_state: "Texas", shipping_zip: "78701"});
const medical = {current_medications: [], medications_none: true, allergies_text: "", allergies_none: true,
  gastroparesis: "No", kidney_disease: "No", diabetic_retinopathy: "No", prior_weight_loss_surgery: "No", pregnancy_plans: "No",
  consent_telehealth: true, consent_compounded: true, consent_terms_privacy: true, signature_typed_name: "Test Patient"};
const input = () => ({checkout_uuid: UUID, phase1: phase1(), demo_mode: false});
const current = () => h.records.get(UUID)!;
const makeAuth = (order: Awaited<ReturnType<typeof createTirzepatideOrder>>) => ({clientCheckoutUUID: UUID, paymentToken: order.paymentToken, paypalOrderId: order.paypalOrderId});
const create = () => createTirzepatideOrder(input(), ORIGIN);
function caller(headers: Record<string, string> = {}) {
  return tirzepatideLpRouter.createCaller({req: {headers: {origin: ORIGIN, ...headers}}, res: {setHeader: vi.fn()}, user: null} as unknown as TrpcContext);
}
const tick = () => new Promise<void>(resolve => setImmediate(resolve));
async function capture() {
  const order = await create(), auth = makeAuth(order);
  const receipt = await tirzepatideLpPayment.capture({...auth, netvalvePaymentToken: SDK_TOKEN});
  return {order, auth, receipt};
}
async function legacyFixture(provider?: "paypal") {
  const order = await h.legacy!.create(input());
  if (provider) h.records.set(UUID, {...current(), provider});
  return {order, auth: makeAuth(order)};
}

beforeEach(() => {
  vi.restoreAllMocks(); vi.clearAllMocks(); h.records.clear(); h.active.clear(); h.inquiryApproved = true; h.saleUncertain = false;
  vi.spyOn(Date, "now").mockReturnValue(NOW); vi.spyOn(console, "info").mockImplementation(() => {});
  h.save.mockReset().mockResolvedValue(undefined); h.store.isConfigured.mockReturnValue(true);
  h.store.hashCapability.mockImplementation((token: string) => createHash("sha256").update(`fixture:${token}`).digest("hex"));
  h.store.findByPaymentToken.mockImplementation(async (token: string) => [...h.records.values()].find(r => r.paymentToken === token)?.clientCheckoutUUID ?? null);
  h.store.findByResumeToken.mockImplementation(async (token: string) => [...h.records.values()].find(r => r.resumeTokenHash === h.store.hashCapability(token))?.clientCheckoutUUID ?? null);
  h.config.mockReset().mockReturnValue({mode: "sandbox", apiKey: "MOCK_ONLY_KEY", clientId: "MOCK_ONLY_CLIENT", siteId: "MOCK_ONLY_SITE"});
  h.paypalConfig.mockReset().mockResolvedValue({mode: "live", clientId: "MOCK_PAYPAL_CLIENT", clientSecret: "MOCK_PAYPAL_SECRET"});
  h.network.mockReset().mockRejectedValue(new Error("Real network forbidden")); vi.stubGlobal("fetch", h.network);
  h.nvFetch.mockReset().mockImplementation(async (url, init) => {
    const path = String(url), r = current();
    if (path.endsWith("/hpf/initializeSession")) return body({responseCode: "GTW_1003", paymentToken: SDK_TOKEN,
      netvalveScriptSrc: `https://tokenfield.uat.sandbox-netvalve.com/sdk/index.MockBuild.js?version=MockBuild&correlationId=mock-trace&paymentToken=${SDK_TOKEN}&jwtToken=mock-session`,
      integrity: `sha384-${Buffer.alloc(48, 1).toString("base64")}`});
    if (path.endsWith("/sale") && init?.method === "POST") {
      if (h.saleUncertain) throw new Error("Mock lost acknowledgment");
      return body({responseCode: "GTW_1000", responseCodeType: "APPROVED", transactionID: "123"});
    }
    if (path.includes("/inquiry?")) return body({transactionID: "123", transactionType: "SALE", currency: "USD", amount: r.totalCents / 100,
      siteId: "MOCK_ONLY_SITE", responseCode: h.inquiryApproved ? "GTW_1000" : "GTW_1001", responseCodeType: h.inquiryApproved ? "APPROVED" : "PENDING"});
    if (path.includes("/order?")) return body({clientOrderId: r.paypalOrderId, currency: "USD", orderAmount: r.totalCents / 100,
      transactions: [{transactionId: "123", transactionType: "SALE", currency: "USD", amount: r.totalCents / 100, status: h.inquiryApproved ? "APPROVED" : "PENDING"}]});
    throw new Error("Unexpected mocked NetValve request");
  });
  h.paypalFetch.mockReset().mockImplementation(async (url, init) => {
    const path = String(url);
    if (path.endsWith("/v1/oauth2/token")) return body({access_token: "MOCK_OAUTH"});
    if (path.endsWith("/v2/checkout/orders") && init?.method === "POST") {
      const posted = JSON.parse(String(init.body)); return body({id: "PAYPALORDER", intent: "CAPTURE", status: "CREATED", purchase_units: posted.purchase_units});
    }
    if (path.endsWith("/v2/checkout/orders/PAYPALORDER") && init?.method === "GET") return body({id: "PAYPALORDER", intent: "CAPTURE", status: "APPROVED",
      purchase_units: [{custom_id: current().internalOrderUUID, amount: {currency_code: "USD", value: "174.00"}}]});
    throw new Error("Unexpected mocked PayPal request");
  });
});
afterEach(() => {
  expect(h.network).not.toHaveBeenCalled(); expect(h.active.size).toBe(0);
  vi.unstubAllGlobals(); vi.restoreAllMocks();
});

describe("NetValve runtime provider dispatch with actual services", () => {
  it("shares identical clinical validation, quote and safe log dependencies across both services", () => {
    expect(h.legacyOriginalDeps).toBe(h.nvOriginalDeps);
    expect(h.nvDeps!.validate).toBe(h.legacyDeps!.validate);
    expect(h.nvDeps!.quoteShipping).toBe(h.legacyDeps!.quoteShipping);
    expect(h.nvDeps!.log).toBe(h.legacyDeps!.log);
  });
  it("defaults new orders exclusively to local NetValve Sandbox preparation", async () => {
    const result = await create();
    expect(result).toMatchObject({mode: "sandbox", is_test: true, amount: "174.00", shipping_fee: "25.00"});
    expect(result.paypalOrderId).toBe(`NV${result.internalOrderUUID.replace(/-/g, "").toUpperCase()}`);
    expect(current()).toMatchObject({provider: "netvalve", createAttempts: 0, captureAttempts: 0, publicOrigin: ORIGIN});
    expect(h.nvFetch).not.toHaveBeenCalled(); expect(h.paypalFetch).not.toHaveBeenCalled(); expect(h.paypalConfig).not.toHaveBeenCalled();
    expect(await create()).toEqual(result);
  });
  it.each([undefined, "paypal"] as const)("preserves create/status dispatch for known historical provider %s without nested locks", async provider => {
    const {order, auth} = await legacyFixture(provider); h.paypalFetch.mockClear();
    expect(await create()).toEqual(order); expect(h.paypalFetch).not.toHaveBeenCalled();
    expect(await tirzepatideLpPayment.status(auth)).toMatchObject({status: "PENDING", mode: "live"});
    expect(h.paypalFetch.mock.calls.some(([url]) => String(url).includes("/v2/checkout/orders/"))).toBe(true);
    expect(h.nvFetch).not.toHaveBeenCalled(); expect(h.config).not.toHaveBeenCalled();
  });
  it("does not accept a NetValve SDK token in a historical PayPal capture", async () => {
    const {auth} = await legacyFixture(); h.paypalFetch.mockClear(); h.paypalConfig.mockClear();
    await expect(tirzepatideLpPayment.capture({...auth, netvalvePaymentToken: SDK_TOKEN})).rejects.toMatchObject({code: "invalid_token"});
    expect(h.paypalFetch).not.toHaveBeenCalled(); expect(h.paypalConfig).not.toHaveBeenCalled(); expect(h.nvFetch).not.toHaveBeenCalled();
  });
  it("validates capture envelope and UUID token before looking up any record", async () => {
    const auth = {clientCheckoutUUID: UUID, paymentToken: "A".repeat(43), paypalOrderId: "NV" + "A".repeat(32)};
    for (const invalid of [{...auth, clientCheckoutUUID: "bad"}, {...auth, paymentToken: "bad"}, {...auth, netvalvePaymentToken: "card-number"},
      {...auth, amount: "0.01"}, {...auth, card_number: "NOT-A-CARD"}]) {
      await expect(tirzepatideLpPayment.capture(invalid as never)).rejects.toMatchObject({code: "invalid_token"});
    }
    expect(h.store.withRecord).not.toHaveBeenCalled(); expect(h.nvFetch).not.toHaveBeenCalled(); expect(h.paypalFetch).not.toHaveBeenCalled();
  });
  it("binds capability/order identity before any provider or configuration lookup", async () => {
    const auth = makeAuth(await create()); h.config.mockClear();
    await expect(tirzepatideLpPayment.capture({...auth, paymentToken: "B".repeat(43), netvalvePaymentToken: SDK_TOKEN})).rejects.toMatchObject({code: "invalid_token"});
    await expect(tirzepatideLpPayment.capture({...auth, paypalOrderId: "PAYPALORDER", netvalvePaymentToken: SDK_TOKEN})).rejects.toMatchObject({code: "payment_binding_rejected"});
    expect(h.nvFetch).not.toHaveBeenCalled(); expect(h.config).not.toHaveBeenCalled();
  });
  it("charges one Sale with the hosted-fields token, verifies native numeric ID, and never persists card/token data", async () => {
    const {auth, receipt} = await capture();
    expect(receipt).toMatchObject({provider: "netvalve", status: "COMPLETED", mode: "sandbox", is_test: true, captureId: "123"});
    expect(current()).toMatchObject({netvalveTransactionId: "123", captureAttempts: 1, verifiedPayment: {provider: "netvalve", captureId: "123"}});
    expect(current().outbox).toBeUndefined();
    expect(await tirzepatideLpPayment.capture({...auth, netvalvePaymentToken: SDK_TOKEN})).toEqual(receipt);
    expect(await tirzepatideLpPayment.status(auth)).toEqual(receipt);
    const sales = h.nvFetch.mock.calls.filter(([url]) => String(url).endsWith("/sale")); expect(sales).toHaveLength(1);
    expect(JSON.parse(String(sales[0][1]!.body))).toEqual({amount: 174, currency: "USD", siteId: "MOCK_ONLY_SITE", clientOrderId: auth.paypalOrderId,
      orderDesc: "MedMethod Direct", paymentType: "CARD", paymentToken: SDK_TOKEN, customerFirstName: "Test", customerLastName: "Patient",
      customerEmail: "netvalve-runtime@example.invalid", customerPhone: "+15555550100"});
    expect(JSON.stringify(current())).not.toContain(SDK_TOKEN); expect(JSON.stringify(current())).not.toContain("MOCK_ONLY_KEY");
    expect(JSON.stringify(vi.mocked(console.info).mock.calls)).not.toContain(SDK_TOKEN);
    expect(h.paypalFetch).not.toHaveBeenCalled(); expect(h.delivery).not.toHaveBeenCalled();
  });
  it("status never initiates a Sale and a lost Sale acknowledgment cannot replay or bypass phase 2", async () => {
    const auth = makeAuth(await create());
    expect((await tirzepatideLpPayment.status(auth)).status).toBe("PENDING"); expect(h.nvFetch).not.toHaveBeenCalled();
    h.saleUncertain = true;
    expect((await tirzepatideLpPayment.capture({...auth, netvalvePaymentToken: SDK_TOKEN})).status).toBe("PENDING");
    expect((await tirzepatideLpPayment.status(auth)).status).toBe("PENDING");
    expect((await tirzepatideLpPayment.capture({...auth, netvalvePaymentToken: SDK_TOKEN})).status).toBe("PENDING");
    await expect(completeTirzepatideFile(auth, medical)).rejects.toThrow("complete payment");
    expect(current().medical).toBeUndefined(); expect(h.nvFetch.mock.calls.filter(([url]) => String(url).endsWith("/sale"))).toHaveLength(1);
    expect(h.delivery).not.toHaveBeenCalled();
  });
  it("does not treat Sale approval alone as verified or unlock phase 2 before native reconciliation", async () => {
    h.inquiryApproved = false; const {auth, receipt} = await capture();
    expect(receipt.status).toBe("PENDING"); expect(current().verifiedPayment).toBeUndefined();
    await expect(completeTirzepatideFile(auth, medical)).rejects.toThrow("complete payment");
    expect(current().medical).toBeUndefined(); expect(h.delivery).not.toHaveBeenCalled();
    h.inquiryApproved = true; expect((await tirzepatideLpPayment.status(auth)).status).toBe("COMPLETED");
    expect(h.nvFetch.mock.calls.filter(([url]) => String(url).endsWith("/sale"))).toHaveLength(1);
  });
  it("stores strict medical consent/signature only after verified Sandbox payment without kicking PDFs or delivery", async () => {
    const {auth} = await capture();
    expect(await completeTirzepatideFile(auth, medical)).toEqual({status: "completed"}); await tick();
    expect(current()).toMatchObject({completedAt: NOW, nextSweepAt: Number.MAX_SAFE_INTEGER,
      medical: {signature_typed_name: "Test Patient", consent_telehealth: true, consent_compounded: true, consent_terms_privacy: true}});
    expect(current().outbox).toBeUndefined(); expect(current().documents).toBeUndefined();
    expect(h.delivery).not.toHaveBeenCalled(); expect(h.documents).not.toHaveBeenCalled(); expect(h.process).not.toHaveBeenCalled();
  });
  it("does not weaken P2 medical validation for Sandbox: missing consents/signature and unknown fields fail", async () => {
    const {auth} = await capture();
    for (const change of [{consent_telehealth: false}, {consent_compounded: false}, {consent_terms_privacy: false},
      {signature_typed_name: "Test"}, {card_number: "NOT-A-CARD"}, {payment_processor: "netvalve"}])
      await expect(completeTirzepatideFile(auth, {...medical, ...change})).rejects.toThrow();
    expect(current().completedAt).toBeUndefined(); expect(current().medical).toBeUndefined(); expect(h.delivery).not.toHaveBeenCalled();
  });
  it("restores/resumes only verified matching stored provider and preserves native numeric capture references", async () => {
    const {auth} = await capture(), token = "R".repeat(43);
    h.records.set(UUID, {...current(), resumeTokenHash: h.store.hashCapability(token), resumeExpiresAt: NOW + 1000});
    expect(tirzepatidePaymentReference(current())).toMatchObject({payment_processor: "netvalve", capture_id: "123"});
    expect(await restoreTirzepatidePayment(auth.paymentToken)).toMatchObject({auth, status: "paid"});
    expect(await resumeTirzepatideFile(token)).toMatchObject({auth, status: "paid"});
    const payment = current().verifiedPayment!;
    h.records.set(UUID, {...current(), verifiedPayment: {...payment, provider: "paypal"}});
    await expect(restoreTirzepatidePayment(auth.paymentToken)).rejects.toThrow("saved file is unavailable");
    await expect(tirzepatideLpPayment.status(auth)).rejects.toMatchObject({code: "payment_binding_rejected"});
  });
});

describe("NetValve public router isolation", () => {
  it("returns exactly a secret-free Sandbox config without reading shared PayPal config", async () => {
    expect(await caller().config({demo_mode: false})).toEqual({provider: "netvalve", mode: "sandbox"});
    expect(h.paypalConfig).not.toHaveBeenCalled(); expect(h.nvFetch).not.toHaveBeenCalled();
    h.store.isConfigured.mockReturnValue(false); h.config.mockClear();
    await expect(caller().config({demo_mode: false})).rejects.toMatchObject({code: "BAD_REQUEST"}); expect(h.config).not.toHaveBeenCalled();
  });
  it("initializes hosted fields server-side and returns neither API key, client ID nor site ID", async () => {
    const fields = await caller().netvalveFields();
    expect(Object.keys(fields).sort()).toEqual(["provider", "mode", "scriptSrc", "integrity", "paymentToken"].sort());
    expect(fields).toMatchObject({provider: "netvalve", mode: "sandbox", paymentToken: SDK_TOKEN});
    expect(JSON.stringify(fields)).not.toMatch(/MOCK_ONLY|apiKey|clientId|siteId/);
    expect(h.nvFetch.mock.calls[0]).toMatchObject(["https://payment-api.uat.sandbox-netvalve.com/hpf/initializeSession", {method: "GET"}]);
    expect(h.paypalConfig).not.toHaveBeenCalled();
  });
  it("accepts UUID SDK tokens only on capture; status/retry/complete keep the strict original auth schema", async () => {
    const auth = makeAuth(await create()), api = caller();
    await expect(api.capture({...auth, netvalvePaymentToken: "bad"})).rejects.toMatchObject({code: "BAD_REQUEST"});
    await expect(api.status({...auth, netvalvePaymentToken: SDK_TOKEN} as never)).rejects.toMatchObject({code: "BAD_REQUEST"});
    await expect(api.retryDeclined({...auth, netvalvePaymentToken: SDK_TOKEN} as never)).rejects.toMatchObject({code: "BAD_REQUEST"});
    await expect(api.complete({auth: {...auth, netvalvePaymentToken: SDK_TOKEN}, medical} as never)).rejects.toMatchObject({code: "BAD_REQUEST"});
    expect(h.nvFetch).not.toHaveBeenCalled();
    expect((await api.capture({...auth, netvalvePaymentToken: SDK_TOKEN})).status).toBe("COMPLETED");
    expect((await api.status(auth)).status).toBe("COMPLETED"); await tick(); expect(h.delivery).not.toHaveBeenCalled();
  });
  it.each(["signed", "open", "hotjar"] as const)("blocks every real-provider route for %s demo even with crafted false flags", async kind => {
    const signed = issueTirzepatideDemoCapability().token;
    const headers: Record<string, string> = {"x-mmd-tirz-demo": kind === "open" ? "open" : signed};
    if (kind === "hotjar") headers["x-mmd-tirz-hjtest"] = issueTirzepatideHotjarTestCapability(signed).token;
    const api = caller(headers), auth = {clientCheckoutUUID: UUID, paymentToken: "A".repeat(43), paypalOrderId: "PAYPALORDER"};
    for (const work of [() => api.config({demo_mode: false}), () => api.netvalveFields(), () => api.createOrder(input()),
      () => api.capture({...auth, netvalvePaymentToken: SDK_TOKEN}), () => api.status(auth), () => api.retryDeclined(auth),
      () => api.complete({auth, medical}), () => api.restore({payment_token: auth.paymentToken}), () => api.resume({token: auth.paymentToken})])
      await expect(work()).rejects.toMatchObject({code: "FORBIDDEN"});
    expect(h.config).not.toHaveBeenCalled(); expect(h.paypalConfig).not.toHaveBeenCalled(); expect(h.nvFetch).not.toHaveBeenCalled();
    expect(h.paypalFetch).not.toHaveBeenCalled(); expect(h.store.withRecord).not.toHaveBeenCalled(); expect(h.samples).not.toHaveBeenCalled();
  });
  it("keeps open demo checkout/completion simulated and prevents stripping headers to reach a processor", async () => {
    const api = caller({"x-mmd-tirz-demo": "open"}), phase = {...phase1(), first_name: "Demo", last_name: "Patient", email: "demo.patient@example.com"};
    const result = await api.demoCheckout({checkout_uuid: UUID, phase1: phase});
    expect(result.receipt).toMatchObject({simulated: true, payment_verified: false, is_test: true, mode: "sandbox"});
    await expect(caller().capture({...result.auth, netvalvePaymentToken: SDK_TOKEN})).rejects.toMatchObject({code: "BAD_REQUEST"});
    await expect(caller().status(result.auth)).rejects.toMatchObject({code: "BAD_REQUEST"});
    expect(await api.demoComplete({auth: result.auth, medical: {...medical, signature_typed_name: "Demo Patient"}})).toEqual({status: "completed"});
    expect(current().verifiedPayment).toBeUndefined(); expect(current().outbox).toBeUndefined();
    expect(h.config).not.toHaveBeenCalled(); expect(h.nvFetch).not.toHaveBeenCalled(); expect(h.paypalFetch).not.toHaveBeenCalled();
    expect(h.delivery).not.toHaveBeenCalled(); expect(h.documents).not.toHaveBeenCalled();
  });
  it("blocks hostile origins before hosted fields or payment configuration", async () => {
    for (const origin of ["https://evil.invalid", "http://medmethoddirect.com"]) {
      await expect(caller({origin}).netvalveFields()).rejects.toMatchObject({code: "FORBIDDEN"});
      await expect(caller({origin}).config({demo_mode: false})).rejects.toMatchObject({code: "FORBIDDEN"});
    }
    expect(h.config).not.toHaveBeenCalled(); expect(h.nvFetch).not.toHaveBeenCalled();
  });
  it("does not expose provider bodies, credentials or card data in config/fields failures", async () => {
    h.config.mockImplementation(() => {throw new Error("MOCK_ONLY_KEY sensitive-provider-body");});
    for (const work of [() => caller().config({demo_mode: false}), () => caller().netvalveFields()]) {
      await expect(work()).rejects.toMatchObject({code: "BAD_REQUEST", message: expect.not.stringMatching(/MOCK_ONLY|sensitive-provider/)});
    }
    expect(h.nvFetch).not.toHaveBeenCalled();
  });
});
