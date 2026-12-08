/* Bootstrap only. Edit the single adjacent patient-reviews-config.json to swap reviews/photos.
 * Loads only public owner-approved review content; never patient intake data.
 */
(function (root) {
  "use strict";
  root.MmdTirzepatideLpPatientReviewsReady = root.fetch("/assets/tirzepatide-lp-patient-reviews-config.json?v=df63c8fd", { credentials: "omit" })
    .then(function (response) { if (!response.ok) throw new Error("Public reviews unavailable"); return response.json(); })
    .then(function (config) {
      if (!config || !Array.isArray(config.reviews)) throw new Error("Invalid public review config");
      config.reviews.forEach(function (review) { if (review.before) Object.freeze(review.before); if (review.after) Object.freeze(review.after); Object.freeze(review); });
      Object.freeze(config.reviews); Object.freeze(config);
      root.MmdTirzepatideLpPatientReviewsConfig = config; return config;
    }).catch(function () { return null; });
})(typeof window !== "undefined" ? window : globalThis);
