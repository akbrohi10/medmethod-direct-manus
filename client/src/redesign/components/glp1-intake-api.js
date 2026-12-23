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
  var POINTER_KEY = "mmd:redesign:glp1:checkout:v1";
  var UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
  var CAPABILITY = /^[A-Za-z0-9_-]{43}$/;
  var DECLINED = "Your card was declined. You were not charged. Please try another card or call us at (888) 362-7011.";
  var UNCERTAIN = "We could not confirm your payment yet. Do not pay again. Check payment status or call (888) 362-7011.";
  var STORAGE_ERROR = "Secure checkout recovery is unavailable in this browser. Please enable browser storage or call (888) 362-7011 before paying.";
  var recoveryPromise = null, recoveredPaid = false;
  var medicalAuth = null, medicalState = null, medicalSessionPromise = null;
  var medicalQueue = Promise.resolve(), medicalClosed = false;
  var resumeRequested = !!(context && context.resumeToken);
  var RESUME_KEY = "mmd:redesign:glp1:medical-resume:v1";
  function clearMedicalResumeSession() {
    try { if (window.sessionStorage) window.sessionStorage.removeItem(RESUME_KEY); } catch (_) {}
  }
  function sessionResumeToken() {
    if (context && context.resumeToken) return context.resumeToken;
    if (!window.sessionStorage) return null;
    var raw = window.sessionStorage.getItem(RESUME_KEY);
    if (!raw) return null;
    var value = JSON.parse(raw);
    if (!value || value.version !== 1 || Object.keys(value).length !== 2 || !CAPABILITY.test(value.resume_token)) throw fail();
    return value.resume_token;
  }
  function saveMedicalResumeSession(token) {
    try {
      if (window.sessionStorage && CAPABILITY.test(token)) window.sessionStorage.setItem(RESUME_KEY, JSON.stringify({ version: 1, resume_token: token }));
    } catch (_) { /* Server resume remains available even when tab storage is denied. */ }
  }
  function rememberMedical(result) {
    if (!result || ["paid", "completed"].indexOf(result.status) < 0) throw fail();
    if (result.auth) medicalAuth = copy(result.auth);
    medicalState = copy(result); medicalClosed = result.status === "completed";
    return copy(medicalState);
  }
  function readPointer() {
    var raw;
    try { raw = window.localStorage.getItem(POINTER_KEY); } catch (_) { throw new Error(STORAGE_ERROR); }
    if (raw === null) return null;
    try {
      var value = JSON.parse(raw);
      if (!value || value.version !== 1 || !UUID.test(value.checkout_uuid) || !CAPABILITY.test(value.recovery_token) ||
          Object.keys(value).length !== 3) throw new Error();
      return value;
    } catch (_) { throw new Error(UNCERTAIN); }
  }
  function savePointer(value) {
    // No answers, contact details, card/session token, or order price are stored in the browser.
    try {
      window.localStorage.setItem(POINTER_KEY, JSON.stringify(value));
      var checked = readPointer();
      if (!checked || checked.checkout_uuid !== value.checkout_uuid || checked.recovery_token !== value.recovery_token) throw new Error();
    } catch (_) { throw new Error(STORAGE_ERROR); }
    return value;
  }
  function newPointer(uuid) {
    var bytes = new Uint8Array(32); window.crypto.getRandomValues(bytes);
    var binary = Array.prototype.map.call(bytes, function (b) { return String.fromCharCode(b); }).join("");
    return savePointer({ version: 1, checkout_uuid: uuid || window.crypto.randomUUID(),
      recovery_token: window.btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "") });
  }
  function checkoutPointer(uuid) {
    var saved = readPointer() || newPointer(uuid);
    if (uuid && saved.checkout_uuid !== uuid) throw new Error(UNCERTAIN);
    return saved;
  }
  function sameCheckout(uuid) {
    var saved = readPointer();
    if (!saved || saved.checkout_uuid !== uuid) throw new Error(UNCERTAIN);
    return saved;
  }
  function abandonUnchargedOrder() {
    // Invoked only by the adapter's explicit PRE-tokenization quote-change branch.
    var saved = readPointer();
    if (!saved || recoveredPaid) throw new Error(UNCERTAIN);
    try { window.localStorage.removeItem(POINTER_KEY); } catch (_) { throw new Error(STORAGE_ERROR); }
  }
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
      is_test: receipt.mode === "sandbox" || receipt.is_test === true || receipt.simulated === true, payment_environment: receipt.mode, payment_verified: receipt.payment_verified !== false,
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
  async function request(action, body, options) {
    if (demo || !context || !context.valid) throw fail();
    // Caller-controlled action/body cannot redirect or choose the live API.
    var bounded = action === "recover" || /^medical/.test(action);
    var controller = bounded && typeof window.AbortController === "function" ? new window.AbortController() : null;
    var deadline = null;
    async function perform() {
      var response, data;
      try {
        response = await window.fetch("/redesign/_intake-api/" + action, {
          method: "POST", credentials: "same-origin", cache: "no-store", redirect: "error", referrerPolicy: "no-referrer",
          headers: { "Content-Type": "application/json", Accept: "application/json" }, body: JSON.stringify(body),
          ...(options && options.keepalive ? { keepalive: true } : {}),
          ...(controller ? { signal: controller.signal } : {})
        });
        data = await response.json();
      } catch (_) { throw fail(); }
      if (!response.ok) {
        // The exact existing safe decline text is the only browser retry discriminator.
        if (data && data.code === "declined") throw new Error(DECLINED);
        if (data && (data.code === "pending" || data.code === "uncertain")) throw new Error(UNCERTAIN);
        if (data && data.code === "draft_conflict") throw new Error("Your medical file changed in another tab. Refresh to restore the latest saved answers before continuing.");
        throw fail();
      }
      return data;
    }
    try {
      if (!bounded) return await perform();
      return await Promise.race([perform(), new Promise(function (_, reject) {
        deadline = window.setTimeout(function () { if (controller) controller.abort(); reject(fail()); }, 60000);
      })]);
    } finally { if (deadline !== null) window.clearTimeout(deadline); }
  }
  function transport() {
    if (normal) return normal;
    if (demo || typeof window.MmdRedesignNetvalveTransport !== "function") throw fail();
    var rpc = {
      config: { query: function (body) { return request("config", body); } },
      netvalveFields: { query: function () { return request("fields", {}); } },
      quote: { query: function (body) { return request("quote", cleanQuote(body)); } },
      createOrder: { mutate: function (body) {
        var saved = checkoutPointer(body.checkout_uuid);
        return request("create", Object.assign({}, body, { recovery_token: saved.recovery_token })).then(function (order) {
          medicalAuth = { clientCheckoutUUID: body.checkout_uuid, paymentToken: order.paymentToken, paypalOrderId: order.paypalOrderId };
          return order;
        });
      } },
      capture: { mutate: function (body) { sameCheckout(body.clientCheckoutUUID); return request("capture", body); } },
      status: { mutate: function (body) { return request("status", body); } },
      retryDeclined: { mutate: async function (body) {
        sameCheckout(body.clientCheckoutUUID);
        var next = await request("retryDeclined", body);
        if (!next || !UUID.test(next.checkout_uuid) || next.checkout_uuid === body.clientCheckoutUUID) throw new Error(UNCERTAIN);
        // Only an authoritative server decline can create a retry lineage. Never on timeout.
        var saved = readPointer();
        if (!saved || saved.checkout_uuid !== body.clientCheckoutUUID) {
          if (!saved || saved.checkout_uuid !== next.checkout_uuid) throw new Error(UNCERTAIN);
        } else newPointer(next.checkout_uuid);
        return next;
      } },
      complete: { mutate: function (body) { return request("complete", body); } },
      restore: { mutate: function () { return Promise.reject(fail()); } },
      resume: { mutate: function () { return Promise.reject(fail()); } }
    };
    normal = window.MmdRedesignNetvalveTransport({ rpc: rpc, browser: window,
      getCheckoutUUID: function () { return checkoutPointer().checkout_uuid; }, onAbandonUnchargedOrder: abandonUnchargedOrder });
    return normal;
  }
  async function recover() {
    if (demo) return { status: "none" };
    if (recoveryPromise) return recoveryPromise;
    recoveryPromise = (async function () {
      try {
        var resumeCapability = sessionResumeToken();
        resumeRequested = !!resumeCapability;
        var saved = resumeRequested ? null : readPointer();
        if (!saved && !resumeRequested) return { status: "none" };
        var result = resumeRequested
          ? await request("medicalResume", { resume_token: resumeCapability })
          : await request("recover", { checkout_uuid: saved.checkout_uuid, recovery_token: saved.recovery_token });
        // Retain even a prepared pointer with no server row: a lost create must reuse its UUID.
        if (result && result.status === "none") return result;
        if (!result || ["ready", "paid", "completed", "pending", "declined"].indexOf(result.status) < 0 ||
            !result.auth || (saved && result.auth.clientCheckoutUUID !== saved.checkout_uuid) ||
            (resumeRequested && ["paid", "completed"].indexOf(result.status) < 0)) throw new Error(UNCERTAIN);
        if (saved) sameCheckout(saved.checkout_uuid);
        context.setSelection({ drug: result.phase1.drug, plan: result.phase1.plan, size: result.phase1.size });
        transport().adoptRecovery(result);
        submittedSnapshot = copy(result.phase1);
        recoveredPaid = result.status === "paid" || result.status === "completed";
        medicalAuth = copy(result.auth);
        if (recoveredPaid) rememberMedical(result);
        if (resumeRequested && result.status === "paid") saveMedicalResumeSession(resumeCapability);
        if (result.status === "completed") clearMedicalResumeSession();
        return result;
      } catch (issue) {
        if (resumeRequested) return { status: "unavailable", message: "This medical-file resume link is invalid, expired or already submitted. Please call (888) 362-7011. Do not pay again." };
        return { status: "unavailable", message: issue && issue.message === STORAGE_ERROR ? STORAGE_ERROR : UNCERTAIN };
      }
    })();
    try { return await recoveryPromise; } finally { recoveryPromise = null; }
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
          onVerified: function (receipt) { recoveredPaid = true; medicalClosed = false; logOff(receipt); input.onVerified(receipt); } }));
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
    if (!demo) {
      try { submittedSnapshot = phase(raw); return await transport().submit(submittedSnapshot); }
      catch (issue) {
        var message = issue && (issue.message === STORAGE_ERROR || issue.message === UNCERTAIN) ? issue.message : fail().message;
        notify(function () { if (callbacks && callbacks.onError) callbacks.onError(message); });
        return { status: "blocked", reason: "not-ready", message: message };
      }
    }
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
  async function getMedicalSession() {
    if (medicalState && typeof medicalState.draft_version === "number") return copy(medicalState);
    if (medicalSessionPromise) return medicalSessionPromise;
    if (demo) {
      if (!fakeReceipt) throw fail();
      return rememberMedical({ status: mockComplete ? "completed" : "paid", phase1: submittedSnapshot,
        receipt: fakeReceipt, medical_draft: {}, medical_screen: "p2-intro", draft_version: 0,
        resume_token: null, resume_expires_at: null, mocked: true });
    }
    if (!recoveredPaid || !medicalAuth || medicalClosed) throw fail();
    medicalSessionPromise = request("medicalSession", { auth: copy(medicalAuth) }).then(rememberMedical);
    try { return await medicalSessionPromise; } finally { medicalSessionPromise = null; }
  }
  function saveMedicalDraft(input) {
    var snapshot;
    try {
      if (!input || typeof input.screen !== "string" || !input.draft || medicalClosed) throw fail();
      snapshot = copy(input);
    } catch (issue) { return Promise.reject(issue); }
    var next = medicalQueue.catch(function () {}).then(async function () {
      if (medicalClosed) throw new Error("Your medical file is already submitted.");
      var state = await getMedicalSession();
      if (medicalClosed || state.status !== "paid") throw fail();
      var result = demo
        ? { status: "saved", draft_version: state.draft_version + 1, updated_at: Date.now(), mocked: true }
        : await request("medicalSave", { auth: copy(medicalAuth), draft: snapshot.draft, screen: snapshot.screen,
            base_version: state.draft_version }, { keepalive: !!snapshot.keepalive });
      if (!result || result.status !== "saved" || result.draft_version !== state.draft_version + 1) throw fail();
      medicalState.medical_draft = snapshot.draft; medicalState.medical_screen = snapshot.screen;
      medicalState.draft_version = result.draft_version;
      return copy(result);
    });
    medicalQueue = next;
    return next;
  }
  async function complete(medical) {
    await medicalQueue;
    if (!demo) { var result = await transport().complete(medical); medicalClosed = true; medicalState = null; clearMedicalResumeSession(); logOff(transport().getReceipt(), medical); return result; }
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
    mockComplete = true; medicalClosed = true; medicalState = null; clearMedicalResumeSession(); logOff(fakeReceipt, medical);
    return Object.freeze({ status: "completed", mocked: true, payment_verified: false, clinical_dispatch: "disabled" });
  }
  function demoInfo() {
    return Promise.resolve(demo ? Object.freeze({ enabled: true, mode: "sandbox", checkout: "simulated", expires_at: Date.now() + 86400000 }) : null);
  }
  Object.defineProperty(window, "MmdRedesignGlp1Api", { value: Object.freeze({
    init: init, initialize: init, quote: quote, submit: submit, complete: complete, demoInfo: demoInfo, getDemoInfo: demoInfo,
    recover: recover, getMedicalSession: getMedicalSession, saveMedicalDraft: saveMedicalDraft,
    flushMedicalDraft: function () { return medicalQueue; },
    clearMedicalResumeSession: clearMedicalResumeSession,
    getReceipt: function () { return demo ? fakeReceipt : normal ? normal.getReceipt() : null; },
    getPaymentMode: function () { return demo ? "sandbox" : normal && typeof normal.getPaymentMode === "function" ? normal.getPaymentMode() : null; },
    restore: function () { return Promise.reject(fail()); }, resume: function () { return Promise.reject(fail()); }
  }), writable: false, configurable: false });
})(window, document);
