import { beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { transformSync } from "esbuild";
import type { DeferredPaymentRow } from "../../../shared/tirzepatideDeferred";

const fixtures = vi.hoisted(() => ({
  selected: false,
  nullableState: 0,
  auth: { user: { role: "admin" }, loading: false, isAuthenticated: true },
  session: { data: null, isLoading: false },
  readiness: {} as Record<string, unknown>,
  list: {} as Record<string, unknown>,
  detail: {} as Record<string, unknown>,
  queryOptions: [] as { name: string; enabled?: boolean }[],
}));

vi.mock("react", async (importOriginal) => {
  const original = await importOriginal<typeof import("react")>();
  return {
    ...original,
    useState: (initial: unknown) => {
      if (initial === null && fixtures.nullableState++ === 0 && fixtures.selected) {
        return original.useState("11111111-1111-4111-8111-111111111111");
      }
      return original.useState(initial);
    },
  };
});
vi.mock("@/_core/hooks/useAuth", () => ({ useAuth: () => fixtures.auth }));
vi.mock("wouter", () => ({ Redirect: ({ to }: { to: string }) => createElement("a", { href: to }, "redirect") }));
vi.mock("@/lib/trpc", () => {
  const query = (name: "readiness" | "list" | "detail") => ({
    useQuery: (_input: unknown, options: { enabled?: boolean }) => {
      fixtures.queryOptions.push({ name, enabled: options.enabled });
      return fixtures[name];
    },
  });
  const mutation = { useMutation: () => ({ isPending: false }) };
  return { trpc: {
    superAdmin: { me: { useQuery: () => fixtures.session } },
    useUtils: () => ({}),
    netvalvePayments: { readiness: query("readiness"), list: query("list"), detail: query("detail"),
      recordMedicalApproval: mutation, approve: mutation, reject: mutation, reconcile: mutation },
  } };
});

import AdminNetvalvePayments from "./AdminNetvalvePayments";

const source = readFileSync(new URL("./AdminNetvalvePayments.tsx", import.meta.url), "utf8");
const appSource = readFileSync(new URL("../App.tsx", import.meta.url), "utf8");
const settingsSource = readFileSync(new URL("./AdminSettings.tsx", import.meta.url), "utf8");
const orderId = "11111111-1111-4111-8111-111111111111";
const payment: DeferredPaymentRow = {
  orderId, name: "Test Contact", email: "isolated@example.invalid", phone: "555-0100", plan: "Test Plan",
  medicationCents: 12345, shippingCents: 1000, totalCents: 13345, currency: "USD", environment: "sandbox",
  status: "pending_approval", card: { brand: "Visa", last4: "4242" }, transactionId: "123456789",
  createdAt: 1700000000000, medicalSubmitted: true, medicalApproved: true,
  canApprove: true, canReject: true, canRecordMedicalApproval: false, activities: [], notifications: [],
};
const ready = { mode: "sandbox", enrollmentEnabled: true, chargingEnabled: true, message: "Verified isolated fixture" };

function render() {
  fixtures.nullableState = 0;
  return renderToStaticMarkup(createElement(AdminNetvalvePayments));
}
function buttonTag(html: string, label: string) {
  const index = html.indexOf(label);
  expect(index).toBeGreaterThan(-1);
  return html.slice(html.lastIndexOf("<button", index), index);
}

beforeEach(() => {
  fixtures.selected = false;
  fixtures.nullableState = 0;
  fixtures.auth = { user: { role: "admin" }, loading: false, isAuthenticated: true };
  fixtures.session = { data: null, isLoading: false };
  fixtures.readiness = { data: ready, isLoading: false, isFetching: false, isError: false };
  fixtures.list = { data: { items: [payment], total: 1, hasMore: false, sourceCount: 1, sourceLimit: 1000, sourceTruncated: false }, isLoading: false, isError: false, isFetching: false };
  fixtures.detail = { data: payment, isLoading: false, isError: false, isFetching: false };
  fixtures.queryOptions = [];
});

describe("protected Netvalve frontend rendering (isolated, no real API)", () => {
  it("masks the entire root and shows immutable USD components and redacted card metadata", () => {
    const html = render();
    expect(html).toContain("data-hj-suppress");
    expect(html).toContain("data-cs-mask");
    expect(html).toContain("$123.45");
    expect(html).toContain("$10.00");
    expect(html).toContain("$133.45");
    expect(html).toContain("ending in");
    expect(html).toContain("4242");
    expect(html).toContain("Sandbox only — no Live payments");
    expect(source).not.toMatch(/\.vault\b|JSON\.stringify|dangerouslySetInnerHTML|\bas any\b|console\./);
  });

  it("disables all payment queries while auth is unconfirmed", () => {
    fixtures.auth.loading = true;
    expect(render()).toContain("Checking admin access");
    expect(fixtures.queryOptions.every((query) => query.enabled === false)).toBe(true);
  });

  it("redirects unauthorized users without enabling payment queries", () => {
    fixtures.auth.isAuthenticated = false;
    const html = render();
    expect(html).toContain('href="/admin/login"');
    expect(fixtures.queryOptions.every((query) => query.enabled === false)).toBe(true);
  });

  it("uses real readiness errors and keeps charging disabled", () => {
    fixtures.selected = true;
    fixtures.readiness = { isError: true, isFetching: false, error: { message: "Provider verification is not available." } };
    const html = render();
    expect(html).toContain("Provider verification is not available.");
    expect(buttonTag(html, "Approve &amp; Charge")).toContain('disabled=""');
  });

  it("warns about bounded history and handles nullable totals without fake page counts", () => {
    fixtures.list.data = { items: [payment], total: null, hasMore: false, sourceCount: 100, sourceLimit: 1000, sourceTruncated: true };
    const html = render();
    expect(html).toContain("Older records remain stored but are not shown here.");
    expect(html).toContain("Total pages unknown");
    expect(html).toContain("overall total unknown");
    expect(html).not.toContain("Page 1 of 1");
    expect(buttonTag(html, "Next")).toContain('disabled=""');
  });

  it("renders actual empty and error states rather than demonstration orders", () => {
    fixtures.list.data = { items: [], total: 0, hasMore: false };
    expect(render()).toContain("No Netvalve payment orders found.");
    fixtures.list = { isLoading: false, isError: true, error: { message: "Temporary error" } };
    const html = render();
    expect(html).toContain("Unable to load payment records.");
    expect(html).not.toContain(payment.email);
  });

  it("shows numeric transactions and allowlisted audit metadata, never free text secrets", () => {
    fixtures.selected = true;
    fixtures.detail.data = { ...payment, activities: [{ id: "a", at: 1700000000000, actor: "superadmin:1", action: "payment_verified", reason: "PRIVATE_HEALTH_TEXT", transactionId: "987654321" }], notifications: [{ key: "SECRET_NOTIFICATION_KEY", kind: "payment_received", status: "sent", createdAt: 1700000000000 }] };
    const html = render();
    expect(html).toContain("123456789");
    expect(html).toContain("987654321");
    expect(html).toContain("Payment verified");
    expect(html).not.toContain("PRIVATE_HEALTH_TEXT");
    expect(html).not.toContain("SECRET_NOTIFICATION_KEY");
    fixtures.detail.data = { ...payment, transactionId: "NOT_A_TRANSACTION_SECRET" };
    expect(render()).not.toContain("NOT_A_TRANSACTION_SECRET");
  });

  it("disables setup reconciliation with honest contact-team instructions", () => {
    fixtures.selected = true;
    fixtures.detail.data = { ...payment, status: "setup_uncertain", canApprove: false };
    const html = render();
    expect(html).toContain("Card setup status cannot be checked here.");
    expect(buttonTag(html, "Reconcile — request status only")).toContain('disabled=""');
  });

  it("requires current row eligibility and readiness before enabling approve", () => {
    fixtures.selected = true;
    fixtures.detail.data = { ...payment, canApprove: false };
    expect(buttonTag(render(), "Approve &amp; Charge")).toContain('disabled=""');
    fixtures.detail.data = payment;
    fixtures.readiness.data = { ...ready, chargingEnabled: false };
    expect(buttonTag(render(), "Approve &amp; Charge")).toContain('disabled=""');
  });

  it("adds only explicit admin routes and existing dashboard navigation", () => {
    expect(appSource).toContain('<Route path="/admin/netvalve-payments" component={AdminNetvalvePayments} />');
    expect(appSource).toContain('<Route path="/admin"><Redirect to="/admin/settings" replace /></Route>');
    expect(appSource).toContain('if (location === "/admin" || location.startsWith("/admin/")) return null;');
    expect(settingsSource).toContain('href="/admin/netvalve-payments"');
    expect(source).toContain('href="/admin/settings"');
    expect(source).toContain("overflow-x-auto");
  });
});

// Execute only the action handler against deterministic in-memory stubs. No app,
// provider, database, cookie, auth service, or session settings are exercised.
const actionSource = source.slice(source.indexOf("  async function runAction("), source.indexOf("\n  const rootClass ="));
const actionJs = transformSync(actionSource, { loader: "ts", target: "es2022", format: "cjs" }).code;
function harness(row: DeferredPaymentRow = payment, chargingEnabled = true) {
  const detailFetch = vi.fn(async () => row);
  const readinessFetch = vi.fn(async () => ({ ...ready, chargingEnabled }));
  const refreshServerState = vi.fn(async () => {});
  const confirm = vi.fn((_message: string) => true);
  const mutations = { medical: vi.fn(async () => row), approve: vi.fn(async () => row), reject: vi.fn(async () => row), reconcile: vi.fn(async () => row) };
  const lock = { current: false };
  const notices: { error: boolean; text: string }[] = [];
  const context = {
    hasAccess: true, selectedOrderId: orderId, freshDetail: true, actionLock: lock,
    reviewReference: "CLINICIAN-REF-123", rejectReason: "Administrative rejection",
    setNotice: (notice: { error: boolean; text: string } | null) => { if (notice) notices.push(notice); },
    setActiveAction: vi.fn(), setAccessRevoked: vi.fn(), setRejectReason: vi.fn(), setReviewReference: vi.fn(),
    utils: { netvalvePayments: { detail: { fetch: detailFetch }, readiness: { fetch: readinessFetch } } },
    medicalMutation: { mutateAsync: mutations.medical }, approveMutation: { mutateAsync: mutations.approve },
    rejectMutation: { mutateAsync: mutations.reject }, reconcileMutation: { mutateAsync: mutations.reconcile },
    refreshServerState, isAccessError: () => false, usd: (cents: number) => `$${(cents / 100).toFixed(2)}`, window: { confirm },
  };
  const run = new Function(...Object.keys(context), `${actionJs}; return runAction;`)(...Object.values(context)) as (action: "approve" | "reject" | "medical" | "reconcile") => Promise<void>;
  return { run, context, detailFetch, readinessFetch, refreshServerState, confirm, mutations, lock, notices };
}

describe("protected action handler (pure local stubs)", () => {
  it("fresh-fetches and amount-confirms once, and refreshes before releasing its lock", async () => {
    const h = harness();
    await Promise.all([h.run("approve"), h.run("approve")]);
    expect(h.detailFetch).toHaveBeenCalledTimes(1);
    expect(h.readinessFetch).toHaveBeenCalledTimes(1);
    expect(h.confirm).toHaveBeenCalledTimes(1);
    expect(h.confirm.mock.calls[0][0]).toContain("$133.45 USD");
    expect(h.mutations.approve).toHaveBeenCalledTimes(1);
    expect(h.mutations.approve).toHaveBeenCalledWith({ orderId });
    expect(h.refreshServerState).toHaveBeenCalledTimes(1);
    expect(h.lock.current).toBe(false);
  });

  it("never charges when fresh readiness or row eligibility disables it", async () => {
    for (const h of [harness(payment, false), harness({ ...payment, canApprove: false })]) {
      await h.run("approve");
      expect(h.mutations.approve).not.toHaveBeenCalled();
      expect(h.confirm).not.toHaveBeenCalled();
    }
  });

  it("canceling the explicit confirmation never submits a charge", async () => {
    const h = harness();
    h.confirm.mockReturnValue(false);
    await h.run("approve");
    expect(h.mutations.approve).not.toHaveBeenCalled();
    expect(h.refreshServerState).toHaveBeenCalledTimes(1);
  });

  it("rejects only with a reason and no-charge confirmation", async () => {
    const h = harness();
    await h.run("reject");
    expect(h.confirm.mock.calls[0][0]).toContain("will not charge");
    expect(h.mutations.reject).toHaveBeenCalledTimes(1);
    expect(h.mutations.reject).toHaveBeenCalledWith({ orderId, reason: "Administrative rejection" });
    expect(h.mutations.approve).not.toHaveBeenCalled();
  });

  it("requires a complete medical file, eligibility, and clinician reference", async () => {
    const blocked = harness({ ...payment, medicalApproved: false, medicalSubmitted: false, canRecordMedicalApproval: true });
    await blocked.run("medical");
    expect(blocked.mutations.medical).not.toHaveBeenCalled();
    const h = harness({ ...payment, medicalApproved: false, canRecordMedicalApproval: true });
    await h.run("medical");
    expect(h.confirm.mock.calls[0][0]).toContain("medical file is complete");
    expect(h.confirm.mock.calls[0][0]).toContain("authorized clinician");
    expect(h.mutations.medical).toHaveBeenCalledTimes(1);
    expect(h.mutations.medical).toHaveBeenCalledWith({ orderId, reference: "CLINICIAN-REF-123" });
    expect(h.mutations.approve).not.toHaveBeenCalled();
  });

  it("only reconciles uncertain charges and makes no claim of verified payment", async () => {
    const setup = harness({ ...payment, status: "setup_uncertain" });
    await setup.run("reconcile");
    expect(setup.mutations.reconcile).not.toHaveBeenCalled();
    const h = harness({ ...payment, status: "charge_uncertain" });
    await h.run("reconcile");
    expect(h.mutations.reconcile).toHaveBeenCalledTimes(1);
    expect(h.mutations.reconcile).toHaveBeenCalledWith({ orderId });
    expect(h.mutations.approve).not.toHaveBeenCalled();
    expect(h.notices.at(-1)?.text).toContain("uncertain outcome remains unresolved");
  });

  it("refreshes after ambiguous mutation failure and does not retry a charge", async () => {
    const h = harness();
    h.mutations.approve.mockRejectedValue(new Error("Uncertain network outcome"));
    await h.run("approve");
    expect(h.mutations.approve).toHaveBeenCalledTimes(1);
    expect(h.refreshServerState).toHaveBeenCalledTimes(1);
    expect(h.notices.at(-1)?.text).toContain("do not retry charging");
    expect(h.lock.current).toBe(false);
  });
});

describe("deferred confirmation status rendering", () => {
  it.each([
    ["sent", "Accepted by email provider — delivery not confirmed"],
    ["unknown", "Unconfirmed — do not resend"],
    ["failed", "Failed — not automatically resent"],
    ["skipped", "Skipped — email delivery unavailable"],
    ["mocked", "Sandbox mock — not delivered"],
  ])("renders %s truthfully without exposing the private provider ID", (status, text) => {
    fixtures.selected = true;
    fixtures.detail.data = { ...payment, notifications: [{ key: "PRIVATE_DEDUPE_KEY", kind: "order_received", status, createdAt: 1700000000000, attemptedAt: 1700000000001, providerMessageId: "PRIVATE_PROVIDER_MESSAGE_ID" }] };
    const html = render(); expect(html).toContain(text); expect(html).toContain("Attempted:");
    expect(html).not.toContain("PRIVATE_PROVIDER_MESSAGE_ID"); expect(html).not.toContain("PRIVATE_DEDUPE_KEY");
  });
});
