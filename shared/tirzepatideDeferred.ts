export const DEFERRED_BILLING_CONSENT_VERSION = "tirzepatide-deferred-v1";
export const DEFERRED_BILLING_CONSENT = "I authorize MedMethod Direct to securely save my payment method and charge the displayed order total, including shipping, only after medical approval. No charge, authorization or funds hold will occur at checkout. If my order is rejected, it will not be charged.";
export type DeferredPaymentStatus = "awaiting_card_setup" | "setup_uncertain" | "pending_medical_review" | "pending_approval" | "rejected" | "charge_uncertain" | "declined" | "paid";
export type DeferredCardMetadata = { brand: string; last4: string; expiryMonth?: string; expiryYear?: string };
export type DeferredActivity = { id: string; at: number; actor: string; action: string; reason?: string; transactionId?: string };
export type DeferredNotification = { key: string; kind: "order_received" | "payment_received"; status: "queued" | "mocked" | "sent" | "failed" | "unknown" | "skipped"; createdAt: number; attemptedAt?: number; sentAt?: number; providerMessageId?: string };
export type DeferredPaymentData = {
  version: 1; status: DeferredPaymentStatus;
  consent: { version: string; text: string; acceptedAt: number; totalCents: number; currency: "USD" };
  setupAttemptId?: string; setupClaimedAt?: number;
  /** Sensitive vault credential: encrypted server-side only, never returned to patient/admin. */
  vault?: { token: string; tokenType: "GATEWAY_TOKEN"; siteId: string; clientIdHash: string; enrolledAt: number; card: DeferredCardMetadata };
  medicalSubmittedAt?: number;
  medicalApproval?: { at: number; actor: string; reference: string };
  chargeAttemptId?: string; chargeClaimedAt?: number;
  activities: DeferredActivity[]; notifications: DeferredNotification[];
};
export type DeferredPaymentRow = {
  orderId: string; name: string; email: string; phone: string; plan: string;
  medicationCents: number; shippingCents: number; totalCents: number; currency: "USD";
  environment: "sandbox"; status: DeferredPaymentStatus | "legacy_paid" | "legacy_unpaid";
  card: DeferredCardMetadata | null; transactionId: string | null; createdAt: number;
  medicalSubmitted: boolean; medicalApproved: boolean;
  canApprove: boolean; canReject: boolean; canRecordMedicalApproval: boolean;
  activities: DeferredActivity[]; notifications: DeferredNotification[];
};
export type DeferredReadiness = { mode: "sandbox"; enrollmentEnabled: boolean; chargingEnabled: boolean; message: string };
export type DeferredPatientResult = { orderId: string; status: DeferredPaymentStatus; cardSaved: boolean; paymentVerified: boolean; totalCents: number; shippingCents: number; card: DeferredCardMetadata | null; message: string };
