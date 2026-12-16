/* Draft-only supplement to the unchanged uploaded landing serializer. No tracking or submissions. */
(function () {
  "use strict";
  var drugs = ["tirzepatide", "tirzepatide-drops", "semaglutide", "semaglutide-drops", "liraglutide"];
  if (drugs.indexOf(window.MMD_DRUG) === -1) return;
  function update() {
    var selected = document.querySelector('[data-plan][aria-checked="true"]');
    var plan = selected && selected.getAttribute("data-plan") || "1-month";
    var size = selected && selected.getAttribute("data-size") || "";
    if (!size && window.MMD_DRUG === "semaglutide-drops") size = "15ml";
    if (!size && window.MMD_DRUG === "tirzepatide-drops") size = "10ml";
    if (!size && window.MMD_DRUG === "liraglutide") size = "5ml";
    var href = "/redesign/intake?plan=" + encodeURIComponent(plan) + "&drug=" + encodeURIComponent(window.MMD_DRUG);
    if (size) href += "&size=" + encodeURIComponent(size);
    document.querySelectorAll("a").forEach(function (link) {
      if (!/^(?:See If You Qualify|Get Started)(?:\s|→|$)/i.test((link.textContent || "").trim())) return;
      link.setAttribute("href", href);
      link.setAttribute("data-plan-selected", plan);
      link.setAttribute("data-mmd-redesign-glp1-cta", "");
    });
  }
  update();
  document.addEventListener("click", update, true);
  document.addEventListener("click", update);
  document.addEventListener("change", update);
  document.addEventListener("DOMContentLoaded", update);
})();
