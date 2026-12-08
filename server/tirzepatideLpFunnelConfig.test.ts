import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { build } from "esbuild";
import type { TrpcContext } from "./_core/context";
import type { TirzepatideLpOrderRecord } from "./tirzepatideLpRecords";
import type {
  TirzepatideLpLockedRecord,
  TirzepatideLpPaymentRecord,
  TirzepatideLpValidatedInput,
} from "./tirzepatideLpPayment";

const h = vi.hoisted(() => {
  const records = new Map<string, TirzepatideLpOrderRecord>();
  return {
    records,
    store: {
      withRecord: vi.fn(async <T>(id: string, work: (locked: TirzepatideLpLockedRecord<TirzepatideLpOrderRecord>) => Promise<T>) => work({
        read: async () => records.has(id) ? structuredClone(records.get(id)!) : null,
        save: async record => { records.set(id, structuredClone(record)); },
      })),
    },
    shipping: vi.fn(),
    documents: vi.fn(),
    forbiddenProvider: vi.fn(() => { throw new Error("Provider access forbidden in funnel config tests"); }),
    network: vi.fn<typeof fetch>(() => { throw new Error("Network forbidden in funnel config tests"); }),
  };
});

// Real pure schemas, pricing, router procedures and admin sample mapper; no real runtime,
// database, provider, webhook, storage adapter, credential lookup or document generation.
vi.mock("./_core/env", () => ({ ENV: { cookieSecret: "" } }));
vi.mock("./intakeTextPaymentService", () => ({ getIntakeTextPaymentConfig: h.forbiddenProvider }));
vi.mock("./tirzepatideLpConfiguration", () => ({
  getTirzepatideShippingConfig: h.shipping,
  updateTirzepatideShippingConfig: h.forbiddenProvider,
}));
vi.mock("./tirzepatideLpNetvalve", () => ({
  getTirzepatideLpNetvalveConfig: h.forbiddenProvider,
  initializeTirzepatideLpNetvalveFields: h.forbiddenProvider,
}));
vi.mock("./tirzepatideLpRuntime", () => ({
  tirzepatideLpStore: h.store,
  tirzepatideLpOrigin: () => "https://medmethoddirect.com",
  tirzepatideLpPayment: { create: h.forbiddenProvider, capture: h.forbiddenProvider, status: h.forbiddenProvider },
  completeTirzepatideFile: h.forbiddenProvider,
  createTirzepatideOrder: h.forbiddenProvider,
  getTirzepatideDelivery: h.forbiddenProvider,
  kickTirzepatideDelivery: h.forbiddenProvider,
  restoreTirzepatidePayment: h.forbiddenProvider,
  resumeTirzepatideFile: h.forbiddenProvider,
  retryTirzepatideDeclined: h.forbiddenProvider,
}));
vi.mock("./tirzepatideLpDocuments", () => ({
  generateTirzepatideDocuments: h.documents,
  tirzepatideLpDocuments: {},
}));

import { TIRZEPATIDE_LP_MEDICATION_CENTS, TIRZEPATIDE_LP_PLANS } from "../shared/tirzepatideLpPlans";
import {
  TIRZEPATIDE_LP_MEDICATION_CENTS as shippingMedicationCents,
  loadGlp1ShippingConfig,
  patientQuote,
} from "./tirzepatideLpShipping";
import {
  TIRZEPATIDE_LP_MEDICATION_CENTS as paymentMedicationCents,
  createTirzepatideLpPaymentService,
} from "./tirzepatideLpPayment";
import {
  tirzepatidePaidPayload,
  tirzepatidePhase1Summary,
  validateTirzepatidePhase1,
  type TirzepatidePaymentReference,
  type TirzepatidePhase1,
} from "./tirzepatideLpModel";
import { tirzepatideLpRouter } from "./routers/tirzepatideLp";
import { sendTirzepatideAdminSamples } from "./tirzepatideLpAdminSamples";

const UUID = "00000000-0000-4000-8000-000000000001";
const NOW = "2026-11-27T17:00:00.000Z";
const dummy = {
  first_name: "Test", last_name: "Tirzepatide", email: "test+tirz@medmethoddirect.com", phone: "(555) 555-0100",
  date_of_birth: "1985-01-15", state: "Georgia", biological_sex: "Female", primary_goal: "Sustainable Weight Loss",
  pregnancy_breastfeeding: "No", height_feet: 5, height_inches: 6, weight_lbs: 200, goal_weight_lbs: 160,
  medical_conditions: [], recent_upcoming_surgery: "No", surgery_details: "", prior_glp1_use: "Never Taken",
  medication_choice: "Tirzepatide", plan: "monthly", shipping_address_line1: "123 Test Street",
  shipping_address_line2: "", shipping_city: "Atlanta", shipping_state: "Georgia", shipping_zip: "30301",
};
const NEW_VALUES = ["Yes", "No", "Not sure"] as const;
const LEGACY_VALUES = ["Tirzepatide", "Semaglutide", "Not Sure"] as const;
const PLANS = ["monthly", "quarter"] as const;
const QUESTION = "If our doctor recommends it, are you open to another GLP-1 option?";
const commonSummary = [
  "What’s your primary goal?: Sustainable Weight Loss",
  "What’s your biological sex?: Female",
  "Are you currently pregnant or breastfeeding?: No",
  "Your height & current weight: 5 ft 6 in; 200 lbs; BMI 32.3",
  "What’s your goal weight?: 160 lbs",
  "Have you ever been diagnosed with any of the following?: None of these",
  "Any recent surgeries or procedures — or any scheduled in the next 3 months?: No",
  "Have you ever taken a GLP-1 medication?: Never Taken",
];
const contactSummary = [
  "What’s your name?: Test Tirzepatide",
  "What’s your email?: test+tirz@medmethoddirect.com",
  "What’s your mobile number?: +15555550100",
  "What’s your date of birth?: 1985-01-15",
];
const paidKeys = [
  "event", "order_id", "intake_version", "submitted_at", "first_name", "last_name", "email", "phone",
  "date_of_birth", "state", "biological_sex", "shipping_address_line1", "shipping_address_line2",
  "shipping_city", "shipping_state", "shipping_zip", "medication_choice", "plan", "amount_paid", "shipping_fee",
  "currency", "payment_processor", "payment_transaction_id", "paid_at", "primary_goal", "pregnancy_breastfeeding",
  "height_inches", "bmi", "weight_lbs", "goal_weight_lbs", "medical_conditions", "recent_upcoming_surgery",
  "surgery_details", "prior_glp1_use", "phase1_summary", "status",
];
function reference(plan: TirzepatidePhase1["plan"], changes: Partial<TirzepatidePaymentReference> = {}): TirzepatidePaymentReference {
  // Fixture-only fee; never a production fallback or configurable business rate.
  return {
    order_id: "PAYPALORDER", capture_id: "PAYPALCAPTURE", amount_cents: TIRZEPATIDE_LP_MEDICATION_CENTS[plan] + 1234,
    shipping_fee_cents: 1234, currency: "USD", environment: "live", paid_at: NOW, capture_status: "COMPLETED", is_test: false,
    ...changes,
  };
}
function quoteCaller() {
  return tirzepatideLpRouter.createCaller({ req: { headers: {} }, res: { setHeader: vi.fn() }, user: null } as unknown as TrpcContext);
}

beforeEach(() => {
  vi.clearAllMocks();
  h.records.clear();
  vi.stubGlobal("fetch", h.network);
  // Do not load/read a saved webhook URL or send samples in this suite.
  vi.stubEnv("KERAGON_TIRZ_LP_WEBHOOK_URL", "");
  h.shipping.mockResolvedValue(loadGlp1ShippingConfig());
  h.documents.mockResolvedValue({
    consent_telehealth_url: "https://example.invalid/telehealth", consent_telehealth_document_name: "Telehealth.pdf",
    consent_compounded_url: "https://example.invalid/compounded", consent_compounded_document_name: "Compounded.pdf",
    consent_terms_privacy_url: "https://example.invalid/terms", consent_terms_privacy_document_name: "Terms.pdf",
    intake_summary_url: "https://example.invalid/intake", intake_summary_document_name: "Intake.pdf",
  });
});
afterEach(() => {
  expect(h.network).not.toHaveBeenCalled();
  expect(h.forbiddenProvider).not.toHaveBeenCalled();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("shared Tirzepatide LP plan configuration", () => {
  it("re-exports the identical frozen cents object from shipping and payment", () => {
    expect(shippingMedicationCents).toBe(TIRZEPATIDE_LP_MEDICATION_CENTS);
    expect(paymentMedicationCents).toBe(TIRZEPATIDE_LP_MEDICATION_CENTS);
    expect(TIRZEPATIDE_LP_MEDICATION_CENTS).toEqual({ monthly: 14900, quarter: 29900 });
    expect(Object.isFrozen(TIRZEPATIDE_LP_MEDICATION_CENTS)).toBe(true);
    expect(Object.values(TIRZEPATIDE_LP_MEDICATION_CENTS).every(Number.isSafeInteger)).toBe(true);
    expect(Reflect.set(TIRZEPATIDE_LP_MEDICATION_CENTS, "monthly", 1)).toBe(false);
  });

  it("keeps exact plan names and deeply frozen dollar prices derived from cents", () => {
    expect(TIRZEPATIDE_LP_PLANS).toEqual({
      monthly: { name: "Monthly – Tirzepatide (1-Month Supply)", price: 149 },
      quarter: { name: "3 Months – Tirzepatide (3-Month Supply)", price: 299 },
    });
    expect(Object.isFrozen(TIRZEPATIDE_LP_PLANS)).toBe(true);
    for (const plan of PLANS) {
      expect(Object.isFrozen(TIRZEPATIDE_LP_PLANS[plan])).toBe(true);
      expect(TIRZEPATIDE_LP_PLANS[plan].price * 100).toBe(TIRZEPATIDE_LP_MEDICATION_CENTS[plan]);
      expect(Reflect.set(TIRZEPATIDE_LP_PLANS[plan], "price", 1)).toBe(false);
      expect(Reflect.set(TIRZEPATIDE_LP_PLANS[plan], "name", "changed")).toBe(false);
      expect(Reflect.set(TIRZEPATIDE_LP_PLANS, plan, {})).toBe(false);
    }
  });

  it("bundles on the browser platform without external/server dependencies", async () => {
    const result = await build({
      entryPoints: [new URL("../shared/tirzepatideLpPlans.ts", import.meta.url).pathname],
      bundle: true, platform: "browser", format: "iife", write: false, metafile: true,
    });
    expect(Object.keys(result.metafile!.inputs)).toEqual(["shared/tirzepatideLpPlans.ts"]);
    expect(result.outputFiles[0].text).not.toMatch(/process\.env|node:|require\(/);
  });

  it.each(PLANS)("preserves served/unserved medication prices and zero unserved payable total for %s", async plan => {
    expect(patientQuote({ state: "Georgia", plan })).toMatchObject({
      medication_cents: TIRZEPATIDE_LP_MEDICATION_CENTS[plan],
      shipping_fee: "25.00", total: plan === "monthly" ? "174.00" : "324.00",
    });
    expect(await quoteCaller().quote({ state: "California", plan })).toEqual({
      served: false, state: "California", plan, medication_cents: TIRZEPATIDE_LP_MEDICATION_CENTS[plan],
      shipping_fee: "0.00", total: "0.00",
      message: "We don't ship to California yet. Questions? Call our Care Team at (888) 362-7011.",
    });
  });

  it("keeps fixed admin samples on the shared monthly price without sending or representing verified payment", async () => {
    const sample = await sendTirzepatideAdminSamples(UUID, "https://medmethoddirect.com");
    expect(h.records.get(UUID)).toMatchObject({
      plan: "monthly", medicationCents: TIRZEPATIDE_LP_MEDICATION_CENTS.monthly, shippingCents: 2500,
      totalCents: 17400, mode: "sandbox", is_test: true, createAttempts: 0, captureAttempts: 0,
      snapshot: { medication_choice: "Tirzepatide" },
    });
    expect(sample.paid_payload).toMatchObject({ amount_paid: "174.00", shipping_fee: "25.00", is_test: true, payment_verified: false });
    expect(sample.medical_payload).toMatchObject({ amount_paid: "174.00", shipping_fee: "25.00", is_test: true, payment_verified: false });
    expect(sample.paid_http_status).toBe(0);
    expect(sample.medical_http_status).toBe(0);
    expect(await sendTirzepatideAdminSamples(UUID, "https://medmethoddirect.com")).toEqual(sample);
    expect(h.documents).toHaveBeenCalledTimes(1);
    expect(h.records.get(UUID)?.verifiedPayment).toBeUndefined();
  });
});

describe("openness answers and legacy stored-order compatibility", () => {
  it.each([...NEW_VALUES, ...LEGACY_VALUES])("accepts and preserves exact medication_choice %s through JSON restoration", medication_choice => {
    const original = validateTirzepatidePhase1({ ...dummy, medication_choice });
    expect(original.medication_choice).toBe(medication_choice);
    expect(validateTirzepatidePhase1(JSON.parse(JSON.stringify(original)))).toEqual(original);
    expect(Object.keys(original)).toEqual(Object.keys(validateTirzepatidePhase1(dummy)));
  });

  it.each(["yes", "no", "not sure", "Not sure ", " Yes", "", null, undefined])("rejects unsupported answer %s instead of silently normalizing it", medication_choice => {
    expect(() => validateTirzepatidePhase1({ ...dummy, medication_choice })).toThrow("incomplete or invalid");
  });

  it.each(NEW_VALUES)("uses the exact new question and state/medication/name/email/phone/DOB order for %s", medication_choice => {
    const phase1 = validateTirzepatidePhase1({ ...dummy, medication_choice });
    const expected = [...commonSummary, "What state do you live in?: Georgia", `${QUESTION}: ${medication_choice}`, ...contactSummary];
    expect(tirzepatidePhase1Summary(phase1).split("\n")).toEqual(expected);
    expect(tirzepatidePhase1Summary(phase1)).not.toContain("Which medication are you interested in?");
    expect(tirzepatidePaidPayload(phase1, UUID, reference(phase1.plan), NOW).phase1_summary).toBe(expected.join("\n"));
  });

  it.each(LEGACY_VALUES)("preserves the entire historical summary and never interprets %s as openness", medication_choice => {
    const phase1 = validateTirzepatidePhase1({ ...dummy, medication_choice });
    expect(tirzepatidePhase1Summary(phase1)).toBe([
      ...commonSummary, "What state do you live in?: Georgia", ...contactSummary,
      `Which medication are you interested in?: ${medication_choice}`,
    ].join("\n"));
    expect(tirzepatidePhase1Summary(phase1)).not.toContain(QUESTION);
  });

  it.each(PLANS)("preserves paid payload keys, all other fields and legacy Not Sure normalization for %s", plan => {
    const legacy = tirzepatidePaidPayload(validateTirzepatidePhase1({ ...dummy, plan }), UUID, reference(plan), NOW);
    expect(Object.keys(legacy).sort()).toEqual([...paidKeys].sort());
    for (const medication_choice of [...NEW_VALUES, ...LEGACY_VALUES]) {
      const phase1 = validateTirzepatidePhase1({ ...dummy, plan, medication_choice });
      const paid = tirzepatidePaidPayload(phase1, UUID, reference(plan), NOW);
      expect(Object.keys(paid).sort()).toEqual([...paidKeys].sort());
      expect(paid.medication_choice).toBe(medication_choice === "Not Sure" ? "Not sure" : medication_choice);
      expect({ ...paid, medication_choice: legacy.medication_choice, phase1_summary: legacy.phase1_summary }).toEqual(legacy);
    }
  });

  it.each(PLANS)("rejects tampered medication/total/shipping cents in the paid mapper for %s", plan => {
    const phase1 = validateTirzepatidePhase1({ ...dummy, plan, medication_choice: "Yes" });
    const valid = reference(plan);
    for (const amount_cents of [1, TIRZEPATIDE_LP_MEDICATION_CENTS[plan], valid.amount_cents - 1, valid.amount_cents + 1, 161.34, NaN, Infinity]) {
      expect(() => tirzepatidePaidPayload(phase1, UUID, { ...valid, amount_cents }, NOW)).toThrow("verified live payment");
    }
    for (const shipping_fee_cents of [-1, 12.5, valid.shipping_fee_cents + 1, NaN, Infinity]) {
      expect(() => tirzepatidePaidPayload(phase1, UUID, { ...valid, shipping_fee_cents }, NOW)).toThrow("verified live payment");
    }
    expect(tirzepatidePaidPayload(phase1, UUID, valid, NOW).amount_paid).toBe(plan === "monthly" ? "161.34" : "311.34");
  });
});

type ProviderOrder = {
  id: string; intent: string; status: string;
  purchase_units: { custom_id: string; amount: { currency_code: string; value: string }; payments?: {
    captures: { id: string; status: string; final_capture: boolean; amount: { currency_code: string; value: string } }[];
  } }[];
};
function paymentHarness(plan: TirzepatidePhase1["plan"], tamper?: "create" | "get" | "capture") {
  let record: TirzepatideLpPaymentRecord<TirzepatidePhase1> | null = null;
  let order: ProviderOrder;
  const raw: TirzepatideLpValidatedInput<TirzepatidePhase1> = {
    clientCheckoutUUID: UUID, plan, is_test: false,
    snapshot: validateTirzepatidePhase1({ ...dummy, plan, medication_choice: "Yes" }),
  };
  const provider = vi.fn(async (url: string | URL | Request, init: RequestInit = {}) => {
    const path = String(url);
    if (path.endsWith("/v1/oauth2/token")) return new Response(JSON.stringify({ access_token: "MOCK OAUTH" }));
    const stage = path.endsWith("/v2/checkout/orders") ? "create" : path.endsWith("/capture") ? "capture" : "get";
    if (stage === "create") {
      const body = JSON.parse(String(init.body));
      order = { id: "MOCKORDER", status: "CREATED", intent: body.intent, purchase_units: body.purchase_units };
    } else if (stage === "capture") {
      order!.status = "COMPLETED";
      order!.purchase_units[0].payments = { captures: [{
        id: "MOCKCAPTURE", status: "COMPLETED", final_capture: true, amount: { ...order!.purchase_units[0].amount },
      }] };
    }
    const response = structuredClone(order!);
    if (stage === tamper) {
      if (stage === "capture") response.purchase_units[0].payments!.captures[0].amount.value = "0.01";
      else response.purchase_units[0].amount.value = "0.01";
    }
    return new Response(JSON.stringify(response));
  });
  const onVerified = vi.fn(() => ({ event: "mmd_lp.order_paid" }));
  const quoteShipping = vi.fn(async () => ({ shippingCents: 1234 }));
  const validate = vi.fn(async (value: unknown) => value as TirzepatideLpValidatedInput<TirzepatidePhase1>);
  const service = createTirzepatideLpPaymentService<TirzepatidePhase1>({
    validate, quoteShipping, onVerified,
    store: { withRecord: async (_key, work) => work({
      read: async () => record ? structuredClone(record) : null,
      save: async value => { record = structuredClone(value); },
    }) },
    config: async () => ({ mode: "live", clientId: "MOCK CLIENT", clientSecret: "MOCK SECRET" }),
    fetch: provider as typeof fetch,
    now: () => Date.parse(NOW),
  });
  return { raw, service, provider, validate, quoteShipping, onVerified,
    record: () => record!, approve: () => { order!.status = "APPROVED"; } };
}

describe("shared prices retain strict mocked-provider amount verification", () => {
  it.each(PLANS)("creates and verifies the unchanged medication amount plus quoted shipping for %s", async plan => {
    const s = paymentHarness(plan);
    const created = await s.service.create(s.raw);
    expect(created.amount).toBe(plan === "monthly" ? "161.34" : "311.34");
    expect(s.record().medicationCents).toBe(TIRZEPATIDE_LP_MEDICATION_CENTS[plan]);
    expect(s.quoteShipping).toHaveBeenCalledWith(expect.objectContaining({ medicationCents: TIRZEPATIDE_LP_MEDICATION_CENTS[plan] }));
    s.approve();
    expect(await s.service.capture({ clientCheckoutUUID: UUID, paymentToken: created.paymentToken, paypalOrderId: created.paypalOrderId }))
      .toMatchObject({ status: "COMPLETED", amount: created.amount, shipping_fee: "12.34" });
    expect(s.record().verifiedPayment?.amount).toBe(created.amount);
    expect(s.onVerified).toHaveBeenCalledTimes(1);
  });

  it.each(PLANS)("rejects browser amount tampering before validation/provider access for %s", async plan => {
    const s = paymentHarness(plan);
    await expect(s.service.create({ ...s.raw, amount: "0.01" })).rejects.toMatchObject({ code: "invalid_input" });
    expect(s.validate).not.toHaveBeenCalled();
    expect(s.provider).not.toHaveBeenCalled();
    expect(s.onVerified).not.toHaveBeenCalled();
  });

  for (const plan of PLANS) {
    it.each(["create", "get", "capture"] as const)(`rejects a tampered %s provider amount for ${plan}`, async stage => {
      const s = paymentHarness(plan, stage);
      if (stage === "create") {
        await expect(s.service.create(s.raw)).rejects.toMatchObject({ code: "payment_binding_rejected" });
      } else {
        const created = await s.service.create(s.raw);
        s.approve();
        await expect(s.service.capture({ clientCheckoutUUID: UUID, paymentToken: created.paymentToken, paypalOrderId: created.paypalOrderId }))
          .rejects.toMatchObject({ code: "payment_binding_rejected" });
      }
      expect(s.record().state).toBe("blocked");
      expect(s.record().verifiedPayment).toBeUndefined();
      expect(s.record().outbox).toBeUndefined();
      expect(s.onVerified).not.toHaveBeenCalled();
      expect(s.provider.mock.calls.filter(([url]) => String(url).endsWith("/capture"))).toHaveLength(stage === "capture" ? 1 : 0);
    });
  }
});
