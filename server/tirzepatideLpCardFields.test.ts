import { afterEach, describe, expect, it, vi } from "vitest";
import {
  isTirzepatideLpCardDecline,
  setupTirzepatideLpCardFields,
  TIRZEPATIDE_LP_CARD_DECLINED_MESSAGE,
  TIRZEPATIDE_LP_CARD_ERROR_MESSAGE,
  TIRZEPATIDE_LP_CARD_STYLE,
  TIRZEPATIDE_LP_CARD_UNAVAILABLE_MESSAGE,
  TIRZEPATIDE_LP_CARD_UNCERTAIN_MESSAGE,
  type TirzepatideLpCardFieldsDependencies,
  type TirzepatideLpCardFieldsSdkOptions,
  type TirzepatideLpCardVerification,
  type TirzepatideLpOrderReference,
} from "../client/tirzepatide-lp-card-fields";

function deferred<T>() {
  let resolve!: (result: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
}

const ORDER_ID = "EXISTING-PROVIDER-ORDER";
const DECLINE = "Your card was declined. Please check the details or try a different card.";

function harness(overrides: Partial<TirzepatideLpCardFieldsDependencies> = {}) {
  let callbacks!: TirzepatideLpCardFieldsSdkOptions;
  const renderNumber = vi.fn(async (_selector: string): Promise<void> => undefined);
  const renderExpiry = vi.fn(async (_selector: string): Promise<void> => undefined);
  const renderCvc = vi.fn(async (_selector: string): Promise<void> => undefined);
  const fields = {
    isEligible: vi.fn(() => true),
    NumberField: vi.fn(() => ({ render: renderNumber })),
    ExpiryField: vi.fn(() => ({ render: renderExpiry })),
    CVVField: vi.fn(() => ({ render: renderCvc })),
    submit: vi.fn(async (_options?: { billingAddress: { countryCode: "US" } }) => {
      const orderID = await callbacks.createOrder();
      await callbacks.onApprove({ orderID });
    }),
  };
  const paypal = {
    CardFields: vi.fn((options: TirzepatideLpCardFieldsSdkOptions) => {
      callbacks = options;
      return fields;
    }),
  };
  const createOrder = vi.fn(() => ORDER_ID);
  const verify = vi.fn(async (): Promise<TirzepatideLpCardVerification> => ({
    status: "verified", orderID: ORDER_ID,
  }));
  const onBusy = vi.fn();
  const onDeclined = vi.fn();
  const onError = vi.fn();
  const onVerified = vi.fn();
  const containers = { number: "#card-number", expiry: "#card-expiry", cvc: "#card-cvc" };
  const controller = setupTirzepatideLpCardFields({
    paypal, createOrder, verify, containers, onBusy, onDeclined, onError, onVerified,
    ...overrides,
  });
  return {
    controller, fields, paypal, createOrder, verify, containers,
    onBusy, onDeclined, onError, onVerified, renderNumber, renderExpiry, renderCvc,
    get callbacks() { return callbacks; },
  };
}

afterEach(() => { vi.unstubAllGlobals(); });

describe("dormant standalone tirzepatide Card Fields bridge", () => {
  it("renders exactly three secure SDK slots with current checkout styling", async () => {
    const h = harness();
    expect(h.paypal.CardFields).not.toHaveBeenCalled();
    expect(h.controller.getState()).toEqual({ status: "loading", busy: false, canSubmit: false });
    expect(await h.controller.ready).toEqual({ status: "ready" });
    expect(h.fields.NumberField).toHaveBeenCalledWith({ placeholder: "Card number" });
    expect(h.fields.ExpiryField).toHaveBeenCalledWith({ placeholder: "MM / YY" });
    expect(h.fields.CVVField).toHaveBeenCalledWith({ placeholder: "Security code" });
    expect(h.renderNumber).toHaveBeenCalledOnce();
    expect(h.renderNumber).toHaveBeenCalledWith("#card-number");
    expect(h.renderExpiry).toHaveBeenCalledWith("#card-expiry");
    expect(h.renderCvc).toHaveBeenCalledWith("#card-cvc");
    expect(h.callbacks.style).toEqual(TIRZEPATIDE_LP_CARD_STYLE);
    expect(Object.keys(h.paypal.CardFields.mock.calls[0][0]).sort()).toEqual([
      "createOrder", "inputEvents", "onApprove", "onError", "style",
    ]);
    expect(h.controller.getState().canSubmit).toBe(true);
  });

  it("never reads parent DOM/card values, logs SDK values, stores data or makes network calls", async () => {
    const readValue = vi.fn(() => { throw new Error("Parent card reads forbidden"); });
    const parentCardNode = Object.defineProperty({}, "value", { get: readValue });
    const querySelector = vi.fn(() => parentCardNode);
    const forbidden = vi.fn(() => { throw new Error("Side effect forbidden"); });
    vi.stubGlobal("document", { querySelector, createElement: forbidden });
    vi.stubGlobal("fetch", forbidden);
    vi.stubGlobal("localStorage", { getItem: forbidden, setItem: forbidden });
    vi.stubGlobal("sessionStorage", { getItem: forbidden, setItem: forbidden });
    vi.stubGlobal("fbq", forbidden);
    vi.stubGlobal("gtag", forbidden);
    const log = vi.spyOn(console, "log").mockImplementation(() => undefined);
    const error = vi.spyOn(console, "error").mockImplementation(() => undefined);
    try {
      const h = harness();
      await h.controller.ready;
      expect(await h.controller.submit()).toEqual({ status: "verified", orderID: ORDER_ID });
      expect(querySelector).not.toHaveBeenCalled();
      expect(readValue).not.toHaveBeenCalled();
      expect(forbidden).not.toHaveBeenCalled();
      expect(log).not.toHaveBeenCalled();
      expect(error).not.toHaveBeenCalled();
    } finally { log.mockRestore(); error.mockRestore(); }
  });

  it("waits for all secure renders and blocks clicks before readiness", async () => {
    const h = harness();
    const render = deferred<void>();
    h.renderNumber.mockImplementation(() => render.promise);
    expect(await h.controller.submit()).toEqual({ status: "blocked", reason: "not-ready" });
    await vi.waitFor(() => expect(h.renderNumber).toHaveBeenCalledOnce());
    expect(h.controller.getState().canSubmit).toBe(false);
    render.resolve(undefined);
    await h.controller.ready;
    expect(h.controller.getState().canSubmit).toBe(true);
  });

  it("blocks ineligible SDK instances without rendering or creating orders", async () => {
    const h = harness();
    h.fields.isEligible.mockReturnValue(false);
    expect(await h.controller.ready).toEqual({ status: "unavailable" });
    expect(await h.controller.submit()).toEqual({ status: "blocked", reason: "unavailable" });
    expect(h.fields.NumberField).not.toHaveBeenCalled();
    expect(h.fields.ExpiryField).not.toHaveBeenCalled();
    expect(h.fields.CVVField).not.toHaveBeenCalled();
    expect(h.fields.submit).not.toHaveBeenCalled();
    expect(h.createOrder).not.toHaveBeenCalled();
    expect(h.onError).toHaveBeenCalledWith(TIRZEPATIDE_LP_CARD_UNAVAILABLE_MESSAGE);
  });

  it("locks rapid clicks and secure-frame Enter while disabling through onBusy", async () => {
    const pending = deferred<TirzepatideLpCardVerification>();
    const h = harness({ verify: () => pending.promise });
    await h.controller.ready;
    const first = h.controller.submit();
    expect(h.onBusy).toHaveBeenCalledWith(true);
    expect(h.controller.getState()).toEqual({ status: "processing", busy: true, canSubmit: false });
    expect(await h.controller.submit()).toEqual({ status: "blocked", reason: "busy" });
    h.callbacks.inputEvents.onInputSubmitRequest({});
    await vi.waitFor(() => expect(h.fields.submit).toHaveBeenCalledOnce());
    expect(h.onVerified).not.toHaveBeenCalled();
    pending.resolve({ status: "verified", orderID: ORDER_ID });
    expect(await first).toEqual({ status: "verified", orderID: ORDER_ID });
    expect(h.onBusy.mock.calls).toEqual([[true], [false]]);
    expect(h.onVerified).toHaveBeenCalledOnce();
    expect(await h.controller.submit()).toEqual({ status: "blocked", reason: "verified" });
  });

  it("does not signal success from SDK approval before parent verification finishes", async () => {
    const pending = deferred<TirzepatideLpCardVerification>();
    const verify = vi.fn((_order: Readonly<TirzepatideLpOrderReference>) => pending.promise);
    const h = harness({ verify });
    h.fields.submit.mockImplementation(async () => {
      const orderID = await h.callbacks.createOrder();
      // Simulate an SDK that does not await the merchant approval callback.
      void h.callbacks.onApprove({ orderID, payer: { email_address: "PRIVATE" } });
    });
    await h.controller.ready;
    const payment = h.controller.submit();
    await vi.waitFor(() => expect(verify).toHaveBeenCalledOnce());
    expect(h.onVerified).not.toHaveBeenCalled();
    expect(h.controller.getState().busy).toBe(true);
    const argument = verify.mock.calls[0][0];
    expect(argument).toEqual({ orderID: ORDER_ID });
    expect(Object.isFrozen(argument)).toBe(true);
    pending.resolve({ status: "verified", orderID: ORDER_ID });
    await payment;
    expect(h.onVerified).toHaveBeenCalledWith({ orderID: ORDER_ID });
  });

  it("keeps the SDK submit lock after a known decline until the SDK promise settles", async () => {
    const pending = deferred<void>();
    const h = harness();
    h.fields.submit.mockImplementation(async () => {
      await h.callbacks.createOrder();
      h.callbacks.onError({ code: "INSTRUMENT_DECLINED" });
      await pending.promise;
    });
    await h.controller.ready;
    const payment = h.controller.submit();
    await vi.waitFor(() => expect(h.createOrder).toHaveBeenCalledOnce());
    expect(await h.controller.submit()).toEqual({ status: "blocked", reason: "busy" });
    pending.resolve(undefined);
    expect(await payment).toEqual({ status: "declined" });
    expect(h.controller.getState()).toEqual({ status: "declined", busy: false, canSubmit: true });
  });

  it.each([
    { code: "INSTRUMENT_DECLINED" },
    { details: [{ issue: "CARD_DECLINED", description: "PRIVATE SDK DETAIL" }] },
    { message: "CARD_REFUSED" },
  ])("uses the exact decline text and allows retry with the same immutable order: %j", async decline => {
    const snapshot = Object.freeze({
      contact: Object.freeze({ email: "UNCHANGED", name: "UNCHANGED" }),
      address: Object.freeze({ city: "UNCHANGED" }),
      amount: "29.00", currency: "USD", orderID: ORDER_ID,
    });
    const before = JSON.stringify(snapshot);
    const parentCreate = vi.fn(() => snapshot.orderID);
    const h = harness({ createOrder: parentCreate });
    let calls = 0;
    h.fields.submit.mockImplementation(async () => {
      expect(await h.callbacks.createOrder()).toBe(ORDER_ID);
      if (++calls === 1) {
        h.callbacks.onError(decline);
        throw decline; // Callback plus rejected SDK promise must notify only once.
      }
      await h.callbacks.onApprove({ orderID: ORDER_ID });
    });
    await h.controller.ready;
    expect(await h.controller.submit()).toEqual({ status: "declined" });
    expect(h.onDeclined.mock.calls).toEqual([[DECLINE]]);
    expect(TIRZEPATIDE_LP_CARD_DECLINED_MESSAGE).toBe(DECLINE);
    expect(h.onError).not.toHaveBeenCalled();
    expect(h.onVerified).not.toHaveBeenCalled();
    expect(h.controller.getState().canSubmit).toBe(true);
    expect(await h.controller.submit()).toEqual({ status: "verified", orderID: ORDER_ID });
    expect(parentCreate).toHaveBeenCalledOnce();
    expect(JSON.stringify(snapshot)).toBe(before);
    expect(h.onBusy.mock.calls).toEqual([[true], [false], [true], [false]]);
  });

  it("allows retry after a definitive parent-verified decline without replacing the order", async () => {
    const h = harness();
    h.verify.mockResolvedValueOnce({ status: "declined" });
    await h.controller.ready;
    expect(await h.controller.submit()).toEqual({ status: "declined" });
    expect(h.onDeclined).toHaveBeenCalledWith(DECLINE);
    expect(await h.controller.submit()).toEqual({ status: "verified", orderID: ORDER_ID });
    expect(h.createOrder).toHaveBeenCalledOnce();
  });

  it("uses a distinct safe uncertain message for verification failure, blocking retries", async () => {
    const h = harness();
    h.verify.mockRejectedValue({ message: "PRIVATE CAPTURE DATA", code: "CARD_DECLINED" });
    await h.controller.ready;
    expect(await h.controller.submit()).toEqual({ status: "uncertain" });
    expect(h.onError.mock.calls).toEqual([[TIRZEPATIDE_LP_CARD_UNCERTAIN_MESSAGE]]);
    expect(h.onDeclined).not.toHaveBeenCalled();
    expect(h.onVerified).not.toHaveBeenCalled();
    expect(h.controller.getState()).toEqual({ status: "uncertain", busy: false, canSubmit: false });
    expect(await h.controller.submit()).toEqual({ status: "blocked", reason: "uncertain" });
  });

  it("never calls verify on an unbound or mismatched SDK order", async () => {
    const h = harness();
    await h.controller.ready;
    await h.callbacks.onApprove({ orderID: ORDER_ID }); // No user submission.
    expect(h.verify).not.toHaveBeenCalled();
    h.fields.submit.mockImplementation(async () => {
      await h.callbacks.createOrder();
      await h.callbacks.onApprove({ orderID: "OTHER-ORDER" });
    });
    expect(await h.controller.submit()).toEqual({ status: "uncertain" });
    expect(h.verify).not.toHaveBeenCalled();
    expect(h.onVerified).not.toHaveBeenCalled();
  });

  it.each([
    { status: "verified", orderID: "OTHER-ORDER" },
    { status: "approved", orderID: ORDER_ID },
    { success: true },
    undefined,
  ])("requires an explicit matching verified result, not SDK/server success flags: %j", async result => {
    const h = harness({ verify: async () => result as TirzepatideLpCardVerification });
    await h.controller.ready;
    expect(await h.controller.submit()).toEqual({ status: "uncertain" });
    expect(h.onVerified).not.toHaveBeenCalled();
  });

  it("never treats a resolved submit promise without approval as success", async () => {
    const h = harness();
    h.fields.submit.mockResolvedValue(undefined);
    await h.controller.ready;
    expect(await h.controller.submit()).toEqual({ status: "uncertain" });
    expect(h.verify).not.toHaveBeenCalled();
    expect(h.onVerified).not.toHaveBeenCalled();
  });

  it("ignores duplicate approvals and incidental SDK errors while authoritative verification runs", async () => {
    const pending = deferred<TirzepatideLpCardVerification>();
    const verify = vi.fn(() => pending.promise);
    const h = harness({ verify });
    await h.controller.ready;
    const payment = h.controller.submit();
    await vi.waitFor(() => expect(verify).toHaveBeenCalledOnce());
    await h.callbacks.onApprove({ orderID: ORDER_ID });
    h.callbacks.onError({ code: "CARD_DECLINED" });
    expect(h.onDeclined).not.toHaveBeenCalled();
    pending.resolve({ status: "verified", orderID: ORDER_ID });
    await payment;
    expect(verify).toHaveBeenCalledOnce();
    expect(h.onVerified).toHaveBeenCalledOnce();
    await h.callbacks.onApprove({ orderID: ORDER_ID });
    expect(h.onVerified).toHaveBeenCalledOnce();
  });

  it("sanitizes unexpected errors without invoking getters or coercing SDK objects", async () => {
    const coerced = vi.fn(() => { throw new Error("Coercion forbidden"); });
    const getter = vi.fn(() => { throw new Error("Getter forbidden"); });
    const error = Object.defineProperty({ toString: coerced }, "message", { get: getter });
    const h = harness();
    h.fields.submit.mockRejectedValue(error);
    await h.controller.ready;
    expect(await h.controller.submit()).toEqual({ status: "error" });
    expect(h.onError.mock.calls).toEqual([[TIRZEPATIDE_LP_CARD_ERROR_MESSAGE]]);
    expect(coerced).not.toHaveBeenCalled();
    expect(getter).not.toHaveBeenCalled();
    expect(h.controller.getState().canSubmit).toBe(true);
  });

  it("does not infer decline from arbitrary error text containing a decline code", () => {
    expect(isTirzepatideLpCardDecline({ message: "PRIVATE CARD_DECLINED details" })).toBe(false);
    expect(isTirzepatideLpCardDecline({ details: [{ issue: "INSTRUMENT_DECLINED" }] })).toBe(true);
    expect(isTirzepatideLpCardDecline("INSTRUMENT_DECLINED")).toBe(true);
    expect(isTirzepatideLpCardDecline(null)).toBe(false);
  });

  it("sanitizes SDK construction and render failures without allowing submission", async () => {
    const construction = harness({
      paypal: { CardFields: () => { throw { message: "PRIVATE CONFIG" }; } },
    });
    expect(await construction.controller.ready).toEqual({ status: "error" });
    expect(construction.onError.mock.calls).toEqual([[TIRZEPATIDE_LP_CARD_UNAVAILABLE_MESSAGE]]);
    const rendering = harness();
    rendering.renderCvc.mockRejectedValue({ message: "PRIVATE FIELD ERROR" });
    expect(await rendering.controller.ready).toEqual({ status: "error" });
    expect(await rendering.controller.submit()).toEqual({ status: "blocked", reason: "error" });
    expect(rendering.fields.submit).not.toHaveBeenCalled();
    expect(rendering.onError.mock.calls).toEqual([[TIRZEPATIDE_LP_CARD_UNAVAILABLE_MESSAGE]]);
  });

  it("rejects missing or duplicate selectors safely", async () => {
    const h = harness({ containers: { number: "#same", expiry: "#same", cvc: "" } });
    expect(await h.controller.ready).toEqual({ status: "error" });
    expect(h.paypal.CardFields).not.toHaveBeenCalled();
  });

  it("passes no contact/name/address payload; US billing country is explicitly opt-in", async () => {
    const normal = harness();
    await normal.controller.ready;
    await normal.controller.submit();
    expect(normal.fields.submit.mock.calls).toEqual([[]]);
    expect(normal.createOrder.mock.calls).toEqual([[]]);
    const us = harness({ billingCountryUS: true });
    await us.controller.ready;
    await us.controller.submit();
    expect(us.fields.submit.mock.calls).toEqual([[{ billingAddress: { countryCode: "US" } }]]);
    expect(us.verify.mock.calls).toEqual([[{ orderID: ORDER_ID }]]);
    expect(Object.keys(us.onVerified.mock.calls[0][0])).toEqual(["orderID"]);
  });

  it("sanitizes parent order creation failure and allows retry, not a false success", async () => {
    const h = harness();
    h.createOrder.mockImplementationOnce(() => { throw { message: "PRIVATE SNAPSHOT" }; });
    await h.controller.ready;
    expect(await h.controller.submit()).toEqual({ status: "error" });
    expect(h.onError).toHaveBeenCalledWith(TIRZEPATIDE_LP_CARD_ERROR_MESSAGE);
    expect(h.verify).not.toHaveBeenCalled();
    expect(await h.controller.submit()).toEqual({ status: "verified", orderID: ORDER_ID });
  });

  it("presentation callback errors cannot leak, unlock duplicate work, or override verified state", async () => {
    const h = harness({
      onBusy: () => { throw new Error("PRIVATE UI ERROR"); },
      onVerified: () => { throw new Error("PRIVATE UI ERROR"); },
    });
    await h.controller.ready;
    expect(await h.controller.submit()).toEqual({ status: "verified", orderID: ORDER_ID });
    expect(h.controller.getState()).toEqual({ status: "verified", busy: false, canSubmit: false });
    expect(h.onError).not.toHaveBeenCalled();
  });

  it("snapshots caller selectors and protects exposed controller/state against mutation", async () => {
    const containers = { number: "#original", expiry: "#expiry", cvc: "#cvc" };
    const h = harness({ containers });
    containers.number = "#changed";
    await h.controller.ready;
    expect(h.renderNumber).toHaveBeenCalledWith("#original");
    expect(Object.isFrozen(h.controller)).toBe(true);
    expect(Object.isFrozen(h.controller.getState())).toBe(true);
    expect(Object.isFrozen(await h.controller.ready)).toBe(true);
  });
});
