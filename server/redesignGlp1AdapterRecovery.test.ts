import { describe, expect, it, vi } from "vitest";
import { createTirzepatideLpNetvalveTransport, type RedesignRecovery } from "../client/src/redesign/components/glp1-intake-transport";
import { validateRedesignGlp1Phase1 } from "../client/src/redesign/components/glp1-intake-validation";

const phase1 = {
  first_name: "Synthetic", last_name: "Patient", email: "synthetic@example.invalid", phone: "+14045550123", date_of_birth: "1985-01-15",
  state: "Georgia", biological_sex: "Female", primary_goal: "Improve Metabolic Health", pregnancy_breastfeeding: "No",
  height_feet: 5, height_inches: 6, weight_lbs: 220, goal_weight_lbs: 170, medical_conditions: [],
  recent_upcoming_surgery: "No", surgery_details: "", prior_glp1_use: "Never Taken", medication_choice: "semaglutide",
  drug: "semaglutide", plan: "monthly", size: "", source: "redesign", shipping_address_line1: "123 Synthetic St",
  shipping_address_line2: "", shipping_city: "Atlanta", shipping_state: "Georgia", shipping_zip: "30301", care_selection: "weight-only",
};
const uuid = "c2b48b7a-1155-4c1a-983a-2e759ea38ee8";
const internal = "8f6b970b-2f78-4ae4-826c-e6b985ffac83";
const order = { internalOrderUUID: internal, paypalOrderId: "NV" + internal.replace(/-/g, "").toUpperCase(), paymentToken: "a".repeat(43), amount: "154.00", shipping_fee: "25.00", mode: "sandbox" as const, is_test: true };
const auth = { clientCheckoutUUID: uuid, paymentToken: order.paymentToken, paypalOrderId: order.paypalOrderId };
const { paymentToken: _privateToken, ...publicOrder } = order;
const receipt = { ...publicOrder, status: "COMPLETED" as const, captureId: "100001", provider: "netvalve" as const };
function harness() {
  const rpc = { createOrder: { mutate: vi.fn() }, capture: { mutate: vi.fn() }, complete: { mutate: vi.fn(async () => ({ status: "completed" })) } };
  const browser = { document: {}, crypto: { randomUUID: vi.fn() } };
  const api = createTirzepatideLpNetvalveTransport({ rpc: rpc as any, browser: browser as any });
  return { api, rpc, browser };
}
const recovered = (status: RedesignRecovery["status"]): RedesignRecovery => ({ status, phase1, auth, order, ...(status === "paid" || status === "completed" ? { receipt } : {}) });

describe("Real isolated adapter recovery without a provider or database", () => {
  it.each(["paid", "completed"] as const)("adopts %s without create, capture, SDK or a new identity", async status => {
    const h = harness(); h.api.adoptRecovery(recovered(status));
    expect(h.api.getReceipt()).toEqual(receipt);
    expect(await h.api.submit(phase1)).toEqual({ status: "blocked", reason: "verified" });
    expect(h.rpc.createOrder.mutate).not.toHaveBeenCalled(); expect(h.rpc.capture.mutate).not.toHaveBeenCalled();
    expect(h.browser.crypto.randomUUID).not.toHaveBeenCalled();
  });
  it("locks a pending outcome without starting another payment", async () => {
    const h = harness(); h.api.adoptRecovery(recovered("pending"));
    expect(h.api.getReceipt()).toBeNull();
    expect(await h.api.submit(phase1)).toEqual({ status: "blocked", reason: "uncertain" });
    expect(h.rpc.capture.mutate).not.toHaveBeenCalled();
    h.api.adoptRecovery(recovered("paid")); expect(h.api.getReceipt()).toEqual(receipt);
  });
  it.each(["ready", "declined"] as const)("retains %s identity but cannot submit without secure fields", async status => {
    const h = harness(); h.api.adoptRecovery(recovered(status));
    expect(await h.api.submit(phase1)).toEqual({ status: "blocked", reason: "not-ready" });
    expect(h.rpc.createOrder.mutate).not.toHaveBeenCalled(); expect(h.rpc.capture.mutate).not.toHaveBeenCalled();
  });
  it.each([
    { receipt: { ...receipt, amount: "1.00" } }, { receipt: { ...receipt, shipping_fee: "0.00" } },
    { receipt: { ...receipt, simulated: true } }, { auth: { ...auth, paymentToken: "b".repeat(43) } },
    { order: { ...order, mode: "live" } }, { phase1: { ...phase1, date_of_birth: "2015-01-01" } },
    { phase1: { ...phase1, shipping_state: "Florida" } },
  ])("rejects a mismatched recovery envelope: %j", change => {
    expect(() => harness().api.adoptRecovery({ ...recovered("paid"), ...change } as any)).toThrow();
  });
  it("cannot replace an adopted order with another checkout", () => {
    const h = harness(); h.api.adoptRecovery(recovered("pending"));
    expect(() => h.api.adoptRecovery({ ...recovered("paid"), auth: { ...auth, clientCheckoutUUID: internal } })).toThrow();
  });
  it("completed review returns its existing completion without another submission", async () => {
    const h = harness(); h.api.adoptRecovery(recovered("completed"));
    expect(await h.api.complete({})).toEqual({ status: "completed" });
    expect(h.rpc.complete.mutate).not.toHaveBeenCalled();
  });
  it("medical completion single-flights and never recaptures", async () => {
    const h = harness(); h.api.adoptRecovery(recovered("paid"));
    let resolve!: (value: any) => void;
    h.rpc.complete.mutate.mockImplementation(() => new Promise(r => { resolve = r; }));
    const first = h.api.complete({ signature: "Synthetic Patient" });
    await expect(h.api.complete({})).rejects.toThrow();
    resolve({ status: "completed" }); await first;
    expect(h.rpc.complete.mutate).toHaveBeenCalledTimes(1); expect(h.rpc.capture.mutate).not.toHaveBeenCalled();
  });
});
describe("Pure browser checkout revalidation", () => {
  it("retains all collected answers and compound context", () => { expect(validateRedesignGlp1Phase1(phase1)).toEqual(phase1); });
  it.each(["1985-02-30", "2015-01-01"])("blocks invalid or underage DOB %s", dob => { expect(() => validateRedesignGlp1Phase1({ ...phase1, date_of_birth: dob })).toThrow(); });
  it("uses the exact underage message", () => { expect(() => validateRedesignGlp1Phase1({ ...phase1, date_of_birth: "2015-01-01" })).toThrow("You must be 18 or older to use MedMethod Direct."); });
  it.each([{ height_feet: 2 }, { height_feet: 5.5 }, { height_inches: 12 }, { weight_lbs: 49 }, { weight_lbs: 901 }, { shipping_state: "Florida" }, { drug: "wegovy-pen" }, { plan: "quarter", size: "30ml" }, { card_number: "FORBIDDEN" }])("rejects invalid checkout answer %j", patch => { expect(() => validateRedesignGlp1Phase1({ ...phase1, ...patch })).toThrow(); });
});
