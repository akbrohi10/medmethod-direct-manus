import {
  createHash,
  randomBytes,
  randomUUID,
  timingSafeEqual,
} from "node:crypto";
import {
  validateTirzepatidePhase1,
  type TirzepatidePhase1,
} from "./tirzepatideLpModel";
import { validateTirzepatideMedical } from "./tirzepatideLpMedical";
import {
  Glp1ShippingUnservedError,
  quoteTirzepatideLpShipping,
  TIRZEPATIDE_LP_MEDICATION_CENTS,
  type Glp1ShippingConfig,
} from "./tirzepatideLpShipping";
// Never import the payment service at runtime: this path cannot create/reconcile/capture a payment.
import type {
  TirzepatideLpCaptureInput,
  TirzepatideLpLockedRecord,
  TirzepatideLpPaymentStore,
  TirzepatideLpReceipt,
} from "./tirzepatideLpPayment";
import type { TirzepatideLpOrderRecord } from "./tirzepatideLpRecords";

const UUID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const TOKEN = /^[A-Za-z0-9_-]{43}$/;
const MAX_BYTES = 256_000;
const MAX_NODES = 4096;
const MAX_CENTS = 999_999_999;
const NO_PAYMENT = "DEMONOPAYMENT" as const;
const NEVER_SWEEP = Number.MAX_SAFE_INTEGER;
type SimulationRecord = TirzepatideLpOrderRecord & {
  demoSimulation?: { status: "checkout_complete" | "completed" };
};

export type TirzepatideDemoSimulationDependencies = {
  /** Supply the existing private/encrypted durable store; no separate demo store is created. */
  store: TirzepatideLpPaymentStore<TirzepatideLpOrderRecord>;
  getShippingConfig?: () => Promise<Glp1ShippingConfig> | Glp1ShippingConfig;
  now?: () => number;
  uuid?: () => string;
  randomToken?: () => string;
};
export type TirzepatideDemoSimulationCheckout = {
  receipt: TirzepatideLpReceipt & {
    paypalOrderId: typeof NO_PAYMENT;
    captureId: null;
    mode: "sandbox";
    is_test: true;
    status: "COMPLETED";
    simulated: true;
    payment_verified: false;
  };
  auth: TirzepatideLpCaptureInput & { paypalOrderId: typeof NO_PAYMENT };
};
export class TirzepatideDemoSimulationError extends Error {
  constructor(
    public readonly code:
      | "invalid_input"
      | "invalid_auth"
      | "changed_input"
      | "invalid_record"
      | "shipping_unavailable"
      | "storage_unavailable"
  ) {
    super(
      "The demo simulation is unavailable. Please retry or contact the Care Team."
    );
    this.name = "TirzepatideDemoSimulationError";
  }
}
function fail(code: TirzepatideDemoSimulationError["code"]): never {
  throw new TirzepatideDemoSimulationError(code);
}

/** Reject accessors, non-JSON prototypes, cycles, sparse arrays and unbounded input before validation. */
function strictJson(value: unknown): void {
  let nodes = 0;
  const seen = new Set<object>();
  const visit = (v: unknown, depth: number): void => {
    if (++nodes > MAX_NODES || depth > 24) fail("invalid_input");
    if (typeof v === "string") {
      if (Buffer.byteLength(v) > MAX_BYTES) fail("invalid_input");
      return;
    }
    if (
      v === null ||
      typeof v === "boolean" ||
      (typeof v === "number" && Number.isFinite(v))
    )
      return;
    if (!v || typeof v !== "object" || seen.has(v)) fail("invalid_input");
    const array = Array.isArray(v);
    if (array && Object.getPrototypeOf(v) !== Array.prototype)
      fail("invalid_input");
    if (
      !array &&
      Object.getPrototypeOf(v) !== Object.prototype &&
      Object.getPrototypeOf(v) !== null
    )
      fail("invalid_input");
    const keys = Reflect.ownKeys(v);
    if (keys.length > MAX_NODES || (array && keys.length !== v.length + 1))
      fail("invalid_input");
    seen.add(v);
    for (const key of keys) {
      if (array && key === "length") continue;
      if (
        typeof key !== "string" ||
        ["__proto__", "constructor", "prototype"].includes(key) ||
        (array && (!/^(0|[1-9]\d*)$/.test(key) || Number(key) >= v.length))
      )
        fail("invalid_input");
      const descriptor = Object.getOwnPropertyDescriptor(v, key)!;
      if (!descriptor.enumerable || !Object.hasOwn(descriptor, "value"))
        fail("invalid_input");
      visit(descriptor.value, depth + 1);
    }
    seen.delete(v);
  };
  visit(value, 0);
  if (Buffer.byteLength(JSON.stringify(value)) > MAX_BYTES)
    fail("invalid_input");
}
function object(
  value: unknown,
  keys: readonly string[]
): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value))
    fail("invalid_input");
  const record = value as Record<string, unknown>;
  if (
    Object.keys(record).length !== keys.length ||
    keys.some(key => !Object.hasOwn(record, key))
  )
    fail("invalid_input");
  return record;
}
function canonical(value: unknown): string {
  if (value === null || typeof value !== "object") return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(canonical).join(",")}]`;
  const record = value as Record<string, unknown>;
  return `{${Object.keys(record)
    .sort()
    .map(key => `${JSON.stringify(key)}:${canonical(record[key])}`)
    .join(",")}}`;
}
function fingerprint(id: string, snapshot: TirzepatidePhase1): string {
  return createHash("sha256")
    .update(
      canonical({
        purpose: "tirzepatide_lp_demo_simulation_v1",
        clientCheckoutUUID: id,
        snapshot,
        plan: snapshot.plan,
        mode: "sandbox",
        is_test: true,
        demo_mode: true,
      })
    )
    .digest("hex");
}
const money = (cents: number) =>
  `${Math.floor(cents / 100)}.${String(cents % 100).padStart(2, "0")}`;
const validTime = (value: unknown): value is number =>
  typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
function safeOrigin(value: unknown): string {
  if (typeof value !== "string" || value.length > 2048) fail("invalid_input");
  try {
    const url = new URL(value);
    if (
      url.protocol !== "https:" ||
      url.username ||
      url.password ||
      url.search ||
      url.hash ||
      url.pathname !== "/" ||
      value !== url.origin
    )
      fail("invalid_input");
    return url.origin;
  } catch {
    return fail("invalid_input");
  }
}
function assertSimulation(
  record: TirzepatideLpOrderRecord | null,
  id: string
): asserts record is SimulationRecord {
  const r = record as SimulationRecord | null;
  if (
    !r ||
    r.clientCheckoutUUID !== id ||
    typeof r.internalOrderUUID !== "string" ||
    !UUID.test(r.internalOrderUUID) ||
    typeof r.paymentToken !== "string" ||
    !TOKEN.test(r.paymentToken) ||
    r.mode !== "sandbox" ||
    r.is_test !== true ||
    r.demo_mode !== true ||
    r.state !== "ready" ||
    r.paypalOrderId !== NO_PAYMENT ||
    r.createAttempts !== 0 ||
    r.captureAttempts !== 0 ||
    r.firstCaptureAttemptAt !== undefined ||
    r.nextSweepAt !== NEVER_SWEEP ||
    r.verifiedPayment !== undefined ||
    r.outbox !== undefined ||
    r.adminSample !== undefined ||
    r.deliveries !== undefined ||
    r.documents !== undefined ||
    !validTime(r.createdAt) ||
    r.firstCreateAttemptAt !== r.createdAt ||
    !["checkout_complete", "completed"].includes(r.demoSimulation?.status ?? "")
  )
    fail("invalid_record");
  try {
    strictJson(r.snapshot);
    const snapshot = validateTirzepatidePhase1(r.snapshot);
    if (
      canonical(snapshot) !== canonical(r.snapshot) ||
      r.fingerprint !== fingerprint(id, snapshot) ||
      r.plan !== snapshot.plan ||
      r.medicationCents !== TIRZEPATIDE_LP_MEDICATION_CENTS[snapshot.plan] ||
      !Number.isSafeInteger(r.shippingCents) ||
      r.shippingCents < 0 ||
      !Number.isSafeInteger(r.totalCents) ||
      r.totalCents > MAX_CENTS ||
      r.totalCents !== r.medicationCents + r.shippingCents
    )
      fail("invalid_record");
    if (r.demoSimulation?.status === "completed") {
      if (
        !validTime(r.completedAt) ||
        r.completedAt < r.createdAt ||
        !r.medical
      )
        fail("invalid_record");
      strictJson(r.medical);
      validateTirzepatideMedical(r.medical, snapshot);
    } else if (r.completedAt !== undefined || r.medical !== undefined)
      fail("invalid_record");
  } catch {
    return fail("invalid_record");
  }
}
function checkoutResult(
  record: SimulationRecord
): TirzepatideDemoSimulationCheckout {
  return {
    receipt: {
      internalOrderUUID: record.internalOrderUUID,
      paypalOrderId: NO_PAYMENT,
      captureId: null,
      amount: money(record.totalCents),
      shipping_fee: money(record.shippingCents),
      mode: "sandbox",
      is_test: true,
      status: "COMPLETED",
      simulated: true,
      payment_verified: false,
    },
    auth: {
      clientCheckoutUUID: record.clientCheckoutUUID,
      paymentToken: record.paymentToken,
      paypalOrderId: NO_PAYMENT,
    },
  };
}

/**
 * Internal, always-forced demo path. The parent MUST enforce its signed-header demo
 * authorization before calling either method; browser flags never grant access.
 * No public procedures, environment toggles, payment provider, PDF, delivery, outbox,
 * reminder, admin sample or real-payment completion/status service are used here.
 */
export function createTirzepatideDemoSimulation(
  deps: TirzepatideDemoSimulationDependencies
) {
  const clock = deps.now ?? Date.now;
  const uuid = deps.uuid ?? randomUUID;
  const token =
    deps.randomToken ?? (() => randomBytes(32).toString("base64url"));
  const shippingConfig =
    deps.getShippingConfig ??
    (async () => {
      const { getTirzepatideShippingConfig } = await import(
        "./tirzepatideLpConfiguration"
      );
      return getTirzepatideShippingConfig();
    });
  const lockedWork = async <T>(
    id: string,
    work: (
      locked: TirzepatideLpLockedRecord<TirzepatideLpOrderRecord>
    ) => Promise<T>
  ): Promise<T> => {
    try {
      return await deps.store.withRecord(id, work);
    } catch (error) {
      if (
        error instanceof TirzepatideDemoSimulationError ||
        error instanceof Glp1ShippingUnservedError
      )
        throw error;
      return fail("storage_unavailable");
    }
  };
  const newUUID = () => {
    const value = uuid();
    if (typeof value !== "string" || !UUID.test(value)) fail("invalid_record");
    return value.toLowerCase();
  };
  return {
    async checkout(
      raw: unknown,
      origin: string
    ): Promise<TirzepatideDemoSimulationCheckout> {
      let id: string;
      let snapshot: TirzepatidePhase1;
      try {
        strictJson(raw);
        const input = object(raw, ["checkout_uuid", "phase1"]);
        if (
          typeof input.checkout_uuid !== "string" ||
          !UUID.test(input.checkout_uuid)
        )
          fail("invalid_input");
        id = input.checkout_uuid.toLowerCase();
        snapshot = structuredClone(validateTirzepatidePhase1(input.phase1));
      } catch {
        return fail("invalid_input");
      }
      const publicOrigin = safeOrigin(origin);
      const inputFingerprint = fingerprint(id, snapshot);
      return lockedWork(id, async locked => {
        const existing = await locked.read();
        if (existing) {
          assertSimulation(existing, id);
          if (
            existing.fingerprint !== inputFingerprint ||
            canonical(existing.snapshot) !== canonical(snapshot)
          )
            fail("changed_input");
          return checkoutResult(existing); // Stable capability and immutable quote, even after configuration changes.
        }
        let quote: ReturnType<typeof quoteTirzepatideLpShipping>;
        try {
          quote = quoteTirzepatideLpShipping({
            state: snapshot.shipping_state,
            plan: snapshot.plan,
            config: await shippingConfig(),
          });
        } catch (error) {
          if (error instanceof Glp1ShippingUnservedError) throw error;
          return fail("shipping_unavailable");
        }
        const medicationCents = TIRZEPATIDE_LP_MEDICATION_CENTS[snapshot.plan];
        const { shippingCents, ...shipping } = quote;
        const totalCents = medicationCents + shippingCents;
        if (!Number.isSafeInteger(totalCents) || totalCents > MAX_CENTS)
          fail("shipping_unavailable");
        // Unserved/config-invalid check above MUST finish before any record/token allocation or save.
        const at = clock();
        if (!validTime(at)) fail("invalid_record");
        const paymentToken = token();
        if (typeof paymentToken !== "string" || !TOKEN.test(paymentToken))
          fail("invalid_record");
        const record: SimulationRecord = {
          internalOrderUUID: newUUID(),
          clientCheckoutUUID: id,
          fingerprint: inputFingerprint,
          paymentToken,
          snapshot,
          plan: snapshot.plan,
          medicationCents,
          shippingCents,
          totalCents,
          shipping,
          mode: "sandbox",
          is_test: true,
          demo_mode: true,
          createdAt: at,
          createRequestId: newUUID(),
          captureRequestId: newUUID(),
          firstCreateAttemptAt: at,
          state: "ready",
          paypalOrderId: NO_PAYMENT,
          createAttempts: 0,
          captureAttempts: 0,
          nextSweepAt: NEVER_SWEEP,
          publicOrigin,
          demoSimulation: { status: "checkout_complete" },
        };
        await locked.save(record);
        return checkoutResult(record);
      });
    },
    async complete(raw: unknown): Promise<{ status: "completed" }> {
      let auth: TirzepatideLpCaptureInput;
      let medical: unknown;
      try {
        strictJson(raw);
        const input = object(raw, ["auth", "medical"]);
        const fields = object(input.auth, [
          "clientCheckoutUUID",
          "paymentToken",
          "paypalOrderId",
        ]);
        if (
          typeof fields.clientCheckoutUUID !== "string" ||
          !UUID.test(fields.clientCheckoutUUID) ||
          typeof fields.paymentToken !== "string" ||
          !TOKEN.test(fields.paymentToken) ||
          fields.paypalOrderId !== NO_PAYMENT
        )
          fail("invalid_auth");
        auth = {
          clientCheckoutUUID: fields.clientCheckoutUUID.toLowerCase(),
          paymentToken: fields.paymentToken,
          paypalOrderId: NO_PAYMENT,
        };
        medical = input.medical;
      } catch {
        return fail("invalid_auth");
      }
      return lockedWork(auth.clientCheckoutUUID, async locked => {
        const record = await locked.read();
        assertSimulation(record, auth.clientCheckoutUUID);
        if (
          !timingSafeEqual(
            Buffer.from(record.paymentToken),
            Buffer.from(auth.paymentToken)
          ) ||
          record.paypalOrderId !== auth.paypalOrderId
        )
          fail("invalid_auth");
        let validated: ReturnType<typeof validateTirzepatideMedical>;
        try {
          validated = validateTirzepatideMedical(medical, record.snapshot);
        } catch {
          return fail("invalid_input");
        }
        // Validate every submission, but never replace an already saved medical file/signature.
        if (record.demoSimulation?.status === "completed")
          return { status: "completed" };
        const at = clock();
        if (!validTime(at) || at < record.createdAt) fail("invalid_record");
        const completed: SimulationRecord = {
          ...record,
          medical: validated,
          completedAt: at,
          demoSimulation: { status: "completed" },
          nextSweepAt: NEVER_SWEEP,
        };
        await locked.save(completed);
        return { status: "completed" };
      });
    },
  };
}
