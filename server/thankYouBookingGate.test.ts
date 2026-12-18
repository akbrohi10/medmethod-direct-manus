import { readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { runInNewContext } from "node:vm";
import ts from "typescript";
import { describe, expect, it, vi } from "vitest";
import { homepagePayPalDemoConfirmationRequested } from "../shared/homepagePayPalDemo";
import { beforeThankYouBookingGate } from "./fixtures/thankYouBookingGate";
import { beforeThankYouBookingNotice } from "./fixtures/thankYouBookingNotice";
import { beforeThankYouBookingHistoryGate } from "./fixtures/thankYouBookingHistoryGate";
import fixture from "./fixtures/thank-you-booking-gate.json";

const FILE = "client/src/pages/ThankYou.tsx";
const source = beforeThankYouBookingHistoryGate(FILE, readFileSync(FILE, "utf8"));
const detector = readFileSync("client/src/lib/metaScheduleBooking.ts", "utf8");
const INTAKE = "https://intake.medmethoddirect.com/my-intake";
const UI_KEY = "medmethod:physician-booking-confirmed:v1";
const DONE = "mmd_meta_schedule_completed_v1";
const DEPOSIT = "medmethod:appointment-deposit-conversion-fired";
const ORIGIN = "https://link.sendmeapro.com";
const ID = "Ew0Y6y4FVcwaZeb9Y826";
const VALID = ["msgsndr-booking-complete", { calendarId: ID, fingerprint: "qa-only-receipt" }];
function nodes(tree: any): any[] {
  if (Array.isArray(tree)) return tree.flatMap(nodes);
  return !tree || typeof tree !== "object" ? [] : [tree, ...nodes(tree.props?.children)];
}
function text(tree: any): string {
  if (Array.isArray(tree)) return tree.map(text).join("");
  if (typeof tree === "string" || typeof tree === "number") return String(tree);
  return tree && typeof tree === "object" ? text(tree.props?.children) : "";
}
const transpile = (value: string) => ts.transpileModule(value, { compilerOptions: {
  target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.React,
} }).outputText;

type Options = { search?: string; path?: string; denied?: boolean; reduced?: boolean; analytics?: boolean; stored?: Array<[string, string]> };
function harness(options: Options = {}) {
  const storage = new Map(options.stored ?? []);
  const getItem = vi.fn((key: string) => { if (options.denied) throw Error("denied"); return storage.get(key) ?? null; });
  const setItem = vi.fn((key: string, value: string) => { if (options.denied) throw Error("denied"); storage.set(key, value); });
  const listeners = new Set<Function>(), timers = new Map<number, Function>();
  let nextTimer = 0;
  const schedule = vi.fn(() => options.analytics === true);
  const window: any = {
    location: { pathname: options.path ?? "/thank-you", search: options.search ?? "", hash: "" },
    sessionStorage: { getItem, setItem }, dataLayer: { push: vi.fn() },
    MmdMetaLead: options.analytics === undefined ? undefined : { schedule },
    matchMedia: vi.fn(() => ({ matches: !!options.reduced })),
    addEventListener: vi.fn((name: string, handler: Function) => { if (name === "message") listeners.add(handler); }),
    removeEventListener: vi.fn((name: string, handler: Function) => { if (name === "message") listeners.delete(handler); }),
    setTimeout: vi.fn((fn: Function) => { const id = ++nextTimer; timers.set(id, fn); return id; }),
    clearTimeout: vi.fn((id: number) => timers.delete(id)),
  };
  const frame: any = { contentWindow: {}, src: `${ORIGIN}/widget/booking/${ID}` };
  let liveFrame: any = frame;
  const document = { querySelector: vi.fn(() => liveFrame) };
  const values: any[] = [], refs: any[] = [], deps: any[][] = [], cleanups: any[] = [];
  const dom = new Map<string, any>();
  let stateIndex = 0, refIndex = 0, effectIndex = 0, pending: Array<[number, Function]> = [];
  const react = {
    Fragment: "Fragment",
    createElement: (type: any, props: any, ...children: any[]) => ({ type, props: { ...props, children } }),
    useState: (initial: any) => {
      const i = stateIndex++;
      if (!(i in values)) values[i] = typeof initial === "function" ? initial() : initial;
      return [values[i], (value: any) => { values[i] = typeof value === "function" ? value(values[i]) : value; }];
    },
    useRef: (initial: any) => { const i = refIndex++; return refs[i] ?? (refs[i] = { current: initial }); },
    useEffect: (effect: Function, next: any[]) => {
      const i = effectIndex++;
      if (!deps[i] || next.some((v, j) => v !== deps[i][j])) pending.push([i, effect]);
      deps[i] = [...next];
    },
  };
  const bookingExports: any = {};
  runInNewContext(transpile(detector), { exports: bookingExports, window, document, URL });
  const theme = vi.fn();
  const modules: Record<string, any> = {
    react: { __esModule: true, ...react },
    "react-helmet-async": { Helmet: "Helmet" },
    "@/lib/metaScheduleBooking": bookingExports,
    "@shared/homepagePayPalDemo": { homepagePayPalDemoConfirmationRequested },
    "@/lib/redesignFlowTheme": { useRedesignFlowColors: theme },
    "lucide-react": Object.fromEntries(["CheckCircle", "Mail", "MessageSquare", "Clock", "HelpCircle", "ArrowRight", "BookOpen", "Download", "UserPlus", "Lock"].map(name => [name, name])),
  };
  const exports: any = {};
  runInNewContext(transpile(source), { exports, React: react, window, document, require: (name: string) => {
    if (!(name in modules)) throw Error(name); return modules[name];
  } });
  function render() {
    stateIndex = refIndex = effectIndex = 0;
    const tree = exports.default();
    for (const node of nodes(tree)) {
      if (!node.props.ref) continue;
      const key = node.props.id ?? ("data-intake-step-action" in node.props ? "action" : "other");
      if (!dom.has(key)) dom.set(key, { scrollIntoView: vi.fn(), focus: vi.fn() });
      node.props.ref.current = dom.get(key);
    }
    return tree;
  }
  function commit() {
    const tree = render(), effects = pending; pending = [];
    for (const [i, effect] of effects) { cleanups[i]?.(); cleanups[i] = effect(); }
    return tree;
  }
  return {
    window, storage, getItem, setItem, schedule, listeners, timers, frame, dom, theme, render, commit,
    emit: (data: any = VALID, overrides: Record<string, any> = {}) => {
      for (const handler of [...listeners]) handler({ data, origin: ORIGIN, source: frame.contentWindow, ...overrides });
    },
    removeFrame: () => { liveFrame = null; },
    expire: () => { const callbacks = [...timers.values()]; timers.clear(); callbacks.forEach(fn => fn()); },
    unmount: () => cleanups.forEach(fn => fn?.()),
  };
}
const intakeLinks = (tree: any) => nodes(tree).filter(n => n.type === "a" && n.props.href === INTAKE);
function assertLocked(h: ReturnType<typeof harness>) {
  const tree = h.render();
  expect(intakeLinks(tree)).toHaveLength(0);
  expect(nodes(tree).find(n => n.type === "button" && "data-intake-locked" in n.props)?.props.disabled).toBe(true);
  expect(nodes(tree).find(n => n.type === "button" && "data-booking-primary" in n.props) && text(nodes(tree).find(n => "data-booking-primary" in n.props))).toBe("Book my call ↓");
}

describe("booking-first thank-you page execution", () => {
  it("renders the exact subtitle, two-step locked progress, calendar label and preserved copy", () => {
    const h = harness(), tree = h.commit(), all = nodes(tree);
    assertLocked(h);
    expect(text(tree)).toContain("Your $50 deposit is confirmed. Two quick steps to get ready for your visit:");
    expect(text(tree)).toContain("100% Virtual — No Office Visit Needed");
    expect(all.filter(n => n.type === "ol")).toHaveLength(1);
    expect(all.filter(n => n.type === "li" && n.props["aria-current"] === "step")).toHaveLength(1);
    expect(text(all.find(n => n.props["aria-current"] === "step"))).toContain("Book your call");
    expect(all.filter(n => n.type === "span" && /^Step [234]$/.test(text(n))).map(text)).toEqual(["Step 2", "Step 3", "Step 4"]);
    expect(all.findIndex(n => n.type === "span" && text(n) === "STEP 1")).toBeLessThan(all.findIndex(n => n.type === "iframe"));
    expect(text(tree)).toContain("Complete these 3 steps to prepare for your visit");
    expect(text(tree)).toContain("Your remaining balance will be charged on the day of your appointment.");
    expect(h.window.dataLayer.push).toHaveBeenCalledWith({ event: "booking_complete" });
    assertLocked(h);
  });
  it.each([false, true])("the booking action scrolls to the unchanged calendar, reduced motion=%s", reduced => {
    const h = harness({ reduced }), tree = h.commit();
    nodes(tree).find(n => "data-booking-primary" in n.props).props.onClick();
    expect(h.dom.get("physician-calendar-step").scrollIntoView).toHaveBeenCalledWith({ behavior: reduced ? "instant" : "smooth", block: "start" });
    const frame = nodes(tree).find(n => n.type === "iframe");
    expect(frame.props).toMatchObject({ src: `${ORIGIN}/widget/booking/${ID}`, loading: "eager", "data-appointment-calendar-embed": true });
    assertLocked(h);
  });
  it.each([undefined, false, true])("verified booking unlocks independently of analytics=%s", analytics => {
    const h = harness({ analytics }); h.commit(); h.emit(); h.commit();
    const tree = h.commit(), links = intakeLinks(tree);
    expect(links).toHaveLength(2);
    for (const link of links) { expect(text(link)).toBe("Start my intake →"); expect(link.props.target).toBeUndefined(); expect(link.props.href).toBe(INTAKE); }
    expect(text(tree)).toContain("Booked");
    expect(text(nodes(tree).find(n => n.props["aria-current"] === "step"))).toContain("Complete your intake");
    expect(h.storage.get(UI_KEY)).toBe("1");
    expect(h.storage.get(DONE)).toBeUndefined();
    expect(h.dom.get("intake-step").scrollIntoView).toHaveBeenCalledOnce();
    expect(h.dom.get("action").focus).toHaveBeenCalledWith({ preventScroll: true });
    expect(nodes(tree).find(n => "data-intake-step-action" in n.props).props["data-booking-highlight"]).toBe("true");
    expect(h.window.dataLayer.push).toHaveBeenCalledOnce();
  });
  it("deduplicates UI transition/focus while preserving analytics retry semantics", () => {
    const h = harness({ analytics: false }); h.commit(); h.emit(); h.commit(); h.commit(); h.emit(); h.commit();
    expect(h.schedule).toHaveBeenCalledTimes(2);
    expect(h.setItem.mock.calls.filter(([key]) => key === UI_KEY)).toHaveLength(1);
    expect(h.dom.get("action").focus).toHaveBeenCalledOnce();
    expect(h.dom.get("intake-step").scrollIntoView).toHaveBeenCalledOnce();
    expect(h.window.setTimeout).toHaveBeenCalledWith(expect.any(Function), 2500);
    h.expire();
    expect(nodes(h.commit()).find(n => "data-intake-step-action" in n.props).props["data-booking-highlight"]).toBeUndefined();
  });
  it("cleans up its listeners and highlight timer on unmount", () => {
    const h = harness(); h.commit(); expect(h.listeners.size).toBe(2);
    h.emit(); h.commit(); h.commit(); h.unmount();
    expect(h.listeners.size).toBe(0); expect(h.timers.size).toBe(0);
    expect(h.window.removeEventListener).toHaveBeenCalledTimes(2);
    expect(h.window.clearTimeout).toHaveBeenCalledOnce();
  });
  it.each(["/THANK-YOU", "/thank-you/"])("supports the same normalized route %s", path => {
    const h = harness({ path }); h.commit(); h.emit(); expect(intakeLinks(h.commit())).toHaveLength(2);
  });
  it("does not install either booking listener on an unrelated parent route", () => {
    const h = harness({ path: "/other" }); h.commit(); expect(h.listeners.size).toBe(0); h.emit(); assertLocked(h);
  });
});

describe("verified message rejection and privacy", () => {
  it.each([
    ["payment event", { event: "booking_complete" }],
    ["provider redirect", ["modify-parent-url", "/thank-you"]],
    ["wrong calendar", ["msgsndr-booking-complete", { calendarId: "wrong", fingerprint: "receipt" }]],
    ["missing fingerprint", ["msgsndr-booking-complete", { calendarId: ID }]],
    ["blank fingerprint", ["msgsndr-booking-complete", { calendarId: ID, fingerprint: " \t" }]],
    ["numeric fingerprint", ["msgsndr-booking-complete", { calendarId: ID, fingerprint: 1 }]],
    ["extra envelope element", [...VALID, "extra"]],
    ["object envelope", { type: "msgsndr-booking-complete", calendarId: ID, fingerprint: "receipt" }],
    ["null", null], ["array receipt", ["msgsndr-booking-complete", []]],
  ])("rejects %s without unlock, UI memory or focus", (_, data) => {
    const h = harness(); h.commit(); h.emit(data); h.commit(); assertLocked(h);
    expect(h.storage.has(UI_KEY)).toBe(false); expect(h.dom.has("action")).toBe(false);
  });
  it.each(["https://evil.invalid", "null", "https://link.sendmeapro.com.evil.invalid"])("rejects wrong origin %s", origin => {
    const h = harness(); h.commit(); h.emit(VALID, { origin }); h.commit(); assertLocked(h);
  });
  it("rejects a valid-shaped message from another window", () => {
    const h = harness(); h.commit(); h.emit(VALID, { source: {} }); h.commit(); assertLocked(h);
  });
  it.each([`${ORIGIN}/widget/booking/wrong`, `https://evil.invalid/widget/booking/${ID}`, "not a URL"])("rejects altered iframe source %s", src => {
    const h = harness(); h.frame.src = src; h.commit(); h.emit(); h.commit(); assertLocked(h);
  });
  it("rejects messages when the identified iframe is missing", () => {
    const h = harness(); h.commit(); h.removeFrame(); h.emit(); h.commit(); assertLocked(h);
  });
  it("stores only a boolean even when the receipt carries patient-like extra fields", () => {
    const h = harness(); h.commit(); h.emit(["msgsndr-booking-complete", { calendarId: ID, fingerprint: "NEVER-STORE", name: "Fake", email: "fake@example.com", start: "2099-01-01" }]); h.commit();
    expect(h.setItem.mock.calls.filter(([key]) => key === UI_KEY)).toEqual([[UI_KEY, "1"]]);
    expect(JSON.stringify([...h.storage])).not.toMatch(/NEVER-STORE|Fake|fake@example|2099/);
    expect(intakeLinks(h.render()).map(n => n.props.href)).toEqual([INTAKE, INTAKE]);
    expect(h.window.dataLayer.push.mock.calls).toEqual([[{ event: "booking_complete" }]]);
  });
});

describe("genuine-booking session restoration and demo isolation", () => {
  it.each([UI_KEY, DONE])("restores exact genuine completion marker %s without focus or tracking writes", key => {
    const h = harness({ stored: [[key, "1"]] }); h.commit();
    expect(intakeLinks(h.render())).toHaveLength(2);
    expect(h.dom.get("action").focus).not.toHaveBeenCalled();
    expect(h.dom.get("intake-step").scrollIntoView).not.toHaveBeenCalled();
    expect(h.schedule).not.toHaveBeenCalled();
    expect(h.setItem.mock.calls.filter(([name]) => name === key)).toHaveLength(0);
    expect(h.timers.size).toBe(0);
  });
  it.each([[UI_KEY, "true"], [UI_KEY, "0"], [DONE, "true"], [DEPOSIT, "1"], ["mmd_meta_schedule_once_v1", '{"v":1,"token":"receipt"}']])("does not unlock from %s=%s", (key, value) => {
    const h = harness({ stored: [[key, value]] }); h.commit(); assertLocked(h);
  });
  it("persists verified booking across a new component/module load", () => {
    const first = harness(); first.commit(); first.emit(); first.commit(); first.unmount();
    const refreshed = harness({ stored: [...first.storage] }); refreshed.commit();
    expect(intakeLinks(refreshed.render())).toHaveLength(2);
    expect(refreshed.window.dataLayer.push).not.toHaveBeenCalled();
    expect(refreshed.dom.get("action").focus).not.toHaveBeenCalled();
  });
  it("unlocks in-memory with denied storage but does not invent refresh persistence", () => {
    const h = harness({ denied: true }); h.commit(); assertLocked(h); h.emit(); h.commit(); h.commit();
    expect(intakeLinks(h.render())).toHaveLength(2); expect(h.dom.get("action").focus).toHaveBeenCalledOnce();
    const refreshed = harness({ denied: true }); refreshed.commit(); assertLocked(refreshed);
  });
  it("never reads ordinary booking or Schedule memory in homepage demo mode", () => {
    const h = harness({ search: "?prefill=demo", stored: [[UI_KEY, "1"], [DONE, "1"]] }); h.commit(); assertLocked(h);
    expect(h.getItem.mock.calls.map(([key]) => key)).toEqual([`${UI_KEY}:demo`]);
    expect(h.window.dataLayer.push).not.toHaveBeenCalled(); expect(h.listeners.size).toBe(1);
    h.emit(); h.commit(); h.commit();
    expect(intakeLinks(h.render())).toHaveLength(2);
    expect(h.setItem.mock.calls).toEqual([[`${UI_KEY}:demo`, "1"]]);
    expect(h.schedule).not.toHaveBeenCalled();
  });
  it("does not restore demo completion into an ordinary visit", () => {
    const h = harness({ stored: [[`${UI_KEY}:demo`, "1"]] }); h.commit(); assertLocked(h);
  });
  it("can restore isolated demo completion without enabling analytics", () => {
    const h = harness({ search: "?prefill=demo", stored: [[`${UI_KEY}:demo`, "1"]] }); h.commit();
    expect(intakeLinks(h.render())).toHaveLength(2); expect(h.window.dataLayer.push).not.toHaveBeenCalled();
    expect(h.dom.get("action").focus).not.toHaveBeenCalled();
  });
});

describe("strict approved scope and unchanged tracking", () => {
  const prior = () => execFileSync("git", ["show", `${fixture.baseline}:${FILE}`], { encoding: "utf8" });
  it("reconstructs the full previous checkpoint byte-for-byte and pins shipped source", () => {
    expect(beforeThankYouBookingGate(FILE, source)).toBe(prior());
    expect(createHash("sha256").update(beforeThankYouBookingNotice(FILE, source)).digest("hex")).toBe(fixture.afterSHA);
    expect(fixture.fragments).toHaveLength(19);
  });
  it.each(["\n", " ", "// unreviewed\n"])("rejects any unrecorded source change %j", extra => {
    expect(() => beforeThankYouBookingGate(FILE, source + extra)).toThrow("Unrecorded");
  });
  it("passes the saved baseline and other paths without broad normalization", () => {
    expect(beforeThankYouBookingGate(FILE, prior())).toBe(prior());
    expect(beforeThankYouBookingGate("other.tsx", "other")).toBe("other");
  });
  it("keeps the secure detector and actual analytics bootstrap byte-identical", () => {
    for (const path of ["client/src/lib/metaScheduleBooking.ts", "client/public/meta-lead.js"]) {
      expect(readFileSync(path, "utf8")).toBe(execFileSync("git", ["show", `${fixture.baseline}:${path}`], { encoding: "utf8" }));
    }
  });
  it("preserves both original tracking effects exactly and adds no sender", () => {
    const tracking = (value: string) => value.slice(value.indexOf("  useEffect(() => {"), value.indexOf("  }, [homepageDemo]);", value.indexOf("// Track the completed")) + "  }, [homepageDemo]);".length);
    expect(tracking(source)).toBe(tracking(prior()));
    expect(source).not.toMatch(/fbq|fetch\(|onSubmit=|encodeURIComponent|new URLSearchParams/);
    expect(source.match(/dataLayer\?\.push/g)).toHaveLength(1);
    expect(source).not.toContain("medmethoddirect.md-hq.com/registration");
  });
});


describe("always-visible static booking notice execution", () => {
  it.each([false, true])("keeps the exact notice before and after booking without a checkbox, demo=%s", demo => {
    const h = harness({ search: demo ? "?prefill=demo" : "" });
    const assertNotice = (tree: any) => {
      const notices = nodes(tree).filter(n => "data-same-day-booking-notice" in n.props);
      expect(notices).toHaveLength(1);
      expect(notices[0].props.role).toBe("note");
      expect(text(notices[0])).toBe("Booking for today? Please complete your intake before your appointment. If it isn't finished by then, we'll need to reschedule you.");
      expect(nodes(notices[0]).some(n => n.type === "input" || n.type === "button")).toBe(false);
      expect(notices[0].props.hidden).toBeUndefined();
    };
    assertNotice(h.commit());
    assertLocked(h);
    h.emit(); h.commit();
    const tree = h.commit();
    assertNotice(tree);
    expect(intakeLinks(tree)).toHaveLength(2);
    expect(h.dom.get("action").focus).toHaveBeenCalledOnce();
  });
});
