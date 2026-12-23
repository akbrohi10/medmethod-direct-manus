// All monetary values in verification and retry inputs are integer USD cents.
export type PayPalBalanceVerification = {
  paymentId: number;
  mode: "sandbox" | "live";
  outcome: "paid" | "declined" | "pending" | "unknown" | "not_attempted" | "cancelled";
  depositStatus: "paid" | "unverified";
  depositAmount: number;
  balanceAmount: number;
  outstandingAmount: number;
  orderId: string | null;
  captureId: string | null;
  checkedAt: number;
  attemptedAt: number | null;
  retryAllowed: boolean;
  message?: string;
};

export type PayPalBalancePayment = {
  id: number;
  patientName: string | null;
  status: string;
  depositAmount: number;
  remainingAmount: number;
  paypalRemainingOrderId: string | null;
  paypalMode: "sandbox" | "live" | null;
  paypalVaultToken: string | null;
  scheduledChargePaymentCronTaskUid: string | null;
  updatedAt: Date | string | number;
  appointmentDate?: number | null;
  paypalApplePayVaultStatus?: string | null;
  paypalApplePayConsentAt?: Date | string | null;
};

export const usdCents = (amount: number) => `$${(amount / 100).toFixed(2)}`;
export const verificationTime = (value: number) => new Date(value).toISOString();

export function payPalBalanceSnapshot(payment: PayPalBalancePayment): string {
  return JSON.stringify([
    payment.id, payment.status, payment.depositAmount, payment.remainingAmount,
    payment.paypalRemainingOrderId, payment.paypalMode,
    payment.scheduledChargePaymentCronTaskUid, payment.updatedAt,
    Boolean(payment.paypalVaultToken), payment.appointmentDate,
    payment.paypalApplePayVaultStatus, payment.paypalApplePayConsentAt,
  ]);
}

export function matchesPayPalVerification(payment: PayPalBalancePayment, result: PayPalBalanceVerification): boolean {
  const updatedAt = new Date(payment.updatedAt).getTime();
  return result.paymentId === payment.id && result.orderId === payment.paypalRemainingOrderId &&
    result.mode === payment.paypalMode && result.balanceAmount === payment.remainingAmount &&
    result.depositAmount === payment.depositAmount && Number.isSafeInteger(result.outstandingAmount) &&
    result.outstandingAmount >= 0 && result.outstandingAmount <= result.balanceAmount &&
    Number.isFinite(result.checkedAt) && result.checkedAt > 0 &&
    (!Number.isFinite(updatedAt) || result.checkedAt >= updatedAt) &&
    (result.attemptedAt === null || (Number.isFinite(result.attemptedAt) && result.attemptedAt > 0 && result.attemptedAt <= result.checkedAt)) &&
    (result.outcome !== "paid" || (result.outstandingAmount === 0 && !!result.captureId));
}

export function canRetryPayPalBalance(payment: PayPalBalancePayment, result: PayPalBalanceVerification | null): boolean {
  return !!result && matchesPayPalVerification(payment, result) && result.outcome === "declined" &&
    result.depositStatus === "paid" && result.retryAllowed && !!result.orderId &&
    result.outstandingAmount > 0 && result.outstandingAmount === result.balanceAmount &&
    !!payment.paypalVaultToken && !payment.scheduledChargePaymentCronTaskUid?.startsWith("cancelled-by-admin-");
}

export function payPalBalanceStatus(recordedStatus: string, result?: PayPalBalanceVerification | null): string {
  if (!result) return recordedStatus === "fully_paid" ? "Recorded fully paid — unverified" : "Balance unverified";
  return ({ paid: "Balance paid — verified", declined: "Balance declined — unpaid", pending: "Balance pending",
    unknown: "Balance unknown — verify", not_attempted: "Balance not attempted", cancelled: "Future charge cancelled" })[result.outcome];
}
