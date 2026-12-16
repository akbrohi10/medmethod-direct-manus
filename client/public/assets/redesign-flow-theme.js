/* Load synchronously in the head, before rendering; call refresh() on SPA route changes.
 * No navigation hooks, listeners, timers, referrer inference, or patient data.
 * mapInlineColors() is an explicit bounded enhancement after a modal/render update.
 * Its variable fallbacks retain authored pink when the root flag is removed.
 */
(function (window, document) {
  "use strict";

  var ATTRIBUTE = "data-mmd-redesign-theme";
  var KEY = "mmd:redesign-theme:v1";
  var TTL = 30 * 60 * 1000;
  var MAX_DATE = 8640000000000000;
  var MAX_INLINE_NODES = 1500;
  var entry = null;
  var known = Object.create(null);
  [
    "/redesign/", "/redesign/404", "/redesign/accessibility", "/redesign/care-team",
    "/redesign/faq", "/redesign/hipaa-notice", "/redesign/hormone-therapy",
    "/redesign/liraglutide", "/redesign/menopause", "/redesign/organizations",
    "/redesign/pricing", "/redesign/primary-care", "/redesign/privacy-policy",
    "/redesign/semaglutide-drops", "/redesign/semaglutide", "/redesign/shipping-policy",
    "/redesign/subscription-policy", "/redesign/terms", "/redesign/tirzepatide-drops",
    "/redesign/tirzepatide", "/redesign/urgent-care", "/redesign/weight-loss"
  ].forEach(function (path) { known[path] = true; });

  // Deliberately exact and case-sensitive: do not widen to route prefixes.
  var downstream = Object.create(null);
  [
    "/care-team-booking", "/care-team-booking-confirmed", "/thank-you", "/thanks-payment",
    "/dr-aldeek-booking", "/intake", "/intake/", "/intake/thank-you", "/intake/thank-you/",
    "/Tirzepatide-LP", "/resume", "/thank-you2", "/thank-you-video", "/thanks-payment-wl2",
    "/weight-loss-intake", "/weight-loss-intake/", "/confirmation", "/confirmation/"
  ].forEach(function (path) { downstream[path] = true; });

  function knownEntry(path) {
    if (path === "/redesign" || path === "/redesign/index" || path === "/redesign/index/") return "/redesign/";
    if (typeof path !== "string") return null;
    if (known[path] === true) return path;
    var canonical = path.length > 10 && path.charAt(path.length - 1) === "/" && path.charAt(path.length - 2) !== "/" ? path.slice(0, -1) : path;
    return known[canonical] === true ? canonical : null;
  }

  function clearStored() {
    try { window.sessionStorage.removeItem(KEY); } catch (_) { /* Fail closed downstream. */ }
  }

  function readStored(now) {
    try {
      var raw = window.sessionStorage.getItem(KEY);
      if (!raw) return null;
      // Only a small theme marker is accepted, never arbitrary session contents.
      if (raw.length > 256) { clearStored(); return null; }
      var value = JSON.parse(raw);
      if (!value || Array.isArray(value) || Object.keys(value).length !== 3 ||
          value.version !== 1 || typeof value.entry !== "string" || known[value.entry] !== true ||
          !Number.isSafeInteger(value.expiresAt) || value.expiresAt <= now ||
          value.expiresAt > MAX_DATE || value.expiresAt - now > TTL) {
        clearStored(); return null;
      }
      return value.entry;
    } catch (_) { clearStored(); return null; }
  }

  function isActive() {
    return document.documentElement.getAttribute(ATTRIBUTE) === "green";
  }

  // Only the inspected brand/error colors are mapped. Neutral grays, white,
  // transparency, dimensions, priorities, images and provider logos stay intact.
  var colors = {
    e8339e: "232, 51, 158", "7a1e7e": "122, 30, 126", e2388e: "226, 56, 142",
    d51b75: "213, 27, 117", cf1475: "207, 20, 117", b72f74: "183, 47, 116",
    d85b9b: "216, 91, 155", f0abcf: "240, 171, 207", fdf2f8: "253, 242, 248",
    fff7fb: "255, 247, 251", fff8fb: "255, 248, 251", f0dce5: "240, 220, 229",
    efc9df: "239, 201, 223", ebc8d9: "235, 200, 217", ead5df: "234, 213, 223",
    d9a2bd: "217, 162, 189", c7afc8: "199, 175, 200", "35152f": "53, 21, 47",
    ef4444: "239, 68, 68", f87171: "248, 113, 113", b42318: "180, 35, 24",
    "5b264d": "91, 38, 77", dd2d84: "221, 45, 132", b0187c: "176, 24, 124", "8f2a64": "143, 42, 100"
  };
  var soft = /^(f0abcf|fdf2f8|fff7fb|fff8fb|f0dce5|efc9df|ebc8d9|ead5df|d9a2bd|c7afc8)$/;
  var properties = [
    "color", "background-color", "background-image", "border-color", "border-top-color",
    "border-right-color", "border-bottom-color", "border-left-color", "outline-color",
    "box-shadow", "text-shadow", "text-decoration-color", "accent-color", "-webkit-text-fill-color"
  ];

  function token(hex, property) {
    if (hex === "35152f") return "navy";
    if (soft.test(hex) && (property === "background-color" || property === "background-image")) return "mint";
    if (hex === "7a1e7e" && property === "background-image") return "deep";
    if (property.indexOf("border") === 0 || property === "outline-color" || property === "accent-color") return "teal";
    return "dark";
  }

  function mapValue(value, property) {
    if (!value || value.indexOf("--mmd-redesign-") !== -1 || /url\s*\(/i.test(value)) return value;
    var mapped = value.replace(/#([a-f\d]{8}|[a-f\d]{6})(?![a-f\d])/gi, function (original, digits) {
      var hex = digits.slice(0, 6).toLowerCase();
      if (!Object.prototype.hasOwnProperty.call(colors, hex)) return original;
      if (digits.length === 8) {
        var alpha = parseInt(digits.slice(6), 16) / 255;
        return "rgba(var(--mmd-redesign-rgb-" + (alpha < 0.65 ? "teal" : "dark") + ", " + colors[hex] + "), " + alpha + ")";
      }
      return "var(--mmd-redesign-" + token(hex, property) + ", " + original + ")";
    });
    return mapped.replace(/rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)(?:\s*,\s*([\d.]+))?\s*\)/gi,
      function (original, r, g, b, alpha) {
        var hex = [r, g, b].map(function (part) { return ("0" + Number(part).toString(16)).slice(-2); }).join("");
        if (!Object.prototype.hasOwnProperty.call(colors, hex)) return original;
        if (alpha !== undefined && Number(alpha) < 1) {
          return "rgba(var(--mmd-redesign-rgb-" + (Number(alpha) < 0.65 ? "teal" : "dark") + ", " + colors[hex] + "), " + alpha + ")";
        }
        return "var(--mmd-redesign-" + token(hex, property) + ", " + original + ")";
      });
  }

  function mapInlineColors() {
    if (!isActive() || typeof document.querySelectorAll !== "function") return 0;
    var changed = 0;
    var nodes = document.querySelectorAll('[style]');
    for (var i = 0; i < nodes.length && i < MAX_INLINE_NODES; i++) {
      var node = nodes[i];
      if (!node.style || (node.closest && node.closest("svg, img, picture, video, iframe, canvas, object, embed, [data-mmd-preserve-colors]"))) continue;
      properties.forEach(function (property) {
        var value = node.style.getPropertyValue(property);
        var next = mapValue(value, property);
        if (next !== value) {
          node.style.setProperty(property, next, node.style.getPropertyPriority(property));
          changed++;
        }
      });
    }
    return changed;
  }

  function refresh() {
    var path = window.location.pathname; // Never inspect or change any other location field.
    var now = Date.now();
    var validClock = Number.isSafeInteger(now) && now >= 0 && now <= MAX_DATE - TTL;
    var origin = knownEntry(path);
    var deposit = path === "/redesign/_deposit" || path === "/redesign/_deposit/";
    var active = false;
    entry = null;
    if (origin) {
      active = true;
      entry = origin;
      if (validClock) {
        try { window.sessionStorage.setItem(KEY, JSON.stringify({ version: 1, entry: origin, expiresAt: now + TTL })); }
        catch (_) { clearStored(); }
      } else clearStored();
    } else if (deposit) {
      active = true;
      entry = validClock ? readStored(now) : null;
      if (!validClock) clearStored();
      // This direct route is green but never fabricates/replaces a known entry.
    } else if (downstream[path] === true) {
      entry = validClock ? readStored(now) : null;
      active = entry !== null;
      if (!validClock) clearStored();
    } else clearStored();
    if (active) document.documentElement.setAttribute(ATTRIBUTE, "green");
    else document.documentElement.removeAttribute(ATTRIBUTE);
    if (active) mapInlineColors();
    return active;
  }

  var api = { version: 1, refresh: refresh, isActive: isActive, mapInlineColors: mapInlineColors,
    getState: function () { return Object.freeze({ isActive: isActive(), entry: isActive() ? entry : null }); } };
  Object.defineProperties(api, {
    active: { enumerable: true, get: isActive },
    entry: { enumerable: true, get: function () { return isActive() ? entry : null; } }
  });
  window.MmdRedesignTheme = Object.freeze(api);
  refresh();
})(window, document);
