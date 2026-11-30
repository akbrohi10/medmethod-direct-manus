import type {
  TirzepatideLpApi,
  TirzepatideLpInitializeDependencies,
} from "./tirzepatide-lp-transport";
import type { TirzepatideLpReceipt } from "../server/tirzepatideLpPayment";

/** Consumed once by the entrypoint; the capability never enters this wrapper. */
export type TirzepatideLpDemoEntry = Readonly<{
  requested: boolean;
  token: string | null;
}>;

export type TirzepatideLpDemoInfo = Readonly<{
  enabled: true;
  mode: "sandbox";
  /** UTC Unix milliseconds. */
  expires_at: number;
  checkout: "paypal_sandbox" | "simulated";
}>;

export interface TirzepatideLpDemoApi extends TirzepatideLpApi {
  getDemoInfo(): Promise<TirzepatideLpDemoInfo | null>;
}

export interface TirzepatideLpDemoTransportDependencies {
  requested: boolean;
  /** The entrypoint privately supplies authorization to its existing RPC client. */
  rpcDemoInfo(): Promise<TirzepatideLpDemoInfo>;
  createNormal(): TirzepatideLpApi;
  /** Existing REAL PayPal transport, with its explicit demoMode forced true. */
  createSandbox(): TirzepatideLpApi;
  /** Explicitly approved fast walkthrough; implementation stays outside this wrapper. */
  createSimulated(info: TirzepatideLpDemoInfo): TirzepatideLpApi;
  now?(): number;
  log?(message: string): void;
}

export const TIRZEPATIDE_LP_DEMO_AUTHORIZATION_MESSAGE =
  "Demo authorization is invalid or expired.";
export const TIRZEPATIDE_LP_DEMO_SIMULATION_MESSAGE =
  "Simulated checkout is not enabled. An approved simulation factory is required.";
const RESTORE_MESSAGE =
  "Patient restore and resume are unavailable in demo mode.";
const RECEIPT_MESSAGE = "A valid Sandbox demo receipt is required.";
const LOG_PAID = "[demo] would send Keragon/Cerbo mmd_lp.order_paid";
const LOG_COMPLETED =
  "[demo] would send Keragon/Cerbo mmd_lp.medical_file_completed";
const LOG_REMINDER = "[demo] would send GHL contact-only reminder";
const LOG_NOTIFICATION = "[demo] would send Spruce notification";
const UUID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const PROVIDER_ID = /^[A-Z0-9]{6,64}$/;
const MONEY = /^(?:0|[1-9]\d*)\.\d{2}$/;

/** Ignore inherited properties/accessors rather than reading untrusted getters. */
function own(value: unknown, key: string): unknown {
  if (!value || typeof value !== "object") return undefined;
  try {
    return Object.getOwnPropertyDescriptor(value, key)?.value;
  } catch {
    return undefined;
  }
}

type DemoReceipt = Readonly<
  TirzepatideLpReceipt & {
    simulated?: true;
    payment_verified?: false;
  }
>;

function receiptCopy(
  value: unknown,
  checkout: TirzepatideLpDemoInfo["checkout"]
): DemoReceipt | null {
  const internalOrderUUID = own(value, "internalOrderUUID");
  const paypalOrderId = own(value, "paypalOrderId");
  const captureId = own(value, "captureId");
  const amount = own(value, "amount");
  const shipping_fee = own(value, "shipping_fee");
  if (
    own(value, "status") !== "COMPLETED" ||
    own(value, "mode") !== "sandbox" ||
    own(value, "is_test") !== true ||
    typeof internalOrderUUID !== "string" ||
    !UUID.test(internalOrderUUID) ||
    typeof paypalOrderId !== "string" ||
    !PROVIDER_ID.test(paypalOrderId) ||
    typeof amount !== "string" ||
    !MONEY.test(amount) ||
    typeof shipping_fee !== "string" ||
    !MONEY.test(shipping_fee)
  )
    return null;
  if (checkout === "simulated") {
    if (
      own(value, "simulated") !== true ||
      own(value, "payment_verified") !== false ||
      paypalOrderId !== "DEMONOPAYMENT" ||
      captureId !== null
    )
      return null;
  } else if (
    typeof captureId !== "string" ||
    !PROVIDER_ID.test(captureId) ||
    own(value, "simulated") === true ||
    own(value, "payment_verified") === false
  ) {
    return null;
  }
  // Copy only factory/core facts. Simulated completion is NEVER provider verification.
  return Object.freeze({
    internalOrderUUID,
    paypalOrderId,
    captureId: captureId as string | null,
    amount,
    shipping_fee,
    mode: "sandbox",
    is_test: true,
    status: "COMPLETED",
    ...(checkout === "simulated"
      ? { simulated: true as const, payment_verified: false as const }
      : {}),
  });
}

export function createTirzepatideLpDemoTransport({
  requested,
  rpcDemoInfo,
  createNormal,
  createSandbox,
  createSimulated,
  now = Date.now,
  log = message => console.info(message),
}: TirzepatideLpDemoTransportDependencies): Readonly<TirzepatideLpDemoApi> {
  let base: TirzepatideLpApi | undefined;
  const normal = () => (base ??= createNormal());

  // No authorization RPC, cloning, diagnostics or callback changes in normal mode.
  if (!requested) {
    return Object.freeze({
      quote: input => normal().quote(input),
      initialize: input => normal().initialize(input),
      init: input => normal().init(input),
      submit: input => normal().submit(input),
      complete: input => normal().complete(input),
      restore: input => normal().restore(input),
      resume: input => normal().resume(input),
      getReceipt: () => normal().getReceipt(),
      getDemoInfo: () => Promise.resolve(null),
    } satisfies TirzepatideLpDemoApi);
  }

  let authorization: Promise<TirzepatideLpDemoInfo> | undefined;
  let info: TirzepatideLpDemoInfo | undefined;
  let verifiedReceipt: DemoReceipt | null = null;
  const logged = new Set<string>();
  const authorizationError = () =>
    new Error(TIRZEPATIDE_LP_DEMO_AUTHORIZATION_MESSAGE);
  function future(expiresAt: number): boolean {
    try {
      const clock = now();
      return (
        Number.isSafeInteger(clock) &&
        clock > 0 &&
        Number.isSafeInteger(expiresAt) &&
        expiresAt > clock
      );
    } catch {
      return false;
    }
  }
  function gate(): Promise<TirzepatideLpDemoInfo> {
    if (!authorization) {
      // Set the single-flight record before any injected operation can run.
      authorization = Promise.resolve().then(async () => {
        let result: unknown;
        try {
          result = await rpcDemoInfo();
        } catch {
          throw authorizationError();
        }
        const expires_at = own(result, "expires_at");
        const checkout = own(result, "checkout");
        if (
          own(result, "enabled") !== true ||
          own(result, "mode") !== "sandbox" ||
          typeof expires_at !== "number" ||
          !future(expires_at) ||
          (checkout !== "paypal_sandbox" && checkout !== "simulated")
        )
          throw authorizationError();
        if (checkout === "simulated" && !createSimulated) {
          throw new Error(TIRZEPATIDE_LP_DEMO_SIMULATION_MESSAGE);
        }
        info = Object.freeze({
          enabled: true,
          mode: "sandbox",
          expires_at,
          checkout,
        });
        return info;
      });
    }
    return authorization.then(authorized => {
      // A once-authorized tab must not keep operating beyond its capability expiry.
      if (!future(authorized.expires_at)) throw authorizationError();
      return authorized;
    });
  }
  async function authorizedBase(): Promise<TirzepatideLpApi> {
    const authorized = await gate();
    base ??=
      authorized.checkout === "paypal_sandbox"
        ? createSandbox()
        : createSimulated(Object.freeze({ ...authorized }));
    return base;
  }
  function diagnostic(message: string): void {
    if (!getReceipt() || logged.has(message)) return;
    logged.add(message);
    try {
      // Diagnostic failures must never affect verification or expose raw errors.
      void Promise.resolve(log(message)).catch(() => undefined);
    } catch {
      /* Presentation only. */
    }
  }
  function getReceipt(): DemoReceipt | null {
    if (!info || !future(info.expires_at) || !base || !verifiedReceipt)
      return null;
    try {
      const current = receiptCopy(base.getReceipt(), info.checkout);
      if (
        !current ||
        current.internalOrderUUID !== verifiedReceipt.internalOrderUUID ||
        current.paypalOrderId !== verifiedReceipt.paypalOrderId ||
        current.captureId !== verifiedReceipt.captureId ||
        current.amount !== verifiedReceipt.amount ||
        current.shipping_fee !== verifiedReceipt.shipping_fee
      )
        return null;
      return current;
    } catch {
      return null;
    }
  }
  function callbacks(input?: TirzepatideLpInitializeDependencies) {
    if (!input) return undefined;
    const { getPhase1, onBusy, onError, onVerified, onPaymentAttempt } = input;
    return Object.freeze({
      containers: Object.freeze({ ...input.containers }),
      getPhase1: () => structuredClone(getPhase1()),
      onBusy,
      onError,
      onPaymentAttempt,
      onVerified(value: Readonly<TirzepatideLpReceipt>) {
        // Core verification calls the HTML paidScreen before submit resolves.
        // Capture synchronously and preserve that callback; never replace its UI.
        if (!info || !future(info.expires_at)) return;
        verifiedReceipt = receiptCopy(value, info.checkout);
        const safe = getReceipt();
        if (safe) {
          diagnostic(LOG_PAID);
          onVerified(safe);
        }
      },
    });
  }
  async function initialize(input?: TirzepatideLpInitializeDependencies) {
    const transport = await authorizedBase();
    return transport.initialize(callbacks(input));
  }

  return Object.freeze({
    initialize,
    async init(input?: TirzepatideLpInitializeDependencies) {
      const transport = await authorizedBase();
      return transport.init(callbacks(input));
    },
    async getDemoInfo() {
      return Object.freeze({ ...(await gate()) });
    },
    async quote(input) {
      const transport = await authorizedBase();
      return Object.freeze({
        ...(await transport.quote(structuredClone(input))),
      });
    },
    async submit(input?: unknown) {
      const transport = await authorizedBase();
      const result = await transport.submit(
        input === undefined ? undefined : structuredClone(input)
      );
      if (result.status === "verified") {
        // A UI/SDK success flag alone never authorizes demo completion or a log.
        try {
          verifiedReceipt = receiptCopy(transport.getReceipt(), info!.checkout);
        } catch {
          verifiedReceipt = null;
        }
        const safe = getReceipt();
        if (!safe || safe.paypalOrderId !== result.orderID) {
          verifiedReceipt = null;
          return Object.freeze({ status: "uncertain" as const });
        }
        diagnostic(LOG_PAID);
      }
      return Object.freeze({ ...result });
    },
    async complete(input: unknown) {
      const transport = await authorizedBase();
      if (!getReceipt()) throw new Error(RECEIPT_MESSAGE);
      const result = await transport.complete(structuredClone(input));
      if (result?.status !== "completed" || !getReceipt())
        throw new Error(RECEIPT_MESSAGE);
      diagnostic(LOG_COMPLETED);
      diagnostic(LOG_REMINDER);
      diagnostic(LOG_NOTIFICATION);
      return Object.freeze({ status: "completed" as const });
    },
    async restore() {
      await gate();
      throw new Error(RESTORE_MESSAGE);
    },
    async resume() {
      await gate();
      throw new Error(RESTORE_MESSAGE);
    },
    getReceipt,
  } satisfies TirzepatideLpDemoApi);
}
