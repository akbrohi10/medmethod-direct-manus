import { createHash } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { TirzepatidePhase1 } from "./tirzepatideLpModel";
import type {
  TirzepatideLpLockedRecord,
  TirzepatideLpPaymentStore,
} from "./tirzepatideLpPayment";
import type { TirzepatideLpOrderRecord } from "./tirzepatideLpRecords";
import type { Glp1ShippingConfig } from "./tirzepatideLpShipping";

const h = vi.hoisted(() => ({
  shippingConfig: vi.fn(),
  forbiddenImport: vi.fn(),
}));
vi.mock("./tirzepatideLpConfiguration", () => ({
  getTirzepatideShippingConfig: h.shippingConfig,
}));
vi.mock("./tirzepatideLpPayment", () => {
  h.forbiddenImport("payment");
  throw new Error("Simulation must not import the payment service.");
});
vi.mock("./intakeTextPaymentService", () => {
  h.forbiddenImport("provider");
  throw new Error("Simulation must not import provider configuration.");
});
vi.mock("./tirzepatideLpRuntime", () => {
  h.forbiddenImport("runtime");
  throw new Error("Simulation must not import payment runtime.");
});
vi.mock("./tirzepatideLpDocuments", () => {
  h.forbiddenImport("documents");
  throw new Error("Simulation must not import document generation.");
});
vi.mock("./tirzepatideLpAdminSamples", () => {
  h.forbiddenImport("samples");
  throw new Error("Simulation must not import admin samples.");
});
import {
  createTirzepatideDemoSimulation,
  TirzepatideDemoSimulationError,
} from "./tirzepatideLpDemoSimulation";
import { createTirzepatideLpDelivery } from "./tirzepatideLpDelivery";

type RecordWithDemo = TirzepatideLpOrderRecord & {
  demoSimulation?: { status: "checkout_complete" | "completed" };
};
const ID = "abcdef01-2345-4000-8000-000000000001";
const ID2 = "abcdef01-2345-4000-8000-000000000002";
const ORIGIN = "https://medmethoddirect.com";
const AT = Date.parse("2026-11-27T20:00:00.000Z");
const NO_PAYMENT = "DEMONOPAYMENT";
function phase1(change: Record<string, unknown> = {}): TirzepatidePhase1 {
  return {
    first_name: "Test",
    last_name: "Patient",
    email: "simulation-fixture@example.invalid",
    phone: "+15555550100",
    date_of_birth: "1985-01-15",
    state: "Georgia",
    biological_sex: "Female",
    primary_goal: "Sustainable Weight Loss",
    pregnancy_breastfeeding: "No",
    height_feet: 5,
    height_inches: 6,
    weight_lbs: 200,
    goal_weight_lbs: 160,
    medical_conditions: [],
    recent_upcoming_surgery: "No",
    surgery_details: "",
    prior_glp1_use: "Never Taken",
    medication_choice: "Tirzepatide",
    plan: "monthly",
    shipping_address_line1: "123 Test Street",
    shipping_address_line2: "",
    shipping_city: "Atlanta",
    shipping_state: "Georgia",
    shipping_zip: "30301",
    ...change,
  } as TirzepatidePhase1;
}
function medical(change: Record<string, unknown> = {}) {
  return {
    current_medications: [],
    medications_none: true,
    allergies_text: "",
    allergies_none: true,
    gastroparesis: "No",
    kidney_disease: "No",
    diabetic_retinopathy: "No",
    prior_weight_loss_surgery: "No",
    pregnancy_plans: "No",
    consent_telehealth: true,
    consent_compounded: true,
    consent_terms_privacy: true,
    signature_typed_name: "Test Patient",
    ...change,
  };
}
function config(): Glp1ShippingConfig {
  const states = [
    "Alabama",
    "Arizona",
    "Colorado",
    "District of Columbia",
    "Florida",
    "Georgia",
    "Illinois",
    "Maryland",
    "Michigan",
    "New Jersey",
    "North Carolina",
    "Ohio",
    "Pennsylvania",
    "Tennessee",
    "Texas",
    "Virginia",
    "Washington",
  ];
  return {
    last_updated: "2026-11-27T17:26:34.000Z",
    priority: ["HoustonRx", "Promise", "West Egg"],
    routing: {
      ...Object.fromEntries(
        states.map(state => [
          state,
          { HoustonRx: "ACTIVE", Promise: "ACTIVE", "West Egg": "ACTIVE" },
        ])
      ),
      Virginia: {
        HoustonRx: "PENDING",
        Promise: "PENDING",
        "West Egg": "ACTIVE",
      },
    } as Glp1ShippingConfig["routing"],
    fees: {
      HoustonRx: { shipping_service: "Overnight", per_shipment_cents: 2500 },
      Promise: {
        shipping_service: "Express Overnight",
        florida_per_shipment_cents: 2500,
        other_state_per_shipment_cents: 3000,
      },
      "West Egg": {
        shipping_service: "Overnight cold-chain",
        per_vial_per_strength_cents: 3000,
      },
    },
    plans: {
      monthly: { shipments_in_plan: 1, vials_per_shipment: 1 },
      quarter: { shipments_in_plan: 1, vials_per_shipment: 3 },
    },
  };
}
class MemoryStore
  implements TirzepatideLpPaymentStore<TirzepatideLpOrderRecord>
{
  readonly records = new Map<string, RecordWithDemo>();
  private readonly locks = new Map<string, Promise<void>>();
  readonly read = vi.fn(async (id: string) =>
    structuredClone(this.records.get(id) ?? null)
  );
  readonly save = vi.fn(async (record: TirzepatideLpOrderRecord) => {
    this.records.set(record.clientCheckoutUUID, structuredClone(record));
  });
  readonly withRecord = vi.fn(
    async <T>(
      id: string,
      work: (
        locked: TirzepatideLpLockedRecord<TirzepatideLpOrderRecord>
      ) => Promise<T>
    ): Promise<T> => {
      const previous = this.locks.get(id) ?? Promise.resolve();
      let release!: () => void;
      const next = new Promise<void>(resolve => {
        release = resolve;
      });
      this.locks.set(id, next);
      await previous;
      try {
        return await work({
          read: () => this.read(id),
          save: record => this.save(record),
        });
      } finally {
        release();
        if (this.locks.get(id) === next) this.locks.delete(id);
      }
    }
  );
  readonly candidates = vi.fn(async (at: number) =>
    [...this.records]
      .filter(([, r]) => (r.nextSweepAt ?? r.createdAt) <= at)
      .map(([id]) => id)
  );
  readonly hashCapability = vi.fn((value: string) =>
    createHash("sha256").update(value).digest("hex")
  );
  get(id = ID) {
    return structuredClone(this.records.get(id)!);
  }
  change(change: Record<string, unknown>, id = ID) {
    this.records.set(id, { ...this.get(id), ...change } as RecordWithDemo);
  }
}
function setup(useDefaultConfig = false) {
  const store = new MemoryStore();
  const getShippingConfig = vi.fn(async () => config());
  const now = vi.fn(() => AT);
  let sequence = 0;
  const uuid = vi.fn(
    () => `00000000-0000-4000-8000-${String(++sequence).padStart(12, "0")}`
  );
  let tokenSequence = 0;
  const randomToken = vi.fn(() =>
    String.fromCharCode(65 + tokenSequence++).repeat(43)
  );
  const simulation = createTirzepatideDemoSimulation({
    store,
    now,
    uuid,
    randomToken,
    ...(useDefaultConfig ? {} : { getShippingConfig }),
  });
  const checkout = (change: Record<string, unknown> = {}, id = ID) =>
    simulation.checkout({ checkout_uuid: id, phase1: phase1(change) }, ORIGIN);
  return {
    simulation,
    store,
    getShippingConfig,
    now,
    uuid,
    randomToken,
    checkout,
  };
}
const forbiddenFields = [
  "verifiedPayment",
  "outbox",
  "deliveries",
  "documents",
  "adminSample",
  "resumeToken",
  "resumeTokenHash",
];
function noPaymentEffects(record: RecordWithDemo) {
  expect(record).toMatchObject({
    mode: "sandbox",
    is_test: true,
    demo_mode: true,
    state: "ready",
    paypalOrderId: NO_PAYMENT,
    createAttempts: 0,
    captureAttempts: 0,
    nextSweepAt: Number.MAX_SAFE_INTEGER,
  });
  for (const key of forbiddenFields)
    expect(Object.hasOwn(record, key)).toBe(false);
  expect(record.firstCaptureAttemptAt).toBeUndefined();
}
let fetchSpy: ReturnType<typeof vi.fn>;
let logSpies: ReturnType<typeof vi.spyOn>[];
beforeEach(() => {
  h.shippingConfig.mockReset().mockResolvedValue(config());
  h.forbiddenImport.mockClear();
  fetchSpy = vi.fn(() => {
    throw new Error("Network forbidden in simulation tests");
  });
  vi.stubGlobal("fetch", fetchSpy);
  logSpies = ["log", "info", "warn", "error", "debug"].map(key =>
    vi.spyOn(console, key as "log").mockImplementation(() => {})
  );
});
afterEach(() => {
  expect(fetchSpy).not.toHaveBeenCalled();
  expect(h.forbiddenImport).not.toHaveBeenCalled();
  for (const spy of logSpies) expect(spy).not.toHaveBeenCalled();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("internal Tirzepatide demo simulation checkout", () => {
  it("writes a fully shaped store record and returns an explicitly simulated $149 + $25 receipt", async () => {
    const s = setup();
    const result = await s.checkout();
    expect(result.receipt).toEqual({
      internalOrderUUID: "00000000-0000-4000-8000-000000000001",
      paypalOrderId: NO_PAYMENT,
      captureId: null,
      amount: "174.00",
      shipping_fee: "25.00",
      mode: "sandbox",
      is_test: true,
      status: "COMPLETED",
      simulated: true,
      payment_verified: false,
    });
    expect(result.auth).toEqual({
      clientCheckoutUUID: ID,
      paymentToken: "A".repeat(43),
      paypalOrderId: NO_PAYMENT,
    });
    const record = s.store.get();
    noPaymentEffects(record);
    expect(record).toMatchObject({
      clientCheckoutUUID: ID,
      snapshot: phase1(),
      plan: "monthly",
      medicationCents: 14900,
      shippingCents: 2500,
      totalCents: 17400,
      createdAt: AT,
      firstCreateAttemptAt: AT,
      publicOrigin: ORIGIN,
      createRequestId: "00000000-0000-4000-8000-000000000002",
      captureRequestId: "00000000-0000-4000-8000-000000000003",
      demoSimulation: { status: "checkout_complete" },
      shipping: {
        pharmacy_route: "HoustonRx",
        shipping_service: "Overnight",
        shipments_in_plan: 1,
        vials_per_shipment: 1,
        config_updated_at: config().last_updated,
      },
    });
    expect(record.fingerprint).toMatch(/^[a-f0-9]{64}$/);
    expect(s.store.save).toHaveBeenCalledTimes(1);
    expect(Object.keys(result).sort()).toEqual(["auth", "receipt"]);
    expect(Object.keys(result.auth).sort()).toEqual([
      "clientCheckoutUUID",
      "paymentToken",
      "paypalOrderId",
    ]);
    for (const privateValue of [
      record.fingerprint,
      record.createRequestId,
      record.captureRequestId,
      record.shipping!.pharmacy_route,
    ]) {
      expect(JSON.stringify(result)).not.toContain(privateValue);
    }
  });
  it("quotes Virginia quarter as $299 + $90 and ignores higher-priority PENDING routes", async () => {
    const s = setup();
    const result = await s.checkout({
      state: "Virginia",
      shipping_state: "Virginia",
      plan: "quarter",
    });
    expect(result.receipt).toMatchObject({
      amount: "389.00",
      shipping_fee: "90.00",
    });
    expect(s.store.get().shipping).toMatchObject({
      pharmacy_route: "West Egg",
      vials_per_shipment: 3,
    });
  });
  it("uses shipping state rather than residence and supports a synchronous active-config override", async () => {
    const store = new MemoryStore();
    const getShippingConfig = vi.fn(() => config());
    const simulation = createTirzepatideDemoSimulation({
      store,
      getShippingConfig,
    });
    const result = await simulation.checkout(
      {
        checkout_uuid: ID,
        phase1: phase1({
          state: "Georgia",
          shipping_state: "Virginia",
          plan: "quarter",
        }),
      },
      ORIGIN
    );
    expect(result.receipt.amount).toBe("389.00");
    expect(getShippingConfig).toHaveBeenCalledOnce();
    expect(result.auth.paymentToken).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(result.receipt.internalOrderUUID).toMatch(/^[a-f0-9-]{36}$/);
    noPaymentEffects(store.get());
  });
  it("defaults to the active configuration helper, not a stale static or sandbox rate", async () => {
    const active = config();
    active.fees.HoustonRx.per_shipment_cents = 2751;
    h.shippingConfig.mockResolvedValue(active);
    const s = setup(true);
    const result = await s.checkout();
    expect(result.receipt).toMatchObject({
      amount: "176.51",
      shipping_fee: "27.51",
    });
    expect(h.shippingConfig).toHaveBeenCalledOnce();
  });
  it("serializes double-button/concurrent duplicates, keeps the capability and quote stable across configuration changes", async () => {
    const s = setup();
    const [a, b, c] = await Promise.all([
      s.checkout(),
      s.checkout(),
      s.checkout(),
    ]);
    expect(a).toEqual(b);
    expect(a).toEqual(c);
    expect(s.store.records.size).toBe(1);
    expect(s.store.save).toHaveBeenCalledOnce();
    expect(s.getShippingConfig).toHaveBeenCalledOnce();
    expect(s.uuid).toHaveBeenCalledTimes(3);
    expect(s.randomToken).toHaveBeenCalledOnce();
    s.getShippingConfig.mockRejectedValue(
      new Error("secret configuration error")
    );
    s.now.mockReturnValue(AT + 86_400_000);
    expect(await s.checkout()).toEqual(a);
    expect(s.getShippingConfig).toHaveBeenCalledOnce();
    expect(s.store.save).toHaveBeenCalledOnce();
  });
  it("canonicalizes exact validated snapshots and UUID case, without retaining caller-owned mutable values", async () => {
    const s = setup();
    const original = phase1({ phone: "(555) 555-0100", first_name: " Test " });
    const first = await s.simulation.checkout(
      { checkout_uuid: ID.toUpperCase(), phase1: original },
      ORIGIN
    );
    original.first_name = "Mutated";
    original.medical_conditions.push("Pancreatitis");
    const reversed = Object.fromEntries(Object.entries(phase1()).reverse());
    const second = await s.simulation.checkout(
      { phase1: reversed, checkout_uuid: ID },
      ORIGIN
    );
    expect(second).toEqual(first);
    expect(s.store.get().snapshot).toEqual(phase1());
    expect(s.store.save).toHaveBeenCalledOnce();
  });
  it.each([
    { email: "different@example.invalid" },
    { plan: "quarter" },
    { shipping_state: "Virginia" },
    { weight_lbs: 201 },
    { first_name: "Other" },
    { medical_conditions: ["Pancreatitis"] },
  ])(
    "rejects a same-UUID changed snapshot without overwriting %j",
    async change => {
      const s = setup();
      await s.checkout();
      const before = s.store.get();
      await expect(s.checkout(change)).rejects.toMatchObject({
        code: "changed_input",
      });
      expect(s.store.get()).toEqual(before);
      expect(s.store.save).toHaveBeenCalledOnce();
    }
  );
  it("rejects California before allocating identities or writing any order", async () => {
    const s = setup();
    await expect(
      s.checkout({ shipping_state: "California" })
    ).rejects.toMatchObject({ code: "GLP1_STATE_UNSERVED" });
    expect(s.store.records.size).toBe(0);
    expect(s.store.save).not.toHaveBeenCalled();
    expect(s.uuid).not.toHaveBeenCalled();
    expect(s.randomToken).not.toHaveBeenCalled();
  });
  it("rejects a fully unserved configured state before saving", async () => {
    const s = setup();
    const c = config();
    c.routing.Georgia = {
      HoustonRx: "PENDING",
      Promise: "NO",
      "West Egg": "PENDING",
    };
    s.getShippingConfig.mockResolvedValue(c);
    await expect(s.checkout()).rejects.toMatchObject({
      code: "GLP1_STATE_UNSERVED",
    });
    expect(s.store.records.size).toBe(0);
    expect(s.store.save).not.toHaveBeenCalled();
  });
  it.each(["failure", "invalid", "overflow"])(
    "sanitizes %s shipping configuration errors without writing",
    async kind => {
      const s = setup();
      const c = config();
      if (kind === "failure")
        s.getShippingConfig.mockRejectedValue(
          new Error("DATABASE_URL=secret sensitive-path")
        );
      else if (kind === "invalid")
        s.getShippingConfig.mockResolvedValue({
          ...c,
          priority: ["Promise", "HoustonRx", "West Egg"],
        } as never);
      else {
        c.fees.HoustonRx.per_shipment_cents = Number.MAX_SAFE_INTEGER;
        s.getShippingConfig.mockResolvedValue(c);
      }
      await expect(s.checkout()).rejects.toMatchObject({
        code: "shipping_unavailable",
        message:
          "The demo simulation is unavailable. Please retry or contact the Care Team.",
      });
      expect(s.store.save).not.toHaveBeenCalled();
      expect(s.store.records.size).toBe(0);
    }
  );
  it.each([
    { phone: "bad" },
    { email: "bad" },
    { date_of_birth: "2025-02-30" },
    { plan: "annual" },
    { pregnancy_breastfeeding: "" },
    { recent_upcoming_surgery: "Yes" },
    { height_feet: 2 },
    { shipping_zip: "BAD" },
    { card_number: "4111111111111111" },
    { shipping_fee: "0.00" },
    { amount: "1.00" },
    { currency: "USD" },
    { paymentToken: "A".repeat(43) },
    { is_test: false },
    { demo_mode: false },
  ])("preserves strict Phase 1 validation %j", async change => {
    const s = setup();
    await expect(s.checkout(change)).rejects.toMatchObject({
      code: "invalid_input",
    });
    expect(s.store.withRecord).not.toHaveBeenCalled();
    expect(s.getShippingConfig).not.toHaveBeenCalled();
    expect(s.store.save).not.toHaveBeenCalled();
  });
  it.each([
    null,
    [],
    {},
    { checkout_uuid: "bad", phase1: phase1() },
    { checkout_uuid: ID, phase1: phase1(), demo_mode: true },
    { checkout_uuid: ID, phase1: phase1(), is_test: true },
    { checkout_uuid: ID, phase1: phase1(), auth: {} },
  ])("rejects invalid/extra checkout envelope fields %j", async raw => {
    const s = setup();
    await expect(s.simulation.checkout(raw, ORIGIN)).rejects.toBeInstanceOf(
      TirzepatideDemoSimulationError
    );
    expect(s.store.withRecord).not.toHaveBeenCalled();
  });
  it("rejects getters, cycles, classes, sparse arrays, symbols, huge and deep payloads without invoking accessors", async () => {
    const s = setup();
    const getter = vi.fn(() => "Test");
    const accessors = phase1();
    Object.defineProperty(accessors, "first_name", {
      enumerable: true,
      get: getter,
    });
    const cycle: Record<string, unknown> = {};
    cycle.self = cycle;
    class Patient {
      first_name = "Test";
    }
    const symbol = phase1();
    Object.defineProperty(symbol, Symbol("secret"), { value: "secret" });
    let deep: unknown = {};
    for (let i = 0; i < 26; i++) deep = { next: deep };
    for (const raw of [
      accessors,
      cycle,
      new Patient(),
      symbol,
      phase1({ medical_conditions: Array(3) }),
      phase1({ surgery_details: "x".repeat(256_001) }),
      deep,
      phase1({ weight_lbs: Infinity }),
      phase1({ optional: undefined }),
    ]) {
      await expect(
        s.simulation.checkout({ checkout_uuid: ID, phase1: raw }, ORIGIN)
      ).rejects.toMatchObject({ code: "invalid_input" });
    }
    expect(getter).not.toHaveBeenCalled();
    expect(s.store.withRecord).not.toHaveBeenCalled();
  });
  it.each([
    "https://user:secret@medmethoddirect.com",
    "https://medmethoddirect.com/path",
    "https://medmethoddirect.com?secret=1",
    "https://medmethoddirect.com#token",
    "http://medmethoddirect.com",
    "invalid",
    "https://medmethoddirect.com/",
  ])(
    "rejects malformed/non-origin caller origin %s before store writes",
    async origin => {
      const s = setup();
      await expect(
        s.simulation.checkout({ checkout_uuid: ID, phase1: phase1() }, origin)
      ).rejects.toMatchObject({ code: "invalid_input" });
      expect(s.store.withRecord).not.toHaveBeenCalled();
    }
  );
  it.each([
    { mode: "live" },
    { is_test: false },
    { demo_mode: false },
    { demoSimulation: undefined },
    { demoSimulation: { status: "paid" } },
    { state: "verified" },
    { paypalOrderId: "REALPAYPALORDER" },
    { fingerprint: "0".repeat(64) },
    { paymentToken: "bad" },
    { clientCheckoutUUID: ID2 },
    { captureAttempts: 1 },
    { createAttempts: 1 },
    { nextSweepAt: AT },
    { verifiedPayment: {} },
    { outbox: {} },
    { deliveries: {} },
    { documents: {} },
    { adminSample: {} },
  ])(
    "rejects collisions/corrupt/non-demo records without overwrite %j",
    async change => {
      const s = setup();
      await s.checkout();
      s.store.change(change);
      const before = s.store.get();
      await expect(s.checkout()).rejects.toMatchObject({
        code: "invalid_record",
      });
      expect(s.store.get()).toEqual(before);
      expect(s.store.save).toHaveBeenCalledOnce();
    }
  );
  it("sanitizes read and save failures without leaking secrets or returning an unsaved receipt", async () => {
    const s = setup();
    s.store.read.mockRejectedValueOnce(new Error("storage secret token"));
    await expect(s.checkout()).rejects.toMatchObject({
      code: "storage_unavailable",
    });
    expect(s.store.records.size).toBe(0);
    s.store.save.mockRejectedValueOnce(new Error("encryptedRecord=private"));
    await expect(s.checkout()).rejects.toMatchObject({
      code: "storage_unavailable",
      message:
        "The demo simulation is unavailable. Please retry or contact the Care Team.",
    });
    expect(s.store.records.size).toBe(0);
  });
  it.each(["clock", "uuid", "token"])(
    "rejects invalid injected %s without persistence",
    async kind => {
      const s = setup();
      if (kind === "clock") s.now.mockReturnValue(NaN);
      if (kind === "uuid") s.uuid.mockReturnValue("invalid");
      if (kind === "token") s.randomToken.mockReturnValue("short-secret");
      await expect(s.checkout()).rejects.toMatchObject({
        code: "invalid_record",
      });
      expect(s.store.save).not.toHaveBeenCalled();
    }
  );
});

describe("internal Tirzepatide demo simulation completion", () => {
  it("persists validated medical answers, consents and signature without making payment verified", async () => {
    const s = setup();
    const { auth } = await s.checkout();
    s.now.mockReturnValue(AT + 1000);
    const answers = medical({
      signature_typed_name: "  Different   Signer  ",
      optional_notes: "Demo note",
    });
    expect(await s.simulation.complete({ auth, medical: answers })).toEqual({
      status: "completed",
    });
    const record = s.store.get();
    noPaymentEffects(record);
    expect(record).toMatchObject({
      completedAt: AT + 1000,
      demoSimulation: { status: "completed" },
      medical: {
        current_medications: [],
        consent_telehealth: true,
        consent_compounded: true,
        consent_terms_privacy: true,
        signature_typed_name: "Different   Signer",
        optional_notes: "Demo note",
        flagged_details: {},
        contraception: "",
      },
    });
    expect(s.store.save).toHaveBeenCalledTimes(2);
    expect(s.getShippingConfig).toHaveBeenCalledOnce();
    answers.signature_typed_name = "Mutated Signature";
    expect(s.store.get().medical!.signature_typed_name).toBe(
      "Different   Signer"
    );
  });
  it("makes concurrent medical submission duplicates and post-completion checkout stable without rewriting", async () => {
    const s = setup();
    const initial = await s.checkout();
    const [a, b] = await Promise.all([
      s.simulation.complete({ auth: initial.auth, medical: medical() }),
      s.simulation.complete({ auth: initial.auth, medical: medical() }),
    ]);
    expect(a).toEqual(b);
    const before = s.store.get();
    s.now.mockReturnValue(AT + 86_400_000);
    expect(
      await s.simulation.complete({
        auth: initial.auth,
        medical: medical({ optional_notes: "Do not overwrite" }),
      })
    ).toEqual({ status: "completed" });
    expect(await s.checkout()).toEqual(initial);
    expect(s.store.get()).toEqual(before);
    expect(s.store.save).toHaveBeenCalledTimes(2);
    noPaymentEffects(s.store.get());
  });
  it("does not queue paid/medical/reminder events or PDFs, even if the delivery worker inspects a demo before and after completion", async () => {
    const s = setup();
    const { auth } = await s.checkout();
    const provider = vi.fn(() => {
      throw new Error("No provider calls");
    });
    const documentsAndMedical = vi.fn(async () => {
      throw new Error("No PDF/medical delivery preparation");
    });
    const paid = vi.fn(() => {
      throw new Error("No paid outbox preparation");
    });
    const keragon = vi.fn(() => "https://example.invalid/keragon");
    const ghl = vi.fn(() => "https://example.invalid/reminder");
    const delivery = createTirzepatideLpDelivery({
      store: s.store,
      now: () => AT + 2 * 86_400_000,
      fetch: provider as never,
      preparePaidPayload: paid,
      prepareMedicalPayload: documentsAndMedical,
      keragonUrl: keragon,
      ghlUrl: ghl,
    });
    await delivery.process(ID);
    expect(await delivery.sweep()).toEqual({ processed: 0 });
    await s.simulation.complete({ auth, medical: medical() });
    await delivery.process(ID);
    await delivery.resendFailed(ID);
    expect(await delivery.sweep()).toEqual({ processed: 0 });
    for (const spy of [
      provider,
      documentsAndMedical,
      paid,
      keragon,
      ghl,
      s.store.hashCapability,
    ])
      expect(spy).not.toHaveBeenCalled();
    noPaymentEffects(s.store.get());
    expect(s.store.save).toHaveBeenCalledTimes(2);
  });
  it.each([
    { clientCheckoutUUID: ID2 },
    { clientCheckoutUUID: "bad" },
    { paymentToken: "Z".repeat(43) },
    { paymentToken: "short" },
    { paypalOrderId: "REALPAYPALORDER" },
    { paypalOrderId: "TESTONLYORDER" },
    { internalOrderUUID: ID },
    { demo_mode: true },
  ])("rejects forged auth %j without any completion write", async change => {
    const s = setup();
    const { auth } = await s.checkout();
    const before = s.store.get();
    await expect(
      s.simulation.complete({
        auth: { ...auth, ...change },
        medical: medical(),
      })
    ).rejects.toBeInstanceOf(TirzepatideDemoSimulationError);
    expect(s.store.get()).toEqual(before);
    expect(s.store.save).toHaveBeenCalledOnce();
  });
  it("rejects a stolen valid payment token bound to another checkout UUID", async () => {
    const s = setup();
    const a = await s.checkout();
    const b = await s.checkout({}, ID2);
    expect(a.auth.paymentToken).not.toBe(b.auth.paymentToken);
    await expect(
      s.simulation.complete({
        auth: { ...b.auth, paymentToken: a.auth.paymentToken },
        medical: medical(),
      })
    ).rejects.toMatchObject({ code: "invalid_auth" });
    expect(s.store.get(ID2).completedAt).toBeUndefined();
    expect(s.store.save).toHaveBeenCalledTimes(2);
  });
  it.each([
    { mode: "live" },
    { is_test: false },
    { demo_mode: false },
    { demoSimulation: undefined },
    { demoSimulation: { status: "paid" } },
    { paypalOrderId: "REALPAYPALORDER" },
    { verifiedPayment: {} },
    { outbox: {} },
    { adminSample: {} },
    { documents: {} },
    { deliveries: { reminder: { status: "pending" } } },
    { fingerprint: "tampered" },
    { totalCents: 1 },
    { state: "capture_uncertain" },
  ])(
    "rejects live/non-demo/corrupt records even with the exact matching capability %j",
    async change => {
      const s = setup();
      const { auth } = await s.checkout();
      s.store.change(change);
      const before = s.store.get();
      await expect(
        s.simulation.complete({ auth, medical: medical() })
      ).rejects.toMatchObject({ code: "invalid_record" });
      expect(s.store.get()).toEqual(before);
      expect(s.store.save).toHaveBeenCalledOnce();
    }
  );
  it.each([
    "consent_telehealth",
    "consent_compounded",
    "consent_terms_privacy",
  ])(
    "preserves explicit literal-true validation for %s, including duplicate submissions",
    async key => {
      const s = setup();
      const { auth } = await s.checkout();
      for (const value of [false, "true", 1])
        await expect(
          s.simulation.complete({ auth, medical: medical({ [key]: value }) })
        ).rejects.toMatchObject({ code: "invalid_input" });
      const absent = medical();
      delete (absent as Record<string, unknown>)[key];
      await expect(
        s.simulation.complete({ auth, medical: absent })
      ).rejects.toMatchObject({ code: "invalid_input" });
      expect(s.store.save).toHaveBeenCalledOnce();
      await s.simulation.complete({ auth, medical: medical() });
      await expect(
        s.simulation.complete({ auth, medical: medical({ [key]: false }) })
      ).rejects.toMatchObject({ code: "invalid_input" });
      expect(s.store.save).toHaveBeenCalledTimes(2);
    }
  );
  it.each(["", "   ", "Test"])(
    "preserves typed first-and-last-name signature validation %j",
    async signature_typed_name => {
      const s = setup();
      const { auth } = await s.checkout();
      await expect(
        s.simulation.complete({
          auth,
          medical: medical({ signature_typed_name }),
        })
      ).rejects.toMatchObject({ code: "invalid_input" });
      expect(s.store.get().completedAt).toBeUndefined();
      expect(s.store.save).toHaveBeenCalledOnce();
    }
  );
  it.each([
    { medications_none: false },
    { allergies_none: false },
    { prior_weight_loss_surgery: "Yes" },
    { pregnancy_plans: "" },
    { card_number: "4111111111111111" },
    { amount: "0.00" },
    { signed_at: "2026-11-27" },
    { is_admin_test: true },
    { flagged_details: { paymentToken: "A".repeat(43) } },
    {
      current_medications: [{ name: "Metformin", cvv: "123" }],
      medications_none: false,
    },
  ])(
    "preserves medical answer consistency and strict unknown-field rejection %j",
    async change => {
      const s = setup();
      const { auth } = await s.checkout();
      const before = s.store.get();
      await expect(
        s.simulation.complete({ auth, medical: medical(change) })
      ).rejects.toMatchObject({ code: "invalid_input" });
      expect(s.store.get()).toEqual(before);
      expect(s.store.save).toHaveBeenCalledOnce();
    }
  );
  it.each(["conditions", "surgery", "glp1"])(
    "uses the saved Phase 1 snapshot for mandatory flagged detail %s",
    async key => {
      const s = setup();
      const change =
        key === "conditions"
          ? { medical_conditions: ["Pancreatitis"] }
          : key === "surgery"
            ? {
                recent_upcoming_surgery: "Yes",
                surgery_details: "Upcoming procedure",
              }
            : { prior_glp1_use: "Taken in the past" };
      const { auth } = await s.checkout(change);
      await expect(
        s.simulation.complete({ auth, medical: medical() })
      ).rejects.toMatchObject({ code: "invalid_input" });
      expect(s.store.save).toHaveBeenCalledOnce();
      expect(
        await s.simulation.complete({
          auth,
          medical: medical({
            flagged_details: { [key]: "Patient supplied detail" },
          }),
        })
      ).toEqual({ status: "completed" });
      noPaymentEffects(s.store.get());
    }
  );
  it("retains the male pregnancy-screen exception and optional medication directions", async () => {
    const s = setup();
    const { auth } = await s.checkout({
      biological_sex: "Male",
      pregnancy_breastfeeding: "",
    });
    await s.simulation.complete({
      auth,
      medical: medical({
        pregnancy_plans: "",
        medications_none: false,
        current_medications: [{ name: "Metformin", dosage: "500 mg" }],
      }),
    });
    expect(s.store.get().medical).toMatchObject({
      pregnancy_plans: "",
      current_medications: [
        { name: "Metformin", dosage: "500 mg", directions: "" },
      ],
    });
  });
  it("sanitizes completion save failures and does not mutate the existing record", async () => {
    const s = setup();
    const { auth } = await s.checkout();
    const before = s.store.get();
    s.store.save.mockRejectedValueOnce(
      new Error("medical private signature secret")
    );
    await expect(
      s.simulation.complete({ auth, medical: medical() })
    ).rejects.toMatchObject({ code: "storage_unavailable" });
    expect(s.store.get()).toEqual(before);
    noPaymentEffects(s.store.get());
  });
  it("rejects completion with a backward clock without recording a completion marker", async () => {
    const s = setup();
    const { auth } = await s.checkout();
    s.now.mockReturnValue(AT - 1);
    await expect(
      s.simulation.complete({ auth, medical: medical() })
    ).rejects.toMatchObject({ code: "invalid_record" });
    expect(s.store.save).toHaveBeenCalledOnce();
    expect(s.store.get().completedAt).toBeUndefined();
  });
});
