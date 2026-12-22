/* Draft-only shared GLP-1 intake context. No requests, storage, analytics or provider SDKs.
 * The route must inject window.MmdRedesignGlp1Catalog before this script.
 * URL metadata is read once, validated, then scrubbed before the funnel runs.
 */
(function (window, document) {
  "use strict";
  var IDS = ["tirzepatide", "tirzepatide-drops", "semaglutide", "semaglutide-drops", "liraglutide"];
  // Owner-approved draft charges; the injected catalog remains the source of display data.
  // Reject a missing/extra/incorrect variant instead of displaying or charging a fallback.
  var EXPECTED = {
    "tirzepatide": { ingredient: "tirzepatide", variants: { "monthly|": 14900, "quarter|": 29900 } },
    "tirzepatide-drops": { ingredient: "tirzepatide", variants: { "monthly|10ml": 14900, "monthly|15ml": 19900 } },
    "semaglutide": { ingredient: "semaglutide", variants: { "monthly|": 12900, "quarter|": 34900 } },
    "semaglutide-drops": { ingredient: "semaglutide", variants: { "monthly|15ml": 11900 } },
    "liraglutide": { ingredient: "liraglutide", variants: { "monthly|5ml": 11500, "quarter|5ml": 34500, "monthly|10ml": 17000, "quarter|10ml": 51000 } }
  };
  var catalog = null, selection = null, error = "", demoRequested = false, resumeToken = null;
  function fail(message) { throw new Error(message); }
  function text(value) { return typeof value === "string" && value.trim().length > 0; }
  function clone(value) { return JSON.parse(JSON.stringify(value)); }
  function normalizePlan(value) {
    if (value === "monthly" || value === "1-month") return "monthly";
    if (value === "quarter" || value === "3-month") return "quarter";
    fail("The selected plan is not supported. Please open a valid medication link.");
  }
  function validateCatalog(raw) {
    if (!raw || typeof raw !== "object" || Array.isArray(raw) || Object.keys(raw).length !== IDS.length ||
        Object.keys(raw).some(function (key) { return IDS.indexOf(key) < 0; })) fail("Medication catalog unavailable or unverified. Checkout is disabled.");
    var checked = {};
    IDS.forEach(function (id) {
      var item = raw[id], expected = EXPECTED[id], seen = {};
      if (!item || item.id !== id || !text(item.name) || !text(item.ingredient) ||
          item.ingredient.toLowerCase() !== expected.ingredient || !text(item.form) ||
          typeof item.defaultSize !== "string" || !Array.isArray(item.variants)) fail("Medication catalog unavailable or unverified. Checkout is disabled.");
      var oral = id.indexOf("-drops") > -1;
      if (!/compounded/i.test(item.name) || item.name.toLowerCase().indexOf(expected.ingredient) < 0 ||
          (oral ? !/drop/i.test(item.form) : !/inject/i.test(item.form))) fail("Medication identity could not be verified. Checkout is disabled.");
      item.variants.forEach(function (variant) {
        if (!variant || ["monthly", "quarter"].indexOf(variant.plan) < 0 || typeof variant.size !== "string") fail("Medication variants could not be verified. Checkout is disabled.");
        var key = variant.plan + "|" + variant.size;
        if (seen[key] || !Object.prototype.hasOwnProperty.call(expected.variants, key) ||
            !Number.isSafeInteger(variant.priceCents) || variant.priceCents !== expected.variants[key] ||
            variant.queryPlan !== (variant.plan === "monthly" ? "1-month" : "3-month") || !text(variant.label)) fail("Medication prices could not be verified. Checkout is disabled.");
        seen[key] = true;
      });
      if (Object.keys(seen).length !== Object.keys(expected.variants).length || !seen["monthly|" + item.defaultSize]) fail("Medication variants could not be verified. Checkout is disabled.");
      checked[id] = clone(item);
      checked[id].schedule = text(item.schedule) ? item.schedule : "as prescribed";
    });
    return checked;
  }
  function resolve(drug, plan, size) {
    if (!catalog || IDS.indexOf(drug) < 0) fail("The selected medication is not supported. Please open a valid medication link.");
    var product = catalog[drug];
    plan = normalizePlan(plan);
    if (typeof size !== "string") fail("The selected size is not supported. Please open a valid medication link.");
    var variant = product.variants.find(function (v) { return v.plan === plan && v.size === size; });
    if (!variant) fail("That medication, supply and size combination is not available. Please open a valid medication link.");
    return { drug: drug, plan: plan, size: size };
  }
  try {
    var params = new URLSearchParams(window.location.search), seen = {};
    params.forEach(function (_, key) {
      if (seen[key] || ["drug", "plan", "size", "prefill", "resume"].indexOf(key) < 0) fail("This intake link contains invalid or duplicate metadata. Checkout is disabled.");
      seen[key] = true;
    });
    if (params.has("resume")) {
      if (Object.keys(seen).length !== 1 || !/^[A-Za-z0-9_-]{43}$/.test(params.get("resume"))) fail("This medical-file resume link is invalid. Please contact the Care Team.");
      resumeToken = params.get("resume");
    }
    if (params.has("prefill") && params.get("prefill") !== "demo") fail("This review link is not supported. Checkout is disabled.");
    demoRequested = params.get("prefill") === "demo";
    catalog = validateCatalog(window.MmdRedesignGlp1Catalog);
    var drug = params.has("drug") ? params.get("drug") : "tirzepatide";
    if (IDS.indexOf(drug) < 0) fail("The selected medication is not supported. Please open a valid medication link.");
    selection = resolve(drug, params.has("plan") ? params.get("plan") : "monthly", params.has("size") ? params.get("size") : catalog[drug].defaultSize);
  } catch (issue) { error = issue.message || "Medication selection unavailable. Checkout is disabled."; selection = null; }
  // Do not retain patient query values or fragments, even on an invalid link.
  try { window.history.replaceState(null, "", "/redesign/intake"); }
  catch (_) { error = "The intake link could not be cleared safely. Checkout is disabled."; selection = null; }
  function getSelection() { return selection ? clone(selection) : null; }
  function product() { return selection ? clone(catalog[selection.drug]) : null; }
  function variant() {
    if (!selection) return null;
    return clone(catalog[selection.drug].variants.find(function (v) { return v.plan === selection.plan && v.size === selection.size; }));
  }
  function setSelection(next) {
    if (error || !selection) fail(error || "Medication selection unavailable. Checkout is disabled.");
    var drug = next.drug === undefined ? selection.drug : next.drug;
    if (IDS.indexOf(drug) < 0) fail("Please select one of the five available medications.");
    var changed = drug !== selection.drug;
    var plan = next.plan === undefined ? (changed ? "monthly" : selection.plan) : next.plan;
    var size = next.size === undefined ? (changed ? catalog[drug].defaultSize : selection.size) : next.size;
    selection = resolve(drug, plan, size);
    return getSelection();
  }
  function plans() {
    var result = {};
    if (selection) catalog[selection.drug].variants.forEach(function (v) {
      if (v.size === selection.size) result[v.plan] = { name: catalog[selection.drug].name + " · " + v.label + (v.size && v.label.indexOf(formatSize(v.size)) < 0 ? " · " + formatSize(v.size) : ""), price: v.priceCents / 100 };
    });
    return result;
  }
  function formatSize(size) { return size ? size.replace("ml", " mL") : ""; }
  function description() {
    var item = product(), chosen = variant();
    return item && chosen ? item.name + " · " + item.form + " · " + item.schedule +
      (chosen.size && chosen.label.indexOf(formatSize(chosen.size)) < 0 ? " · " + formatSize(chosen.size) : "") + " · " + chosen.label + " · $" + (chosen.priceCents / 100).toFixed(2) + " + shipping" : "Medication selection unavailable";
  }
  function validateQuote(quote, plan, state) {
    if (!selection || !quote || typeof quote.served !== "boolean") fail("Shipping quote could not be verified. Checkout is disabled.");
    if (!quote.served) return quote;
    var selectedVariant = catalog[selection.drug].variants.find(function (v) { return v.plan === plan && v.size === selection.size; });
    if (!selectedVariant || quote.medication_cents !== selectedVariant.priceCents || quote.state !== state ||
        (quote.plan !== undefined && quote.plan !== plan) || (quote.drug !== undefined && quote.drug !== selection.drug) ||
        (quote.size !== undefined && quote.size !== selection.size)) fail("The quote does not match your selected medication. Checkout is disabled.");
    var shipping = Number(quote.shipping_fee), total = Number(quote.total);
    if (!Number.isFinite(shipping) || shipping < 0 || !Number.isFinite(total) ||
        Math.round(total * 100) !== selectedVariant.priceCents + Math.round(shipping * 100)) fail("The quoted total could not be verified. Checkout is disabled.");
    return quote;
  }
  Object.defineProperty(window, "MmdRedesignGlp1Context", { value: Object.freeze({
    valid: !error, error: error, demoRequested: demoRequested, resumeToken: resumeToken, ids: Object.freeze(IDS.slice()),
    getSelection: getSelection, setSelection: setSelection, getProduct: product, getVariant: variant,
    getPlans: plans, describe: description, formatSize: formatSize, validateQuote: validateQuote,
    getProducts: function () { return catalog ? IDS.map(function (id) { return clone(catalog[id]); }) : []; }
  }), writable: false });
})(window, document);
