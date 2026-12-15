import { and, desc, eq, gt, isNull, lt, notLike, or } from "drizzle-orm";
import { drizzle } from "drizzle-orm/mysql2";
import {
  CareTeamBookingCalendarEvent,
  EmailDeliveryLog,
  EmailSettings,
  EmailTemplate,
  IntakeDeliverySettings,
  InsertCareTeamBookingCalendarEvent,
  InsertEmailDeliveryLog,
  InsertEmailSettings,
  InsertEmailTemplate,
  InsertIntakeDeliverySettings,
  InsertPayment,
  InsertPaypalSettings,
  InsertStripeSettings,
  InsertUser,
  Payment,
  PaypalSettings,
  StripeSettings,
  SuperAdminCredential,
  careTeamBookingCalendarEvents,
  emailDeliveryLog,
  emailSettings,
  emailTemplates,
  intakeDeliverySettings,
  payments,
  paypalSettings,
  stripeSettings,
  superAdminCredentials,
  users,
} from "../drizzle/schema";
import { ENV } from './_core/env';

let _db: ReturnType<typeof drizzle> | null = null;

// Lazily create the drizzle instance so local tooling can run without a DB.
export async function getDb() {
  if (!_db && process.env.DATABASE_URL) {
    try {
      _db = drizzle(process.env.DATABASE_URL);
    } catch (error) {
      console.warn("[Database] Failed to connect:", error);
      _db = null;
    }
  }
  return _db;
}

export async function upsertUser(user: InsertUser): Promise<void> {
  if (!user.openId) {
    throw new Error("User openId is required for upsert");
  }

  const db = await getDb();
  if (!db) {
    console.warn("[Database] Cannot upsert user: database not available");
    return;
  }

  try {
    const values: InsertUser = {
      openId: user.openId,
    };
    const updateSet: Record<string, unknown> = {};

    const textFields = ["name", "email", "loginMethod"] as const;
    type TextField = (typeof textFields)[number];

    const assignNullable = (field: TextField) => {
      const value = user[field];
      if (value === undefined) return;
      const normalized = value ?? null;
      values[field] = normalized;
      updateSet[field] = normalized;
    };

    textFields.forEach(assignNullable);

    if (user.lastSignedIn !== undefined) {
      values.lastSignedIn = user.lastSignedIn;
      updateSet.lastSignedIn = user.lastSignedIn;
    }
    if (user.role !== undefined) {
      values.role = user.role;
      updateSet.role = user.role;
    } else if (user.openId === ENV.ownerOpenId) {
      values.role = 'admin';
      updateSet.role = 'admin';
    }

    if (!values.lastSignedIn) {
      values.lastSignedIn = new Date();
    }

    if (Object.keys(updateSet).length === 0) {
      updateSet.lastSignedIn = new Date();
    }

    await db.insert(users).values(values).onDuplicateKeyUpdate({
      set: updateSet,
    });
  } catch (error) {
    console.error("[Database] Failed to upsert user:", error);
    throw error;
  }
}

export async function getUserByOpenId(openId: string) {
  const db = await getDb();
  if (!db) {
    console.warn("[Database] Cannot get user: database not available");
    return undefined;
  }

  const result = await db.select().from(users).where(eq(users.openId, openId)).limit(1);

  return result.length > 0 ? result[0] : undefined;
}

// ─── Stripe Settings ────────────────────────────────────────────────────────

/**
 * Get the single stripe settings row (id = 1).
 * Returns null if not yet configured.
 */
export async function getStripeSettings(): Promise<StripeSettings | null> {
  const db = await getDb();
  if (!db) return null;
  const result = await db.select().from(stripeSettings).limit(1);
  return result.length > 0 ? result[0] : null;
}

/**
 * Upsert the stripe settings row (always id = 1).
 */
export async function upsertStripeSettings(
  data: Partial<InsertStripeSettings>
): Promise<void> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");

  const existing = await getStripeSettings();
  if (existing) {
    await db
      .update(stripeSettings)
      .set({ ...data, updatedAt: new Date() })
      .where(eq(stripeSettings.id, existing.id));
  } else {
    await db.insert(stripeSettings).values({
      mode: "test",
      ...data,
    });
  }
}

// ─── Payments ───────────────────────────────────────────────────────────────

/**
 * Create a new payment record after the $50 deposit is collected.
 */
export async function createPayment(data: InsertPayment): Promise<number> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  const result = await db.insert(payments).values(data);
  return (result[0] as { insertId: number }).insertId;
}

/**
 * Update an existing payment record (e.g., after scheduling the $149 charge).
 */
export async function updatePayment(
  id: number,
  data: Partial<InsertPayment>
): Promise<void> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  await db
    .update(payments)
    .set({ ...data, updatedAt: new Date() })
    .where(and(
      eq(payments.id, id),
      // Legacy/public callbacks may never remove an admin cancellation or steal
      // an in-flight balance claim. Guarded balance operations use the CAS below.
      ...(data.scheduledChargePaymentCronTaskUid !== undefined || data.scheduledChargePaymentIntentId !== undefined || data.status !== undefined || data.appointmentDate !== undefined || data.remainingAmount !== undefined
        ? [or(isNull(payments.scheduledChargePaymentCronTaskUid), and(
            notLike(payments.scheduledChargePaymentCronTaskUid, "cancelled-by-admin-%"),
            notLike(payments.scheduledChargePaymentCronTaskUid, "collecting-balance-%"),
            notLike(payments.scheduledChargePaymentCronTaskUid, "scheduling-balance-%")
          ))]
        : [])
    ));
}

/** Atomic durable guard shared by cancellation, scheduling and provider calls.
 * No transaction/network lock is held; the marker serializes balance operations
 * across processes. Unknown provider outcomes retain their claim (fail closed).
 */
export async function compareAndSetPaymentState(
  expected: Payment,
  data: Partial<InsertPayment>
): Promise<boolean> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  const result = await db.update(payments).set({ ...data, updatedAt: new Date() }).where(and(
    eq(payments.id, expected.id),
    eq(payments.status, expected.status),
    eq(payments.remainingAmount, expected.remainingAmount),
    expected.scheduledChargePaymentCronTaskUid == null
      ? isNull(payments.scheduledChargePaymentCronTaskUid)
      : eq(payments.scheduledChargePaymentCronTaskUid, expected.scheduledChargePaymentCronTaskUid),
    expected.scheduledChargePaymentIntentId == null
      ? isNull(payments.scheduledChargePaymentIntentId)
      : eq(payments.scheduledChargePaymentIntentId, expected.scheduledChargePaymentIntentId),
    expected.appointmentDate == null
      ? isNull(payments.appointmentDate)
      : eq(payments.appointmentDate, expected.appointmentDate)
  ));
  return (result[0] as { affectedRows: number }).affectedRows === 1;
}

/**
 * Get a payment record by ID.
 */
export async function getPaymentById(id: number): Promise<Payment | null> {
  const db = await getDb();
  if (!db) return null;
  const result = await db.select().from(payments).where(eq(payments.id, id)).limit(1);
  return result.length > 0 ? result[0] : null;
}

/**
 * Get all payments (for admin dashboard), optionally filtered by Stripe mode.
 */
export async function getAllPayments(
  filter?: {
    provider: "stripe" | "paypal";
    mode: "test" | "live" | "sandbox";
  }
): Promise<Payment[]> {
  const db = await getDb();
  if (!db) return [];
  if (filter) {
    if (filter.provider === "stripe") {
      // stripeMode is "test" or "live"
      const stripeMode = filter.mode === "live" ? "live" : "test";
      return db
        .select()
        .from(payments)
        .where(
          and(
            eq(payments.paymentProvider, "stripe"),
            eq(payments.stripeMode, stripeMode)
          )
        )
        .orderBy(desc(payments.createdAt));
    } else {
      // PayPal: paypalMode is "sandbox" or "live"
      const paypalMode = filter.mode === "live" ? "live" : "sandbox";
      return db
        .select()
        .from(payments)
        .where(
          and(
            eq(payments.paymentProvider, "paypal"),
            eq(payments.paypalMode, paypalMode)
          )
        )
        .orderBy(desc(payments.createdAt));
    }
  }
  return db.select().from(payments).orderBy(desc(payments.createdAt));
}

// ─── PayPal Settings ────────────────────────────────────────────────────────

/**
 * Get the single paypal settings row (id = 1).
 * Returns null if not yet configured.
 */
export async function getPaypalSettings(): Promise<PaypalSettings | null> {
  const db = await getDb();
  if (!db) return null;
  const result = await db.select().from(paypalSettings).limit(1);
  return result.length > 0 ? result[0] : null;
}

/**
 * Upsert the paypal settings row (always id = 1).
 */
export async function upsertPaypalSettings(
  data: Partial<InsertPaypalSettings>
): Promise<void> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  const existing = await getPaypalSettings();
  if (existing) {
    await db
      .update(paypalSettings)
      .set({ ...data, updatedAt: new Date() })
      .where(eq(paypalSettings.id, existing.id));
  } else {
    await db.insert(paypalSettings).values({
      mode: "sandbox",
      activeProvider: "stripe",
      ...data,
    });
  }
}

// ─── Email Settings, Templates, and Delivery Logs ─────────────────────────────

export async function getEmailSettings(): Promise<EmailSettings | null> {
  const db = await getDb();
  if (!db) return null;
  const result = await db.select().from(emailSettings).limit(1);
  return result.length > 0 ? result[0] : null;
}

export async function upsertEmailSettings(
  data: Partial<InsertEmailSettings>
): Promise<void> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  const existing = await getEmailSettings();
  if (existing) {
    await db
      .update(emailSettings)
      .set({ ...data, updatedAt: new Date() })
      .where(eq(emailSettings.id, existing.id));
    return;
  }
  await db.insert(emailSettings).values({ enabled: 0, ...data });
}

// ─── Intake Delivery Settings ──────────────────────────────────────────────

export async function getIntakeDeliverySettings(): Promise<IntakeDeliverySettings | null> {
  const db = await getDb();
  if (!db) return null;
  const result = await db.select().from(intakeDeliverySettings).limit(1);
  return result.length > 0 ? result[0] : null;
}

export async function upsertIntakeDeliverySettings(
  data: Partial<InsertIntakeDeliverySettings>,
): Promise<void> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");

  const existing = await getIntakeDeliverySettings();
  if (existing) {
    await db
      .update(intakeDeliverySettings)
      .set({ ...data, updatedAt: new Date() })
      .where(eq(intakeDeliverySettings.id, existing.id));
    return;
  }

  await db.insert(intakeDeliverySettings).values(data);
}

export async function getEmailTemplates(): Promise<EmailTemplate[]> {
  const db = await getDb();
  if (!db) return [];
  return db.select().from(emailTemplates).orderBy(emailTemplates.id);
}

export async function getEmailTemplateByKey(templateKey: string): Promise<EmailTemplate | null> {
  const db = await getDb();
  if (!db) return null;
  const result = await db
    .select()
    .from(emailTemplates)
    .where(eq(emailTemplates.templateKey, templateKey))
    .limit(1);
  return result.length > 0 ? result[0] : null;
}

export async function upsertEmailTemplate(data: InsertEmailTemplate): Promise<void> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  const existing = await getEmailTemplateByKey(data.templateKey);
  if (existing) {
    await db
      .update(emailTemplates)
      .set({ ...data, updatedAt: new Date() })
      .where(eq(emailTemplates.id, existing.id));
    return;
  }
  await db.insert(emailTemplates).values(data);
}

export async function createEmailDeliveryLog(data: InsertEmailDeliveryLog): Promise<number> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  const result = await db.insert(emailDeliveryLog).values(data);
  return (result[0] as { insertId: number }).insertId;
}

export async function getEmailDeliveryLogByEventKey(eventKey: string): Promise<EmailDeliveryLog | null> {
  const db = await getDb();
  if (!db) return null;
  const result = await db
    .select()
    .from(emailDeliveryLog)
    .where(eq(emailDeliveryLog.eventKey, eventKey))
    .limit(1);
  return result.length > 0 ? result[0] : null;
}

export async function updateEmailDeliveryLog(
  id: number,
  data: Partial<InsertEmailDeliveryLog>
): Promise<void> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");
  await db
    .update(emailDeliveryLog)
    .set({ ...data, updatedAt: new Date() })
    .where(eq(emailDeliveryLog.id, id));
}

export async function getRecentEmailDeliveryLogs(limit = 50): Promise<EmailDeliveryLog[]> {
  const db = await getDb();
  if (!db) return [];
  return db.select().from(emailDeliveryLog).orderBy(desc(emailDeliveryLog.createdAt)).limit(limit);
}

// ─── Care-Team Booking Calendar Events ──────────────────────────────────────

export async function upsertCareTeamBookingCalendarEvent(
  data: InsertCareTeamBookingCalendarEvent,
): Promise<void> {
  const db = await getDb();
  if (!db) throw new Error("Database not available");

  await db.insert(careTeamBookingCalendarEvents).values(data).onDuplicateKeyUpdate({
    set: {
      startAt: data.startAt,
      timezone: data.timezone,
      location: data.location ?? null,
      expiresAt: data.expiresAt,
      updatedAt: new Date(),
    },
  });

  await db
    .delete(careTeamBookingCalendarEvents)
    .where(lt(careTeamBookingCalendarEvents.expiresAt, Date.now()));
}

export async function getCareTeamBookingCalendarEventByHash(
  contactIdHash: string,
): Promise<CareTeamBookingCalendarEvent | null> {
  const db = await getDb();
  if (!db) return null;

  const rows = await db
    .select()
    .from(careTeamBookingCalendarEvents)
    .where(
      and(
        eq(careTeamBookingCalendarEvents.contactIdHash, contactIdHash),
        gt(careTeamBookingCalendarEvents.expiresAt, Date.now()),
      ),
    )
    .limit(1);

  return rows[0] ?? null;
}

// ─── Super Admin Credentials ─────────────────────────────────────────────────

/**
 * Get a super admin credential row by email.
 */
export async function getSuperAdminByEmail(
  email: string
): Promise<SuperAdminCredential | null> {
  const db = await getDb();
  if (!db) return null;
  const result = await db
    .select()
    .from(superAdminCredentials)
    .where(eq(superAdminCredentials.email, email.toLowerCase().trim()))
    .limit(1);
  return result.length > 0 ? result[0] : null;
}
