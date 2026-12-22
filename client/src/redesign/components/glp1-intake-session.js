/* Redesign intake only. PHI belongs in sessionStorage, never localStorage.
 * No network, cookies, URL reads, analytics, or payment-pointer operations. */
(function (window) {
  "use strict";
  var KEY = "mmd:redesign:glp1:answers:v1";
  var P2 = ["p2-intro","p2-meds","p2-allergies","p2-gastro","p2-kidney","p2-eye","p2-wlsurgery","p2-pregplan","p2-details","p2-more","p2-consents","p2-sign"];
  var P1 = ["q-goal","q-sex","q-preg","q-bmi","q-goalweight","q-projection","q-conditions","q-surgery","q-glp1","q-state","q-medchoice","q-name","q-email","q-phone","q-dob","v-plan","v-checkout"];
  var MAX = 60000;
  function object(value) { return !!value && typeof value === "object" && !Array.isArray(value); }
  function integer(value) { return Number.isSafeInteger(value) && value >= 0; }
  function strings(value, limit, length) { return Array.isArray(value) && value.length <= limit && value.every(function (v) { return typeof v === "string" && v.length <= length; }); }
  function sanitize(value, text, bool, number, lists) {
    if (!object(value)) return null;
    var out = {};
    Object.keys(value).forEach(function (key) {
      var v = value[key];
      if (Object.prototype.hasOwnProperty.call(text,key) && typeof v === "string" && v.length <= text[key]) out[key] = v;
      else if (bool.indexOf(key) >= 0 && typeof v === "boolean") out[key] = v;
      else if (number.indexOf(key) >= 0 && (v === null || (typeof v === "number" && Number.isFinite(v) && v >= 0 && v <= 900))) out[key] = v;
      else if (Object.prototype.hasOwnProperty.call(lists,key) && strings(v,lists[key][0],lists[key][1])) out[key] = v.slice();
    });
    return out;
  }
  function phase1(value) {
    return sanitize(value,{first_name:100,last_name:100,email:254,phone:30,date_of_birth:10,state:50,biological_sex:10,primary_goal:100,pregnancy_breastfeeding:10,recent_upcoming_surgery:10,surgery_details:3000,prior_glp1_use:50,medication_choice:40,drug:40,plan:20,size:40,source:20,shipping_address_line1:300,shipping_address_line2:100,shipping_city:100,shipping_state:50,shipping_zip:10},["conditions_answered"],["height_feet","height_inches","weight_lbs","goal_weight_lbs"],{medical_conditions:[30,100]});
  }
  function medical(value) {
    var out = sanitize(value,{allergies_text:3000,gastroparesis:10,kidney_disease:10,diabetic_retinopathy:10,prior_weight_loss_surgery:10,weight_loss_surgery_type:500,weight_loss_surgery_when:500,pregnancy_plans:10,contraception:1000,optional_notes:5000,signature_typed_name:100,care_selection:30},["medications_none","allergies_none","consent_telehealth","consent_compounded","consent_terms_privacy","contact_information_agreement","sms_opt_in","hrt_acknowledged","electronic_signature_agreement","ackGeneral","wConsent","generalConsentSigned","telehealthConsentSigned","privacyPracticesAcknowledged","medicationPolicyAcknowledged"],[],{hormone_conditions:[30,30],consent_documents:[5,30]});
    if (!out) return null;
    if (Array.isArray(value.current_medications) && value.current_medications.length <= 6) {
      out.current_medications = value.current_medications.filter(object).map(function (med) { return sanitize(med,{name:300,dosage:300,directions:1000},[],[],{}); });
    }
    if (object(value.flagged_details)) out.flagged_details = sanitize(value.flagged_details,{conditions:5000,surgery:5000,glp1:5000},[],[],{});
    return out;
  }
  function clean(value) {
    if (!object(value) || value.version !== 1 || ["phase1","medical"].indexOf(value.mode) < 0 || !integer(value.draft_version) || typeof value.unsaved !== "boolean" || typeof value.demo !== "boolean") return null;
    var screens = value.mode === "medical" ? P2 : P1;
    if (screens.indexOf(value.screen) < 0 || typeof value.order_id !== "string" || !/^[A-Za-z0-9_-]{0,100}$/.test(value.order_id) || (value.mode === "medical" && !value.order_id)) return null;
    var p = phase1(value.phase1), m = medical(value.medical);
    if (!p || !m) return null;
    return {version:1,demo:value.demo,mode:value.mode,order_id:value.order_id,draft_version:value.draft_version,screen:value.screen,phase1:p,medical:m,unsaved:value.unsaved};
  }
  function clear() { try { window.sessionStorage.removeItem(KEY); return true; } catch (_) { return false; } }
  function read() {
    try { var raw=window.sessionStorage.getItem(KEY); if(raw===null)return null; if(raw.length>MAX){clear();return null;}var value=clean(JSON.parse(raw));if(!value)clear();return value; } catch (_) { clear(); return null; }
  }
  function write(value) {
    try { var checked=clean(value);if(!checked)return false;var raw=JSON.stringify(checked);if(raw.length>MAX)return false;window.sessionStorage.setItem(KEY,raw);return window.sessionStorage.getItem(KEY)===raw; } catch (_) { return false; }
  }
  Object.defineProperty(window,"MmdRedesignGlp1Session",{value:Object.freeze({read:read,write:write,clear:clear,sanitizePhase1:phase1,sanitizeMedical:medical}),writable:false});
})(window);
