/* Public-content component only: no analytics, network calls, intake state, payment or storage. */
(function (root) {
  "use strict";
  function text(value, max) { return typeof value === "string" && value.trim().length > 0 && value.length <= max; }
  function safeUrl(value) {
    if (typeof value !== "string" || value.length > 2048) return null;
    try { var url = new URL(value); return url.protocol === "https:" && !url.username && !url.password ? url.href : null; }
    catch (_) { return null; }
  }
  function validReview(review) {
    if (!review || typeof review !== "object" || review.verified !== true || review.approved !== true) return false;
    if (!text(review.firstName, 60) || !/^[A-Za-zÀ-ÖØ-öø-ÿ][A-Za-zÀ-ÖØ-öø-ÿ' -]*$/.test(review.firstName)) return false;
    if (typeof review.lastInitial !== "string" || !/^[A-Za-zÀ-ÖØ-öø-ÿ]$/.test(review.lastInitial)) return false;
    if (!text(review.text, 2000) || !text(review.source, 120) || !safeUrl(review.sourceUrl)) return false;
    if (typeof review.date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(review.date)) return false;
    var date = new Date(review.date + "T00:00:00Z");
    if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== review.date || date.getTime() > Date.now()) return false;
    // Conservative: any digit or numeric/weight/transformation claim keeps the entry out of the display.
    var claim = /\d|[%★⭐]|\b(?:before|after|pounds?|lbs?|kilograms?|kgs?|stones?|ounces?|waist|dress size|pant size|weight loss|weight-loss|transformation|transformed|skinny|slimmer|shed|dropped|lost weight)\b|\b(?:lost|lose|losing|down)\b[\s\S]{0,45}\b(?:one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|hundred|half)\b/i;
    return !claim.test(review.text) && !/[★⭐]/.test(review.source);
  }
  function validReviews(config) {
    if (!config || !Array.isArray(config.reviews)) return [];
    var seen = Object.create(null);
    return config.reviews.slice(0, 100).filter(function (review) {
      if (!validReview(review)) return false;
      var key = review.firstName.trim().toLowerCase() + "|" + review.lastInitial.toLowerCase() + "|" + review.text.trim().toLowerCase();
      if (seen[key]) return false;
      seen[key] = true; return true;
    });
  }
  function mount(doc, config) {
    var section = doc.getElementById("lpReviews"), track = doc.getElementById("lpReviewTrack");
    var reviews = validReviews(config);
    if (section && track) {
      section.hidden = true;
      track.replaceChildren();
      if (reviews.length >= 3) {
        reviews.forEach(function (review) {
          var item = doc.createElement("article"); item.className = "lp-review";
          var quote = doc.createElement("blockquote"); quote.textContent = review.text;
          var name = doc.createElement("cite"); name.textContent = review.firstName.trim() + " " + review.lastInitial.toUpperCase() + ".";
          var date = doc.createElement("time"); date.dateTime = review.date; date.textContent = review.date;
          var source = doc.createElement("a"); source.className = "lp-review-source"; source.textContent = review.source;
          source.href = safeUrl(review.sourceUrl); source.target = "_blank"; source.rel = "noopener noreferrer";
          item.append(quote, name, date, source); track.appendChild(item);
        });
        var previous = doc.getElementById("lpReviewPrevious"), next = doc.getElementById("lpReviewNext"), status = doc.getElementById("lpReviewStatus");
        var index = 0;
        function update(move) {
          previous.disabled = index === 0; next.disabled = index === reviews.length - 1;
          status.textContent = "Review " + (index + 1) + " of " + reviews.length;
          if (move) track.scrollTo({ left: track.children[index].offsetLeft - track.children[0].offsetLeft, behavior: root.matchMedia && root.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
        }
        previous.onclick = function () { index = Math.max(0, index - 1); update(true); };
        next.onclick = function () { index = Math.min(reviews.length - 1, index + 1); update(true); };
        track.onscroll = function () { var width = track.clientWidth + 18; index = Math.max(0, Math.min(reviews.length - 1, Math.round(track.scrollLeft / width))); update(false); };
        section.hidden = false; update(false);
      }
    }
    var google = doc.getElementById("lpGoogleReviews"), googleUrl = config && safeUrl(config.googleReviewsUrl);
    if (google) {
      google.hidden = true; google.removeAttribute("href");
      if (googleUrl) {
        var host = new URL(googleUrl).hostname;
        if (host === "google.com" || host.endsWith(".google.com") || host === "g.page" || host === "maps.app.goo.gl") {
          google.href = googleUrl; google.target = "_blank"; google.rel = "noopener noreferrer"; google.hidden = false;
        }
      }
    }
    return reviews.length >= 3 ? reviews.length : 0;
  }
  root.MmdTirzepatideLpReviews = Object.freeze({ validReview: validReview, validReviews: validReviews, mount: mount });
  if (root.document) mount(root.document, root.MmdTirzepatideLpReviewsConfig);
})(typeof window !== "undefined" ? window : globalThis);
