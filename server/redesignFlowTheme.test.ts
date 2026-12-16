import { describe, expect, it, vi } from "vitest";
import { readFileSync, readdirSync } from "node:fs";
import vm from "node:vm";
import postcss from "postcss";

const script = readFileSync(new URL("../client/public/assets/redesign-flow-theme.js", import.meta.url), "utf8");
const css = readFileSync(new URL("../client/public/assets/redesign-flow-theme.css", import.meta.url), "utf8");
const KEY = "mmd:redesign-theme:v1";
const ATTR = "data-mmd-redesign-theme";
const TTL = 30 * 60 * 1000;
const NOW = 1_800_000_000_000;
const ROOT = 'html[data-mmd-redesign-theme="green"]';
const routes = readdirSync(new URL("../client/src/redesign/standalone/website/", import.meta.url))
  .filter(file => file.endsWith(".html"))
  .map(file => file === "index.html" ? "/redesign/" : `/redesign/${file.slice(0, -5)}`);
const downstream = [
  "/care-team-booking", "/care-team-booking-confirmed", "/thank-you", "/thanks-payment",
  "/dr-aldeek-booking", "/intake", "/intake/", "/intake/thank-you", "/intake/thank-you/",
  "/Tirzepatide-LP", "/resume", "/thank-you2", "/thank-you-video", "/thanks-payment-wl2",
  "/weight-loss-intake", "/weight-loss-intake/", "/confirmation", "/confirmation/",
];
function receipt(overrides: Record<string, unknown> = {}) {
  return JSON.stringify({ version: 1, entry: "/redesign/menopause", expiresAt: NOW + TTL, ...overrides });
}
function inlineNode(initial: Record<string, string>, protectedNode = false) {
  const values = new Map(Object.entries(initial));
  const priorities = new Map(Object.keys(initial).map(key => [key, "important"]));
  const style = {
    getPropertyValue: (property: string) => values.get(property) ?? "",
    getPropertyPriority: (property: string) => priorities.get(property) ?? "",
    setProperty: vi.fn((property: string, value: string, priority: string) => {
      values.set(property, value); priorities.set(property, priority);
    }),
  };
  return { style, values, priorities, closest: vi.fn(() => protectedNode ? {} : null) };
}
function browser(options: {
  pathname?: string; session?: Map<string, string>; now?: number; failStorage?: boolean;
  failGet?: boolean; failSet?: boolean; nodes?: ReturnType<typeof inlineNode>[];
} = {}) {
  const session = options.session ?? new Map<string, string>();
  const attrs = new Map<string, string>();
  const denied = vi.fn(() => { throw Error("forbidden side effect or location access"); });
  const location: any = { pathname: options.pathname ?? "/redesign/menopause" };
  for (const key of ["search", "hash", "href", "origin"]) {
    Object.defineProperty(location, key, { get: denied, set: denied });
  }
  const storage = {
    getItem: vi.fn((key: string) => {
      if (options.failStorage || options.failGet) throw Error("storage blocked");
      return session.get(key) ?? null;
    }),
    setItem: vi.fn((key: string, value: string) => {
      if (options.failStorage || options.failSet) throw Error("storage blocked");
      session.set(key, value);
    }),
    removeItem: vi.fn((key: string) => {
      if (options.failStorage) throw Error("storage blocked");
      session.delete(key);
    }),
  };
  const document: any = {
    documentElement: {
      getAttribute: (key: string) => attrs.get(key) ?? null,
      setAttribute: (key: string, value: string) => attrs.set(key, value),
      removeAttribute: (key: string) => attrs.delete(key),
    },
    querySelectorAll: vi.fn(() => options.nodes ?? []),
    addEventListener: denied, dispatchEvent: denied, createElement: denied,
  };
  Object.defineProperty(document, "referrer", { get: denied });
  const window: any = {
    location, sessionStorage: storage, fetch: denied, XMLHttpRequest: denied,
    navigator: { sendBeacon: denied }, addEventListener: denied, dispatchEvent: denied,
    setTimeout: denied, setInterval: denied, requestAnimationFrame: denied,
    history: { pushState: denied, replaceState: denied },
    dataLayer: { push: denied }, fbq: denied, postMessage: denied,
  };
  Object.defineProperty(window, "localStorage", { get: denied });
  vm.runInNewContext(script, {
    window, document, Date: { now: () => options.now ?? NOW },
    URL: denied, URLSearchParams: denied, MutationObserver: denied, fetch: denied,
  });
  return { api: window.MmdRedesignTheme, window, document, attrs, location, storage, session, denied };
}
function seed(raw = receipt()) { return new Map([[KEY, raw], ["existing-flow-storage", "unchanged"]]); }

function contrast(a: string, b: string) {
  function luminance(hex: string) {
    const rgb = hex.replace("#", "").match(/../g)!.map(channel => parseInt(channel, 16) / 255)
      .map(channel => channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4);
    return 0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2];
  }
  const x = luminance(a), y = luminance(b);
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}

// Split only selector-list commas, not those in :is(), attribute values, etc.
function selectors(value: string) {
  let depth = 0, quote = "", start = 0;
  const result: string[] = [];
  for (let i = 0; i < value.length; i++) {
    const char = value[i];
    if (quote) { if (char === quote && value[i - 1] !== "\\") quote = ""; continue; }
    if (char === '"' || char === "'") quote = char;
    else if (char === "(" || char === "[") depth++;
    else if (char === ")" || char === "]") depth--;
    else if (char === "," && depth === 0) { result.push(value.slice(start, i).trim()); start = i + 1; }
  }
  result.push(value.slice(start).trim());
  return result;
}

describe("redesign color-only theme marker (actual synchronous asset)", () => {
  it("matches the complete 22 supplied draft paths", () => { expect(routes).toHaveLength(22); });
  it.each(routes)("marks %s synchronously and stores only a canonical 30-minute receipt", pathname => {
    const b = browser({ pathname, session: seed() });
    expect(b.attrs.get(ATTR)).toBe("green");
    expect(b.api.isActive()).toBe(true);
    expect(b.api.active).toBe(true);
    expect(b.api.entry).toBe(pathname);
    expect(JSON.parse(b.session.get(KEY)!)).toEqual({ version: 1, entry: pathname, expiresAt: NOW + TTL });
    expect(b.session.get("existing-flow-storage")).toBe("unchanged");
    expect(b.denied).not.toHaveBeenCalled();
  });
  it.each(["/redesign", "/redesign/", "/redesign/index", "/redesign/index/", "/redesign/menopause/"])("accepts only defined bare/trailing aliases: %s", pathname => {
    const b = browser({ pathname });
    expect(b.api.entry).toBe(pathname.includes("menopause") ? "/redesign/menopause" : "/redesign/");
  });
  it.each(["/redesign/_deposit", "/redesign/_deposit/"])("makes direct deposit %s green without fabricating storage", pathname => {
    const b = browser({ pathname });
    expect(b.api.isActive()).toBe(true); expect(b.api.entry).toBeNull();
    expect(b.session.has(KEY)).toBe(false); expect(b.storage.setItem).not.toHaveBeenCalled();
    const session = seed(); const before = session.get(KEY);
    const linked = browser({ pathname, session });
    expect(linked.api.entry).toBe("/redesign/menopause"); expect(session.get(KEY)).toBe(before);
    expect(linked.storage.setItem).not.toHaveBeenCalled();
  });
  it.each(downstream)("keeps %s green only after a known unexpired entry", pathname => {
    const direct = browser({ pathname }); expect(direct.api.isActive()).toBe(false);
    const linked = browser({ pathname, session: seed() });
    expect(linked.api.isActive()).toBe(true); expect(linked.api.entry).toBe("/redesign/menopause");
    expect(linked.storage.setItem).not.toHaveBeenCalled();
  });
  it("refresh follows the exact flag chain without extending downstream expiry", () => {
    const b = browser(); const raw = b.session.get(KEY);
    for (const pathname of ["/redesign/_deposit", "/care-team-booking", "/care-team-booking-confirmed", "/intake/", "/confirmation/"]) {
      b.location.pathname = pathname;
      expect(b.api.refresh()).toBe(true); expect(b.session.get(KEY)).toBe(raw);
      expect(b.api.getState()).toEqual({ isActive: true, entry: "/redesign/menopause" });
    }
    b.location.pathname = "/"; expect(b.api.refresh()).toBe(false);
    expect(b.attrs.has(ATTR)).toBe(false); expect(b.session.has(KEY)).toBe(false); expect(b.api.entry).toBeNull();
    b.location.pathname = "/thank-you"; expect(b.api.refresh()).toBe(false);
    b.location.pathname = "/redesign/weight-loss"; expect(b.api.refresh()).toBe(true);
    expect(b.api.entry).toBe("/redesign/weight-loss");
  });
  it.each([
    "/", "/masterclass", "/masterclass2", "/privacy-policy", "/lp/hrt3", "/redesign-other",
    "/redesign/unknown", "/redesign/menopause/more", "/redesign/menopause.html", "/redesign//",
    "/redesign/menopause//", "/REDESIGN/menopause", "/redesign/%6denopause", "/redesign/_deposit/more",
    "/thank-you/", "/thank-you-video-97", "/thank-you-video-4799", "/care-team-booking/",
    "/care-team-booking-extra", "/intake/unrelated", "/resume/", "/tirzepatide-lp", "/confirmation/more",
  ])("resets non-allowlisted live/unknown path %s instead of inheriting the session", pathname => {
    const b = browser({ pathname, session: seed() });
    expect(b.api.isActive()).toBe(false); expect(b.attrs.size).toBe(0); expect(b.session.has(KEY)).toBe(false);
    expect(b.api.entry).toBeNull(); expect(b.session.get("existing-flow-storage")).toBe("unchanged");
  });
  it.each([
    "null", "[]", "{}", "not-json", receipt({ version: 2 }), receipt({ version: "1" }),
    receipt({ entry: "/redesign/_deposit" }), receipt({ entry: "/masterclass" }), receipt({ entry: "/redesign/unknown" }),
    receipt({ entry: "/redesign/menopause/" }), receipt({ entry: "/redesign/menopause?private=1" }),
    receipt({ expiresAt: NOW }), receipt({ expiresAt: NOW - 1 }), receipt({ expiresAt: NOW + TTL + 1 }),
    receipt({ expiresAt: String(NOW + TTL) }), receipt({ expiresAt: NOW + 0.5 }),
    receipt({ expiresAt: 1e30 }), receipt({ expiresAt: null }), receipt({ email: "must-not-be-carried" }),
    "x".repeat(257),
  ])("rejects malformed, expired, overlong, future-capped, or nonminimal marker %s", raw => {
    const b = browser({ pathname: "/thank-you", session: seed(raw) });
    expect(b.api.isActive()).toBe(false); expect(b.session.has(KEY)).toBe(false); expect(b.api.entry).toBeNull();
  });
  it("expires during an SPA refresh, not just at first load", () => {
    const b = browser({ pathname: "/thank-you", session: seed() });
    b.session.set(KEY, receipt({ expiresAt: NOW }));
    expect(b.api.refresh()).toBe(false); expect(b.attrs.has(ATTR)).toBe(false);
  });
  it.each([NaN, Infinity, -1, 1e30, NOW + 0.5])("fails closed downstream with invalid clock %s", now => {
    const b = browser({ pathname: "/thank-you", session: seed(), now }); expect(b.api.isActive()).toBe(false);
    const draft = browser({ now }); expect(draft.api.isActive()).toBe(true); expect(draft.session.has(KEY)).toBe(false);
  });
  it.each(["/redesign/menopause", "/redesign/_deposit"])("retains explicit redesign %s on total storage failure", pathname => {
    const b = browser({ pathname, failStorage: true }); expect(b.api.isActive()).toBe(true);
    b.location.pathname = "/thank-you"; expect(b.api.refresh()).toBe(false); expect(b.api.entry).toBeNull();
  });
  it.each(downstream)("fails default pink for storage failure on %s", pathname => {
    const b = browser({ pathname, session: seed(), failGet: true }); expect(b.api.isActive()).toBe(false);
  });
  it("clears a previous entry if writing a new draft marker fails", () => {
    const b = browser({ session: seed(), failSet: true }); expect(b.api.isActive()).toBe(true);
    expect(b.session.has(KEY)).toBe(false);
    b.location.pathname = "/thank-you"; expect(b.api.refresh()).toBe(false);
  });
  it("does not trust a manually injected active attribute for an entry", () => {
    const b = browser({ pathname: "/thank-you" }); b.attrs.set(ATTR, "green");
    expect(b.api.entry).toBeNull(); expect(b.api.refresh()).toBe(false); expect(b.attrs.has(ATTR)).toBe(false);
  });
  it("never reads URL/query/hash/referrer or uses events, analytics, network, timers, local storage, or provider messaging", () => {
    const b = browser();
    for (const pathname of ["/redesign/_deposit", ...downstream, "/masterclass"]) {
      b.location.pathname = pathname; b.api.refresh(); b.api.getState();
    }
    expect(b.denied).not.toHaveBeenCalled();
    expect(Object.isFrozen(b.api)).toBe(true);
    expect(Object.isFrozen(b.api.getState())).toBe(true);
    expect(script).not.toMatch(/MutationObserver|addEventListener|dispatchEvent|fetch\(|sendBeacon|dataLayer|postMessage|localStorage|URLSearchParams|\.referrer|\.search|\.hash|\.href/);
    const touches = [...b.storage.getItem.mock.calls, ...b.storage.setItem.mock.calls, ...b.storage.removeItem.mock.calls];
    expect(touches.every(call => call[0] === KEY)).toBe(true);
  });
});

describe("explicit bounded inline color mapper", () => {
  it("maps only inspected colors and properties with original-color fallbacks, preserving alpha and priorities", () => {
    const node = inlineNode({
      color: "#E8339E", "background-image": "linear-gradient(135deg, #E8339E 0%, #7A1E7E 100%)",
      "border-color": "rgb(232, 51, 158)", "box-shadow": "0 8px 24px rgba(232,51,158,0.3)",
      "background-color": "#f0abcf", "outline-color": "#ef4444", width: "100%", opacity: "0.5",
    });
    const b = browser({ nodes: [node] });
    expect(node.values.get("color")).toBe("var(--mmd-redesign-dark, #E8339E)");
    expect(node.values.get("background-image")).toBe("linear-gradient(135deg, var(--mmd-redesign-dark, #E8339E) 0%, var(--mmd-redesign-deep, #7A1E7E) 100%)");
    expect(node.values.get("border-color")).toBe("var(--mmd-redesign-teal, rgb(232, 51, 158))");
    expect(node.values.get("box-shadow")).toBe("0 8px 24px rgba(var(--mmd-redesign-rgb-teal, 232, 51, 158), 0.3)");
    expect(node.values.get("background-color")).toBe("var(--mmd-redesign-mint, #f0abcf)");
    expect(node.values.get("width")).toBe("100%"); expect(node.values.get("opacity")).toBe("0.5");
    expect([...node.priorities.values()].every(value => value === "important")).toBe(true);
    expect(b.api.mapInlineColors()).toBe(0); // Idempotent: no nested variables.
    b.location.pathname = "/"; b.api.refresh();
    expect(b.attrs.has(ATTR)).toBe(false); expect(b.api.mapInlineColors()).toBe(0);
    expect(node.values.get("color")).toContain(", #E8339E)"); // No global green mutation to restore.
  });
  it("maps browser-serialized RGB errors and hex8 bands, but leaves neutral grays and transparent loader segments unchanged", () => {
    const node = inlineNode({
      color: "rgb(248, 113, 113)", "background-image": "linear-gradient(135deg, #E8339E12, #7A1E7E22)",
      "border-color": "#E8339E", "border-top-color": "transparent", "text-shadow": "0 1px #374151",
    });
    const neutral = inlineNode({ color: "#9ca3af", "background-color": "rgb(255, 255, 255)", "border-color": "#e5e7eb" });
    browser({ nodes: [node, neutral] });
    expect(node.values.get("color")).toContain("--mmd-redesign-dark");
    expect(node.values.get("background-image")).toContain("--mmd-redesign-rgb-teal");
    expect(node.values.get("background-image")).toContain("122, 30, 126");
    expect(node.values.get("border-top-color")).toBe("transparent");
    expect(node.values.get("text-shadow")).toBe("0 1px #374151");
    expect(neutral.style.setProperty).not.toHaveBeenCalled();
  });
  it("does not touch media, SVG/provider logos, protected nodes, or backgrounds with image URLs", () => {
    const protectedNode = inlineNode({ color: "#E8339E", "background-color": "#7A1E7E" }, true);
    const photo = inlineNode({ "background-image": 'linear-gradient(#E8339E, #7A1E7E), url("photo.jpg")' });
    browser({ nodes: [protectedNode, photo] });
    expect(protectedNode.style.setProperty).not.toHaveBeenCalled(); expect(photo.style.setProperty).not.toHaveBeenCalled();
    expect(protectedNode.closest).toHaveBeenCalledWith(expect.stringContaining("iframe"));
  });
  it("never mutates inline styles on live paths and bounds each explicit scan", () => {
    const untouched = inlineNode({ color: "#E8339E" });
    const live = browser({ pathname: "/", nodes: [untouched] });
    expect(live.api.mapInlineColors()).toBe(0); expect(live.document.querySelectorAll).not.toHaveBeenCalled();
    const nodes = Array.from({ length: 1502 }, () => inlineNode({ color: "#E8339E" }));
    browser({ nodes });
    expect(nodes[1499].style.setProperty).toHaveBeenCalledTimes(1);
    expect(nodes[1500].style.setProperty).not.toHaveBeenCalled(); expect(nodes[1501].style.setProperty).not.toHaveBeenCalled();
  });
  it("can explicitly recolor newly rendered modal styles without observers or scheduling", () => {
    const nodes: ReturnType<typeof inlineNode>[] = [];
    const b = browser({ nodes }); const node = inlineNode({ color: "#7A1E7E" }); nodes.push(node);
    expect(b.api.mapInlineColors()).toBe(1); expect(node.values.get("color")).toContain("--mmd-redesign-dark");
    expect(b.denied).not.toHaveBeenCalled();
  });
  it("preserves horizontal lines and vertical wash directions, stops and white endpoints", () => {
    const line = inlineNode({ "background-image": "linear-gradient(90deg, #E8339E, #7A1E7E)" });
    const wash = inlineNode({ "background-image": "linear-gradient(to bottom, #FDF2F8 0%, #FFFFFF 520px)" });
    browser({ nodes: [line, wash] });
    expect(line.values.get("background-image")).toBe("linear-gradient(90deg, var(--mmd-redesign-dark, #E8339E), var(--mmd-redesign-deep, #7A1E7E))");
    expect(wash.values.get("background-image")).toBe("linear-gradient(to bottom, var(--mmd-redesign-mint, #FDF2F8) 0%, #FFFFFF 520px)");
  });
});

describe("root-scoped color-only stylesheet contract", () => {
  const ast = postcss.parse(css);
  it("gates every individual selector by the exact green root attribute", () => {
    ast.walkRules(rule => { for (const selector of selectors(rule.selector)) expect(selector.startsWith(ROOT), selector).toBe(true); });
    expect(css).not.toContain(":root");
  });
  it("has only color/gradient/border-color/shadow-color/accent/text-decoration properties and color custom variables", () => {
    const allowed = new Set(["color", "background-color", "background-image", "border-color", "border-top-color", "border-bottom-color", "outline-color", "accent-color", "text-decoration-color", "-webkit-text-fill-color"]);
    ast.walkDecls(declaration => {
      expect(declaration.prop.startsWith("--") || allowed.has(declaration.prop), declaration.toString()).toBe(true);
      expect(declaration.value).not.toMatch(/url\s*\(/i);
    });
    expect(css).not.toMatch(/@font-face|@import|@keyframes|\b(?:filter|opacity|font|padding|margin|display|content|transform|animation|transition)\s*:/i);
  });
  it("defines the exact palette and protects clipped text/media, dynamic focus, and loading states", () => {
    for (const color of ["#003B3E", "#002E31", "#008F83", "#00756B", "#E8F3EC", "#F7F3EB", "#06263B"]) expect(css).toContain(color);
    expect(css).toContain("background-image: linear-gradient(135deg, #003B3E 0%, #002E31 100%) !important");
    expect(css).toContain(".care-team-gradient-text { color: transparent !important;");
    expect(css).toContain(":not([style*=\"url(\" i])");
    expect(css).toContain("border-top-color: transparent !important");
    expect(css).toContain("outline-color: #00756B !important");
    expect(css).toContain("[aria-invalid=\"true\"]");
    expect(css).toContain("--color-brand-pink: #003B3E");
    expect(css).toContain("--tw-ring-color: #00756B");
  });
  it("protects mapped gradient syntax, exact exit tokens and translucent spinner segments", () => {
    expect(css).toContain(':not([style*="--mmd-redesign-"])');
    for (const token of ["border-[#ead5df]", "border-[#b72f74]", "hover:bg-[#fff8fb]", "decoration-[#d9a2bd]", "hover:text-[#d51b75]", "shadow-[0_8px_18px_rgba(122,30,126,0.08)]"]) expect(css).toContain(token);
    expect(css).toContain("--tw-shadow-color: rgb(0 59 62 / 0.08) !important");
    expect(css).toContain("border-color: rgba(0, 117, 107, 0.2) !important");
    expect(css).toContain("border-top-color: #00756B !important");
    expect(css).toContain(".animate-spin.border-t-transparent");
    expect(css).toContain('html[data-mmd-redesign-theme="green"] [class~="text-[#5c4755]"]');
    expect(css).toContain("background-image: linear-gradient(to right, #003B3E, #002E31) !important");
  });
  it("passes AA white-on-enabled-CTA contrast across both dark gradient endpoints", () => {
    expect(contrast("#FFFFFF", "#003B3E")).toBeGreaterThanOrEqual(4.5);
    expect(contrast("#FFFFFF", "#002E31")).toBeGreaterThanOrEqual(4.5);
    expect(contrast("#00756B", "#F7F3EB")).toBeGreaterThanOrEqual(4.5);
    // Bright teal is an accent, not the enabled white-text CTA background.
    expect(contrast("#FFFFFF", "#008F83")).toBeLessThan(4.5);
  });
});
