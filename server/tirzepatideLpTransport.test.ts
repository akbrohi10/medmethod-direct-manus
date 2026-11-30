import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createTRPCProxyClient, httpLink } from "@trpc/client";
import superjson from "superjson";
import type { AppRouter } from "./routers";
import {
  createTirzepatideLpTransport,
  loadTirzepatideLpSdk,
  type TirzepatideLpRpc,
  type TirzepatideLpTransportDependencies,
} from "../client/tirzepatide-lp-transport";
import {
  setupTirzepatideLpCardFields,
  TIRZEPATIDE_LP_CARD_DECLINED_MESSAGE,
  TIRZEPATIDE_LP_CARD_ERROR_MESSAGE,
  TIRZEPATIDE_LP_CARD_UNAVAILABLE_MESSAGE,
  TIRZEPATIDE_LP_CARD_UNCERTAIN_MESSAGE,
  type TirzepatideLpCardFieldsSdkOptions,
} from "../client/tirzepatide-lp-card-fields";
import type { TirzepatidePhase1 } from "./tirzepatideLpModel";
import type {
  TirzepatideLpCreateResult,
  TirzepatideLpReceipt,
} from "./tirzepatideLpPayment";

const CHECKOUT = "7c7a399f-0dcc-49a5-81f3-fcc7d58ec215";
const NEXT_CHECKOUT = "078d6c5f-0b3f-4d6b-9f39-b2dc12ef8617";
const INTERNAL = "0d8a95a3-7a9d-43ac-9f5b-d9f31ff718ec";
const TOKEN = "a".repeat(43);
const CONFIG = {
  clientId: "publicClientId123456789",
  mode: "sandbox" as const,
};
const ORDER: TirzepatideLpCreateResult = {
  internalOrderUUID: INTERNAL,
  paypalOrderId: "ORDERABC123",
  paymentToken: TOKEN,
  amount: "164.73",
  shipping_fee: "15.73",
  mode: "sandbox",
  is_test: true,
};
const RECEIPT: TirzepatideLpReceipt = {
  ...ORDER,
  captureId: "CAPTUREABC123",
  status: "COMPLETED",
};
const PHASE1: TirzepatidePhase1 = {
  first_name: "Private",
  last_name: "Patient",
  email: "private@example.test",
  phone: "+15555555555",
  date_of_birth: "1990-01-01",
  state: "Texas",
  biological_sex: "Male",
  primary_goal: "Sustainable Weight Loss",
  pregnancy_breastfeeding: "",
  height_feet: 5,
  height_inches: 10,
  weight_lbs: 200,
  goal_weight_lbs: 180,
  medical_conditions: [],
  recent_upcoming_surgery: "No",
  surgery_details: "",
  prior_glp1_use: "Never Taken",
  medication_choice: "Tirzepatide",
  plan: "monthly",
  shipping_address_line1: "123 Private Street",
  shipping_address_line2: "",
  shipping_city: "Austin",
  shipping_state: "Texas",
  shipping_zip: "78701",
};
function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((yes, no) => {
    resolve = yes;
    reject = no;
  });
  return { promise, resolve, reject };
}
class Script extends EventTarget {
  src = "";
  async = false;
  remove = vi.fn(() => undefined);
}
function browserHarness(search = "") {
  const scripts: Script[] = [];
  const appendChild = vi.fn((script: Script) => {
    scripts.push(script);
    return script;
  });
  const createElement = vi.fn(() => new Script());
  const document = {
    scripts,
    head: { appendChild },
    createElement,
  } as unknown as Document;
  const browser: TirzepatideLpTransportDependencies["browser"] = {
    document,
    location: { search },
    crypto: {
      randomUUID: vi.fn(() => CHECKOUT as ReturnType<Crypto["randomUUID"]>),
    },
  };
  return { browser, scripts, appendChild, createElement };
}
function sdkHarness() {
  let callbacks!: TirzepatideLpCardFieldsSdkOptions;
  const render = vi.fn(async () => undefined);
  const fields = {
    isEligible: vi.fn(() => true),
    NumberField: vi.fn(() => ({ render })),
    ExpiryField: vi.fn(() => ({ render })),
    CVVField: vi.fn(() => ({ render })),
    submit: vi.fn(async () => {
      const orderID = await callbacks.createOrder();
      await callbacks.onApprove({ orderID });
    }),
  };
  const sdk = {
    CardFields: vi.fn((options: TirzepatideLpCardFieldsSdkOptions) => {
      callbacks = options;
      return fields;
    }),
  };
  return {
    fields,
    sdk,
    render,
    get callbacks() {
      return callbacks;
    },
  };
}
function harness(
  options: {
    search?: string;
    demoMode?: boolean;
    setupBridge?: typeof setupTirzepatideLpCardFields;
  } = {}
) {
  const b = browserHarness(options.search);
  const s = sdkHarness();
  const rpc = {
    config: { query: vi.fn(async () => CONFIG) },
    quote: {
      query: vi.fn(async () => ({
        served: true,
        state: "Texas",
        plan: "monthly" as const,
        medication_cents: 14900,
        shipping_fee: "15.73",
        total: "164.73",
      })),
    },
    createOrder: { mutate: vi.fn(async () => ORDER) },
    capture: { mutate: vi.fn(async () => RECEIPT) },
    status: { mutate: vi.fn(async () => RECEIPT) },
    retryDeclined: {
      mutate: vi.fn(async () => ({ checkout_uuid: NEXT_CHECKOUT })),
    },
    complete: { mutate: vi.fn(async () => ({ status: "completed" as const })) },
    restore: {
      mutate: vi.fn(async () => ({
        phase1: PHASE1,
        auth: {
          clientCheckoutUUID: CHECKOUT,
          paymentToken: TOKEN,
          paypalOrderId: ORDER.paypalOrderId,
        },
        status: "paid" as const,
      })),
    },
    resume: {
      mutate: vi.fn(async () => ({
        phase1: PHASE1,
        auth: {
          clientCheckoutUUID: CHECKOUT,
          paymentToken: TOKEN,
          paypalOrderId: ORDER.paypalOrderId,
        },
        status: "paid" as const,
      })),
    },
  };
  const input = structuredClone(PHASE1);
  const onBusy = vi.fn();
  const onError = vi.fn();
  const onVerified = vi.fn();
  const onPaymentAttempt = vi.fn();
  const dependencies = {
    containers: { number: "#cardNum", expiry: "#cardExp", cvc: "#cardCvc" },
    getPhase1: vi.fn(() => input),
    onBusy,
    onError,
    onVerified,
    onPaymentAttempt,
  };
  const api = createTirzepatideLpTransport({
    rpc: rpc satisfies TirzepatideLpRpc,
    browser: b.browser,
    demoMode: options.demoMode,
    ...(options.setupBridge ? { setupBridge: options.setupBridge } : {}),
  });
  async function initialize() {
    const ready = api.initialize(dependencies);
    await vi.waitFor(() => expect(b.scripts).toHaveLength(1));
    b.browser.paypal = s.sdk;
    b.scripts[0].dispatchEvent(new Event("load"));
    expect(await ready).toEqual({ status: "ready" });
  }
  return {
    ...b,
    ...s,
    rpc,
    api,
    dependencies,
    input,
    onBusy,
    onError,
    onVerified,
    onPaymentAttempt,
    initialize,
    get callbacks() {
      return s.callbacks;
    },
  };
}
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("tirzepatide standalone typed payment transport", () => {
  it("is dormant until initialized and freezes its public API", () => {
    const h = harness();
    expect(Object.isFrozen(h.api)).toBe(true);
    expect(h.onPaymentAttempt).not.toHaveBeenCalled();
    expect(h.appendChild).not.toHaveBeenCalled();
    expect(h.rpc.config.query).not.toHaveBeenCalled();
    expect(h.rpc.createOrder.mutate).not.toHaveBeenCalled();
    expect(h.api.getReceipt()).toBeNull();
  });

  it("single-flights initialization and the SDK, with only public SDK query data", async () => {
    const h = harness({ search: "?prefill=demo&state=Private", demoMode: true });
    const first = h.api.init(h.dependencies);
    const second = h.api.initialize(h.dependencies);
    expect(first).toBe(second);
    expect(h.onBusy).toHaveBeenCalledWith(true);
    expect(await h.api.submit(PHASE1)).toEqual({
      status: "blocked",
      reason: "busy",
    });
    await vi.waitFor(() => expect(h.scripts).toHaveLength(1));
    const url = new URL(h.scripts[0].src);
    expect(url.origin + url.pathname).toBe("https://www.paypal.com/sdk/js");
    expect(Object.fromEntries(url.searchParams)).toEqual({
      "client-id": CONFIG.clientId,
      components: "card-fields",
      intent: "capture",
      currency: "USD",
    });
    h.browser.paypal = h.sdk;
    h.scripts[0].dispatchEvent(new Event("load"));
    expect(await first).toEqual({ status: "ready" });
    expect(h.rpc.config.query).toHaveBeenCalledOnce();
    expect(h.rpc.config.query).toHaveBeenCalledWith({ demo_mode: true });
    expect(h.appendChild).toHaveBeenCalledOnce();
    expect(h.rpc.createOrder.mutate).not.toHaveBeenCalled();
    expect(h.render).toHaveBeenCalledTimes(3);
    expect(h.onBusy.mock.calls).toEqual([[true], [false]]);
    await h.api.initialize(h.dependencies);
    expect(h.appendChild).toHaveBeenCalledOnce();
  });

  it("normal operation requests only its server-selected config and never forces Live", async () => {
    const h = harness({ search: "?demo_mode=true&mode=live" });
    await h.initialize();
    expect(h.rpc.config.query).toHaveBeenCalledWith({ demo_mode: false });
  });

  it("blocks demo config incorrectly returning Live without loading an SDK", async () => {
    const h = harness({ search: "?prefill=demo", demoMode: true });
    h.rpc.config.query.mockResolvedValue({
      ...CONFIG,
      mode: "live",
    } as unknown as typeof CONFIG);
    expect(await h.api.initialize(h.dependencies)).toEqual({ status: "error" });
    expect(h.appendChild).not.toHaveBeenCalled();
    expect(h.onError).toHaveBeenCalledOnce();
    expect(h.onError).toHaveBeenCalledWith(
      TIRZEPATIDE_LP_CARD_UNAVAILABLE_MESSAGE
    );
  });

  it.each([
    { ...CONFIG, clientId: "" },
    { ...CONFIG, clientId: "public&secret=value" },
    { ...CONFIG, privateCredential: "must-not-enter-sdk" },
  ])(
    "rejects invalid or non-public config before SDK creation",
    async invalid => {
      const h = harness();
      h.rpc.config.query.mockResolvedValue(invalid);
      expect(await h.api.initialize(h.dependencies)).toEqual({
        status: "error",
      });
      expect(h.appendChild).not.toHaveBeenCalled();
    }
  );

  it("returns server quote amounts unchanged and strips extra provider metadata", async () => {
    const h = harness();
    h.rpc.quote.query.mockResolvedValue({
      served: true,
      state: "Texas",
      plan: "monthly",
      medication_cents: 87654,
      shipping_fee: "17.91",
      total: "894.45",
      pharmacy: "hidden",
    } as Awaited<ReturnType<typeof h.rpc.quote.query>>);
    expect(await h.api.quote({ state: "Texas", plan: "monthly" })).toEqual({
      served: true,
      state: "Texas",
      plan: "monthly",
      medication_cents: 87654,
      shipping_fee: "17.91",
      total: "894.45",
    });
    expect(h.rpc.quote.query).toHaveBeenCalledWith({
      state: "Texas",
      plan: "monthly",
    });
    expect(h.rpc.createOrder.mutate).not.toHaveBeenCalled();
  });

  it("creates once only during submit, freezes a strict snapshot, and ignores SDK payment amounts", async () => {
    const h = harness();
    await h.initialize();
    h.fields.submit.mockImplementation(async () => {
      const first = await h.callbacks.createOrder();
      expect(await h.callbacks.createOrder()).toBe(first);
      await h.callbacks.onApprove({
        orderID: first,
        amount: "0.01",
        payer: { name: "Do not expose" },
      });
    });
    expect(await h.api.submit(h.input)).toEqual({
      status: "verified",
      orderID: ORDER.paypalOrderId,
    });
    expect(h.rpc.createOrder.mutate).toHaveBeenCalledOnce();
    const envelope = h.rpc.createOrder.mutate.mock.calls[0] as unknown as [
      { checkout_uuid: string; phase1: TirzepatidePhase1; demo_mode: boolean },
    ];
    expect(envelope[0]).toEqual({
      checkout_uuid: CHECKOUT,
      phase1: PHASE1,
      demo_mode: false,
    });
    expect(Object.isFrozen(envelope[0].phase1)).toBe(true);
    expect(Object.isFrozen(envelope[0].phase1.medical_conditions)).toBe(true);
    expect(h.rpc.capture.mutate).toHaveBeenCalledOnce();
    expect(h.rpc.capture.mutate).toHaveBeenCalledWith({
      clientCheckoutUUID: CHECKOUT,
      paymentToken: TOKEN,
      paypalOrderId: ORDER.paypalOrderId,
    });
    expect(h.onVerified).toHaveBeenCalledOnce();
    expect(h.onVerified.mock.calls[0][0]).toEqual({
      internalOrderUUID: INTERNAL,
      paypalOrderId: ORDER.paypalOrderId,
      captureId: RECEIPT.captureId,
      amount: ORDER.amount,
      shipping_fee: ORDER.shipping_fee,
      mode: ORDER.mode,
      is_test: ORDER.is_test,
      status: "COMPLETED",
    });
    expect(Object.isFrozen(h.api.getReceipt())).toBe(true);
    expect(await h.api.submit(PHASE1)).toEqual({
      status: "blocked",
      reason: "verified",
    });
    expect(h.onPaymentAttempt.mock.calls).toEqual([["started"]]);
  });

  it("locks clicks and secure-frame Enter while async capture and SDK settlement remain pending", async () => {
    const h = harness();
    const capture = deferred<TirzepatideLpReceipt>();
    const sdkSettled = deferred<void>();
    h.rpc.capture.mutate.mockImplementation(() => capture.promise);
    await h.initialize();
    h.fields.submit.mockImplementation(async () => {
      const orderID = await h.callbacks.createOrder();
      void h.callbacks.onApprove({ orderID });
      await sdkSettled.promise;
    });
    h.onBusy.mockClear();
    const first = h.api.submit(h.input);
    h.input.shipping_city = "changed while await pending";
    expect(await h.api.submit(h.input)).toEqual({
      status: "blocked",
      reason: "busy",
    });
    h.callbacks.inputEvents.onInputSubmitRequest({});
    await vi.waitFor(() => expect(h.rpc.capture.mutate).toHaveBeenCalledOnce());
    expect(h.fields.submit).toHaveBeenCalledOnce();
    expect(h.onVerified).not.toHaveBeenCalled();
    const envelope = h.rpc.createOrder.mutate.mock.calls[0] as unknown as [
      { phase1: TirzepatidePhase1 },
    ];
    expect(envelope[0].phase1.shipping_city).toBe("Austin");
    capture.resolve(RECEIPT);
    await Promise.resolve();
    expect(await h.api.submit(PHASE1)).toEqual({
      status: "blocked",
      reason: "busy",
    });
    sdkSettled.resolve(undefined);
    expect((await first).status).toBe("verified");
    expect(h.onBusy.mock.calls).toEqual([[true], [false]]);
    expect(h.onVerified).toHaveBeenCalledOnce();
    expect(h.onPaymentAttempt.mock.calls).toEqual([["started"]]);
  });

  it("secure-frame Enter acquires the parent's current phase1 snapshot", async () => {
    const h = harness();
    await h.initialize();
    h.callbacks.inputEvents.onInputSubmitRequest({});
    await vi.waitFor(() => expect(h.onVerified).toHaveBeenCalledOnce());
    expect(h.dependencies.getPhase1).toHaveBeenCalledOnce();
    expect(h.rpc.createOrder.mutate).toHaveBeenCalledOnce();
    expect(h.onPaymentAttempt.mock.calls).toEqual([["started"]]);
  });

  it.each([
    { ...RECEIPT, status: "PENDING", captureId: null },
    { ...RECEIPT, amount: "0.01" },
    { ...RECEIPT, paypalOrderId: "OTHERORDER123" },
    { ...RECEIPT, mode: "live" },
    { ...RECEIPT, captureId: null },
  ])(
    "never verifies pending or mismatched receipts and blocks a new attempt",
    async invalid => {
      const h = harness();
      h.rpc.capture.mutate.mockResolvedValue(invalid as TirzepatideLpReceipt);
      await h.initialize();
      expect(await h.api.submit(PHASE1)).toEqual({ status: "uncertain" });
      expect(h.onVerified).not.toHaveBeenCalled();
      expect(await h.api.submit(PHASE1)).toEqual({
        status: "blocked",
        reason: "uncertain",
      });
      expect(h.rpc.retryDeclined.mutate).not.toHaveBeenCalled();
      expect(h.rpc.createOrder.mutate).toHaveBeenCalledOnce();
      expect(h.onError).toHaveBeenCalledWith(
        TIRZEPATIDE_LP_CARD_UNCERTAIN_MESSAGE
      );
    }
  );

  it("network errors never imply a decline and are not logged or automatically retried", async () => {
    const h = harness();
    h.rpc.capture.mutate.mockRejectedValue({
      message: "PRIVATE CARD_DECLINED health detail",
      data: { code: "INTERNAL_SERVER_ERROR" },
    });
    await h.initialize();
    expect(await h.api.submit(PHASE1)).toEqual({ status: "uncertain" });
    expect(h.onError.mock.calls).toEqual([
      [TIRZEPATIDE_LP_CARD_UNCERTAIN_MESSAGE],
    ]);
    expect(h.rpc.capture.mutate).toHaveBeenCalledOnce();
    expect(h.rpc.status.mutate).not.toHaveBeenCalled();
    expect(h.rpc.retryDeclined.mutate).not.toHaveBeenCalled();
    expect(h.onPaymentAttempt.mock.calls).toEqual([["started"]]);
  });

  it("sanitizes lost create responses and retains the UUID without a second create", async () => {
    const h = harness();
    h.rpc.createOrder.mutate.mockRejectedValue(
      new Error("PRIVATE create response")
    );
    await h.initialize();
    expect(await h.api.submit(PHASE1)).toEqual({ status: "uncertain" });
    expect(await h.api.submit(PHASE1)).toEqual({
      status: "blocked",
      reason: "uncertain",
    });
    expect(h.rpc.createOrder.mutate).toHaveBeenCalledOnce();
    expect(h.rpc.capture.mutate).not.toHaveBeenCalled();
    expect(h.onError).toHaveBeenCalledWith(
      TIRZEPATIDE_LP_CARD_UNCERTAIN_MESSAGE
    );
  });

  it("decodes only the exact server decline message and reconciles before a fresh order", async () => {
    const h = harness();
    h.rpc.capture.mutate.mockRejectedValueOnce(
      new Error(TIRZEPATIDE_LP_CARD_DECLINED_MESSAGE)
    );
    await h.initialize();
    expect(await h.api.submit(PHASE1)).toEqual({ status: "declined" });
    expect(h.onError).toHaveBeenCalledWith(
      TIRZEPATIDE_LP_CARD_DECLINED_MESSAGE
    );
    h.input.shipping_city = "Dallas";
    h.input.shipping_zip = "75201";
    h.input.plan = "quarter";
    const retry = deferred<{ checkout_uuid: string }>();
    h.rpc.retryDeclined.mutate.mockImplementation(() => retry.promise);
    const second = h.api.submit(h.input);
    expect(await h.api.submit(h.input)).toEqual({
      status: "blocked",
      reason: "busy",
    });
    expect(h.rpc.createOrder.mutate).toHaveBeenCalledOnce();
    await vi.waitFor(() =>
      expect(h.rpc.retryDeclined.mutate).toHaveBeenCalledOnce()
    );
    h.input.shipping_city = "late mutation must not enter snapshot";
    retry.resolve({ checkout_uuid: NEXT_CHECKOUT });
    expect((await second).status).toBe("verified");
    expect(h.rpc.createOrder.mutate).toHaveBeenCalledTimes(2);
    const envelope = h.rpc.createOrder.mutate.mock.calls[1] as unknown as [
      { checkout_uuid: string; phase1: TirzepatidePhase1 },
    ];
    expect(envelope[0].checkout_uuid).toBe(NEXT_CHECKOUT);
    expect(envelope[0].phase1.shipping_city).toBe("Dallas");
    expect(envelope[0].phase1.plan).toBe("quarter");
    expect(h.rpc.capture.mutate).toHaveBeenLastCalledWith({
      clientCheckoutUUID: NEXT_CHECKOUT,
      paymentToken: TOKEN,
      paypalOrderId: ORDER.paypalOrderId,
    });
    expect(h.onPaymentAttempt.mock.calls).toEqual([["started"], ["failed"], ["started"]]);
  });

  it("reconciles a raw SDK decline before any server capture or new provider order", async () => {
    const h = harness();
    await h.initialize();
    h.fields.submit.mockImplementationOnce(async () => {
      await h.callbacks.createOrder();
      h.callbacks.onError({ code: "INSTRUMENT_DECLINED" });
    });
    expect((await h.api.submit(PHASE1)).status).toBe("declined");
    expect(h.rpc.capture.mutate).not.toHaveBeenCalled();
    expect((await h.api.submit(PHASE1)).status).toBe("verified");
    expect(h.rpc.retryDeclined.mutate).toHaveBeenCalledOnce();
    expect(h.rpc.createOrder.mutate).toHaveBeenCalledTimes(2);
    expect(h.rpc.retryDeclined.mutate.mock.invocationCallOrder[0]).toBeLessThan(
      h.rpc.createOrder.mutate.mock.invocationCallOrder[1]
    );
  });

  it("blocks a fresh card if retry authorization fails or the reset hook is absent", async () => {
    const withoutReset: typeof setupTirzepatideLpCardFields = dependencies => {
      const original = setupTirzepatideLpCardFields(dependencies);
      // Runtime compatibility with an older bridge deliberately omitting reset.
      return Object.freeze({
        ready: original.ready,
        submit: original.submit,
        getState: original.getState,
      }) as unknown as ReturnType<typeof setupTirzepatideLpCardFields>;
    };
    const h = harness({ setupBridge: withoutReset });
    await h.initialize();
    h.rpc.capture.mutate.mockRejectedValueOnce(
      new Error(TIRZEPATIDE_LP_CARD_DECLINED_MESSAGE)
    );
    expect((await h.api.submit(PHASE1)).status).toBe("declined");
    expect((await h.api.submit(PHASE1)).status).toBe("uncertain");
    expect(h.rpc.createOrder.mutate).toHaveBeenCalledOnce();
    expect(await h.api.submit(PHASE1)).toEqual({
      status: "blocked",
      reason: "uncertain",
    });
  });

  it("a failed server retry reconciliation never resets, captures, or creates another order", async () => {
    const h = harness();
    await h.initialize();
    h.rpc.capture.mutate.mockRejectedValueOnce(
      new Error(TIRZEPATIDE_LP_CARD_DECLINED_MESSAGE)
    );
    expect((await h.api.submit(PHASE1)).status).toBe("declined");
    h.rpc.retryDeclined.mutate.mockRejectedValue(
      new Error("PRIVATE provider reconciliation")
    );
    expect((await h.api.submit(PHASE1)).status).toBe("uncertain");
    expect(h.rpc.createOrder.mutate).toHaveBeenCalledOnce();
    expect(h.rpc.capture.mutate).toHaveBeenCalledOnce();
    expect(await h.api.submit(PHASE1)).toEqual({
      status: "blocked",
      reason: "uncertain",
    });
    expect(h.rpc.retryDeclined.mutate).toHaveBeenCalledOnce();
    expect(h.onError).toHaveBeenLastCalledWith(
      TIRZEPATIDE_LP_CARD_UNCERTAIN_MESSAGE
    );
  });

  it("requires strict phase1 before creating an order or allowing card data to escape", async () => {
    const h = harness();
    await h.initialize();
    expect(
      (
        await h.api.submit({
          ...PHASE1,
          card_number: "4111111111111111",
          amount: "0.01",
        })
      ).status
    ).toBe("error");
    expect(h.rpc.createOrder.mutate).not.toHaveBeenCalled();
    expect(h.fields.submit).not.toHaveBeenCalled();
    expect(h.onError).toHaveBeenCalledWith(TIRZEPATIDE_LP_CARD_ERROR_MESSAGE);
  });

  it("sends medical completion only with a verified server receipt and stable auth", async () => {
    const h = harness();
    await expect(h.api.complete({ private_notes: "medical" })).rejects.toThrow(
      TIRZEPATIDE_LP_CARD_UNCERTAIN_MESSAGE
    );
    await h.initialize();
    await h.api.submit(PHASE1);
    const medical = { private_notes: "medical" };
    expect(await h.api.complete(medical)).toEqual({ status: "completed" });
    expect(h.rpc.complete.mutate).toHaveBeenCalledWith({
      auth: {
        clientCheckoutUUID: CHECKOUT,
        paymentToken: TOKEN,
        paypalOrderId: ORDER.paypalOrderId,
      },
      medical,
    });
    await h.api.complete(medical);
    expect(h.rpc.complete.mutate).toHaveBeenCalledOnce();
  });

  it("holds a synchronous busy lock and clones medical values through async completion", async () => {
    const h = harness();
    await h.initialize();
    await h.api.submit(PHASE1);
    const pending = deferred<{ status: "completed" }>();
    h.rpc.complete.mutate.mockImplementation(() => pending.promise);
    const medical = { private_notes: "first immutable value" };
    const first = h.api.complete(medical);
    medical.private_notes = "late mutation";
    await expect(h.api.complete(medical)).rejects.toThrow(
      TIRZEPATIDE_LP_CARD_UNCERTAIN_MESSAGE
    );
    expect(h.rpc.complete.mutate).toHaveBeenCalledOnce();
    expect(h.rpc.complete.mutate.mock.calls[0]).toEqual([
      {
        auth: {
          clientCheckoutUUID: CHECKOUT,
          paymentToken: TOKEN,
          paypalOrderId: ORDER.paypalOrderId,
        },
        medical: { private_notes: "first immutable value" },
      },
    ]);
    pending.resolve({ status: "completed" });
    expect(await first).toEqual({ status: "completed" });
  });

  it.each(["restore", "resume"] as const)(
    "%s uses only an explicit random capability and server reconciliation",
    async method => {
      const h = harness();
      const restored = await h.api[method](TOKEN);
      expect(h.rpc[method].mutate).toHaveBeenCalledWith(
        method === "restore" ? { payment_token: TOKEN } : { token: TOKEN }
      );
      expect(h.rpc.status.mutate).toHaveBeenCalledOnce();
      expect(h.rpc.status.mutate).toHaveBeenCalledWith({
        clientCheckoutUUID: CHECKOUT,
        paymentToken: TOKEN,
        paypalOrderId: ORDER.paypalOrderId,
      });
      expect(Object.isFrozen(restored.phase1)).toBe(true);
      expect(h.api.getReceipt()?.status).toBe("COMPLETED");
      expect(await h.api.submit(PHASE1)).toEqual({
        status: "blocked",
        reason: "verified",
      });
      expect(h.rpc.createOrder.mutate).not.toHaveBeenCalled();
      expect(h.appendChild).not.toHaveBeenCalled();
    }
  );

  it("does not trust a paid restore flag if server status is still pending", async () => {
    const h = harness();
    h.rpc.status.mutate.mockResolvedValue({
      ...RECEIPT,
      status: "PENDING",
      captureId: null,
    });
    await expect(h.api.restore(TOKEN)).rejects.toThrow(
      TIRZEPATIDE_LP_CARD_UNCERTAIN_MESSAGE
    );
    expect(h.api.getReceipt()).toBeNull();
    expect(await h.api.submit(PHASE1)).toEqual({
      status: "blocked",
      reason: "uncertain",
    });
  });

  it("does not touch browser storage, DOM card values, tracking or console output", async () => {
    const forbidden = vi.fn(() => {
      throw new Error("forbidden side effect");
    });
    vi.stubGlobal("fetch", forbidden);
    vi.stubGlobal("localStorage", { getItem: forbidden, setItem: forbidden });
    vi.stubGlobal("sessionStorage", { getItem: forbidden, setItem: forbidden });
    vi.stubGlobal("fbq", forbidden);
    vi.stubGlobal("gtag", forbidden);
    vi.stubGlobal("hj", forbidden);
    const log = vi.spyOn(console, "log").mockImplementation(() => undefined);
    const error = vi
      .spyOn(console, "error")
      .mockImplementation(() => undefined);
    const h = harness();
    Object.defineProperty(h.browser, "sessionStorage", { get: forbidden });
    Object.defineProperty(h.browser, "localStorage", { get: forbidden });
    await h.initialize();
    await h.api.quote({ state: "Texas", plan: "monthly" });
    await h.api.submit(PHASE1);
    await h.api.complete({ private_notes: "medical" });
    expect(forbidden).not.toHaveBeenCalled();
    expect(log).not.toHaveBeenCalled();
    expect(error).not.toHaveBeenCalled();
    const sdkUrl = h.scripts[0].src;
    for (const privateValue of [
      PHASE1.email,
      PHASE1.first_name,
      PHASE1.shipping_address_line1,
      "medical",
      TOKEN,
    ]) {
      expect(sdkUrl).not.toContain(privateValue);
    }
  });

  it("uses official tRPC POST/SuperJSON and has no storage, clinical URLs, raw frames, or trackers", () => {
    const source = readFileSync(
      new URL("../client/tirzepatide-lp-transport.ts", import.meta.url),
      "utf8"
    );
    expect(source).toContain("createTRPCProxyClient<AppRouter>");
    expect(source).toMatch(
      /httpLink\(\{\s*url: "\/api\/tirzepatide-lp\/trpc",\s*transformer: superjson,\s*methodOverride: "POST",\s*headers: \(\) => demoEntry\.token \? \(\{"x-mmd-tirz-demo": demoEntry\.token,\s*\.\.\.\(hotjarTestEntry\.requested && hotjarTestEntry\.token \? \{"x-mmd-tirz-hjtest": hotjarTestEntry\.token\} : \{\}\),\s*\.\.\.\(!hotjarTestEntry\.requested && demoEntry\.keragon && demoEntry\.token !== "open" \? \{"x-mmd-tirz-keragon": "1"\} : \{\}\)\}\) : \{\},\s*\}\)/
    );
    expect(source).toContain('"https://www.paypal.com/sdk/js"');
    expect(source).not.toMatch(
      /\b(?:fetch|axios)\s*\(|\b(?:sessionStorage|localStorage)\b|console\s*\.|\b(?:fbq|gtag|Hotjar)\b/
    );
    expect(source).not.toMatch(
      /contentWindow|contentDocument|querySelector|sendBeacon|createElement\(["']iframe/
    );
    expect(
      source.replace("Object.getOwnPropertyDescriptor(value, key)?.value", "")
    ).not.toMatch(/\.value\b/);
    expect(source).not.toMatch(
      /searchParams\.set\(["'](?:phase1|medical|email|state|plan|token|payment_token)/
    );
    expect(source).not.toMatch(/\b(?:14_?900|29_?900)\b/);
  });

  it("official tRPC query sends state and plan only in the POST body, with a mocked network", async () => {
    const response = {
      served: true,
      state: "Texas",
      plan: "monthly",
      medication_cents: 14900,
      shipping_fee: "15.73",
      total: "164.73",
    };
    const mockFetch = vi.fn(
      async (_url: RequestInfo | URL, _init?: RequestInit) =>
        new Response(
          JSON.stringify({ result: { data: superjson.serialize(response) } }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        )
    );
    const proxy = createTRPCProxyClient<AppRouter>({
      links: [
        httpLink({
          url: "/api/trpc",
          transformer: superjson,
          methodOverride: "POST",
          fetch: mockFetch,
        }),
      ],
    });
    const rpc = (proxy as unknown as { tirzepatideLp: TirzepatideLpRpc })
      .tirzepatideLp;
    const h = browserHarness();
    const api = createTirzepatideLpTransport({ rpc, browser: h.browser });
    expect(await api.quote({ state: "Texas", plan: "monthly" })).toEqual(
      response
    );
    expect(mockFetch).toHaveBeenCalledOnce();
    const [url, init] = mockFetch.mock.calls[0];
    expect(url).toBe("/api/trpc/tirzepatideLp.quote");
    expect(init?.method).toBe("POST");
    expect(JSON.parse(init?.body as string)).toEqual(
      superjson.serialize({ state: "Texas", plan: "monthly" })
    );
  });
});

describe("bounded public Card Fields SDK loader", () => {
  it("shares one load across callers and blocks mode or public ID changes", async () => {
    const h = browserHarness();
    const s = sdkHarness();
    const first = loadTirzepatideLpSdk(h.browser, CONFIG);
    const second = loadTirzepatideLpSdk(h.browser, CONFIG);
    expect(first).toBe(second);
    await expect(
      loadTirzepatideLpSdk(h.browser, {
        ...CONFIG,
        clientId: "differentPublicId123",
      })
    ).rejects.toThrow(TIRZEPATIDE_LP_CARD_UNAVAILABLE_MESSAGE);
    await expect(
      loadTirzepatideLpSdk(h.browser, { ...CONFIG, mode: "live" })
    ).rejects.toThrow(TIRZEPATIDE_LP_CARD_UNAVAILABLE_MESSAGE);
    await vi.waitFor(() => expect(h.scripts).toHaveLength(1));
    h.browser.paypal = s.sdk;
    h.scripts[0].dispatchEvent(new Event("load"));
    expect(await first).toBe(s.sdk);
    expect(h.appendChild).toHaveBeenCalledOnce();
  });

  it("rejects an existing different-client SDK without deleting or double-loading it", async () => {
    const h = browserHarness();
    const script = new Script();
    script.src =
      "https://www.paypal.com/sdk/js?client-id=differentPublicId123&components=card-fields&intent=capture&currency=USD";
    h.scripts.push(script);
    await expect(loadTirzepatideLpSdk(h.browser, CONFIG)).rejects.toThrow(
      TIRZEPATIDE_LP_CARD_UNAVAILABLE_MESSAGE
    );
    expect(script.remove).not.toHaveBeenCalled();
    expect(h.appendChild).not.toHaveBeenCalled();
  });

  it("reuses a matching already-loaded script without deleting or appending anything", async () => {
    const h = browserHarness();
    const s = sdkHarness();
    const script = new Script();
    script.src = `https://www.paypal.com/sdk/js?client-id=${CONFIG.clientId}&components=card-fields&intent=capture&currency=USD`;
    h.scripts.push(script);
    h.browser.paypal = s.sdk;
    expect(await loadTirzepatideLpSdk(h.browser, CONFIG)).toBe(s.sdk);
    expect(h.appendChild).not.toHaveBeenCalled();
    expect(script.remove).not.toHaveBeenCalled();
  });

  it("cleans up an asynchronous SDK load error, ignores late load, and prevents double loading", async () => {
    const h = browserHarness();
    const s = sdkHarness();
    const pending = loadTirzepatideLpSdk(h.browser, CONFIG);
    const rejection = expect(pending).rejects.toThrow(
      TIRZEPATIDE_LP_CARD_UNAVAILABLE_MESSAGE
    );
    await vi.waitFor(() => expect(h.scripts).toHaveLength(1));
    h.scripts[0].dispatchEvent(new Event("error"));
    await rejection;
    expect(h.scripts[0].remove).toHaveBeenCalledOnce();
    h.browser.paypal = s.sdk;
    h.scripts[0].dispatchEvent(new Event("load"));
    await expect(loadTirzepatideLpSdk(h.browser, CONFIG)).rejects.toThrow(
      TIRZEPATIDE_LP_CARD_UNAVAILABLE_MESSAGE
    );
    expect(h.appendChild).toHaveBeenCalledOnce();
  });

  it("fails at the ten-second bound, removes only its own script, and cancels listeners", async () => {
    vi.useFakeTimers();
    const h = browserHarness();
    const pending = loadTirzepatideLpSdk(h.browser, CONFIG);
    const rejection = expect(pending).rejects.toThrow(
      TIRZEPATIDE_LP_CARD_UNAVAILABLE_MESSAGE
    );
    await Promise.resolve();
    expect(h.scripts).toHaveLength(1);
    const removeListener = vi.spyOn(h.scripts[0], "removeEventListener");
    await vi.advanceTimersByTimeAsync(9999);
    expect(h.scripts[0].remove).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    await rejection;
    expect(h.scripts[0].remove).toHaveBeenCalledOnce();
    expect(removeListener).toHaveBeenCalledTimes(2);
    expect(vi.getTimerCount()).toBe(0);
  });
});
