import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { beforeTirzepatideLpNetvalve } from "./fixtures/tirzepatideLpNetvalveDelta";
import { beforeTirzepatideLpPart1Content } from "./fixtures/tirzepatideLpPart1ContentDelta";
import { generateTirzepatideDocuments } from "./tirzepatideLpDocuments";
import { validateTirzepatideMedical } from "./tirzepatideLpMedical";
import { tirzepatidePaidPayload, validateTirzepatidePhase1, type TirzepatidePaymentReference } from "./tirzepatideLpModel";

const tirzepatideDummyPhase1 = {
  first_name: "Test", last_name: "Tirzepatide", email: "test+tirz@medmethoddirect.com", phone: "(555) 555-0100",
  date_of_birth: "1985-01-15", state: "Georgia", biological_sex: "Female", primary_goal: "Sustainable Weight Loss",
  pregnancy_breastfeeding: "No", height_feet: 5, height_inches: 6, weight_lbs: 200, goal_weight_lbs: 160,
  medical_conditions: [], recent_upcoming_surgery: "No", surgery_details: "", prior_glp1_use: "Never Taken",
  medication_choice: "Tirzepatide", plan: "monthly", shipping_address_line1: "123 Test Street",
  shipping_address_line2: "", shipping_city: "Atlanta", shipping_state: "Georgia", shipping_zip: "30301",
};
const phase1 = validateTirzepatidePhase1(tirzepatideDummyPhase1);
const orderId = "00000000-0000-4000-8000-000000000001";
const timestamp = "2026-12-08T16:00:00.000Z";
const reference: TirzepatidePaymentReference = {
  order_id: "NV00000000000040008000000000000001", capture_id: "12345",
  amount_cents: 16134, shipping_fee_cents: 1234, currency: "USD", environment: "live",
  paid_at: timestamp, capture_status: "COMPLETED", is_test: false, payment_processor: "netvalve",
};
const html = beforeTirzepatideLpPart1Content(readFileSync(new URL("../client/public/tirzepatide-lp.html", import.meta.url), "utf8"));
const delta = JSON.parse(readFileSync(new URL("./fixtures/tirzepatideLpNetvalveDelta.json", import.meta.url), "utf8"));
const sha = (value: string) => createHash("sha256").update(value).digest("hex");

describe("LP-only NetValve integration boundaries", () => {
  it("identifies Corepay as processor and NetValve as gateway only for trusted NetValve references", () => {
    const result = tirzepatidePaidPayload(phase1, orderId, reference, timestamp);
    expect(result).toMatchObject({ payment_processor: "corepay", payment_gateway: "netvalve", payment_transaction_id: "12345", amount_paid: "161.34", shipping_fee: "12.34" });
    const legacy = tirzepatidePaidPayload(phase1, orderId, { ...reference, payment_processor: undefined, order_id: "PAYPALORDER", capture_id: "PAYPALCAPTURE" }, timestamp);
    expect(legacy.payment_processor).toBe("paypal");
    expect(legacy).not.toHaveProperty("payment_gateway");
  });

  it.each(["1", "12345", "9223372036854775807"])("accepts native decimal transaction ID %s without PayPal padding", capture_id => {
    expect(tirzepatidePaidPayload(phase1, orderId, { ...reference, capture_id }, timestamp).payment_transaction_id).toBe(capture_id);
  });
  it.each(["0", "-1", "1.0", "1e5", "012345", "12345 ", "ABCDEF", "123456789012345678901"])("rejects malformed NetValve transaction ID %s", capture_id => {
    expect(() => tirzepatidePaidPayload(phase1, orderId, { ...reference, capture_id }, timestamp)).toThrow("verified live payment");
  });
  it.each([
    { environment: "sandbox" }, { is_test: true }, { capture_status: "PENDING" }, { capture_status: "DECLINED" },
    { amount_cents: 16133 }, { shipping_fee_cents: 1235 }, { currency: "EUR" }, { payment_processor: "corepay" },
  ])("keeps the clinical mapper closed for invalid or Sandbox references %j", change => {
    expect(() => tirzepatidePaidPayload(phase1, orderId, { ...reference, ...change } as TirzepatidePaymentReference, timestamp)).toThrow("verified live payment");
  });

  it.each(["payment_processor", "payment_gateway", "netvalvePaymentToken", "siteId", "cardNumber", "cardCvv"])("never accepts %s from the patient snapshot", key => {
    expect(() => validateTirzepatidePhase1({ ...tirzepatideDummyPhase1, [key]: "untrusted" })).toThrow();
  });

  it("does not generate or prepare clinical PDFs from a Sandbox NetValve payment", async () => {
    const medical = validateTirzepatideMedical({
      current_medications: [], medications_none: true, allergies_text: "", allergies_none: true,
      gastroparesis: "No", kidney_disease: "No", diabetic_retinopathy: "No", prior_weight_loss_surgery: "No",
      weight_loss_surgery_type: "", weight_loss_surgery_when: "", pregnancy_plans: "No", contraception: "Not applicable",
      flagged_details: {}, optional_notes: "", consent_telehealth: true, consent_compounded: true, consent_terms_privacy: true,
      signature_typed_name: "Test Tirzepatide",
    }, phase1);
    const prepare = vi.fn();
    await expect(generateTirzepatideDocuments({ phase1, medical, order_id: orderId, payment: { ...reference, environment: "sandbox", is_test: true }, submitted_at: timestamp }, { prepare }, "https://medmethoddirect.com")).rejects.toThrow("verified live payment");
    expect(prepare).not.toHaveBeenCalled();
  });

  it("changes exactly nine unique payment-only fragments and reconstructs the complete approved graphics checkpoint", () => {
    expect(delta.patches).toHaveLength(9);
    expect(sha(html)).toBe(delta.afterSHA256);
    const original = beforeTirzepatideLpNetvalve(html);
    expect(sha(original)).toBe("86eca4082a9b8a1ed2ce564d3b5c32fe8554d66f89396c64c125b8098e0acba0");
    for (const patch of delta.patches) {
      expect(patch.before.split("\n")).toHaveLength(2);
      expect(patch.after.endsWith("\n")).toBe(true);
      expect(html.split(patch.after)).toHaveLength(2);
    }
    expect(html).toContain("Corepay / NetValve Sandbox · Secure card fields. No real charge.");
    expect(html).not.toContain("Card details are handled only by PayPal");
    expect(html).toContain("Simulated checkout — no payment transaction or charge. Dummy card display only.");
    expect(html).toContain("Expiry (MM/YYYY)");
    expect(html).toContain('receipt.status === "COMPLETED" && receipt.provider === "netvalve" && receipt.mode === "sandbox" && receipt.is_test === true');
    expect(html).toContain("SANDBOX TEST — no real charge, clinical submission or patient messages.");
    expect(html).toContain("Sandbox payment verified — no real charge");
    expect(beforeTirzepatideLpNetvalve(original)).toBe(original);
    expect(() => beforeTirzepatideLpNetvalve(html + " ")).toThrow("Unrecognized");
    expect(() => beforeTirzepatideLpNetvalve(html.replace("No real charge.", "Unapproved edit."))).toThrow("Unrecognized");
  });

  it("wires only NetValve for new normal checkouts and leaves the simulated factory intact", () => {
    const source = readFileSync(new URL("../client/tirzepatide-lp-transport.ts", import.meta.url), "utf8");
    const entrypoint = source.slice(source.indexOf("// Official tRPC + SuperJSON only."));
    expect(entrypoint).toContain("createNormal: () => createTirzepatideLpNetvalveTransport({");
    expect(entrypoint).toContain("createSimulated: () => createTirzepatideDemoSimulationTransport({");
    expect(entrypoint).not.toContain("createTirzepatideLpTransport({");
    expect(entrypoint).toContain('url: "/api/tirzepatide-lp/trpc"');
    expect(entrypoint).toContain('methodOverride: "POST"');
    expect(entrypoint).not.toMatch(/NETVALVE_SANDBOX_(?:API_KEY|CLIENT_ID|SITE_ID)/);
  });
});
