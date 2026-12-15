import React, { useState } from "react";
import { trpc } from "@/lib/trpc";
import { toast } from "sonner";

export function isFutureChargeCancelled(uid: string | null | undefined): boolean {
  return !!uid?.startsWith("cancelled-by-admin-");
}

export function isFutureChargeCancellationPending(uid: string | null | undefined): boolean {
  return !!uid && (uid.startsWith("cancelled-by-admin-pending-") || uid.startsWith("cancelled-by-admin-rescheduling-"));
}

export function canCancelFutureCharge(status: string, remainingAmount: number): boolean {
  return (status === "deposit_paid" || status === "failed") && remainingAmount > 0;
}

type Props = {
  paymentId: number;
  patientName: string | null;
  status: string;
  remainingAmount: number;
  scheduledUid: string | null;
  onChanged: () => void;
};

export default function AdminScheduledPaymentActions(props: Props) {
  const [confirming, setConfirming] = useState(false);
  const [rescheduling, setRescheduling] = useState(false);
  const [date, setDate] = useState("");
  const amount = `$${(props.remainingAmount / 100).toFixed(2)}`;
  const cancelled = isFutureChargeCancelled(props.scheduledUid);
  const cancelMutation = trpc.stripe.cancelScheduledPayment.useMutation({
    onSuccess: () => {
      setConfirming(false);
      toast.success(`Future ${amount} charge cancelled. The deposit and appointment are unchanged.`);
      props.onChanged();
    },
    onError: error => { toast.error(`Cancellation failed: ${error.message}`); props.onChanged(); },
  });
  const rescheduleMutation = trpc.stripe.rescheduleCancelledPayment.useMutation({
    onSuccess: () => {
      setRescheduling(false); setDate("");
      toast.success(`Future ${amount} charge re-enabled for the selected date.`);
      props.onChanged();
    },
    onError: error => toast.error(`Rescheduling failed: ${error.message}`),
  });
  const busy = cancelMutation.isPending || rescheduleMutation.isPending;
  if (!canCancelFutureCharge(props.status, props.remainingAmount)) return null;

  if (isFutureChargeCancellationPending(props.scheduledUid)) return (
    <div className="flex flex-col gap-1" data-future-charge-cancelled>
      <span className="text-xs font-semibold text-amber-800">Future charges blocked — cancellation needs review</span>
      <p className="text-xs text-gray-600">An already-started charge may still complete. Check the provider before rescheduling.</p>
      <button type="button" disabled={busy} onClick={() => cancelMutation.mutate({ paymentId: props.paymentId })} className="text-xs px-2 py-1 bg-amber-50 text-amber-800 border border-amber-200 rounded disabled:opacity-50">{busy ? "Checking..." : "Recheck cancellation"}</button>
    </div>
  );

  if (cancelled) return (
    <div className="flex flex-col gap-1" data-future-charge-cancelled>
      <span className="text-xs font-semibold text-red-700">Future charge cancelled</span>
      {!rescheduling ? <button type="button" onClick={() => setRescheduling(true)} className="text-xs px-2 py-1 bg-blue-50 text-blue-700 border border-blue-200 rounded hover:bg-blue-100">Reschedule charge</button> : (
        <div className="flex flex-col gap-1" role="group" aria-label="Re-enable cancelled future charge">
          <p className="text-xs text-gray-600">This explicitly re-enables collection of {amount}.</p>
          <label className="text-xs text-gray-600">New charge date
            <input type="date" value={date} onChange={e => setDate(e.target.value)} disabled={busy} className="block text-xs border border-gray-300 rounded px-2 py-1" />
          </label>
          <button type="button" disabled={busy || !date} onClick={() => {
            const appointmentDate = new Date(date + "T09:00:00Z").getTime();
            if (!Number.isFinite(appointmentDate) || appointmentDate <= Date.now()) { toast.error("Select a future charge date."); return; }
            rescheduleMutation.mutate({ paymentId: props.paymentId, appointmentDate });
          }} className="text-xs px-2 py-1 bg-blue-600 text-white rounded disabled:opacity-50">{busy ? "Rescheduling..." : `Confirm reschedule ${amount}`}</button>
          <button type="button" disabled={busy} onClick={() => setRescheduling(false)} className="text-xs text-gray-600">Keep cancelled</button>
        </div>
      )}
    </div>
  );

  return (
    <div className="flex flex-col gap-1 mb-2" data-scheduled-payment-cancellation>
      {!confirming ? <button type="button" disabled={busy} onClick={() => setConfirming(true)} className="text-xs px-2 py-1 bg-red-50 text-red-700 border border-red-200 rounded hover:bg-red-100 disabled:opacity-50">Cancel scheduled payment</button> : (
        <div role="alertdialog" aria-label={`Cancel future charge for ${props.patientName || "this payment"}`} className="flex flex-col gap-1">
          <p className="text-xs font-semibold text-red-700">Cancel the future {amount} charge?</p>
          <p className="text-xs text-gray-600">The deposit is not refunded and the appointment is not cancelled. A charge already in progress may be too late to stop.</p>
          <button type="button" disabled={busy} onClick={() => cancelMutation.mutate({ paymentId: props.paymentId })} className="text-xs px-2 py-1 bg-red-600 text-white rounded disabled:opacity-50">{busy ? "Cancelling..." : "Yes, cancel future charge"}</button>
          <button type="button" disabled={busy} onClick={() => setConfirming(false)} className="text-xs text-gray-600">Keep scheduled payment</button>
        </div>
      )}
    </div>
  );
}
