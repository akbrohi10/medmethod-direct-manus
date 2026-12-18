import { readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { runInNewContext } from "node:vm";
import ts from "typescript";
import { describe, expect, it, vi } from "vitest";
import { homepagePayPalDemoConfirmationRequested } from "../shared/homepagePayPalDemo";
import fixture from "./fixtures/thank-you-booking-history-gate.json";
import { beforeThankYouBookingHistoryGate } from "./fixtures/thankYouBookingHistoryGate";

const source = readFileSync(fixture.path, "utf8");
const detector = readFileSync("client/src/lib/metaScheduleBooking.ts", "utf8");
const INTAKE = "https://intake.medmethoddirect.com/my-intake";
const KEY = "medmethodPhysicianBooking";
const UI = "medmethod:physician-booking-confirmed:v1";
const DONE = "mmd_meta_schedule_completed_v1";
const ID = "Ew0Y6y4FVcwaZeb9Y826";
const ORIGIN = "https://link.sendmeapro.com";
const VALID = ["msgsndr-booking-complete", { calendarId: ID, fingerprint: "qa-only" }];
const record = (demo = false) => ({ version: 1, path: "/thank-you", demo, booked: true });
const transpile = (s: string) => ts.transpileModule(s, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.React } }).outputText;
function nodes(t: any): any[] { return Array.isArray(t) ? t.flatMap(nodes) : !t || typeof t !== "object" ? [] : [t, ...nodes(t.props?.children)]; }
function text(t: any): string { return Array.isArray(t) ? t.map(text).join("") : typeof t === "string" || typeof t === "number" ? String(t) : t && typeof t === "object" ? text(t.props?.children) : ""; }
type Options = { stored?: Array<[string, string]>; state?: any; demo?: boolean; denied?: boolean; historyDenied?: boolean; historyWriteDenied?: boolean; analytics?: boolean; path?: string; reduced?: boolean };
function harness(o: Options = {}) {
  const storage = new Map(o.stored ?? []), listeners = new Set<Function>(), timers = new Map<number, Function>();
  const getItem = vi.fn((k: string) => { if (o.denied) throw Error("denied"); return storage.get(k) ?? null; });
  const setItem = vi.fn((k: string, v: string) => { if (o.denied) throw Error("denied"); storage.set(k, v); });
  let historyState = o.state ?? null, nextTimer = 0;
  const replaceState = vi.fn((state: any) => { if (o.historyWriteDenied) throw Error("history denied"); historyState = state; });
  const history = { get state() { if (o.historyDenied) throw Error("history denied"); return historyState; }, replaceState };
  const schedule = vi.fn(() => o.analytics === true);
  const window: any = { history, location: { pathname: o.path ?? "/thank-you", search: o.demo ? "?prefill=demo" : "", hash: "" }, sessionStorage: { getItem, setItem },
    dataLayer: { push: vi.fn() }, MmdMetaLead: o.analytics === undefined ? undefined : { schedule }, matchMedia: () => ({ matches: o.reduced ?? true }),
    addEventListener: (n: string, f: Function) => { if (n === "message") listeners.add(f); }, removeEventListener: (n: string, f: Function) => { if (n === "message") listeners.delete(f); },
    setTimeout: (f: Function) => { const id = ++nextTimer; timers.set(id, f); return id; }, clearTimeout: (id: number) => timers.delete(id) };
  const frame: any = { contentWindow: {}, src: `${ORIGIN}/widget/booking/${ID}` }, document = { querySelector: () => frame };
  const values: any[] = [], refs: any[] = [], deps: any[][] = [], cleanups: any[] = [], dom = new Map<string, any>();
  let si = 0, ri = 0, ei = 0, pending: Array<[number, Function]> = [];
  const react = { Fragment: "Fragment", createElement: (type: any, props: any, ...children: any[]) => ({ type, props: { ...props, children } }),
    useState: (initial: any) => { const i = si++; if (!(i in values)) values[i] = typeof initial === "function" ? initial() : initial; return [values[i], (v: any) => { values[i] = typeof v === "function" ? v(values[i]) : v; }]; },
    useRef: (initial: any) => { const i = ri++; return refs[i] ?? (refs[i] = { current: initial }); },
    useEffect: (f: Function, next: any[]) => { const i = ei++; if (!deps[i] || next.some((v, j) => v !== deps[i][j])) pending.push([i, f]); deps[i] = [...next]; } };
  const booking: any = {}; runInNewContext(transpile(detector), { exports: booking, window, document, URL });
  const modules: any = { react: { __esModule: true, ...react }, "react-helmet-async": { Helmet: "Helmet" }, "@/lib/metaScheduleBooking": booking,
    "@shared/homepagePayPalDemo": { homepagePayPalDemoConfirmationRequested }, "@/lib/redesignFlowTheme": { useRedesignFlowColors: vi.fn() },
    "lucide-react": Object.fromEntries(["CheckCircle", "Mail", "MessageSquare", "Clock", "HelpCircle", "ArrowRight", "BookOpen", "Download", "UserPlus", "Lock"].map(n => [n, n])) };
  const exports: any = {}; runInNewContext(transpile(source), { exports, React: react, window, document, require: (name: string) => { if (!(name in modules)) throw Error(name); return modules[name]; } });
  function render() { si = ri = ei = 0; const tree = exports.default(); for (const n of nodes(tree)) { if (!n.props.ref) continue; const key = n.props.id ?? ("data-intake-step-action" in n.props ? "action" : "other"); if (!dom.has(key)) dom.set(key, { scrollIntoView: vi.fn(), focus: vi.fn() }); n.props.ref.current = dom.get(key); } return tree; }
  function commit() { const tree = render(), effects = pending; pending = []; for (const [i, f] of effects) { cleanups[i]?.(); cleanups[i] = f(); } return tree; }
  return { storage, getItem, setItem, window, history, replaceState, schedule, frame, dom, timers, listeners, render, commit,
    emit: (data: any = VALID, overrides: any = {}) => { for (const f of [...listeners]) f({ data, origin: ORIGIN, source: frame.contentWindow, ...overrides }); },
    unmount: () => cleanups.forEach(f => f?.()) };
}
const links = (tree: any) => nodes(tree).filter(n => n.type === "a" && n.props.href === INTAKE);
function locked(h: ReturnType<typeof harness>) { expect(links(h.render())).toHaveLength(0); expect(nodes(h.render()).find(n => "data-intake-locked" in n.props)?.props.disabled).toBe(true); }
function book(h: ReturnType<typeof harness>) { h.emit(); h.commit(); return h.commit(); }

describe("current-visit booking gate execution", () => {
  it.each([UI, DONE, `${UI}:demo`, "mmd_meta_schedule_once_v1"])("does not unlock from old session marker %s", key => {
    const h = harness({ stored: [[key, "1"]] }); h.commit(); locked(h); expect(h.getItem.mock.calls.map(([k]) => k)).not.toContain(key);
  });
  it.each([false, true])("starts locked with all stale flags, normal/demo=%s", demo => {
    const stored: Array<[string, string]> = [[UI, "1"], [DONE, "1"], [`${UI}:demo`, "1"]]; const h = harness({ demo, stored }); h.commit(); locked(h);
    expect(links(book(h))).toHaveLength(2); expect([...h.storage].filter(([k]) => k !== "medmethod:appointment-deposit-conversion-fired")).toEqual(stored);
    expect(h.history.state[KEY]).toEqual(record(demo));
  });
  it.each([undefined, false, true])("unlocks only after exact calendar completion independently of analytics=%s", analytics => {
    const h = harness({ analytics }); h.commit(); locked(h); const tree = book(h); expect(links(tree)).toHaveLength(2);
    for (const n of links(tree)) { expect(n.props.target).toBeUndefined(); expect(text(n)).toBe("Start my intake →"); }
    expect(h.dom.get("action").focus).toHaveBeenCalledOnce(); expect(h.dom.get("intake-step").scrollIntoView).toHaveBeenCalledOnce();
    expect(h.history.state[KEY]).toEqual(record()); expect(h.replaceState).toHaveBeenCalledWith({ [KEY]: record() }, "");
  });
  it("preserves unrelated router history fields and stores no receipt or patient data", () => {
    const h = harness({ state: { key: "router", idx: 4, usr: { safe: true } } }); h.commit();
    h.emit(["msgsndr-booking-complete", { calendarId: ID, fingerprint: "NEVER-STORE", email: "fake@example.com", start: "2099" }]); h.commit(); h.commit();
    expect(h.history.state).toEqual({ key: "router", idx: 4, usr: { safe: true }, [KEY]: record() });
    expect(JSON.stringify(h.history.state)).not.toMatch(/NEVER-STORE|fake@example|2099/); expect(h.replaceState.mock.calls[0]).toHaveLength(2);
  });
  it.each([false, true])("refreshes the same genuinely booked history entry without new focus, demo=%s", demo => {
    const first = harness({ demo }); first.commit(); book(first); first.unmount();
    const refreshed = harness({ demo, state: first.history.state, stored: [...first.storage] }); refreshed.commit();
    expect(links(refreshed.render())).toHaveLength(2); expect(refreshed.dom.get("action").focus).not.toHaveBeenCalled();
    expect(refreshed.replaceState).not.toHaveBeenCalled(); expect(refreshed.schedule).not.toHaveBeenCalled();
    const newVisit = harness({ demo, stored: [...first.storage] }); newVisit.commit(); locked(newVisit);
  });
  it.each([null, true, [], { version: 1, booked: true }, { ...record(), version: 2 }, { ...record(), booked: false }, { ...record(), path: "/other" }, { ...record(), demo: true }, { ...record(), extra: true }])("rejects invalid/cross-mode history record %j", value => {
    const h = harness({ state: { [KEY]: value }, stored: [[DONE, "1"]] }); h.commit(); locked(h);
  });
  it("does not restore an ordinary completed entry in demo mode", () => { const h = harness({ demo: true, state: { [KEY]: record() } }); h.commit(); locked(h); });
  it.each(["read", "write"])("history %s failure does not block genuine in-memory completion or invent refresh persistence", failure => {
    const h = harness({ historyDenied: failure === "read", historyWriteDenied: failure === "write" }); h.commit(); locked(h);
    expect(links(book(h))).toHaveLength(2); const refresh = harness(); refresh.commit(); locked(refresh);
  });
  it("handles denied sessionStorage without treating analytics as booking proof", () => { const h = harness({ denied: true, stored: [[DONE, "1"]] }); h.commit(); locked(h); expect(links(book(h))).toHaveLength(2); expect(h.history.state[KEY]).toEqual(record()); });
  it.each(["legacy-state", []])("does not overwrite incompatible router state %j", state => { const h = harness({ state }); h.commit(); locked(h); expect(links(book(h))).toHaveLength(2); expect(h.replaceState).not.toHaveBeenCalled(); });
  it.each([{ event: "booking_complete" }, ["modify-parent-url", "/thank-you"], ["msgsndr-booking-complete", { calendarId: "wrong", fingerprint: "qa" }], ["msgsndr-booking-complete", { calendarId: ID, fingerprint: " " }]])("rejects non-booking messages %j", data => {
    const h = harness(); h.commit(); h.emit(data); h.commit(); locked(h); expect(h.replaceState).not.toHaveBeenCalled();
  });
  it.each([{ origin: "https://evil.invalid" }, { source: {} }])("rejects wrong-origin/window completion %j", override => { const h = harness(); h.commit(); h.emit(VALID, override); h.commit(); locked(h); expect(h.replaceState).not.toHaveBeenCalled(); });
  it("keeps duplicate completion from refocusing or rewriting history", () => { const h = harness(); h.commit(); book(h); book(h); expect(h.replaceState).toHaveBeenCalledOnce(); expect(h.dom.get("action").focus).toHaveBeenCalledOnce(); });
  it.each([false, true])("preserves the calm static notice before and after booking, demo=%s", demo => {
    const h = harness({ demo }); const before = nodes(h.commit()).find(n => "data-same-day-booking-notice" in n.props); const after = nodes(book(h)).find(n => "data-same-day-booking-notice" in n.props);
    expect(before.props.role).toBe("note"); expect(text(before)).toBe("Booking for today? Please complete your intake before your appointment. If it isn't finished by then, we'll need to reschedule you."); expect(text(after)).toBe(text(before));
  });
});

describe("exact booking-history repair scope", () => {
  const prior = execFileSync("git", ["show", `${fixture.baseline}:${fixture.path}`], { encoding: "utf8" });
  it("pins the current shipped page and reverses only four logic fragments", () => { expect(createHash("sha256").update(source).digest("hex")).toBe(fixture.afterSHA); expect(beforeThankYouBookingHistoryGate(fixture.path, source)).toBe(prior); expect(fixture.fragments).toHaveLength(4); });
  it.each(["\n", " ", "// unreviewed\n"])("rejects unrelated source edits %j", extra => { expect(() => beforeThankYouBookingHistoryGate(fixture.path, source + extra)).toThrow("Unrecorded"); });
  it("preserves all JSX, styling, copy, tracking effects and detector bytes", () => {
    const jsx = (s: string) => s.slice(s.indexOf("  return (\n"));
    expect(jsx(source)).toBe(jsx(prior));
    const tracking = (s: string) => s.slice(s.indexOf("  useEffect(() => {"), s.indexOf("  const [bookingComplete")); expect(tracking(source)).toBe(tracking(prior));
    for (const p of ["client/src/lib/metaScheduleBooking.ts", "client/public/meta-lead.js"]) expect(readFileSync(p, "utf8")).toBe(execFileSync("git", ["show", `${fixture.baseline}:${p}`], { encoding: "utf8" }));
    expect(source).not.toMatch(/mmd_meta_schedule_completed_v1|medmethod:physician-booking-confirmed:v1|fetch\(/);
  });
  it("passes the exact prior page and unrelated file paths", () => { expect(beforeThankYouBookingHistoryGate(fixture.path, prior)).toBe(prior); expect(beforeThankYouBookingHistoryGate("other.tsx", "other")).toBe("other"); });
});
