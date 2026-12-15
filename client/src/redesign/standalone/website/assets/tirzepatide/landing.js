
      (function () {
        // Local QA notifications only: recording/Hotjar forwarding remain OFF.

        // Accordions: standalone toggles + single-open groups.
        function setOpen(acc, open) {
          acc.classList.toggle("open", open);
          var btn = acc.querySelector(".acc-btn");
          if (btn) btn.setAttribute("aria-expanded", open ? "true" : "false");
        }
        document.querySelectorAll("[data-acc]").forEach(function (acc) {
          var btn = acc.querySelector(".acc-btn");
          if (!btn) return;
          btn.addEventListener("click", function () {
            var willOpen = !acc.classList.contains("open");
            var group = acc.closest("[data-acc-group]");
            if (group && willOpen) {
              group.querySelectorAll("[data-acc].open").forEach(function (other) {
                if (other !== acc) setOpen(other, false);
              });
            }
            setOpen(acc, willOpen);
            syncStepper();
          });
        });

        // Stepper dots follow the open step.
        var dots = document.querySelectorAll(".step-dot[data-dot]");
        function syncStepper() {
          if (!dots.length) return;
          var steps = document.querySelectorAll('[data-acc-group="steps"] [data-acc]');
          steps.forEach(function (acc, i) {
            var dot = document.querySelector('.step-dot[data-dot="' + i + '"]');
            if (dot) dot.classList.toggle("active", acc.classList.contains("open"));
          });
        }

        // Plan selector (radiogroup).
        var plans = document.querySelectorAll("[data-plan]");
        plans.forEach(function (plan) {
          plan.addEventListener("click", function () {
            plans.forEach(function (p) {
              p.classList.remove("selected");
              p.setAttribute("aria-checked", "false");
            });
            plan.classList.add("selected");
            plan.setAttribute("aria-checked", "true");

          });
        });
      })();
    
(function () {
  "use strict";
  var config = window.MMD_LANDING_CONFIG || {};
  var destination = config.ctaUrl || "#assessment";
  // Every CTA carries the selected plan to checkout, e.g. ...?plan=1-month or ...?plan=3-month
  function selectedPlan() {
    var sel = document.querySelector('[data-plan][aria-checked="true"]');
    return (sel && sel.getAttribute("data-plan")) || "1-month";
  }
  function selectedSize() {
    var sel = document.querySelector('[data-plan][aria-checked="true"]');
    var all = document.querySelectorAll("[data-plan][data-size]");
    // Only pass a size when the page offers more than one bottle size
    return (sel && all.length > 1 && sel.getAttribute("data-size")) || "";
  }
  function withPlan(url, plan) {
    var hash = "", i = url.indexOf("#");
    if (i > -1) { hash = url.slice(i); url = url.slice(0, i); }
    url = url.replace(/([?&])plan=[^&]*(&|$)/, "$1").replace(/[?&]$/, "");
    url = url.replace(/([?&])drug=[^&]*(&|$)/, "$1").replace(/[?&]$/, "");
    url = url.replace(/([?&])size=[^&]*(&|$)/, "$1").replace(/[?&]$/, "");
    var q = "plan=" + encodeURIComponent(plan) + (window.MMD_DRUG ? "&drug=" + encodeURIComponent(window.MMD_DRUG) : "");
    var size = selectedSize();
    if (size) q += "&size=" + encodeURIComponent(size);
    return url + (url.indexOf("?") > -1 ? "&" : "?") + q + hash;
  }
  var links = document.querySelectorAll(".hero-cta, .mid-cta .btn, .how .btn, .final .btn");
  function update() {
    var href = withPlan(destination, selectedPlan());
    links.forEach(function (link) { link.setAttribute("href", href); link.setAttribute("data-plan-selected", selectedPlan()); });
  }
  update();
  document.querySelectorAll("[data-plan]").forEach(function (p) { p.addEventListener("click", function () { setTimeout(update, 0); }); });
})();
