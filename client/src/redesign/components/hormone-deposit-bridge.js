(function () {
  "use strict";
  if (location.pathname !== "/redesign/hormone-therapy" && location.pathname !== "/redesign/menopause") return;
  var layer = null, frame = null, trigger = null, previousOverflow = "";
  function close() {
    if (!layer) return;
    layer.remove(); layer = null; frame = null;
    document.body.style.overflow = previousOverflow;
    if (trigger) trigger.focus();
  }
  document.addEventListener("click", function (event) {
    var link = event.target.closest && event.target.closest('a[data-mmd-redesign-deposit="approved"]');
    if (!link) return;
    event.preventDefault(); event.stopImmediatePropagation();
    if (layer) return;
    trigger = link;
    previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    layer = document.createElement("div");
    layer.setAttribute("data-mmd-redesign-deposit-layer", "");
    layer.setAttribute("role", "dialog");
    layer.setAttribute("aria-modal", "true");
    layer.setAttribute("aria-label", "Book your visit — $50 deposit");
    layer.setAttribute("data-hj-suppress", ""); layer.setAttribute("data-cs-mask", "");
    layer.style.cssText = "position:fixed;inset:0;z-index:2147483000;width:100%;height:100%;";
    frame = document.createElement("iframe");
    frame.title = "Existing MedMethod Direct $50 deposit form";
    frame.setAttribute("allow", "payment");
    frame.referrerPolicy = "no-referrer";
    frame.setAttribute("data-hj-suppress", ""); frame.setAttribute("data-cs-mask", "");
    frame.style.cssText = "display:block;border:0;width:100%;height:100%;background:transparent;";
    frame.src = "/redesign/_deposit";
    frame.addEventListener("load", function () {
      // Only hand off destinations already used by the unchanged payment flow.
      // Do not turn arbitrary frame navigation into a parent redirect.
      try {
        var destination = new URL(frame.contentWindow.location.href);
        if (destination.origin === location.origin && (destination.pathname === "/thank-you" || destination.pathname === "/thanks-payment")) {
          location.assign(destination.pathname + destination.search + destination.hash);
        }
      } catch (_) { /* Secure hosted fields may use a cross-origin document. */ }
    });
    layer.appendChild(frame); document.body.appendChild(layer);
    frame.focus();
  }, true);
  window.addEventListener("message", function (event) {
    if (!frame || event.origin !== location.origin || event.source !== frame.contentWindow) return;
    if (event.data && event.data.type === "mmd-redesign-deposit-close") close();
    else if (event.data && event.data.type === "mmd-redesign-deposit-care-call") location.assign("/care-team-booking");
  });
})();
