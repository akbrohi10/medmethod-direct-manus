import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";

// Node-only harness: real React elements/component, local hook state and tRPC mocks.
// No jsdom/browser, provider, database or email imports are needed.
const harness = vi.hoisted(() => ({
  slots: [] as any[], cursor: 0,
  refetch: vi.fn(), mutateAsync: vi.fn(), query: vi.fn(), mutation: vi.fn(),
}));
vi.mock("react", async importOriginal => {
  const actual = await importOriginal<typeof import("react")>();
  return { ...actual,
    useState(initial: any) {
      const index = harness.cursor++;
      if (!(index in harness.slots)) harness.slots[index] = typeof initial === "function" ? initial() : initial;
      return [harness.slots[index], (value: any) => {
        harness.slots[index] = typeof value === "function" ? value(harness.slots[index]) : value;
      }];
    },
    useRef(initial: any) {
      const index = harness.cursor++;
      return harness.slots[index] ??= { current: initial };
    },
    useEffect(effect: () => any, deps: any[]) {
      const index = harness.cursor++;
      const previous = harness.slots[index];
      if (!previous || deps.some((dep, i) => dep !== previous[i])) { effect(); harness.slots[index] = deps; }
    },
  };
});
vi.mock("@/lib/trpc", () => ({ trpc: { paypal: {
  verifyBalance: { useQuery: (...args: any[]) => { harness.query(...args); return { refetch: harness.refetch }; } },
  retryDeclinedBalance: { useMutation: (...args: any[]) => { harness.mutation(...args); return { mutateAsync: harness.mutateAsync }; } },
} } }));
import AdminPayPalBalanceActions from "../client/src/components/AdminPayPalBalanceActions";
import {
  canRetryPayPalBalance, matchesPayPalVerification, payPalBalanceSnapshot, payPalBalanceStatus,
  type PayPalBalancePayment, type PayPalBalanceVerification,
} from "../client/src/lib/paypalBalanceDisplay";

const payment: PayPalBalancePayment = {
  id: 9001, patientName: "Synthetic QA Patient", status: "fully_paid", depositAmount: 5000,
  remainingAmount: 12345, paypalRemainingOrderId: "QA-DECLINED-ORDER", paypalMode: "live",
  paypalVaultToken: "synthetic-card-only", scheduledChargePaymentCronTaskUid: "cancelled-by-charge-qa",
  updatedAt: "2026-12-01T00:00:00.000Z",
};
const result = (overrides: Partial<PayPalBalanceVerification> = {}): PayPalBalanceVerification => ({
  paymentId: payment.id, mode: "live", outcome: "declined", depositStatus: "paid", depositAmount: 5000,
  balanceAmount: 12345, outstandingAmount: 12345, orderId: "QA-DECLINED-ORDER", captureId: "QA-DECLINED-CAPTURE",
  checkedAt: Date.parse("2026-12-23T12:34:56.000Z"), attemptedAt: Date.parse("2026-12-20T07:08:09.000Z"),
  retryAllowed: true, ...overrides,
});
const callbacks = () => ({ onVerified: vi.fn(), onChanged: vi.fn().mockResolvedValue({}) });
function setup(p = payment) {
  const props = { payment: { ...p }, revision: 12, ...callbacks() };
  let tree: React.ReactNode;
  const render = () => { harness.cursor = 0; tree = AdminPayPalBalanceActions(props); return renderToStaticMarkup(tree); };
  function text(node: any): string {
    if (node === null || node === undefined || typeof node === "boolean") return "";
    if (Array.isArray(node)) return node.map(text).join("");
    return typeof node === "object" ? text(node.props?.children) : String(node);
  }
  function elements(node: any): any[] {
    if (Array.isArray(node)) return node.flatMap(elements);
    if (!node || typeof node !== "object") return [];
    return [node, ...elements(node.props?.children)];
  }
  const button = (label: string) => elements(tree).find(node => node.type === "button" && text(node).includes(label));
  const click = async (label: string) => { const target = button(label); expect(target, label).toBeTruthy(); await target.props.onClick(); render(); };
  render();
  return { props, render, button, click };
}
async function verified(overrides: Partial<PayPalBalanceVerification> = {}, p = payment) {
  harness.refetch.mockResolvedValue({ data: result(overrides) });
  const view = setup(p); await view.click("Verify PayPal balance"); return view;
}
function deferred<T>() { let resolve!: (value: T) => void; let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((a, b) => { resolve = a; reject = b; }); return { promise, resolve, reject }; }

beforeEach(() => { harness.slots = []; harness.cursor = 0; vi.clearAllMocks(); });

describe("Admin PayPal balance actual component", () => {
  it("mounts without RPC calls and labels a legacy fully-paid record as unverified", () => {
    const view = setup();
    expect(harness.refetch).not.toHaveBeenCalled(); expect(harness.mutateAsync).not.toHaveBeenCalled();
    expect(harness.query).toHaveBeenCalledWith({ paymentId: 9001 }, expect.objectContaining({ enabled: false, retry: false, refetchOnWindowFocus: false, refetchOnReconnect: false, refetchOnMount: false }));
    expect(harness.mutation).toHaveBeenCalledWith({ retry: false });
    expect(view.render()).toContain("Recorded fully paid — unverified");
    expect(view.render()).not.toContain("Paid in full"); expect(view.button("Retry declined")).toBeUndefined();
  });
  it("explicitly verifies decline, deposit, exact balance and UTC verification/attempt timestamps", async () => {
    const view = await verified();
    const html = view.render();
    expect(harness.refetch).toHaveBeenCalledTimes(1); expect(harness.mutateAsync).not.toHaveBeenCalled();
    expect(html).toContain("Deposit paid: $50.00"); expect(html).toContain("Balance $123.45 unpaid");
    expect(html).toContain("Balance declined — unpaid"); expect(html).toContain("2026-12-23T12:34:56.000Z");
    expect(html).toContain("2026-12-20T07:08:09.000Z");
    expect(view.props.onVerified).toHaveBeenLastCalledWith(result(), payPalBalanceSnapshot(payment), 12);
  });
  it.each(["paid", "pending", "unknown", "cancelled", "not_attempted"] as const)("never offers a charge for %s", async outcome => {
    const view = await verified({ outcome, retryAllowed: true, ...(outcome === "paid" ? { outstandingAmount: 0 } : {}) });
    expect(view.button("Retry declined")).toBeUndefined(); expect(view.button("Confirm Live charge")).toBeUndefined();
    expect(harness.mutateAsync).not.toHaveBeenCalled();
    expect(view.render().includes("Paid in full")).toBe(outcome === "paid");
  });
  it.each(["failed", "fully_paid", "deposit_paid"])("supports a linked declined %s record", async status => {
    const view = await verified({}, { ...payment, status }); expect(view.button("Retry declined balance")).toBeTruthy();
  });
  it.each([{ retryAllowed: false }, { depositStatus: "unverified" as const }])("respects backend denial %j", async denial => {
    const view = await verified(denial); expect(view.button("Retry declined balance")).toBeUndefined();
  });
  it.each([{ paypalVaultToken: null }, { scheduledChargePaymentCronTaskUid: "cancelled-by-admin-qa" }, { scheduledChargePaymentCronTaskUid: "cancelled-by-admin-pending-qa" }])("blocks charge without vault or with cancellation %j", async state => {
    const view = await verified({}, { ...payment, ...state }); expect(view.button("Retry declined balance")).toBeUndefined();
  });
  it("shows patient, exact amount and Live saved-card NOW warning before exact cents mutation", async () => {
    const view = await verified(); await view.click("Retry declined balance");
    expect(harness.mutateAsync).not.toHaveBeenCalled();
    expect(view.render()).toContain("Synthetic QA Patient $123.45 NOW?"); expect(view.render()).toContain("Live — this charges the saved card now with real money.");
    harness.mutateAsync.mockRejectedValue(new Error("synthetic safe timeout"));
    await view.click("Confirm Live charge");
    expect(harness.mutateAsync).toHaveBeenCalledWith({ paymentId: 9001, expectedOrderId: "QA-DECLINED-ORDER", expectedAmount: 12345 });
    expect(view.render()).toContain('role="alertdialog"'); expect(view.render()).toContain("A charge may have started");
    expect(view.button("Confirm Live charge").props.disabled).toBe(true);
    expect(view.render()).not.toContain("synthetic safe timeout"); expect(view.render()).not.toContain("Paid in full");
    expect(harness.refetch).toHaveBeenCalledTimes(1); expect(view.props.onChanged).not.toHaveBeenCalled();
  });
  it("labels sandbox confirmation without Live-money wording", async () => {
    const view = await verified({ mode: "sandbox" }, { ...payment, paypalMode: "sandbox" });
    await view.click("Retry declined balance"); expect(view.render()).toContain("Sandbox — this attempts a test charge");
    expect(view.button("Confirm Sandbox charge $123.45 now")).toBeTruthy();
  });
  it("synchronously blocks double verification and all concurrent charge callbacks", async () => {
    const wait = deferred<any>(); harness.refetch.mockReturnValue(wait.promise);
    const view = setup(); const handler = view.button("Verify PayPal balance").props.onClick;
    const first = handler(); const second = handler(); view.render();
    expect(harness.refetch).toHaveBeenCalledTimes(1); expect(view.button("Checking / processing").props.disabled).toBe(true);
    wait.resolve({ data: result() }); await Promise.all([first, second]); view.render();
  });
  it("synchronously blocks double retry and verification during the retry", async () => {
    const view = await verified(); await view.click("Retry declined balance");
    const wait = deferred<any>(); harness.mutateAsync.mockReturnValue(wait.promise);
    const handler = view.button("Confirm Live charge").props.onClick;
    const first = handler(); const second = handler();
    await view.button("Verify PayPal balance").props.onClick();
    expect(harness.mutateAsync).toHaveBeenCalledTimes(1); expect(harness.refetch).toHaveBeenCalledTimes(1);
    view.render(); expect(view.button("Processing…").props.disabled).toBe(true);
    wait.reject(new Error("safe synthetic failure")); await Promise.all([first, second]);
  });
  it("does not infer paid from mutation success and verifies after the row refresh", async () => {
    const view = await verified(); await view.click("Retry declined balance");
    harness.mutateAsync.mockResolvedValue({ success: true, captureId: "QA-NEW-CAPTURE", amount: 123.45 });
    harness.refetch.mockResolvedValue({ data: result({ outcome: "pending", retryAllowed: false }) });
    await view.click("Confirm Live charge");
    expect(view.props.onChanged).toHaveBeenCalledTimes(1); expect(harness.refetch).toHaveBeenCalledTimes(2);
    expect(view.render()).toContain("not confirmed paid"); expect(view.render()).not.toContain("Paid in full");
    expect(view.render()).toContain('role="alertdialog"'); expect(view.button("Confirm Live charge").props.disabled).toBe(true);
  });
  it("only closes confirmation after server-confirmed paid and reports zero outstanding", async () => {
    const view = await verified(); await view.click("Retry declined balance");
    harness.mutateAsync.mockResolvedValue({ success: true, captureId: "QA-PAID", amount: 123.45 });
    harness.refetch.mockResolvedValue({ data: result({ outcome: "paid", outstandingAmount: 0, retryAllowed: false }) });
    await view.click("Confirm Live charge");
    expect(view.render()).toContain("Balance $0.00 outstanding"); expect(view.render()).toContain("Paid in full (PayPal verified)");
    expect(view.render()).not.toContain('role="alertdialog"'); expect(view.button("Retry declined")).toBeUndefined();
  });
  it("discards delayed verification when the row ID/snapshot/revision changes", async () => {
    const wait = deferred<any>(); harness.refetch.mockReturnValue(wait.promise);
    const view = setup(); const first = view.button("Verify PayPal balance").props.onClick();
    view.props.payment = { ...payment, id: 9002, paypalRemainingOrderId: "QA-OTHER" }; view.props.revision++;
    view.render(); wait.resolve({ data: result() }); await first;
    expect(view.props.onVerified).toHaveBeenCalledTimes(1); expect(view.render()).not.toContain("Balance declined — unpaid");
  });
  it.each(["revision", "order", "amount", "updatedAt"])("revokes confirmation on %s change even if an old callback is replayed", async change => {
    const view = await verified(); await view.click("Retry declined balance");
    const handler = view.button("Confirm Live charge").props.onClick;
    if (change === "revision") view.props.revision++;
    if (change === "order") view.props.payment.paypalRemainingOrderId = "QA-NEW-ORDER";
    if (change === "amount") view.props.payment.remainingAmount++;
    if (change === "updatedAt") view.props.payment.updatedAt = "2026-12-23T13:00:00.000Z";
    view.render(); await view.button("Confirm Live charge").props.onClick();
    // An old rendered event can still exist; fresh current scope must guard it too.
    await handler(); expect(harness.mutateAsync).not.toHaveBeenCalled();
    expect(view.render()).not.toContain("Balance declined — unpaid");
  });
  it("keeps safe verification errors, no auto retry and no cached charge authority", async () => {
    const view = await verified(); harness.refetch.mockResolvedValue({ data: result(), error: new Error("fake raw error") });
    await view.click("Verify PayPal balance");
    expect(view.render()).toContain("verification is unavailable"); expect(view.render()).not.toContain("fake raw error");
    expect(view.button("Retry declined")).toBeUndefined(); expect(harness.mutateAsync).not.toHaveBeenCalled();
    expect(harness.refetch).toHaveBeenCalledTimes(2);
  });
  it("renders missing attempt timestamp without inventing a date", async () => {
    const view = await verified({ attemptedAt: null }); expect(view.render()).toContain("No confirmed attempt timestamp");
  });
  it("prevents replay of a consumed confirmation after an uncertain response", async () => {
    const view = await verified(); await view.click("Retry declined balance");
    const oldHandler = view.button("Confirm Live charge").props.onClick;
    harness.mutateAsync.mockRejectedValue(new Error("synthetic timeout"));
    await oldHandler(); await oldHandler();
    expect(harness.mutateAsync).toHaveBeenCalledTimes(1);
    expect(view.render()).toContain('role="alertdialog"');
  });
  it("prevents a cancelled confirmation handler from later charging", async () => {
    const view = await verified(); await view.click("Retry declined balance");
    const oldHandler = view.button("Confirm Live charge").props.onClick;
    await view.click("Cancel confirmation"); await oldHandler();
    expect(harness.mutateAsync).not.toHaveBeenCalled();
  });
  it("verifies the new persisted order only after the refreshed row arrives", async () => {
    const view = await verified(); await view.click("Retry declined balance");
    harness.mutateAsync.mockResolvedValue({ success: true, captureId: "QA-NEW", amount: 123.45 });
    view.props.onChanged.mockImplementation(async () => {
      view.props.payment = { ...payment, paypalRemainingOrderId: "QA-NEW-ORDER" };
      view.props.revision++; view.render();
    });
    harness.refetch.mockResolvedValue({ data: result({ orderId: "QA-NEW-ORDER", outcome: "paid", outstandingAmount: 0, retryAllowed: false }) });
    await view.click("Confirm Live charge");
    expect(view.render()).toContain("Paid in full (PayPal verified)");
    expect(view.props.onVerified).toHaveBeenLastCalledWith(expect.objectContaining({ orderId: "QA-NEW-ORDER", outcome: "paid" }), payPalBalanceSnapshot(view.props.payment), 13);
  });
  it("preserves confirmation/error on failed verification after retry success", async () => {
    const view = await verified(); await view.click("Retry declined balance");
    harness.mutateAsync.mockResolvedValue({ success: true, captureId: "QA-NEW", amount: 123.45 });
    harness.refetch.mockResolvedValue({ error: new Error("safe fake network error") });
    await view.click("Confirm Live charge");
    expect(view.render()).toContain('role="alertdialog"');
    expect(view.render()).toContain("retry result could not be verified");
    expect(view.render()).not.toContain("Paid in full");
    expect(view.button("Confirm Live charge").props.disabled).toBe(true);
  });
});

describe("PayPal balance pure display guards and integration", () => {
  it.each([{ paymentId: 9999 }, { orderId: "QA-OTHER" }, { mode: "sandbox" as const }, { balanceAmount: 12346 }, { depositAmount: 1 }, { checkedAt: NaN }, { attemptedAt: NaN }, { outstandingAmount: -1 }])("rejects mismatched/stale-shaped verification %j", change => {
    expect(matchesPayPalVerification(payment, result(change))).toBe(false);
    expect(canRetryPayPalBalance(payment, result(change))).toBe(false);
  });
  it("rejects evidence older than the record and an attempt timestamp after the verification", () => {
    expect(matchesPayPalVerification({ ...payment, updatedAt: "2026-12-23T13:00:00.000Z" }, result())).toBe(false);
    expect(matchesPayPalVerification(payment, result({ attemptedAt: result().checkedAt + 1 }))).toBe(false);
  });
  it.each([{ captureId: null }, { outstandingAmount: 1 }])("rejects internally inconsistent paid proof %j", change => {
    expect(matchesPayPalVerification(payment, result({ outcome: "paid", outstandingAmount: 0, ...change }))).toBe(false);
  });
  it("does not mistake the legacy charge-completion marker for admin cancellation", () => {
    expect(canRetryPayPalBalance(payment, result())).toBe(true);
    expect(payPalBalanceStatus("fully_paid", result())).toBe("Balance declined — unpaid");
  });
  it("embeds the component only for linked PayPal rows and guards all legacy paid/charge/schedule branches", () => {
    const source = readFileSync(path.resolve(import.meta.dirname, "../client/src/pages/AdminSettings.tsx"), "utf8");
    expect(source).toContain('p.paymentProvider === "paypal" && !!p.paypalRemainingOrderId');
    expect(source).toContain("{linkedPayPalBalance && <AdminPayPalBalanceActions");
    expect(source).toContain('!linkedPayPalBalance && p.status === "fully_paid"');
    expect(source).toContain('!linkedPayPalBalance && p.status !== "fully_paid"');
    expect(source).toContain('!linkedPayPalBalance && p.status === "deposit_paid"');
    expect(source).toContain("payPalBalanceStatus(p.status, verifiedBalance)");
    expect(source).toContain("verifiedBalance?.outstandingAmount");
    expect(source).toContain("revision !== latest.revision"); expect(source).toContain("snapshot !== payPalBalanceSnapshot(row)");
    expect(source).toContain("[paymentsQuery.data, paymentsRevision]");
    expect(source).toContain('p.paymentProvider === "paypal" ? ppChargeNowMutation : chargeNowMutation');
  });
});
