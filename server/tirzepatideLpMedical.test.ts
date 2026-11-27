import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { validateTirzepatidePhase1, type TirzepatidePaymentReference } from "./tirzepatideLpModel";
import { completedPayload, medicalSummary, TIRZ_LP_CONSENTS, validateTirzepatideMedical, type TirzepatideDocumentFields } from "./tirzepatideLpMedical";

const phase1 = validateTirzepatidePhase1({
  first_name: "Test", last_name: "Patient", email: "test+tirz@medmethoddirect.com", phone: "(555) 555-0100",
  date_of_birth: "1985-01-15", state: "Georgia", biological_sex: "Female", primary_goal: "Sustainable Weight Loss",
  pregnancy_breastfeeding: "No", height_feet: 5, height_inches: 6, weight_lbs: 200, goal_weight_lbs: 160,
  medical_conditions: [], recent_upcoming_surgery: "No", surgery_details: "", prior_glp1_use: "Never Taken",
  medication_choice: "Tirzepatide", plan: "monthly", shipping_address_line1: "123 Test Street", shipping_address_line2: "",
  shipping_city: "Atlanta", shipping_state: "Georgia", shipping_zip: "30301",
});
const medical = {
  current_medications: [], medications_none: true, allergies_text: "", allergies_none: true,
  gastroparesis: "No", kidney_disease: "No", diabetic_retinopathy: "No", prior_weight_loss_surgery: "No",
  pregnancy_plans: "No", consent_telehealth: true, consent_compounded: true, consent_terms_privacy: true,
  signature_typed_name: "Test Patient",
};
const payment: TirzepatidePaymentReference = {
  order_id: "PAYPALORDER", capture_id: "PAYPALCAPTURE", amount_cents: 16134, shipping_fee_cents: 1234,
  currency: "USD", environment: "live", paid_at: "2026-11-27T17:00:00.000Z", capture_status: "COMPLETED", is_test: false,
};
const order_id = "00000000-0000-4000-8000-000000000001";
const submitted_at = "2026-11-27T17:20:00.000Z";
const documents: TirzepatideDocumentFields = {
  consent_telehealth_url: "https://medmethoddirect.com/api/tirz/document/tele", consent_telehealth_document_name: "Tirzepatide LP – Telehealth Consent – 2026-11-27",
  consent_compounded_url: "https://medmethoddirect.com/api/tirz/document/comp", consent_compounded_document_name: "Tirzepatide LP – Compounded Medication Acknowledgment – 2026-11-27",
  consent_terms_privacy_url: "https://medmethoddirect.com/api/tirz/document/terms", consent_terms_privacy_document_name: "Tirzepatide LP – Terms and Privacy – 2026-11-27",
  intake_summary_url: "https://medmethoddirect.com/api/tirz/document/summary", intake_summary_document_name: "Tirzepatide Intake Summary – 2026-11-27",
};

function parse(change: Record<string, unknown> = {}, p = phase1) { return validateTirzepatideMedical({ ...medical, ...change }, p); }

describe("Tirzepatide Phase 2 medical contract", () => {
  it("accepts explicit none answers and defaults only optional uncollected fields", () => {
    expect(parse()).toMatchObject({ current_medications: [], medications_none: true, allergies_text: "", allergies_none: true,
      flagged_details: {}, contraception: "", optional_notes: "", weight_loss_surgery_type: "", weight_loss_surgery_when: "" });
  });
  it("keeps two medication rows and does not invent uncollected directions", () => {
    const result = parse({ medications_none: false, current_medications: [{ name: "Metformin", dosage: "500 mg" }, { name: "Vitamin D", dosage: "" }] });
    expect(result.current_medications).toEqual([{ name: "Metformin", dosage: "500 mg", directions: "" }, { name: "Vitamin D", dosage: "", directions: "" }]);
    expect(medicalSummary(result, phase1)).toContain("directions: Not collected");
    expect(completedPayload({ phase1, medical: result, order_id, payment, submitted_at, documents }).medications_text)
      .toBe("Metformin – 500 mg – Not collected\nVitamin D – Not provided – Not collected");
    const suppliedDirections = parse({ medications_none: false, current_medications: [
      { name: "Metformin", dosage: "500 mg", directions: "Once daily" },
      { name: "Vitamin D", dosage: "1000 IU", directions: "With food" },
    ] });
    expect(completedPayload({ phase1, medical: suppliedDirections, order_id, payment, submitted_at, documents }).medications_text)
      .toBe("Metformin – 500 mg – Once daily\nVitamin D – 1000 IU – With food");
  });
  it.each([
    { medications_none: false }, { current_medications: [{ name: "Metformin" }] },
    { medications_none: false, current_medications: [{ name: " " }] },
    { allergies_none: false }, { allergies_text: "Penicillin" },
    { gastroparesis: "" }, { kidney_disease: "Maybe" }, { diabetic_retinopathy: false },
    { prior_weight_loss_surgery: "Yes" }, { prior_weight_loss_surgery: "Yes", weight_loss_surgery_type: "Sleeve" },
    { prior_weight_loss_surgery: "Yes", weight_loss_surgery_when: "2021" },
  ])("rejects an incomplete or inconsistent medical answer %j", change => { expect(() => parse(change)).toThrow("incomplete or invalid"); });
  it("requires only the two surgery follow-ups collected by the existing screen", () => {
    expect(parse({ prior_weight_loss_surgery: "Yes", weight_loss_surgery_type: "Gastric sleeve", weight_loss_surgery_when: "2021",
      gastroparesis: "Yes", kidney_disease: "Yes", diabetic_retinopathy: "Yes" })).toMatchObject({ weight_loss_surgery_type: "Gastric sleeve", weight_loss_surgery_when: "2021" });
  });
  it("requires pregnancy plans only when the existing female screen applies", () => {
    expect(() => parse({ pregnancy_plans: "" })).toThrow();
    const male = { ...phase1, biological_sex: "Male" as const, pregnancy_breastfeeding: "" as const };
    expect(parse({ pregnancy_plans: "" }, male).pregnancy_plans).toBe("");
    expect(medicalSummary(parse({ pregnancy_plans: "" }, male), male)).toContain("Not applicable (screen skipped)");
  });
  it("does not require optional contraception or notes or introduce positive-answer detail questions", () => {
    expect(() => parse({ pregnancy_plans: "Yes", gastroparesis: "Yes", kidney_disease: "Yes", diabetic_retinopathy: "Yes" })).not.toThrow();
  });
  it.each(["conditions", "surgery", "glp1"] as const)("requires conditional detail %s only if Phase 1 created its textarea", key => {
    const p = { ...phase1,
      ...(key === "conditions" ? { medical_conditions: ["Pancreatitis" as const] } : {}),
      ...(key === "surgery" ? { recent_upcoming_surgery: "Yes" as const, surgery_details: "Upcoming procedure" } : {}),
      ...(key === "glp1" ? { prior_glp1_use: "Taken in the past" as const } : {}),
    };
    expect(() => parse({}, p)).toThrow();
    expect(() => parse({ flagged_details: { [key]: " " } }, p)).toThrow();
    expect(parse({ flagged_details: { [key]: "Patient provided detail" } }, p).flagged_details[key]).toBe("Patient provided detail");
  });
  it("keeps all three flagged details and their stable existing-screen keys", () => {
    const p = { ...phase1, medical_conditions: ["Pancreatitis" as const], recent_upcoming_surgery: "Yes" as const, prior_glp1_use: "Currently taking" as const };
    expect(parse({ flagged_details: { conditions: "Managed by doctor", surgery: "Recovery complete", glp1: "Last dose in October" } }, p).flagged_details)
      .toEqual({ conditions: "Managed by doctor", surgery: "Recovery complete", glp1: "Last dose in October" });
  });
  it.each(["consent_telehealth", "consent_compounded", "consent_terms_privacy"])("requires literal true for %s", key => {
    for (const value of [false, "true", 1, undefined]) expect(() => parse({ [key]: value })).toThrow();
  });
  it.each(["", "  ", "Test"])("rejects incomplete typed name %j", signature_typed_name => { expect(() => parse({ signature_typed_name })).toThrow(); });
  it("preserves a supplied two-word signature without imposing an unsupported patient-name match", () => {
    expect(parse({ signature_typed_name: "  Different   Signer  " }).signature_typed_name).toBe("Different   Signer");
  });
  it.each(["cardNum", "cardExp", "cardCvc", "card_number", "cvv", "payment_source", "payment", "amount", "currency", "signed_at", "submitted_at", "signature_method", "unknown"])
    ("rejects unknown or card field %s", key => { expect(() => parse({ [key]: "untrusted" })).toThrow(); });
  it("rejects unknown fields in medication rows and conditional-detail records", () => {
    expect(() => parse({ medications_none: false, current_medications: [{ name: "Medication", card_number: "4111" }] })).toThrow();
    expect(() => parse({ flagged_details: { cardNum: "4111" } })).toThrow();
    expect(() => parse({ is_admin_test: true })).toThrow();
    expect(() => parse({ flagged_details: [] })).toThrow();
    expect(() => parse({ flagged_details: "history" })).toThrow();
  });
  it("accepts plain detail records but rejects class instances, dates and maps", () => {
    class Detail { conditions = "History"; }
    for (const flagged_details of [new Detail(), new Date(), new Map()]) expect(() => parse({ flagged_details })).toThrow();
    expect(parse({ flagged_details: Object.create(null) }).flagged_details).toEqual({});
  });
  it("enforces the existing six-row maximum", () => {
    expect(() => parse({ medications_none: false, current_medications: Array.from({ length: 7 }, () => ({ name: "Medication" })) })).toThrow();
  });
  it("copies all three actual HTML consent statements verbatim", () => {
    const html = readFileSync(new URL("../client/public/tirzepatide-lp.html", import.meta.url), "utf8").replace(/&rsquo;/g, "’");
    for (const consent of TIRZ_LP_CONSENTS) { expect(html).toContain(consent.text); expect(html).toContain(consent.requirement); }
  });
});

describe("Tirzepatide completed payload and summary", () => {
  it("keeps the same contact, UUID, payment, shipping and Phase 1 answers", () => {
    const result = completedPayload({ phase1, medical: parse(), order_id, payment, submitted_at, documents });
    expect(result).toMatchObject({ event: "mmd_lp.medical_file_completed", order_id, intake_version: "tirzepatide_lp", status: "ready_for_review",
      first_name: "Test", last_name: "Patient", email: phase1.email, phone: "+15555550100", amount_paid: "161.34", shipping_fee: "12.34",
      payment_transaction_id: "PAYPALCAPTURE", plan: "Monthly", medication_choice: "Tirzepatide", submitted_at, paid_at: payment.paid_at,
      signature_method: "typed", signature_date: submitted_at, signature_timestamp: submitted_at, signature_typed_name: "Test Patient",
      medications_text: "None", ...documents });
    expect(new Date(result.signature_date).toISOString()).toBe(submitted_at);
    expect(Object.keys(result).filter(key => /_pdf_(url|name)$/.test(key))).toEqual([]);
    expect(Object.keys(result).filter(key => /_url$|_document_name$/.test(key)).sort()).toEqual(Object.keys(documents).sort());
    expect(result.phase1_summary).toContain("What’s your date of birth?: 1985-01-15");
    expect(result.consents).toEqual(TIRZ_LP_CONSENTS.map(consent => ({ name: consent.name, agreed: true, timestamp: submitted_at })));
    expect(Object.keys(result).filter(key => /card|cvc|cvv/i.test(key))).toEqual([]);
  });
  it("preserves an entire allergy input as one entry without guessing separators or reactions", () => {
    const allergy = "Penicillin — rash; latex, peanuts / swelling";
    const result = completedPayload({ phase1, medical: parse({ allergies_none: false, allergies_text: allergy }), order_id, payment, submitted_at, documents });
    expect(result.allergies).toEqual([{ allergen: allergy, reaction: "" }]);
    expect(result.allergies_text).toBe(allergy);
    expect(result.phase2_summary).toContain(allergy);
  });
  it("summarizes every existing medical question, optional response, detail, and signature", () => {
    const m = parse({ medications_none: false, current_medications: [{ name: "Metformin", dosage: "500 mg" }, { name: "Vitamin D", dosage: "1000 IU" }],
      allergies_none: false, allergies_text: "Penicillin — rash", prior_weight_loss_surgery: "Yes", weight_loss_surgery_type: "Gastric sleeve",
      weight_loss_surgery_when: "2021", contraception: "IUD", flagged_details: { conditions: "Managed", surgery: "Recovered", glp1: "Last dose October" }, optional_notes: "Patient final note" });
    const summary = medicalSummary(m, phase1);
    for (const answer of ["Metformin", "Vitamin D", "Penicillin — rash", "gastroparesis", "kidney disease", "retinopathy", "Gastric sleeve", "2021", "IUD", "Managed", "Recovered", "Last dose October", "Patient final note", "Test Patient"]) expect(summary).toContain(answer);
  });
  it("does not allow an unverified or sandbox reference into the patient event", () => {
    expect(() => completedPayload({ phase1, medical: parse(), order_id, payment: { ...payment, environment: "sandbox", is_test: true }, submitted_at, documents })).toThrow("verified live payment");
  });
  it("allows only the exact dummy identity and TESTONLY sandbox references with an explicit server admin flag", () => {
    const sample = { phase1: { ...phase1, last_name: "Tirzepatide" }, medical: parse({ signature_typed_name: "Test Tirzepatide" }),
      order_id, payment: { ...payment, environment: "sandbox" as const, is_test: true, order_id: "TESTONLYORDER", capture_id: "TESTONLYCAPTURE" },
      submitted_at, documents };
    expect(() => completedPayload(sample)).toThrow("verified live payment");
    expect(() => completedPayload({ ...sample, is_admin_test: "true" as never })).toThrow("verified live payment");
    expect(completedPayload({ ...sample, is_admin_test: true })).toMatchObject({ event: "mmd_lp.medical_file_completed",
      is_test: true, payment_verified: false, payment_environment: "sandbox", signature_date: submitted_at, medications_text: "None", ...documents });
    for (const change of [{ first_name: "Real" }, { last_name: "Patient" }, { email: "patient@example.com" }, { phone: "+15555550101" }]) {
      expect(() => completedPayload({ ...sample, is_admin_test: true, phase1: { ...sample.phase1, ...change } })).toThrow("Dummy sample data");
    }
    for (const change of [{ environment: "live" as const }, { is_test: false }, { order_id: "PAYPALORDER" }, { capture_id: "PAYPALCAPTURE" }]) {
      expect(() => completedPayload({ ...sample, is_admin_test: true, payment: { ...sample.payment, ...change } })).toThrow("Dummy sample data");
    }
  });
});
