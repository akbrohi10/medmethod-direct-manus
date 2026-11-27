import { bigint, customType, index, int, mysqlEnum, mysqlTable, primaryKey, text, timestamp, varchar } from "drizzle-orm/mysql-core";

/** Encrypted chunks may be up to 256 KiB; MEDIUMBLOB avoids cleartext type coercion. */
const mediumblob = customType<{ data: Buffer; driverData: Buffer }>({
  dataType() {
    return "mediumblob";
  },
});

/**
 * Core user table backing auth flow.
 * Extend this file with additional tables as your product grows.
 * Columns use camelCase to match both database fields and generated types.
 */
export const users = mysqlTable("users", {
  /**
   * Surrogate primary key. Auto-incremented numeric value managed by the database.
   * Use this for relations between tables.
   */
  id: int("id").autoincrement().primaryKey(),
  /** Manus OAuth identifier (openId) returned from the OAuth callback. Unique per user. */
  openId: varchar("openId", { length: 64 }).notNull().unique(),
  name: text("name"),
  email: varchar("email", { length: 320 }),
  loginMethod: varchar("loginMethod", { length: 64 }),
  role: mysqlEnum("role", ["user", "admin"]).default("user").notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
  lastSignedIn: timestamp("lastSignedIn").defaultNow().notNull(),
});

export type User = typeof users.$inferSelect;
export type InsertUser = typeof users.$inferInsert;

/**
 * Stripe settings table — stores test and live API keys plus the active mode.
 * Only one row should exist (id = 1). Use upsert pattern to update.
 */
export const stripeSettings = mysqlTable("stripe_settings", {
  id: int("id").autoincrement().primaryKey(),
  mode: mysqlEnum("mode", ["test", "live"]).default("test").notNull(),
  testPublishableKey: text("testPublishableKey"),
  testSecretKey: text("testSecretKey"),
  livePublishableKey: text("livePublishableKey"),
  liveSecretKey: text("liveSecretKey"),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});

export type StripeSettings = typeof stripeSettings.$inferSelect;
export type InsertStripeSettings = typeof stripeSettings.$inferInsert;

/**
 * Payments table — tracks the two-charge split payment flow.
 * depositAmount and remainingAmount are stored in cents (integer).
 * status transitions: deposit_paid → fully_paid (or failed at any point).
 */
export const payments = mysqlTable("payments", {
  id: int("id").autoincrement().primaryKey(),
  patientName: varchar("patientName", { length: 255 }),
  patientEmail: varchar("patientEmail", { length: 320 }),
  patientPhone: varchar("patientPhone", { length: 32 }),
  /** UTC timestamp (ms) of the appointment date — the persisted remaining balance is charged on this date */
  appointmentDate: bigint("appointmentDate", { mode: "number" }),
  /** Total consultation price in cents after any referral credit (default 19900 = $199) */
  consultationTotalAmount: int("consultationTotalAmount").default(19900).notNull(),
  /** Deposit amount in cents (default 5000 = $50) */
  depositAmount: int("depositAmount").default(5000).notNull(),
  /** Remaining amount in cents (default 14900 = $149) */
  remainingAmount: int("remainingAmount").default(14900).notNull(),
  /** Normalized referral code applied to this payment, if any */
  referralCode: varchar("referralCode", { length: 64 }),
  /** Referral credit applied to the consultation total in cents */
  referralCreditAmount: int("referralCreditAmount").default(0).notNull(),
  stripeCustomerId: varchar("stripeCustomerId", { length: 64 }),
  stripePaymentMethodId: varchar("stripePaymentMethodId", { length: 64 }),
  depositPaymentIntentId: varchar("depositPaymentIntentId", { length: 64 }),
  scheduledChargePaymentIntentId: varchar("scheduledChargePaymentIntentId", { length: 64 }),
  status: mysqlEnum("status", ["pending", "deposit_paid", "fully_paid", "failed"]).default("pending").notNull(),
  /** Which landing page triggered this payment (e.g. 'hrt2') */
  landingPage: varchar("landingPage", { length: 64 }),
  /** Heartbeat cron task UID for the scheduled $149 remaining charge */
  scheduledChargePaymentCronTaskUid: varchar("scheduledChargePaymentCronTaskUid", { length: 65 }),
  /** Which Stripe environment was used to create this payment (test or live) */
  stripeMode: mysqlEnum("stripeMode", ["test", "live"]).default("test").notNull(),
  /** Which payment processor was used: stripe or paypal */
  paymentProvider: mysqlEnum("paymentProvider", ["stripe", "paypal"]).default("stripe").notNull(),
  /** PayPal Order ID for the $50 deposit (when paymentProvider = paypal) */
  paypalOrderId: varchar("paypalOrderId", { length: 64 }),
  /** PayPal Order ID for the $149 remaining charge (when paymentProvider = paypal) */
  paypalRemainingOrderId: varchar("paypalRemainingOrderId", { length: 64 }),
  /** PayPal environment used: sandbox or live */
  paypalMode: mysqlEnum("paypalMode", ["sandbox", "live"]).default("sandbox"),
  /** PayPal Vault token — saved payment method for future server-side charges */
  paypalVaultToken: varchar("paypalVaultToken", { length: 128 }),
  /** PayPal customer ID associated with the vault token */
  paypalCustomerId: varchar("paypalCustomerId", { length: 128 }),
  /** Source type for the saved PayPal vault token; absent legacy records are card vaults. */
  paypalVaultPaymentSource: mysqlEnum("paypalVaultPaymentSource", ["card", "apple_pay"]),
  /** Timestamp when the payer affirmatively approved saving Apple Pay for the disclosed later balance. */
  paypalApplePayConsentAt: timestamp("paypalApplePayConsentAt"),
  /** Apple Pay vault readiness; a later balance must never charge until PayPal confirms VAULTED. */
  paypalApplePayVaultStatus: mysqlEnum("paypalApplePayVaultStatus", ["pending", "vaulted"]),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});

export type Payment = typeof payments.$inferSelect;
export type InsertPayment = typeof payments.$inferInsert;

/**
 * Super admin credentials table — stores email/password pairs for direct
 * admin access without requiring Manus OAuth. Passwords are bcrypt-hashed.
 * This is separate from the Manus OAuth user table.
 */
export const superAdminCredentials = mysqlTable("super_admin_credentials", {
  id: int("id").autoincrement().primaryKey(),
  email: varchar("email", { length: 320 }).notNull().unique(),
  passwordHash: varchar("passwordHash", { length: 255 }).notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});

export type SuperAdminCredential = typeof superAdminCredentials.$inferSelect;
export type InsertSuperAdminCredential = typeof superAdminCredentials.$inferInsert;

/**
 * Payment webhook log — tracks every GHL payment-success webhook attempt.
 * The transaction_id column acts as the idempotency key so a retried Stripe
 * event never fires the GHL webhook twice for the same payment.
 *
 * One row is inserted per attempt (up to 3 per transaction_id).
 * A successful attempt has http_status 2xx and error_message = null.
 */
export const paymentWebhookLog = mysqlTable("payment_webhook_log", {
  id: int("id").autoincrement().primaryKey(),
  /** Stripe PaymentIntent ID — used as idempotency key */
  transactionId: varchar("transactionId", { length: 128 }).notNull(),
  /** /lp/glp1 or /lp/hrt3 */
  landingPagePath: varchar("landingPagePath", { length: 64 }).notNull(),
  /** Attempt number: 1, 2, or 3 */
  attemptNumber: int("attemptNumber").notNull().default(1),
  /** Full JSON payload sent to GHL */
  requestBody: text("requestBody").notNull(),
  /** HTTP status code returned by GHL (0 if network error) */
  httpStatus: int("httpStatus").notNull().default(0),
  /** GHL response body (truncated to 2000 chars) */
  responseBody: text("responseBody"),
  /** Error message if the attempt threw (network error, timeout, etc.) */
  errorMessage: text("errorMessage"),
  /** Whether this attempt was considered successful (2xx) */
  success: int("success").notNull().default(0), // 0 = false, 1 = true
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});
export type PaymentWebhookLog = typeof paymentWebhookLog.$inferSelect;
export type InsertPaymentWebhookLog = typeof paymentWebhookLog.$inferInsert;

/**
 * PayPal settings table — stores sandbox and live credentials plus the active mode.
 * Also controls which payment provider (Stripe vs PayPal) is active site-wide.
 * Only one row should exist (id = 1). Use upsert pattern to update.
 */
export const paypalSettings = mysqlTable("paypal_settings", {
  id: int("id").autoincrement().primaryKey(),
  /** Active PayPal environment */
  mode: mysqlEnum("mode", ["sandbox", "live"]).default("sandbox").notNull(),
  /** Which payment provider is active site-wide */
  activeProvider: mysqlEnum("activeProvider", ["stripe", "paypal"]).default("stripe").notNull(),
  sandboxClientId: text("sandboxClientId"),
  sandboxClientSecret: text("sandboxClientSecret"),
  liveClientId: text("liveClientId"),
  liveClientSecret: text("liveClientSecret"),
  /** PayPal Developer Dashboard webhook ID for verified sandbox Apple Pay vault events. */
  sandboxWebhookId: text("sandboxWebhookId"),
  /** PayPal Developer Dashboard webhook ID for verified live Apple Pay vault events. */
  liveWebhookId: text("liveWebhookId"),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});

export type PaypalSettings = typeof paypalSettings.$inferSelect;
export type InsertPaypalSettings = typeof paypalSettings.$inferInsert;

/**
 * Email settings — singleton admin-managed Resend configuration.
 * The API key is encrypted before persistence and is never returned to clients.
 */
export const emailSettings = mysqlTable("email_settings", {
  id: int("id").autoincrement().primaryKey(),
  enabled: int("enabled").default(0).notNull(),
  resendApiKeyEncrypted: text("resendApiKeyEncrypted"),
  senderName: varchar("senderName", { length: 255 }),
  senderEmail: varchar("senderEmail", { length: 320 }),
  replyToEmail: varchar("replyToEmail", { length: 320 }),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});

export type EmailSettings = typeof emailSettings.$inferSelect;
export type InsertEmailSettings = typeof emailSettings.$inferInsert;

/**
 * Intake delivery settings — singleton encrypted destination for the approved
 * pre-payment Keragon handoff. The plaintext URL is never returned to a browser.
 */
export const intakeDeliverySettings = mysqlTable("intake_delivery_settings", {
  id: int("id").autoincrement().primaryKey(),
  keragonWebhookUrlEncrypted: text("keragonWebhookUrlEncrypted"),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});

export type IntakeDeliverySettings = typeof intakeDeliverySettings.$inferSelect;
export type InsertIntakeDeliverySettings = typeof intakeDeliverySettings.$inferInsert;

/**
 * Editable transactional email templates.
 * Two system keys are currently supported: deposit_paid and balance_paid.
 */
export const emailTemplates = mysqlTable("email_templates", {
  id: int("id").autoincrement().primaryKey(),
  templateKey: varchar("templateKey", { length: 64 }).notNull().unique(),
  displayName: varchar("displayName", { length: 160 }).notNull(),
  subject: text("subject").notNull(),
  htmlBody: text("htmlBody").notNull(),
  textBody: text("textBody").notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});

export type EmailTemplate = typeof emailTemplates.$inferSelect;
export type InsertEmailTemplate = typeof emailTemplates.$inferInsert;

/**
 * Permanent transactional email delivery log.
 * eventKey is unique so payment retries cannot send the same customer email twice.
 */
export const emailDeliveryLog = mysqlTable("email_delivery_log", {
  id: int("id").autoincrement().primaryKey(),
  eventKey: varchar("eventKey", { length: 191 }).notNull().unique(),
  paymentId: int("paymentId").notNull(),
  templateKey: varchar("templateKey", { length: 64 }).notNull(),
  recipientEmail: varchar("recipientEmail", { length: 320 }).notNull(),
  subject: text("subject").notNull(),
  chargedAmount: int("chargedAmount").notNull(),
  appointmentDate: bigint("appointmentDate", { mode: "number" }),
  paymentProvider: varchar("paymentProvider", { length: 32 }),
  transactionId: varchar("transactionId", { length: 191 }),
  status: mysqlEnum("status", ["pending", "sent", "failed", "skipped"]).default("pending").notNull(),
  providerMessageId: varchar("providerMessageId", { length: 191 }),
  errorMessage: text("errorMessage"),
  attemptNumber: int("attemptNumber").default(1).notNull(),
  sentAt: timestamp("sentAt"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});

export type EmailDeliveryLog = typeof emailDeliveryLog.$inferSelect;
export type InsertEmailDeliveryLog = typeof emailDeliveryLog.$inferInsert;

/**
 * Short-lived calendar details for a completed care-team discovery call.
 * The raw GoHighLevel contact ID is never stored; only a keyed SHA-256 hash is
 * persisted so the confirmation page can perform an exact, temporary lookup.
 */
export const careTeamBookingCalendarEvents = mysqlTable("care_team_booking_calendar_events", {
  id: int("id").autoincrement().primaryKey(),
  contactIdHash: varchar("contactIdHash", { length: 64 }).notNull().unique(),
  /** Appointment start as a UTC Unix timestamp in milliseconds. */
  startAt: bigint("startAt", { mode: "number" }).notNull(),
  timezone: varchar("timezone", { length: 100 }).notNull(),
  location: text("location"),
  /** Records are no longer returned after this UTC Unix timestamp in milliseconds. */
  expiresAt: bigint("expiresAt", { mode: "number" }).notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});

export type CareTeamBookingCalendarEvent = typeof careTeamBookingCalendarEvents.$inferSelect;
export type InsertCareTeamBookingCalendarEvent = typeof careTeamBookingCalendarEvents.$inferInsert;

/**
 * Encrypted private intake object headers. keyHash is an HMAC lookup address; keyCiphertext and
 * all caller metadata remain AES-256-GCM ciphertext. TiDB native TTL is added in the matching
 * migration and physical cleanup is intentionally independent from exact app expiry checks.
 */
export const intakePrivateBlobs = mysqlTable("intake_private_blobs", {
  keyHash: varchar("keyHash", { length: 64 }).primaryKey(),
  keyCiphertext: mediumblob("keyCiphertext").notNull(),
  revision: int("revision").notNull().default(1),
  expiresAt: bigint("expiresAt", { mode: "number" }).notNull(),
  chunkCount: int("chunkCount").notNull(),
  byteLength: int("byteLength").notNull(),
  /** TiDB native TTL anchor; rewritten on a logical object revision. */
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});
export type IntakePrivateBlob = typeof intakePrivateBlobs.$inferSelect;
export type InsertIntakePrivateBlob = typeof intakePrivateBlobs.$inferInsert;

/** Every encrypted chunk has its own TTL anchor so it is physically removed even if a header is gone. */
export const intakePrivateBlobChunks = mysqlTable("intake_private_blob_chunks", {
  keyHash: varchar("keyHash", { length: 64 }).notNull(),
  chunkIndex: int("chunkIndex").notNull(),
  ciphertext: mediumblob("ciphertext").notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
}, table => [
  primaryKey({ columns: [table.keyHash, table.chunkIndex] }),
]);
export type IntakePrivateBlobChunk = typeof intakePrivateBlobChunks.$inferSelect;
export type InsertIntakePrivateBlobChunk = typeof intakePrivateBlobChunks.$inferInsert;

/** Cross-instance database lease state. A stale lease is reclaimed only by a conditional update. */
export const intakePrivateBlobLocks = mysqlTable("intake_private_blob_locks", {
  nameHash: varchar("nameHash", { length: 64 }).primaryKey(),
  owner: varchar("owner", { length: 64 }).notNull(),
  expiresAt: bigint("expiresAt", { mode: "number" }).notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});
export type IntakePrivateBlobLock = typeof intakePrivateBlobLocks.$inferSelect;
export type InsertIntakePrivateBlobLock = typeof intakePrivateBlobLocks.$inferInsert;

/**
 * Independent contact-only GHL outbox. No relationship to clinical receipt/blob TTLs.
 * eventKey is a domain-separated submission-ID HMAC; the contact payload is AES-GCM
 * ciphertext, erased on either terminal state. All operational dates are UTC epoch ms.
 * Terminal HMAC tombstones deduplicate for 30 days; only expired terminal rows are purged.
 */
export const ghlIntakeWebhookOutbox = mysqlTable("ghl_intake_webhook_outbox", {
  eventKey: varchar("eventKey", { length: 64 }).primaryKey(),
  encryptedPayload: mediumblob("encryptedPayload"),
  status: mysqlEnum("status", ["pending", "processing", "sent", "failed"]).notNull().default("pending"),
  attempts: int("attempts").notNull().default(0),
  leaseOwner: varchar("leaseOwner", { length: 64 }),
  leaseExpiresAt: bigint("leaseExpiresAt", { mode: "number" }),
  createdAt: bigint("createdAt", { mode: "number" }).notNull(),
  terminalExpiresAt: bigint("terminalExpiresAt", { mode: "number" }),
}, table => [
  index("ghl_intake_outbox_claim_idx").on(table.status, table.leaseExpiresAt),
  index("ghl_intake_outbox_retention_idx").on(table.status, table.terminalExpiresAt),
]);
export type GhlIntakeWebhookOutbox = typeof ghlIntakeWebhookOutbox.$inferSelect;

/** Permanent quiz record: contact, selections, exact answers, score and PDF capability are AES-GCM encrypted. */
export const hormoneQuizRecords = mysqlTable("hormone_quiz_records", {
  quizId: varchar("quizId", { length: 36 }).primaryKey(),
  requestKeyHash: varchar("requestKeyHash", { length: 64 }).notNull().unique(),
  encryptedRecord: mediumblob("encryptedRecord").notNull(),
  submittedAt: bigint("submittedAt", { mode: "number" }).notNull(),
  isTest: int("isTest").notNull().default(0),
});

/** Durable deduplication and retry claims. No personal/health data or webhook URLs in this table. */
export const hormoneQuizDeliveries = mysqlTable("hormone_quiz_deliveries", {
  quizId: varchar("quizId", { length: 36 }).notNull(),
  provider: mysqlEnum("provider", ["keragon", "ghl"]).notNull(),
  status: mysqlEnum("status", ["pending", "processing", "sent", "failed"]).notNull().default("pending"),
  attempts: int("attempts").notNull().default(0),
  maxAttempts: int("maxAttempts").notNull().default(2),
  nextAttemptAt: bigint("nextAttemptAt", { mode: "number" }).notNull(),
  leaseOwner: varchar("leaseOwner", { length: 64 }),
  leaseExpiresAt: bigint("leaseExpiresAt", { mode: "number" }),
  httpStatus: int("httpStatus").notNull().default(0),
}, table => [
  primaryKey({ columns: [table.quizId, table.provider] }),
  index("hormone_quiz_delivery_due_idx").on(table.status, table.nextAttemptAt, table.leaseExpiresAt),
]);

/** Full unpaid intake is AES-GCM encrypted; indexed metadata contains no contact or answers. */
export const intakeTextPayments = mysqlTable("intake_text_payments", {
  keyHash: varchar("keyHash", { length: 64 }).primaryKey(),
  rowType: mysqlEnum("rowType", ["guard", "record"]).notNull(),
  version: int("version").notNull().default(0),
  encryptedRecord: mediumblob("encryptedRecord"),
  expiresAt: bigint("expiresAt", { mode: "number" }).notNull(),
  retentionUntil: bigint("retentionUntil", { mode: "number" }),
  createdAt: bigint("createdAt", { mode: "number" }).notNull(),
  nextSweepAt: bigint("nextSweepAt", { mode: "number" }).notNull(),
  state: varchar("state", { length: 32 }).notNull(),
  paymentTokenHash: varchar("paymentTokenHash", { length: 64 }),
  resumeTokenHash: varchar("resumeTokenHash", { length: 64 }),
}, table => [
  index("text_payment_token_idx").on(table.rowType, table.paymentTokenHash),
  index("text_resume_token_idx").on(table.rowType, table.resumeTokenHash),
  index("text_payment_due_idx").on(table.rowType, table.state, table.nextSweepAt),
]);

/** A post-deployment project Heartbeat must bind its authenticated task UID here. */
export const intakeTextPaymentWorker = mysqlTable("intake_text_payment_worker", {
  id: int("id").primaryKey(),
  scheduleCronTaskUid: varchar("scheduleCronTaskUid", { length: 65 }),
  enabled: int("enabled").notNull().default(0),
}, table => [index("text_payment_worker_uid_idx").on(table.scheduleCronTaskUid)]);

/** Dedicated Tirzepatide records: contact, medical data and capabilities remain AES-GCM ciphertext. */
export const tirzepatideLpOrders = mysqlTable("tirzepatide_lp_orders", {
  keyHash: varchar("keyHash", { length: 64 }).primaryKey(),
  rowType: varchar("rowType", { length: 10 }).notNull(),
  encryptedRecord: mediumblob("encryptedRecord"),
  version: int("version").notNull().default(0),
  createdAt: bigint("createdAt", { mode: "number" }).notNull().default(0),
  state: varchar("state", { length: 40 }).notNull(),
  nextSweepAt: bigint("nextSweepAt", { mode: "number" }).notNull().default(0),
  paymentTokenHash: varchar("paymentTokenHash", { length: 64 }),
  resumeTokenHash: varchar("resumeTokenHash", { length: 64 }),
  internalOrderUUID: varchar("internalOrderUUID", { length: 36 }),
  keragonFailed: int("keragonFailed").notNull().default(0),
}, table => [
  index("tirz_lp_payment_token_idx").on(table.rowType, table.paymentTokenHash),
  index("tirz_lp_resume_token_idx").on(table.rowType, table.resumeTokenHash),
  index("tirz_lp_order_uuid_idx").on(table.rowType, table.internalOrderUUID),
  index("tirz_lp_due_idx").on(table.rowType, table.nextSweepAt),
]);

/** JSON file is the default; an admin-edited routing override is durable, not container-local. */
export const tirzepatideLpConfig = mysqlTable("tirzepatide_lp_config", {
  id: int("id").primaryKey(),
  shippingConfigJson: text("shippingConfigJson"),
  updatedAt: bigint("updatedAt", { mode: "number" }).notNull().default(0),
  scheduleCronTaskUid: varchar("scheduleCronTaskUid", { length: 65 }),
  workerEnabled: int("workerEnabled").notNull().default(0),
}, table => [index("tirz_lp_worker_uid_idx").on(table.scheduleCronTaskUid)]);
