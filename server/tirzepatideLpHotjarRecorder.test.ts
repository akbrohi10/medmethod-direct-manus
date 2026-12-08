import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { resolve } from "node:path";
import { createContext, runInContext } from "node:vm";
import { describe, expect, it, vi } from "vitest";
import { beforeTirzepatideLpPhase1Ux } from "./fixtures/tirzepatideLpPhase1UxDelta";

const recorderSource = readFileSync(
  resolve(
    import.meta.dirname,
    "../client/public/assets/tirzepatide-lp-hotjar-test.js"
  ),
  "utf8"
);
const neutralSource = readFileSync(
  resolve(
    import.meta.dirname,
    "../client/public/assets/tirzepatide-lp-neutral-events.js"
  ),
  "utf8"
);
const GLOBAL = "MmdTirzepatideLpHotjarTest";
const QUERY = "MmdTirzepatideLpGetHotjarTestInfo";
const NEUTRAL = "mmd-tirzepatide-neutral-event";
const READY = "mmd-tirzepatide-demo-ready";
const SITE = 6736717;
const NOW = 1_800_000_000_000;
const MAX_DURATION = 30 * 60 * 1_000;
const END_URL = "/Tirzepatide-LP?prefill=demo";
const LOADER_URL = "https://static.hotjar.com/c/hotjar-6736717.js?sv=6";

// Independent expectations, deliberately not extracted from either production helper.
const ACTIONS = [
  "lp_viewed",
  "screen_plan",
  "screen_checkout",
  "screen_consents",
  "screen_signature",
  "screen_next_steps",
  "lp_cta_clicked",
  "form_started",
  "form_back",
  "form_validation_error",
  "plan_selected",
  "payment_started",
  "payment_success",
  "payment_failed",
  "form_submitted",
  "lp_state_unserved",
];
const STEPS = Array.from(
  { length: 24 },
  (_, index) => `screen_step_${String(index + 1).padStart(2, "0")}`
);
const NEUTRAL_NAMES = [...ACTIONS, ...STEPS];
const TRACKER_NAMES = ["qa_masking_test", ...NEUTRAL_NAMES];
const DUMMY = {
  fFirst: "Demo",
  fLast: "Patient",
  fEmail: "demo.patient@example.com",
  sigName: "Demo Patient",
};

type LocalEvent = {
  type: string;
  detail?: unknown;
  target?: LocalElement;
  preventDefault?: () => void;
};
type Listener = (event: LocalEvent) => void;
class LocalEventTarget {
  readonly listeners = new Map<string, Listener[]>();
  readonly addEventListener = vi.fn(
    (type: string, listener: Listener, _options?: unknown) => {
      this.listeners.set(type, [...(this.listeners.get(type) ?? []), listener]);
    }
  );
  readonly removeEventListener = vi.fn((type: string, listener: Listener) => {
    this.listeners.set(
      type,
      (this.listeners.get(type) ?? []).filter(
        candidate => candidate !== listener
      )
    );
  });
  readonly dispatchEvent = vi.fn((event: LocalEvent) => {
    for (const listener of [...(this.listeners.get(event.type) ?? [])])
      listener(event);
    return true;
  });
}
class LocalElement extends LocalEventTarget {
  readonly attributes = new Map<string, string>();
  readonly children: LocalElement[] = [];
  parentNode: LocalElement | null = null;
  id = "";
  type = "";
  value = "";
  readOnly = false;
  textContent = "";
  className = "";
  style = {cssText: ""};
  src = "";
  async = false;
  constructor(readonly tagName: string) {
    super();
  }
  readonly setAttribute = vi.fn((name: string, value: string) => {
    this.attributes.set(name, value);
  });
  hasAttribute(name: string) {
    return this.attributes.has(name);
  }
  readonly appendChild = vi.fn((element: LocalElement) => {
    element.parentNode = this;
    this.children.push(element);
    return element;
  });
  closest(selector: string): LocalElement | null {
    if (selector !== "#funnel")
      throw new Error(`Unsupported local fixture selector: ${selector}`);
    for (
      let element: LocalElement | null = this;
      element;
      element = element.parentNode
    ) {
      if (element.id === "funnel") return element;
    }
    return null;
  }
}
function descendants(root: LocalElement): LocalElement[] {
  return root.children.flatMap(child => [child, ...descendants(child)]);
}
function authInfo(now = NOW, duration = MAX_DURATION) {
  return {
    enabled: true,
    site_id: SITE,
    mode: "sandbox",
    checkout: "simulated",
    expires_at: now + duration,
  };
}
async function flushAuthorization() {
  // Flush local Promise reactions only; never run a timer, browser, network or SDK.
  for (let index = 0; index < 8; index++) await Promise.resolve();
}

type FixtureOptions = {
  query?: false | (() => unknown);
  info?: unknown;
  identity?: Partial<typeof DUMMY>;
  masked?: boolean;
  search?: string;
  hash?: string;
  preexisting?: { hj?: unknown; uxa?: unknown; scriptSrc?: string };
  neutralHelper?: boolean;
};

// This miniature DOM does not fetch or execute appended scripts. Every network,
// provider, storage, capability and alternate-navigation primitive is an access trap.
function fixture(options: FixtureOptions = {}) {
  let now = NOW;
  const head = new LocalElement("HEAD"),
    body = new LocalElement("BODY");
  const funnel = new LocalElement("DIV");
  funnel.id = "funnel";
  if (options.masked !== false) {
    funnel.setAttribute("data-cs-mask", "");
    funnel.setAttribute("data-hj-suppress", "");
  }
  body.appendChild(funnel);
  const banner = new LocalElement("DIV");
  banner.id = "demoFunnelBanner";
  funnel.appendChild(banner);
  const landingBanner = new LocalElement("DIV");
  landingBanner.id = "demoLandingBanner";
  body.appendChild(landingBanner);
  const fields = Object.fromEntries(
    Object.entries({ ...DUMMY, ...options.identity }).map(([id, value]) => {
      const input = new LocalElement("INPUT");
      input.id = id;
      input.type = id === "fEmail" ? "email" : "text";
      input.value = value;
      funnel.appendChild(input);
      return [id, input];
    })
  ) as Record<keyof typeof DUMMY, LocalElement>;
  const existingScript = options.preexisting?.scriptSrc
    ? new LocalElement("SCRIPT")
    : null;
  if (existingScript) {
    existingScript.src = options.preexisting!.scriptSrc!;
    head.appendChild(existingScript);
  }
  head.appendChild.mockClear();
  const all = () => [head, ...descendants(head), body, ...descendants(body)];
  const document = Object.assign(new LocalEventTarget(), {
    head,
    body,
    getElementById: vi.fn(
      (id: string) => all().find(element => element.id === id) ?? null
    ),
    createElement: vi.fn((tag: string) => new LocalElement(tag.toUpperCase())),
    querySelector: vi.fn((selector: string) => {
      const fragments = selector.split(",").map(part => {
        const match = part.match(/^script\[src\*="([^"]+)"\]$/);
        if (!match) throw new Error(`Unexpected selector: ${selector}`);
        return match[1];
      });
      return (
        all().find(
          element =>
            element.tagName === "SCRIPT" &&
            fragments.some(fragment => element.src.includes(fragment))
        ) ?? null
      );
    }),
    querySelectorAll: vi.fn((selector: string) => {
      if (selector === "#funnel input,#funnel textarea") {
        return descendants(funnel).filter(
          element =>
            element.tagName === "INPUT" || element.tagName === "TEXTAREA"
        );
      }
      if (selector === "#demoFunnelBanner,#demoLandingBanner")
        return [banner, landingBanner];
      throw new Error(`Unexpected selector: ${selector}`);
    }),
  });
  const forbidden = new Map<string, ReturnType<typeof vi.fn>>();
  function trap(target: object, key: string, label = key) {
    const access = vi.fn(() => {
      throw new Error(`Forbidden offline fixture primitive: ${label}`);
    });
    forbidden.set(label, access);
    Object.defineProperty(target, key, {
      get: access,
      set: access,
      configurable: false,
    });
  }
  for (const key of ["cookie", "write", "writeln"])
    trap(document, key, `document.${key}`);
  const location = {
    pathname: "/Tirzepatide-LP",
    search: options.search ?? "",
    hash: options.hash ?? "",
    replace: vi.fn((_path: string) => {
      /* Navigation request only: no browser or document execution. */
    }),
  };
  for (const key of ["assign", "reload"])
    trap(location, key, `location.${key}`);
  const timers = new Map<
    number,
    { callback: () => void; delay: number; due: number }
  >();
  let nextTimer = 0;
  const setTimeout = vi.fn((callback: () => void, delay: number) => {
    const id = ++nextTimer;
    timers.set(id, { callback, delay, due: now + delay });
    return id;
  });
  const clearTimeout = vi.fn((id: number) => {
    timers.delete(id);
  });
  class LocalMutationObserver {
    readonly observe = vi.fn((_target: LocalElement, _options: unknown) => {});
    readonly disconnect = vi.fn(() => {
      this.disconnected = true;
    });
    disconnected = false;
    constructor(readonly callback: () => void) {
      observers.push(this);
    }
  }
  const observers: LocalMutationObserver[] = [];
  class ClockDate extends Date {
    static now() {
      return now;
    }
  }
  class LocalCustomEvent implements LocalEvent {
    readonly detail: unknown;
    constructor(
      readonly type: string,
      options: { detail: unknown }
    ) {
      this.detail = options.detail;
    }
  }
  const windowTarget = new LocalEventTarget();
  const sandbox: Record<string, any> = {
    document,
    location,
    Date: ClockDate,
    CustomEvent: LocalCustomEvent,
    MutationObserver: LocalMutationObserver,
    setTimeout,
    clearTimeout,
    addEventListener: windowTarget.addEventListener,
    removeEventListener: windowTarget.removeEventListener,
    dispatchEvent: windowTarget.dispatchEvent,
  };
  for (const key of [
    "fetch",
    "XMLHttpRequest",
    "navigator",
    "Image",
    "WebSocket",
    "EventSource",
    "localStorage",
    "sessionStorage",
    "indexedDB",
    "caches",
    "BroadcastChannel",
    "Worker",
    "SharedWorker",
    "importScripts",
    "setInterval",
    "open",
    "history",
    "dataLayer",
    "paypal",
    "fbq",
    "gtag",
    "identify",
    "userAttributes",
    "user_attributes",
    "token",
    "demoToken",
    "paymentToken",
    "MmdTirzepatideLpTakeDemoEntry",
    "MmdTirzepatideLpTakeResumeEntry",
  ])
    trap(sandbox, key);
  let hj: any = options.preexisting?.hj,
    uxa: any = options.preexisting?.uxa,
    settings: any;
  const hjRead = vi.fn(() => hj),
    hjWrite = vi.fn((value: unknown) => {
      hj = value;
    });
  const uxaRead = vi.fn(() => uxa),
    uxaWrite = vi.fn((value: unknown) => {
      uxa = value;
    });
  const settingsRead = vi.fn(() => settings),
    settingsWrite = vi.fn((value: unknown) => {
      settings = value;
    });
  Object.defineProperty(sandbox, "hj", {
    get: hjRead,
    set: hjWrite,
    // The production helper replaces this initial property with its permanent gate.
    configurable: true,
  });
  Object.defineProperty(sandbox, "_uxa", {
    get: uxaRead,
    set: uxaWrite,
    configurable: false,
  });
  Object.defineProperty(sandbox, "_hjSettings", {
    get: settingsRead,
    set: settingsWrite,
    configurable: false,
  });
  const query =
    options.query === false
      ? undefined
      : vi.fn(
          options.query ??
            (() =>
              Object.hasOwn(options, "info") ? options.info : authInfo(now))
        );
  if (query) sandbox[QUERY] = query;
  const context = createContext(sandbox);
  context.window = context;
  const initialGlobals = Object.getOwnPropertyNames(context);
  const load = () => runInContext(recorderSource, context, { timeout: 1_000 });
  if (options.neutralHelper)
    runInContext(neutralSource, context, { timeout: 1_000 });
  load();
  const emit = (detail: unknown) =>
    windowTarget.dispatchEvent({ type: NEUTRAL, detail });
  const ready = (detail?: unknown) =>
    windowTarget.dispatchEvent({ type: READY, detail });
  const calls = (): unknown[][] => {
    const tracker = context.hj;
    return tracker?.q
      ? tracker.q.map((call: unknown[]) => Array.from(call))
      : [];
  };
  const loaderScripts = () =>
    head.children.filter(
      element => element.tagName === "SCRIPT" && element !== existingScript
    );
  const assertNoForbiddenAccess = () => {
    for (const [key, access] of forbidden)
      expect(access, key).not.toHaveBeenCalled();
    if (loaderScripts().length) {
      expect(uxaWrite).toHaveBeenCalledOnce();
      const commands = uxaWrite.mock.calls[0][0] as unknown[][];
      expect(commands).toHaveLength(1);
      expect(commands[0]).toHaveLength(2);
      expect(commands[0][0]).toBe("afterPageView");
      expect(typeof commands[0][1]).toBe("function");
    } else expect(uxaWrite).not.toHaveBeenCalled();
  };
  const assertNoTracker = (startup: "none" | "waiting" | "finished" = "none") => {
    expect(loaderScripts()).toEqual([]);
    expect(head.appendChild).not.toHaveBeenCalled();
    expect(document.createElement).not.toHaveBeenCalled();
    expect(hjWrite).not.toHaveBeenCalled();
    expect(Object.getOwnPropertyDescriptor(context, "hj")).toMatchObject({
      get: hjRead,
      set: hjWrite,
      configurable: true,
    });
    expect(settingsWrite).not.toHaveBeenCalled();
    if (startup === "none") expect(setTimeout).not.toHaveBeenCalled();
    else {
      expect(setTimeout).toHaveBeenCalled();
      expect(setTimeout.mock.calls.every(([, delay]) => delay > 0 && delay <= 100)).toBe(true);
      expect(timers.size).toBe(startup === "waiting" ? 1 : 0);
    }
    expect(observers).toEqual([]);
    assertNoForbiddenAccess();
  };
  const advance = (milliseconds: number) => {
    now += milliseconds;
    for (const [id, timer] of [...timers]) {
      if (timer.due <= now && timers.has(id)) {
        timers.delete(id);
        timer.callback();
      }
    }
  };
  const sdkReady = () => {
    context.hj.scriptLoaded = true;
    // Invoke only the pending SDK poll; do not advance the authorization clock.
    // This keeps the existing 1ms authorization-boundary case independent.
    const poll = [...timers].reverse().find(([, timer]) => timer.delay === 100);
    if (!poll) throw new Error("Expected a local SDK readiness poll");
    timers.delete(poll[0]);
    poll[1].callback();
  };
  return {
    context,
    document,
    funnel,
    fields,
    banner,
    landingBanner,
    location,
    query,
    observers,
    timers,
    setTimeout,
    clearTimeout,
    hjRead,
    hjWrite,
    uxaRead,
    uxaWrite,
    settingsRead,
    settingsWrite,
    initialGlobals,
    windowTarget,
    load,
    emit,
    ready,
    calls,
    loaderScripts,
    assertNoTracker,
    assertNoForbiddenAccess,
    advance,
    sdkReady,
    tracker: () => context.hj,
    settings: () => settings,
    api: context[GLOBAL] as { status: () => Record<string, unknown> },
  };
}
async function activated(options: FixtureOptions = {}) {
  const h = fixture(options);
  h.ready();
  await flushAuthorization();
  expect(h.api.status()).toMatchObject({
    authorized: true,
    recordingRequested: true,
    siteId: SITE,
  });
  expect(h.loaderScripts()).toHaveLength(1);
  expect(h.calls()).toEqual([]);
  h.sdkReady();
  return h;
}

const invalidAuthorization: [string, unknown][] = [
  ["null", null],
  ["undefined", undefined],
  ["false", false],
  ["empty object", {}],
  ["string", "enabled"],
  ["enabled false", { ...authInfo(), enabled: false }],
  ["enabled string", { ...authInfo(), enabled: "true" }],
  ["enabled numeric", { ...authInfo(), enabled: 1 }],
  ["missing enabled", { ...authInfo(), enabled: undefined }],
  ["wrong site", { ...authInfo(), site_id: 6736718 }],
  ["string site", { ...authInfo(), site_id: String(SITE) }],
  ["missing site", { ...authInfo(), site_id: undefined }],
  ["live mode", { ...authInfo(), mode: "live" }],
  ["missing mode", { ...authInfo(), mode: undefined }],
  ["real checkout", { ...authInfo(), checkout: "sandbox" }],
  ["missing checkout", { ...authInfo(), checkout: undefined }],
  ["expired", { ...authInfo(), expires_at: NOW - 1 }],
  ["expires now", { ...authInfo(), expires_at: NOW }],
  ["over 30 minutes plus five-minute clock tolerance", authInfo(NOW, MAX_DURATION + 5 * 60 * 1000 + 1)],
  ["string expiry", { ...authInfo(), expires_at: String(NOW + 1_000) }],
  ["fractional expiry", { ...authInfo(), expires_at: NOW + 0.5 }],
  ["NaN expiry", { ...authInfo(), expires_at: NaN }],
  ["infinite expiry", { ...authInfo(), expires_at: Infinity }],
  ["unsafe expiry", { ...authInfo(), expires_at: Number.MAX_SAFE_INTEGER + 1 }],
];

describe("tirzepatide LP controlled Hotjar recorder — local VM only", () => {
  it("versions the corrected asset and changes no other byte of the preceding standalone document", () => {
    const html = beforeTirzepatideLpPhase1Ux(readFileSync(resolve(import.meta.dirname, "../client/public/tirzepatide-lp.html"), "utf8"));
    const version = createHash("sha256").update(recorderSource).digest("hex").slice(0, 8);
    const current = `/assets/tirzepatide-lp-hotjar-test.js?v=${version}`;
    expect(html.split(current)).toHaveLength(2);
    const immediateBefore = html.replace(current, "/assets/tirzepatide-lp-hotjar-test.js?v=5c1b71cb");
    expect(createHash("sha256").update(immediateBefore).digest("hex")).toBe("b410b52f066367ab19df8f5f62454d3f8c5d84996eee115a52213d30057a852d");
    const before = html.replace(current, "/assets/tirzepatide-lp-hotjar-test.js?v=546dbcd4");
    expect(createHash("sha256").update(before).digest("hex")).toBe("70beb902f97365389bf22243f4acd9c462e06dda7f8d2a3ed4def1bfc213fdcd");
  });

  it("remains inert without the server authorization query, including late fake activation flags", async () => {
    const h = fixture({ query: false });
    Object.assign(h.context, {
      hotjarEnabled: true,
      enableHotjar: true,
      MmdTirzepatideLpRecording: true,
      MmdTirzepatideLpAnalyticsEnabled: true,
      MmdTirzepatideLpEnableRecording: true,
      [QUERY]: () => authInfo(),
    });
    h.ready(authInfo());
    for (const name of NEUTRAL_NAMES) h.emit({ event: name });
    await flushAuthorization();
    expect(h.api.status()).toEqual({
      authorized: false,
      recordingRequested: false,
      state: "off",
      siteId: SITE,
    });
    expect(h.windowTarget.addEventListener).not.toHaveBeenCalled();
    expect(h.hjRead).not.toHaveBeenCalled();
    expect(h.uxaRead).not.toHaveBeenCalled();
    h.assertNoTracker();
  });

  it.each(invalidAuthorization)(
    "does not load or call a tracker for server authorization: %s",
    async (_name, info) => {
      const h = fixture({ info });
      h.ready(authInfo());
      for (const name of NEUTRAL_NAMES) h.emit({ event: name });
      await flushAuthorization();
      h.ready(authInfo());
      h.emit({ event: "payment_success" });
      expect(h.query).toHaveBeenCalledOnce();
      expect(h.api.status()).toMatchObject({
        authorized: false,
        recordingRequested: false,
        siteId: SITE,
      });
      expect(h.hjRead).not.toHaveBeenCalled();
      expect(h.uxaRead).not.toHaveBeenCalled();
      h.assertNoTracker();
    }
  );

  it.each(["throw", "reject"])(
    "fails closed when the server query %ss",
    async failure => {
      const h = fixture({
        query: () => {
          const error = new Error(
            "SYNTHETIC_SERVER_DIAGNOSTIC_NOT_FOR_TRACKER"
          );
          if (failure === "throw") throw error;
          return Promise.reject(error);
        },
      });
      h.ready();
      h.emit({ event: "lp_viewed" });
      await flushAuthorization();
      h.ready();
      expect(h.api.status()).toEqual({
        authorized: false,
        recordingRequested: false,
        state: "refused",
        siteId: SITE,
      });
      h.assertNoTracker();
    }
  );

  it.each(["normal", "ordinary prefilled demo"])(
    "keeps %s OFF: no hj/_uxa access, settings, scripts, or timer",
    async kind => {
      const h = fixture({
        info: null,
        search: kind === "normal" ? "" : "?prefill=demo",
        neutralHelper: true,
      });
      h.ready();
      await flushAuthorization();
      for (const name of NEUTRAL_NAMES)
        h.context.MmdTirzepatideLpNeutralEvents.emit(name);
      expect(h.context.MmdTirzepatideLpNeutralEvents.status()).toEqual({
        siteId: SITE,
        recording: false,
        forwarding: false,
      });
      expect(h.api.status()).toMatchObject({
        authorized: false,
        recordingRequested: false,
      });
      expect(h.hjRead).not.toHaveBeenCalled();
      expect(h.uxaRead).not.toHaveBeenCalled();
      expect(h.settingsRead).not.toHaveBeenCalled();
      h.assertNoTracker();
    }
  );

  it("requires authorization to settle even after dummy-ready and local events", async () => {
    let resolveQuery!: (info: unknown) => void;
    const h = fixture({
      query: () =>
        new Promise(resolve => {
          resolveQuery = resolve;
        }),
    });
    h.ready();
    h.emit({ event: "lp_viewed" });
    await flushAuthorization();
    h.assertNoTracker();
    resolveQuery(authInfo());
    await flushAuthorization();
    expect(h.calls()).toEqual([]);
    h.sdkReady();
    expect(h.calls()).toEqual([
      ["event", "qa_masking_test"],
      ["event", "lp_viewed"],
    ]);
    expect(h.loaderScripts()).toHaveLength(1);
    h.assertNoForbiddenAccess();
  });

  it("requires the dummy-demo-ready notification even after valid server authorization", async () => {
    const h = fixture();
    await flushAuthorization();
    expect(h.api.status()).toMatchObject({
      authorized: true,
      recordingRequested: false,
      state: "waiting_for_demo",
    });
    h.emit({ event: "form_started" });
    h.assertNoTracker("waiting");
    h.ready();
    expect(h.calls()).toEqual([]);
    h.sdkReady();
    expect(h.calls()).toEqual([
      ["event", "qa_masking_test"],
      ["event", "form_started"],
    ]);
    h.assertNoForbiddenAccess();
  });

  it.each(Object.keys(DUMMY) as (keyof typeof DUMMY)[])(
    "requires exact fixed dummy field %s",
    async id => {
      for (const value of [
        "",
        `${DUMMY[id]} `,
        DUMMY[id].toUpperCase(),
        "SYNTHETIC_NOT_DUMMY",
      ]) {
        const h = fixture({ identity: { [id]: value } });
        h.ready();
        await flushAuthorization();
        expect(h.api.status()).toMatchObject({ authorized: true, state: "waiting_for_demo" });
        h.assertNoTracker("waiting");
        h.advance(10000);
        expect(h.api.status(), `${id}=${value}`).toMatchObject({
          authorized: false,
          recordingRequested: false,
          state: "readiness_timeout",
        });
        h.ready();
        h.assertNoTracker("finished");
      }
    }
  );

  it.each(Object.keys(DUMMY) as (keyof typeof DUMMY)[])(
    "refuses when required dummy field %s is absent",
    async id => {
      const h = fixture();
      h.funnel.children.splice(h.funnel.children.indexOf(h.fields[id]), 1);
      h.ready();
      await flushAuthorization();
      h.assertNoTracker("waiting");
      h.advance(10000);
      expect(h.api.status()).toMatchObject({
        state: "readiness_timeout",
        recordingRequested: false,
      });
      h.assertNoTracker("finished");
    }
  );

  it("requires data-cs-mask on the funnel root, not just on descendants", async () => {
    const h = fixture({ masked: false });
    for (const input of Object.values(h.fields)) {
      input.setAttribute("data-cs-mask", "");
      input.setAttribute("data-hj-suppress", "");
    }
    h.ready();
    await flushAuthorization();
    expect(h.api.status()).toMatchObject({
      authorized: false,
      recordingRequested: false,
      state: "refused",
    });
    h.assertNoTracker();
  });

  it.each([
    ["query", "?prefill=demo", ""],
    ["hash", "", "#SYNTHETIC_PRIVATE"],
    ["query and hash", "?demo=SYNTHETIC_CAPABILITY", "#SYNTHETIC_PRIVATE"],
  ])(
    "does not load while URL cleanup is pending: %s",
    async (_name, search, hash) => {
      const h = fixture({ search, hash });
      h.ready();
      await flushAuthorization();
      h.ready();
      expect(h.api.status()).toMatchObject({ recordingRequested: false, state: "waiting_for_demo" });
      expect(h.location.replace).not.toHaveBeenCalled();
      h.assertNoTracker("waiting");
      h.advance(10000);
      expect(h.api.status()).toMatchObject({ authorized: false, state: "readiness_timeout" });
      h.assertNoTracker("finished");
    }
  );

  it.each(["authorization first", "ready first"])(
    "recovers the reported prefill and URL race without a second ready event: %s",
    async order => {
      const h = fixture({ search: "?demo=SYNTHETIC&hjtest=SYNTHETIC", hash: "#pending",
        identity: { fFirst: "", fLast: "", fEmail: "", sigName: "" } });
      h.emit({ event: "lp_viewed" });
      if (order === "ready first") h.ready();
      await flushAuthorization();
      if (order === "authorization first") h.ready();
      h.assertNoTracker("waiting");
      h.advance(3000);
      h.assertNoTracker("waiting");
      h.location.search = ""; h.location.hash = "";
      h.advance(100);
      h.assertNoTracker("waiting");
      for (const id of Object.keys(DUMMY) as (keyof typeof DUMMY)[]) h.fields[id].value = DUMMY[id];
      h.advance(100);
      expect(h.loaderScripts()).toHaveLength(1);
      expect(h.api.status()).toMatchObject({ authorized: true, state: "recording_requested" });
      h.sdkReady();
      expect(h.api.status()).toMatchObject({ state: "recording" });
      expect(h.calls()).toEqual([["event", "qa_masking_test"], ["event", "lp_viewed"]]);
      h.loaderScripts()[0].dispatchEvent({ type: "load" });
      expect(h.api.status()).toMatchObject({ state: "recording" });
      h.ready(); h.load(); h.advance(500);
      expect(h.loaderScripts()).toHaveLength(1);
      expect(h.calls()).toHaveLength(2);
      h.assertNoForbiddenAccess();
    }
  );

  it.each([9999, 10000])("enforces the original 10-second readiness deadline at %sms", async delay => {
    const h = fixture({ identity: { sigName: "" } });
    h.ready(); await flushAuthorization();
    h.fields.sigName.value = DUMMY.sigName;
    h.advance(delay);
    if (delay < 10000) {
      expect(h.loaderScripts()).toHaveLength(1);
      h.sdkReady();
      expect(h.api.status()).toMatchObject({ state: "recording" });
    } else {
      expect(h.api.status()).toMatchObject({ state: "readiness_timeout", authorized: false });
      h.ready(); h.advance(100);
      h.assertNoTracker("finished");
    }
  });

  it("expires authorization while waiting and cannot restart after a late ready event", async () => {
    const h = fixture({ info: authInfo(NOW, 500), identity: { sigName: "" } });
    h.ready(); await flushAuthorization();
    h.assertNoTracker("waiting");
    h.advance(500);
    expect(h.api.status()).toMatchObject({ state: "refused", authorized: false });
    h.fields.sigName.value = DUMMY.sigName; h.ready(); h.advance(100);
    h.assertNoTracker("finished");
  });

  it.each(["data-hj-suppress", "data-cs-mask"])("refuses immediately for missing root mask %s even during prefill", async mask => {
    const h = fixture({ identity: { sigName: "" } });
    h.funnel.attributes.delete(mask);
    h.ready(); await flushAuthorization();
    expect(h.api.status()).toMatchObject({ state: "refused", authorized: false });
    h.funnel.setAttribute(mask, ""); h.fields.sigName.value = DUMMY.sigName; h.ready();
    h.assertNoTracker();
  });

  it("refuses an unknown tracker appearing during the readiness wait", async () => {
    const h = fixture({ identity: { sigName: "" } });
    h.ready(); await flushAuthorization();
    h.context.hj = vi.fn();
    h.advance(100);
    expect(h.api.status()).toMatchObject({ state: "refused", authorized: false });
    expect(h.loaderScripts()).toEqual([]);
    expect(h.timers.size).toBe(0);
    expect(h.context.hj).not.toHaveBeenCalled();
    h.assertNoForbiddenAccess();
  });

  it("waits safely for an absent funnel node without throwing and starts only after it arrives masked", async () => {
    const h = fixture();
    const body = h.funnel.parentNode!;
    body.children.splice(body.children.indexOf(h.funnel), 1);
    h.ready(); await flushAuthorization();
    h.assertNoTracker("waiting");
    body.appendChild(h.funnel);
    h.advance(100);
    expect(h.loaderScripts()).toHaveLength(1);
    h.sdkReady();
    expect(h.api.status()).toMatchObject({ state: "recording" });
  });

  it("never extends the 10-second deadline or duplicates polls on repeated early ready notifications", async () => {
    const h = fixture({ identity: { sigName: "" } });
    await flushAuthorization();
    for (let i = 0; i < 20; i++) h.ready();
    h.assertNoTracker("waiting");
    expect(h.setTimeout).toHaveBeenCalledOnce();
    h.advance(9900); h.ready();
    h.advance(100);
    expect(h.api.status()).toMatchObject({ state: "readiness_timeout", authorized: false });
    h.assertNoTracker("finished");
  });

  it("bounds waiting for a missing ready notification even when fields and URL are already safe", async () => {
    const h = fixture();
    await flushAuthorization();
    h.assertNoTracker("waiting");
    h.advance(10000);
    expect(h.api.status()).toMatchObject({ state: "readiness_timeout", authorized: false });
    h.ready(); h.advance(100);
    h.assertNoTracker("finished");
  });

  it.each([1, MAX_DURATION - 1, MAX_DURATION])(
    "accepts an unexpired simulated sandbox authorization lasting %sms",
    async duration => {
      const h = await activated({ info: authInfo(NOW, duration) });
      expect(h.setTimeout.mock.calls.map(([, delay]) => delay)).toEqual([
        duration,
        100,
      ]);
      expect([...h.timers.values()].map(timer => timer.delay)).toEqual([
        duration,
      ]);
      expect(h.query).toHaveBeenCalledOnce();
      expect(
        h.query!.mock.calls.every(args => args.every(arg => arg === undefined))
      ).toBe(true);
      h.assertNoForbiddenAccess();
    }
  );

  it.each([1, 37, 48, 120000, 300000])(
    "accepts server expiry %sms beyond the client 30-minute limit without extending recording",
    async skew => {
      const h = await activated({ info: authInfo(NOW, MAX_DURATION + skew) });
      expect(h.api.status()).toMatchObject({ state: "recording", authorized: true });
      expect([...h.timers.values()].map(timer => timer.delay)).toEqual([MAX_DURATION]);
      h.advance(MAX_DURATION - 1);
      expect(h.api.status()).toMatchObject({ authorized: true });
      h.advance(1);
      expect(h.api.status()).toMatchObject({ state: "ended", authorized: false });
      expect(h.location.replace).toHaveBeenCalledWith(END_URL);
      const calls = h.calls(); h.tracker()("event", "payment_success"); h.ready();
      expect(h.calls()).toEqual(calls);
      expect(h.timers.size).toBe(0);
      h.assertNoForbiddenAccess();
    }
  );

  it("caps at authorization receipt rather than renewing 30 minutes after delayed prefilling", async () => {
    const h = fixture({ info: authInfo(NOW, MAX_DURATION + 48), identity: { sigName: "" } });
    h.ready(); await flushAuthorization();
    h.advance(3000); h.fields.sigName.value = DUMMY.sigName; h.advance(100);
    expect(h.loaderScripts()).toHaveLength(1);
    h.sdkReady();
    expect([...h.timers.values()].map(timer => timer.delay)).toEqual([MAX_DURATION - 3100]);
    h.advance(MAX_DURATION - 3100);
    expect(h.api.status()).toMatchObject({ authorized: false, state: "ended" });
    expect(h.timers.size).toBe(0);
  });

  it("does not enlarge a shorter server authorization even with clock tolerance", async () => {
    const h = await activated({ info: authInfo(NOW, 500) });
    expect([...h.timers.values()].map(timer => timer.delay)).toEqual([500]);
    h.advance(500);
    expect(h.api.status()).toMatchObject({ authorized: false, state: "ended" });
  });

  it("forwards exactly the 40 neutral fixed names plus the one QA marker, using name-only event calls", async () => {
    const h = await activated();
    expect(NEUTRAL_NAMES).toHaveLength(40);
    expect(new Set(TRACKER_NAMES).size).toBe(41);
    for (const name of NEUTRAL_NAMES) h.emit(Object.freeze({ event: name }));
    expect(h.calls()).toEqual(TRACKER_NAMES.map(name => ["event", name]));
    for (const call of h.calls()) {
      expect(call).toHaveLength(2);
      expect(call[0]).toBe("event");
      expect(TRACKER_NAMES).toContain(call[1]);
    }
    h.assertNoForbiddenAccess();
  });

  it("gates direct calls to the initial queue with exactly the 41 fixed name-only events", async () => {
    const h = await activated();
    const tracker = h.tracker();
    const queue = tracker.q;
    for (const name of TRACKER_NAMES) tracker("event", name);
    const before = h.calls();
    for (const args of [
      ["identify", null, { contentsquare_replay_link: "vendorrecordinglink" }],
      ["userAttributes", { email: "SYNTHETIC_NOT_DUMMY" }],
      ["user_attributes", { email: "SYNTHETIC_NOT_DUMMY" }],
      ["event", "lp_viewed", { email: "SYNTHETIC_NOT_DUMMY" }],
      ["event", "lp_viewed", undefined],
      ["event", "unlisted_event"],
      ["event"],
      [],
    ]) {
      expect(() => Reflect.apply(tracker, h.context, args)).not.toThrow();
    }
    expect(h.calls()).toEqual([
      ["event", "qa_masking_test"],
      ...TRACKER_NAMES.map(name => ["event", name]),
    ]);
    expect(h.calls()).toEqual(before);
    expect(tracker.q).toBe(queue);
    h.assertNoForbiddenAccess();
  });

  it("denies vendor-internal replay identification before the replacement function and rejects every non-fixed call shape", async () => {
    const h = await activated();
    const vendor = Object.assign(vi.fn(), { scriptLoaded: true });
    h.context.hj = vendor;
    const guarded = h.tracker();
    expect(guarded).not.toBe(vendor);
    // Model the migrated SDK's automatic call without loading or executing it.
    guarded("identify", null, {
      contentsquare_replay_link: "vendorrecordinglink",
    });
    expect(vendor).not.toHaveBeenCalled();

    const access = vi.fn(() => {
      throw new Error("Never inspect or coerce rejected arguments");
    });
    const properties = Object.defineProperty({}, "email", { get: access });
    const coerce = { toString: access, valueOf: access };
    const invalidCalls: unknown[][] = [
      [],
      ["event"],
      ["identify", null],
      ["identify", "SYNTHETIC_NOT_DUMMY", properties],
      ["userAttributes", properties],
      ["user_attributes", properties],
      ["setUserProperties", properties],
      ["event", "lp_viewed", properties],
      ["event", "lp_viewed", undefined],
      ["event", "lp_viewed", null],
      ["event", "lp_viewed", "extra", "extra"],
      ["EVENT", "lp_viewed"],
      [" event", "lp_viewed"],
      [coerce, "lp_viewed"],
      ...[
        undefined,
        null,
        false,
        1,
        {},
        [],
        new String("lp_viewed"),
        Symbol("lp_viewed"),
        () => "lp_viewed",
        coerce,
        "",
        "identify",
        "LP_VIEWED",
        " lp_viewed",
        "lp_viewed ",
        "screen_step_00",
        "screen_step_1",
        "screen_step_25",
        "screen_step_001",
        "screen_step_01\n",
        "toString",
        "constructor",
        "__proto__",
        "qa_masking_test?email=SYNTHETIC_NOT_DUMMY",
      ].map(name => ["event", name]),
    ];
    for (const args of invalidCalls) {
      expect(() => Reflect.apply(guarded, h.context, args)).not.toThrow();
      expect(vendor).not.toHaveBeenCalled();
    }
    expect(access).not.toHaveBeenCalled();

    for (const name of TRACKER_NAMES) guarded("event", name);
    for (const name of NEUTRAL_NAMES) h.emit({ event: name });
    expect(vendor.mock.calls).toEqual([
      ...TRACKER_NAMES.map(name => ["event", name]),
      ...NEUTRAL_NAMES.map(name => ["event", name]),
    ]);
    h.assertNoForbiddenAccess();
  });

  it("preserves vendor queue and function properties, receiver and result across successive guarded replacements", async () => {
    const h = await activated();
    const originalQueue = h.tracker().q;
    const result = Object.freeze({ accepted: true });
    const receiver = Object.freeze({ syntheticReceiver: true });
    const marker = Symbol("vendor metadata");
    const vendor = Object.assign(
      vi.fn(() => result),
      {
        q: originalQueue,
        [marker]: "fixed SDK metadata",
      }
    );
    Object.defineProperty(vendor, "version", {
      value: "synthetic-sdk-version",
      writable: false,
      configurable: false,
    });
    h.context.hj = vendor;
    const first = h.tracker();
    expect(first.q).toBe(originalQueue);
    expect(Reflect.ownKeys(first)).toEqual(Reflect.ownKeys(vendor));
    expect(Object.getOwnPropertyDescriptor(first, "version")).toEqual(
      Object.getOwnPropertyDescriptor(vendor, "version")
    );
    expect(first[marker]).toBe(vendor[marker]);
    expect(Reflect.apply(first, receiver, ["event", "lp_viewed"])).toBe(result);
    expect(vendor.mock.contexts).toEqual([receiver]);
    expect(vendor.mock.calls).toEqual([["event", "lp_viewed"]]);

    const replacementQueue: unknown[][] = [];
    first.q = replacementQueue;
    expect(vendor.q).toBe(replacementQueue);
    const replacement = Object.assign(vi.fn(), { q: replacementQueue });
    h.context.hj = replacement;
    const second = h.tracker();
    expect(second).not.toBe(replacement);
    expect(second).not.toBe(first);
    expect(second.q).toBe(replacementQueue);
    second("identify", null, {
      contentsquare_replay_link: "vendorrecordinglink",
    });
    second("event", "payment_success", {});
    expect(replacement).not.toHaveBeenCalled();
    second("event", "payment_success");
    expect(replacement.mock.calls).toEqual([["event", "payment_success"]]);
    h.assertNoForbiddenAccess();
  });

  it("cannot bypass the permanent hj accessor by deleting it or redefining data or accessor properties", async () => {
    const h = await activated();
    const descriptor = Object.getOwnPropertyDescriptor(h.context, "hj")!;
    const bypass = vi.fn();
    expect(descriptor).toMatchObject({
      get: expect.any(Function),
      set: expect.any(Function),
      enumerable: true,
      configurable: false,
    });
    expect(Reflect.deleteProperty(h.context, "hj")).toBe(false);
    expect(Reflect.defineProperty(h.context, "hj", { value: bypass })).toBe(
      false
    );
    expect(Reflect.defineProperty(h.context, "hj", { get: () => bypass })).toBe(
      false
    );
    expect(Reflect.defineProperty(h.context, "hj", { set: bypass })).toBe(
      false
    );
    expect(
      Reflect.defineProperty(h.context, "hj", { configurable: true })
    ).toBe(false);
    expect(() =>
      Object.defineProperty(h.context, "hj", { value: bypass })
    ).toThrow();
    // Node's contextified global returns false even for a strict-mode delete.
    expect(
      runInContext('"use strict"; delete window.hj;', h.context, {
        timeout: 1_000,
      })
    ).toBe(false);
    expect(
      runInContext(
        'Reflect.defineProperty(window, "hj", {value: function () {}})',
        h.context,
        { timeout: 1_000 }
      )
    ).toBe(false);
    expect(Object.getOwnPropertyDescriptor(h.context, "hj")).toEqual(
      descriptor
    );

    // The original setter still only exposes a gated Proxy, not the assigned target.
    descriptor.set!.call(h.context, bypass);
    h.context.hj("identify", null, {
      contentsquare_replay_link: "vendorrecordinglink",
    });
    h.context.hj("event", "lp_viewed", {});
    expect(bypass).not.toHaveBeenCalled();
    h.context.hj("event", "lp_viewed");
    expect(bypass.mock.calls).toEqual([["event", "lp_viewed"]]);
    h.assertNoForbiddenAccess();
  });

  it("rejects non-function replacements without exposing an alternate tracker or coercing them", async () => {
    const h = await activated();
    const access = vi.fn(() => {
      throw new Error("Never coerce a non-function tracker");
    });
    const descriptor = Object.getOwnPropertyDescriptor(h.context, "hj");
    for (const value of [
      undefined,
      null,
      false,
      1,
      "tracker",
      [],
      { toString: access },
    ]) {
      h.context.hj = value;
      expect(h.tracker()).toBeUndefined();
      expect(() => h.emit({ event: "lp_viewed" })).not.toThrow();
      expect(Object.getOwnPropertyDescriptor(h.context, "hj")).toEqual(
        descriptor
      );
    }
    expect(access).not.toHaveBeenCalled();
    const vendor = Object.assign(vi.fn(), { scriptLoaded: true });
    h.context.hj = vendor;
    h.context.hj("identify", null, {
      contentsquare_replay_link: "vendorrecordinglink",
    });
    expect(vendor).not.toHaveBeenCalled();
    h.emit({ event: "lp_viewed" });
    expect(vendor.mock.calls).toEqual([["event", "lp_viewed"]]);
    h.assertNoForbiddenAccess();
  });

  it.each(["End button", "expiry"])(
    "denies captured and late replacement tracker calls after %s, and late loader errors cannot overwrite ended",
    async reason => {
      const h = await activated({ info: authInfo(NOW, 1_000) });
      const stub = h.tracker();
      const queue = stub.q;
      const before = h.calls();
      const vendor = vi.fn();
      h.context.hj = vendor;
      const capturedVendor = h.tracker();
      capturedVendor("event", "lp_viewed");
      expect(vendor.mock.calls).toEqual([["event", "lp_viewed"]]);
      vendor.mockClear();

      if (reason === "End button") {
        const end = descendants(h.funnel).find(
          element =>
            element.tagName === "BUTTON" &&
            element.textContent === "End Hotjar test"
        )!;
        end.dispatchEvent({ type: "click" });
      } else {
        h.advance(1_000);
      }
      const ended = h.api.status();
      expect(ended).toMatchObject({ authorized: false, state: "ended" });
      expect(h.location.replace).toHaveBeenCalledOnce();
      for (const name of TRACKER_NAMES) {
        stub("event", name);
        capturedVendor("event", name);
      }
      capturedVendor("identify", null, {
        contentsquare_replay_link: "vendorrecordinglink",
      });
      h.emit({ event: "payment_success" });
      expect(queue.map((call: unknown[]) => Array.from(call))).toEqual(before);
      expect(vendor).not.toHaveBeenCalled();

      const lateVendor = vi.fn();
      h.context.hj = lateVendor;
      expect(h.tracker()).not.toBe(lateVendor);
      for (const name of TRACKER_NAMES) h.context.hj("event", name);
      h.context.hj("identify", null, {
        contentsquare_replay_link: "vendorrecordinglink",
      });
      expect(lateVendor).not.toHaveBeenCalled();
      for (const type of ["error", "load", "error"]) {
        h.loaderScripts()[0].dispatchEvent({ type });
        expect(h.api.status()).toEqual(ended);
      }
      h.ready();
      h.load();
      expect(h.api.status()).toEqual(ended);
      expect(h.loaderScripts()).toHaveLength(1);
      expect(h.timers.size).toBe(0);
      expect(h.location.replace).toHaveBeenCalledOnce();
      h.assertNoForbiddenAccess();
    }
  );

  it.each(["dummy before authorization", "authorization before dummy"])(
    "requires authorization, fixed dummy readiness, then SDK readiness in order: %s",
    async order => {
      let resolveQuery!: (info: unknown) => void;
      const h = fixture({
        query: () =>
          new Promise(resolve => {
            resolveQuery = resolve;
          }),
      });
      h.emit({ event: "lp_viewed" });
      await flushAuthorization();
      if (order === "dummy before authorization") {
        h.ready();
        h.assertNoTracker();
        resolveQuery(authInfo());
        await flushAuthorization();
      } else {
        resolveQuery(authInfo());
        await flushAuthorization();
        expect(h.api.status()).toMatchObject({
          authorized: true,
          state: "waiting_for_demo",
        });
        h.assertNoTracker("waiting");
        h.ready();
      }
      expect(h.api.status()).toMatchObject({
        authorized: true,
        recordingRequested: true,
        state: "recording_requested",
      });
      expect(h.loaderScripts()).toHaveLength(1);
      expect(h.calls()).toEqual([]);
      const vendor = Object.assign(vi.fn(), { scriptLoaded: false });
      h.context.hj = vendor;
      h.emit({ event: "form_started" });
      // Script load and truthy non-boolean flags are not SDK readiness.
      h.loaderScripts()[0].dispatchEvent({ type: "load" });
      for (const flag of [undefined, false, 1, "true"]) {
        h.context.hj.scriptLoaded = flag;
        h.advance(100);
        expect(vendor).not.toHaveBeenCalled();
      }
      h.context.hj.scriptLoaded = true;
      h.advance(100);
      expect(vendor.mock.calls).toEqual([
        ["event", "qa_masking_test"],
        ["event", "lp_viewed"],
        ["event", "form_started"],
      ]);
      h.emit({ event: "payment_success" });
      h.ready();
      h.load();
      h.advance(500);
      expect(vendor.mock.calls).toEqual([
        ["event", "qa_masking_test"],
        ["event", "lp_viewed"],
        ["event", "form_started"],
        ["event", "payment_success"],
      ]);
      expect(h.query).toHaveBeenCalledOnce();
      expect(h.loaderScripts()).toHaveLength(1);
      expect([...h.timers.values()].map(timer => timer.delay)).toEqual([
        MAX_DURATION,
      ]);
      h.assertNoForbiddenAccess();
    }
  );

  it("holds the QA marker and every queued fixed event until SDK readiness, then flushes exactly once in original order", async () => {
    const h = fixture();
    const beforeStart = NEUTRAL_NAMES.slice(0, 20);
    const afterStart = NEUTRAL_NAMES.slice(20);
    for (const name of beforeStart) h.emit({ event: name });
    h.ready();
    await flushAuthorization();
    expect(h.calls()).toEqual([]);
    const vendor = Object.assign(vi.fn(), { scriptLoaded: false });
    h.context.hj = vendor;
    for (const name of afterStart) h.emit({ event: name });
    h.emit({
      event: "lp_viewed",
      properties: { email: "SYNTHETIC_NOT_DUMMY" },
    });
    h.emit({ event: "identify" });
    for (let index = 0; index < 10; index++) h.advance(100);
    expect(vendor).not.toHaveBeenCalled();
    h.context.hj.scriptLoaded = true;
    h.advance(100);
    expect(vendor.mock.calls).toEqual(
      TRACKER_NAMES.map(name => ["event", name])
    );
    h.advance(1_000);
    h.ready();
    h.load();
    expect(vendor.mock.calls).toEqual(
      TRACKER_NAMES.map(name => ["event", name])
    );
    h.assertNoForbiddenAccess();
  });

  it("waits for both one-app pageview and shared-queue activation and delivers the QA marker first exactly once", async () => {
    const h = fixture();
    for (const name of NEUTRAL_NAMES.slice(0, 20)) h.emit({ event: name });
    h.ready();
    await flushAuthorization();
    const queue = h.tracker().q;
    expect(Array.isArray(queue)).toBe(true);
    expect(queue).toEqual([]);
    expect(h.tracker().scriptLoaded).toBeUndefined();
    expect(
      runInContext("hj.q.push === Array.prototype.push", h.context, {
        timeout: 1_000,
      })
    ).toBe(true);
    for (const name of NEUTRAL_NAMES.slice(20)) h.emit({ event: name });
    h.advance(100);
    expect(queue).toEqual([]);

    const vendorPush = vi.fn((call: unknown[]) => 1);
    queue.push = vendorPush;
    h.advance(100);
    expect(vendorPush).not.toHaveBeenCalled();
    h.context._uxa[0][1]();
    h.advance(100);
    expect(h.tracker().q).toBe(queue);
    expect(h.tracker().scriptLoaded).toBeUndefined();
    expect(vendorPush.mock.calls.map(([call]) => Array.from(call))).toEqual(
      TRACKER_NAMES.map(name => ["event", name])
    );
    h.context.hj("identify", null, {
      contentsquare_replay_link: "vendorrecordinglink",
    });
    h.context.hj("event", "lp_viewed", {});
    h.advance(1_000);
    h.ready();
    h.load();
    expect(vendorPush).toHaveBeenCalledTimes(41);
    h.emit({ event: "payment_success" });
    expect(vendorPush.mock.calls.map(([call]) => Array.from(call))).toEqual([
      ...TRACKER_NAMES.map(name => ["event", name]),
      ["event", "payment_success"],
    ]);
    h.assertNoForbiddenAccess();
  });

  it("holds events when the pageview callback arrives before hj activation and ignores all callback context", async () => {
    const h = fixture();
    h.emit({ event: "lp_viewed" });
    h.ready();
    await flushAuthorization();
    const contextAccess = vi.fn(() => {
      throw new Error("Readiness must not inspect vendor identifiers or properties");
    });
    const privateContext = new Proxy({}, { get: contextAccess, ownKeys: contextAccess });
    h.context._uxa[0][1](privateContext);
    h.advance(100);
    expect(h.calls()).toEqual([]);
    const vendorPush = vi.fn((call: unknown[]) => 1);
    h.tracker().q.push = vendorPush;
    h.advance(100);
    expect(vendorPush.mock.calls.map(([call]) => Array.from(call))).toEqual([
      ["event", "qa_masking_test"], ["event", "lp_viewed"],
    ]);
    h.context._uxa[0][1](privateContext);
    h.advance(1_000);
    expect(vendorPush).toHaveBeenCalledTimes(2);
    expect(contextAccess).not.toHaveBeenCalled();
    h.assertNoForbiddenAccess();
  });

  it.each(["End button", "expiry"])(
    "cannot flush a held one-app queue if its push becomes active after %s",
    async reason => {
      const h = fixture({ info: authInfo(NOW, 1_000) });
      h.emit({ event: "lp_viewed" });
      h.ready();
      await flushAuthorization();
      const tracker = h.tracker();
      const queue = tracker.q;
      const poll = [...h.timers.values()].find(timer => timer.delay === 100)!;
      if (reason === "End button") {
        const end = descendants(h.funnel).find(
          element =>
            element.tagName === "BUTTON" &&
            element.textContent === "End Hotjar test"
        )!;
        end.dispatchEvent({ type: "click" });
      } else {
        h.advance(1_000);
      }
      const vendorPush = vi.fn();
      queue.push = vendorPush;
      h.context._uxa[0][1]();
      poll.callback();
      tracker("event", "qa_masking_test");
      h.emit({ event: "payment_success" });
      h.loaderScripts()[0].dispatchEvent({ type: "error" });
      expect(vendorPush).not.toHaveBeenCalled();
      expect(h.api.status()).toMatchObject({
        authorized: false,
        state: "ended",
      });
      expect(h.timers.size).toBe(0);
      h.assertNoForbiddenAccess();
    }
  );

  it("times out SDK readiness after 60 seconds without delivering any queued or future events to an unready vendor", async () => {
    const h = fixture();
    h.emit({ event: "lp_viewed" });
    h.ready();
    await flushAuthorization();
    const vendor = Object.assign(vi.fn(), { scriptLoaded: false });
    h.context.hj = vendor;
    h.emit({ event: "form_started" });
    for (let index = 0; index < 599; index++) h.advance(100);
    expect(h.api.status()).toMatchObject({ state: "recording_requested" });
    expect(vendor).not.toHaveBeenCalled();
    h.advance(100);
    expect(h.api.status()).toMatchObject({ state: "load_failed" });
    expect(h.location.replace).not.toHaveBeenCalled();
    expect(
      h.setTimeout.mock.calls.filter(([, delay]) => delay === 100)
    ).toHaveLength(600);
    expect([...h.timers.values()].map(timer => timer.delay)).toEqual([
      MAX_DURATION,
    ]);
    for (const name of NEUTRAL_NAMES) h.emit({ event: name });
    h.advance(1_000);
    expect(vendor).not.toHaveBeenCalled();
    expect(h.loaderScripts()).toHaveLength(1);
    h.assertNoForbiddenAccess();
  });

  it.each(["End button", "expiry"])(
    "clears both timers and prevents a pending SDK queue from flushing after %s",
    async reason => {
      const h = fixture({ info: authInfo(NOW, 1_000) });
      h.emit({ event: "lp_viewed" });
      h.ready();
      await flushAuthorization();
      const vendor = Object.assign(vi.fn(), { scriptLoaded: false });
      h.context.hj = vendor;
      h.emit({ event: "form_started" });
      const deadlineId = [...h.timers].find(
        ([, timer]) => timer.delay === 1_000
      )![0];
      const [pollId, poll] = [...h.timers].find(
        ([, timer]) => timer.delay === 100
      )!;
      expect(h.timers.size).toBe(2);
      if (reason === "End button") {
        const end = descendants(h.funnel).find(
          element =>
            element.tagName === "BUTTON" &&
            element.textContent === "End Hotjar test"
        )!;
        end.dispatchEvent({ type: "click" });
      } else {
        h.advance(1_000);
      }
      expect(h.clearTimeout).toHaveBeenCalledWith(deadlineId);
      expect(h.clearTimeout).toHaveBeenCalledWith(pollId);
      expect(h.timers.size).toBe(0);
      const ended = h.api.status();
      expect(ended).toMatchObject({ authorized: false, state: "ended" });
      h.context.hj.scriptLoaded = true;
      // Model an already-dispatched poll arriving after cancellation.
      poll.callback();
      h.emit({ event: "payment_success" });
      h.ready();
      h.load();
      h.loaderScripts()[0].dispatchEvent({ type: "error" });
      h.advance(1_000);
      expect(vendor).not.toHaveBeenCalled();
      expect(h.api.status()).toEqual(ended);
      expect(h.timers.size).toBe(0);
      expect(h.location.replace).toHaveBeenCalledOnce();
      expect(h.loaderScripts()).toHaveLength(1);
      h.assertNoForbiddenAccess();
    }
  );

  it("integrates with the existing neutral helper without making that helper an enabling API", async () => {
    const h = await activated({ neutralHelper: true });
    for (const name of NEUTRAL_NAMES)
      expect(h.context.MmdTirzepatideLpNeutralEvents.emit(name)).toBe(false);
    expect(h.calls()).toEqual(TRACKER_NAMES.map(name => ["event", name]));
    expect(h.context.MmdTirzepatideLpNeutralEvents.status()).toEqual({
      siteId: SITE,
      recording: false,
      forwarding: false,
    });
    h.assertNoForbiddenAccess();
  });

  it("rejects unlisted names, event properties, symbols, coercion and accessors without reading them", async () => {
    const h = await activated();
    const accessor = vi.fn(() => {
      throw new Error("Never read event properties");
    });
    const accessorEvent = Object.defineProperty({}, "event", {
      enumerable: true,
      get: accessor,
    });
    const accessorProperty = Object.defineProperty(
      { event: "lp_viewed" },
      "email",
      { get: accessor }
    );
    const symbolProperty = {
      event: "lp_viewed",
      [Symbol("SYNTHETIC_PRIVATE")]: "SYNTHETIC_NOT_DUMMY",
    };
    const hiddenProperty = Object.defineProperty(
      { event: "lp_viewed" },
      "properties",
      { value: { email: "SYNTHETIC_NOT_DUMMY" } }
    );
    const inheritedEvent = Object.create({ event: "lp_viewed" });
    const coerce = { toString: accessor, valueOf: accessor };
    const invalidDetails: unknown[] = [
      null,
      undefined,
      false,
      true,
      1,
      "lp_viewed",
      [],
      ["lp_viewed"],
      {},
      inheritedEvent,
      accessorEvent,
      accessorProperty,
      symbolProperty,
      hiddenProperty,
      { event: "lp_viewed", properties: {} },
      { event: "lp_viewed", email: "SYNTHETIC_NOT_DUMMY" },
      { event: "lp_viewed", token: "SYNTHETIC_CAPABILITY" },
      { event: coerce },
      ...[
        undefined,
        null,
        false,
        1,
        {},
        [],
        new String("lp_viewed"),
        Symbol("lp_viewed"),
        () => "lp_viewed",
      ].map(event => ({ event })),
      ...[
        "",
        "identify",
        "event",
        "user_attributes",
        "page_view",
        "LP_VIEWED",
        " lp_viewed",
        "lp_viewed ",
        "screen_step_00",
        "screen_step_1",
        "screen_step_25",
        "screen_step_99",
        "screen_step_001",
        "screen_step_01\n",
        "screen_nextsteps",
        "screen_next_steps?email=SYNTHETIC_NOT_DUMMY",
        "toString",
        "constructor",
        "__proto__",
        "hasOwnProperty",
        "valueOf",
        "__defineGetter__",
        "q-name",
        "v-checkout",
        "qa_masking_test",
      ].map(event => ({ event })),
    ];
    for (const detail of invalidDetails)
      expect(() => h.emit(detail)).not.toThrow();
    expect(accessor).not.toHaveBeenCalled();
    expect(h.calls()).toEqual([["event", "qa_masking_test"]]);
    h.emit({ event: "lp_viewed" });
    expect(h.calls().at(-1)).toEqual(["event", "lp_viewed"]);
    h.assertNoForbiddenAccess();
  });

  it("validates queued pre-authorization events too, and never forwards arbitrary properties", async () => {
    const h = fixture();
    const access = vi.fn(() => {
      throw new Error("Never evaluate an accessor");
    });
    h.emit({
      event: "lp_viewed",
      properties: { email: "SYNTHETIC_NOT_DUMMY" },
    });
    h.emit(Object.defineProperty({}, "event", { get: access }));
    h.emit({ event: "identify" });
    for (const name of NEUTRAL_NAMES) h.emit({ event: name });
    h.ready();
    await flushAuthorization();
    expect(access).not.toHaveBeenCalled();
    expect(h.calls()).toEqual([]);
    h.sdkReady();
    expect(h.calls()).toEqual(TRACKER_NAMES.map(name => ["event", name]));
    h.assertNoForbiddenAccess();
  });

  it.each(["ready first", "authorization first"])(
    "requests exactly one property 6736717 loader: %s",
    async order => {
      const h = fixture();
      if (order === "ready first") h.ready();
      await flushAuthorization();
      h.ready();
      expect(h.calls()).toEqual([]);
      h.sdkReady();
      const api = h.api,
        globals = Object.getOwnPropertyNames(h.context);
      for (let index = 0; index < 5; index++) {
        h.ready();
        h.load();
      }
      await flushAuthorization();
      expect(h.context[GLOBAL]).toBe(api);
      expect(Object.getOwnPropertyNames(h.context)).toEqual(globals);
      expect(h.query).toHaveBeenCalledOnce();
      expect(h.hjWrite).not.toHaveBeenCalled();
      expect(Object.getOwnPropertyDescriptor(h.context, "hj")).toMatchObject({
        get: expect.any(Function),
        set: expect.any(Function),
        enumerable: true,
        configurable: false,
      });
      expect(h.settingsWrite).toHaveBeenCalledOnce();
      expect(h.settings()).toEqual({ hjid: SITE, hjsv: 6 });
      expect(h.document.head.appendChild).toHaveBeenCalledOnce();
      expect(h.loaderScripts()).toHaveLength(1);
      const loader = h.loaderScripts()[0];
      expect(loader.id).toBe("mmd-tirz-hotjar-qa-loader");
      expect(loader.src).toBe(LOADER_URL);
      expect(loader.async).toBe(true);
      expect(h.calls()).toEqual([["event", "qa_masking_test"]]);
      expect(h.setTimeout.mock.calls.map(([, delay]) => delay)).toEqual([
        ...(order === "authorization first" ? [100] : []),
        MAX_DURATION,
        100,
      ]);
      expect(h.observers).toHaveLength(1);
      expect(
        h.windowTarget.addEventListener.mock.calls.map(([type]) => type)
      ).toEqual([NEUTRAL, READY]);
      h.assertNoForbiddenAccess();
    }
  );

  it.each([
    ["hj function", () => ({ hj: vi.fn() })],
    ["hj queue", () => ({ hj: [] })],
    ["Contentsquare array", () => ({ uxa: [] })],
    ["Contentsquare function", () => ({ uxa: vi.fn() })],
    [
      "existing Hotjar script",
      () => ({
        scriptSrc: "https://static.hotjar.com/c/hotjar-6736717.js?sv=6",
      }),
    ],
    [
      "other Hotjar property",
      () => ({
        scriptSrc: "https://static.hotjar.com/c/hotjar-1111111.js?sv=6",
      }),
    ],
    [
      "existing Contentsquare script",
      () => ({
        scriptSrc: "https://t.contentsquare.net/uxa/SYNTHETIC_SITE.js",
      }),
    ],
  ] as const)(
    "refuses to adopt or duplicate a preexisting %s",
    async (_name, makePreexisting) => {
      const preexisting = makePreexisting();
      const h = fixture({ preexisting });
      h.ready();
      await flushAuthorization();
      h.ready();
      h.emit({ event: "lp_viewed" });
      expect(h.api.status()).toMatchObject({
        authorized: false,
        recordingRequested: false,
        state: "refused",
      });
      if ("hj" in preexisting && typeof preexisting.hj === "function")
        expect(preexisting.hj).not.toHaveBeenCalled();
      if ("uxa" in preexisting && typeof preexisting.uxa === "function")
        expect(preexisting.uxa).not.toHaveBeenCalled();
      h.assertNoTracker();
    }
  );

  it.each([
    "/assets/tirzepatide-lp-hotjar-test.js",
    "https://example.invalid/assets/tirzepatide-lp-hotjar-test.js",
  ])(
    "does not mistake the local QA helper %s for a vendor tracker",
    async scriptSrc => {
      const h = await activated({ preexisting: { scriptSrc } });
      expect(
        h.document.head.children.filter(element => element.tagName === "SCRIPT")
      ).toHaveLength(2);
      expect(h.loaderScripts()).toHaveLength(1);
      expect(h.loaderScripts()[0].src).toBe(LOADER_URL);
      expect(h.calls()).toEqual([["event", "qa_masking_test"]]);
      h.assertNoForbiddenAccess();
    }
  );

  it("locks and masks all non-choice funnel inputs and textareas but preserves fixed choices", async () => {
    const h = fixture();
    const freeTextTypes = [
      "text",
      "email",
      "tel",
      "number",
      "date",
      "datetime-local",
      "time",
      "month",
      "week",
      "password",
      "search",
      "url",
      "hidden",
      "file",
      "range",
      "color",
    ];
    const locked = freeTextTypes.map(type => {
      const input = new LocalElement("INPUT");
      input.type = type;
      h.funnel.appendChild(input);
      return input;
    });
    const textarea = new LocalElement("TEXTAREA");
    textarea.type = "textarea";
    h.funnel.appendChild(textarea);
    locked.push(textarea);
    const choices = ["checkbox", "radio", "button", "submit"].map(type => {
      const input = new LocalElement("INPUT");
      input.type = type;
      h.funnel.appendChild(input);
      return input;
    });
    const select = new LocalElement("SELECT");
    select.type = "select-one";
    h.funnel.appendChild(select);
    choices.push(select);
    const outside = new LocalElement("INPUT");
    outside.type = "text";
    h.document.body.appendChild(outside);
    h.ready();
    await flushAuthorization();
    for (const input of [...Object.values(h.fields), ...locked]) {
      expect(input.readOnly, input.type).toBe(true);
      expect(input.hasAttribute("data-hj-suppress"), input.type).toBe(true);
      expect(input.hasAttribute("data-cs-mask"), input.type).toBe(true);
    }
    for (const input of [...choices, outside])
      expect(input.readOnly, input.type).toBe(false);
    for (const [id, value] of Object.entries(DUMMY))
      expect(h.fields[id as keyof typeof DUMMY].value).toBe(value);
    expect(h.observers).toHaveLength(1);
    expect(h.observers[0].observe).toHaveBeenCalledWith(h.funnel, {
      childList: true,
      subtree: true,
    });
    h.assertNoForbiddenAccess();
  });

  it("the subtree observer locks dynamically added nested text inputs and textareas", async () => {
    const h = await activated();
    const row = new LocalElement("DIV"),
      text = new LocalElement("INPUT"),
      textarea = new LocalElement("TEXTAREA");
    text.type = "text";
    textarea.type = "textarea";
    row.appendChild(text);
    row.appendChild(textarea);
    const checkbox = new LocalElement("INPUT");
    checkbox.type = "checkbox";
    row.appendChild(checkbox);
    h.funnel.appendChild(row);
    h.observers[0].callback();
    for (const input of [text, textarea]) {
      expect(input.readOnly).toBe(true);
      expect(input.hasAttribute("data-hj-suppress")).toBe(true);
      expect(input.hasAttribute("data-cs-mask")).toBe(true);
    }
    expect(checkbox.readOnly).toBe(false);
    expect(h.loaderScripts()).toHaveLength(1);
    h.assertNoForbiddenAccess();
  });

  it("blocks beforeinput within the active dummy funnel only, and stops blocking when ended", async () => {
    const h = await activated();
    const preventDefault = vi.fn();
    h.document.dispatchEvent({
      type: "beforeinput",
      target: h.fields.fFirst,
      preventDefault,
    });
    expect(preventDefault).toHaveBeenCalledOnce();
    expect(h.document.addEventListener).toHaveBeenCalledWith(
      "beforeinput",
      expect.any(Function),
      true
    );
    const outside = new LocalElement("INPUT");
    h.document.body.appendChild(outside);
    h.document.dispatchEvent({
      type: "beforeinput",
      target: outside,
      preventDefault,
    });
    h.document.dispatchEvent({ type: "beforeinput", preventDefault });
    expect(preventDefault).toHaveBeenCalledOnce();
    const end = descendants(h.funnel).find(
      element =>
        element.tagName === "BUTTON" &&
        element.textContent === "End Hotjar test"
    )!;
    end.dispatchEvent({ type: "click" });
    h.document.dispatchEvent({
      type: "beforeinput",
      target: h.fields.fFirst,
      preventDefault,
    });
    expect(preventDefault).toHaveBeenCalledOnce();
    h.assertNoForbiddenAccess();
  });

  it("shows a dummy-only QA warning and End action without exposing a capability", async () => {
    const h = await activated();
    for (const banner of [h.banner, h.landingBanner])
      expect(banner.textContent).toBe(
        "DEMO DATA — SANDBOX · HOTJAR QA TEST · Dummy data only"
      );
    const note = descendants(h.funnel).find(
      element => element.className === "demo-note"
    )!;
    expect(note.textContent).toBe("Dummy masking test only. ");
    expect(note.style.cssText).toContain("font-size:13px");
    expect(note.style.cssText).toContain("padding:8px 12px");
    const end = note.children.find(element => element.tagName === "BUTTON")!;
    expect(end.type).toBe("button");
    expect(end.textContent).toBe("End Hotjar test");
    expect(end.style.cssText).toContain("background:#003B3E;color:white");
    expect(end.listeners.get("click")).toHaveLength(1);
    h.assertNoForbiddenAccess();
  });

  it.each(["End button", "expiry"])(
    "ends via %s with full-document replace to ordinary prefilled demo",
    async reason => {
      const h = await activated({ info: authInfo(NOW, 1_000) });
      const timerId = [...h.timers.keys()][0];
      const before = h.calls();
      if (reason === "End button") {
        const end = descendants(h.funnel).find(
          element =>
            element.tagName === "BUTTON" &&
            element.textContent === "End Hotjar test"
        )!;
        end.dispatchEvent({ type: "click" });
      } else {
        h.advance(999);
        expect(h.location.replace).not.toHaveBeenCalled();
        h.advance(1);
      }
      expect(h.location.replace).toHaveBeenCalledOnce();
      expect(h.location.replace).toHaveBeenCalledWith(END_URL);
      expect(h.api.status()).toMatchObject({
        authorized: false,
        state: "ended",
      });
      expect(h.clearTimeout).toHaveBeenCalledWith(timerId);
      expect(h.timers.size).toBe(0);
      expect(h.observers[0].disconnect).toHaveBeenCalledOnce();
      expect(h.observers[0].disconnected).toBe(true);
      h.emit({ event: "payment_success" });
      h.ready();
      h.load();
      expect(h.calls()).toEqual(before);
      expect(h.loaderScripts()).toHaveLength(1);
      h.loaderScripts()[0].dispatchEvent({ type: "load" });
      expect(h.api.status()).toMatchObject({
        authorized: false,
        state: "ended",
      });
      h.assertNoForbiddenAccess();
      // The navigation lands in a new standalone document with no server permission.
      const next = fixture({ info: null, search: "?prefill=demo" });
      next.ready();
      await flushAuthorization();
      expect(next.api.status()).toMatchObject({
        authorized: false,
        recordingRequested: false,
      });
      next.assertNoTracker();
    }
  );

  it("exposes only an immutable status snapshot, never a public activation or forwarding global", async () => {
    const h = fixture({ info: null });
    await flushAuthorization();
    expect(
      Object.getOwnPropertyNames(h.context).filter(
        key => !h.initialGlobals.includes(key)
      )
    ).toEqual([GLOBAL]);
    expect(Reflect.ownKeys(h.api)).toEqual(["status"]);
    expect(Object.isFrozen(h.api)).toBe(true);
    expect(Object.getOwnPropertyDescriptor(h.context, GLOBAL)).toMatchObject({
      value: h.api,
      writable: false,
      configurable: false,
    });
    const status = h.api.status();
    expect(Reflect.ownKeys(status).sort()).toEqual([
      "authorized",
      "recordingRequested",
      "siteId",
      "state",
    ]);
    expect(Object.isFrozen(status)).toBe(true);
    expect(h.api.status()).not.toBe(status);
    for (const key of ["authorized", "recordingRequested", "enabled"])
      expect(Reflect.set(status, key, true)).toBe(false);
    expect(Reflect.set(h.api, "enable", () => true)).toBe(false);
    expect(Reflect.set(h.api, "status", () => authInfo())).toBe(false);
    expect(Reflect.set(h.context, GLOBAL, { enabled: true })).toBe(false);
    expect(Reflect.deleteProperty(h.context, GLOBAL)).toBe(false);
    expect(() =>
      runInContext(`"use strict"; ${GLOBAL}.authorized = true;`, h.context, {
        timeout: 1_000,
      })
    ).toThrow();
    h.ready(authInfo());
    h.emit({ event: "lp_viewed" });
    expect(h.api.status()).toMatchObject({
      authorized: false,
      recordingRequested: false,
    });
    h.assertNoTracker();
  });

  it("never identifies, sets user attributes, reads a capability, touches storage, or calls a provider", async () => {
    const h = await activated({ neutralHelper: true });
    for (const name of NEUTRAL_NAMES)
      h.context.MmdTirzepatideLpNeutralEvents.emit(name);
    h.api.status();
    h.loaderScripts()[0].dispatchEvent({ type: "load" });
    expect(h.api.status()).toMatchObject({ state: "recording" });
    expect(
      h
        .calls()
        .every(
          call =>
            call.length === 2 &&
            call[0] === "event" &&
            TRACKER_NAMES.includes(call[1] as string)
        )
    ).toBe(true);
    expect(Reflect.ownKeys(h.tracker())).toEqual([
      "length",
      "name",
      "prototype",
      "q",
      "scriptLoaded",
    ]);
    const executable = recorderSource
      .replace(/\/\*[\s\S]*?\*\//g, "")
      .replace(/^\s*\/\/.*$/gm, "");
    expect(executable).not.toMatch(
      /\b(?:identify|user_attributes|userAttributes|setUserProperties|localStorage|sessionStorage|indexedDB|sendBeacon|fetch|XMLHttpRequest|paymentToken|demoToken|token)\b/
    );
    h.assertNoForbiddenAccess();
  });
});
