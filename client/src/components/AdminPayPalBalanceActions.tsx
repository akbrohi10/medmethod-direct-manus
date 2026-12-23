import React, { useEffect, useRef, useState } from "react";
import { trpc } from "@/lib/trpc";
import {
  canRetryPayPalBalance, matchesPayPalVerification, payPalBalanceSnapshot,
  payPalBalanceStatus, usdCents, verificationTime,
  type PayPalBalancePayment, type PayPalBalanceVerification,
} from "@/lib/paypalBalanceDisplay";

type Props = {
  payment: PayPalBalancePayment;
  // Every completed payment-list fetch invalidates earlier verification/confirmation.
  revision: number;
  onVerified: (result: PayPalBalanceVerification | null, snapshot: string, revision: number) => void;
  onChanged: () => Promise<unknown>;
};

type Evidence = { scope: string; result: PayPalBalanceVerification };

export default function AdminPayPalBalanceActions(props: Props) {
  const snapshot = payPalBalanceSnapshot(props.payment);
  const scope = `${props.revision}:${snapshot}`;
  const current = useRef({ ...props, snapshot, scope });
  current.current = { ...props, snapshot, scope };
  const mounted = useRef(true);
  const busyRef = useRef(false); // Blocks same-tick duplicates across both operations.
  const attemptedEvidenceRef = useRef<PayPalBalanceVerification | null>(null);
  const authorityRef = useRef<Evidence | null>(null);
  const confirmationRef = useRef<Evidence | null>(null);
  const [busy, setBusy] = useState(false);
  const [evidence, setEvidence] = useState<Evidence | null>(null);
  const [confirmation, setConfirmation] = useState<Evidence | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [retryBlocked, setRetryBlocked] = useState(false);
  const verifyQuery = trpc.paypal.verifyBalance.useQuery({ paymentId: props.payment.id }, {
    enabled: false,
    retry: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    refetchOnMount: false,
  });
  const retryMutation = trpc.paypal.retryDeclinedBalance.useMutation({ retry: false });
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  // Do not read query.data: it may contain evidence cached for an older row snapshot.
  const verified = evidence?.scope === scope ? evidence.result : null;
  const confirming = confirmation?.result.paymentId === props.payment.id ? confirmation : null;
  const allowed = !retryBlocked && canRetryPayPalBalance(props.payment, verified);

  async function verify() {
    if (busyRef.current || current.current.scope !== scope) return;
    busyRef.current = true;
    setBusy(true);
    const request = current.current;
    // Discard retry authority while a new check is in flight, even if it fails.
    authorityRef.current = null;
    setEvidence(null);
    request.onVerified(null, request.snapshot, request.revision);
    try {
      const response = await verifyQuery.refetch();
      if (!mounted.current || current.current.scope !== request.scope) return;
      if (response.error || !response.data || !matchesPayPalVerification(request.payment, response.data)) {
        setError("Balance verification is unavailable or no longer matches this payment. No charge was started. Verify again before retrying.");
        return;
      }
      setEvidence({ scope: request.scope, result: response.data });
      authorityRef.current = { scope: request.scope, result: response.data };
      confirmationRef.current = null;
      setConfirmation(null);
      attemptedEvidenceRef.current = null;
      setRetryBlocked(false);
      setError(""); setNotice("");
      request.onVerified(response.data, request.snapshot, request.revision);
    } catch {
      if (mounted.current && current.current.scope === request.scope)
        setError("Balance verification failed. No charge was started. Verify again before retrying.");
    } finally {
      busyRef.current = false;
      if (mounted.current) setBusy(false);
    }
  }

  async function retry() {
    if (busyRef.current || current.current.scope !== scope || !confirming || confirming.scope !== scope || !allowed || confirming.result !== verified) return;
    const request = current.current;
    const result = confirming.result;
    if (authorityRef.current?.scope !== scope || authorityRef.current.result !== result || confirmationRef.current?.result !== result) return;
    if (attemptedEvidenceRef.current === result) return;
    attemptedEvidenceRef.current = result;
    authorityRef.current = null;
    busyRef.current = true; setBusy(true); setRetryBlocked(true);
    try {
      // Backend MUST freshly verify the decline, snapshot and durable claim.
      // Client evidence is display/confirmation only, never charge authority.
      await retryMutation.mutateAsync({
        paymentId: request.payment.id,
        expectedOrderId: result.orderId!,
        expectedAmount: result.outstandingAmount,
      });
      if (!mounted.current || current.current.payment.id !== request.payment.id) return;
      setNotice("Retry returned successfully. Checking the refreshed payment and PayPal capture; payment is not yet confirmed here.");
      setEvidence(null);
      request.onVerified(null, request.snapshot, request.revision);
      await request.onChanged();
      if (!mounted.current || current.current.payment.id !== request.payment.id) return;
      // Only this explicitly confirmed retry triggers a follow-up read. Never on load.
      const response = await verifyQuery.refetch();
      const followUp = current.current;
      if (!mounted.current || followUp.payment.id !== request.payment.id) return;
      if (response.error || !response.data || !matchesPayPalVerification(followUp.payment, response.data)) {
        setError("The retry result could not be verified. Do not charge again; use Verify PayPal balance to reconcile it.");
        return;
      }
      setEvidence({ scope: followUp.scope, result: response.data });
      followUp.onVerified(response.data, followUp.snapshot, followUp.revision);
      if (response.data.outcome === "paid") {
        setConfirmation(null); setError("");
        setNotice("PayPal confirms the balance is paid. No further charge is allowed.");
      } else {
        setError("The retry is not confirmed paid. Do not charge again until a fresh verification authorizes a new decline retry.");
      }
    } catch {
      if (mounted.current && current.current.payment.id === request.payment.id) {
        setError("The retry could not be confirmed. A charge may have started. Do not retry automatically; verify the PayPal balance before any further attempt.");
        // Keep confirmation/error, but stale decline evidence must not remain payment proof.
        setEvidence(null);
        request.onVerified(null, request.snapshot, request.revision);
      }
    } finally {
      busyRef.current = false;
      if (mounted.current) setBusy(false);
    }
  }

  const button = "text-xs px-2 py-1 rounded border disabled:opacity-50";
  return (
    <div className="flex flex-col gap-2 min-w-56 max-w-sm" data-paypal-balance-actions>
      <span className={`text-xs font-semibold ${verified?.outcome === "paid" ? "text-green-700" : "text-amber-800"}`}>
        {payPalBalanceStatus(props.payment.status, verified)}
      </span>
      {verified ? <div className="text-xs text-gray-700" aria-live="polite">
        <p>Deposit {verified.depositStatus === "paid" ? "paid" : "unverified"}: {usdCents(verified.depositAmount)}</p>
        <p>Balance {usdCents(verified.outstandingAmount)} {verified.outcome === "paid" ? "outstanding — Paid in full (PayPal verified)" : "unpaid / outstanding"}</p>
        <p>{verified.mode === "live" ? "Live" : "Sandbox"} · Verified <time dateTime={verificationTime(verified.checkedAt)}>{verificationTime(verified.checkedAt)}</time> (UTC)</p>
        <p>Latest attempt: {verified.attemptedAt === null ? "No confirmed attempt timestamp" : <time dateTime={verificationTime(verified.attemptedAt)}>{verificationTime(verified.attemptedAt)}</time>}</p>
        {verified.message && <p>{verified.message}</p>}
      </div> : <p className="text-xs text-gray-600">Recorded status is not PayPal payment proof. Verify the linked balance before any retry.</p>}
      <button type="button" disabled={busy} onClick={verify} className={`${button} bg-blue-50 text-blue-800 border-blue-200`}>
        {busy ? "Checking / processing…" : "Verify PayPal balance"}
      </button>
      {!props.payment.paypalVaultToken && <p className="text-xs text-gray-600">No saved card: balance retry is unavailable.</p>}
      {props.payment.scheduledChargePaymentCronTaskUid?.startsWith("cancelled-by-admin-") && <p className="text-xs text-red-700">Future charge cancelled or blocked by admin. No retry is allowed.</p>}
      {allowed && !confirming && <button type="button" disabled={busy} onClick={() => {
        if (!busyRef.current && current.current.scope === scope && verified && authorityRef.current?.result === verified) {
          confirmationRef.current = { scope, result: verified };
          setConfirmation(confirmationRef.current);
        }
      }} className={`${button} bg-orange-50 text-orange-800 border-orange-200`}>Retry declined balance {usdCents(verified!.outstandingAmount)}</button>}
      {confirming && <div role="alertdialog" aria-label="Confirm PayPal balance retry" className="flex flex-col gap-1 border border-orange-200 rounded p-2">
        <p className="text-xs font-semibold text-orange-800">Charge {props.payment.patientName || "this patient"} {usdCents(confirming.result.outstandingAmount)} NOW?</p>
        <p className="text-xs text-gray-700">{confirming.result.mode === "live" ? "Live — this charges the saved card now with real money." : "Sandbox — this attempts a test charge on the saved card now."} The deposit and appointment are unchanged.</p>
        <button type="button" disabled={busy || !allowed || confirming.scope !== scope || confirming.result !== verified} onClick={retry} className={`${button} bg-orange-700 text-white border-orange-700`}>{busy ? "Processing…" : `Confirm ${confirming.result.mode === "live" ? "Live" : "Sandbox"} charge ${usdCents(confirming.result.outstandingAmount)} now`}</button>
        <button type="button" disabled={busy} onClick={() => { confirmationRef.current = null; setConfirmation(null); }} className={`${button} text-gray-700`}>Cancel confirmation</button>
      </div>}
      {notice && <p role="status" className="text-xs text-gray-700">{notice}</p>}
      {error && <p role="alert" className="text-xs text-red-700">{error}</p>}
    </div>
  );
}
