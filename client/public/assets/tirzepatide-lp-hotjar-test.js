/* Controlled Tirzepatide QA only. Normal visitors and ordinary demos remain OFF.
 * Authorization is verified by the server over the existing private tRPC client.
 * No capability, patient data or event properties are passed to Hotjar.
 */
(function (window, document) {
  "use strict";
  if (window.MmdTirzepatideLpHotjarTest) return;
  var authorized = false, ready = false, started = false, deadline = 0, phase = "off";
  var migratedPageReady = false;
  var timer = null, readyTimer = null, startTimer = null, startDeadline = 0, observer = null, queue = [];
  var allowed = ["lp_viewed", "screen_plan", "screen_checkout", "screen_consents", "screen_signature", "screen_next_steps",
    "lp_cta_clicked", "form_started", "form_back", "form_validation_error", "plan_selected", "payment_started", "payment_success",
    "payment_failed", "form_submitted", "lp_state_unserved"];
  for (var i = 1; i <= 24; i++) allowed.push("screen_step_" + String(i).padStart(2, "0"));
  var query = window.MmdTirzepatideLpGetHotjarTestInfo;
  Object.defineProperty(window, "MmdTirzepatideLpHotjarTest", {value: Object.freeze({status: function () {
    return Object.freeze({authorized: authorized, recordingRequested: started, state: phase, siteId: 6736717});
  }}), writable: false, configurable: false});
  if (typeof query !== "function") return;
  function active() { return authorized && deadline > Date.now(); }
  function stop() {
    authorized = false; phase = "ended";
    if (observer) observer.disconnect();
    if (timer) window.clearTimeout(timer);
    if (readyTimer) window.clearTimeout(readyTimer);
    if (startTimer) window.clearTimeout(startTimer);
    // A new standalone document has no tracker. Nothing survives as an enable flag.
    window.location.replace("/Tirzepatide-LP?prefill=demo");
  }
  function trackerReady() {
    // One-app activates hj.q before collection is ready: wait for its pageview too.
    return typeof window.hj === "function" && (window.hj.scriptLoaded === true ||
      (migratedPageReady && Array.isArray(window.hj.q) && window.hj.q.push !== Array.prototype.push));
  }
  function send(name) {
    if (!active() || !started || typeof window.hj !== "function") return;
    if (!trackerReady()) { if (queue.length < 100) queue.push(name); return; }
    try { window.hj("event", name); } catch (_) { /* No raw diagnostics. */ }
  }
  function waitForTracker(attempt) {
    if (!active()) return;
    if (trackerReady()) {
      phase = "recording";
      var pending = queue; queue = []; pending.forEach(send); return;
    }
    if (attempt < 600) readyTimer = window.setTimeout(function () { waitForTracker(attempt + 1); }, 100);
    else phase = "load_failed";
  }
  function neutral(event) {
    var detail = event.detail, descriptor;
    if (!detail || typeof detail !== "object" || Reflect.ownKeys(detail).length !== 1) return;
    descriptor = Object.getOwnPropertyDescriptor(detail, "event");
    var name = descriptor && descriptor.value;
    if (typeof name !== "string" || allowed.indexOf(name) === -1) return;
    if (started) send(name); else if (queue.length < 100) queue.push(name);
  }
  function lockDummyText() {
    // Fixed option/checkbox/state choices remain interactive for masking review.
    // All free text, names, contact, measurements, signature and dates are read-only.
    document.querySelectorAll("#funnel input,#funnel textarea").forEach(function (element) {
      if (["checkbox", "radio", "button", "submit"].indexOf(element.type) === -1) {
        element.readOnly = true;
        element.setAttribute("data-hj-suppress", ""); element.setAttribute("data-cs-mask", "");
      }
    });
  }
  function value(id) { var element = document.getElementById(id); return element ? element.value : ""; }
  function refuse(state) {
    phase = state; authorized = false; queue = [];
    if (startTimer) window.clearTimeout(startTimer);
    startTimer = null;
  }
  function waitForDemo() {
    phase = "waiting_for_demo";
    if (!startTimer) startTimer = window.setTimeout(function () {
      startTimer = null; start();
    }, Math.max(1, Math.min(100, startDeadline - Date.now(), deadline - Date.now())));
  }
  function start() {
    if (started || !authorized) return;
    if (!active()) { refuse("refused"); return; }
    if (Date.now() >= startDeadline) { refuse("readiness_timeout"); return; }
    if (!ready) { waitForDemo(); return; }
    var funnel = document.getElementById("funnel");
    if (funnel && (!funnel.hasAttribute("data-cs-mask") || !funnel.hasAttribute("data-hj-suppress"))) {
      refuse("refused"); return;
    }
    // Refuse to adopt a pre-existing unknown tracker or duplicate the property loader.
    if (window.hj || window._uxa || document.querySelector('script[src*="hotjar.com/"],script[src*="contentsquare.net/"],script[src*="/uxa/"]')) {
      refuse("refused"); return;
    }
    // The ready notification can precede URL scrubbing or completion of prefilling.
    // Retry these transient conditions; never load a tracker before every gate passes.
    if (!funnel || window.location.search || window.location.hash || value("fFirst") !== "Demo" ||
      value("fLast") !== "Patient" || value("fEmail") !== "demo.patient@example.com" || value("sigName") !== "Demo Patient") {
      waitForDemo(); return;
    }
    if (startTimer) window.clearTimeout(startTimer);
    startTimer = null;
    lockDummyText();
    document.addEventListener("beforeinput", function (event) {
      if (active() && event.target && event.target.closest && event.target.closest("#funnel")) event.preventDefault();
    }, true);
    observer = new window.MutationObserver(lockDummyText);
    observer.observe(document.getElementById("funnel"), {childList: true, subtree: true});
    document.querySelectorAll("#demoFunnelBanner,#demoLandingBanner").forEach(function (banner) {
      banner.textContent = "DEMO DATA — SANDBOX · HOTJAR QA TEST · Dummy data only";
    });
    var notice = document.createElement("div"); notice.className = "demo-note";
    notice.textContent = "Dummy masking test only. ";
    notice.style.cssText = "padding:8px 12px;font-size:13px;line-height:1.5";
    var end = document.createElement("button"); end.type = "button"; end.textContent = "End Hotjar test"; end.addEventListener("click", stop);
    end.style.cssText = "border:0;border-radius:6px;background:#003B3E;color:white;padding:6px 10px;font:inherit;cursor:pointer";
    notice.appendChild(end); document.getElementById("demoFunnelBanner").parentNode.appendChild(notice);
    // The migrated vendor itself attempts identify(null, {replay_link: ...}).
    // Permanently reject that and every non-event call in this QA document, while
    // preserving SDK function properties/queue when it replaces its own API.
    var guardedHj;
    function guardHj(fn) {
      return typeof fn === "function" ? new Proxy(fn, {apply: function (target, receiver, args) {
        if (!active() || args.length !== 2 || args[0] !== "event" || typeof args[1] !== "string" ||
          (args[1] !== "qa_masking_test" && allowed.indexOf(args[1]) === -1)) return;
        return Reflect.apply(target, receiver, args);
      }}) : undefined;
    }
    guardedHj = guardHj(function () { (window.hj.q = window.hj.q || []).push(Array.prototype.slice.call(arguments)); });
    Object.defineProperty(window, "hj", {enumerable: true, configurable: false,
      get: function () { return guardedHj; }, set: function (fn) { guardedHj = guardHj(fn); }});
    window.hj.q = [];
    window._hjSettings = {hjid: 6736717, hjsv: 6};
    // Local readiness callback only: ignore its context and never duplicate events.
    window._uxa = [["afterPageView", function () {
      if (active() && started) migratedPageReady = true;
    }]];
    var script = document.createElement("script"); script.id = "mmd-tirz-hotjar-qa-loader";
    script.async = true; script.src = "https://static.hotjar.com/c/hotjar-6736717.js?sv=6";
    script.addEventListener("error", function () { if (active()) phase = "load_failed"; });
    script.addEventListener("load", function () { if (active() && phase !== "recording") phase = "loader_loaded"; });
    started = true; phase = "recording_requested";
    queue.unshift("qa_masking_test");
    document.head.appendChild(script);
    timer = window.setTimeout(stop, Math.max(1, deadline - Date.now()));
    waitForTracker(0);
  }
  window.addEventListener("mmd-tirzepatide-neutral-event", neutral);
  window.addEventListener("mmd-tirzepatide-demo-ready", function () { ready = true; start(); });
  Promise.resolve().then(query).then(function (info) {
    if (!info) { queue = []; window.removeEventListener("mmd-tirzepatide-neutral-event", neutral); return; }
    var now = Date.now(), maxDuration = 30 * 60 * 1000, clockSkew = 5 * 60 * 1000;
    if (info.enabled !== true || info.site_id !== 6736717 || info.mode !== "sandbox" || info.checkout !== "simulated" ||
      !Number.isSafeInteger(info.expires_at) || info.expires_at <= now || info.expires_at > now + maxDuration + clockSkew) {
      phase = "refused"; return;
    }
    // Server timestamps allow clock skew, never extra recording time on this device.
    deadline = Math.min(info.expires_at, now + maxDuration); startDeadline = now + 10000;
    authorized = true; phase = "authorized"; start();
  }).catch(function () { queue = []; phase = "refused"; });
})(window, document);
