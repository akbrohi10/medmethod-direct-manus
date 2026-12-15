/**
 * scheduledChargeHandler.ts
 *
 * Express handler for POST /api/scheduled/sweep-due-charges
 *
 * Called by the global hourly Heartbeat cron job.
 * Sweeps all `deposit_paid` payments whose appointmentDate has passed (or is now)
 * and charges the persisted remaining balance off-session for each one.
 *
 * Supports both Stripe and PayPal payment providers.
 *
 * Auth: cron-only — must have user.isCron === true.
 * Idempotent: skips payments already fully_paid or failed.
 */

import type { Request, Response } from "express";
import { and, eq, isNotNull, isNull, lt, lte, notLike, or } from "drizzle-orm";
import { getDb } from "./db";
import { payments } from "../drizzle/schema";
import { sdk } from "./_core/sdk";
import { createHeartbeatJob, listHeartbeatJobs } from "./_core/heartbeat";
import { chargePayPalVault } from "./routers/paypal";
import { collectStripeBalance } from "./scheduledPaymentOperations";
import { assertRemainingCollectionAllowed } from "./scheduledPaymentState";
import { getPaymentById } from "./db";

/**
 * Ensure the global hourly sweep cron job exists.
 * Idempotent — safe to call on every server startup.
 * Uses the project owner identity (empty session token).
 */
export async function ensureGlobalSweepCron(): Promise<void> {
  const CRON_NAME = "sweep-due-charges-hourly";
  try {
    // Check if already registered
    const { jobs } = await listHeartbeatJobs("", { pageSize: 100 });
    const existing = jobs.find((j) => j.name === CRON_NAME);
    if (existing) {
      console.log(`[SweepCron] Global sweep cron already registered (taskUid: ${existing.taskUid})`);
      return;
    }
    // Register: every hour at :00 (6-field format: sec min hour dom mon dow)
    const job = await createHeartbeatJob(
      {
        name: CRON_NAME,
        cron: "0 0 * * * *",
        path: "/api/scheduled/sweep-due-charges",
        method: "POST",
        description: "Hourly sweep: charge all due deposit_paid payments (Stripe + PayPal)",
      },
      ""
    );
    console.log(`[SweepCron] Global sweep cron registered (taskUid: ${job.taskUid})`);
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error(`[SweepCron] Failed to register global sweep cron: ${msg}`);
    throw err;
  }
}

// ─── Core sweep logic (exported so admin tRPC can call it directly) ─────────────

export async function runSweep(): Promise<{
  ok: boolean;
  swept: number;
  results: Array<{ paymentId: number; provider: string; status: string; error?: string }>;
  timestamp: string;
}> {
  const db = await getDb();
  if (!db) throw new Error("Database unavailable");

  const nowMs = Date.now();

  // Compute end-of-day (23:59:59.999) for today in UTC so that any payment
  // whose appointmentDate falls anywhere on today (or earlier) is charged as
  // soon as the first sweep fires on that day, not waiting for the exact time.
  const todayEndMs = (() => {
    const d = new Date(nowMs);
    d.setUTCHours(23, 59, 59, 999);
    return d.getTime();
  })();

  // ── 2a. Clean up stale pending records (abandoned form sessions) ─────────
  // Pending records with no PayPal order ID or Stripe PI are orphans created
  // when the payment form loaded but was never completed. Delete them if they
  // are older than 2 hours to keep the admin dashboard clean.
  const twoHoursAgoMs = nowMs - 2 * 60 * 60 * 1000;
  const twoHoursAgoDate = new Date(twoHoursAgoMs);
  await db
    .delete(payments)
    .where(
      and(
        eq(payments.status, "pending"),
        isNull(payments.paypalOrderId),
        isNull(payments.depositPaymentIntentId),
        lt(payments.createdAt, twoHoursAgoDate)
      )
    );
  console.log(`[SweepDueCharges] Cleaned up stale pending orphans older than 2h`);

  // ── 2b. Find all deposit_paid payments whose appointment date has passed ──
  // Include both Stripe (have scheduledChargePaymentIntentId) and PayPal
  // (have paypalOrderId and paymentProvider = 'paypal') payments.
  const duePayments = await db
    .select()
    .from(payments)
    .where(
      and(
        eq(payments.status, "deposit_paid"),
        or(isNull(payments.scheduledChargePaymentCronTaskUid), and(
          notLike(payments.scheduledChargePaymentCronTaskUid, "cancelled-%"),
          notLike(payments.scheduledChargePaymentCronTaskUid, "collecting-balance-%"),
          notLike(payments.scheduledChargePaymentCronTaskUid, "scheduling-balance-%")
        )),
        isNotNull(payments.appointmentDate),
        lte(payments.appointmentDate, todayEndMs),
        or(
          // Stripe: has a scheduled PI
          isNotNull(payments.scheduledChargePaymentIntentId),
          // PayPal: has a paypal order ID (sweep approach)
          and(
            eq(payments.paymentProvider, "paypal"),
            isNotNull(payments.paypalOrderId)
          )
        )
      )
    );

  console.log(`[SweepDueCharges] Found ${duePayments.length} due payment(s) to charge`);
  console.log(`[SweepDueCharges] nowMs=${nowMs} (${new Date(nowMs).toISOString()})`);
  for (const p of duePayments) {
    console.log(`[SweepDueCharges] Due payment: id=${p.id} provider=${p.paymentProvider} appointmentDate=${p.appointmentDate} (${p.appointmentDate ? new Date(p.appointmentDate).toISOString() : 'null'}) hasVault=${!!p.paypalVaultToken} orderId=${p.paypalOrderId}`);
  }

  // Also log all deposit_paid PayPal payments for debugging
  const allDepositPaid = await db.select().from(payments).where(and(eq(payments.status, 'deposit_paid'), eq(payments.paymentProvider, 'paypal')));
  console.log(`[SweepDueCharges] All deposit_paid PayPal payments (${allDepositPaid.length}):`);
  for (const p of allDepositPaid) {
    console.log(`  id=${p.id} appointmentDate=${p.appointmentDate} hasVault=${!!p.paypalVaultToken} orderId=${p.paypalOrderId}`);
  }

  const results: Array<{
      paymentId: number;
      provider: string;
      status: string;
      error?: string;
    }> = [];

  // Every provider path re-reads state and atomically claims the balance. The
  // original query may be stale by the time this loop reaches a payment.
  for (const payment of duePayments) {
    results.push(await collectDuePayment(payment.id, todayEndMs));
  }

  return {
    ok: true,
    swept: duePayments.length,
    results,
    timestamp: new Date().toISOString(),
  };
}

/** One due-payment operation; exposed for isolated mocked tests, not a new API. */
export async function collectDuePayment(paymentId: number, todayEndMs: number): Promise<{ paymentId: number; provider: string; status: string; error?: string }> {
  const payment = await getPaymentById(paymentId);
  const provider = payment?.paymentProvider ?? "unknown";
  try {
    if (!payment) return { paymentId, provider, status: "skipped_not_found" };
    assertRemainingCollectionAllowed(payment);
    if (payment.status !== "deposit_paid" || !payment.appointmentDate || payment.appointmentDate > todayEndMs) {
      return { paymentId, provider, status: "skipped_not_due" };
    }
    if (provider === "paypal") {
      if (!payment.paypalVaultToken) return { paymentId, provider, status: "skipped_no_vault_token" };
      const result = await chargePayPalVault(paymentId, payment.paypalVaultToken, payment.paypalMode ?? "sandbox", payment.paypalVaultPaymentSource ?? "card", todayEndMs);
      return { paymentId, provider, status: result.success ? "fully_paid" : "failed", ...(result.error ? { error: result.error } : {}) };
    }
    await collectStripeBalance(paymentId, true, undefined, todayEndMs);
    return { paymentId, provider, status: "fully_paid" };
  } catch (error) {
    // The guarded collector records only verified results. Never mark a stale,
    // cancelled or unknown-in-flight payment as failed from this outer loop.
    return { paymentId, provider, status: "blocked_or_failed", error: error instanceof Error ? error.message : String(error) };
  }
}

// ─── HTTP handler (cron-only) ────────────────────────────────────────────────────────

export async function chargeRemainingHandler(req: Request, res: Response) {
  try {
    // Authenticate — cron-only
    const user = await sdk.authenticateRequest(req);
    if (!user.isCron) {
      return res.status(403).json({ error: "cron-only endpoint" });
    }
    const result = await runSweep();
    return res.json(result);
  } catch (err: unknown) {
    const errMsg = err instanceof Error ? err.message : String(err);
    const stack = err instanceof Error ? err.stack : undefined;
    console.error("[SweepDueCharges] Unhandled error:", errMsg);
    return res.status(500).json({ error: errMsg, stack, timestamp: new Date().toISOString() });
  }
}
