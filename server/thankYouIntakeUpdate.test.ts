import { readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { runInNewContext } from "node:vm";
import ts from "typescript";
import { describe, expect, it, vi } from "vitest";
import { homepagePayPalDemoConfirmationRequested } from "../shared/homepagePayPalDemo";
import { beforeThankYouIntakeUpdate } from "./fixtures/thankYouIntakeUpdate";
import { beforeThankYouBookingGate } from "./fixtures/thankYouBookingGate";
import fixture from "./fixtures/thank-you-intake-update.json";

const FILE = "client/src/pages/ThankYou.tsx";
const source = beforeThankYouBookingGate(FILE, readFileSync(FILE, "utf8"));
const URL = "https://intake.medmethoddirect.com/my-intake";
const TIMESTAMP_KEY = "medmethod:appointment-deposit-conversion-fired";
const exactSteps = [
  ["Complete your intake and create your patient portal account", "Takes about 8–10 minutes. Share your health history so Dr. Al-Deek can review it before your visit. At the end, you'll create your patient portal account, or log in if you already have one."],
  ["Accept your calendar invite", "Check your email for a calendar invitation and accept it. This confirms your time with our care team."],
  ["Reply to our text to confirm your spot", "You'll receive a confirmation text shortly. Reply to confirm and lock in your time. Unconfirmed appointments are released within 24 hours."],
];
function nodes(tree: any): any[] {
  if (Array.isArray(tree)) return tree.flatMap(nodes);
  if (!tree || typeof tree !== "object") return [];
  return [tree, ...nodes(tree.props?.children)];
}
function text(tree: any): string {
  if (Array.isArray(tree)) return tree.map(text).join("");
  if (typeof tree === "string" || typeof tree === "number") return String(tree);
  return tree && typeof tree === "object" ? text(tree.props?.children) : "";
}
function harness(search = "", options: { denied?: boolean; already?: boolean } = {}) {
  const storage = new Map(options.already ? [[TIMESTAMP_KEY, "1"]] : []);
  const getItem = vi.fn((key: string) => { if (options.denied) throw Error("denied"); return storage.get(key) ?? null; });
  const setItem = vi.fn((key: string, value: string) => { if (options.denied) throw Error("denied"); storage.set(key, value); });
  const cleanup = vi.fn(), install = vi.fn(() => cleanup), theme = vi.fn();
  const window = { location: { pathname: "/thank-you", search, hash: "" }, sessionStorage: { getItem, setItem }, dataLayer: { push: vi.fn() } };
  const states: any[] = [], dependencies: any[][] = [];
  let stateIndex = 0, effectIndex = 0, pending: Function[] = [];
  const react = {
    Fragment: "Fragment",
    createElement: (type: any, props: any, ...children: any[]) => ({ type, props: { ...props, children } }),
    useState: (initial: any) => { const index = stateIndex++; if (!(index in states)) states[index] = typeof initial === "function" ? initial() : initial; return [states[index], vi.fn()]; },
    useEffect: (effect: Function, deps: any[]) => { const index = effectIndex++; if (!dependencies[index] || deps.some((d, i) => d !== dependencies[index][i])) pending.push(effect); dependencies[index] = [...deps]; },
  };
  const modules: Record<string, any> = {
    react: { __esModule: true, ...react },
    "react-helmet-async": { Helmet: "Helmet" },
    "@/lib/metaScheduleBooking": { installPhysicianScheduleListener: install },
    "@shared/homepagePayPalDemo": { homepagePayPalDemoConfirmationRequested },
    "@/lib/redesignFlowTheme": { useRedesignFlowColors: theme },
    "lucide-react": Object.fromEntries(["CheckCircle", "Mail", "MessageSquare", "Clock", "HelpCircle", "ArrowRight", "BookOpen", "Download", "UserPlus"].map(name => [name, name])),
  };
  const exports: any = {};
  const js = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.React } }).outputText;
  runInNewContext(js, { exports, React: react, window, require: (name: string) => { if (!(name in modules)) throw Error(name); return modules[name]; } });
  return { window, storage, getItem, setItem, install, cleanup, theme,
    render: () => { stateIndex = effectIndex = 0; return exports.default(); },
    flush: () => { const effects = pending; pending = []; return effects.map(f => f()); },
  };
}
function section(value: string, from: string, to: string) {
  const start = value.indexOf(from), end = value.indexOf(to, start);
  expect(start).toBeGreaterThanOrEqual(0); expect(end).toBeGreaterThan(start);
  return value.slice(start, end);
}

describe("approved 45-minute thank-you intake preparation", () => {
  it.each(exactSteps)("renders exact heading and description: %s", (heading, description) => {
    const all = nodes(harness().render());
    expect(all.some(n => n.type === "h2" && text(n) === heading)).toBe(true);
    expect(all.some(n => n.type === "p" && text(n) === description)).toBe(true);
  });
  it("renders exactly three labeled preparation steps", () => {
    const all = nodes(harness().render());
    for (let i = 1; i <= 3; i++) expect(all.filter(n => n.type === "span" && text(n) === `Step ${i}`)).toHaveLength(1);
    expect(all.filter(n => n.type === "span" && text(n) === "Step 4")).toHaveLength(0);
  });
  it("uses one exact patient-free URL for both the primary and Step 1 action", () => {
    const all = nodes(harness("?name=FAKE&email=fake%40example.com#FAKE").render());
    const links = all.filter(n => n.type === "a" && text(n) === "Start my intake →");
    expect(links).toHaveLength(2);
    for (const link of links) {
      expect(link.props.href).toBe(URL);
      expect(link.props.target).toBeUndefined();
      expect(link.props.href).not.toMatch(/[?#]/);
      expect(link.props.onClick).toBeUndefined();
    }
    expect(links.filter(n => "data-intake-primary" in n.props)).toHaveLength(1);
  });
  it("places the prominent primary CTA before the unchanged calendar without moving the three-step section", () => {
    const all = nodes(harness().render());
    const primary = all.findIndex(n => n.type === "a" && "data-intake-primary" in n.props);
    const calendar = all.findIndex(n => n.type === "iframe");
    const step = all.findIndex(n => n.type === "h2" && text(n) === exactSteps[0][0]);
    expect(primary).toBeGreaterThan(0); expect(primary).toBeLessThan(calendar); expect(calendar).toBeLessThan(step);
    expect(all[primary].props.className).toContain("py-4");
    expect(all[primary].props.className).toContain("text-base font-bold shadow-lg");
    expect(all[primary].props.className).toContain("w-full sm:w-auto");
  });
  it("removes direct portal registration and the old Create Account action", () => {
    expect(source).not.toContain("medmethoddirect.md-hq.com/registration");
    expect(source).not.toContain('text: "Create Account"');
    expect(source).not.toContain("Create Your Patient Account");
  });
  it("keeps the amount-neutral balance note and existing phone actions", () => {
    const all = nodes(harness().render());
    expect(text(all.find(n => n.type === "strong" && text(n).startsWith("Your remaining balance")))).toBe("Your remaining balance will be charged on the day of your appointment.");
    expect(all.filter(n => n.type === "a" && n.props.href?.startsWith("tel:"))).toHaveLength(2);
    expect(all.some(n => n.type === "a" && n.props.href === "tel:8883627011")).toBe(true);
    expect(all.some(n => n.type === "a" && n.props.href === "tel:+18883627011")).toBe(true);
  });
  it("retains the exact existing calendar source and eager loading", () => {
    const frames = nodes(harness().render()).filter(n => n.type === "iframe");
    expect(frames).toHaveLength(1);
    expect(frames[0].props).toMatchObject({ src: "https://link.sendmeapro.com/widget/booking/Ew0Y6y4FVcwaZeb9Y826", loading: "eager", "data-appointment-calendar-embed": true });
  });
  it("preserves existing normal conversion and physician listener effects", () => {
    const h = harness(); h.render(); const callbacks = h.flush();
    expect(h.install).toHaveBeenCalledOnce(); expect(callbacks[0]).toBe(h.cleanup);
    expect(h.window.dataLayer.push).toHaveBeenCalledOnce();
    expect(h.window.dataLayer.push).toHaveBeenCalledWith({ event: "booking_complete" });
    expect(h.setItem).toHaveBeenCalledOnce(); expect(h.setItem).toHaveBeenCalledWith(TIMESTAMP_KEY, "1");
    h.render(); h.flush(); expect(h.window.dataLayer.push).toHaveBeenCalledOnce(); expect(h.install).toHaveBeenCalledOnce();
    expect(h.theme).toHaveBeenCalledTimes(2);
  });
  it("retains the persisted once-per-session conversion guard", () => {
    const h = harness("", { already: true }); h.render(); h.flush();
    expect(h.window.dataLayer.push).not.toHaveBeenCalled(); expect(h.setItem).not.toHaveBeenCalled();
    expect(h.install).toHaveBeenCalledOnce();
  });
  it("keeps the module conversion guard when session storage is unavailable", () => {
    const h = harness("", { denied: true }); h.render(); h.flush(); h.render(); h.flush();
    expect(h.window.dataLayer.push).toHaveBeenCalledOnce(); expect(h.install).toHaveBeenCalledOnce();
  });
  it.each(["?prefill=demo", "?utm_source=qa&prefill=demo"])("keeps demo tracking suppression for %s", query => {
    const h = harness(query); h.render(); h.flush();
    expect(h.install).not.toHaveBeenCalled(); expect(h.window.dataLayer.push).not.toHaveBeenCalled();
    expect(h.getItem).not.toHaveBeenCalled(); expect(h.setItem).not.toHaveBeenCalled();
    expect(nodes(h.render()).filter(n => n.type === "a" && n.props.href === URL)).toHaveLength(2);
  });
  it("does not introduce pixel calls, form handlers or patient-link interpolation", () => {
    expect(source).not.toMatch(/fbq|fetch\(|new URLSearchParams|encodeURIComponent|window\.location|onSubmit=/);
  });
});

describe("exact page and historical-scope preservation", () => {
  const prior = () => execFileSync("git", ["show", `${fixture.baseline}:${FILE}`], { encoding: "utf8" });
  it("reconstructs the complete saved page byte-for-byte from the reviewed delta", () => {
    expect(beforeThankYouIntakeUpdate(FILE, source)).toBe(prior());
    expect(fixture.fragments).toHaveLength(11);
    expect(createHash("sha256").update(source).digest("hex")).toBe(fixture.afterSHA);
  });
  it.each([
    ["export default function ThankYou()", "  return ("],
    ["      <Helmet>", "      </Helmet>"],
    ["        {/* Minimal Logo Header */}", "        {/* Confirmation Icon + Header */}"],
    ["        {/* ── GHL Calendar Embed ── */}", "        {/* ── Info Band ── */}"],
    ["        {/* ── Info Band ── */}", "        {/* ── What Happens Next heading ── */}"],
    ["        {/* Big Call Button */}", "      </div>"],
  ])("keeps unrelated page block byte-identical: %s", (start, end) => {
    expect(section(source, start, end)).toBe(section(prior(), start, end));
  });
  it.each(["\n", " ", "// unreviewed\n"])("rejects unrecorded full-file edits %j", extra => {
    expect(() => beforeThankYouIntakeUpdate(FILE, source + extra)).toThrow("Unrecorded");
  });
  it("passes the exact baseline and leaves other paths untouched", () => {
    expect(beforeThankYouIntakeUpdate(FILE, prior())).toBe(prior());
    expect(beforeThankYouIntakeUpdate("other.tsx", "other source")).toBe("other source");
  });
});
