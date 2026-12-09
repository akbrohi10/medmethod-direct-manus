import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { createContext, runInContext, type Context } from "node:vm";
import { describe, expect, it, vi } from "vitest";
import { beforeTirzepatideLpPaidMeta } from "./fixtures/tirzepatideLpPaidMetaDelta";

const source = readFileSync(resolve(import.meta.dirname, "../client/public/assets/tirzepatide-lp-neutral-events.js"), "utf8");
const html = readFileSync(resolve(import.meta.dirname, "../client/public/tirzepatide-lp.html"), "utf8");
const head = beforeTirzepatideLpPaidMeta("client/public/tirzepatide-lp.html", html).match(/<head\b[^>]*>([\s\S]*?)<\/head>/i)?.[1] ?? "";
const bootstrap = [...head.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/gi)].map(match => match[1]).find(script => script.includes("var params = new URLSearchParams"));
const globalName = "MmdTirzepatideLpNeutralEvents";
const eventType = "mmd-tirzepatide-neutral-event";
const offStatus = { siteId: 6736717, recording: false, forwarding: false };

// Independent expectations: do not derive the allowlist or mappings from production code.
const actionNames = [
  "lp_viewed", "screen_plan", "screen_checkout", "screen_consents", "screen_signature", "screen_next_steps",
  "lp_cta_clicked", "form_started", "form_back", "form_validation_error", "plan_selected", "payment_started",
  "payment_success", "payment_failed", "form_submitted", "lp_state_unserved",
];
const stepNames = Array.from({ length: 24 }, (_, index) => `screen_step_${String(index + 1).padStart(2, "0")}`);
const allowedNames = [...actionNames, ...stepNames];
const stepIds = [
  "q-goal", "q-sex", "q-preg", "q-bmi", "q-goalweight", "q-conditions", "q-surgery", "q-glp1",
  "q-state", "q-name", "q-email", "q-phone", "q-dob", "q-medchoice", "p2-intro", "p2-meds", "p2-allergies",
  "p2-gastro", "p2-kidney", "p2-eye", "p2-wlsurgery", "p2-pregplan", "p2-details", "p2-more",
];
const specialScreens = [
  ["v-plan", "screen_plan"], ["v-checkout", "screen_checkout"], ["p2-consents", "screen_consents"],
  ["p2-sign", "screen_signature"], ["v-confirm", "screen_next_steps"],
] as const;

type NeutralApi = {
  emit: (...args: unknown[]) => boolean;
  screen: (...args: unknown[]) => boolean;
  status: () => typeof offStatus;
};
class LocalCustomEvent {
  constructor(public type: string, public options: { detail: { event: string } }) {}
  get detail() { return this.options.detail; }
}

// Executes only the selected local JavaScript. There is no browser or provider SDK.
// All network/storage/loader primitives are access traps, never real implementations.
function harness(url = "https://example.invalid/tirzepatide-lp", withBootstrap = false, queueTracker = false) {
  const events: LocalCustomEvent[] = [];
  const location = new URL(url);
  const attrs = new Map<string, string>();
  const setAttribute = vi.fn((name: string, value: string) => attrs.set(name, value));
  const history = { replaceState: vi.fn((_state: unknown, _title: string, path: string) => {
    location.href = new URL(path, location).href;
  }) };
  const hj = Object.assign(vi.fn(), { identify: vi.fn(), event: vi.fn() });
  const uxaCall = vi.fn();
  const uxaPush = vi.fn();
  const uxa = queueTracker ? Object.assign([], { push: uxaPush }) : Object.assign(uxaCall, { push: uxaPush });
  const hjRead = vi.fn(() => hj);
  const uxaRead = vi.fn(() => uxa);
  const blockedReads = new Map<string, ReturnType<typeof vi.fn>>();
  const dispatchEvent = vi.fn((event: LocalCustomEvent) => { events.push(event); return true; });
  const sandbox: Record<string, unknown> = { location, history, URLSearchParams, CustomEvent: LocalCustomEvent, dispatchEvent };
  for (const key of [
    "fetch", "XMLHttpRequest", "navigator", "Image", "WebSocket", "EventSource", "localStorage", "sessionStorage",
    "indexedDB", "caches", "BroadcastChannel", "Worker", "SharedWorker", "importScripts", "setTimeout", "setInterval",
    "open", "dataLayer", "_hjSettings", "hjSettings", "document",
  ]) {
    if (withBootstrap && key === "document") continue;
    const access = vi.fn(() => { throw new Error(`Forbidden offline-test primitive: ${key}`); });
    blockedReads.set(key, access);
    Object.defineProperty(sandbox, key, { get: access, configurable: false });
  }
  Object.defineProperty(sandbox, "hj", { get: hjRead, configurable: false });
  Object.defineProperty(sandbox, "_uxa", { get: uxaRead, configurable: false });
  if (withBootstrap) {
    const document = { documentElement: { setAttribute } };
    for (const key of ["cookie", "createElement", "write", "head", "body", "querySelector", "getElementsByTagName"]) {
      const access = vi.fn(() => { throw new Error(`Forbidden document primitive: ${key}`); });
      blockedReads.set(`document.${key}`, access);
      Object.defineProperty(document, key, { get: access });
    }
    sandbox.document = document;
  }
  const context = createContext(sandbox);
  context.window = context;
  if (withBootstrap) {
    if (!bootstrap) throw new Error("Expected the landing-page head bootstrap to be present");
    runInContext(bootstrap, context, { timeout: 1_000 });
  }
  const initialGlobals = Object.getOwnPropertyNames(context);
  const load = () => runInContext(source, context, { timeout: 1_000 });
  load();
  const api = context[globalName] as NeutralApi;
  const assertOffline = () => {
    for (const [key, spy] of blockedReads) expect(spy, key).not.toHaveBeenCalled();
    expect(hjRead).not.toHaveBeenCalled();
    expect(uxaRead).not.toHaveBeenCalled();
    expect(hj).not.toHaveBeenCalled();
    expect(hj.identify).not.toHaveBeenCalled();
    expect(hj.event).not.toHaveBeenCalled();
    expect(uxaCall).not.toHaveBeenCalled();
    expect(uxaPush).not.toHaveBeenCalled();
  };
  return { context, api, events, dispatchEvent, location, history, attrs, setAttribute, initialGlobals, load, assertOffline };
}

function expectLocal(event: LocalCustomEvent, name: string) {
  expect(event).toBeInstanceOf(LocalCustomEvent);
  expect(event.type).toBe(eventType);
  expect(Reflect.ownKeys(event.options)).toEqual(["detail"]);
  expect(Reflect.ownKeys(event.detail)).toEqual(["event"]);
  expect(event.detail).toEqual({ event: name });
  expect(Object.isFrozen(event.detail)).toBe(true);
}
function callInVm(context: Context, body: string) {
  return runInContext(body, context, { timeout: 1_000 });
}

describe("tirzepatide LP neutral events — recording and forwarding remain OFF", () => {
  it.each(allowedNames)("accepts only local event %s with a frozen name-only detail", name => {
    const h = harness();
    expect(h.api.emit(name)).toBe(false);
    expect(h.events).toHaveLength(1);
    expect(h.dispatchEvent).toHaveBeenCalledOnce();
    expect(h.dispatchEvent.mock.calls[0]).toHaveLength(1);
    expectLocal(h.events[0], name);
    h.assertOffline();
  });

  it("enforces the exact allowlist against unknown names, casing, spacing, prototype names and step boundaries", () => {
    const h = harness();
    const rejected = [
      "", "page_view", "identify", "event", "lp_viewed ", " lp_viewed", "LP_VIEWED", "screen_step_00",
      "screen_step_1", "screen_step_25", "screen_step_99", "screen_step_001", "screen_step_01\n",
      "screen_nextsteps", "screen_next_steps?email=synthetic@example.invalid", "toString", "constructor", "__proto__",
      "hasOwnProperty", "valueOf", "__defineGetter__", "__lookupGetter__", ...stepIds,
    ];
    for (const name of rejected) expect(h.api.emit(name), name).toBe(false);
    expect(h.events).toEqual([]);
    h.assertOffline();
  });

  it.each(stepIds.map((id, index) => [id, stepNames[index]]))("maps screen %s to %s", (id, name) => {
    const h = harness();
    expect(h.api.screen(id)).toBe(false);
    expect(h.events).toHaveLength(1);
    expectLocal(h.events[0], name);
    h.assertOffline();
  });

  it.each(specialScreens)("maps special screen %s to %s", (id, name) => {
    const h = harness();
    expect(h.api.screen(id)).toBe(false);
    expect(h.events).toHaveLength(1);
    expectLocal(h.events[0], name);
    h.assertOffline();
  });

  it("rejects unknown and inherited/prototype screen IDs without advancing dedupe state", () => {
    const h = harness();
    h.api.screen("q-goal");
    for (const id of ["", "q-unknown", "p2-unknown", "v-unknown", "Q-GOAL", " q-goal", "q-goal ", "screen_step_01",
      "toString", "toLocaleString", "constructor", "__proto__", "prototype", "hasOwnProperty", "valueOf",
      "isPrototypeOf", "propertyIsEnumerable", "__defineGetter__", "__defineSetter__", "__lookupGetter__", "__lookupSetter__"]) {
      expect(h.api.screen(id), id).toBe(false);
    }
    h.api.screen("q-goal");
    expect(h.events.map(event => event.detail)).toEqual([{ event: "screen_step_01" }]);
    h.assertOffline();
  });

  it("dedupes consecutive screens, including specials, but emits when a user returns after another screen", () => {
    const h = harness();
    for (const [id, name] of [...stepIds.map((id, index) => [id, stepNames[index]]), ...specialScreens]) {
      h.api.screen(id);
      h.api.screen(id);
      h.api.screen(id);
      expectLocal(h.events[h.events.length - 1], name);
    }
    expect(h.events).toHaveLength(29);
    h.api.screen("q-goal");
    h.api.emit("lp_cta_clicked");
    h.api.screen("q-goal");
    h.api.screen("q-sex");
    h.api.screen("q-goal");
    expect(h.events.slice(-4).map(event => event.detail.event)).toEqual([
      "screen_step_01", "lp_cta_clicked", "screen_step_02", "screen_step_01",
    ]);
    h.assertOffline();
  });

  it("does not dedupe explicit action emissions", () => {
    const h = harness();
    h.api.emit("lp_cta_clicked");
    h.api.emit("lp_cta_clicked");
    expect(h.events).toHaveLength(2);
    h.assertOffline();
  });

  it("rejects extra parameters and non-string/coercible inputs without inspecting or emitting PII", () => {
    const h = harness();
    const coerce = vi.fn(() => { throw new Error("Must not inspect input"); });
    const payload = Object.defineProperty({}, "email", { get: coerce });
    const synthetic = { email: "synthetic@example.invalid", phone: "5550000000", name: "Synthetic Patient", dob: "1900-01-01" };
    for (const method of [h.api.emit, h.api.screen]) {
      const valid = method === h.api.emit ? "form_started" : "q-name";
      for (const extra of [undefined, null, synthetic, payload, "synthetic@example.invalid"]) {
        expect(method(valid, extra)).toBe(false);
      }
      for (const invalid of [undefined, null, false, true, 1, {}, [], [valid], new String(valid),
        { toString: coerce, valueOf: coerce }, Symbol(valid), () => valid]) {
        expect(method(invalid)).toBe(false);
      }
      expect(method()).toBe(false);
    }
    expect(coerce).not.toHaveBeenCalled();
    expect(h.events).toEqual([]);
    h.api.screen("q-name");
    h.api.emit("form_started");
    expect(h.events.map(event => event.detail)).toEqual([{ event: "screen_step_10" }, { event: "form_started" }]);
    expect(JSON.stringify(h.events)).not.toMatch(/synthetic|5550000000|1900-01-01/);
    h.assertOffline();
  });

  it("exposes only a frozen API and immutable confirmed property status, with no enabling switch", () => {
    const h = harness();
    expect(Object.getOwnPropertyNames(h.context).filter(key => !h.initialGlobals.includes(key))).toEqual([globalName]);
    expect(Reflect.ownKeys(h.api).sort()).toEqual(["emit", "screen", "status"]);
    expect(Object.isFrozen(h.api)).toBe(true);
    expect(Object.getOwnPropertyDescriptor(h.context, globalName)).toMatchObject({ value: h.api, writable: false, configurable: false });
    const status = h.api.status();
    expect(status).toEqual(offStatus);
    expect(Reflect.ownKeys(status).sort()).toEqual(["forwarding", "recording", "siteId"]);
    expect(Object.isFrozen(status)).toBe(true);
    expect(Reflect.set(status, "recording", true)).toBe(false);
    expect(Reflect.set(status, "forwarding", true)).toBe(false);
    expect(Reflect.set(status, "siteId", 1)).toBe(false);
    expect(Reflect.set(h.api, "enable", () => true)).toBe(false);
    expect(Reflect.set(h.api, "status", () => ({ ...offStatus, recording: true }))).toBe(false);
    expect(Reflect.set(h.context, globalName, { recording: true, forwarding: true })).toBe(false);
    expect(Reflect.deleteProperty(h.context, globalName)).toBe(false);
    expect(() => callInVm(h.context, `"use strict"; ${globalName}.recording = true;`)).toThrow();
    expect(h.api.status()).toEqual(offStatus);
    expect(h.api.status()).not.toBe(status);
    h.api.emit("lp_viewed");
    h.assertOffline();
  });

  it.each([false, true])("never reads or calls pre-existing hj/_uxa (queue=%s), despite hostile flags and requested demo", queue => {
    const h = harness("https://example.invalid/tirzepatide-lp?demo=synthetic-secret&recording=true&forwarding=1&hj=1&hotjar=1&enableHotjar=true&siteId=1&_uxa=1#synthetic-private", true, queue);
    expect(h.attrs.has("data-demo-requested")).toBe(true);
    Object.assign(h.context, {
      recording: true, forwarding: true, enableHotjar: true, hotjarEnabled: true,
      MmdTirzepatideLpRecording: true, MmdTirzepatideLpForwarding: true,
      MmdTirzepatideLpAnalyticsEnabled: true, MmdTirzepatideLpEnableRecording: true,
    });
    for (const name of allowedNames) h.api.emit(name);
    for (const id of [...stepIds, ...specialScreens.map(([id]) => id)]) h.api.screen(id);
    expect(h.api.status()).toEqual(offStatus);
    expect(h.events).toHaveLength(69);
    expect(h.events.every(event => Reflect.ownKeys(event.detail).length === 1)).toBe(true);
    expect(JSON.stringify(h.events)).not.toMatch(/synthetic-secret|synthetic-private|siteId|recording|forwarding/);
    h.assertOffline();
  });

  it("cannot load, identify, persist or transmit: no forbidden primitive is even accessed", () => {
    const h = harness();
    for (const name of allowedNames) h.api.emit(name);
    for (const id of [...stepIds, ...specialScreens.map(([id]) => id)]) h.api.screen(id);
    h.api.status();
    h.assertOffline();
    const executable = source.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/[^\n]*/g, "");
    expect(executable).not.toMatch(/https?:\/\/|static\.hotjar|contentsquare|\b(?:fetch|XMLHttpRequest|sendBeacon|identify|localStorage|sessionStorage|indexedDB|createElement|appendChild|dataLayer|_hjSettings|_uxa)\b|\bhj\s*\(/i);
  });

  it.each(["constructor", "dispatch"])("swallows %s exceptions so care/payment callers continue", failure => {
    const h = harness();
    if (failure === "constructor") {
      h.context.CustomEvent = class { constructor() { throw new Error("Synthetic CustomEvent failure"); } };
    } else {
      h.dispatchEvent.mockImplementation(() => { throw new Error("Synthetic dispatch failure"); });
    }
    expect(() => {
      expect(h.api.emit("payment_started")).toBe(false);
      expect(h.api.screen("v-checkout")).toBe(false);
      expect(h.api.screen("v-checkout")).toBe(false);
      expect(h.api.emit("payment_success")).toBe(false);
    }).not.toThrow();
    expect(h.api.status()).toEqual(offStatus);
    h.context.CustomEvent = LocalCustomEvent;
    h.dispatchEvent.mockImplementation(event => { h.events.push(event); return true; });
    expect(() => h.api.screen("v-confirm")).not.toThrow();
    expectLocal(h.events[h.events.length - 1], "screen_next_steps");
    h.assertOffline();
  });

  it("reloading is idempotent and retains the screen dedupe state without new globals or listeners", () => {
    const h = harness();
    h.api.screen("q-goal");
    const globals = Object.getOwnPropertyNames(h.context);
    h.load();
    expect(h.context[globalName]).toBe(h.api);
    expect(Object.getOwnPropertyNames(h.context)).toEqual(globals);
    h.api.screen("q-goal");
    expect(h.events).toHaveLength(1);
    expect(h.api.status()).toEqual(offStatus);
    h.assertOffline();
  });
});

describe("tirzepatide LP head bootstrap privacy — inline code only", () => {
  it("places URL scrubbing before resource loading, without running any external script", () => {
    expect(bootstrap).toBeTruthy();
    const scriptEnd = head.indexOf("</script>");
    expect(scriptEnd).toBeGreaterThan(0);
    const firstExternalResource = head.search(/<(?:script|link)\b[^>]*(?:src|href)\s*=/i);
    expect(firstExternalResource).toBeGreaterThan(scriptEnd);
    expect(head).toContain('<meta name="referrer" content="no-referrer"');
  });

  it("scrubs normal query/hash PII before events and exposes no resume entry on the LP", () => {
    const h = harness("https://example.invalid/tirzepatide-lp?email=synthetic%40example.invalid&phone=5550000000#synthetic-private", true);
    expect(h.history.replaceState.mock.calls).toEqual([[null, "", "/tirzepatide-lp"]]);
    expect(h.location.search).toBe("");
    expect(h.location.hash).toBe("");
    expect(h.attrs.has("data-demo-requested")).toBe(false);
    expect(h.context.MmdTirzepatideLpTakeResumeEntry).toBeUndefined();
    expect(h.context.MmdTirzepatideLpTakeDemoEntry()).toEqual({ requested: false, token: null });
    h.api.emit("lp_viewed");
    expectLocal(h.events[0], "lp_viewed");
    h.assertOffline();
  });

  it("does not replace an already-clean URL", () => {
    const h = harness("https://example.invalid/tirzepatide-lp", true);
    expect(h.history.replaceState).not.toHaveBeenCalled();
    expect(h.api.status()).toEqual(offStatus);
    h.assertOffline();
  });

  it("preserves /resume hash only in a self-deleting, one-shot closure after scrubbing", () => {
    const token = "synthetic-resume%2Fopaque-token";
    const h = harness(`https://example.invalid/resume?email=synthetic%40example.invalid#${token}`, true);
    expect(h.history.replaceState.mock.calls).toEqual([[null, "", "/resume"]]);
    expect(h.location.search).toBe("");
    expect(h.location.hash).toBe("");
    const take = h.context.MmdTirzepatideLpTakeResumeEntry;
    expect(typeof take).toBe("function");
    expect(take()).toBe(token);
    expect(Object.hasOwn(h.context, "MmdTirzepatideLpTakeResumeEntry")).toBe(false);
    expect(take()).toBeNull();
    h.api.emit("lp_viewed");
    expect(JSON.stringify(h.events)).not.toContain(token);
    expect(h.setAttribute).not.toHaveBeenCalled();
    h.assertOffline();
  });

  it("keeps requested demo capability out of event detail, consumes it once and never enables capture", () => {
    const h = harness("https://example.invalid/resume?demo=synthetic-capability&keragon=1&recording=1&forwarding=1#synthetic-resume", true);
    expect(h.history.replaceState.mock.calls).toEqual([[null, "", "/resume"]]);
    expect(h.setAttribute.mock.calls).toEqual([["data-demo-requested", ""]]);
    const takeDemo = h.context.MmdTirzepatideLpTakeDemoEntry;
    expect(takeDemo()).toEqual({ requested: true, token: "synthetic-capability", keragon: true });
    expect(Object.hasOwn(h.context, "MmdTirzepatideLpTakeDemoEntry")).toBe(false);
    expect(takeDemo()).toEqual({ requested: false, token: null });
    expect(h.context.MmdTirzepatideLpTakeResumeEntry()).toBe("synthetic-resume");
    h.api.emit("lp_viewed");
    expectLocal(h.events[0], "lp_viewed");
    expect(h.api.status()).toEqual(offStatus);
    h.assertOffline();
  });
});
