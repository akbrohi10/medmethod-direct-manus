import type { TirzepatidePhase1 } from "./tirzepatideLpModel";
import type { TirzepatideLpPaymentRecord } from "./tirzepatideLpPayment";
import type { DeferredPaymentData } from "../shared/tirzepatideDeferred";

export type TirzepatideLpDeliveryRecord = {
  status: "pending" | "processing" | "sent" | "failed";
  attempts: number; nextAttemptAt: number; leaseExpiresAt?: number; httpStatus: number;
  payload?: Record<string, unknown>;
};
export type TirzepatideLpOrderRecord = TirzepatideLpPaymentRecord<TirzepatidePhase1> & {
  publicOrigin?: string;
  completedAt?: number;
  deferred?: DeferredPaymentData;
  medical?: Record<string, unknown>;
  documents?: Record<string, string>;
  deliveries?: Partial<Record<"paid" | "medical" | "reminder", TirzepatideLpDeliveryRecord>>;
  resumeToken?: string;
  resumeTokenHash?: string;
  resumeExpiresAt?: number;
  resumeConsumedAt?: number;
  retryCheckoutUUID?: string;
  nextSweepAt?: number;
  /** Random browser measurement receipt, claimed once after verified live Corepay payment. */
  paidMetaClaim?: { eventId: string; claimedAt: number };
  keragonFailed?: boolean;
  /** Admin walkthrough only: never a provider capture or clinical submission. */
  demoSimulation?: { status: "checkout_complete" | "completed" };
  adminSample?: {
    paid: Record<string, unknown>; medical: Record<string, unknown>;
    paid_status: number; medical_status: number;
    paid_attempted: boolean; medical_attempted: boolean;
  };
};
