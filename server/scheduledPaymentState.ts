import { TRPCError } from "@trpc/server";

/** These markers fit the existing varchar(65); no schema migration is needed. */
export const ADMIN_CANCELLED_PREFIX = "cancelled-by-admin-";
export const ADMIN_CANCEL_PENDING_PREFIX = `${ADMIN_CANCELLED_PREFIX}pending-`;
export const COLLECTION_CLAIM_PREFIX = "collecting-balance-";
export const SCHEDULING_CLAIM_PREFIX = "scheduling-balance-";

type PaymentState = {
  status: string;
  remainingAmount: number;
  scheduledChargePaymentCronTaskUid?: string | null;
};

export function isScheduledPaymentCancelled(payment: Pick<PaymentState, "scheduledChargePaymentCronTaskUid">): boolean {
  return payment.scheduledChargePaymentCronTaskUid?.startsWith(ADMIN_CANCELLED_PREFIX) === true;
}

export function isCollectionClaimed(payment: Pick<PaymentState, "scheduledChargePaymentCronTaskUid">): boolean {
  return payment.scheduledChargePaymentCronTaskUid?.startsWith(COLLECTION_CLAIM_PREFIX) === true;
}

export function assertRemainingCollectionAllowed(payment: PaymentState): void {
  if (isScheduledPaymentCancelled(payment)) {
    throw new TRPCError({ code: "CONFLICT", message: "Scheduled payment was cancelled by an admin. Use explicit admin rescheduling before collecting the balance." });
  }
  if (payment.status === "fully_paid" || payment.scheduledChargePaymentCronTaskUid?.startsWith("cancelled-by-charge-")) {
    throw new TRPCError({ code: "CONFLICT", message: "This payment has already been paid in full." });
  }
  if (!Number.isSafeInteger(payment.remainingAmount) || payment.remainingAmount <= 0) {
    throw new TRPCError({ code: "PRECONDITION_FAILED", message: "This payment has no positive remaining balance." });
  }
  if (payment.status !== "deposit_paid" && payment.status !== "failed") {
    throw new TRPCError({ code: "PRECONDITION_FAILED", message: "The deposit must be paid before scheduling or collecting the balance." });
  }
  if (isCollectionClaimed(payment) || payment.scheduledChargePaymentCronTaskUid?.startsWith(SCHEDULING_CLAIM_PREFIX)) {
    throw new TRPCError({ code: "CONFLICT", message: "A balance operation is already in progress or its provider outcome is unknown. Reconcile it before retrying." });
  }
}
