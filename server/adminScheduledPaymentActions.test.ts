import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
const pending = vi.hoisted(() => ({ cancel: false, reschedule: false }));
vi.mock("@/lib/trpc", () => ({ trpc: { stripe: {
  cancelScheduledPayment: { useMutation: () => ({ isPending: pending.cancel, mutate: vi.fn() }) },
  rescheduleCancelledPayment: { useMutation: () => ({ isPending: pending.reschedule, mutate: vi.fn() }) },
} } }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
import AdminScheduledPaymentActions, { canCancelFutureCharge, isFutureChargeCancelled } from "../client/src/components/AdminScheduledPaymentActions";
function markup(status = "deposit_paid", uid: string | null = null, amount = 14900) {
  return renderToStaticMarkup(React.createElement(AdminScheduledPaymentActions, { paymentId: 9001, patientName: "QA Patient", status, remainingAmount: amount, scheduledUid: uid, onChanged() {} }));
}
describe("Admin future-charge cancellation control", () => {
  afterEach(() => { pending.cancel = false; pending.reschedule = false; });
  it.each(["cancel", "reschedule"] as const)("disables cancellation while %s is pending", kind => {
    pending[kind] = true;
    expect(markup()).toContain('disabled=""');
  });
  it.each(["deposit_paid", "failed"])("shows cancellation for an unpaid %s balance even without a cron UID", status => { expect(markup(status)).toContain("Cancel scheduled payment"); });
  it.each(["fully_paid", "pending"])("never offers cancellation for %s records", status => { expect(markup(status)).toBe(""); });
  it.each([0, -100])("does not offer cancellation for a nonpositive remaining amount: %s", amount => { expect(canCancelFutureCharge("deposit_paid", amount)).toBe(false); });
  it("offers cancellation for both provider schedule markers", () => { for (const uid of ["paypal-sweep-9001-123", "stripe-task-123"]) expect(markup("deposit_paid", uid)).toContain("Cancel scheduled payment"); });
  it("shows a durable cancelled state and only explicit rescheduling", () => {
    const html = markup("deposit_paid", "cancelled-by-admin-123");
    expect(html).toContain("Future charge cancelled"); expect(html).toContain("Reschedule charge"); expect(html).not.toContain("Cancel scheduled payment");
  });
  it.each(["pending", "rescheduling"])("does not claim verified cancellation or offer rescheduling for %s provider cleanup", state => {
    const html = markup("deposit_paid", `cancelled-by-admin-${state}-123`);
    expect(html).toContain("Future charges blocked — cancellation needs review");
    expect(html).toContain("Recheck cancellation");
    expect(html).not.toContain("Future charge cancelled");
    expect(html).not.toContain("Reschedule charge");
  });
  it("does not conflate payment-completion markers with admin cancellation", () => { expect(isFutureChargeCancelled("cancelled-by-charge-123")).toBe(false); expect(isFutureChargeCancelled(null)).toBe(false); });
  it("requires exact admin cancellation prefix", () => { expect(isFutureChargeCancelled("cancelled-by-admin-123")).toBe(true); expect(isFutureChargeCancelled("paypal-sweep-123")).toBe(false); });
  it("keeps the existing admin page and limits integration to payment-row actions", () => {
    const page = readFileSync(path.resolve(import.meta.dirname, "../client/src/pages/AdminSettings.tsx"), "utf8");
    expect(page).toContain("<AdminScheduledPaymentActions"); expect(page).toContain("remainingAmount={p.remainingAmount}");
    expect(page).toContain("!isFutureChargeCancelled(p.scheduledChargePaymentCronTaskUid)");
    expect(page).toContain("paymentsQuery.refetch()");
  });
});
