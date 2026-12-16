/* /redesign only. No old live RPC, Meta, recorder, clinical sender, or raw card inputs.
 * Load glp1-intake-context.js and glp1-intake-netvalve.js before this file.
 * MOCKED is enabled ONLY by the context's captured explicit prefill=demo.
 * Normal flow never silently falls back to a mock after any provider error. */
(function (window, document) {
  "use strict";
  var context = window.MmdRedesignGlp1Context;
  var demo = !!(context && context.valid && context.demoRequested === true);
  var initialized, callbacks, normal, fakeReceipt = null, mockBusy = false, mockComplete = false;
  var submittedSnapshot = null;
  function offPayload(receipt, medical) {
    var p = submittedSnapshot || phase(), height = p.height_feet * 12 + p.height_inches;
    var payload = Object.assign(copy(p), {
      event: medical ? "mmd_lp.medical_file_completed" : "mmd_lp.order_paid", intake_version: "tirzepatide_lp",
      order_id: receipt.internalOrderUUID, submitted_at: new Date().toISOString(),
      amount_paid: receipt.amount, shipping_fee: receipt.shipping_fee, currency: "USD",
      payment_processor: "corepay", payment_gateway: "netvalve", payment_transaction_id: receipt.captureId,
      plan: p.plan === "monthly" ? "Monthly" : "3-Month", height_inches: height,
      bmi: Math.round(703 * p.weight_lbs / (height * height) * 10) / 10,
      medical_conditions: (p.medical_conditions || []).join(", ") || "None of these",
      status: medical ? "ready_for_review" : "paid_medical_file_pending",
      drug: p.drug, size: p.size, source: "redesign", selected_plan: p.plan,
      is_test: true, payment_environment: "sandbox", payment_verified: receipt.payment_verified !== false,
      clinical_dispatch: "disabled", sent: false
    });
    // The unchanged browser receipt does not expose the server's fulfillment reference.
    // Retain the current event keys honestly; do not guess a pharmacy or shipment plan.
    payload.pharmacy_route = null; payload.shipping_service = null;
    payload.shipments_in_plan = null; payload.vials_per_shipment = null; payload.cerbo_task_description = null;
    payload.paid_at = payload.submitted_at;
    payload.pregnancy_breastfeeding = p.biological_sex === "Male" ? "Not applicable" : p.pregnancy_breastfeeding;
    payload.phase1_summary = [
      "What’s your primary goal?: " + p.primary_goal, "What’s your biological sex?: " + p.biological_sex,
      "Are you currently pregnant or breastfeeding?: " + payload.pregnancy_breastfeeding,
      "Your height & current weight: " + p.height_feet + " ft " + p.height_inches + " in; " + p.weight_lbs + " lbs; BMI " + payload.bmi,
      "What’s your goal weight?: " + p.goal_weight_lbs + " lbs", "Have you ever been diagnosed with any of the following?: " + payload.medical_conditions,
      "Any recent surgeries or procedures — or any scheduled in the next 3 months?: " + p.recent_upcoming_surgery + (p.surgery_details ? " — " + p.surgery_details : ""),
      "Have you ever taken a GLP-1 medication?: " + p.prior_glp1_use, "What state do you live in?: " + p.state,
      "What’s your name?: " + p.first_name + " " + p.last_name, "What’s your email?: " + p.email,
      "What’s your mobile number?: " + p.phone, "What’s your date of birth?: " + p.date_of_birth,
      "Which medication are you interested in?: " + p.medication_choice
    ].join("\n");
    if (medical) {
      Object.assign(payload, copy(medical), { medical: copy(medical) });
      payload.medications_text = medical.medications_none ? "None" : (medical.current_medications || []).map(function (med) {
        return med.name + " – " + (med.dosage || "Not provided") + " – " + (med.directions || "Not collected");
      }).join("\n");
      payload.allergies = medical.allergies_none ? [] : [{ allergen: medical.allergies_text, reaction: "" }];
      payload.pregnancy_plans = p.biological_sex === "Male" ? "Not applicable" : medical.pregnancy_plans;
      payload.consents = ["Telehealth consent", "Compounded medication acknowledgment", "Terms and Privacy"].map(function (name) {
        return { name: name, agreed: true, timestamp: payload.submitted_at };
      });
      ["GLP-1 Weight Care Consent", "General Consent to Treatment", "Telehealth Consent", "Notice of Privacy Practices", "Medication Policy"].forEach(function (name, index) {
        payload.consents.push({ name: name, id: ["glp1", "general", "telehealth", "privacy", "medication"][index], agreed: true, timestamp: payload.submitted_at });
      });
      payload.signature_method = "typed"; payload.signature_date = payload.submitted_at; payload.signature_timestamp = payload.submitted_at;
      payload.phase2_summary = ["What medications do you currently take?: " + payload.medications_text,
        "Do you have any allergies?: " + (medical.allergies_none ? "No known allergies" : medical.allergies_text),
        "Do you have severe stomach or digestion problems, or gastroparesis?: " + medical.gastroparesis,
        "Do you have kidney disease?: " + medical.kidney_disease, "Do you have diabetic eye disease or retinopathy?: " + medical.diabetic_retinopathy,
        "Have you had weight-loss surgery?: " + medical.prior_weight_loss_surgery,
        "Which surgery?: " + (medical.weight_loss_surgery_type || "Not provided"), "When?: " + (medical.weight_loss_surgery_when || "Not provided"),
        "Are you planning to become pregnant in the next year?: " + payload.pregnancy_plans,
        "What contraception do you currently use, if any? (optional): " + (medical.contraception || "Not provided"),
        "Anything else your care team should know? (optional): " + (medical.optional_notes || "Not provided"),
        "Electronic signature (typed): " + medical.signature_typed_name].join("\n");
      // No document service was invoked; do not invent public document URLs.
      ["consent_telehealth", "consent_compounded", "consent_terms_privacy", "intake_summary"].forEach(function (key) {
        payload[key + "_url"] = null; payload[key + "_document_name"] = null;
      });
    }
    return payload;
  }
  function logOff(receipt, medical) {
    // Owner-requested local review log only. No analytics or server log, no sender.
    try { if (window.console && window.console.info) window.console.info("Keragon OFF — log only", offPayload(receipt, medical)); } catch (_) {}
  }
  function fail() { return new Error("Secure redesign payment is unavailable. Please contact the Care Team before trying another payment."); }
  function copy(value) { return JSON.parse(JSON.stringify(value)); }
  function notify(fn) { try { fn(); } catch (_) {} }
  function selection() {
    if (!context || !context.valid) throw fail();
    var value = context.getSelection();
    if (!value) throw fail();
    return value;
  }
  function phase(raw) {
    var value = raw || (callbacks && callbacks.getPhase1());
    if (!value || typeof value !== "object" || Array.isArray(value)) throw fail();
    var selected = selection();
    if ((value.drug !== undefined && value.drug !== selected.drug) ||
        (value.size !== undefined && value.size !== selected.size) || value.plan !== selected.plan ||
        value.medication_choice !== selected.drug || (value.source !== undefined && value.source !== "redesign")) throw fail();
    return Object.assign(copy(value), selected, { source: "redesign" });
  }
  function cleanQuote(input) {
    var selected = selection();
    if (!input || typeof input.state !== "string" || ["monthly", "quarter"].indexOf(input.plan) < 0 ||
        (input.drug !== undefined && input.drug !== selected.drug) ||
        (input.size !== undefined && input.size !== selected.size)) throw fail();
    return { state: input.state, plan: input.plan, drug: selected.drug, size: selected.size };
  }
  async function request(action, body) {
    if (demo || !context || !context.valid) throw fail();
    // Caller-controlled action/body cannot redirect or choose the live API.
    var response;
    try {
      response = await window.fetch("/redesign/_intake-api/" + action, {
        method: "POST", credentials: "same-origin", cache: "no-store", redirect: "error", referrerPolicy: "no-referrer",
        headers: { "Content-Type": "application/json", Accept: "application/json" }, body: JSON.stringify(body)
      });
    } catch (_) { throw fail(); }
    var data;
    try { data = await response.json(); } catch (_) { throw fail(); }
    if (!response.ok) {
      // The exact existing safe decline text is the only browser retry discriminator.
      if (data && (data.message === "Your card was declined. Please check the details or try a different card." ||
          data.error === "Your card was declined. Please check the details or try a different card."))
        throw new Error("Your card was declined. Please check the details or try a different card.");
      throw fail();
    }
    return data;
  }
  function transport() {
    if (normal) return normal;
    if (demo || typeof window.MmdRedesignNetvalveTransport !== "function") throw fail();
    var rpc = {
      config: { query: function (body) { return request("config", body); } },
      netvalveFields: { query: function () { return request("fields", {}); } },
      quote: { query: function (body) { return request("quote", cleanQuote(body)); } },
      createOrder: { mutate: function (body) { return request("create", body); } },
      capture: { mutate: function (body) { return request("capture", body); } },
      status: { mutate: function (body) { return request("status", body); } },
      retryDeclined: { mutate: function (body) { return request("retryDeclined", body); } },
      complete: { mutate: function (body) { return request("complete", body); } },
      restore: { mutate: function () { return Promise.reject(fail()); } },
      resume: { mutate: function () { return Promise.reject(fail()); } }
    };
    normal = window.MmdRedesignNetvalveTransport({ rpc: rpc, browser: window });
    return normal;
  }
  async function quote(input) {
    var body = cleanQuote(input), result;
    if (demo) {
      var product = context.getProducts().find(function (p) { return p.id === body.drug; });
      var variant = product && product.variants.find(function (v) { return v.plan === body.plan && v.size === body.size; });
      if (!variant) throw fail();
      // Explicit fake QA fee, never a live shipping or fulfillment representation.
      result = { served: true, state: body.state, plan: body.plan, drug: body.drug, size: body.size,
        medication_cents: variant.priceCents, shipping_fee: "25.00", total: ((variant.priceCents + 2500) / 100).toFixed(2),
        mocked: true, message: "MOCKED QA shipping — no provider, charge or clinical submission." };
    } else result = await request("quote", body);
    return Object.freeze(context.validateQuote(result, body.plan, body.state));
  }
  function init(input) {
    if (initialized) return initialized;
    if (!input || !context || !context.valid) return Promise.resolve({ status: "unavailable" });
    callbacks = input;
    if (!demo) {
      try {
        initialized = transport().init(Object.assign({}, input, { getPhase1: function () { return phase(input.getPhase1()); },
          onVerified: function (receipt) { logOff(receipt); input.onVerified(receipt); } }));
      } catch (_) { initialized = Promise.resolve({ status: "unavailable" }); }
      return initialized;
    }
    // Display-only dummy fields. Never create a card-number/expiry/CVV input.
    Object.keys(input.containers || {}).forEach(function (key) {
      var node = document.querySelector(input.containers[key]);
      if (node) {
        node.setAttribute("data-hj-suppress", ""); node.setAttribute("data-cs-mask", "");
        var label = document.createElement("span"); label.textContent = "MOCKED — dummy secure-field display only";
        node.replaceChildren(label);
      }
    });
    initialized = Promise.resolve(Object.freeze({ status: "ready", mocked: true }));
    return initialized;
  }
  async function submit(raw) {
    if (!demo) { try { submittedSnapshot = phase(raw); return await transport().submit(submittedSnapshot); } catch (_) { return { status: "blocked", reason: "not-ready" }; } }
    if (mockBusy) return { status: "blocked", reason: "busy" };
    if (fakeReceipt) return { status: "blocked", reason: "verified" };
    if (!initialized || !callbacks) return { status: "blocked", reason: "not-ready" };
    mockBusy = true; notify(function () { callbacks.onBusy(true); });
    try {
      var p = phase(raw);
      // The explicit walkthrough cannot collect or masquerade as a real patient identity.
      if (p.first_name !== "Demo" || p.last_name !== "Patient" || p.email !== "demo.patient@example.com" ||
          p.phone !== "+14045550123" || p.date_of_birth !== "1985-01-15" ||
          p.shipping_address_line1 !== "123 Demo St" || p.shipping_city !== "Atlanta" || p.shipping_zip !== "30301") throw fail();
      var q = callbacks.getDisplayedQuote && callbacks.getDisplayedQuote();
      context.validateQuote(q, p.plan, p.shipping_state);
      if (!q || !q.served || q.mocked !== true || q.drug !== p.drug || q.size !== p.size) throw fail();
      var uuid = window.crypto.randomUUID();
      fakeReceipt = Object.freeze({ internalOrderUUID: uuid, paypalOrderId: "MOCKED", captureId: null,
        amount: q.total, shipping_fee: q.shipping_fee, mode: "sandbox", is_test: true, status: "COMPLETED",
        simulated: true, mocked: true, payment_verified: false });
      submittedSnapshot = p; logOff(fakeReceipt);
      notify(function () { if (callbacks.onPaymentAttempt) callbacks.onPaymentAttempt("started"); });
      notify(function () { callbacks.onVerified(fakeReceipt); });
      return Object.freeze({ status: "verified", orderID: "MOCKED", mocked: true, payment_verified: false });
    } catch (_) {
      notify(function () { callbacks.onError("MOCKED walkthrough requires the fixed dummy identity and a matching MOCKED quote. No payment occurred."); });
      return { status: "error", mocked: true };
    } finally { mockBusy = false; notify(function () { callbacks.onBusy(false); }); }
  }
  async function complete(medical) {
    if (!demo) { var result = await transport().complete(medical); logOff(transport().getReceipt(), medical); return result; }
    if (!fakeReceipt || mockBusy) throw fail();
    if (!medical || medical.signature_typed_name !== "Demo Patient" || medical.consent_telehealth !== true ||
        medical.consent_compounded !== true || medical.consent_terms_privacy !== true) throw fail();
    if (["electronic_signature_agreement", "ackGeneral", "wConsent", "generalConsentSigned", "telehealthConsentSigned", "privacyPracticesAcknowledged", "medicationPolicyAcknowledged"].some(function (key) { return medical[key] !== true; })) throw fail();
    if (medical.contact_information_agreement !== true || typeof medical.sms_opt_in !== "boolean") throw fail();
    var ids = medical.consent_documents;
    if (!Array.isArray(ids) || ids.length !== 5 || new Set(ids).size !== 5 ||
        ["glp1", "general", "telehealth", "privacy", "medication"].some(function (id) { return ids.indexOf(id) < 0; })) throw fail();
    var needsAck = medical.care_selection === "weight-hormone" && Array.isArray(medical.hormone_conditions) && medical.hormone_conditions.indexOf("breast") >= 0;
    if (medical.hrt_acknowledged !== needsAck) throw fail();
    mockComplete = true; logOff(fakeReceipt, medical);
    return Object.freeze({ status: "completed", mocked: true, payment_verified: false, clinical_dispatch: "disabled" });
  }
  function demoInfo() {
    return Promise.resolve(demo ? Object.freeze({ enabled: true, mode: "sandbox", checkout: "simulated", expires_at: Date.now() + 86400000 }) : null);
  }
  Object.defineProperty(window, "MmdRedesignGlp1Api", { value: Object.freeze({
    init: init, initialize: init, quote: quote, submit: submit, complete: complete, demoInfo: demoInfo, getDemoInfo: demoInfo,
    getReceipt: function () { return demo ? fakeReceipt : normal ? normal.getReceipt() : null; },
    restore: function () { return Promise.reject(fail()); }, resume: function () { return Promise.reject(fail()); }
  }), writable: false, configurable: false });
})(window, document);
