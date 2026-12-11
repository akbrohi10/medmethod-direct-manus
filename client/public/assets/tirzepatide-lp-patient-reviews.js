/* Public testimonials only. No intake state, analytics, storage or provider calls. */
(function (root) {
  "use strict";
  var NS = "http://www.w3.org/2000/svg";
  function text(value, max) { return typeof value === "string" && value.trim().length > 0 && value.length <= max; }
  function imageSource(value) {
    if (typeof value !== "string" || value.length > 2048) return null;
    if (/^\/api\/intake\/assets\/tirz-patient-[a-z0-9_-]+\.webp$/.test(value)) return value;
    return null;
  }
  function validReview(review) {
    return !!review && text(review.id, 80) && /^[a-z0-9-]+$/.test(review.id) && text(review.name, 80) &&
      Number.isSafeInteger(review.age) && review.age >= 18 && review.age <= 120 &&
      Number.isSafeInteger(review.lossLbs) && review.lossLbs > 0 && review.lossLbs < 1000 &&
      Number.isSafeInteger(review.months) && review.months > 0 && review.months <= 120 &&
      text(review.quote, 3000) && text(review.program, 120) && review.stars === 5 &&
      review.verified === true && review.permission === true &&
      imageSource(review.before && review.before.src) && imageSource(review.after && review.after.src) &&
      [review.before, review.after].every(function (photo) {
        return Number.isSafeInteger(photo.width) && Number.isSafeInteger(photo.height) &&
          photo.width > 0 && photo.height > 0 && photo.width * 5 === photo.height * 4;
      });
  }
  function mount(doc, config) {
    var section = doc.getElementById("lpPatientReviews"), grid = doc.getElementById("lpPatientReviewGrid");
    if (!section || !grid) return 0;
    section.hidden = true; grid.replaceChildren();
    var seen = Object.create(null);
    var reviews = config && Array.isArray(config.reviews) ? config.reviews.slice(0, 100).filter(function (review) {
      if (!validReview(review) || seen[review.id]) return false;
      seen[review.id] = true; return true;
    }) : [];
    grid.classList.toggle("pr-grid-two", reviews.length === 2);
    if (!reviews.length) return 0;
    function mask(node) { node.setAttribute("data-hj-suppress", ""); node.setAttribute("data-cs-mask", ""); return node; }
    function node(tag, cls, value) {
      var element = mask(doc.createElement(tag));
      if (cls) element.className = cls;
      if (value !== undefined) element.textContent = value;
      return element;
    }
    function stars() { var element = node("span", "pr-stars", "★★★★★"); element.setAttribute("role", "img"); element.setAttribute("aria-label", "5 out of 5 stars"); return element; }
    function verified() {
      var label = node("span", "pr-verified"); var svg = mask(doc.createElementNS(NS, "svg"));
      svg.setAttribute("viewBox", "0 0 16 16"); svg.setAttribute("aria-hidden", "true");
      var badge = mask(doc.createElementNS(NS, "path"));
      badge.setAttribute("d", "M8 0l2 2.2 3-.3.4 3 2.4 1.8-1.4 2.6 1 2.9-2.9.8L11 16l-3-1.3L5 16l-1.4-2.9-2.9-.8 1-2.9L.4 6.8 2.7 5l.3-3 3 .3z"); badge.setAttribute("fill", "#0E7C7B");
      var check = mask(doc.createElementNS(NS, "path")); check.setAttribute("d", "M5 8.2l2 2 4-4");
      check.setAttribute("stroke", "#fff"); check.setAttribute("stroke-width", "1.6"); check.setAttribute("fill", "none");
      svg.append(badge, check); label.append(svg, node("span", "", "Verified patient")); return label;
    }
    reviews.forEach(function (review) {
      var card = node("article", "pr-card"); card.setAttribute("aria-label", "Patient review from " + review.name);
      var photos = node("div", "pr-ba");
      ["before", "after"].forEach(function (kind) {
        var photo = review[kind], figure = node("figure"), image = node("img");
        image.alt = review.name + " — " + kind; image.loading = "lazy"; image.decoding = "async";
        image.width = photo.width; image.height = photo.height; image.src = imageSource(photo.src);
        figure.append(image, node("figcaption", kind === "after" ? "pr-after" : "", kind === "after" ? "After" : "Before")); photos.append(figure);
      });
      var result = node("div", "pr-result"); result.append(node("b", "", "−" + review.lossLbs), node("span", "", "lbs"), node("i", "", "in " + review.months + " months")); photos.append(result);
      var body = node("div", "pr-body"), top = node("div", "pr-top"); top.append(stars(), verified());
      var quote = node("blockquote", "pr-quote", review.quote);
      var who = node("div", "pr-who"), avatar = node("div", "pr-avatar", review.name.charAt(0)); avatar.setAttribute("aria-hidden", "true");
      var attribution = node("div"); attribution.append(node("b", "", review.name), node("span", "", "Age " + review.age)); who.append(avatar, attribution);
      body.append(top, quote, who, node("span", "pr-tag", review.program)); card.append(photos, body); grid.append(card);
    });
    section.hidden = false; return reviews.length;
  }
  root.MmdTirzepatideLpPatientReviews = Object.freeze({ validReview: validReview, imageSource: imageSource, mount: mount });
  if (root.document) {
    if (root.MmdTirzepatideLpPatientReviewsReady) {
      root.MmdTirzepatideLpPatientReviewsReady.then(function (config) { mount(root.document, config); });
    } else mount(root.document, root.MmdTirzepatideLpPatientReviewsConfig);
  }
})(typeof window !== "undefined" ? window : globalThis);
