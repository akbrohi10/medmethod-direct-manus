import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import type { TirzepatideLpPaymentRecord, TirzepatideLpPaymentStore } from "./tirzepatideLpPayment";

export const REDESIGN_MEDICAL_RESUME_MS = 7 * 24 * 60 * 60_000;
export const REDESIGN_MEDICAL_REMINDER_MS = 60 * 60_000;
export const REDESIGN_MEDICAL_SCREENS = ["p2-intro", "p2-meds", "p2-allergies", "p2-gastro", "p2-kidney", "p2-eye", "p2-wlsurgery", "p2-pregplan", "p2-details", "p2-more", "p2-consents", "p2-sign"] as const;
export const redesignMedicalScreenSchema = z.enum(REDESIGN_MEDICAL_SCREENS);
const text = (max = 3000) => z.string().max(max);
const choice = z.enum(["", "Yes", "No"]);
const hormone = z.enum(["none", "bleeding", "breast", "endometrial", "bp", "chol", "heart", "stroke", "clot", "genetic", "brca", "diabetes-inj", "diabetes", "migraine", "liver", "lupus", "lichen", "endo", "other"]);
// A draft is a whole partial snapshot, NOT a complete medical file. No defaults,
// trimming, consent inference, or conditional complete-file refinements are applied.
export const redesignMedicalDraftSchema = z.object({
  current_medications: z.array(z.object({ name: text(300).optional(), dosage: text(300).optional(), directions: text(1000).optional() }).strict()).max(6).optional(),
  medications_none: z.boolean().optional(), allergies_text: text().optional(), allergies_none: z.boolean().optional(),
  gastroparesis: choice.optional(), kidney_disease: choice.optional(), diabetic_retinopathy: choice.optional(), prior_weight_loss_surgery: choice.optional(),
  weight_loss_surgery_type: text(500).optional(), weight_loss_surgery_when: text(500).optional(), pregnancy_plans: choice.optional(), contraception: text(1000).optional(),
  flagged_details: z.object({ conditions: text().optional(), surgery: text().optional(), glp1: text().optional() }).strict().optional(),
  optional_notes: text(5000).optional(), signature_typed_name: text(200).optional(),
  consent_telehealth: z.boolean().optional(), consent_compounded: z.boolean().optional(), consent_terms_privacy: z.boolean().optional(),
  consent_documents: z.array(z.enum(["glp1", "general", "telehealth", "privacy", "medication"])).max(5).optional(),
  electronic_signature_agreement: z.boolean().optional(), ackGeneral: z.boolean().optional(), ackNPP: z.boolean().optional(), ackMedicationPolicy: z.boolean().optional(),
  wConsent: z.boolean().optional(), generalConsentSigned: z.boolean().optional(), telehealthConsentSigned: z.boolean().optional(),
  privacyPracticesAcknowledged: z.boolean().optional(), medicationPolicyAcknowledged: z.boolean().optional(), contact_information_agreement: z.boolean().optional(),
  sms_opt_in: z.boolean().optional(), care_selection: z.enum(["", "weight-only", "weight-hormone"]).optional(), hormone_conditions: z.array(hormone).max(19).optional(), hrt_acknowledged: z.boolean().optional(),
}).strict();
export type RedesignMedicalDraft = z.infer<typeof redesignMedicalDraftSchema>;
export class RedesignMedicalError extends Error {
  constructor(public readonly code: "draft_conflict" | "unavailable" = "unavailable") {
    super(code === "draft_conflict" ? "This medical draft changed in another session. Reload before saving." : "Saved medical session unavailable.");
    this.name = "RedesignMedicalError";
  }
}
export const medicalUnavailable = (): never => { throw new RedesignMedicalError(); };
/** Inspect descriptors before schema parsing: no getters, symbols, prototypes or
 * non-JSON values may be executed/coerced and no payment fields may be smuggled. */
export function parseRedesignMedicalDraft(value: unknown): RedesignMedicalDraft {
  const visit = (v: unknown, depth = 0) => {
    if (depth > 5) medicalUnavailable();
    if (typeof v === "string" || typeof v === "boolean") return;
    if (!v || typeof v !== "object" || (!Array.isArray(v) && ![Object.prototype, null].includes(Object.getPrototypeOf(v)))) return medicalUnavailable();
    for (const key of Reflect.ownKeys(v)) {
      if (Array.isArray(v) && key === "length") continue;
      const d = Object.getOwnPropertyDescriptor(v, key)!;
      if (typeof key !== "string" || ["__proto__", "constructor", "prototype"].includes(key) || !d.enumerable || !Object.hasOwn(d, "value")) medicalUnavailable();
      visit(d.value, depth + 1);
    }
  };
  visit(value);
  return redesignMedicalDraftSchema.parse(value);
}
export type RedesignMedicalEventPayload = {
  event: "mmd_redesign.medical_file_incomplete" | "mmd_redesign.medical_file_complete";
  first_name: string; last_name: string; email: string; phone: string;
  tag: "medical-file-incomplete" | "medical-file-complete";
  resume_url: string | null; remove_tags: "medical-file-incomplete"[]; is_test: true;
};
export type RedesignMedicalEvent = { logged_at: number; payload: RedesignMedicalEventPayload };
export type RedesignMedicalRecord = TirzepatideLpPaymentRecord<any> & {
  netvalve?: { siteId: string; clientIdHash: string };
  medical?: any; completedAt?: number;
  medicalDraft?: RedesignMedicalDraft; medicalScreen?: z.infer<typeof redesignMedicalScreenSchema>;
  draftVersion?: number; medicalUpdatedAt?: number;
  resumeToken?: string; resumeTokenHash?: string; resumeIssuedAt?: number; resumeExpiresAt?: number;
  resumeRevokedAt?: number; resumeDisabled?: boolean; nextSweepAt?: number;
  medicalEvents?: RedesignMedicalEvent[];
};
export type RedesignMedicalStore = TirzepatideLpPaymentStore<any> & {
  findByResumeToken?: (token: string) => Promise<string | null>;
  hashCapability?: (token: string) => string;
  medicalCandidates?: (now: number, limit: number) => Promise<string[]>;
};
const CAPABILITY = /^[A-Za-z0-9_-]{43}$/;
const timestamp = (v: unknown): v is number => typeof v === "number" && Number.isSafeInteger(v) && v >= 0;
const same = (a: string, b: string) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));
const capabilityHash = (store: RedesignMedicalStore, token: string) => store.hashCapability ? store.hashCapability(token) : createHash("sha256").update(token).digest("hex");
export const redesignMedicalResumeURL = (token: string) => {
  if (!CAPABILITY.test(token)) return medicalUnavailable();
  return `https://medmethoddirect.com/redesign/intake?resume=${token}`;
};
const eventContact = { first_name: z.string().max(100), last_name: z.string().max(100), email: z.string().max(254), phone: z.string().max(30), is_test: z.literal(true) };
const medicalEventSchema = z.object({ logged_at: z.number().int().nonnegative(), payload: z.discriminatedUnion("event", [
  z.object({ ...eventContact, event: z.literal("mmd_redesign.medical_file_incomplete"), tag: z.literal("medical-file-incomplete"),
    resume_url: z.string().regex(/^https:\/\/medmethoddirect\.com\/redesign\/intake\?resume=[A-Za-z0-9_-]{43}$/), remove_tags: z.array(z.never()).length(0) }).strict(),
  z.object({ ...eventContact, event: z.literal("mmd_redesign.medical_file_complete"), tag: z.literal("medical-file-complete"),
    resume_url: z.null(), remove_tags: z.tuple([z.literal("medical-file-incomplete")]) }).strict(),
]) }).strict();
export function validateRedesignMedicalMetadata(r: RedesignMedicalRecord, store: RedesignMedicalStore) {
  if (r.draftVersion !== undefined && (!Number.isSafeInteger(r.draftVersion) || r.draftVersion < 0)) medicalUnavailable();
  if (r.medicalUpdatedAt !== undefined && !timestamp(r.medicalUpdatedAt)) medicalUnavailable();
  if (r.nextSweepAt !== undefined && !timestamp(r.nextSweepAt)) medicalUnavailable();
  if (r.medicalDraft !== undefined && (!timestamp(r.medicalUpdatedAt) || !r.draftVersion || r.medicalScreen === undefined)) medicalUnavailable();
  if (r.medicalDraft !== undefined) parseRedesignMedicalDraft(r.medicalDraft);
  if (r.medicalScreen !== undefined && !redesignMedicalScreenSchema.safeParse(r.medicalScreen).success) medicalUnavailable();
  if (r.resumeDisabled !== undefined && typeof r.resumeDisabled !== "boolean") medicalUnavailable();
  if (r.resumeRevokedAt !== undefined && !timestamp(r.resumeRevokedAt)) medicalUnavailable();
  if (r.resumeIssuedAt !== undefined || r.resumeToken !== undefined || r.resumeExpiresAt !== undefined || r.resumeTokenHash !== undefined) {
    if (!timestamp(r.resumeIssuedAt) || !timestamp(r.resumeExpiresAt) || r.resumeExpiresAt !== r.resumeIssuedAt + REDESIGN_MEDICAL_RESUME_MS) medicalUnavailable();
    if (r.completedAt === undefined && r.resumeRevokedAt === undefined) {
      if (typeof r.resumeToken !== "string" || !CAPABILITY.test(r.resumeToken)) return medicalUnavailable();
      if (r.resumeTokenHash !== capabilityHash(store,r.resumeToken)) medicalUnavailable();
      if (r.resumeTokenHash !== undefined && !/^[a-f0-9]{64}$/.test(r.resumeTokenHash)) medicalUnavailable();
    } else if (r.resumeToken !== undefined || r.resumeTokenHash !== undefined) medicalUnavailable();
  }
  if (r.medicalEvents !== undefined) {
    if (!Array.isArray(r.medicalEvents) || r.medicalEvents.length > 2) medicalUnavailable();
    const seen = new Set<string>();
    for (const entry of r.medicalEvents) {
      if (!medicalEventSchema.safeParse(entry).success || seen.has(entry.payload.event)) medicalUnavailable();
      for (const key of ["first_name", "last_name", "email", "phone"] as const) if (entry.payload[key] !== r.snapshot[key]) medicalUnavailable();
      if (entry.payload.event === "mmd_redesign.medical_file_complete" && r.completedAt === undefined) medicalUnavailable();
      seen.add(entry.payload.event);
    }
  }
}
/** Issued once. Boot time is used for paid browser sessions; a legacy sweep uses
 * verifiedAt so it never extends an unattended record's seven-day lifetime. */
export function initializeRedesignMedical(r: RedesignMedicalRecord, store: RedesignMedicalStore, now: number): boolean {
  if (!timestamp(now) || now < r.verifiedPayment!.verifiedAt) return medicalUnavailable();
  validateRedesignMedicalMetadata(r, store);
  if (r.completedAt !== undefined || r.resumeDisabled || r.resumeRevokedAt !== undefined) return false;
  let changed = false;
  if (r.resumeIssuedAt === undefined) {
    r.resumeToken = randomBytes(32).toString("base64url");
    r.resumeTokenHash = capabilityHash(store,r.resumeToken);
    r.resumeIssuedAt = now; r.resumeExpiresAt = now + REDESIGN_MEDICAL_RESUME_MS;
    changed = true;
  }
  if (r.nextSweepAt === undefined) { r.nextSweepAt = r.verifiedPayment!.verifiedAt + REDESIGN_MEDICAL_REMINDER_MS; changed = true; }
  return changed;
}
export function medicalSessionFields(r: RedesignMedicalRecord, now: number) {
  const active = r.completedAt === undefined && !r.resumeDisabled && r.resumeRevokedAt === undefined && now >= r.resumeIssuedAt! && r.resumeExpiresAt! > now;
  return { resume_token: active ? r.resumeToken ?? null : null, resume_expires_at: active ? r.resumeExpiresAt ?? null : null,
    medical_draft: r.completedAt === undefined ? r.medicalDraft ?? {} : {}, medical_screen: r.medicalScreen ?? "p2-intro", draft_version: r.draftVersion ?? 0 };
}
export function authenticateRedesignMedicalResume(r: RedesignMedicalRecord, token: string, now: number, store: RedesignMedicalStore) {
  validateRedesignMedicalMetadata(r, store);
  if (!timestamp(now) || r.completedAt !== undefined || r.resumeDisabled || r.resumeRevokedAt !== undefined || typeof r.resumeToken !== "string" || !CAPABILITY.test(token)
    || !same(r.resumeToken, token) || !timestamp(r.resumeIssuedAt) || now < r.resumeIssuedAt || !timestamp(r.resumeExpiresAt) || now >= r.resumeExpiresAt) medicalUnavailable();
}
/** Durable encrypted event log ONLY. Never contains clinical/order/card data;
 * never sends GHL/SMS/email. Production console is deliberately unused. */
export function appendRedesignMedicalEvent(r: RedesignMedicalRecord, complete: boolean, now: number): RedesignMedicalEventPayload | null {
  const event = complete ? "mmd_redesign.medical_file_complete" : "mmd_redesign.medical_file_incomplete";
  if (r.medicalEvents?.some(e => e.payload.event === event)) return null;
  const payload: RedesignMedicalEventPayload = { event, first_name: r.snapshot.first_name, last_name: r.snapshot.last_name,
    email: r.snapshot.email, phone: r.snapshot.phone, tag: complete ? "medical-file-complete" : "medical-file-incomplete",
    resume_url: complete ? null : redesignMedicalResumeURL(r.resumeToken!), remove_tags: complete ? ["medical-file-incomplete"] : [], is_test: true };
  r.medicalEvents ??= []; r.medicalEvents.push({ logged_at: now, payload });
  return payload;
}
export function finalizeRedesignMedical(r: RedesignMedicalRecord, medical: any, now: number): RedesignMedicalEventPayload | null {
  if (r.completedAt !== undefined) return null;
  if (!timestamp(now) || now < r.verifiedPayment!.verifiedAt) return medicalUnavailable();
  r.medical = medical; r.completedAt = now;
  delete r.medicalDraft; delete r.medicalScreen; delete r.medicalUpdatedAt;
  delete r.resumeToken; delete r.resumeTokenHash;
  r.resumeRevokedAt = now; r.nextSweepAt = Number.MAX_SAFE_INTEGER;
  return appendRedesignMedicalEvent(r, true, now);
}
export async function sweepRedesignMedical(options: {
  store: RedesignMedicalStore; now: number; limit?: number;
  validatePaid: (record: RedesignMedicalRecord) => void;
  reporter?: (payload: RedesignMedicalEventPayload) => void;
}) {
  const { store, now } = options;
  if (!timestamp(now) || !store.medicalCandidates || (options.limit !== undefined && (!Number.isSafeInteger(options.limit) || options.limit < 1))) return medicalUnavailable();
  const limit = Math.min(options.limit ?? 5, 5);
  const keys = await store.medicalCandidates(now, limit);
  if (!Array.isArray(keys) || keys.length > limit) return medicalUnavailable();
  let logged = 0, skipped = 0, failed = 0;
  for (const key of Array.from(new Set(keys))) {
    try {
      const payload = await store.withRecord(key, async locked => {
        const r = await locked.read() as RedesignMedicalRecord | null;
        if (!r) return null;
        options.validatePaid(r);
        if (r.clientCheckoutUUID !== key) return medicalUnavailable();
        validateRedesignMedicalMetadata(r, store);
        const paidAt = r.verifiedPayment!.verifiedAt;
        if (now < paidAt + REDESIGN_MEDICAL_REMINDER_MS) return null;
        if (r.completedAt !== undefined || r.resumeDisabled || r.resumeRevokedAt !== undefined || r.medicalEvents?.some(e => e.payload.event === "mmd_redesign.medical_file_incomplete")) {
          r.nextSweepAt = Number.MAX_SAFE_INTEGER; await locked.save(r); return null;
        }
        initializeRedesignMedical(r, store, paidAt);
        if (now >= r.resumeExpiresAt!) { r.nextSweepAt = Number.MAX_SAFE_INTEGER; await locked.save(r); return null; }
        const event = appendRedesignMedicalEvent(r, false, now);
        r.nextSweepAt = Number.MAX_SAFE_INTEGER; await locked.save(r);
        return event;
      });
      if (payload) { logged++; try { options.reporter?.(structuredClone(payload)); } catch { /* Test observer cannot undo durable log. */ } }
      else skipped++;
    } catch { failed++; } // Isolate corrupt/unavailable candidates, never log identities or data.
  }
  return { status: "logged_only" as const, scanned: new Set(keys).size, logged, skipped, failed, clinical_dispatch: "disabled" as const };
}
