/* First-party paid-order gate. The Meta SDK runs only in an empty opaque frame. */
(function (window, document) {
  "use strict";
  if (window.MmdTirzepatideLpPaidMeta) return;
  var params = new URLSearchParams(window.location.search);
  var debug = params.getAll("meta_debug").length === 1 && params.get("meta_debug") === "1";
  var excluded = params.has("meta_debug") || ["prefill", "demo", "preview", "test", "is_test", "admin", "qa", "hjtest", "test_event_code"].some(function (key) { return params.has(key); }) || /^(demo|test|preview|admin|qa|sandbox)$/i.test(params.get("mode") || "");
  var eligible = window.__mmdTirzPaidMetaEligible === true && !excluded && !debug && window.location.protocol === "https:" && ["medmethoddirect.com", "www.medmethoddirect.com"].indexOf(window.location.hostname) >= 0;
  var UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
  var ORDER_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
  var attempted = new Set();
  var frame, ready = false, pendingId = null;
  function own(value, key) { try { return value && typeof value === "object" ? Object.getOwnPropertyDescriptor(value, key).value : undefined; } catch (_) { return undefined; } }
  function clean() { return !window.location.search && !window.location.hash; }
  function mask(node) { node.setAttribute("data-hj-suppress", ""); node.setAttribute("data-cs-mask", ""); }
  function log(text) { if (debug && window.console && typeof window.console.info === "function") window.console.info(text); }
  function sendPending() {
    if (ready && pendingId && frame && clean()) {
      var id = pendingId; pendingId = null;
      // No SDK or PageView in Sandbox/other steps: base activation follows the durable Live claim.
      frame.contentWindow.postMessage({ type: "mmd_paid_meta_base" }, "*");
      frame.contentWindow.postMessage({ type: "mmd_paid_meta_lead", eventId: id }, "*");
    }
  }
  function boot() {
    if (debug) { log("[Meta paid Lead debug] base PageView suppressed; log-only mode."); return; }
    if (!eligible || !clean() || window.fbq || document.getElementById("mmd-paid-meta-frame")) return;
    frame = document.createElement("iframe");
    frame.id = "mmd-paid-meta-frame"; frame.title = "Measurement"; frame.hidden = true;
    frame.setAttribute("aria-hidden", "true"); frame.setAttribute("sandbox", "allow-scripts");
    frame.setAttribute("referrerpolicy", "no-referrer"); mask(frame);
    frame.src = "/mmd-measurement";
    window.addEventListener("message", function onReady(event) {
      if (ready || event.source !== frame.contentWindow || event.origin !== "null" || !event.data || Object.keys(event.data).length !== 1 || event.data.type !== "mmd_paid_meta_ready" || !clean()) return;
      ready = true; window.removeEventListener("message", onReady);
      sendPending();
    });
    document.body.appendChild(frame);
  }
  async function confirmed(receipt, claim) {
    try {
      var order = own(receipt, "internalOrderUUID");
      var sandbox = own(receipt, "mode") === "sandbox" && own(receipt, "is_test") === true;
      var simulated = own(receipt, "simulated") === true && own(receipt, "payment_verified") === false && own(receipt, "captureId") === null;
      var native = own(receipt, "provider") === "netvalve" && typeof own(receipt, "captureId") === "string" && /^[1-9]\d{0,63}$/.test(own(receipt, "captureId"));
      var live = own(receipt, "mode") === "live" && own(receipt, "is_test") === false && native && !simulated && own(receipt, "payment_verified") !== false;
      if (own(receipt, "status") !== "COMPLETED" || typeof order !== "string" || !ORDER_UUID.test(order) || !clean() ||
          (!debug && (!eligible || !live)) || (debug && !(live || (sandbox && (native || simulated)))) || attempted.has(order)) return false;
      attempted.add(order); // Synchronous per-document claim before any await.
      if (debug) {
        var digest = await window.crypto.subtle.digest("SHA-256", new TextEncoder().encode("mmd-paid-meta-debug-v1:" + order));
        var key = "mmd_paid_meta_debug_v1:" + Array.from(new Uint8Array(digest)).map(function (b) { return b.toString(16).padStart(2, "0"); }).join("");
        if (window.localStorage.getItem(key) !== null) return false;
        var debugId = window.crypto.randomUUID();
        if (!UUID.test(debugId) || debugId === order) return false;
        window.localStorage.setItem(key, debugId);
        log("[Meta paid Lead debug] " + JSON.stringify({ event: "Lead", eventID: debugId, parameters: {}, confirmation: simulated ? "simulated" : "server-confirmed", sent: false }));
        return true; // Debug NEVER calls claim, creates an SDK frame, or sends anything to Meta.
      }
      if (typeof claim !== "function" || !frame) return false;
      var result = await claim();
      var eventId = own(result, "eventId");
      if (own(result, "eligible") !== true || Object.keys(result).length !== 2 || typeof eventId !== "string" || !UUID.test(eventId) || eventId === order || !clean()) return false;
      var done = "mmd_paid_meta_done_v1:" + eventId;
      if (window.localStorage.getItem(done) !== null) return false;
      window.localStorage.setItem(done, "1"); // Extra browser guard; durable server claim covers cleared storage and other tabs.
      pendingId = eventId; sendPending();
      return true;
    } catch (_) { return false; } // Never affect payment or patient navigation, and never log receipts.
  }
  Object.defineProperty(window, "MmdTirzepatideLpPaidMeta", { value: Object.freeze({ confirmed: confirmed }), configurable: false, writable: false });
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot, { once: true }); else boot();
})(window, document);
