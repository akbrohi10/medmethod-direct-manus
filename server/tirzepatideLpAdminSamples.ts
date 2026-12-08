import { randomBytes } from "node:crypto";
import { validateTirzepatidePhase1, tirzepatideTestPaidPayload, type TirzepatidePaymentReference } from "./tirzepatideLpModel";
import { completedPayload, validateTirzepatideMedical } from "./tirzepatideLpMedical";
import { generateTirzepatideDocuments, tirzepatideLpDocuments } from "./tirzepatideLpDocuments";
import { getTirzepatideShippingConfig } from "./tirzepatideLpConfiguration";
import { quoteTirzepatideLpShipping } from "./tirzepatideLpShipping";
import { tirzepatideLpStore } from "./tirzepatideLpRuntime";
import type { TirzepatideLpOrderRecord } from "./tirzepatideLpRecords";
import { TIRZEPATIDE_LP_MEDICATION_CENTS } from "../shared/tirzepatideLpPlans";

export async function sendTirzepatideAdminSamples(requestId: string, origin: string, options: {testOrderPrefix?: boolean} = {}) {
  return tirzepatideLpStore.withRecord(requestId, async locked => {
    let record = await locked.read();
    if (record && record.fingerprint !== `admin-sample:${requestId}`) throw new Error("Sample request is unavailable.");
    if (!record) {
      const phase1 = validateTirzepatidePhase1({first_name: "Test", last_name: "Tirzepatide", email: "test+tirz@medmethoddirect.com", phone: "+15555550100",
        date_of_birth: "1985-01-15", state: "Georgia", biological_sex: "Female", primary_goal: "Sustainable Weight Loss", pregnancy_breastfeeding: "No",
        height_feet: 5, height_inches: 5, weight_lbs: 190, goal_weight_lbs: 155, medical_conditions: [], recent_upcoming_surgery: "No", surgery_details: "",
        prior_glp1_use: "Never Taken", medication_choice: "Tirzepatide", plan: "monthly", shipping_address_line1: "123 Sample Street", shipping_address_line2: "",
        shipping_city: "Atlanta", shipping_state: "Georgia", shipping_zip: "30301"});
      const medical = validateTirzepatideMedical({current_medications: [{name: "Metformin", dosage: "500 mg", directions: "Sample directions only"},
        {name: "Vitamin D", dosage: "1000 IU", directions: "Sample directions only"}], medications_none: false, allergies_text: "", allergies_none: true,
        gastroparesis: "No", kidney_disease: "No", diabetic_retinopathy: "No", prior_weight_loss_surgery: "No", pregnancy_plans: "No", contraception: "",
        flagged_details: {}, optional_notes: "Dummy field-mapping sample. No real order, payment or patient.", consent_telehealth: true,
        consent_compounded: true, consent_terms_privacy: true, signature_typed_name: "Test Tirzepatide"}, phase1);
      const shipping = quoteTirzepatideLpShipping({state: "Georgia", plan: "monthly", config: await getTirzepatideShippingConfig()});
      const now = Date.now(); const submitted_at = new Date(now).toISOString();
      const medicationCents = TIRZEPATIDE_LP_MEDICATION_CENTS[phase1.plan];
      const payment: TirzepatidePaymentReference = {order_id: "TESTONLYORDER", capture_id: "TESTONLYCAPTURE", amount_cents: medicationCents + shipping.shippingCents,
        shipping_fee_cents: shipping.shippingCents, currency: "USD", environment: "sandbox", paid_at: submitted_at, capture_status: "COMPLETED", is_test: true, shipping};
      const input = {phase1, medical, order_id: requestId, payment, submitted_at, is_admin_test: true as const};
      const documents = await generateTirzepatideDocuments(input, tirzepatideLpDocuments, origin);
      const eventOrderId = options.testOrderPrefix ? `TEST-${requestId}` : requestId;
      const paid = tirzepatideTestPaidPayload(phase1, eventOrderId, payment, submitted_at);
      const completed = completedPayload({...input, order_id: eventOrderId, documents});
      record = {clientCheckoutUUID: requestId, internalOrderUUID: requestId, fingerprint: `admin-sample:${requestId}`, paymentToken: randomBytes(32).toString("base64url"),
        snapshot: phase1, plan: "monthly", medicationCents, shippingCents: shipping.shippingCents, totalCents: payment.amount_cents,
        shipping, mode: "sandbox", is_test: true, demo_mode: true, createdAt: now, createRequestId: requestId, captureRequestId: requestId,
        state: "verified", createAttempts: 0, captureAttempts: 0, firstCreateAttemptAt: now, publicOrigin: origin, nextSweepAt: Number.MAX_SAFE_INTEGER,
        documents: {...documents}, adminSample: {paid, medical: completed, paid_status: 0, medical_status: 0, paid_attempted: false, medical_attempted: false}};
      await locked.save(record);
    }
    const sample = record.adminSample;
    if (!sample) throw new Error("Sample request is unavailable.");
    for (const kind of ["paid", "medical"] as const) {
      const attempted = kind === "paid" ? "paid_attempted" : "medical_attempted";
      const status = kind === "paid" ? "paid_status" : "medical_status";
      if (sample[attempted]) continue;
      sample[attempted] = true; await locked.save(record); // Exactly one POST attempt per event/request, including after lost acknowledgements.
      let code = 0; const controller = new AbortController(); const timer = setTimeout(() => controller.abort(), 10000);
      try {
        const value = process.env.KERAGON_TIRZ_LP_WEBHOOK_URL;
        if (!value) throw new Error(); const url = new URL(value);
        if (url.protocol !== "https:" || url.username || url.password || url.hash) throw new Error();
        const response = await fetch(url, {method: "POST", redirect: "error", signal: controller.signal,
          headers: {"Content-Type": "application/json", "Idempotency-Key": `${requestId}:${sample[kind].event}`}, body: JSON.stringify(sample[kind])});
        code = response.status;
      } catch { /* URL, payload and response bodies are never logged. */ }
      finally { clearTimeout(timer); }
      sample[status] = code; await locked.save(record);
    }
    let keragon_host = "";
    try { keragon_host = new URL(process.env.KERAGON_TIRZ_LP_WEBHOOK_URL ?? "").host; } catch { keragon_host = ""; }
    return {order_id: sample.paid.order_id, keragon_host, secret_loaded: !!process.env.KERAGON_TIRZ_LP_WEBHOOK_URL, paid_http_status: sample.paid_status, medical_http_status: sample.medical_status,
      paid_payload: sample.paid, medical_payload: sample.medical, documents: record.documents};
  });
}
