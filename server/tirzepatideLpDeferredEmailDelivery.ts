import type { EmailSettings } from "../drizzle/schema";
import type { DeferredPaymentRow } from "../shared/tirzepatideDeferred";
import { getEmailSettings } from "./db";
import { decryptEmailCredential } from "./emailCredentialCrypto";
import { deferredEmailContent } from "./tirzepatideLpDeferredNotifications";

// Official contract: https://resend.com/docs/api-reference/emails/send-email
// Idempotency-Key is <=256 characters and expires after 24h, so it is NOT durable dedupe:
// https://resend.com/docs/dashboard/emails/idempotency-keys
const RESEND_EMAIL_URL = "https://api.resend.com/emails";
const MAX_TIMEOUT_MS = 4000;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const ORDER_FIELDS = ["orderId", "name", "email", "phone", "plan", "medicationCents", "shippingCents",
  "totalCents", "currency", "environment", "status", "card", "transactionId", "createdAt", "medicalSubmitted",
  "medicalApproved", "canApprove", "canReject", "canRecordMedicalApproval", "activities", "notifications"];

export type DeferredEmailKind = "order_received" | "payment_received";
export type DeferredEmailSettings = Pick<EmailSettings,
  "resendApiKeyEncrypted" | "senderEmail" | "senderName" | "replyToEmail"> & { enabled: number | boolean };
export type DeferredEmailNotReadyReason = "mock_only" | "transport_not_configured" | "settings_missing"
  | "settings_disabled" | "settings_incomplete" | "settings_invalid" | "credential_unavailable"
  | "configuration_unavailable" | "pre_dispatch_timeout";
/** Readiness means configured for a provider attempt, never a delivery guarantee. */
export type DeferredEmailDeliveryReadiness = { ready: true; reason: "ready" }
  | { ready: false; reason: DeferredEmailNotReadyReason };
export type DeferredEmailDeliveryResult =
  | { status: "mocked" }
  /** "sent" means only that Resend accepted the API request with a valid message ID. */
  | { status: "sent"; messageId: string }
  | { status: "failed"; reason: "invalid_input" | "recipient_unavailable" | "template_unavailable" | "provider_rejected"; httpStatus?: number }
  | { status: "unknown"; reason: "timeout" | "transport_error" | "provider_unavailable" | "malformed_provider_response"; httpStatus?: number }
  | { status: "skipped"; reason: DeferredEmailNotReadyReason };
export type DeferredEmailDeliveryDependencies = {
  /** Internal dependency injection only, never derived from a request, admin UI or environment.
   * Defaults to mock even if Resend is enabled and a transport is supplied. Provider mode needs
   * BOTH explicit policy and transport injection. QA must inject a mock, never native fetch. */
  policy?: "mock" | "provider";
  /** No global fetch fallback or retry client. Must honor redirect: "error" and AbortSignal. */
  transport?: typeof fetch;
  readSettings?: () => Promise<DeferredEmailSettings | null>;
  decryptCredential?: (encrypted: string) => string;
  /** Deadline covers configuration read, request and response parsing (1..4000ms). */
  timeoutMs?: number;
};
export interface TirzepatideLpDeferredEmailDelivery {
  readiness(): Promise<DeferredEmailDeliveryReadiness>;
  /** Parent passes its authoritative server projection, NEVER a patient-supplied row.
   * Parent MUST commit a durable attempted/unknown claim before calling this method, and must
   * independently verify payment before passing a paid row. There is no recipient override. */
  send(order: DeferredPaymentRow, kind: DeferredEmailKind): Promise<DeferredEmailDeliveryResult>;
}

function validMailbox(value: unknown): value is string {
  if (typeof value !== "string" || value.length > 254 || value !== value.trim()) return false;
  const pieces = value.split("@");
  if (pieces.length !== 2) return false;
  const [local, domain] = pieces;
  return local.length > 0 && local.length <= 64 && !local.startsWith(".") && !local.endsWith(".")
    && !local.includes("..") && /^[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]+$/.test(local)
    && domain.includes(".") && domain.split(".").every(label =>
      /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?$/.test(label));
}

function snapshot(order: DeferredPaymentRow): DeferredPaymentRow | null {
  if (!order || typeof order !== "object" || Array.isArray(order)
    || ![Object.prototype, null].includes(Object.getPrototypeOf(order))) return null;
  const fields: Record<string, unknown> = {};
  for (const key of Reflect.ownKeys(order)) {
    const descriptor = Object.getOwnPropertyDescriptor(order, key)!;
    if (typeof key !== "string" || !ORDER_FIELDS.includes(key) || !descriptor.enumerable
      || !Object.hasOwn(descriptor, "value")) return null;
    fields[key] = descriptor.value;
  }
  // Do not retain contact names, phone, clinical flags, activity, or notification data.
  // The send boundary validates every field used by the template below; other fields are ignored.
  return { ...fields, name: "", phone: "", activities: [], notifications: [] } as unknown as DeferredPaymentRow;
}

type Configuration = { ready: true; reason: "ready"; apiKey: string; from: string; replyTo?: string }
  | { ready: false; reason: DeferredEmailNotReadyReason };

/** No writes, retry loop, worker, public switch, environment flag or runtime registration.
 * Default Sandbox behavior prepares only a mocked confirmation and never reads credentials.
 * Ambiguous dispatched results are reconciliation-only, not automatic-retry candidates. */
export function createTirzepatideLpDeferredEmailDelivery(
  deps: DeferredEmailDeliveryDependencies = {},
): TirzepatideLpDeferredEmailDelivery {
  const readSettings = deps.readSettings ?? getEmailSettings;
  const decryptCredential = deps.decryptCredential ?? decryptEmailCredential;
  const timeout = deps.timeoutMs ?? MAX_TIMEOUT_MS;
  if (!Number.isInteger(timeout) || timeout < 1 || timeout > MAX_TIMEOUT_MS) {
    throw new Error("Deferred email timeout must be an integer from 1 to 4000 milliseconds.");
  }
  const policy = deps.policy ?? "mock", transport = deps.transport;
  const configuration = async (): Promise<Configuration> => {
    if (policy !== "provider") return { ready: false, reason: "mock_only" };
    if (!transport) return { ready: false, reason: "transport_not_configured" };
    let settings: DeferredEmailSettings | null;
    try { settings = await readSettings(); }
    catch { return { ready: false, reason: "configuration_unavailable" }; }
    if (!settings) return { ready: false, reason: "settings_missing" };
    if (settings.enabled !== 1 && settings.enabled !== true) return { ready: false, reason: "settings_disabled" };
    if (!settings.resendApiKeyEncrypted || !settings.senderEmail) return { ready: false, reason: "settings_incomplete" };
    if (!validMailbox(settings.senderEmail)
      || (settings.replyToEmail != null && settings.replyToEmail !== "" && !validMailbox(settings.replyToEmail))
      || (settings.senderName != null && (typeof settings.senderName !== "string" || settings.senderName.length > 255
        || /[\x00-\x1f\x7f<>"\\]/.test(settings.senderName)))
      || typeof settings.resendApiKeyEncrypted !== "string" || settings.resendApiKeyEncrypted.length > 4096) {
      return { ready: false, reason: "settings_invalid" };
    }
    let apiKey: string;
    try { apiKey = decryptCredential(settings.resendApiKeyEncrypted); }
    catch { return { ready: false, reason: "credential_unavailable" }; }
    if (typeof apiKey !== "string" || !/^re_[A-Za-z0-9_-]{8,256}$/.test(apiKey)) {
      return { ready: false, reason: "credential_unavailable" };
    }
    return { ready: true, reason: "ready", apiKey,
      from: settings.senderName?.trim() ? `${settings.senderName.trim()} <${settings.senderEmail}>` : settings.senderEmail,
      ...(settings.replyToEmail ? { replyTo: settings.replyToEmail } : {}) };
  };

  const readiness = async (): Promise<DeferredEmailDeliveryReadiness> => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      return await Promise.race([
        configuration().then(config => config.ready ? { ready: true as const, reason: "ready" as const }
          : { ready: false as const, reason: config.reason }),
        new Promise<DeferredEmailDeliveryReadiness>(resolve => {
          timer = setTimeout(() => resolve({ ready: false, reason: "pre_dispatch_timeout" }), timeout);
        }),
      ]);
    } catch { return { ready: false, reason: "configuration_unavailable" }; }
    finally { if (timer !== undefined) clearTimeout(timer); }
  };

  const send = async (order: DeferredPaymentRow, kind: DeferredEmailKind): Promise<DeferredEmailDeliveryResult> => {
    // Snapshot the server projection and fixed template before any await: mutation cannot alter recipients.
    let recipient: string, content: ReturnType<typeof deferredEmailContent>;
    try {
      if (kind !== "order_received" && kind !== "payment_received") return { status: "failed", reason: "invalid_input" };
      const row = snapshot(order);
      if (!row || typeof row.orderId !== "string" || !UUID.test(row.orderId)) return { status: "failed", reason: "invalid_input" };
      if (!validMailbox(row.email)) return { status: "failed", reason: "recipient_unavailable" };
      recipient = row.email;
      if (row.environment !== "sandbox" || row.currency !== "USD"
        || !Number.isSafeInteger(row.medicationCents) || row.medicationCents < 0
        || row.totalCents !== row.medicationCents + row.shippingCents || row.totalCents > 999_999_999) {
        return { status: "failed", reason: "template_unavailable" };
      }
      try { content = deferredEmailContent(row, kind); }
      catch { return { status: "failed", reason: "template_unavailable" }; }
    } catch { return { status: "failed", reason: "invalid_input" }; }
    if (policy === "mock") return { status: "mocked" };
    if (policy !== "provider") return { status: "skipped", reason: "mock_only" };
    if (!transport) return { status: "skipped", reason: "transport_not_configured" };
    const controller = new AbortController();
    let dispatched = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const attempt = async (): Promise<DeferredEmailDeliveryResult> => {
      const config = await configuration();
      if (!config.ready) return { status: "skipped", reason: config.reason };
      if (controller.signal.aborted) return { status: "skipped", reason: "pre_dispatch_timeout" };
      dispatched = true;
      let response: Response;
      try {
        response = await transport(RESEND_EMAIL_URL, {
          method: "POST", redirect: "error", signal: controller.signal,
          headers: { Authorization: `Bearer ${config.apiKey}`, "Content-Type": "application/json",
            "Idempotency-Key": content.key },
          body: JSON.stringify({ from: config.from, to: [recipient], subject: content.subject, text: content.text,
            ...(config.replyTo ? { reply_to: config.replyTo } : {}) }),
        });
      } catch { return { status: "unknown", reason: controller.signal.aborted ? "timeout" : "transport_error" }; }
      if (controller.signal.aborted) return { status: "unknown", reason: "timeout" };
      if (!response || !Number.isInteger(response.status) || response.status < 100 || response.status > 599
        || typeof response.ok !== "boolean" || response.ok !== (response.status >= 200 && response.status < 300)
        || response.redirected || (response.url && response.url !== RESEND_EMAIL_URL)) {
        return { status: "unknown", reason: "malformed_provider_response" };
      }
      // Never read or return provider error bodies: they can contain patient contacts or credentials.
      if (!response.ok) {
        if (response.status >= 400 && response.status < 500 && ![408, 409].includes(response.status)) {
          return { status: "failed", reason: "provider_rejected", httpStatus: response.status };
        }
        return { status: "unknown", reason: "provider_unavailable", httpStatus: response.status };
      }
      let body: unknown;
      try { body = await response.json(); }
      catch { return { status: "unknown", reason: "malformed_provider_response" }; }
      if (controller.signal.aborted) return { status: "unknown", reason: "timeout" };
      // Documented accepted response is {id: UUID}; never echo arbitrary provider-controlled data.
      if (!body || typeof body !== "object" || Array.isArray(body)
        || Reflect.ownKeys(body).length !== 1 || !Object.hasOwn(body, "id")) {
        return { status: "unknown", reason: "malformed_provider_response" };
      }
      const descriptor = Object.getOwnPropertyDescriptor(body, "id");
      if (!descriptor || !Object.hasOwn(descriptor, "value") || typeof descriptor.value !== "string" || !UUID.test(descriptor.value)) {
        return { status: "unknown", reason: "malformed_provider_response" };
      }
      return { status: "sent", messageId: descriptor.value };
    };
    try {
      return await Promise.race([attempt(), new Promise<DeferredEmailDeliveryResult>(resolve => {
        timer = setTimeout(() => {
          // Resolve before abort in case the injected transport rejects immediately on abort.
          resolve(dispatched ? { status: "unknown", reason: "timeout" }
            : { status: "skipped", reason: "pre_dispatch_timeout" });
          controller.abort();
        }, timeout);
      })]);
    } catch {
      return dispatched ? { status: "unknown", reason: "malformed_provider_response" }
        : { status: "skipped", reason: "configuration_unavailable" };
    } finally { if (timer !== undefined) clearTimeout(timer); }
  };
  return { readiness, send };
}
