import { z } from "zod";
import {
  tirzepatidePaidPayload,
  tirzepatideTestPaidPayload,
  type TirzepatidePaymentReference,
  type TirzepatidePhase1,
} from "./tirzepatideLpModel";

const text = (max = 3000) => z.string().trim().max(max);
const yesNo = z.enum(["Yes", "No"]);
const flaggedDetails = z.custom<Record<string, unknown>>(value => {
  if (value === null || typeof value !== "object") return false;
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}, "A plain detail record is required.").pipe(z.partialRecord(z.enum(["conditions", "surgery", "glp1"]), text()));

/** The text actually presented by this landing page, not the separate five-form intake. */
export const TIRZ_LP_CONSENTS = [
  {
    id: "telehealth",
    name: "Telehealth consent",
    title: "Telehealth consent.",
    text: "I consent to receive medical care from MedMethod Direct by telehealth, including by text message and virtual visits, and I understand telehealth has the same standard of care as an in-person visit.",
    requirement: "Required to begin your visit.",
  },
  {
    id: "compounded",
    name: "Compounded medication acknowledgment",
    title: "Compounded medication acknowledgment.",
    text: "I understand that if medication is prescribed, it is a compounded medication prepared by a licensed pharmacy. Compounded medications are not FDA-approved and have not been evaluated by the FDA for safety or effectiveness.",
    requirement: "Required if medication is prescribed.",
  },
  {
    id: "terms_privacy",
    name: "Terms and Privacy",
    title: "Terms & Privacy.",
    text: "I have read and agree to MedMethod Direct’s Terms of Service and Privacy Policy, including how my health information is used for my care.",
    requirement: "Required to submit your file.",
  },
] as const;
export const TIRZ_LP_SIGNATURE_CONFIRMATION = "Your electronic signature confirms your answers are accurate and that you agree to the consents on the previous screen.";

// No browser payment references, raw card values, timestamps, or unknown questions are accepted.
export const tirzepatideMedicalSchema = z.object({
  current_medications: z.array(z.object({
    name: text(300).min(1),
    dosage: text(300).default(""),
    // The current HTML does not collect directions. Preserve an empty value, never infer one.
    directions: text(1000).default(""),
  }).strict()).max(6),
  medications_none: z.boolean(),
  allergies_text: text(),
  allergies_none: z.boolean(),
  gastroparesis: yesNo,
  kidney_disease: yesNo,
  diabetic_retinopathy: yesNo,
  prior_weight_loss_surgery: yesNo,
  weight_loss_surgery_type: text(500).default(""),
  weight_loss_surgery_when: text(500).default(""),
  pregnancy_plans: z.union([yesNo, z.literal("")]),
  contraception: text(1000).default(""),
  flagged_details: flaggedDetails.default({}),
  optional_notes: text(5000).default(""),
  consent_telehealth: z.literal(true),
  consent_compounded: z.literal(true),
  consent_terms_privacy: z.literal(true),
  // Existing HTML requires first and last name (two words), not a Phase 1 name match.
  signature_typed_name: text(200).min(1).refine(v => v.split(/\s+/).filter(Boolean).length >= 2,
    "Please type your first and last name."),
}).strict().superRefine((m, ctx) => {
  const issue = (path: string, message: string) => ctx.addIssue({ code: "custom", path: [path], message });
  if (!m.medications_none && m.current_medications.length === 0) issue("current_medications", "List at least one medication or select no medications.");
  if (m.medications_none && m.current_medications.length !== 0) issue("current_medications", "No medications cannot accompany a medication list.");
  if (!m.allergies_none && !m.allergies_text) issue("allergies_text", "List allergies or select no known allergies.");
  if (m.allergies_none && m.allergies_text) issue("allergies_text", "No known allergies cannot accompany allergy text.");
  if (m.prior_weight_loss_surgery === "Yes") {
    if (!m.weight_loss_surgery_type) issue("weight_loss_surgery_type", "Which surgery is required.");
    if (!m.weight_loss_surgery_when) issue("weight_loss_surgery_when", "When the surgery occurred is required.");
  }
});
export type TirzepatideMedical = z.infer<typeof tirzepatideMedicalSchema>;
export type TirzepatideLpMedical = TirzepatideMedical;

export function validateTirzepatideMedical(value: unknown, phase1: TirzepatidePhase1): TirzepatideMedical {
  const parsed = tirzepatideMedicalSchema.safeParse(value);
  if (!parsed.success) throw new Error("The medical file is incomplete or invalid.");
  const m = parsed.data;
  if (phase1.biological_sex !== "Male" && !m.pregnancy_plans) throw new Error("The medical file is incomplete or invalid.");
  // Exactly the three textareas in buildDetails(); positive Phase 2 answers add no new questions.
  const required = {
    conditions: phase1.medical_conditions.length > 0,
    surgery: phase1.recent_upcoming_surgery === "Yes",
    glp1: phase1.prior_glp1_use !== "Never Taken",
  };
  for (const key of ["conditions", "surgery", "glp1"] as const) {
    if (required[key] && !m.flagged_details[key]) throw new Error("The medical file is incomplete or invalid.");
  }
  return m;
}

export function medicalSummary(m: TirzepatideMedical, phase1: TirzepatidePhase1): string {
  const medications = m.medications_none ? "None" : m.current_medications.map((med, index) =>
    `${index + 1}. ${med.name}; dosage: ${med.dosage || "Not provided"}; directions: ${med.directions || "Not collected"}`).join("\n");
  return [
    `What medications do you currently take?: ${medications}`,
    `Do you have any allergies?: ${m.allergies_none ? "No known allergies" : m.allergies_text}`,
    `Do you have severe stomach or digestion problems, or gastroparesis?: ${m.gastroparesis}`,
    `Do you have kidney disease?: ${m.kidney_disease}`,
    `Do you have diabetic eye disease or retinopathy?: ${m.diabetic_retinopathy}`,
    `Have you had weight-loss surgery?: ${m.prior_weight_loss_surgery}`,
    ...(m.prior_weight_loss_surgery === "Yes" ? [`Which surgery?: ${m.weight_loss_surgery_type}`, `When?: ${m.weight_loss_surgery_when}`] : []),
    `Are you planning to become pregnant in the next year?: ${phase1.biological_sex === "Male" ? "Not applicable (screen skipped)" : m.pregnancy_plans}`,
    ...(phase1.biological_sex === "Male" ? [] : [`What contraception do you currently use, if any? (optional): ${m.contraception || "Not provided"}`]),
    ...(["conditions", "surgery", "glp1"] as const).flatMap(key => m.flagged_details[key] ? [`Additional ${key} details: ${m.flagged_details[key]}`] : []),
    `Anything else your care team should know? (optional): ${m.optional_notes || "Not provided"}`,
    ...TIRZ_LP_CONSENTS.map(consent => `${consent.name}: Agreed`),
    `Electronic signature (typed): ${m.signature_typed_name}`,
  ].join("\n");
}

export type TirzepatideDocumentFields = {
  consent_telehealth_url: string;
  consent_telehealth_document_name: string;
  consent_compounded_url: string;
  consent_compounded_document_name: string;
  consent_terms_privacy_url: string;
  consent_terms_privacy_document_name: string;
  intake_summary_url: string;
  intake_summary_document_name: string;
};

/** Server-owned verified payment and clock values only; never pass browser metadata here. */
export type TirzepatideCompletedInput = {
  phase1: TirzepatidePhase1;
  medical: TirzepatideMedical;
  order_id: string;
  payment: TirzepatidePaymentReference;
  submitted_at: string;
  documents: TirzepatideDocumentFields;
  /** Trusted admin sample path only; never part of the browser medical schema. */
  is_admin_test?: true;
};

export function completedPayload(input: TirzepatideCompletedInput) {
  const m = validateTirzepatideMedical(input.medical, input.phase1);
  const paid = input.is_admin_test === true
    ? tirzepatideTestPaidPayload(input.phase1, input.order_id, input.payment, input.submitted_at)
    : tirzepatidePaidPayload(input.phase1, input.order_id, input.payment, input.submitted_at);
  return {
    ...paid,
    event: "mmd_lp.medical_file_completed",
    status: "ready_for_review",
    current_medications: m.current_medications,
    medications_none: m.medications_none,
    medications_text: m.medications_none ? "None" : m.current_medications.map(med =>
      `${med.name} – ${med.dosage || "Not provided"} – ${med.directions || "Not collected"}`).join("\n"),
    // One entry is the entire supplied text: separators and reactions are not inferred.
    allergies: m.allergies_none ? [] : [{ allergen: m.allergies_text, reaction: "" }],
    allergies_text: m.allergies_text,
    allergies_none: m.allergies_none,
    gastroparesis: m.gastroparesis,
    kidney_disease: m.kidney_disease,
    diabetic_retinopathy: m.diabetic_retinopathy,
    prior_weight_loss_surgery: m.prior_weight_loss_surgery,
    weight_loss_surgery_type: m.weight_loss_surgery_type,
    weight_loss_surgery_when: m.weight_loss_surgery_when,
    pregnancy_plans: input.phase1.biological_sex === "Male" ? "Not applicable" : m.pregnancy_plans,
    contraception: m.contraception,
    flagged_details: m.flagged_details,
    optional_notes: m.optional_notes,
    consents: TIRZ_LP_CONSENTS.map(consent => ({ name: consent.name, agreed: true, timestamp: input.submitted_at })),
    signature_typed_name: m.signature_typed_name,
    signature_method: "typed",
    signature_date: input.submitted_at,
    signature_timestamp: input.submitted_at,
    phase2_summary: medicalSummary(m, input.phase1),
    ...input.documents,
  };
}
export type TirzepatideCompletedPayload = ReturnType<typeof completedPayload>;
