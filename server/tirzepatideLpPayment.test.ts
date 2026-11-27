import { randomUUID } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import {
  createTirzepatideLpPaymentService, TirzepatideLpPaymentError, TIRZEPATIDE_LP_IDEMPOTENCY_MS,
  type TirzepatideLpCaptureInput, type TirzepatideLpCreateResult, type TirzepatideLpLockedRecord,
  type TirzepatideLpMode, type TirzepatideLpPaymentDependencies, type TirzepatideLpPaymentRecord,
  type TirzepatideLpPaymentStore, type TirzepatideLpSnapshot, type TirzepatideLpValidatedInput,
} from "./tirzepatideLpPayment";
import { getIntakeTextPaymentConfig } from "./intakeTextPaymentService";

// These tests never use global fetch, real credentials, a real store, or a production shipping rule.
type Snapshot = { first_name: string; email: string; shipping_state: string; answers: { note: string } };
type PaymentRecord = TirzepatideLpPaymentRecord<Snapshot>;
const clone = <T>(value: T): T => structuredClone(value);
class MemoryStore implements TirzepatideLpPaymentStore<PaymentRecord> {
  records = new Map<string, PaymentRecord>();
  queues = new Map<string, Promise<unknown>>();
  saves: PaymentRecord[] = [];
  failSave?: (record: PaymentRecord) => boolean;
  async withRecord<U>(key: string, work: (locked: TirzepatideLpLockedRecord<PaymentRecord>) => Promise<U>): Promise<U> {
    const previous = this.queues.get(key) ?? Promise.resolve();
    const next = previous.catch(() => undefined).then(() => work({
      read: async () => this.records.has(key) ? clone(this.records.get(key)!) : null,
      save: async record => {
        if (this.failSave?.(record)) throw new Error("PRIVATE STORAGE FAILURE");
        // Independently durable commits survive a subsequent callback throw.
        this.saves.push(clone(record)); this.records.set(key, clone(record));
      },
    }));
    this.queues.set(key, next);
    return next;
  }
  get record() { return [...this.records.values()][0]; }
}
function input(): TirzepatideLpValidatedInput<Snapshot> {
  return { clientCheckoutUUID: randomUUID(), plan: "monthly", is_test: false,
    snapshot: { first_name: "PRIVATE NAME", email: "private@example.invalid", shipping_state: "Virginia", answers: { note: "PRIVATE CLINICAL ANSWER" } } };
}
function captureInput(created: TirzepatideLpCreateResult, raw: TirzepatideLpValidatedInput<Snapshot>): TirzepatideLpCaptureInput {
  return { clientCheckoutUUID: raw.clientCheckoutUUID, paymentToken: created.paymentToken, paypalOrderId: created.paypalOrderId };
}
type ProviderOrder = {
  id: string; intent: string; status: string;
  purchase_units: { custom_id: string; description: string; amount: { currency_code: string; value: string }; payments?: {
    captures: { id: string; status: string; final_capture: boolean; custom_id: string; amount: { currency_code: string; value: string } }[];
    authorizations?: unknown[];
  } }[];
};
function setup(initialMode: TirzepatideLpMode = "live") {
  let time = 1_800_000_000_000, mode = initialMode;
  let order: ProviderOrder | undefined;
  let loseCreate = false, loseCapture = false, commitCapture = true;
  let decline = false, declinedCapture = false, offline = false, hangCapture = false, compactCapture = false;
  let unavailableReconciliation: "throw" | "hang" | undefined;
  let mutate: ((raw: ProviderOrder, method: string, url: string) => void) | undefined;
  const store = new MemoryStore();
  const calls: { url: string; method: string; body: any; headers: Headers }[] = [];
  const complete = () => {
    order!.status = "COMPLETED";
    order!.purchase_units[0].payments = { captures: [{ id: "CAPTURE123", status: declinedCapture ? "DECLINED" : "COMPLETED",
      final_capture: true, custom_id: store.record.internalOrderUUID, amount: clone(order!.purchase_units[0].amount) }] };
  };
  const http = vi.fn(async (url: string | URL | Request, init: RequestInit = {}) => {
    const call = { url: String(url), method: init.method ?? "GET", body: init.body && !String(init.body).startsWith("grant_") ? JSON.parse(String(init.body)) : init.body,
      headers: new Headers(init.headers) };
    calls.push(call);
    if (offline) throw new Error("PRIVATE PROVIDER FAILURE");
    if (call.method === "GET" && store.record.captureAttempts > 0 && unavailableReconciliation) {
      if (unavailableReconciliation === "hang") return new Promise<Response>(() => {});
      throw new Error("PRIVATE RECONCILIATION FAILURE");
    }
    if (call.url.endsWith("/v1/oauth2/token")) {
      expect(store.record.createAttempts).toBeGreaterThan(0);
      return new Response(JSON.stringify({ access_token: "MOCK OAUTH" }));
    }
    if (call.url.endsWith("/v2/checkout/orders")) {
      expect(store.record.state).toBe("create_uncertain");
      expect(store.record.createRequestId).toBe(call.headers.get("PayPal-Request-Id"));
      order ??= { id: "ORDER123", status: "CREATED", intent: call.body.intent, purchase_units: clone(call.body.purchase_units) };
      if (loseCreate) throw new Error("PRIVATE LOST CREATE ACK");
    } else if (call.url.endsWith("/capture")) {
      expect(store.record.state).toBe("capture_uncertain");
      expect(store.record.firstCaptureAttemptAt).toBeDefined();
      expect(store.record.captureAttempts).toBeGreaterThan(0);
      expect(store.record.captureRequestId).toBe(call.headers.get("PayPal-Request-Id"));
      if (decline) return new Response(JSON.stringify({ details: [{ issue: "INSTRUMENT_DECLINED", description: "PRIVATE ERROR" }], debug_id: "PRIVATE DEBUG" }), { status: 422 });
      if (commitCapture) complete();
      if (hangCapture) return new Promise<Response>(() => {});
      if (loseCapture) throw new Error("PRIVATE LOST CAPTURE ACK");
    }
    const raw = clone(order!);
    mutate?.(raw, call.method, call.url);
    if (compactCapture && call.url.endsWith("/capture")) {
      delete (raw as any).intent;
      delete (raw.purchase_units[0] as any).amount;
      delete (raw.purchase_units[0] as any).custom_id;
    }
    return new Response(JSON.stringify(raw));
  }) as unknown as typeof globalThis.fetch;
  const validate = vi.fn(async (raw: unknown) => clone(raw) as TirzepatideLpValidatedInput<Snapshot>);
  // Explicit TEST-ONLY $7.25 quote, deliberately absent from the production module.
  const quoteShipping = vi.fn(async () => ({ shippingCents: 725 }));
  const config = vi.fn(async (options?: { demo_mode?: boolean }) => ({ mode: options?.demo_mode === true ? "sandbox" as const : mode, clientId: "MOCK CLIENT", clientSecret: "MOCK SECRET" }));
  const log = vi.fn();
  const deps: TirzepatideLpPaymentDependencies<Snapshot> = { validate, store, quoteShipping, config, fetch: http, now: () => time, log, providerTimeoutMs: 20 };
  const service = createTirzepatideLpPaymentService(deps);
  return { service, store, calls, deps, validate, quoteShipping, config, log,
    get order() { return order!; }, approve() { order!.status = "APPROVED"; }, complete,
    mode(value: TirzepatideLpMode) { mode = value; }, advance(ms: number) { time += ms; },
    loseCreate(value = true) { loseCreate = value; }, loseCapture(value = true, commit = true) { loseCapture = value; commitCapture = commit; },
    decline(value = true) { decline = value; }, declinedCapture(value = true) { declinedCapture = value; }, offline(value = true) { offline = value; },
    hangCapture(value = true, commit = true) { hangCapture = value; commitCapture = commit; }, compactCapture(value = true) { compactCapture = value; },
    unavailableReconciliation(value?: typeof unavailableReconciliation) { unavailableReconciliation = value; },
    mutate(fn?: typeof mutate) { mutate = fn; },
    creates() { return calls.filter(c => c.url.endsWith("/v2/checkout/orders")); },
    captures() { return calls.filter(c => c.url.endsWith("/capture")); },
    gets() { return calls.filter(c => c.method === "GET"); },
  };
}
async function approved(s: ReturnType<typeof setup>) {
  const raw = input(), created = await s.service.create(raw); s.approve();
  return { raw, created, auth: captureInput(created, raw) };
}

describe("Tirzepatide LP server-owned pricing and preparation", () => {
  it.each(["monthly", "quarter"] as const)("uses immutable server medication price for %s plus an injected quote", async plan => {
    const s = setup(), raw = { ...input(), plan };
    const created = await s.service.create(raw);
    expect(created.amount).toBe(plan === "monthly" ? "156.25" : "306.25");
    expect(created.shipping_fee).toBe("7.25");
    expect(created.paymentToken).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(s.store.record.medicationCents).toBe(plan === "monthly" ? 14900 : 29900);
    expect(s.creates()[0].body.purchase_units).toEqual([{ custom_id: created.internalOrderUUID, description: "MedMethod Direct", amount: { currency_code: "USD", value: created.amount } }]);
    expect(s.creates()[0].headers.get("Prefer")).toBe("return=representation");
  });
  it("fails closed without an explicit shipping function, before storage or PayPal", async () => {
    const s = setup(); delete s.deps.quoteShipping;
    await expect(createTirzepatideLpPaymentService(s.deps).create(input())).rejects.toMatchObject({ code: "shipping_not_configured" });
    expect(s.store.records.size).toBe(0); expect(s.calls).toHaveLength(0);
  });
  it.each([-1, 0.5, NaN, Infinity, Number.MAX_SAFE_INTEGER])("rejects an invalid quote %s", async shippingCents => {
    const s = setup(); s.deps.quoteShipping = async () => ({ shippingCents });
    await expect(createTirzepatideLpPaymentService(s.deps).create(input())).rejects.toMatchObject({ code: "shipping_unavailable" });
    expect(s.calls).toHaveLength(0); expect(s.store.records.size).toBe(0);
  });
  it("accepts an explicit zero quote, never an implicit zero/default", async () => {
    const s = setup(); s.deps.quoteShipping = async () => ({ shippingCents: 0 });
    expect((await createTirzepatideLpPaymentService(s.deps).create(input())).amount).toBe("149.00");
  });
  it("masks quote errors and bounds a missing quote response", async () => {
    const s = setup(); s.deps.quoteShipping = async () => { throw new Error("PRIVATE ADDRESS RULE"); };
    await expect(createTirzepatideLpPaymentService(s.deps).create(input())).rejects.toMatchObject({ code: "shipping_unavailable" });
    s.deps.quoteShipping = () => new Promise(() => {});
    await expect(createTirzepatideLpPaymentService(s.deps).create(input())).rejects.toMatchObject({ code: "shipping_unavailable" });
    expect(s.calls).toHaveLength(0);
  });
  it.each(["amount", "currency", "totalCents", "shipping_fee", "card", "card_number", "cvv", "payment_source"])("rejects client payment data %s before parent validation", async key => {
    const s = setup(); const raw = input(); (raw.snapshot as any)[key] = "PRIVATE CARD OR PRICE";
    await expect(s.service.create(raw)).rejects.toMatchObject({ code: "invalid_input" });
    expect(s.validate).not.toHaveBeenCalled(); expect(s.calls).toHaveLength(0);
  });
  it("rejects top-level amount tampering even if parent validation would strip it", async () => {
    const s = setup();
    await expect(s.service.create({ ...input(), amount: "0.01" })).rejects.toMatchObject({ code: "invalid_input" });
    expect(s.validate).not.toHaveBeenCalled();
  });
  it.each([undefined, null, [], new Date(), { fn: () => {} }, { nan: NaN }, { nested: undefined }])("rejects non-strict JSON input %#", async raw => {
    const s = setup(); await expect(s.service.create(raw)).rejects.toMatchObject({ code: "invalid_input" }); expect(s.calls).toHaveLength(0);
  });
  it("rejects cyclic, oversized, deep, accessor, and prototype-bearing input", async () => {
    const cycle: any = {}; cycle.self = cycle;
    const getter = Object.defineProperty({}, "data", { enumerable: true, get() { throw new Error("must not run"); } });
    let deep: any = {}; for (let i = 0; i < 30; i++) deep = { nested: deep };
    for (const raw of [cycle, getter, deep, { text: "x".repeat(256001) }, JSON.parse('{"__proto__":{}}')]) {
      const s = setup(); await expect(s.service.create(raw)).rejects.toMatchObject({ code: "invalid_input" }); expect(s.calls).toHaveLength(0);
    }
  });
  it.each([
    { clientCheckoutUUID: "not-a-uuid" }, { plan: "quarterly" }, { snapshot: [] }, { is_test: "false" }, { demo_mode: "true" }, { extra: true },
  ])("rejects invalid validated envelope %j", async changes => {
    const s = setup(); const raw = { ...input(), ...changes };
    await expect(s.service.create(raw)).rejects.toMatchObject({ code: "invalid_input" }); expect(s.calls).toHaveLength(0);
  });
  it("masks validation errors and rechecks data added by the validator", async () => {
    const s = setup(); s.deps.validate = async () => { throw new Error("PRIVATE CLINICAL VALIDATION"); };
    await expect(createTirzepatideLpPaymentService(s.deps).create(input())).rejects.toMatchObject({ code: "invalid_input" });
    s.deps.validate = async raw => ({ ...(raw as any), snapshot: { ...(raw as any).snapshot, currency: "USD" } });
    await expect(createTirzepatideLpPaymentService(s.deps).create(input())).rejects.toMatchObject({ code: "invalid_input" });
    expect(s.calls).toHaveLength(0);
  });
  it("freezes the validated snapshot and quote context, preserves first snapshot and quote on retry", async () => {
    const s = setup(); s.deps.quoteShipping = async context => {
      expect(Object.isFrozen(context)).toBe(true); expect(Object.isFrozen(context.snapshot)).toBe(true);
      expect(Object.isFrozen(context.snapshot.answers)).toBe(true); return { shippingCents: 725 };
    };
    const service = createTirzepatideLpPaymentService(s.deps), raw = input();
    const first = await service.create(raw); raw.snapshot.answers.note = "MUTATED";
    expect(s.store.record.snapshot.answers.note).toBe("PRIVATE CLINICAL ANSWER");
    const same = { ...raw, snapshot: clone(s.store.record.snapshot) };
    s.deps.quoteShipping = async () => ({ shippingCents: 9999 });
    expect(await service.create(same)).toEqual(first);
    expect(s.creates()).toHaveLength(1); expect(s.store.record.shippingCents).toBe(725);
    await expect(service.create(raw)).rejects.toMatchObject({ code: "changed_input" });
  });
  it("canonicalizes object key order and UUID casing without new provider orders", async () => {
    const s = setup(), raw = input(), first = await s.service.create(raw);
    const same = { is_test: raw.is_test, plan: raw.plan, clientCheckoutUUID: raw.clientCheckoutUUID.toUpperCase(), snapshot: { answers: raw.snapshot.answers, shipping_state: raw.snapshot.shipping_state, email: raw.snapshot.email, first_name: raw.snapshot.first_name } };
    expect(await s.service.create(same)).toEqual(first); expect(s.creates()).toHaveLength(1);
  });
  it("persists before every external POST and fails closed on an initial store failure", async () => {
    const s = setup(); s.store.failSave = () => true;
    await expect(s.service.create(input())).rejects.toMatchObject({ code: "storage_unavailable" }); expect(s.calls).toHaveLength(0);
  });
});

describe("saved PayPal mode and credential isolation", () => {
  it.each(["live", "sandbox"] as const)("uses selected %s API only, with no global settings changes", async mode => {
    const s = setup(mode), raw = input(), created = await s.service.create(raw);
    expect(created.mode).toBe(mode); expect(created.is_test).toBe(mode === "sandbox");
    expect(s.calls.every(c => c.url.startsWith(mode === "live" ? "https://api-m.paypal.com/" : "https://api-m.sandbox.paypal.com/"))).toBe(true);
    expect(s.config).toHaveBeenCalledWith();
  });
  it("reuses existing read-only config helper with saved live and both mock credential pairs", async () => {
    const settings = vi.fn(async () => ({ mode: "live", liveClientId: "MOCK LIVE", liveClientSecret: "MOCK LIVE SECRET", sandboxClientId: "MOCK SANDBOX", sandboxClientSecret: "MOCK SANDBOX SECRET" }));
    const s = setup(); s.deps.config = options => getIntakeTextPaymentConfig({ ...options, env: {}, settings });
    const service = createTirzepatideLpPaymentService(s.deps);
    expect((await service.create(input())).mode).toBe("live");
    const demo = { ...input(), demo_mode: true };
    // Separate mock provider instance prevents mock order reuse across independent checkout keys.
    const d = setup(); d.deps.config = s.deps.config;
    const created = await createTirzepatideLpPaymentService(d.deps).create(demo);
    expect(created.mode).toBe("sandbox"); expect(created.is_test).toBe(true);
    expect(settings).toHaveBeenCalledTimes(2);
  });
  it("forces sandbox for explicit demo and preserves sandbox during capture", async () => {
    const s = setup("live"), raw = { ...input(), demo_mode: true }, created = await s.service.create(raw); s.approve();
    expect((await s.service.capture(captureInput(created, raw))).mode).toBe("sandbox");
    expect(s.config.mock.calls.every(([opts]) => opts?.demo_mode === true)).toBe(true);
    expect(s.calls.every(c => c.url.startsWith("https://api-m.sandbox.paypal.com/"))).toBe(true);
  });
  it("does not force sandbox based on is_test alone", async () => {
    const s = setup(); expect((await s.service.create({ ...input(), is_test: true })).mode).toBe("live");
  });
  it.each(["clientId", "clientSecret"] as const)("requires both credential halves: missing %s", async missing => {
    const s = setup(); s.deps.config = async () => ({ mode: "live", clientId: "MOCK", clientSecret: "MOCK", [missing]: "" });
    await expect(createTirzepatideLpPaymentService(s.deps).create(input())).rejects.toMatchObject({ code: "not_configured" }); expect(s.calls).toHaveLength(0);
  });
  it("rejects invalid mode, config failures, and a live configuration for demo", async () => {
    const s = setup(); s.deps.config = async () => ({ mode: "LIVE" as any, clientId: "MOCK", clientSecret: "MOCK" });
    await expect(createTirzepatideLpPaymentService(s.deps).create(input())).rejects.toMatchObject({ code: "not_configured" });
    s.deps.config = async () => { throw new Error("PRIVATE CONFIG"); };
    await expect(createTirzepatideLpPaymentService(s.deps).create(input())).rejects.toMatchObject({ code: "not_configured" });
    s.deps.config = async () => ({ mode: "live", clientId: "MOCK", clientSecret: "MOCK" });
    await expect(createTirzepatideLpPaymentService(s.deps).create({ ...input(), demo_mode: true })).rejects.toMatchObject({ code: "mode_mismatch" });
    expect(s.calls).toHaveLength(0);
  });
  it("rejects a settings-mode switch for an unverified payment before provider calls", async () => {
    const s = setup(), { auth } = await approved(s); const count = s.calls.length; s.mode("sandbox");
    await expect(s.service.capture(auth)).rejects.toMatchObject({ code: "mode_mismatch" }); expect(s.calls).toHaveLength(count); expect(s.captures()).toHaveLength(0);
  });
});

describe("capture safety, verification, locking, receipts and outbox", () => {
  it("verifies the exact amount and emits only a safe receipt and log after payment+outbox save", async () => {
    const s = setup(); let prepared = 0;
    s.deps.onVerified = event => {
      prepared++; expect(Object.isFrozen(event.snapshot)).toBe(true); expect(Object.isFrozen(event.payment)).toBe(true);
      return { internal_order: event.eventId, amount: event.payment.amount, shipping_fee: event.payment.shipping_fee, snapshot: event.snapshot };
    };
    s.deps.log = (...args) => { expect(s.store.record.verifiedPayment).toBeDefined(); expect(s.store.record.outbox).toBeDefined(); s.log(...args); };
    const service = createTirzepatideLpPaymentService(s.deps), raw = input(), created = await service.create(raw); s.approve();
    const result = await service.capture(captureInput(created, raw));
    expect(result).toEqual({ internalOrderUUID: created.internalOrderUUID, paypalOrderId: "ORDER123", captureId: "CAPTURE123", amount: "156.25", shipping_fee: "7.25", mode: "live", is_test: false, status: "COMPLETED" });
    expect(s.store.record.outbox).toMatchObject({ eventId: created.internalOrderUUID, state: "pending", payload: { amount: "156.25" } });
    expect(s.store.saves.at(-1)?.state).toBe("verified"); expect(prepared).toBe(1);
    expect(s.log).toHaveBeenCalledTimes(1);
    expect(s.log).toHaveBeenCalledWith("payment_verified", { amount: "156.25", shipping_fee: "7.25", mode: "live", internalOrderUUID: created.internalOrderUUID, captureId: "CAPTURE123" });
    expect(s.captures()[0].body).toEqual({});
    expect(s.calls.findIndex(c => c.method === "GET")).toBeLessThan(s.calls.findIndex(c => c.url.endsWith("/capture")));
  });
  it("preserves and freezes the original shipping metadata on verified payment and outbox preparation", async () => {
    const s = setup();
    const shipping = { pharmacy_route: "HoustonRx" as const, shipping_service: "Original service", shipments_in_plan: 1,
      vials_per_shipment: 2, config_updated_at: "2026-01-01T00:00:00.000Z" };
    const original = clone(shipping);
    s.deps.quoteShipping = async () => ({ shippingCents: 725, shipping });
    const prepared = vi.fn((event: Parameters<NonNullable<typeof s.deps.onVerified>>[0]) => {
      expect(Object.isFrozen(event.payment)).toBe(true); expect(Object.isFrozen(event.payment.shipping)).toBe(true);
      expect(event.payment.shipping).toEqual(original);
      expect(() => { event.payment.shipping!.shipping_service = "MUTATED"; }).toThrow(TypeError);
      return { shipping: event.payment.shipping! };
    });
    s.deps.onVerified = prepared;
    const service = createTirzepatideLpPaymentService(s.deps), raw = input(), created = await service.create(raw);
    shipping.shipping_service = "Changed quote object"; shipping.vials_per_shipment = 99;
    s.deps.quoteShipping = async () => { throw new Error("Must not requote an existing order"); };
    s.approve(); s.compactCapture();
    expect((await service.capture(captureInput(created, raw))).status).toBe("COMPLETED");
    expect(s.store.record.shipping).toEqual(original); expect(s.store.record.verifiedPayment?.shipping).toEqual(original);
    expect(s.store.record.outbox?.payload).toEqual({ shipping: original }); expect(prepared).toHaveBeenCalledTimes(1);
  });
  it.each(["sandbox", "live-test"] as const)("verifies %s QA capture without preparing a patient event", async kind => {
    const s = setup(kind === "sandbox" ? "sandbox" : "live");
    const onVerified = vi.fn(() => ({ event: "mmd_lp.order_paid" }));
    s.deps.onVerified = onVerified;
    const raw = { ...input(), is_test: kind === "live-test" };
    const created = await s.service.create(raw); s.approve();
    const receipt = await s.service.capture(captureInput(created, raw));
    expect(receipt.status).toBe("COMPLETED"); expect(receipt.is_test).toBe(true);
    expect(s.store.record.verifiedPayment).toBeDefined();
    expect(s.store.record.outbox).toBeUndefined(); expect(onVerified).not.toHaveBeenCalled();
  });
  it("returns the exact patient-facing decline message without provider details", () => {
    expect(new TirzepatideLpPaymentError("declined").message).toBe("Your card was declined. Please check the details or try a different card.");
  });
  it("serializes concurrent double capture across service instances to exactly one POST", async () => {
    const s = setup(), { auth } = await approved(s), secondService = createTirzepatideLpPaymentService(s.deps);
    const [a, b] = await Promise.all([s.service.capture(auth), secondService.capture(auth)]);
    expect(a).toEqual(b); expect(a.status).toBe("COMPLETED"); expect(s.captures()).toHaveLength(1); expect(s.log).toHaveBeenCalledTimes(1);
  });
  it("duplicate verified capture/status never make another POST, even if config/provider are down", async () => {
    const s = setup(), { auth } = await approved(s), first = await s.service.capture(auth); const count = s.calls.length;
    s.offline(); s.deps.config = async () => { throw new Error("PRIVATE CONFIG OUTAGE"); };
    const service = createTirzepatideLpPaymentService(s.deps);
    expect(await service.capture(auth)).toEqual(first); expect(await service.status(auth)).toEqual(first);
    expect(s.calls).toHaveLength(count); expect(s.captures()).toHaveLength(1);
  });
  it("status only reconciles and does not charge an approved order", async () => {
    const s = setup(), { auth } = await approved(s);
    expect((await s.service.status(auth)).status).toBe("PENDING"); expect(s.captures()).toHaveLength(0);
  });
  it("created orders are pending rather than auto-approved/captured", async () => {
    const s = setup(), raw = input(), created = await s.service.create(raw);
    expect((await s.service.capture(captureInput(created, raw))).status).toBe("PENDING"); expect(s.captures()).toHaveLength(0);
  });
  it.each([
    { paymentToken: "bad" }, { paymentToken: "a".repeat(43) }, { clientCheckoutUUID: randomUUID() }, { clientCheckoutUUID: "not-uuid" },
  ])("rejects invalid capabilities/checkout keys without any provider access %j", async changes => {
    const s = setup(), { auth } = await approved(s), count = s.calls.length;
    await expect(s.service.capture({ ...auth, ...changes })).rejects.toMatchObject({ code: "invalid_token" }); expect(s.calls).toHaveLength(count);
  });
  it("rejects wrong/unsafe client provider IDs and card data on capture", async () => {
    const s = setup(), { auth } = await approved(s), count = s.calls.length;
    for (const paypalOrderId of ["ORDER999", "../../../private", "short"]) await expect(s.service.capture({ ...auth, paypalOrderId })).rejects.toMatchObject({ code: "payment_binding_rejected" });
    await expect(s.service.capture({ ...auth, card: "PRIVATE CARD" } as any)).rejects.toMatchObject({ code: "invalid_token" }); expect(s.calls).toHaveLength(count);
  });
  it("safe INSTRUMENT_DECLINED retains snapshot and cannot silently replay a charge", async () => {
    const s = setup(), { auth } = await approved(s); s.decline();
    await expect(s.service.capture(auth)).rejects.toMatchObject({ code: "declined" });
    expect(s.store.record.state).toBe("declined"); expect(s.store.record.snapshot.answers.note).toBe("PRIVATE CLINICAL ANSWER");
    expect(s.store.record.verifiedPayment).toBeUndefined(); expect(s.store.record.outbox).toBeUndefined(); expect(s.log).not.toHaveBeenCalled();
    await expect(s.service.capture(auth)).rejects.toMatchObject({ code: "declined" }); expect(s.captures()).toHaveLength(1);
  });
  it("a COMPLETED order with a DECLINED capture is not a verified payment", async () => {
    const s = setup(), { auth } = await approved(s); s.declinedCapture();
    await expect(s.service.capture(auth)).rejects.toMatchObject({ code: "declined" });
    expect(s.store.record.state).toBe("declined"); expect(s.store.record.snapshot).toBeDefined(); expect(s.store.record.verifiedPayment).toBeUndefined();
    expect(s.log).not.toHaveBeenCalled();
  });
  it("reconciliation also identifies a declined capture on an order marked COMPLETED", async () => {
    const s = setup(), { auth } = await approved(s); s.declinedCapture(); s.complete();
    await expect(s.service.status(auth)).rejects.toMatchObject({ code: "declined" }); expect(s.captures()).toHaveLength(0);
  });
  it("outbox preparation failure never permits another capture or claims delivery", async () => {
    const s = setup(); s.deps.onVerified = () => { throw new Error("PRIVATE HOOK FAILURE"); };
    const service = createTirzepatideLpPaymentService(s.deps), raw = input(), created = await service.create(raw); s.approve();
    const auth = captureInput(created, raw), paid = await service.capture(auth);
    expect(paid.status).toBe("COMPLETED"); expect(s.store.record.outbox?.state).toBe("preparation_failed");
    expect(await service.capture(auth)).toEqual(paid); expect(s.captures()).toHaveLength(1);
    expect(JSON.stringify(paid)).not.toContain("delivery");
  });
  it("rejects asynchronous/non-JSON outbox preparation without undoing verified payment", async () => {
    const s = setup(); s.deps.onVerified = (() => Promise.resolve({ event: "not synchronous" })) as any;
    const service = createTirzepatideLpPaymentService(s.deps), raw = input(), created = await service.create(raw); s.approve();
    expect((await service.capture(captureInput(created, raw))).status).toBe("COMPLETED"); expect(s.store.record.outbox?.state).toBe("preparation_failed");
  });
  it("failed payment+outbox save recovers from PayPal GET, without a second capture", async () => {
    const s = setup(), { auth } = await approved(s); s.store.failSave = r => r.state === "verified";
    await expect(s.service.capture(auth)).rejects.toMatchObject({ code: "storage_unavailable" });
    expect(s.store.record.state).toBe("capture_uncertain"); expect(s.store.record.verifiedPayment).toBeUndefined(); expect(s.log).not.toHaveBeenCalled();
    s.store.failSave = undefined;
    expect((await s.service.capture(auth)).status).toBe("COMPLETED"); expect(s.captures()).toHaveLength(1);
  });
  it("failed capture intent save sends no capture POST", async () => {
    const s = setup(), { auth } = await approved(s); s.store.failSave = r => r.state === "capture_uncertain";
    await expect(s.service.capture(auth)).rejects.toMatchObject({ code: "storage_unavailable" }); expect(s.captures()).toHaveLength(0);
  });
  it("logging failure cannot undo verified payment", async () => {
    const s = setup(); s.deps.log = () => { throw new Error("PRIVATE LOGGER FAILURE"); };
    const service = createTirzepatideLpPaymentService(s.deps), raw = input(), created = await service.create(raw); s.approve();
    expect((await service.capture(captureInput(created, raw))).status).toBe("COMPLETED"); expect(s.store.record.verifiedPayment).toBeDefined();
  });
});

describe("strict PayPal binding rejects mismatches and multiple/partial captures", () => {
  const badOrders: [string, (o: ProviderOrder) => void][] = [
    ["amount", o => { o.purchase_units[0].amount.value = "0.01"; }],
    ["currency", o => { o.purchase_units[0].amount.currency_code = "EUR"; }],
    ["order ID", o => { o.id = "ORDER999"; }],
    ["custom ID", o => { o.purchase_units[0].custom_id = randomUUID(); }],
    ["intent", o => { o.intent = "AUTHORIZE"; }],
    ["two purchase units", o => { o.purchase_units.push(clone(o.purchase_units[0])); }],
    ["unknown status", o => { o.status = "UNKNOWN"; }],
  ];
  it.each(badOrders)("GET rejects wrong %s before a capture POST", async (_label, mutate) => {
    const s = setup(), { auth } = await approved(s); s.mutate(mutate);
    await expect(s.service.capture(auth)).rejects.toMatchObject({ code: "payment_binding_rejected" });
    expect(s.captures()).toHaveLength(0); expect(s.store.record.state).toBe("blocked"); expect(s.log).not.toHaveBeenCalled();
  });
  it.each(badOrders.filter(([label]) => label !== "order ID"))("create rejects wrong %s", async (_label, mutate) => {
    const s = setup(); s.mutate(mutate);
    await expect(s.service.create(input())).rejects.toMatchObject({ code: "payment_binding_rejected" }); expect(s.store.record.state).toBe("blocked");
  });
  const badCaptures: [string, (o: ProviderOrder) => void][] = [
    ...badOrders,
    ["capture amount", o => { o.purchase_units[0].payments!.captures[0].amount.value = "149.00"; }],
    ["capture currency", o => { o.purchase_units[0].payments!.captures[0].amount.currency_code = "EUR"; }],
    ["capture custom ID", o => { o.purchase_units[0].payments!.captures[0].custom_id = randomUUID(); }],
    ["unsafe capture ID", o => { o.purchase_units[0].payments!.captures[0].id = "../../private"; }],
    ["pending capture", o => { o.purchase_units[0].payments!.captures[0].status = "PENDING"; }],
    ["not final capture", o => { o.purchase_units[0].payments!.captures[0].final_capture = false; }],
    ["missing final capture", o => { delete (o.purchase_units[0].payments!.captures[0] as any).final_capture; }],
    ["two captures", o => { o.purchase_units[0].payments!.captures.push(clone(o.purchase_units[0].payments!.captures[0])); }],
    ["zero captures", o => { o.purchase_units[0].payments!.captures = []; }],
    ["authorizations", o => { o.purchase_units[0].payments!.authorizations = [{}]; }],
    ["order not completed", o => { o.status = "APPROVED"; }],
  ];
  it.each(badCaptures)("capture response rejects wrong %s and blocks another charge", async (_label, mutate) => {
    const s = setup(), { auth } = await approved(s); s.mutate((o, _method, url) => { if (url.endsWith("/capture")) mutate(o); });
    await expect(s.service.capture(auth)).rejects.toMatchObject({ code: "payment_binding_rejected" });
    expect(s.store.record.verifiedPayment).toBeUndefined(); expect(s.store.record.state).toBe("blocked"); expect(s.log).not.toHaveBeenCalled();
    expect(s.gets()).toHaveLength(1); expect(s.calls.at(-1)?.url).toMatch(/\/capture$/);
    // If reconciliation later proves this same order paid, it is safe to verify, never re-charge.
    await s.service.capture(auth); expect(s.captures()).toHaveLength(1);
  });
  it("blocks non-completed orders that already have a capture or are voided", async () => {
    for (const state of ["partial", "voided"]) {
      const s = setup(), { auth } = await approved(s);
      if (state === "voided") s.order.status = "VOIDED";
      else { s.complete(); s.order.status = "APPROVED"; s.order.purchase_units[0].payments!.captures[0].status = "PENDING"; }
      await expect(s.service.capture(auth)).rejects.toMatchObject({ code: "payment_binding_rejected" }); expect(s.captures()).toHaveLength(0);
    }
  });
  it("reconciles an already completed order without sending a capture", async () => {
    const s = setup(), { auth } = await approved(s); s.complete();
    expect((await s.service.capture(auth)).status).toBe("COMPLETED"); expect(s.captures()).toHaveLength(0);
  });
});

describe("guarded compact capture response recovery", () => {
  const omissions = ["intent", "unit amount", "unit custom ID", "all"] as const;
  const omit = (o: ProviderOrder, fields: typeof omissions[number]) => {
    if (fields === "intent" || fields === "all") delete (o as any).intent;
    if (fields === "unit amount" || fields === "all") delete (o.purchase_units[0] as any).amount;
    if (fields === "unit custom ID" || fields === "all") delete (o.purchase_units[0] as any).custom_id;
  };
  it.each(omissions)("reconciles missing %s only from the full GET before saving payment", async fields => {
    const s = setup(), { auth } = await approved(s);
    s.mutate((o, method, url) => {
      if (url.endsWith("/capture")) omit(o, fields);
      if (method === "GET" && o.status === "COMPLETED") {
        expect(s.store.record.state).toBe("capture_uncertain"); expect(s.store.record.verifiedPayment).toBeUndefined();
        expect(s.store.record.outbox).toBeUndefined(); expect(s.log).not.toHaveBeenCalled();
      }
    });
    const paid = await s.service.capture(auth);
    expect(paid.status).toBe("COMPLETED"); expect(s.store.record.state).toBe("verified");
    expect(s.gets()).toHaveLength(2); expect(s.calls.at(-1)?.method).toBe("GET"); expect(s.captures()).toHaveLength(1);
    expect(s.captures()[0].headers.get("Prefer")).toBe("return=representation");
    expect(s.store.record.outbox?.state).toBe("pending"); expect(s.log).toHaveBeenCalledTimes(1);
    expect(await s.service.capture(auth)).toEqual(paid); expect(s.captures()).toHaveLength(1);
  });
  const badCompact: [string, (o: ProviderOrder) => void][] = [
    ["wrong order ID", o => { o.id = "ORDER999"; }],
    ["missing order ID", o => { delete (o as any).id; }],
    ["unsafe order ID", o => { o.id = "../../private"; }],
    ["wrong intent", o => { o.intent = "AUTHORIZE"; }],
    ["null intent", o => { (o as any).intent = null; }],
    ["wrong unit amount", o => { o.purchase_units[0].amount.value = "0.01"; }],
    ["wrong unit currency", o => { o.purchase_units[0].amount.currency_code = "EUR"; }],
    ["null unit amount", o => { (o.purchase_units[0] as any).amount = null; }],
    ["partial unit amount", o => { delete (o.purchase_units[0].amount as any).currency_code; }],
    ["wrong unit UUID", o => { o.purchase_units[0].custom_id = randomUUID(); }],
    ["null unit UUID", o => { (o.purchase_units[0] as any).custom_id = null; }],
    ["wrong order status", o => { o.status = "APPROVED"; }],
    ["zero units", o => { o.purchase_units = []; }],
    ["two units", o => { o.purchase_units.push(clone(o.purchase_units[0])); }],
    ["null unit", o => { (o.purchase_units as any)[0] = null; }],
    ["missing payments", o => { delete o.purchase_units[0].payments; }],
    ["null payments", o => { (o.purchase_units[0] as any).payments = null; }],
    ["zero captures", o => { o.purchase_units[0].payments!.captures = []; }],
    ["two captures", o => { o.purchase_units[0].payments!.captures.push(clone(o.purchase_units[0].payments!.captures[0])); }],
    ["null capture", o => { (o.purchase_units[0].payments!.captures as any)[0] = null; }],
    ["unsafe capture ID", o => { o.purchase_units[0].payments!.captures[0].id = "../../private"; }],
    ["wrong capture amount", o => { o.purchase_units[0].payments!.captures[0].amount.value = "0.01"; }],
    ["wrong capture currency", o => { o.purchase_units[0].payments!.captures[0].amount.currency_code = "EUR"; }],
    ["missing capture amount", o => { delete (o.purchase_units[0].payments!.captures[0] as any).amount; }],
    ["wrong capture UUID", o => { o.purchase_units[0].payments!.captures[0].custom_id = randomUUID(); }],
    ["pending capture", o => { o.purchase_units[0].payments!.captures[0].status = "PENDING"; }],
    ["nonfinal capture", o => { o.purchase_units[0].payments!.captures[0].final_capture = false; }],
    ["missing final flag", o => { delete (o.purchase_units[0].payments!.captures[0] as any).final_capture; }],
    ["authorizations", o => { o.purchase_units[0].payments!.authorizations = [{}]; }],
  ];
  it.each(badCompact)("does not recover compact %s with a GET", async (_label, corrupt) => {
    const s = setup(), { auth } = await approved(s);
    s.mutate((o, _method, url) => {
      if (!url.endsWith("/capture")) return;
      omit(o, "unit custom ID"); corrupt(o);
    });
    await expect(s.service.capture(auth)).rejects.toMatchObject({ code: "payment_binding_rejected" });
    expect(s.gets()).toHaveLength(1); expect(s.calls.at(-1)?.url).toMatch(/\/capture$/);
    expect(s.store.record.state).toBe("blocked"); expect(s.store.record.verifiedPayment).toBeUndefined();
    expect(s.store.record.outbox).toBeUndefined(); expect(s.log).not.toHaveBeenCalled(); expect(s.captures()).toHaveLength(1);
  });
  const badGet: [string, (o: ProviderOrder) => void][] = [
    ["compact GET", o => omit(o, "all")],
    ["wrong order ID", o => { o.id = "ORDER999"; }],
    ["wrong UUID", o => { o.purchase_units[0].custom_id = randomUUID(); }],
    ["wrong total", o => { o.purchase_units[0].amount.value = "0.01"; }],
    ["wrong currency", o => { o.purchase_units[0].amount.currency_code = "EUR"; }],
    ["wrong intent", o => { o.intent = "AUTHORIZE"; }],
    ["noncompleted order", o => { o.status = "APPROVED"; }],
    ["two units", o => { o.purchase_units.push(clone(o.purchase_units[0])); }],
    ["two captures", o => { o.purchase_units[0].payments!.captures.push(clone(o.purchase_units[0].payments!.captures[0])); }],
    ["different capture ID", o => { o.purchase_units[0].payments!.captures[0].id = "CAPTURE999"; }],
    ["nonfinal capture", o => { o.purchase_units[0].payments!.captures[0].final_capture = false; }],
    ["pending capture", o => { o.purchase_units[0].payments!.captures[0].status = "PENDING"; }],
    ["wrong capture amount", o => { o.purchase_units[0].payments!.captures[0].amount.value = "0.01"; }],
    ["wrong capture currency", o => { o.purchase_units[0].payments!.captures[0].amount.currency_code = "EUR"; }],
    ["wrong capture UUID", o => { o.purchase_units[0].payments!.captures[0].custom_id = randomUUID(); }],
  ];
  it.each(badGet)("requires strict reconciliation proof, rejects %s", async (_label, corrupt) => {
    const s = setup(), { auth } = await approved(s); s.compactCapture();
    s.mutate((o, method) => { if (method === "GET" && o.status === "COMPLETED") corrupt(o); });
    await expect(s.service.capture(auth)).rejects.toMatchObject({ code: "payment_binding_rejected" });
    expect(s.gets()).toHaveLength(2); expect(s.captures()).toHaveLength(1); expect(s.store.record.state).toBe("blocked");
    expect(s.store.record.verifiedPayment).toBeUndefined(); expect(s.store.record.outbox).toBeUndefined(); expect(s.log).not.toHaveBeenCalled();
  });
  it.each(["throw", "hang"] as const)("leaves compact capture uncertain when reconciliation is unavailable: %s", async failure => {
    const s = setup(), { auth } = await approved(s); s.compactCapture(); s.unavailableReconciliation(failure);
    await expect(s.service.capture(auth)).rejects.toMatchObject({ code: "provider_unavailable" });
    const requestId = s.store.record.captureRequestId;
    expect(s.store.record.state).toBe("capture_uncertain"); expect(s.store.record.verifiedPayment).toBeUndefined();
    expect(s.store.record.outbox).toBeUndefined(); expect(s.log).not.toHaveBeenCalled(); expect(s.gets()).toHaveLength(2);
    await expect(s.service.capture(auth)).rejects.toMatchObject({ code: "provider_unavailable" });
    expect(s.captures()).toHaveLength(1); expect(s.creates()).toHaveLength(1); expect(s.store.record.captureRequestId).toBe(requestId);
    s.unavailableReconciliation();
    expect((await createTirzepatideLpPaymentService(s.deps).capture(auth)).status).toBe("COMPLETED");
    expect(s.captures()).toHaveLength(1); expect(s.creates()).toHaveLength(1);
  });
  it("confirms compact order COMPLETED/capture DECLINED as the exact decline without a paid event or replay", async () => {
    const s = setup(), { auth } = await approved(s); s.compactCapture(); s.declinedCapture();
    s.deps.onVerified = vi.fn(() => ({ event: "mmd_lp.order_paid" }));
    await expect(s.service.capture(auth)).rejects.toMatchObject({ code: "declined",
      message: "Your card was declined. Please check the details or try a different card." });
    expect(s.gets()).toHaveLength(2); expect(s.store.record.state).toBe("declined");
    expect(s.store.record.verifiedPayment).toBeUndefined(); expect(s.store.record.outbox).toBeUndefined();
    expect(s.deps.onVerified).not.toHaveBeenCalled(); expect(s.log).not.toHaveBeenCalled();
    await expect(s.service.capture(auth)).rejects.toMatchObject({ code: "declined" }); expect(s.captures()).toHaveLength(1);
  });
  it("does not treat a malformed compact declined capture as a confirmed decline", async () => {
    const s = setup(), { auth } = await approved(s); s.compactCapture(); s.declinedCapture();
    s.mutate((o, _method, url) => { if (url.endsWith("/capture")) o.purchase_units[0].payments!.captures[0].amount.currency_code = "EUR"; });
    await expect(s.service.capture(auth)).rejects.toMatchObject({ code: "payment_binding_rejected" });
    expect(s.gets()).toHaveLength(1); expect(s.store.record.state).toBe("blocked"); expect(s.log).not.toHaveBeenCalled();
  });
  it("cannot verify payment when GET contradicts the compact declined capture", async () => {
    const s = setup(), { auth } = await approved(s); s.compactCapture(); s.declinedCapture();
    s.mutate((o, method) => { if (method === "GET" && o.status === "COMPLETED") o.purchase_units[0].payments!.captures[0].status = "COMPLETED"; });
    await expect(s.service.capture(auth)).rejects.toMatchObject({ code: "payment_binding_rejected" });
    expect(s.store.record.state).toBe("blocked"); expect(s.store.record.verifiedPayment).toBeUndefined();
    expect(s.store.record.outbox).toBeUndefined(); expect(s.log).not.toHaveBeenCalled();
  });
});

describe("durable uncertainty, idempotency window and privacy", () => {
  it("lost create ACK replays only the same create key with the original immutable quote", async () => {
    const s = setup(), raw = input(); s.loseCreate();
    await expect(s.service.create(raw)).rejects.toMatchObject({ code: "provider_unavailable" });
    const firstRecord = clone(s.store.record); expect(firstRecord.state).toBe("create_uncertain");
    s.loseCreate(false); s.deps.quoteShipping = async () => ({ shippingCents: 1234 });
    const created = await createTirzepatideLpPaymentService(s.deps).create(raw);
    expect(created.paymentToken).toBe(firstRecord.paymentToken); expect(created.amount).toBe("156.25");
    expect(s.creates()).toHaveLength(2); expect(new Set(s.creates().map(c => c.headers.get("PayPal-Request-Id"))).size).toBe(1);
    expect(s.store.record.snapshot).toEqual(firstRecord.snapshot); expect(s.store.record.createAttempts).toBe(2);
  });
  it("does not recreate an uncertain order outside the six-hour window", async () => {
    const s = setup(), raw = input(); s.loseCreate();
    await expect(s.service.create(raw)).rejects.toMatchObject({ code: "provider_unavailable" }); s.advance(TIRZEPATIDE_LP_IDEMPOTENCY_MS);
    await expect(s.service.create(raw)).rejects.toMatchObject({ code: "idempotency_expired" }); expect(s.creates()).toHaveLength(1);
  });
  it("lost capture ACK reconciles completed payment immediately without retrying the POST", async () => {
    const s = setup(), { auth } = await approved(s); s.loseCapture();
    expect((await s.service.capture(auth)).status).toBe("COMPLETED"); expect(s.captures()).toHaveLength(1);
    expect(s.calls.at(-1)?.method).toBe("GET");
  });
  it("real bounded timeout covers a hanging capture and reconciles provider completion", async () => {
    const s = setup(), { auth } = await approved(s); s.hangCapture();
    expect((await s.service.capture(auth)).status).toBe("COMPLETED"); expect(s.captures()).toHaveLength(1);
  });
  it("uncertain capture replays the same key only after a fresh GET within six hours", async () => {
    const s = setup(), { auth } = await approved(s); s.loseCapture(true, false);
    expect((await s.service.capture(auth)).status).toBe("PENDING"); expect(s.store.record.state).toBe("capture_uncertain");
    const firstAt = s.store.record.firstCaptureAttemptAt; s.loseCapture(false, true); s.advance(1000);
    expect((await createTirzepatideLpPaymentService(s.deps).capture(auth)).status).toBe("COMPLETED");
    expect(new Set(s.captures().map(c => c.headers.get("PayPal-Request-Id"))).size).toBe(1);
    expect(s.store.record.firstCaptureAttemptAt).toBe(firstAt); expect(s.store.record.captureAttempts).toBe(2);
    const secondIndex = s.calls.findLastIndex(c => c.url.endsWith("/capture")); expect(s.calls[secondIndex - 1].method).toBe("GET");
  });
  it.each([TIRZEPATIDE_LP_IDEMPOTENCY_MS, -1])("uncertain capture is never replayed outside the safe window (%s)", async elapsed => {
    const s = setup(), { auth } = await approved(s); s.loseCapture(true, false);
    expect((await s.service.capture(auth)).status).toBe("PENDING"); s.advance(elapsed);
    await expect(s.service.capture(auth)).rejects.toMatchObject({ code: "idempotency_expired" }); expect(s.captures()).toHaveLength(1);
  });
  it("outside six hours, completed reconciliation still verifies without a new charge", async () => {
    const s = setup(), { auth } = await approved(s); s.loseCapture(true, false); await s.service.capture(auth);
    s.advance(TIRZEPATIDE_LP_IDEMPOTENCY_MS + 1); s.complete();
    expect((await s.service.capture(auth)).status).toBe("COMPLETED"); expect(s.captures()).toHaveLength(1);
  });
  it("failed reconciliation after capture uncertainty does not authorize another POST", async () => {
    const s = setup(), { auth } = await approved(s); s.loseCapture(true, false); await s.service.capture(auth); s.offline();
    await expect(s.service.capture(auth)).rejects.toMatchObject({ code: "provider_unavailable" }); expect(s.captures()).toHaveLength(1); expect(s.store.record.state).toBe("capture_uncertain");
  });
  it("provider payloads, URLs, receipts and logs contain neither cards nor health/contact data", async () => {
    const s = setup(), { raw, created, auth } = await approved(s), result = await s.service.capture(auth);
    const provider = JSON.stringify(s.calls.map(c => ({ url: c.url, body: c.body })));
    const publicAndLogs = JSON.stringify({ created, result, logs: s.log.mock.calls });
    for (const privateValue of [raw.snapshot.first_name, raw.snapshot.email, raw.snapshot.answers.note, raw.snapshot.shipping_state, "MOCK SECRET", "PRIVATE CARD"]) {
      expect(provider).not.toContain(privateValue); expect(publicAndLogs).not.toContain(privateValue);
    }
    expect(provider).not.toMatch(/card_number|payment_source|cvv|shipping_address|items|return_url|cancel_url/);
    expect(s.creates()[0].body.purchase_units[0].custom_id).not.toBe(raw.clientCheckoutUUID);
    s.offline(); const other = setup(); other.offline();
    try { await other.service.create(input()); throw new Error("expected rejection"); }
    catch (error) { expect(error).toBeInstanceOf(TirzepatideLpPaymentError); expect(String(error)).not.toContain("PRIVATE"); expect((error as Error).cause).toBeUndefined(); }
    expect(other.log).not.toHaveBeenCalled();
  });
  it("rejects unbounded provider timeout overrides", () => {
    const s = setup();
    for (const providerTimeoutMs of [0, -1, 4001, Infinity, 1.5]) expect(() => createTirzepatideLpPaymentService({ ...s.deps, providerTimeoutMs })).toThrow(TirzepatideLpPaymentError);
  });
});
