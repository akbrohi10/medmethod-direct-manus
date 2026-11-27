import {
  createCipheriv,
  createDecipheriv,
  createHmac,
  randomBytes,
} from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  createTirzepatideLpDelivery,
  type TirzepatideLpDeliveryDependencies,
  type TirzepatideLpDeliveryStore,
} from "./tirzepatideLpDelivery";
import type { TirzepatideLpLockedRecord } from "./tirzepatideLpPayment";
import type {
  TirzepatideLpDeliveryRecord,
  TirzepatideLpOrderRecord,
} from "./tirzepatideLpRecords";

const START = 1_800_000_000_000;
const DAY = 86_400_000;
const MAX = Number.MAX_SAFE_INTEGER;
const ID = "e9859808-d503-46e0-9c04-e430134dc042";
const ORDER = "1de5857e-7417-40d8-9816-c86b34f52c11";
const clone = <T>(v: T): T => structuredClone(v);
const queued = (
  at = START,
  payload?: Record<string, unknown>
): TirzepatideLpDeliveryRecord => ({
  status: "pending",
  attempts: 0,
  nextAttemptAt: at,
  httpStatus: 0,
  ...(payload ? { payload } : {}),
});
function fixture(): TirzepatideLpOrderRecord {
  return {
    clientCheckoutUUID: ID,
    internalOrderUUID: ORDER,
    fingerprint: "MOCK FINGERPRINT",
    paymentToken: randomBytes(32).toString("base64url"),
    plan: "monthly",
    medicationCents: 14900,
    shippingCents: 500,
    totalCents: 15400,
    mode: "live",
    is_test: false,
    demo_mode: false,
    createdAt: START - 1000,
    createRequestId: "MOCK CREATE",
    captureRequestId: "MOCK CAPTURE",
    createAttempts: 1,
    captureAttempts: 1,
    firstCreateAttemptAt: START - 1000,
    state: "verified",
    verifiedPayment: {
      provider: "paypal",
      status: "COMPLETED",
      internalOrderUUID: ORDER,
      paypalOrderId: "ORDER123",
      captureId: "CAPTURE123",
      currency: "USD",
      amount: "154.00",
      shipping_fee: "5.00",
      mode: "live",
      is_test: false,
      verifiedAt: START,
    },
    publicOrigin: "https://clinic.example.invalid",
    snapshot: {
      first_name: "PRIVATE FIRST",
      last_name: "PRIVATE LAST",
      email: "private@example.invalid",
      phone: "+15555550123",
      state: "Virginia",
      date_of_birth: "1990-01-01",
      biological_sex: "Male",
      primary_goal: "Sustainable Weight Loss",
      pregnancy_breastfeeding: "",
      height_feet: 5,
      height_inches: 8,
      weight_lbs: 180,
      goal_weight_lbs: 150,
      medical_conditions: [],
      recent_upcoming_surgery: "No",
      surgery_details: "PRIVATE HEALTH",
      prior_glp1_use: "Never Taken",
      medication_choice: "Tirzepatide",
      plan: "monthly",
      shipping_address_line1: "PRIVATE ADDRESS",
      shipping_address_line2: "",
      shipping_city: "PRIVATE CITY",
      shipping_state: "Virginia",
      shipping_zip: "12345",
    },
    outbox: {
      eventId: ORDER,
      state: "pending",
      createdAt: START,
      payload: {
        event: "mmd_lp.order_paid",
        order_id: ORDER,
        health: "PRIVATE HEALTH",
        is_test: false,
      },
    },
    nextSweepAt: START,
  };
}
/** TEST ONLY: in-memory authenticated encryption and independent durable saves. No DB/files/network. */
class FakeEncryptedStore implements TirzepatideLpDeliveryStore {
  readonly ciphertexts = new Map<string, Buffer>();
  readonly queues = new Map<string, Promise<unknown>>();
  readonly saves: TirzepatideLpOrderRecord[] = [];
  readonly key = randomBytes(32);
  failSave?: (r: TirzepatideLpOrderRecord) => boolean;
  hashCapability = vi.fn((token: string) =>
    createHmac("sha256", this.key).update(token).digest("hex")
  );
  constructor(r = fixture()) {
    this.persist(r);
  }
  private persist(r: TirzepatideLpOrderRecord) {
    const iv = randomBytes(12),
      cipher = createCipheriv("aes-256-gcm", this.key, iv);
    const encrypted = Buffer.concat([
      cipher.update(JSON.stringify(r)),
      cipher.final(),
    ]);
    this.ciphertexts.set(
      r.clientCheckoutUUID,
      Buffer.concat([iv, cipher.getAuthTag(), encrypted])
    );
  }
  get(id = ID): TirzepatideLpOrderRecord {
    const bytes = this.ciphertexts.get(id)!;
    const decipher = createDecipheriv(
      "aes-256-gcm",
      this.key,
      bytes.subarray(0, 12)
    );
    decipher.setAuthTag(bytes.subarray(12, 28));
    return JSON.parse(
      Buffer.concat([
        decipher.update(bytes.subarray(28)),
        decipher.final(),
      ]).toString()
    );
  }
  async withRecord<U>(
    id: string,
    work: (
      locked: TirzepatideLpLockedRecord<TirzepatideLpOrderRecord>
    ) => Promise<U>
  ): Promise<U> {
    const previous = this.queues.get(id) ?? Promise.resolve();
    const next = previous
      .catch(() => undefined)
      .then(() =>
        work({
          read: async () => (this.ciphertexts.has(id) ? this.get(id) : null),
          save: async r => {
            if (this.failSave?.(r))
              throw new Error(
                "PRIVATE STORAGE ERROR https://private.invalid/secret"
              );
            this.persist(r);
            this.saves.push(clone(r));
          },
        })
      );
    this.queues.set(id, next);
    return next;
  }
  candidates = vi.fn(async (now: number, limit: number) =>
    Array.from(this.ciphertexts.keys())
      .filter(id => (this.get(id).nextSweepAt ?? 0) <= now)
      .sort(
        (a, b) =>
          (this.get(a).nextSweepAt ?? 0) - (this.get(b).nextSweepAt ?? 0)
      )
      .slice(0, limit)
  );
  async update(work: (r: TirzepatideLpOrderRecord) => void, id = ID) {
    await this.withRecord(id, async locked => {
      const r = (await locked.read())!;
      work(r);
      await locked.save(r);
    });
  }
}
function setup(r = fixture()) {
  let time = START;
  const store = new FakeEncryptedStore(r);
  const http = vi.fn<typeof globalThis.fetch>(
    async () => new Response(null, { status: 204 })
  );
  const keragonUrl = vi.fn(
    () => "https://keragon.example.invalid/PRIVATE_SECRET"
  );
  const ghlUrl = vi.fn(() => "https://ghl.example.invalid/PRIVATE_SECRET");
  const preparePaidPayload = vi.fn(
    (record: TirzepatideLpOrderRecord): Record<string, unknown> => ({
      event: "mmd_lp.order_paid",
      order_id: record.internalOrderUUID,
      amount: record.verifiedPayment!.amount,
      is_test: false,
    })
  );
  const prepareMedicalPayload = vi.fn(
    async (
      record: TirzepatideLpOrderRecord
    ): Promise<Record<string, unknown>> => {
      record.documents = {
        pdf: "https://private.example.invalid/PRIVATE_DOCUMENT",
      };
      return {
        event: "mmd_lp.medical_file_completed",
        order_id: record.internalOrderUUID,
        note: "PRIVATE MEDICAL",
        ...record.documents,
      };
    }
  );
  const deps: TirzepatideLpDeliveryDependencies = {
    store,
    fetch: http,
    keragonUrl,
    ghlUrl,
    preparePaidPayload,
    prepareMedicalPayload,
    now: () => time,
  };
  return {
    store,
    http,
    keragonUrl,
    ghlUrl,
    preparePaidPayload,
    prepareMedicalPayload,
    deps,
    service: createTirzepatideLpDelivery(deps),
    advance: (ms: number) => {
      time += ms;
    },
    now: () => time,
  };
}
function body(s: ReturnType<typeof setup>, i = 0) {
  return JSON.parse(String(s.http.mock.calls[i][1]?.body));
}
function headers(s: ReturnType<typeof setup>, i = 0) {
  return new Headers(s.http.mock.calls[i][1]?.headers);
}
async function flush() {
  for (let i = 0; i < 100; i++) await Promise.resolve();
}
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("Tirzepatide LP durable Keragon delivery", () => {
  it("is a pure factory and a missing record is a no-op", async () => {
    const s = setup();
    expect(s.keragonUrl).not.toHaveBeenCalled();
    expect(s.ghlUrl).not.toHaveBeenCalled();
    expect(s.preparePaidPayload).not.toHaveBeenCalled();
    expect(s.prepareMedicalPayload).not.toHaveBeenCalled();
    expect(s.http).not.toHaveBeenCalled();
    expect(s.store.saves).toHaveLength(0);
    await s.service.process("MISSING");
    expect(s.http).not.toHaveBeenCalled();
  });
  it("saves a processing lease before POST and sends exactly the seeded payload with a stable non-PHI key", async () => {
    const s = setup(),
      payload = clone(s.store.get().outbox!.payload);
    s.http.mockImplementation(async (_url, init) => {
      const d = s.store.get().deliveries!.paid!;
      expect(d).toMatchObject({
        status: "processing",
        attempts: 1,
        leaseExpiresAt: START + 60_000,
      });
      expect(init?.redirect).toBe("error");
      expect(init?.method).toBe("POST");
      expect(init?.signal).toBeInstanceOf(AbortSignal);
      return new Response("PRIVATE BODY", { status: 201 });
    });
    await s.service.process(ID);
    expect(body(s)).toEqual(payload);
    expect(Object.fromEntries(headers(s).entries())).toEqual({
      "content-type": "application/json",
      "idempotency-key": `${ORDER}:mmd_lp.order_paid`,
    });
    expect(s.store.get().deliveries!.paid).toMatchObject({
      status: "sent",
      attempts: 1,
      httpStatus: 201,
      nextAttemptAt: MAX,
    });
    expect(s.store.get().deliveries!.paid!.payload).toBeUndefined();
    expect(s.store.get().outbox!.payload).toBeUndefined();
    expect(s.store.get().nextSweepAt).toBe(START + DAY);
    await s.service.process(ID);
    await s.service.resendFailed(ID);
    expect(s.http).toHaveBeenCalledTimes(1);
    expect(s.preparePaidPayload).not.toHaveBeenCalled();
    expect(
      s.store.ciphertexts.get(ID)!.includes(Buffer.from("PRIVATE HEALTH"))
    ).toBe(false);
  });
  it("recovers a failed paid preparation with a synchronous mapper and commits its payload before POST", async () => {
    const r = fixture();
    delete r.outbox!.payload;
    r.outbox!.state = "preparation_failed";
    const payment = clone(r.verifiedPayment),
      outbox = clone(r.outbox),
      s = setup(r);
    s.http.mockImplementation(async (_url, init) => {
      const latest = s.store.get(),
        payload = JSON.parse(String(init?.body));
      expect(latest.deliveries!.paid).toMatchObject({
        status: "processing",
        attempts: 1,
        payload,
      });
      expect(latest.outbox).toEqual({ ...outbox, state: "pending", payload });
      expect(latest.verifiedPayment).toEqual(payment);
      return new Response(null, { status: 204 });
    });
    await s.service.process(ID);
    expect(s.preparePaidPayload).toHaveBeenCalledTimes(1);
    expect(body(s)).toEqual({
      event: "mmd_lp.order_paid",
      order_id: ORDER,
      amount: "154.00",
      is_test: false,
    });
    expect(s.store.get().verifiedPayment).toEqual(payment);
    expect(s.store.get().state).toBe("verified");
    expect(s.store.get().outbox).toEqual({ ...outbox, state: "pending" });
    expect(s.store.get().deliveries!.paid).toMatchObject({
      status: "sent",
      attempts: 1,
      httpStatus: 204,
    });
    expect(s.store.get().deliveries!.paid!.payload).toBeUndefined();
    await s.service.process(ID);
    await s.service.resendFailed(ID);
    expect(s.preparePaidPayload).toHaveBeenCalledTimes(1);
    expect(s.http).toHaveBeenCalledTimes(1);
  });
  it("allows completion during paid preparation and merges only payload without replaying a concurrent medical success", async () => {
    const r = fixture();
    delete r.outbox!.payload;
    r.outbox!.state = "preparation_failed";
    const payment = clone(r.verifiedPayment),
      s = setup(r);
    let release!: (p: Record<string, unknown>) => void;
    let detached!: TirzepatideLpOrderRecord;
    const prepare = vi.fn(async (record: TirzepatideLpOrderRecord) => {
      detached = record;
      return new Promise<Record<string, unknown>>(resolve => {
        release = resolve;
      });
    });
    s.deps.preparePaidPayload = prepare;
    const work = s.service.process(ID);
    await flush();
    expect(prepare).toHaveBeenCalledTimes(1);
    expect(s.store.get().deliveries!.paid!.status).toBe("processing");
    expect(s.http).not.toHaveBeenCalled();
    const duplicate = createTirzepatideLpDelivery(s.deps).process(ID);
    let completed = false;
    const patient = s.store.update(record => {
      record.completedAt = START + 9;
      record.medical = { concurrent: "PRIVATE NEW ANSWERS" };
      record.documents = { concurrent: "PRIVATE CONCURRENT DOCUMENT" };
      record.deliveries!.medical = {
        ...queued(START, { concurrent: "PRIVATE MEDICAL PAYLOAD" }),
        status: "sent",
        attempts: 1,
        httpStatus: 204,
        nextAttemptAt: MAX,
      };
      completed = true;
    });
    await flush();
    expect(completed).toBe(true);
    await Promise.all([duplicate, patient]);
    const medicalDelivery = clone(s.store.get().deliveries!.medical);
    detached.verifiedPayment!.amount = "0.00";
    detached.completedAt = START + 100;
    detached.medical = { detached: true };
    detached.documents = { detached: "PRIVATE DO NOT MERGE" };
    release({ event: "mmd_lp.order_paid", order_id: ORDER });
    await work;
    const latest = s.store.get();
    expect(latest.verifiedPayment).toEqual(payment);
    expect(latest.completedAt).toBe(START + 9);
    expect(latest.medical).toEqual({ concurrent: "PRIVATE NEW ANSWERS" });
    expect(latest.documents).toEqual({
      concurrent: "PRIVATE CONCURRENT DOCUMENT",
    });
    expect(latest.deliveries!.medical).toEqual(medicalDelivery);
    expect(latest.deliveries!.paid!.status).toBe("sent");
    expect(s.prepareMedicalPayload).not.toHaveBeenCalled();
    expect(prepare).toHaveBeenCalledTimes(1);
    expect(s.http).toHaveBeenCalledTimes(1);
  });
  it("discards a late paid preparation after a newer lease completes successfully", async () => {
    const r = fixture();
    delete r.outbox!.payload;
    r.outbox!.state = "preparation_failed";
    const s = setup(r);
    let release!: (p: Record<string, unknown>) => void;
    s.deps.preparePaidPayload = vi
      .fn<
        (record: TirzepatideLpOrderRecord) => Promise<Record<string, unknown>>
      >()
      .mockImplementationOnce(
        () =>
          new Promise(resolve => {
            release = resolve;
          })
      )
      .mockResolvedValue({ event: "mmd_lp.order_paid", newest: true });
    const stale = s.service.process(ID);
    await flush();
    s.advance(60_000);
    await createTirzepatideLpDelivery(s.deps).process(ID);
    expect(s.http).toHaveBeenCalledTimes(1);
    expect(body(s)).toEqual({ event: "mmd_lp.order_paid", newest: true });
    expect(s.store.get().deliveries!.paid).toMatchObject({
      status: "sent",
      attempts: 2,
      httpStatus: 204,
    });
    release({ event: "mmd_lp.order_paid", stale: true });
    await stale;
    expect(s.http).toHaveBeenCalledTimes(1);
    expect(s.store.get().deliveries!.paid).toMatchObject({
      status: "sent",
      attempts: 2,
      httpStatus: 204,
    });
    expect(s.store.get().deliveries!.paid!.payload).toBeUndefined();
    expect(s.store.get().outbox!.payload).toBeUndefined();
  });
  it("bounds a stalled paid mapper at ten seconds and ignores late detached mutations/results", async () => {
    vi.useFakeTimers();
    const r = fixture();
    delete r.outbox!.payload;
    r.outbox!.state = "preparation_failed";
    const s = setup(r);
    let release!: (p: Record<string, unknown>) => void;
    let detached!: TirzepatideLpOrderRecord;
    s.deps.preparePaidPayload = async record => {
      detached = record;
      return new Promise(resolve => {
        release = resolve;
      });
    };
    const work = s.service.process(ID);
    await flush();
    await vi.advanceTimersByTimeAsync(9_999);
    expect(s.store.get().deliveries!.paid!.status).toBe("processing");
    await vi.advanceTimersByTimeAsync(1);
    await work;
    expect(s.store.get().deliveries!.paid).toMatchObject({
      status: "pending",
      attempts: 1,
      httpStatus: 0,
      nextAttemptAt: START + 60_000,
    });
    detached.verifiedPayment!.amount = "0.00";
    detached.documents = { late: "PRIVATE LATE DOCUMENT" };
    release({ event: "mmd_lp.order_paid", late: true });
    await flush();
    expect(s.store.get().verifiedPayment).toEqual(r.verifiedPayment);
    expect(s.store.get().documents).toBeUndefined();
    expect(s.store.get().deliveries!.paid!.payload).toBeUndefined();
    expect(s.store.get().outbox).toEqual(r.outbox);
    expect(s.http).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
  });
  it("never seeds or prepares a paid event without a verified outbox", async () => {
    const r = fixture();
    delete r.outbox;
    const s = setup(r);
    await s.service.process(ID);
    expect(s.preparePaidPayload).not.toHaveBeenCalled();
    expect(s.http).not.toHaveBeenCalled();
    expect(s.store.get().deliveries!.paid).toBeUndefined();
  });
  it.each(["missing callback", "rejected preparation"] as const)(
    "flags missing paid payload after four attempts and queues a recoverable admin resend (%s)",
    async failure => {
      const r = fixture();
      delete r.outbox!.payload;
      r.outbox!.state = "preparation_failed";
      const payment = clone(r.verifiedPayment),
        s = setup(r),
        log = vi.spyOn(console, "error").mockImplementation(() => {}),
        prepare = vi.fn(async (): Promise<Record<string, unknown>> => {
          throw new Error("PRIVATE MAPPING SECRET https://private.invalid");
        });
      s.deps.preparePaidPayload =
        failure === "missing callback" ? undefined : prepare;
      for (const [i, delay] of [60_000, 120_000, 240_000].entries()) {
        await s.service.process(ID);
        expect(s.store.get().deliveries!.paid).toMatchObject({
          status: "pending",
          attempts: i + 1,
          nextAttemptAt: s.now() + delay,
          httpStatus: 0,
        });
        await s.service.process(ID);
        expect(log).not.toHaveBeenCalled();
        s.advance(delay);
      }
      await s.service.process(ID);
      await s.service.process(ID);
      expect(prepare).toHaveBeenCalledTimes(
        failure === "missing callback" ? 0 : 4
      );
      expect(s.http).not.toHaveBeenCalled();
      expect(s.keragonUrl).not.toHaveBeenCalled();
      expect(s.store.get().deliveries!.paid).toMatchObject({
        status: "failed",
        attempts: 4,
        httpStatus: 0,
        nextAttemptAt: MAX,
      });
      expect(s.store.get().keragonFailed).toBe(true);
      expect(s.store.get().outbox!.state).toBe("preparation_failed");
      expect(log.mock.calls).toEqual([[{ status_code: 0, order_id: ORDER }]]);
      await s.service.resendFailed(ID);
      expect(s.http).not.toHaveBeenCalled();
      expect(s.store.get().deliveries!.paid).toMatchObject({
        status: "pending",
        attempts: 0,
        nextAttemptAt: s.now(),
        httpStatus: 0,
      });
      expect(s.store.get().nextSweepAt).toBe(s.now());
      expect(s.store.get().keragonFailed).toBe(false);
      s.deps.preparePaidPayload = s.preparePaidPayload;
      expect(await s.service.sweep()).toEqual({ processed: 1 });
      expect(s.http).toHaveBeenCalledTimes(1);
      expect(s.preparePaidPayload).toHaveBeenCalledTimes(1);
      expect(s.store.get().deliveries!.paid!.status).toBe("sent");
      expect(s.store.get().verifiedPayment).toEqual(payment);
      expect(log).toHaveBeenCalledTimes(1);
    }
  );
  it("retains a prepared paid payload across transport retry without repeating preparation", async () => {
    const r = fixture();
    delete r.outbox!.payload;
    r.outbox!.state = "preparation_failed";
    const s = setup(r);
    s.http.mockResolvedValueOnce(new Response(null, { status: 503 }));
    await s.service.process(ID);
    expect(s.store.get().deliveries!.paid!.payload).toEqual(body(s));
    expect(s.store.get().outbox!.payload).toEqual(body(s));
    s.advance(60_000);
    await s.service.process(ID);
    expect(s.preparePaidPayload).toHaveBeenCalledTimes(1);
    expect(s.http).toHaveBeenCalledTimes(2);
    expect(body(s, 1)).toEqual(body(s));
    expect(headers(s, 1).get("Idempotency-Key")).toBe(
      headers(s).get("Idempotency-Key")
    );
    expect(s.store.get().deliveries!.paid!.payload).toBeUndefined();
    expect(s.store.get().outbox!.payload).toBeUndefined();
  });
  it("rejects a non-JSON prepared paid payload without POST or corrupting payment/outbox", async () => {
    const r = fixture();
    delete r.outbox!.payload;
    r.outbox!.state = "preparation_failed";
    const s = setup(r),
      circular: Record<string, unknown> = {};
    circular.self = circular;
    s.preparePaidPayload.mockReturnValue(circular);
    await s.service.process(ID);
    expect(s.http).not.toHaveBeenCalled();
    expect(s.store.get().deliveries!.paid).toMatchObject({
      status: "pending",
      attempts: 1,
      httpStatus: 0,
    });
    expect(s.store.get().deliveries!.paid!.payload).toBeUndefined();
    expect(s.store.get().outbox).toEqual(r.outbox);
    expect(s.store.get().verifiedPayment).toEqual(r.verifiedPayment);
  });
  it.each([
    (r: TirzepatideLpOrderRecord) => {
      (r as any).mode = "sandbox";
    },
    (r: TirzepatideLpOrderRecord) => {
      (r as any).is_test = true;
    },
    (r: TirzepatideLpOrderRecord) => {
      (r as any).demo_mode = true;
    },
    (r: TirzepatideLpOrderRecord) => {
      r.verifiedPayment!.mode = "sandbox";
    },
    (r: TirzepatideLpOrderRecord) => {
      r.verifiedPayment!.is_test = true;
    },
    (r: TirzepatideLpOrderRecord) => {
      r.verifiedPayment!.status = "PENDING" as any;
    },
    (r: TirzepatideLpOrderRecord) => {
      delete r.verifiedPayment;
    },
    (r: TirzepatideLpOrderRecord) => {
      r.state = "capture_uncertain";
    },
    (r: TirzepatideLpOrderRecord) => {
      r.state = "create_uncertain";
    },
  ])(
    "skips all test/sandbox/unverified states before any closure, generator or network work (%#)",
    async mutate => {
      const r = fixture();
      r.completedAt = START;
      r.medical = { note: "PRIVATE" };
      delete r.outbox!.payload;
      r.outbox!.state = "preparation_failed";
      mutate(r);
      const s = setup(r);
      s.advance(2 * DAY);
      await s.service.process(ID);
      await s.service.resendFailed(ID);
      expect(s.http).not.toHaveBeenCalled();
      expect(s.keragonUrl).not.toHaveBeenCalled();
      expect(s.ghlUrl).not.toHaveBeenCalled();
      expect(s.preparePaidPayload).not.toHaveBeenCalled();
      expect(s.prepareMedicalPayload).not.toHaveBeenCalled();
      expect(s.store.hashCapability).not.toHaveBeenCalled();
      expect(s.store.get().deliveries?.paid).toBeUndefined();
    }
  );
  it("serializes concurrent/restarted workers and prevents duplicate successful events", async () => {
    const s = setup();
    let release!: (r: Response) => void;
    s.http.mockImplementationOnce(
      () =>
        new Promise(resolve => {
          release = resolve;
        })
    );
    const one = s.service.process(ID);
    await flush();
    expect(s.http).toHaveBeenCalledTimes(1);
    const two = createTirzepatideLpDelivery(s.deps).process(ID);
    await flush();
    expect(s.http).toHaveBeenCalledTimes(1);
    release(new Response(null, { status: 204 }));
    await Promise.all([one, two]);
    expect(s.http).toHaveBeenCalledTimes(1);
    expect(s.store.get().deliveries!.paid!.attempts).toBe(1);
  });
  it("allows patient completion to durably save immediately while paid Keragon fetch is stalled", async () => {
    const s = setup();
    let release!: (r: Response) => void;
    s.http.mockImplementationOnce(
      () =>
        new Promise(resolve => {
          release = resolve;
        })
    );
    const delivery = s.service.process(ID);
    await flush();
    expect(s.http).toHaveBeenCalledTimes(1);
    let completed = false;
    const patient = s.store.update(record => {
      record.completedAt = START + 5;
      record.medical = { patient: "PRIVATE NEW ANSWERS" };
      completed = true;
    });
    await flush();
    expect(completed).toBe(true);
    await patient;
    expect(s.store.get().completedAt).toBe(START + 5);
    release(new Response(null, { status: 204 }));
    await delivery;
    expect(s.store.get().medical).toEqual({ patient: "PRIVATE NEW ANSWERS" });
    expect(s.store.get().deliveries!.medical!.status).toBe("sent");
    expect(s.http).toHaveBeenCalledTimes(2);
  });
  it("allows patient writes during PDF generation and merges only prepared documents/payload", async () => {
    const r = fixture();
    r.completedAt = START;
    r.medical = { initial: true };
    delete r.outbox;
    const s = setup(r);
    let release!: (p: Record<string, unknown>) => void;
    let snapshot!: TirzepatideLpOrderRecord;
    s.prepareMedicalPayload.mockImplementation(async record => {
      snapshot = record;
      return new Promise(resolve => {
        release = resolve;
      });
    });
    const delivery = s.service.process(ID);
    await flush();
    expect(s.prepareMedicalPayload).toHaveBeenCalledTimes(1);
    let wrote = false;
    const patient = s.store.update(record => {
      record.medical = { updated: true };
      record.completedAt = START + 7;
      record.documents = { concurrent: "PRIVATE CONCURRENT" };
      wrote = true;
    });
    await flush();
    expect(wrote).toBe(true);
    await patient;
    snapshot.documents = { prepared: "PRIVATE PREPARED" };
    release({ event: "mmd_lp.medical_file_completed", prepared: true });
    await delivery;
    expect(s.store.get().medical).toEqual({ updated: true });
    expect(s.store.get().completedAt).toBe(START + 7);
    expect(s.store.get().documents).toEqual({
      concurrent: "PRIVATE CONCURRENT",
      prepared: "PRIVATE PREPARED",
    });
  });
  it("allows patient writes during medical POST and ignores a stale worker's result after lease reclaim", async () => {
    const r = fixture();
    r.completedAt = START;
    r.medical = {};
    delete r.outbox;
    r.deliveries = { medical: queued(START, { exact: "PRIVATE MEDICAL" }) };
    const s = setup(r);
    let release!: (r: Response) => void;
    s.http.mockImplementationOnce(
      () =>
        new Promise(resolve => {
          release = resolve;
        })
    );
    const old = s.service.process(ID);
    await flush();
    expect(s.http).toHaveBeenCalledTimes(1);
    let wrote = false;
    const patient = s.store.update(record => {
      record.medical = { concurrent: true };
      wrote = true;
    });
    await flush();
    expect(wrote).toBe(true);
    await patient;
    s.advance(60_000);
    s.http.mockResolvedValueOnce(new Response(null, { status: 503 }));
    await createTirzepatideLpDelivery(s.deps).process(ID);
    expect(s.store.get().deliveries!.medical).toMatchObject({
      status: "pending",
      attempts: 2,
      httpStatus: 503,
    });
    release(new Response(null, { status: 204 }));
    await old;
    expect(s.store.get().deliveries!.medical).toMatchObject({
      status: "pending",
      attempts: 2,
      httpStatus: 503,
    });
    expect(s.store.get().medical).toEqual({ concurrent: true });
    expect(headers(s, 0).get("Idempotency-Key")).toBe(
      headers(s, 1).get("Idempotency-Key")
    );
  });
  it("persists all four attempts with 60/120/240-second backoff and logs only safe terminal metadata", async () => {
    const s = setup(),
      log = vi.spyOn(console, "error").mockImplementation(() => {});
    s.http.mockResolvedValue(
      new Response("PRIVATE BODY https://private.invalid/secret", {
        status: 503,
      })
    );
    for (const [i, delay] of Array.from([60_000, 120_000, 240_000].entries())) {
      await s.service.process(ID);
      expect(s.store.get().deliveries!.paid).toMatchObject({
        status: "pending",
        attempts: i + 1,
        nextAttemptAt: s.now() + delay,
        httpStatus: 503,
      });
      await s.service.process(ID);
      expect(s.http).toHaveBeenCalledTimes(i + 1);
      expect(log).not.toHaveBeenCalled();
      s.advance(delay);
    }
    await s.service.process(ID);
    await s.service.process(ID);
    s.advance(1000);
    await s.service.process(ID);
    expect(s.http).toHaveBeenCalledTimes(4);
    expect(s.store.get().deliveries!.paid).toMatchObject({
      status: "failed",
      attempts: 4,
      nextAttemptAt: MAX,
    });
    expect(s.store.get().keragonFailed).toBe(true);
    expect(log.mock.calls).toEqual([[{ status_code: 503, order_id: ORDER }]]);
    expect(
      new Set(
        s.http.mock.calls.map(c =>
          new Headers(c[1]?.headers).get("Idempotency-Key")
        )
      ).size
    ).toBe(1);
    expect(s.store.get().deliveries!.paid!.payload).toBeDefined();
  });
  it("bounds transport that ignores AbortSignal and persists retry state without logging exception secrets", async () => {
    vi.useFakeTimers();
    const s = setup(),
      log = vi.spyOn(console, "error").mockImplementation(() => {});
    let signal: AbortSignal | undefined;
    s.http.mockImplementation(async (_url, init) => {
      signal = init?.signal as AbortSignal;
      return new Promise(() => {});
    });
    const work = s.service.process(ID);
    await flush();
    expect(s.store.get().deliveries!.paid!.status).toBe("processing");
    await vi.advanceTimersByTimeAsync(9_999);
    expect(signal!.aborted).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    await work;
    expect(signal!.aborted).toBe(true);
    expect(s.store.get().deliveries!.paid).toMatchObject({
      status: "pending",
      attempts: 1,
      httpStatus: 0,
      nextAttemptAt: START + 60_000,
    });
    expect(log).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
  });
  it("does not send when durable claim save fails", async () => {
    const s = setup();
    s.store.failSave = r => r.deliveries?.paid?.status === "processing";
    await expect(s.service.process(ID)).rejects.toThrow(
      "PRIVATE STORAGE ERROR"
    );
    expect(s.http).not.toHaveBeenCalled();
    expect(s.store.get().deliveries!.paid!.attempts).toBe(0);
  });
  it("durable claims survive enclosing callback throws and an expired lease reclaims the same key", async () => {
    const s = setup();
    s.store.failSave = r => r.deliveries?.paid?.status === "sent";
    await expect(s.service.process(ID)).rejects.toThrow();
    expect(s.store.get().deliveries!.paid).toMatchObject({
      status: "processing",
      attempts: 1,
      leaseExpiresAt: START + 60_000,
    });
    expect(s.store.get().outbox!.payload).toBeDefined();
    await createTirzepatideLpDelivery(s.deps).process(ID);
    expect(s.http).toHaveBeenCalledTimes(1);
    s.store.failSave = undefined;
    s.advance(60_000);
    await createTirzepatideLpDelivery(s.deps).process(ID);
    expect(s.http).toHaveBeenCalledTimes(2);
    expect(headers(s, 0).get("Idempotency-Key")).toBe(
      headers(s, 1).get("Idempotency-Key")
    );
    expect(s.store.get().deliveries!.paid).toMatchObject({
      status: "sent",
      attempts: 2,
    });
  });
  it("does not issue a fifth POST after a fourth-attempt crash", async () => {
    const r = fixture();
    r.deliveries = {
      paid: {
        ...queued(),
        status: "processing",
        attempts: 4,
        leaseExpiresAt: START,
        httpStatus: 0,
      },
    };
    const s = setup(r),
      log = vi.spyOn(console, "error").mockImplementation(() => {});
    await s.service.process(ID);
    await s.service.process(ID);
    expect(s.http).not.toHaveBeenCalled();
    expect(s.store.get().deliveries!.paid!.status).toBe("failed");
    expect(log).toHaveBeenCalledTimes(1);
  });
  it("uses injected medical preparation and durably saves generated documents plus exact payload before POST", async () => {
    const r = fixture();
    r.completedAt = START;
    r.medical = { answers: "PRIVATE MEDICAL" };
    const s = setup(r);
    s.http.mockImplementation(async (_url, init) => {
      const payload = JSON.parse(String(init?.body));
      if (payload.event === "mmd_lp.medical_file_completed") {
        expect(s.store.get().documents).toEqual({
          pdf: "https://private.example.invalid/PRIVATE_DOCUMENT",
        });
        expect(s.store.get().deliveries!.medical!.payload).toEqual(payload);
      }
      return new Response(null, { status: 204 });
    });
    await s.service.process(ID);
    expect(s.prepareMedicalPayload).toHaveBeenCalledTimes(1);
    expect(s.http).toHaveBeenCalledTimes(2);
    expect(headers(s, 1).get("Idempotency-Key")).toBe(
      `${ORDER}:mmd_lp.medical_file_completed`
    );
    expect(body(s, 1)).toEqual({
      event: "mmd_lp.medical_file_completed",
      order_id: ORDER,
      note: "PRIVATE MEDICAL",
      pdf: "https://private.example.invalid/PRIVATE_DOCUMENT",
    });
    expect(s.store.get().deliveries!.medical!.payload).toEqual(body(s, 1));
    expect(s.store.get().nextSweepAt).toBe(MAX);
    expect(s.ghlUrl).not.toHaveBeenCalled();
  });
  it("does not prepare/send medical until both completion timestamp and medical exist", async () => {
    const r = fixture();
    r.completedAt = START;
    const s = setup(r);
    await s.service.process(ID);
    expect(s.prepareMedicalPayload).not.toHaveBeenCalled();
    expect(s.http).toHaveBeenCalledTimes(1);
    expect(s.store.get().deliveries!.medical).toBeUndefined();
    expect(s.store.get().nextSweepAt).toBe(MAX);
  });
  it("preparation failures count as bounded attempts without POST, retain retryable state, and mask errors", async () => {
    const r = fixture();
    r.completedAt = START;
    r.medical = {};
    delete r.outbox;
    const s = setup(r),
      log = vi.spyOn(console, "error").mockImplementation(() => {});
    s.prepareMedicalPayload.mockRejectedValue(
      new Error("PRIVATE PDF SECRET https://private.invalid")
    );
    for (const delay of [60_000, 120_000, 240_000]) {
      await s.service.process(ID);
      s.advance(delay);
    }
    await s.service.process(ID);
    expect(s.prepareMedicalPayload).toHaveBeenCalledTimes(4);
    expect(s.http).not.toHaveBeenCalled();
    expect(s.store.get().deliveries!.medical).toMatchObject({
      status: "failed",
      attempts: 4,
      httpStatus: 0,
    });
    expect(log.mock.calls).toEqual([[{ status_code: 0, order_id: ORDER }]]);
  });
  it("bounds a stuck medical generator without allowing late detached mutations to corrupt durable records", async () => {
    vi.useFakeTimers();
    const r = fixture();
    r.completedAt = START;
    r.medical = {};
    delete r.outbox;
    const s = setup(r);
    let finish!: (p: Record<string, unknown>) => void;
    let detached!: TirzepatideLpOrderRecord;
    s.prepareMedicalPayload.mockImplementation(async record => {
      detached = record;
      return new Promise(resolve => {
        finish = resolve;
      });
    });
    const work = s.service.process(ID);
    await flush();
    await vi.advanceTimersByTimeAsync(10_000);
    await work;
    detached.documents = { late: "PRIVATE LATE" };
    finish({ late: "PRIVATE LATE" });
    await flush();
    expect(s.store.get().documents).toBeUndefined();
    expect(s.store.get().deliveries!.medical!.status).toBe("pending");
    expect(s.http).not.toHaveBeenCalled();
  });
  it("resets only failed paid/medical deliveries and preserves successful deliveries and stable keys", async () => {
    const r = fixture();
    r.completedAt = START;
    r.medical = {};
    r.deliveries = {
      paid: { ...queued(), status: "sent", attempts: 1 },
      medical: {
        ...queued(START, { exact: "PRIVATE RETAINED" }),
        status: "failed",
        attempts: 4,
      },
      reminder: { ...queued(), status: "failed", attempts: 4 },
    };
    r.keragonFailed = true;
    const s = setup(r);
    await s.service.resendFailed(ID);
    expect(s.http).not.toHaveBeenCalled();
    expect(s.store.get().deliveries!.medical).toMatchObject({
      status: "pending",
      attempts: 0,
      nextAttemptAt: START,
    });
    expect(s.store.get().nextSweepAt).toBe(START);
    await s.service.process(ID);
    expect(s.http).toHaveBeenCalledTimes(1);
    expect(body(s)).toEqual({ exact: "PRIVATE RETAINED" });
    expect(s.store.get().deliveries!.paid).toMatchObject({
      status: "sent",
      attempts: 1,
    });
    expect(s.store.get().deliveries!.medical).toMatchObject({
      status: "sent",
      attempts: 1,
    });
    expect(s.store.get().deliveries!.reminder).toMatchObject({
      status: "failed",
      attempts: 4,
    });
    expect(s.store.get().keragonFailed).toBe(false);
    expect(s.prepareMedicalPayload).not.toHaveBeenCalled();
    expect(
      s.store.saves.some(
        r =>
          r.deliveries!.medical!.status === "pending" &&
          r.deliveries!.medical!.attempts === 0 &&
          r.keragonFailed === false
      )
    ).toBe(true);
    await s.service.resendFailed(ID);
    expect(s.http).toHaveBeenCalledTimes(1);
  });
  it("rejects HTTP, credentialed and fragment webhook URLs without leaking them or making requests", async () => {
    for (const value of [
      "http://private.invalid/SECRET",
      "https://user:SECRET@private.invalid/",
      "https://private.invalid/#SECRET",
    ]) {
      const s = setup();
      s.deps.keragonUrl = () => value;
      await s.service.process(ID);
      expect(s.http).not.toHaveBeenCalled();
      expect(s.store.get().deliveries!.paid).toMatchObject({
        status: "pending",
        attempts: 1,
        httpStatus: 0,
      });
    }
  });
  it("does not read provider response bodies or log failed attempts/exceptions", async () => {
    const s = setup(),
      log = vi.spyOn(console, "error").mockImplementation(() => {});
    const json = vi.fn(),
      text = vi.fn();
    s.http.mockResolvedValue({ status: 302, json, text } as any);
    await s.service.process(ID);
    s.advance(60_000);
    s.http.mockRejectedValue(new Error("PRIVATE SECRET BODY URL"));
    await s.service.process(ID);
    expect(json).not.toHaveBeenCalled();
    expect(text).not.toHaveBeenCalled();
    expect(log).not.toHaveBeenCalled();
  });
});

describe("Tirzepatide LP contact-only reminder", () => {
  it("does not send an already-queued reminder before 24 hours and schedules its actual deadline", async () => {
    const r = fixture();
    r.deliveries = {
      paid: { ...queued(), status: "sent" },
      reminder: queued(),
    };
    const s = setup(r);
    await s.service.process(ID);
    expect(s.http).not.toHaveBeenCalled();
    expect(s.store.get().nextSweepAt).toBe(START + DAY);
    expect(s.store.get().deliveries!.reminder!.attempts).toBe(0);
    s.advance(DAY);
    await s.service.process(ID);
    expect(s.http).toHaveBeenCalledTimes(1);
  });
  it("schedules the earliest of retries, leases and the reminder deadline", async () => {
    const r = fixture();
    r.deliveries = {
      paid: queued(START + 2 * DAY),
      medical: {
        ...queued(),
        status: "processing",
        leaseExpiresAt: START + 3 * DAY,
      },
    };
    const s = setup(r);
    await s.service.process(ID);
    expect(s.store.get().nextSweepAt).toBe(START + DAY);
    await s.store.update(record => {
      record.deliveries!.paid!.nextAttemptAt = START + 60_000;
    });
    await s.service.process(ID);
    expect(s.store.get().nextSweepAt).toBe(START + 60_000);
  });
  it("waits 24 hours, persists a hashed random capability, and sends exactly the allowlist once even after 48 hours", async () => {
    const s = setup();
    await s.service.process(ID);
    s.advance(DAY - 1);
    await s.service.process(ID);
    expect(s.http).toHaveBeenCalledTimes(1);
    s.advance(1);
    s.http.mockImplementation(async (url, init) => {
      expect(String(url)).toBe("https://ghl.example.invalid/PRIVATE_SECRET");
      const r = s.store.get();
      expect(r.deliveries!.reminder).toMatchObject({
        status: "processing",
        attempts: 1,
      });
      expect(r.resumeTokenHash).toBe(s.store.hashCapability(r.resumeToken!));
      expect(r.resumeExpiresAt).toBe(START + 2 * DAY);
      expect(JSON.parse(String(init?.body)).resume_url).toBe(
        `${r.publicOrigin}/resume#${r.resumeToken}`
      );
      return new Response(null, { status: 204 });
    });
    await s.service.process(ID);
    const r = s.store.get(),
      reminder = body(s, 1);
    expect(reminder).toEqual({
      first_name: r.snapshot.first_name,
      last_name: r.snapshot.last_name,
      email: r.snapshot.email,
      phone: r.snapshot.phone,
      state: r.snapshot.state,
      tags: "tirz-lp-medical-pending",
      source: "tirzepatide-lp",
      submitted_at: new Date(START).toISOString(),
      resume_url: `https://clinic.example.invalid/resume#${r.resumeToken}`,
    });
    expect(r.resumeToken).toMatch(/^[A-Za-z0-9_-]{43}$/);
    const url = new URL(reminder.resume_url);
    expect(url.pathname).toBe("/resume");
    expect(url.search).toBe("");
    expect(reminder.resume_url).not.toContain(ORDER);
    expect(reminder.resume_url).not.toContain("PRIVATE");
    expect(r.deliveries!.reminder!.status).toBe("sent");
    expect(r.nextSweepAt).toBe(MAX);
    s.advance(2 * DAY);
    await s.service.process(ID);
    await s.service.sweep();
    expect(s.http).toHaveBeenCalledTimes(2);
  });
  it("never sends PHI from an arbitrary queued reminder payload and retries with the SAME unconsumed capability", async () => {
    const r = fixture();
    r.deliveries = {
      paid: { ...queued(), status: "sent" },
      reminder: queued(START, {
        health: "PRIVATE HEALTH",
        plan: "monthly",
        paid: true,
      }),
    };
    const s = setup(r);
    s.advance(DAY);
    s.http.mockResolvedValue(new Response(null, { status: 500 }));
    await s.service.process(ID);
    const token = s.store.get().resumeToken;
    expect(body(s)).not.toHaveProperty("health");
    expect(body(s)).not.toHaveProperty("plan");
    expect(body(s)).not.toHaveProperty("paid");
    s.advance(60_000);
    s.http.mockResolvedValue(new Response(null, { status: 204 }));
    await s.service.process(ID);
    expect(s.store.get().resumeToken).toBe(token);
    expect(body(s, 1).resume_url).toBe(body(s, 0).resume_url);
  });
  it("suppresses already-queued reminders before POST when medical completion exists", async () => {
    const r = fixture();
    r.completedAt = START;
    r.medical = {};
    r.deliveries = {
      paid: { ...queued(), status: "sent" },
      medical: { ...queued(), status: "sent" },
      reminder: queued(),
    };
    const s = setup(r);
    s.advance(2 * DAY);
    await s.service.process(ID);
    expect(s.http).not.toHaveBeenCalled();
    expect(s.store.get().deliveries!.reminder).toBeUndefined();
    expect(s.store.get().nextSweepAt).toBe(MAX);
  });
  it("observes medical completion queued first on the shared guard and sends no reminder", async () => {
    const r = fixture();
    r.deliveries = {
      paid: { ...queued(), status: "sent" },
      reminder: queued(),
    };
    const s = setup(r);
    s.advance(DAY);
    const completion = s.store.update(record => {
      record.completedAt = s.now();
      record.medical = {};
      record.deliveries!.medical = { ...queued(), status: "sent" };
    });
    const process = s.service.process(ID);
    await Promise.all([completion, process]);
    expect(s.http).not.toHaveBeenCalled();
    expect(s.store.get().deliveries!.reminder).toBeUndefined();
  });
  it("does not rotate or POST consumed/expired capabilities; consumption and lookup stay parent-owned", async () => {
    for (const consumed of [true, false]) {
      const r = fixture();
      r.deliveries = {
        paid: { ...queued(), status: "sent" },
        reminder: queued(),
      };
      r.resumeToken = randomBytes(32).toString("base64url");
      r.resumeExpiresAt = consumed ? START + 2 * DAY : START;
      if (consumed) r.resumeConsumedAt = START;
      const s = setup(r);
      await s.store.update(record => {
        record.resumeTokenHash = s.store.hashCapability(record.resumeToken!);
      });
      s.advance(DAY);
      const token = s.store.get().resumeToken;
      await s.service.process(ID);
      expect(s.http).not.toHaveBeenCalled();
      expect(s.store.get().resumeToken).toBe(token);
      expect(s.store.get().resumeConsumedAt).toBe(consumed ? START : undefined);
    }
  });
  it.each([
    undefined,
    "http://private.invalid",
    "https://private.invalid/health?name=PRIVATE",
    "https://user:SECRET@private.invalid",
    "https://private.invalid#health",
  ])("refuses unvalidated/non-origin resume bases (%s)", async origin => {
    const r = fixture();
    r.publicOrigin = origin;
    r.deliveries = { paid: { ...queued(), status: "sent" } };
    const s = setup(r);
    s.advance(DAY);
    await s.service.process(ID);
    expect(s.http).not.toHaveBeenCalled();
    expect(s.store.get().resumeToken).toBeUndefined();
    expect(s.store.get().deliveries!.reminder).toMatchObject({
      status: "pending",
      attempts: 1,
    });
  });
  it("keeps keragonFailed false for terminal GHL failure and never admin-resends that reminder", async () => {
    const r = fixture();
    r.deliveries = { paid: { ...queued(), status: "sent" } };
    const s = setup(r);
    s.advance(DAY);
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    s.http.mockRejectedValue(new Error("PRIVATE GHL URL SECRET"));
    for (const delay of [60_000, 120_000, 240_000]) {
      await s.service.process(ID);
      s.advance(delay);
    }
    await s.service.process(ID);
    await s.service.resendFailed(ID);
    expect(s.http).toHaveBeenCalledTimes(4);
    expect(s.store.get().keragonFailed).toBe(false);
    expect(s.store.get().nextSweepAt).toBe(MAX);
    expect(log.mock.calls).toEqual([[{ status_code: 0, order_id: ORDER }]]);
  });
});

describe("Tirzepatide LP bounded sweep", () => {
  it("queries at most five due records and returns the completed process count", async () => {
    const s = setup();
    expect(await s.service.sweep()).toEqual({ processed: 1 });
    expect(s.store.candidates).toHaveBeenCalledWith(START, 5);
    expect(s.http).toHaveBeenCalledTimes(1);
    expect(await s.service.sweep()).toEqual({ processed: 0 });
  });
  it("isolates failed saves, leaves durable due state and does not log storage details", async () => {
    const s = setup(),
      log = vi.spyOn(console, "error").mockImplementation(() => {});
    s.store.failSave = () => true;
    expect(await s.service.sweep()).toEqual({ processed: 0 });
    expect(s.http).not.toHaveBeenCalled();
    expect(s.store.get().nextSweepAt).toBe(START);
    expect(log).not.toHaveBeenCalled();
  });
});
