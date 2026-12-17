import { describe, expect, it } from "vitest";
import type { DeferredPaymentRow } from "../shared/tirzepatideDeferred";
import { deferredEmailContent } from "./tirzepatideLpDeferredNotifications";
const row: DeferredPaymentRow = { orderId: "00000000-0000-4000-8000-000000000001", name: "Synthetic Patient", email: "synthetic@example.invalid", phone: "", plan: "monthly", medicationCents: 14900, shippingCents: 2500, totalCents: 17400, currency: "USD", environment: "sandbox", status: "pending_medical_review", card: { brand: "visa", last4: "1111" }, transactionId: null, createdAt: 1, medicalSubmitted: false, medicalApproved: false, canApprove: false, canReject: true, canRecordMedicalApproval: false, activities: [], notifications: [] };
describe("separate deferred order/payment messages", () => {
  it("has a stable order key and explicitly states no checkout payment, authorization or hold", () => {
    const result = deferredEmailContent(row, "order_received");
    expect(result.key).toBe(`${row.orderId}:order_received:v1`);
    expect(result.subject).toBe("MedMethod Direct — order received");
    expect(result.text).toContain("No payment, authorization or funds hold");
    expect(result.text).toContain("$174.00 USD"); expect(result.text).toContain("$25.00 USD shipping");
    expect(result.text).toContain("Only after medical approval");
    expect(result.text).not.toContain("1111"); expect(result.text).not.toContain("synthetic@example.invalid");
  });
  it.each(["awaiting_card_setup", "setup_uncertain", "rejected", "legacy_unpaid"] as const)("does not claim order enrollment in %s", status => {
    expect(() => deferredEmailContent({ ...row, status }, "order_received")).toThrow();
  });
  it("does not claim a saved card with absent metadata", () => { expect(() => deferredEmailContent({ ...row, card: null }, "order_received")).toThrow(); });
  it.each(["pending_medical_review", "pending_approval", "charge_uncertain", "declined", "rejected"] as const)("does not confirm payment in %s", status => {
    expect(() => deferredEmailContent({ ...row, status }, "payment_received")).toThrow();
  });
  it("confirms the verified exact total only, without prescription or shipping promises", () => {
    const result = deferredEmailContent({ ...row, status: "paid" }, "payment_received");
    expect(result.key).toBe(`${row.orderId}:payment_received:v1`);
    expect(result.text).toContain("$174.00 USD"); expect(result.text).toContain("$25.00 USD shipping");
    expect(result.text).toContain("confirms payment only");
  });
  it.each([-1, 1.5, 99999])("rejects invalid shipping cents %#", shippingCents => { expect(() => deferredEmailContent({ ...row, shippingCents }, "order_received")).toThrow(); });
});
