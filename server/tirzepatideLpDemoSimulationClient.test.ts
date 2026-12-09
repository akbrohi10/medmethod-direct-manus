import { afterEach, describe, expect, it, vi } from "vitest";
import { createTirzepatideDemoSimulationTransport, type TirzepatideDemoSimulationRpc } from "../client/tirzepatide-lp-demo-simulation";
import type { TirzepatidePhase1 } from "./tirzepatideLpModel";
import type { TirzepatideLpReceipt } from "./tirzepatideLpPayment";

const UUID = "10000000-0000-4000-8000-000000000001";
const INTERNAL = "10000000-0000-4000-8000-000000000002";
const PHASE1: TirzepatidePhase1 = {first_name: "Demo", last_name: "Patient", email: "demo.patient@example.com", phone: "+14045550123",
  date_of_birth: "1985-01-15", state: "Georgia", biological_sex: "Female", primary_goal: "Sustainable Weight Loss", pregnancy_breastfeeding: "No",
  height_feet: 5, height_inches: 5, weight_lbs: 190, goal_weight_lbs: 155, medical_conditions: [], recent_upcoming_surgery: "No", surgery_details: "",
  prior_glp1_use: "Never Taken", medication_choice: "Tirzepatide", plan: "monthly", shipping_address_line1: "123 Demo St", shipping_address_line2: "",
  shipping_city: "Atlanta", shipping_state: "Georgia", shipping_zip: "30301"};
const AUTH = {clientCheckoutUUID: UUID, paymentToken: "a".repeat(43), paypalOrderId: "DEMONOPAYMENT"};
const RECEIPT: TirzepatideLpReceipt = {internalOrderUUID: INTERNAL, paypalOrderId: "DEMONOPAYMENT", captureId: null,
  amount: "174.00", shipping_fee: "25.00", mode: "sandbox", is_test: true, status: "COMPLETED", simulated: true, payment_verified: false};
function harness(onConfirmedPayment?: Parameters<typeof createTirzepatideDemoSimulationTransport>[0]["onConfirmedPayment"]) {
  const rpc = {quote: {query: vi.fn(async () => ({served: true, state: "Georgia", plan: "monthly" as const, medication_cents: 14900, shipping_fee: "25.00", total: "174.00"}))},
    demoCheckout: {mutate: vi.fn(async () => ({receipt: RECEIPT, auth: AUTH}))},
    demoComplete: {mutate: vi.fn(async () => ({status: "completed" as const}))}};
  const onBusy = vi.fn(), onError = vi.fn(), onVerified = vi.fn();
  const dependencies = {containers: {number: "#not-accessed", expiry: "#not-accessed", cvc: "#not-accessed"}, getPhase1: vi.fn(() => PHASE1), onBusy, onError, onVerified};
  const api = createTirzepatideDemoSimulationTransport({rpc: rpc satisfies TirzepatideDemoSimulationRpc, randomUUID: () => UUID, onConfirmedPayment});
  return {api, rpc, dependencies, onBusy, onError, onVerified};
}
afterEach(() => {vi.unstubAllGlobals(); vi.restoreAllMocks();});
describe("approved fast walkthrough client", () => {
  it("creates no work before initialization or a click", async () => {
    const h = harness(); expect(Object.isFrozen(h.api)).toBe(true); expect(h.api.getReceipt()).toBeNull();
    expect(await h.api.submit(PHASE1)).toEqual({status: "blocked", reason: "not-ready"});
    expect(h.rpc.demoCheckout.mutate).not.toHaveBeenCalled();
    expect(await h.api.init(h.dependencies)).toEqual({status: "ready"});
    expect(h.rpc.demoCheckout.mutate).not.toHaveBeenCalled();
  });
  it("submits only Phase 1 to the demo RPC and returns an explicitly unverified simulated receipt", async () => {
    const h = harness(); await h.api.init(h.dependencies);
    expect(await h.api.submit(PHASE1)).toEqual({status: "verified", orderID: "DEMONOPAYMENT"});
    expect(h.rpc.demoCheckout.mutate).toHaveBeenCalledWith({checkout_uuid: UUID, phase1: PHASE1});
    expect(h.api.getReceipt()).toEqual(RECEIPT); expect(h.api.getReceipt()?.captureId).toBeNull();
    expect(Object.isFrozen(h.api.getReceipt())).toBe(true); expect(h.onVerified).toHaveBeenCalledOnce();
    expect(await h.api.submit(PHASE1)).toEqual({status: "blocked", reason: "verified"});
    expect(h.rpc.demoCheckout.mutate).toHaveBeenCalledOnce();
  });
  it("blocks rapid duplicate clicks while a demo save is in flight", async () => {
    const h = harness(); let resolve!: (v: {receipt: TirzepatideLpReceipt; auth: typeof AUTH}) => void;
    h.rpc.demoCheckout.mutate.mockImplementation(() => new Promise(done => {resolve = done;}));
    await h.api.init(h.dependencies); const first = h.api.submit(PHASE1);
    expect(await h.api.submit(PHASE1)).toEqual({status: "blocked", reason: "busy"});
    resolve({receipt: RECEIPT, auth: AUTH}); expect((await first).status).toBe("verified");
    expect(h.rpc.demoCheckout.mutate).toHaveBeenCalledOnce();
  });
  it("retains one UUID and immutable snapshot after a lost demo acknowledgement", async () => {
    const h = harness(); h.rpc.demoCheckout.mutate.mockRejectedValueOnce(new Error("sensitive payload"));
    await h.api.init(h.dependencies); expect((await h.api.submit(PHASE1)).status).toBe("error");
    expect((await h.api.submit({...PHASE1, shipping_city: "late edit"})).status).toBe("verified");
    expect(h.rpc.demoCheckout.mutate.mock.calls[0]).toEqual(h.rpc.demoCheckout.mutate.mock.calls[1]);
    expect(h.onError).toHaveBeenCalledWith("The demo walkthrough could not be completed. No payment or clinical submission was made.");
  });
  it.each([{...RECEIPT, mode: "live"}, {...RECEIPT, is_test: false}, {...RECEIPT, simulated: undefined},
    {...RECEIPT, payment_verified: true}, {...RECEIPT, captureId: "REALCAPTURE"}, {...RECEIPT, status: "PENDING"}])("rejects any receipt that could imply a real capture", async value => {
    const h = harness(); h.rpc.demoCheckout.mutate.mockResolvedValue({receipt: value as TirzepatideLpReceipt, auth: AUTH});
    await h.api.init(h.dependencies); expect((await h.api.submit(PHASE1)).status).toBe("error");
    expect(h.api.getReceipt()).toBeNull(); expect(h.onVerified).not.toHaveBeenCalled();
  });
  it("never accepts card details in Phase 1", async () => {
    const h = harness(); await h.api.init(h.dependencies);
    expect((await h.api.submit({...PHASE1, card_number: "NOT-A-CARD"})).status).toBe("error");
    expect(h.rpc.demoCheckout.mutate).not.toHaveBeenCalled();
  });
  it("keeps the real server shipping calculator and exact unserved response", async () => {
    const h = harness(); const unserved = {served: false, state: "California", plan: "monthly" as const, medication_cents: 14900, shipping_fee: "0.00", total: "0.00",
      message: "We don't ship to California yet. Questions? Call our Care Team at (888) 362-7011."};
    h.rpc.quote.query.mockResolvedValue(unserved);
    expect(await h.api.quote({state: "California", plan: "monthly"})).toEqual(unserved);
    expect(h.rpc.quote.query).toHaveBeenCalledWith({state: "California", plan: "monthly"});
  });
  it("requires simulated checkout first, clones medical input and completes only once", async () => {
    const h = harness(); await expect(h.api.complete({})).rejects.toThrow(); await h.api.init(h.dependencies); await h.api.submit(PHASE1);
    const medical = {optional_notes: "Demo only"}; expect(await h.api.complete(medical)).toEqual({status: "completed"});
    expect(h.rpc.demoComplete.mutate).toHaveBeenCalledWith({auth: AUTH, medical});
    await h.api.complete(medical); expect(h.rpc.demoComplete.mutate).toHaveBeenCalledOnce();
  });
  it("cannot restore or resume a patient record", async () => {
    const h = harness(); await expect(h.api.restore("patient capability")).rejects.toThrow(); await expect(h.api.resume("patient capability")).rejects.toThrow();
    expect(h.rpc.demoCheckout.mutate).not.toHaveBeenCalled();
  });
  it("touches no provider, card DOM, browser storage or tracker API", async () => {
    const forbidden = vi.fn(() => {throw new Error("forbidden");});
    vi.stubGlobal("fetch", forbidden); vi.stubGlobal("paypal", {CardFields: forbidden}); vi.stubGlobal("document", {querySelector: forbidden});
    vi.stubGlobal("localStorage", {setItem: forbidden}); vi.stubGlobal("sessionStorage", {setItem: forbidden});
    vi.stubGlobal("fbq", forbidden); vi.stubGlobal("hj", forbidden); vi.stubGlobal("gtag", forbidden);
    const h = harness(); await h.api.init(h.dependencies); await h.api.submit(PHASE1); await h.api.complete({});
    expect(forbidden).not.toHaveBeenCalled();
  });
});

describe("demo factory-only confirmed-payment hook", () => {
  it("waits for validated simulation and runs once before onVerified with no tracking network", async () => {
    const forbidden = vi.fn(() => { throw new Error("Tracking forbidden"); });
    for (const key of ["fetch", "fbq", "gtag", "hj", "XMLHttpRequest"]) vi.stubGlobal(key, forbidden);
    vi.stubGlobal("navigator", {sendBeacon: forbidden});
    const sequence: string[] = [];
    const onConfirmedPayment = vi.fn(() => { sequence.push("confirmed"); });
    const h = harness(onConfirmedPayment);
    h.onVerified.mockImplementation(() => { sequence.push("verified"); });
    expect(h.dependencies).not.toHaveProperty("onConfirmedPayment");
    expect(await h.api.submit(PHASE1)).toEqual({status: "blocked", reason: "not-ready"});
    expect(onConfirmedPayment).not.toHaveBeenCalled();
    await h.api.init(h.dependencies);
    expect(onConfirmedPayment).not.toHaveBeenCalled();
    let resolve!: (value: {receipt: TirzepatideLpReceipt; auth: typeof AUTH}) => void;
    h.rpc.demoCheckout.mutate.mockImplementation(() => new Promise(done => { resolve = done; }));
    const first = h.api.submit(PHASE1);
    expect(h.rpc.demoCheckout.mutate).toHaveBeenCalledOnce();
    expect(onConfirmedPayment).not.toHaveBeenCalled();
    expect(h.onVerified).not.toHaveBeenCalled();
    expect(await h.api.submit(PHASE1)).toEqual({status: "blocked", reason: "busy"});
    expect(onConfirmedPayment).not.toHaveBeenCalled();
    resolve({receipt: RECEIPT, auth: AUTH});
    expect(await first).toEqual({status: "verified", orderID: "DEMONOPAYMENT"});
    expect(sequence).toEqual(["confirmed", "verified"]);
    expect(onConfirmedPayment).toHaveBeenCalledOnce();
    expect(onConfirmedPayment).toHaveBeenCalledWith(RECEIPT);
    const confirmed = onConfirmedPayment.mock.calls[0][0];
    expect(confirmed).toBe(h.api.getReceipt());
    expect(Object.isFrozen(confirmed)).toBe(true);
    expect(confirmed).toMatchObject({simulated: true, payment_verified: false, captureId: null});
    expect(confirmed).not.toHaveProperty("paymentToken");
    expect(await h.api.submit(PHASE1)).toEqual({status: "blocked", reason: "verified"});
    await h.api.complete({});
    await h.api.complete({});
    await expect(h.api.restore("saved capability")).rejects.toThrow();
    await expect(h.api.resume("saved capability")).rejects.toThrow();
    expect(onConfirmedPayment).toHaveBeenCalledOnce();
    expect(h.onVerified).toHaveBeenCalledOnce();
    expect(forbidden).not.toHaveBeenCalled();
  });

  it.each([
    {receipt: {...RECEIPT, status: "PENDING"}},
    {receipt: {...RECEIPT, status: "DECLINED"}},
    {receipt: {...RECEIPT, mode: "live"}},
    {receipt: {...RECEIPT, is_test: false}},
    {receipt: {...RECEIPT, simulated: false}},
    {receipt: {...RECEIPT, payment_verified: true}},
    {receipt: {...RECEIPT, captureId: "REALCAPTURE"}},
    {receipt: {...RECEIPT, paypalOrderId: "OTHERORDER"}},
    {receipt: {...RECEIPT, internalOrderUUID: "invalid"}},
    {receipt: {...RECEIPT, amount: "0.001"}},
    {receipt: {...RECEIPT, shipping_fee: "invalid"}},
    {auth: {...AUTH, clientCheckoutUUID: INTERNAL}},
    {auth: {...AUTH, paypalOrderId: "OTHERORDER"}},
    {auth: {...AUTH, paymentToken: "invalid"}},
  ])("never confirms invalid simulation or mismatched auth %#", async invalid => {
    const onConfirmedPayment = vi.fn();
    const h = harness(onConfirmedPayment);
    h.rpc.demoCheckout.mutate.mockResolvedValue({...{receipt: RECEIPT, auth: AUTH}, ...invalid} as {receipt: TirzepatideLpReceipt; auth: typeof AUTH});
    await h.api.init(h.dependencies);
    expect(await h.api.submit(PHASE1)).toEqual({status: "error"});
    expect(onConfirmedPayment).not.toHaveBeenCalled();
    expect(h.onVerified).not.toHaveBeenCalled();
    expect(h.api.getReceipt()).toBeNull();
    await expect(h.api.complete({})).rejects.toThrow();
    expect(onConfirmedPayment).not.toHaveBeenCalled();
  });

  it("never confirms rejected simulation or restore/resume without checkout", async () => {
    const onConfirmedPayment = vi.fn();
    const h = harness(onConfirmedPayment);
    h.rpc.demoCheckout.mutate.mockRejectedValue(new Error("Lost simulation acknowledgement"));
    await h.api.init(h.dependencies);
    expect((await h.api.submit(PHASE1)).status).toBe("error");
    await expect(h.api.restore("saved capability")).rejects.toThrow();
    await expect(h.api.resume("saved capability")).rejects.toThrow();
    expect(onConfirmedPayment).not.toHaveBeenCalled();
    expect(h.onVerified).not.toHaveBeenCalled();
  });

  it.each(["throw", "reject", "pending"] as const)("a %s hook cannot delay or fail successful simulation", async behavior => {
    const sequence: string[] = [];
    let resolve!: () => void;
    const pending = new Promise<void>(done => { resolve = done; });
    const onConfirmedPayment = vi.fn(() => {
      sequence.push("confirmed");
      if (behavior === "throw") throw new Error("Measurement failed");
      if (behavior === "reject") return Promise.reject(new Error("Measurement failed"));
      return pending;
    });
    const h = harness(onConfirmedPayment);
    h.onVerified.mockImplementation(() => { sequence.push("verified"); });
    await h.api.init(h.dependencies);
    expect(await h.api.submit(PHASE1)).toEqual({status: "verified", orderID: "DEMONOPAYMENT"});
    expect(sequence).toEqual(["confirmed", "verified"]);
    expect(onConfirmedPayment).toHaveBeenCalledOnce();
    expect(h.onError).not.toHaveBeenCalled();
    expect(h.onBusy).toHaveBeenLastCalledWith(false);
    expect(h.api.getReceipt()).toEqual(RECEIPT);
    expect(await h.api.complete({})).toEqual({status: "completed"});
    resolve();
  });
});
