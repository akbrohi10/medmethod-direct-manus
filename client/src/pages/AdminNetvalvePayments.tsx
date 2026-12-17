import { useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import { Redirect } from "wouter";
import { AlertCircle, ArrowLeft, CreditCard, RefreshCw } from "lucide-react";
import { TRPCClientError } from "@trpc/client";
import { useAuth } from "@/_core/hooks/useAuth";
import { trpc } from "@/lib/trpc";
import type {
  DeferredPaymentRow,
  DeferredPaymentStatus,
  DeferredReadiness,
} from "@shared/tirzepatideDeferred";

const PAGE_SIZE = 20;
const STATUS_LABELS: Record<DeferredPaymentRow["status"], string> = {
  awaiting_card_setup: "Awaiting card setup",
  setup_uncertain: "Card setup uncertain",
  pending_medical_review: "Pending medical review",
  pending_approval: "Pending payment approval",
  rejected: "Rejected — no charge",
  charge_uncertain: "Charge uncertain — reconcile only",
  declined: "Declined",
  paid: "Paid",
  legacy_paid: "Legacy paid",
  legacy_unpaid: "Legacy unpaid",
};
const FILTER_STATUSES: DeferredPaymentStatus[] = [
  "awaiting_card_setup", "setup_uncertain", "pending_medical_review", "pending_approval",
  "rejected", "charge_uncertain", "declined", "paid",
];
const ACTIVITY_LABELS: Record<string, string> = {
  order_created: "Order created",
  consent_recorded: "Billing consent recorded",
  billing_consent_accepted: "Billing consent accepted",
  setup_started: "Card setup started",
  setup_claimed: "Card setup claimed",
  card_setup_claimed: "Card setup claimed",
  card_saved: "Card setup completed",
  card_saved_without_payment: "Card saved without payment",
  setup_completed: "Card setup completed",
  setup_uncertain: "Card setup needs reconciliation",
  medical_submitted: "Medical file submitted",
  medical_approval_recorded: "Clinician approval reference recorded",
  medical_approved: "Clinician approval reference recorded",
  approved: "Payment approved",
  charge_started: "Charge started",
  charge_claimed: "Charge claimed",
  charge_uncertain: "Charge outcome uncertain",
  charge_declined: "Charge declined",
  declined: "Charge declined",
  payment_declined: "Payment declined",
  charge_paid: "Payment verified",
  charge_succeeded: "Payment verified",
  paid: "Payment verified",
  payment_verified: "Payment verified",
  rejected: "Order rejected without charging",
  order_rejected: "Order rejected without charging",
  reconciled: "Provider status reconciled",
  setup_reconciled: "Card setup status reconciled",
  charge_reconciled: "Charge status reconciled",
  transaction_reference_recovered: "Provider transaction reference recovered",
};
const BUTTON = "inline-flex items-center justify-center gap-2 rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm font-semibold text-gray-700 hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-50";
const INPUT = "w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-pink-400 disabled:opacity-50";

function usd(cents: number) {
  return new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(cents / 100);
}

function dateTime(timestamp: number) {
  const date = new Date(timestamp);
  return Number.isFinite(date.getTime()) ? date.toLocaleString() : "Not available";
}

function transactionReference(value: string | null | undefined) {
  return value && /^[0-9]{1,32}$/.test(value) ? value : null;
}

function isAccessError(error: unknown) {
  return error instanceof TRPCClientError &&
    (error.data?.code === "UNAUTHORIZED" || error.data?.code === "FORBIDDEN");
}

function StatusBadge({ status }: { status: DeferredPaymentRow["status"] }) {
  const color = status === "paid" || status === "legacy_paid"
    ? "bg-green-100 text-green-800"
    : status === "rejected" || status === "declined"
      ? "bg-red-100 text-red-800"
      : "bg-amber-100 text-amber-900";
  return <span className={`inline-block rounded-full px-2.5 py-1 text-xs font-semibold ${color}`}>{STATUS_LABELS[status]}</span>;
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return <div className="min-w-0"><dt className="text-xs font-semibold text-gray-500">{label}</dt><dd className="mt-1 break-words text-sm text-gray-900 [overflow-wrap:anywhere]">{children}</dd></div>;
}

/** Only the redacted metadata is rendered; vault credentials are never read. */
function CardSummary({ card }: { card: DeferredPaymentRow["card"] }) {
  if (!card) return <>No saved card</>;
  return <>{card.brand} ending in {/^[0-9]{4}$/.test(card.last4) ? card.last4 : "unavailable"}</>;
}

function PaymentHistory({ row }: { row: DeferredPaymentRow }) {
  return (
    <details className="mt-6 rounded-lg border border-gray-200 p-4">
      <summary className="cursor-pointer text-sm font-semibold text-gray-800">Activity and notification history ({row.activities.length + row.notifications.length})</summary>
      <div className="mt-4 grid min-w-0 gap-5 md:grid-cols-2">
        <section className="min-w-0" aria-label="Activity history">
          <h3 className="mb-2 text-sm font-bold text-gray-900">Activities</h3>
          {row.activities.length === 0 ? <p className="text-sm text-gray-500">No activities recorded.</p> : (
            <ul className="space-y-3 text-sm">
              {row.activities.map((activity) => (
                <li key={activity.id} className="break-words border-l-2 border-gray-200 pl-3 [overflow-wrap:anywhere]">
                  <p className="font-medium text-gray-800">{ACTIVITY_LABELS[activity.action] ?? "Recorded activity"}</p>
                  <p className="text-xs text-gray-500">{dateTime(activity.at)}</p>
                  <p className="text-xs text-gray-500">Actor: {activity.actor}</p>
                  {transactionReference(activity.transactionId) && <p className="text-xs text-gray-500">Provider transaction: {transactionReference(activity.transactionId)}</p>}
                </li>
              ))}
            </ul>
          )}
        </section>
        <section className="min-w-0" aria-label="Notification history">
          <h3 className="mb-2 text-sm font-bold text-gray-900">Notifications</h3>
          {row.notifications.length === 0 ? <p className="text-sm text-gray-500">No notifications recorded.</p> : (
            <ul className="space-y-3 text-sm">
              {row.notifications.map((notification, index) => (
                <li key={index} className="border-l-2 border-gray-200 pl-3">
                  <p className="font-medium text-gray-800">{notification.kind === "order_received" ? "Order received" : "Payment received"}</p>
                  <p className="text-xs text-gray-500">Status: {{ queued: "Queued", mocked: "Sandbox mock — not delivered", sent: "Accepted by email provider — delivery not confirmed", failed: "Failed — not automatically resent", unknown: "Unconfirmed — do not resend", skipped: "Skipped — email delivery unavailable" }[notification.status]}</p>
                  <p className="text-xs text-gray-500">Created: {dateTime(notification.createdAt)}</p>
                  {notification.attemptedAt != null && <p className="text-xs text-gray-500">Attempted: {dateTime(notification.attemptedAt)}</p>}
                  {notification.sentAt != null && <p className="text-xs text-gray-500">Accepted: {dateTime(notification.sentAt)}</p>}
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
      <p className="mt-4 text-xs text-gray-500">Clinical notes, free-text reasons, and reusable payment credentials are not displayed here.</p>
    </details>
  );
}

type Action = "medical" | "approve" | "reject" | "reconcile";

export default function AdminNetvalvePayments() {
  const { user, loading, isAuthenticated } = useAuth();
  // Same server-verified super-admin cookie check used by the existing dashboard.
  const sessionQuery = trpc.superAdmin.me.useQuery(undefined, { retry: false, staleTime: 0 });
  const utils = trpc.useUtils();
  const checkingAuth = loading || sessionQuery.isLoading;
  const [accessRevoked, setAccessRevoked] = useState(false);
  const hasAccess = !checkingAuth && !accessRevoked &&
    ((isAuthenticated && user?.role === "admin") || sessionQuery.data?.isSuperAdmin === true);
  const [page, setPage] = useState(1);
  const [status, setStatus] = useState<DeferredPaymentStatus | "all">("all");
  const [selectedOrderId, setSelectedOrderId] = useState<string | null>(null);
  const [reviewReference, setReviewReference] = useState("");
  const [rejectReason, setRejectReason] = useState("");
  const [activeAction, setActiveAction] = useState<Action | "refresh" | null>(null);
  const actionLock = useRef(false);
  const [notice, setNotice] = useState<{ error: boolean; text: string } | null>(null);

  const readinessQuery = trpc.netvalvePayments.readiness.useQuery(undefined, {
    enabled: hasAccess, retry: false, staleTime: 0,
  });
  const listInput = { page, pageSize: PAGE_SIZE, ...(status === "all" ? {} : { status }) };
  const listQuery = trpc.netvalvePayments.list.useQuery(listInput, {
    enabled: hasAccess, retry: false, staleTime: 0,
  });
  const detailQuery = trpc.netvalvePayments.detail.useQuery(
    { orderId: selectedOrderId ?? "" },
    { enabled: hasAccess && selectedOrderId !== null, retry: false, staleTime: 0 },
  );
  const medicalMutation = trpc.netvalvePayments.recordMedicalApproval.useMutation({ retry: false });
  const approveMutation = trpc.netvalvePayments.approve.useMutation({ retry: false });
  const rejectMutation = trpc.netvalvePayments.reject.useMutation({ retry: false });
  const reconcileMutation = trpc.netvalvePayments.reconcile.useMutation({ retry: false });
  const readiness: DeferredReadiness | undefined = readinessQuery.data;
  const row: DeferredPaymentRow | undefined = detailQuery.data;
  const busy = activeAction !== null || medicalMutation.isPending || approveMutation.isPending ||
    rejectMutation.isPending || reconcileMutation.isPending;
  const freshDetail = !!row && row.orderId === selectedOrderId && !detailQuery.isFetching && !detailQuery.isError;
  const canCharge = hasAccess && freshDetail && row.canApprove && row.environment === "sandbox" &&
    readiness?.mode === "sandbox" && readiness.chargingEnabled && !readinessQuery.isError && !readinessQuery.isFetching;

  useEffect(() => {
    if (isAccessError(readinessQuery.error) || isAccessError(listQuery.error) || isAccessError(detailQuery.error)) {
      setAccessRevoked(true);
    }
  }, [readinessQuery.error, listQuery.error, detailQuery.error]);

  useEffect(() => {
    if (listQuery.data && page > 1 && listQuery.data.items.length === 0 && !listQuery.isFetching) {
      const knownTotal = listQuery.data.total;
      setPage(knownTotal == null ? Math.max(1, page - 1) : Math.max(1, Math.ceil(knownTotal / PAGE_SIZE)));
    }
  }, [listQuery.data, listQuery.isFetching, page]);

  function selectOrder(orderId: string) {
    if (actionLock.current) return;
    setSelectedOrderId(orderId);
    setReviewReference("");
    setRejectReason("");
    setNotice(null);
  }

  async function refreshServerState() {
    // Keep the action lock until both detail and readiness have been revalidated.
    await Promise.all([
      utils.netvalvePayments.list.invalidate(),
      utils.netvalvePayments.detail.invalidate(),
      utils.netvalvePayments.readiness.invalidate(),
    ]);
  }

  async function refresh() {
    if (!hasAccess || actionLock.current) return;
    actionLock.current = true;
    setActiveAction("refresh");
    setNotice(null);
    try {
      await refreshServerState();
    } catch (error: unknown) {
      if (isAccessError(error)) setAccessRevoked(true);
      else setNotice({ error: true, text: "Unable to refresh server records. Try again before taking action." });
    } finally {
      actionLock.current = false;
      setActiveAction(null);
    }
  }

  async function runAction(action: Action) {
    if (!hasAccess || !selectedOrderId || actionLock.current || !freshDetail) return;
    const reference = reviewReference.trim();
    const reason = rejectReason.trim();
    if (action === "medical" && !reference) {
      setNotice({ error: true, text: "An authorized clinician approval reference is required." });
      return;
    }
    if (action === "reject" && !reason) {
      setNotice({ error: true, text: "A rejection reason is required. Do not include medical details." });
      return;
    }
    // Synchronous ref prevents a second click before React disables the controls.
    actionLock.current = true;
    setActiveAction(action);
    setNotice(null);
    let attemptedMutation = false;
    try {
      const current: DeferredPaymentRow = await utils.netvalvePayments.detail.fetch(
        { orderId: selectedOrderId }, { staleTime: 0 },
      );
      if (current.orderId !== selectedOrderId || current.environment !== "sandbox") {
        setNotice({ error: true, text: "This order is not eligible for a Sandbox action. Refresh the record." });
        return;
      }
      if (action === "approve") {
        const currentReadiness: DeferredReadiness = await utils.netvalvePayments.readiness.fetch(undefined, { staleTime: 0 });
        if (!current.canApprove || !currentReadiness.chargingEnabled || currentReadiness.mode !== "sandbox") {
          setNotice({ error: true, text: "Charging is disabled or this order is not eligible. No charge was requested." });
          return;
        }
        if (!window.confirm(`Approve & Charge ${usd(current.totalCents)} USD in Sandbox for ${current.name}?\n\nOrder: ${current.orderId}\nPlan: ${current.plan}\nMedication: ${usd(current.medicationCents)}\nShipping: ${usd(current.shippingCents)}\nFull total: ${usd(current.totalCents)} USD\n\nThis financial action does not grant clinical approval. Continue only after the authorized clinician approval is recorded.`)) return;
        attemptedMutation = true;
        await approveMutation.mutateAsync({ orderId: current.orderId });
        // Do not assume a successful request means the provider verified payment.
        setNotice({ error: false, text: "Approval request processed. Refreshed server status below is authoritative; an uncertain outcome must be reconciled, not charged again." });
      } else if (action === "reject") {
        if (!current.canReject) {
          setNotice({ error: true, text: "This order can no longer be rejected. No rejection was requested." });
          return;
        }
        if (!window.confirm(`Reject order ${current.orderId} for ${current.name}?\n\nThis rejection will not charge the saved card.\nReason: ${reason}\n\nConfirm rejection without charging.`)) return;
        attemptedMutation = true;
        await rejectMutation.mutateAsync({ orderId: current.orderId, reason });
        setRejectReason("");
        setNotice({ error: false, text: "Rejection request processed without requesting a charge. Review the refreshed server status." });
      } else if (action === "medical") {
        if (!current.canRecordMedicalApproval || !current.medicalSubmitted || current.medicalApproved) {
          setNotice({ error: true, text: "The medical file must be complete and eligible before a clinician approval reference can be recorded." });
          return;
        }
        if (!window.confirm(`Record authorized clinician approval for order ${current.orderId}?\n\nI confirm that the medical file is complete and an authorized clinician has already approved this order.\nApproval reference: ${reference}\n\nThis records an existing clinical decision; it does not provide clinical approval or charge a card.`)) return;
        attemptedMutation = true;
        await medicalMutation.mutateAsync({ orderId: current.orderId, reference });
        setReviewReference("");
        setNotice({ error: false, text: "Clinician approval reference recorded. No charge was requested by this action." });
      } else {
        if (current.status !== "charge_uncertain") {
          setNotice({ error: true, text: "Only uncertain charges can be reconciled here. For uncertain card setup, contact the authorized team; do not retry setup or charging." });
          return;
        }
        attemptedMutation = true;
        await reconcileMutation.mutateAsync({ orderId: current.orderId });
        setNotice({ error: false, text: "Status request processed. Review the refreshed order; an uncertain outcome remains unresolved. Reconciliation never creates or retries a charge." });
      }
    } catch (error: unknown) {
      if (isAccessError(error)) setAccessRevoked(true);
      else setNotice({ error: true, text: attemptedMutation
        ? "The request could not be confirmed. Review the refreshed server status before any further action. Reconcile an uncertain outcome; do not retry charging."
        : "Unable to verify current server state. No action was requested. Refresh and try again." });
    } finally {
      try {
        await refreshServerState();
      } catch (error: unknown) {
        if (isAccessError(error)) setAccessRevoked(true);
        else setNotice({ error: true, text: "Could not refresh the authoritative status. Do not repeat a charge; refresh the order and reconcile if uncertain." });
      }
      actionLock.current = false;
      setActiveAction(null);
    }
  }

  const rootClass = "min-h-screen min-w-0 bg-gray-50";
  if (checkingAuth) {
    return <div data-hj-suppress data-cs-mask className={`${rootClass} flex items-center justify-center`}><p role="status" className="text-sm text-gray-600">Checking admin access…</p></div>;
  }
  if (!hasAccess || isAccessError(readinessQuery.error) || isAccessError(listQuery.error) || isAccessError(detailQuery.error)) {
    return <div data-hj-suppress data-cs-mask className={rootClass}><Redirect to="/admin/login" replace /><p role="status" className="p-6 text-sm text-gray-600">Redirecting to admin login…</p></div>;
  }

  const items: DeferredPaymentRow[] = listQuery.data?.items ?? [];
  const total = listQuery.data?.total;
  const totalPages = total == null ? null : Math.max(1, Math.ceil(total / PAGE_SIZE));
  const recordStart = (page - 1) * PAGE_SIZE + 1;

  return (
    <div data-hj-suppress data-cs-mask className={rootClass} style={{ fontFamily: "Montserrat, sans-serif" }}>
      <header className="border-b border-gray-200 bg-white px-4 py-4 sm:px-6">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4">
          <div className="flex min-w-0 items-center gap-3">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-pink-600"><CreditCard size={18} className="text-white" aria-hidden="true" /></div>
            <div className="min-w-0"><h1 className="text-lg font-bold text-gray-900">Netvalve Payments</h1><p className="text-xs text-gray-500">MedMethod Direct · Deferred payment review</p></div>
          </div>
          <a href="/admin/settings" className="inline-flex items-center gap-2 text-sm font-semibold text-pink-700 hover:underline"><ArrowLeft size={16} aria-hidden="true" /> Back to Admin Dashboard</a>
        </div>
      </header>
      <main className="mx-auto max-w-7xl space-y-6 px-4 py-6 sm:px-6 sm:py-8">
        <section aria-label="Sandbox provider readiness" className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950">
          <div className="flex items-start gap-3"><AlertCircle size={20} className="mt-0.5 shrink-0" aria-hidden="true" /><div className="min-w-0">
            <h2 className="font-bold">Sandbox only — no Live payments</h2>
            <p className="mt-1">Enrollment and charging remain disabled until the provider integration is verified. Only server-verified Sandbox readiness can enable them. This page cannot enable enrollment or charging.</p>
            {readinessQuery.isLoading ? <p className="mt-2" role="status">Checking provider readiness…</p> : readinessQuery.isError ? <div className="mt-2" role="alert"><p className="font-semibold">Readiness unavailable. Charging is disabled; refresh to check again.</p><p className="mt-1 break-words [overflow-wrap:anywhere]">{readinessQuery.error.message}</p></div> : readiness ? <>
              <p className="mt-2 font-semibold">Enrollment: {readiness.enrollmentEnabled ? "Enabled (verified Sandbox)" : "Disabled"} · Charging: {readiness.chargingEnabled ? "Enabled (verified Sandbox)" : "Disabled"}</p>
              <p className="mt-1 break-words [overflow-wrap:anywhere]">{readiness.message}</p>
            </> : <p className="mt-2 font-semibold">Readiness not confirmed. Enrollment and charging disabled.</p>}
          </div></div>
        </section>

        {listQuery.data?.sourceTruncated && !listQuery.isError && <section role="status" aria-label="Limited source history" className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950">
          <h2 className="font-bold">Limited history — source records are truncated</h2>
          <p className="mt-1">This view queries a bounded latest-order window (query limit: {listQuery.data.sourceLimit}) and searched {listQuery.data.sourceCount} available source records. Older records remain stored but are not shown here. Filters and available pages cover only this window; an overall total is unavailable.</p>
        </section>}

        <section className="min-w-0 rounded-xl border border-gray-200 bg-white" aria-labelledby="orders-heading">
          <div className="flex flex-wrap items-end justify-between gap-4 border-b border-gray-200 p-4 sm:p-5">
            <div><h2 id="orders-heading" className="text-base font-bold text-gray-900">Orders</h2><p className="mt-1 text-xs text-gray-500">Contact, order amounts, and card metadata are read-only. Select an order to review its permitted actions.</p></div>
            <div className="flex w-full flex-wrap items-end gap-3 sm:w-auto">
              <div className="min-w-0 flex-1 sm:flex-none"><label htmlFor="netvalve-status" className="mb-1 block text-xs font-semibold text-gray-600">Status filter</label><select id="netvalve-status" value={status} disabled={busy} onChange={(event) => {
                const next = event.target.value;
                if (next === "all" || FILTER_STATUSES.some((value) => value === next)) {
                  setStatus(next as DeferredPaymentStatus | "all"); setPage(1); setSelectedOrderId(null); setNotice(null); setReviewReference(""); setRejectReason("");
                }
              }} className={INPUT}><option value="all">All statuses (including legacy)</option>{FILTER_STATUSES.map((value) => <option key={value} value={value}>{STATUS_LABELS[value]}</option>)}</select></div>
              <button type="button" onClick={() => void refresh()} disabled={busy || listQuery.isFetching || detailQuery.isFetching || readinessQuery.isFetching} className={BUTTON}><RefreshCw size={14} className={activeAction === "refresh" ? "animate-spin" : ""} aria-hidden="true" /> Refresh</button>
            </div>
          </div>
          {listQuery.isLoading ? <p role="status" className="p-6 text-sm text-gray-500">Loading payment records…</p> : listQuery.isError ? <div role="alert" className="space-y-3 p-6"><p className="text-sm text-red-700">Unable to load payment records. No sample data is shown.</p><button type="button" className={BUTTON} disabled={busy} onClick={() => void refresh()}>Retry loading records</button></div> : items.length === 0 ? <p className="p-6 text-sm text-gray-500">{status === "all" ? "No Netvalve payment orders found." : "No orders match this status."}</p> : (
            <div className="min-w-0 overflow-x-auto" role="region" aria-label="Payment orders, scroll horizontally on small screens" tabIndex={0}>
              <table className="w-full min-w-[1080px] text-left text-sm">
                <thead className="bg-gray-50 text-xs text-gray-500"><tr>{["Contact", "Order / Plan", "Medication", "Shipping", "Full total (USD)", "Saved card", "Status / Environment", "Review"].map((heading) => <th key={heading} scope="col" className="px-4 py-3 font-semibold">{heading}</th>)}</tr></thead>
                <tbody className="divide-y divide-gray-100">{items.map((payment) => (
                  <tr key={payment.orderId} className={selectedOrderId === payment.orderId ? "bg-pink-50" : "hover:bg-gray-50"}>
                    <td className="max-w-[220px] px-4 py-4 align-top [overflow-wrap:anywhere]"><p className="font-semibold text-gray-900">{payment.name}</p><p className="mt-1 text-xs text-gray-600">{payment.email}</p><p className="text-xs text-gray-600">{payment.phone || "No phone provided"}</p></td>
                    <td className="max-w-[220px] px-4 py-4 align-top [overflow-wrap:anywhere]"><p className="font-medium text-gray-900">{payment.plan}</p><p className="mt-1 font-mono text-xs text-gray-500">{payment.orderId}</p><p className="mt-1 text-xs text-gray-500">{dateTime(payment.createdAt)}</p></td>
                    <td className="whitespace-nowrap px-4 py-4 align-top">{usd(payment.medicationCents)}</td>
                    <td className="whitespace-nowrap px-4 py-4 align-top">{usd(payment.shippingCents)}</td>
                    <td className="whitespace-nowrap px-4 py-4 align-top font-bold">{usd(payment.totalCents)} USD</td>
                    <td className="max-w-[160px] px-4 py-4 align-top [overflow-wrap:anywhere]"><CardSummary card={payment.card} /></td>
                    <td className="px-4 py-4 align-top"><StatusBadge status={payment.status} /><p className="mt-2 text-xs font-semibold text-amber-800">Sandbox</p></td>
                    <td className="px-4 py-4 align-top"><button type="button" className={BUTTON} disabled={busy || listQuery.isFetching} aria-label={`Review order ${payment.orderId}`} onClick={() => selectOrder(payment.orderId)}>Review</button></td>
                  </tr>
                ))}</tbody>
              </table>
            </div>
          )}
          {listQuery.data && !listQuery.isError && <div className="flex flex-wrap items-center justify-between gap-3 border-t border-gray-200 px-4 py-4 text-sm">
            <p className="text-gray-600" role="status">Page {page}{totalPages == null ? " · Total pages unknown" : ` of ${totalPages}`} · {items.length === 0 ? "0 orders on this page" : `${recordStart}–${recordStart + items.length - 1}${total == null ? " orders in available source window (overall total unknown)" : ` of ${total} orders`}`}{listQuery.isFetching ? " · Updating…" : ""}</p>
            <div className="flex gap-2"><button type="button" className={BUTTON} disabled={page <= 1 || busy || listQuery.isFetching} onClick={() => { setPage((value) => Math.max(1, value - 1)); setSelectedOrderId(null); setNotice(null); }}>Previous</button><button type="button" className={BUTTON} disabled={!listQuery.data.hasMore || busy || listQuery.isFetching} onClick={() => { setPage((value) => value + 1); setSelectedOrderId(null); setNotice(null); }}>Next</button></div>
          </div>}
        </section>

        {notice && <div role={notice.error ? "alert" : "status"} className={`rounded-lg border p-4 text-sm ${notice.error ? "border-red-200 bg-red-50 text-red-800" : "border-blue-200 bg-blue-50 text-blue-900"}`}>{notice.text}</div>}

        {selectedOrderId && <section className="min-w-0 rounded-xl border border-gray-200 bg-white p-4 sm:p-6" aria-labelledby="review-heading" aria-busy={busy || detailQuery.isFetching}>
          <div className="mb-5 flex flex-wrap items-center justify-between gap-3"><h2 id="review-heading" className="text-base font-bold text-gray-900">Order review</h2><button type="button" className={BUTTON} disabled={busy} onClick={() => { setSelectedOrderId(null); setReviewReference(""); setRejectReason(""); setNotice(null); }}>Close review</button></div>
          {detailQuery.isLoading ? <p role="status" className="text-sm text-gray-500">Loading current order…</p> : detailQuery.isError ? <div role="alert" className="space-y-3"><p className="text-sm text-red-700">Unable to load the current order. All actions are disabled.</p><button type="button" className={BUTTON} disabled={busy} onClick={() => void refresh()}>Retry order details</button></div> : row && row.orderId === selectedOrderId ? <>
            {detailQuery.isFetching && <p role="status" className="mb-3 text-sm text-gray-500">Refreshing authoritative order status…</p>}
            <dl className="grid min-w-0 grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <Field label="Contact">{row.name}<br />{row.email}<br />{row.phone || "No phone provided"}</Field>
              <Field label="Order">{row.orderId}</Field>
              <Field label="Plan">{row.plan}</Field>
              <Field label="Created">{dateTime(row.createdAt)}</Field>
              <Field label="Medication price">{usd(row.medicationCents)}</Field>
              <Field label="Shipping">{usd(row.shippingCents)}</Field>
              <Field label="Full order total"><strong>{usd(row.totalCents)} USD</strong></Field>
              <Field label="Saved card"><CardSummary card={row.card} /></Field>
              <Field label="Status"><StatusBadge status={row.status} /></Field>
              <Field label="Environment">Sandbox only</Field>
              <Field label="Medical file">{row.medicalSubmitted ? "Submitted / complete" : "Not complete"}</Field>
              <Field label="Clinician approval">{row.medicalApproved ? "Approval reference recorded" : "Not recorded"}</Field>
              <Field label="Provider transaction">{transactionReference(row.transactionId) ?? "No numeric provider transaction recorded"}</Field>
            </dl>
            <div className="mt-6 border-t border-gray-200 pt-5">
              <h3 className="text-sm font-bold text-gray-900">Authorized actions</h3>
              <p className="mt-1 text-xs text-gray-500">The server determines eligibility. Financial approval never substitutes for an authorized clinician&apos;s decision.</p>
              <div className="mt-4 grid min-w-0 gap-4 lg:grid-cols-2">
                <div className="min-w-0 rounded-lg border border-gray-200 p-4">
                  <h4 className="text-sm font-semibold text-gray-900">Record medical approval</h4>
                  <p id="medical-reference-help" className="mt-2 text-xs text-amber-900">Only record an existing approval from an authorized clinician after the medical file is complete. Use its review reference only; do not enter clinical notes or health information. This action does not approve treatment or charge a card.</p>
                  <label htmlFor="medical-review-reference" className="mb-1 mt-3 block text-xs font-semibold text-gray-600">Authorized clinician approval reference</label>
                  <input id="medical-review-reference" aria-describedby="medical-reference-help" autoComplete="off" maxLength={200} value={reviewReference} disabled={busy || !freshDetail || !row.canRecordMedicalApproval || !row.medicalSubmitted || row.medicalApproved} onChange={(event) => setReviewReference(event.target.value)} className={INPUT} />
                  <button type="button" className={`${BUTTON} mt-3`} disabled={busy || !freshDetail || !row.canRecordMedicalApproval || !row.medicalSubmitted || row.medicalApproved || !reviewReference.trim()} onClick={() => void runAction("medical")}>{activeAction === "medical" ? "Recording…" : "Record medical approval"}</button>
                </div>
                <div className="min-w-0 rounded-lg border border-gray-200 p-4">
                  <h4 className="text-sm font-semibold text-gray-900">Payment approval</h4>
                  <p className="mt-2 text-sm text-gray-700">Full charge including shipping: <strong>{usd(row.totalCents)} USD</strong></p>
                  <p className="mt-2 text-xs text-gray-500">Requires recorded medical approval, an eligible order, and verified provider charging readiness. You will confirm this exact amount before submitting.</p>
                  <button type="button" className="mt-4 rounded-lg bg-pink-600 px-4 py-2.5 text-sm font-bold text-white hover:bg-pink-700 disabled:cursor-not-allowed disabled:opacity-50" disabled={busy || !canCharge} onClick={() => void runAction("approve")}>{activeAction === "approve" ? "Processing — do not retry…" : `Approve & Charge ${usd(row.totalCents)} USD`}</button>
                  {!canCharge && <p className="mt-2 text-xs text-amber-900">Charging unavailable until provider readiness and current order eligibility are confirmed.</p>}
                </div>
                <div className="min-w-0 rounded-lg border border-gray-200 p-4">
                  <h4 className="text-sm font-semibold text-gray-900">Reject without charging</h4>
                  <p id="rejection-help" className="mt-2 text-xs text-gray-500">A reason and confirmation are required. The rejection action never charges a card. Do not include health information.</p>
                  <label htmlFor="netvalve-reject-reason" className="mb-1 mt-3 block text-xs font-semibold text-gray-600">Rejection reason (required)</label>
                  <textarea id="netvalve-reject-reason" aria-describedby="rejection-help" autoComplete="off" maxLength={500} rows={2} value={rejectReason} disabled={busy || !freshDetail || !row.canReject} onChange={(event) => setRejectReason(event.target.value)} className={INPUT} />
                  <button type="button" className={`${BUTTON} mt-3 text-red-700`} disabled={busy || !freshDetail || !row.canReject || !rejectReason.trim()} onClick={() => void runAction("reject")}>{activeAction === "reject" ? "Rejecting…" : "Reject — no charge"}</button>
                </div>
                <div className="min-w-0 rounded-lg border border-gray-200 p-4">
                  <h4 className="text-sm font-semibold text-gray-900">Reconcile uncertain status</h4>
                  <p className="mt-2 text-xs text-gray-500">Available only for uncertain charge outcomes. Requests status only; never initiates or retries a charge. An uncertain charge must not be approved again. A missing transaction reference can leave the status unresolved.</p>
                  {row.status === "setup_uncertain" && <p className="mt-3 text-xs font-semibold text-amber-900">Card setup status cannot be checked here. Contact the authorized team; do not retry card setup or charge this order.</p>}
                  <button type="button" className={`${BUTTON} mt-4`} disabled={busy || !freshDetail || row.status !== "charge_uncertain"} onClick={() => void runAction("reconcile")}>{activeAction === "reconcile" ? "Requesting status…" : "Reconcile — request status only"}</button>
                </div>
              </div>
              {busy && <p role="status" className="mt-3 text-sm text-gray-600">Verifying server state. Actions remain locked until the records refresh.</p>}
            </div>
            <PaymentHistory row={row} />
          </> : <p className="text-sm text-gray-500">Order details are unavailable. Refresh before taking action.</p>}
        </section>}
      </main>
    </div>
  );
}
