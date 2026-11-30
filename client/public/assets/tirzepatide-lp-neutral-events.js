/* Tirzepatide LP only. Owner-confirmed property: 6736717.
 * CAPTURE AND HOTJAR FORWARDING ARE OFF pending owner recording review.
 * No loader, tracker queue, identify, user attributes, storage, or data-layer writes.
 * Events are local browser notifications for QA, not analytics transmissions.
 * A query parameter or existing tracker cannot enable this helper's forwarding.
 */
(function (window) {
  "use strict";
  if (window.MmdTirzepatideLpNeutralEvents) return;
  var names = ["lp_viewed", "screen_plan", "screen_checkout", "screen_consents", "screen_signature", "screen_next_steps",
    "lp_cta_clicked", "form_started", "form_back", "form_validation_error", "plan_selected", "payment_started",
    "payment_success", "payment_failed", "form_submitted", "lp_state_unserved"];
  for (var n = 1; n <= 24; n++) names.push("screen_step_" + String(n).padStart(2, "0"));
  var screens = ["q-goal", "q-sex", "q-preg", "q-bmi", "q-goalweight", "q-conditions", "q-surgery", "q-glp1",
    "q-state", "q-name", "q-email", "q-phone", "q-dob", "q-medchoice", "p2-intro", "p2-meds", "p2-allergies",
    "p2-gastro", "p2-kidney", "p2-eye", "p2-wlsurgery", "p2-pregplan", "p2-details", "p2-more"];
  var special = {"v-plan": "screen_plan", "v-checkout": "screen_checkout", "p2-consents": "screen_consents",
    "p2-sign": "screen_signature", "v-confirm": "screen_next_steps"};
  var lastScreen = null;
  function emit(name) {
    if (arguments.length !== 1 || typeof name !== "string" || names.indexOf(name) === -1) return false;
    try {
      window.dispatchEvent(new window.CustomEvent("mmd-tirzepatide-neutral-event", {detail: Object.freeze({event: name})}));
    } catch (_) { /* Analytics diagnostics must never block care or payment. */ }
    // Intentionally no hj/Contentsquare call, even if a tracker already exists.
    return false;
  }
  function screen(id) {
    if (arguments.length !== 1 || typeof id !== "string") return false;
    var i = screens.indexOf(id);
    var name = Object.prototype.hasOwnProperty.call(special, id) ? special[id] : i < 0 ? null : "screen_step_" + String(i + 1).padStart(2, "0");
    if (!name || name === lastScreen) return false;
    lastScreen = name;
    return emit(name);
  }
  Object.defineProperty(window, "MmdTirzepatideLpNeutralEvents", {value: Object.freeze({emit: emit, screen: screen,
    status: function () { return Object.freeze({siteId: 6736717, recording: false, forwarding: false}); }}), writable: false, configurable: false});
})(window);
