import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  createTirzepatideLpDemoTransport,
  TIRZEPATIDE_LP_DEMO_AUTHORIZATION_MESSAGE,
  TIRZEPATIDE_LP_DEMO_SIMULATION_MESSAGE,
  type TirzepatideLpDemoInfo,
  type TirzepatideLpDemoTransportDependencies,
} from "../client/tirzepatide-lp-demo-transport";
import type {
  TirzepatideLpApi,
  TirzepatideLpInitializeDependencies,
} from "../client/tirzepatide-lp-transport";
import type { TirzepatideLpCardSubmitResult } from "../client/tirzepatide-lp-card-fields";
import type { TirzepatideLpReceipt } from "./tirzepatideLpPayment";

const NOW = 1_800_000_000_000;
const INFO: TirzepatideLpDemoInfo = {
  enabled: true,
  mode: "sandbox",
  expires_at: NOW + 60_000,
  checkout: "paypal_sandbox",
};
const RECEIPT: TirzepatideLpReceipt = {
  internalOrderUUID: "0d8a95a3-7a9d-43ac-9f5b-d9f31ff718ec",
  paypalOrderId: "ORDERABC123",
  captureId: "CAPTUREABC123",
  amount: "164.73",
  shipping_fee: "15.73",
  mode: "sandbox",
  is_test: true,
  status: "COMPLETED",
};
const SIMULATED_RECEIPT = {
  ...RECEIPT,
  paypalOrderId: "DEMONOPAYMENT",
  captureId: null,
  simulated: true as const,
  payment_verified: false as const,
};
const QUOTE = {
  served: true,
  state: "Texas",
  plan: "monthly" as const,
  medication_cents: 14900,
  shipping_fee: "15.73",
  total: "164.73",
};
const PAID_LOG = "[demo] would send Keragon/Cerbo mmd_lp.order_paid";
const COMPLETE_LOGS = [
  "[demo] would send Keragon/Cerbo mmd_lp.medical_file_completed",
  "[demo] would send GHL contact-only reminder",
  "[demo] would send Spruce notification",
];
function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((yes, no) => {
    resolve = yes;
    reject = no;
  });
  return { promise, resolve, reject };
}
function baseHarness() {
  let receipt: Readonly<TirzepatideLpReceipt> | null = null;
  let callbacks: TirzepatideLpInitializeDependencies | undefined;
  const initialize = vi.fn(
    async (input?: TirzepatideLpInitializeDependencies) => {
      callbacks = input;
      return { status: "ready" as const };
    }
  );
  const api = {
    quote: vi.fn(
      async (_input: Parameters<TirzepatideLpApi["quote"]>[0]) => QUOTE
    ),
    initialize,
    init: vi.fn(initialize),
    submit: vi.fn(
      async (_input?: unknown): Promise<TirzepatideLpCardSubmitResult> => ({
        status: "blocked",
        reason: "not-ready",
      })
    ),
    complete: vi.fn(async (_input: unknown) => ({
      status: "completed" as const,
    })),
    restore: vi.fn(
      async (_input: string) =>
        ({
          phase1: { first_name: "Private" },
          auth: { paymentToken: "private" },
          status: "paid",
        }) as unknown as Awaited<ReturnType<TirzepatideLpApi["restore"]>>
    ),
    resume: vi.fn(
      async (_input: string) =>
        ({
          phase1: { first_name: "Private" },
          auth: { paymentToken: "private" },
          status: "paid",
        }) as unknown as Awaited<ReturnType<TirzepatideLpApi["resume"]>>
    ),
    getReceipt: vi.fn(() => receipt),
    getDemoInfo: vi.fn(async () => null),
  };
  return {
    api: api satisfies TirzepatideLpApi,
    setReceipt(value: Readonly<TirzepatideLpReceipt> | null) {
      receipt = value;
    },
    get callbacks() {
      return callbacks;
    },
  };
}
function harness(
  overrides: Partial<TirzepatideLpDemoTransportDependencies> = {}
) {
  const normal = baseHarness();
  const sandbox = baseHarness();
  const simulated = baseHarness();
  const rpcDemoInfo = vi.fn(async () => INFO);
  const createNormal = vi.fn(() => normal.api);
  const createSandbox = vi.fn(() => sandbox.api);
  const createSimulated = vi.fn(
    (_info: TirzepatideLpDemoInfo) => simulated.api
  );
  const log = vi.fn();
  const api = createTirzepatideLpDemoTransport({
    requested: true,
    rpcDemoInfo,
    createNormal,
    createSandbox,
    createSimulated,
    now: () => NOW,
    log,
    ...overrides,
  });
  return {
    api,
    normal,
    sandbox,
    simulated,
    rpcDemoInfo,
    createNormal,
    createSandbox,
    createSimulated,
    log,
  };
}
function dependencies() {
  return {
    containers: { number: "#number", expiry: "#expiry", cvc: "#cvc" },
    getPhase1: vi.fn(() => ({
      email: "private@example.test",
      conditions: ["private"],
    })),
    onBusy: vi.fn(),
    onError: vi.fn(),
    onVerified: vi.fn(),
  };
}
function completeSubmit(h: ReturnType<typeof baseHarness>, value = RECEIPT) {
  h.api.submit.mockImplementation(async () => {
    h.setReceipt(value);
    return { status: "verified", orderID: value.paypalOrderId };
  });
}
function expectNoBaseCalls(h: ReturnType<typeof harness>) {
  expect(h.createNormal).not.toHaveBeenCalled();
  expect(h.createSandbox).not.toHaveBeenCalled();
  expect(h.createSimulated).not.toHaveBeenCalled();
  for (const base of [h.normal, h.sandbox, h.simulated]) {
    for (const fn of Object.values(base.api)) expect(fn).not.toHaveBeenCalled();
  }
  expect(h.log).not.toHaveBeenCalled();
}
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("tirzepatide LP demo authorization wrapper", () => {
  it("is completely dormant at creation and getDemoInfo does not create a base", async () => {
    const h = harness();
    expect(Object.isFrozen(h.api)).toBe(true);
    expect(h.api.getReceipt()).toBeNull();
    expectNoBaseCalls(h);
    expect(h.rpcDemoInfo).not.toHaveBeenCalled();
    expect(await h.api.getDemoInfo()).toEqual(INFO);
    expectNoBaseCalls(h);
  });

  it("normal mode is a lazy singleton with untouched arguments, callbacks, results and receipt", async () => {
    const h = harness({ requested: false });
    expect(await h.api.getDemoInfo()).toBeNull();
    expectNoBaseCalls(h);
    const deps = dependencies();
    const phase = { email: "private@example.test", nested: ["private"] };
    const medical = { private_notes: "health" };
    const quoteInput = { state: "Texas", plan: "monthly" as const };
    expect(await h.api.quote(quoteInput)).toBe(QUOTE);
    await h.api.initialize(deps);
    await h.api.init(deps);
    const submitted = { status: "error" as const };
    h.normal.api.submit.mockResolvedValue(submitted);
    expect(await h.api.submit(phase)).toBe(submitted);
    await h.api.complete(medical);
    await h.api.restore("private-restore");
    await h.api.resume("private-resume");
    h.normal.setReceipt(RECEIPT);
    expect(h.api.getReceipt()).toBe(RECEIPT);
    expect(h.normal.api.quote.mock.calls[0][0]).toBe(quoteInput);
    expect(h.normal.api.initialize.mock.calls[0][0]).toBe(deps);
    expect(h.normal.api.init.mock.calls[0][0]).toBe(deps);
    expect(h.normal.api.submit.mock.calls[0][0]).toBe(phase);
    expect(h.normal.api.complete.mock.calls[0][0]).toBe(medical);
    expect(h.normal.api.restore).toHaveBeenCalledWith("private-restore");
    expect(h.normal.api.resume).toHaveBeenCalledWith("private-resume");
    expect(h.createNormal).toHaveBeenCalledOnce();
    expect(h.createSandbox).not.toHaveBeenCalled();
    expect(h.createSimulated).not.toHaveBeenCalled();
    expect(h.rpcDemoInfo).not.toHaveBeenCalled();
    expect(h.log).not.toHaveBeenCalled();
  });

  it.each([
    null,
    undefined,
    false,
    {},
    { ...INFO, enabled: false },
    { ...INFO, enabled: "true" },
    { ...INFO, mode: "live" },
    { ...INFO, checkout: "unknown" },
    { ...INFO, expires_at: NOW },
    { ...INFO, expires_at: NOW - 1 },
    { ...INFO, expires_at: Infinity },
    { ...INFO, expires_at: NaN },
    { ...INFO, expires_at: "1800000060000" },
    { ...INFO, expires_at: NOW + 0.5 },
  ])(
    "fails closed for invalid demo info %# before every other operation",
    async invalid => {
      const h = harness({
        rpcDemoInfo: async () => invalid as unknown as TirzepatideLpDemoInfo,
      });
      const deps = dependencies();
      const work = [
        h.api.getDemoInfo(),
        h.api.quote({ state: "Texas", plan: "monthly" }),
        h.api.initialize(deps),
        h.api.init(deps),
        h.api.submit({ email: "private" }),
        h.api.complete({ private_notes: "health" }),
        h.api.restore("private"),
        h.api.resume("private"),
      ];
      for (const outcome of await Promise.allSettled(work)) {
        expect(outcome.status).toBe("rejected");
        if (outcome.status === "rejected")
          expect(outcome.reason.message).toBe(
            TIRZEPATIDE_LP_DEMO_AUTHORIZATION_MESSAGE
          );
      }
      expect(h.api.getReceipt()).toBeNull();
      expect(deps.getPhase1).not.toHaveBeenCalled();
      expect(deps.onBusy).not.toHaveBeenCalled();
      expect(deps.onError).not.toHaveBeenCalled();
      expect(deps.onVerified).not.toHaveBeenCalled();
      expectNoBaseCalls(h);
    }
  );

  it("sanitizes RPC failures, retains rejection and never falls back to normal", async () => {
    const rpc = vi.fn(async () => {
      throw new Error("private secret health provider body");
    });
    const h = harness({ rpcDemoInfo: rpc });
    for (let attempt = 0; attempt < 2; attempt++) {
      await expect(h.api.getDemoInfo()).rejects.toThrow(
        TIRZEPATIDE_LP_DEMO_AUTHORIZATION_MESSAGE
      );
      await expect(h.api.submit({ private: "details" })).rejects.toThrow(
        TIRZEPATIDE_LP_DEMO_AUTHORIZATION_MESSAGE
      );
    }
    expect(rpc).toHaveBeenCalledOnce();
    expectNoBaseCalls(h);
  });

  it("does not invoke info accessors or pass surplus response fields into the factory", async () => {
    const getter = vi.fn(() => true);
    const bad = { ...INFO };
    Object.defineProperty(bad, "enabled", { get: getter });
    const h = harness({ rpcDemoInfo: async () => bad });
    await expect(h.api.getDemoInfo()).rejects.toThrow(
      TIRZEPATIDE_LP_DEMO_AUTHORIZATION_MESSAGE
    );
    expect(getter).not.toHaveBeenCalled();
    expectNoBaseCalls(h);
    const good = harness({
      rpcDemoInfo: async () => ({
        ...INFO,
        checkout: "simulated",
        secret: "private",
      }),
    });
    const info = await good.api.getDemoInfo();
    expect(Object.isFrozen(info)).toBe(true);
    expect(info).toEqual({ ...INFO, checkout: "simulated" });
    await good.api.quote({ state: "Texas", plan: "monthly" });
    expect(good.createSimulated).toHaveBeenCalledWith({
      ...INFO,
      checkout: "simulated",
    });
    expect(Object.isFrozen(good.createSimulated.mock.calls[0][0])).toBe(true);
  });

  it("single-flights the authorization gate across every async method with no early base calls", async () => {
    const pending = deferred<TirzepatideLpDemoInfo>();
    const rpc = vi.fn(() => pending.promise);
    const h = harness({ rpcDemoInfo: rpc });
    const deps = dependencies();
    const work = [
      h.api.getDemoInfo(),
      h.api.quote({ state: "Texas", plan: "monthly" }),
      h.api.initialize(deps),
      h.api.init(deps),
      h.api.submit({ private: "values" }),
      h.api.complete({ private: "health" }),
      h.api.restore("private"),
      h.api.resume("private"),
    ];
    const settled = Promise.allSettled(work);
    await Promise.resolve();
    expect(rpc).toHaveBeenCalledOnce();
    expectNoBaseCalls(h);
    expect(h.api.getReceipt()).toBeNull();
    pending.resolve(INFO);
    await settled;
    expect(h.createSandbox).toHaveBeenCalledOnce();
    expect(h.createNormal).not.toHaveBeenCalled();
    expect(h.createSimulated).not.toHaveBeenCalled();
    expect(h.sandbox.api.restore).not.toHaveBeenCalled();
    expect(h.sandbox.api.resume).not.toHaveBeenCalled();
    expect(h.sandbox.api.complete).not.toHaveBeenCalled();
    expect(h.log).not.toHaveBeenCalled();
  });

  it("rejects a missing approved simulation factory rather than creating PayPal or normal", async () => {
    const h = harness({
      rpcDemoInfo: async () => ({ ...INFO, checkout: "simulated" }),
      createSimulated: undefined,
    });
    await expect(h.api.getDemoInfo()).rejects.toThrow(
      TIRZEPATIDE_LP_DEMO_SIMULATION_MESSAGE
    );
    await expect(h.api.submit()).rejects.toThrow(
      TIRZEPATIDE_LP_DEMO_SIMULATION_MESSAGE
    );
    expectNoBaseCalls(h);
  });

  it("routes a simulated walkthrough only to the approved factory without SDK/base side effects", async () => {
    const h = harness({
      rpcDemoInfo: async () => ({ ...INFO, checkout: "simulated" }),
    });
    const info = await h.api.getDemoInfo();
    expect(info?.checkout).toBe("simulated");
    await h.api.initialize(dependencies());
    await h.api.quote({ state: "Texas", plan: "monthly" });
    expect(h.createSimulated).toHaveBeenCalledOnce();
    expect(h.createSandbox).not.toHaveBeenCalled();
    expect(h.createNormal).not.toHaveBeenCalled();
    expect(h.log).not.toHaveBeenCalled();
  });

  it.each(["restore", "resume"] as const)(
    "blocks %s even after authorization without constructing a transport",
    async method => {
      const h = harness();
      await expect(h.api[method]("private-patient-record")).rejects.toThrow(
        "Patient restore and resume are unavailable in demo mode."
      );
      expect(h.rpcDemoInfo).toHaveBeenCalledOnce();
      expectNoBaseCalls(h);
    }
  );

  it("clones demo delegation and snapshots selectors without replacing the paid callback", async () => {
    const h = harness();
    const deps = dependencies();
    await h.api.init(deps);
    const delegated = h.sandbox.callbacks!;
    expect(delegated).not.toBe(deps);
    expect(delegated.containers).not.toBe(deps.containers);
    expect(Object.isFrozen(delegated.containers)).toBe(true);
    deps.containers.number = "#mutated";
    expect(delegated.containers.number).toBe("#number");
    const form = { email: "private@example.test", conditions: ["private"] };
    deps.getPhase1.mockReturnValue(form);
    const read = delegated.getPhase1();
    expect(read).toEqual(form);
    expect(read).not.toBe(form);
    expect((read as typeof form).conditions).not.toBe(form.conditions);
    const phase = { private: { email: "private@example.test" } };
    await h.api.submit(phase);
    expect(h.sandbox.api.submit.mock.calls[0][0]).toEqual(phase);
    expect(h.sandbox.api.submit.mock.calls[0][0]).not.toBe(phase);
    const quoteInput = { state: "Texas", plan: "monthly" as const };
    const quote = await h.api.quote(quoteInput);
    expect(h.sandbox.api.quote.mock.calls[0][0]).not.toBe(quoteInput);
    expect(quote).not.toBe(QUOTE);
    expect(Object.isFrozen(quote)).toBe(true);
    completeSubmit(h.sandbox);
    await h.api.submit(phase);
    const medical = { private: { notes: ["health"] } };
    h.sandbox.api.complete.mockImplementation(async value => {
      (value as typeof medical).private.notes.push("delegate mutation");
      return { status: "completed" };
    });
    await h.api.complete(medical);
    expect(h.sandbox.api.complete.mock.calls[0][0]).not.toBe(medical);
    expect(medical.private.notes).toEqual(["health"]);
  });

  it("captures receipt synchronously for HTML onVerified, preserves callback and logs once across callback/submit", async () => {
    const h = harness();
    const deps = dependencies();
    deps.onVerified.mockImplementation(receipt => {
      expect(receipt).toEqual(RECEIPT);
      expect(h.api.getReceipt()).toEqual(RECEIPT);
    });
    await h.api.initialize(deps);
    h.sandbox.api.submit.mockImplementation(async () => {
      h.sandbox.setReceipt(RECEIPT);
      h.sandbox.callbacks!.onVerified(RECEIPT);
      return { status: "verified", orderID: RECEIPT.paypalOrderId };
    });
    expect(await h.api.submit({ email: "private" })).toEqual({
      status: "verified",
      orderID: RECEIPT.paypalOrderId,
    });
    expect(deps.onVerified).toHaveBeenCalledOnce();
    expect(deps.onVerified.mock.calls[0][0]).not.toBe(RECEIPT);
    expect(Object.isFrozen(deps.onVerified.mock.calls[0][0])).toBe(true);
    expect(h.log.mock.calls).toEqual([[PAID_LOG]]);
    await h.api.submit({ email: "private" });
    await h.api.complete({ health: "private" });
    await h.api.complete({ health: "private" });
    expect(h.log.mock.calls).toEqual(
      [PAID_LOG, ...COMPLETE_LOGS].map(message => [message])
    );
  });

  it("supports core's secure-frame verified callback without any wrapper submit", async () => {
    const h = harness();
    const deps = dependencies();
    await h.api.initialize(deps);
    h.sandbox.setReceipt(RECEIPT);
    h.sandbox.callbacks!.onVerified(RECEIPT);
    expect(deps.onVerified).toHaveBeenCalledOnce();
    expect(h.api.getReceipt()).toEqual(RECEIPT);
    expect(h.log.mock.calls).toEqual([[PAID_LOG]]);
  });

  it.each([
    null,
    { ...RECEIPT, status: "PENDING", captureId: null },
    { ...RECEIPT, mode: "live" },
    { ...RECEIPT, is_test: false },
    { ...RECEIPT, is_test: "true" },
    { ...RECEIPT, captureId: null },
    { ...RECEIPT, captureId: "invalid id" },
    { ...RECEIPT, amount: "NaN" },
    { ...RECEIPT, simulated: true },
    { ...RECEIPT, payment_verified: false },
    SIMULATED_RECEIPT,
  ])(
    "never trusts a verified flag with invalid/nonprovider Sandbox receipt %#",
    async invalid => {
      const h = harness();
      h.sandbox.api.submit.mockImplementation(async () => {
        h.sandbox.setReceipt(invalid as TirzepatideLpReceipt | null);
        return { status: "verified", orderID: RECEIPT.paypalOrderId };
      });
      expect(await h.api.submit()).toEqual({ status: "uncertain" });
      expect(h.api.getReceipt()).toBeNull();
      await expect(h.api.complete({ private: "health" })).rejects.toThrow();
      expect(h.sandbox.api.complete).not.toHaveBeenCalled();
      expect(h.log).not.toHaveBeenCalled();
    }
  );

  it.each([
    { ...SIMULATED_RECEIPT, simulated: undefined },
    { ...SIMULATED_RECEIPT, simulated: false },
    { ...SIMULATED_RECEIPT, payment_verified: undefined },
    { ...SIMULATED_RECEIPT, payment_verified: true },
    { ...SIMULATED_RECEIPT, mode: "live" },
    { ...SIMULATED_RECEIPT, is_test: false },
    { ...SIMULATED_RECEIPT, captureId: "CAPTUREABC123" },
    { ...SIMULATED_RECEIPT, status: "PENDING" },
    { ...SIMULATED_RECEIPT, paypalOrderId: "OTHERORDER123" },
    RECEIPT,
  ])(
    "rejects simulated receipt lacking explicit nonpayment evidence %#",
    async invalid => {
      const h = harness({
        rpcDemoInfo: async () => ({ ...INFO, checkout: "simulated" }),
      });
      h.simulated.api.submit.mockImplementation(async () => {
        h.simulated.setReceipt(invalid as TirzepatideLpReceipt);
        return { status: "verified", orderID: invalid.paypalOrderId };
      });
      expect(await h.api.submit()).toEqual({ status: "uncertain" });
      expect(h.api.getReceipt()).toBeNull();
      expect(h.log).not.toHaveBeenCalled();
    }
  );

  it("copies explicit simulated nonpayment facts, preserves UI callback and emits only static diagnostics once", async () => {
    const h = harness({
      rpcDemoInfo: async () => ({ ...INFO, checkout: "simulated" }),
    });
    const deps = dependencies();
    await h.api.init(deps);
    h.simulated.api.submit.mockImplementation(async () => {
      h.simulated.setReceipt({
        ...SIMULATED_RECEIPT,
        secret: "private",
      } as TirzepatideLpReceipt);
      h.simulated.callbacks!.onVerified(SIMULATED_RECEIPT);
      return { status: "verified", orderID: "DEMONOPAYMENT" };
    });
    await h.api.submit({ email: "private@example.test" });
    await h.api.submit({ email: "private@example.test" });
    expect(deps.onVerified).toHaveBeenCalled();
    expect(h.api.getReceipt()).toEqual(SIMULATED_RECEIPT);
    expect(h.api.getReceipt()).not.toBe(SIMULATED_RECEIPT);
    expect(h.api.getReceipt()?.captureId).toBeNull();
    await h.api.complete({
      private_notes: "health",
      signature: "Private Person",
    });
    await h.api.complete({ private_notes: "health" });
    expect(h.log.mock.calls).toEqual(
      [PAID_LOG, ...COMPLETE_LOGS].map(message => [message])
    );
    expect(h.createSandbox).not.toHaveBeenCalled();
    expect(h.createNormal).not.toHaveBeenCalled();
  });

  it.each([
    { status: "declined" },
    { status: "error" },
    { status: "uncertain" },
    { status: "blocked", reason: "busy" },
    { status: "blocked", reason: "not-ready" },
  ])(
    "does not read/log receipt or mark verified after unsuccessful submit %#",
    async result => {
      const h = harness();
      h.sandbox.setReceipt(RECEIPT);
      h.sandbox.api.submit.mockResolvedValue(
        result as TirzepatideLpCardSubmitResult
      );
      expect(await h.api.submit()).toEqual(result);
      expect(h.sandbox.api.getReceipt).not.toHaveBeenCalled();
      expect(h.api.getReceipt()).toBeNull();
      expect(h.log).not.toHaveBeenCalled();
    }
  );

  it("returns null before verified submit, strips extra data, and refuses later receipt tampering", async () => {
    const h = harness();
    await h.api.getDemoInfo();
    h.sandbox.setReceipt(RECEIPT);
    await h.api.initialize();
    expect(h.api.getReceipt()).toBeNull();
    completeSubmit(h.sandbox, {
      ...RECEIPT,
      patient: { email: "private" },
    } as TirzepatideLpReceipt);
    await h.api.submit();
    const copy = h.api.getReceipt();
    expect(copy).toEqual(RECEIPT);
    expect(copy).not.toBe(RECEIPT);
    expect(Object.isFrozen(copy)).toBe(true);
    h.sandbox.setReceipt({ ...RECEIPT, amount: "0.01" });
    expect(h.api.getReceipt()).toBeNull();
    h.sandbox.api.getReceipt.mockImplementation(() => {
      throw new Error("private");
    });
    expect(h.api.getReceipt()).toBeNull();
  });

  it("rejects mismatched verified order and invalid callback before paid UI/logging", async () => {
    const h = harness();
    const deps = dependencies();
    await h.api.init(deps);
    h.sandbox.setReceipt({ ...RECEIPT, is_test: false });
    h.sandbox.callbacks!.onVerified({ ...RECEIPT, is_test: false });
    expect(deps.onVerified).not.toHaveBeenCalled();
    expect(h.log).not.toHaveBeenCalled();
    h.sandbox.api.submit.mockImplementation(async () => {
      h.sandbox.setReceipt(RECEIPT);
      return { status: "verified", orderID: "OTHERORDER123" };
    });
    expect(await h.api.submit()).toEqual({ status: "uncertain" });
    expect(h.api.getReceipt()).toBeNull();
    expect(h.log).not.toHaveBeenCalled();
  });

  it("logs neither unsuccessful completion nor provider errors, and ignores diagnostic failures", async () => {
    const h = harness();
    completeSubmit(h.sandbox);
    await h.api.submit();
    h.log.mockClear();
    h.sandbox.api.complete.mockRejectedValue(
      new Error("private medical provider body")
    );
    await expect(h.api.complete({ health: "private" })).rejects.toThrow();
    expect(h.log).not.toHaveBeenCalled();
    h.sandbox.api.complete.mockResolvedValue({
      status: "pending",
    } as unknown as { status: "completed" });
    await expect(h.api.complete({ health: "private" })).rejects.toThrow();
    expect(h.log).not.toHaveBeenCalled();
    const badLog = vi.fn(() => {
      throw new Error("private logger body");
    });
    const safe = harness({ log: badLog });
    completeSubmit(safe.sandbox);
    await expect(safe.api.submit()).resolves.toEqual({
      status: "verified",
      orderID: RECEIPT.paypalOrderId,
    });
    await expect(safe.api.complete({ health: "private" })).resolves.toEqual({
      status: "completed",
    });
    await safe.api.complete({ health: "private" });
    expect(badLog).toHaveBeenCalledTimes(4);
  });

  it("keeps submit de-duplication in core and never logs before pending settlement", async () => {
    const h = harness();
    const pending = deferred<TirzepatideLpCardSubmitResult>();
    h.sandbox.api.submit.mockImplementationOnce(() => pending.promise);
    h.sandbox.api.submit.mockResolvedValue({
      status: "blocked",
      reason: "busy",
    });
    const first = h.api.submit({ private: "phase1" });
    await vi.waitFor(() => expect(h.sandbox.api.submit).toHaveBeenCalledOnce());
    expect(await h.api.submit({ private: "phase1" })).toEqual({
      status: "blocked",
      reason: "busy",
    });
    expect(h.log).not.toHaveBeenCalled();
    expect(h.api.getReceipt()).toBeNull();
    h.sandbox.setReceipt(RECEIPT);
    pending.resolve({ status: "verified", orderID: RECEIPT.paypalOrderId });
    await first;
    expect(h.log.mock.calls).toEqual([[PAID_LOG]]);
  });

  it("rechecks expiry without repeating authorization or allowing further base access", async () => {
    let clock = NOW;
    const h = harness({ now: () => clock });
    completeSubmit(h.sandbox);
    await h.api.submit();
    const calls = h.sandbox.api.quote.mock.calls.length;
    h.log.mockClear();
    clock = INFO.expires_at;
    expect(h.api.getReceipt()).toBeNull();
    await expect(h.api.getDemoInfo()).rejects.toThrow(
      TIRZEPATIDE_LP_DEMO_AUTHORIZATION_MESSAGE
    );
    await expect(
      h.api.quote({ state: "Texas", plan: "monthly" })
    ).rejects.toThrow(TIRZEPATIDE_LP_DEMO_AUTHORIZATION_MESSAGE);
    await expect(h.api.complete({ private: "health" })).rejects.toThrow(
      TIRZEPATIDE_LP_DEMO_AUTHORIZATION_MESSAGE
    );
    expect(h.sandbox.api.quote).toHaveBeenCalledTimes(calls);
    expect(h.sandbox.api.complete).not.toHaveBeenCalled();
    expect(h.rpcDemoInfo).toHaveBeenCalledOnce();
    expect(h.log).not.toHaveBeenCalled();
  });

  it("has no storage, tracking, card reads, events, new network, or payload logging", async () => {
    const forbidden = vi.fn(() => {
      throw new Error("forbidden side effect");
    });
    for (const name of [
      "fetch",
      "XMLHttpRequest",
      "WebSocket",
      "EventSource",
      "fbq",
      "gtag",
      "hj",
      "dispatchEvent",
    ])
      vi.stubGlobal(name, forbidden);
    vi.stubGlobal("localStorage", { getItem: forbidden, setItem: forbidden });
    vi.stubGlobal("sessionStorage", { getItem: forbidden, setItem: forbidden });
    vi.stubGlobal("document", {
      querySelector: forbidden,
      createElement: forbidden,
    });
    vi.stubGlobal("navigator", { sendBeacon: forbidden });
    const logs = vi.spyOn(console, "info").mockImplementation(() => undefined);
    const consoleError = vi
      .spyOn(console, "error")
      .mockImplementation(() => undefined);
    const h = harness({ log: undefined });
    await h.api.initialize(dependencies());
    await h.api.quote({ state: "Texas", plan: "monthly" });
    completeSubmit(h.sandbox);
    await h.api.submit({
      email: "private@example.test",
      shipping: "private address",
    });
    await h.api.complete({
      private_notes: "sensitive health",
      signature: "Private Person",
    });
    expect(forbidden).not.toHaveBeenCalled();
    expect(consoleError).not.toHaveBeenCalled();
    expect(logs.mock.calls).toEqual(
      [PAID_LOG, ...COMPLETE_LOGS].map(message => [message])
    );
    const source = readFileSync(
      new URL("../client/tirzepatide-lp-demo-transport.ts", import.meta.url),
      "utf8"
    );
    expect(source).not.toMatch(
      /\b(?:fetch|axios|XMLHttpRequest|WebSocket|EventSource|localStorage|sessionStorage|fbq|gtag|Hotjar|querySelector|contentWindow|contentDocument|sendBeacon|dispatchEvent|addEventListener)\b/
    );
    expect(source).not.toMatch(
      /new URL|URLSearchParams|location\.|document\.|\.value\b(?!;)/
    );
    expect(source).not.toMatch(/import\s*\{[^}]*\}\s*from/);
    expect(source).not.toMatch(/payment_token|demo_token|searchParams/);
  });
});
