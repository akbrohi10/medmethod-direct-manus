import { readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { runInNewContext } from "node:vm";
import ts from "typescript";
import { describe, expect, it, vi } from "vitest";
import { homepagePayPalDemoConfirmationRequested, homepagePayPalDemoRequested, isHomepagePayPalDemoPayment } from "../shared/homepagePayPalDemo";
import { HOMEPAGE_PAYPAL_DEMO_REDIRECT_SOURCE_PATHS, beforeHomepagePayPalDemoRedirect } from "./fixtures/homepagePayPalDemoRedirectScope";
import { injectMetaLeadGate, metaLeadRequestExcluded } from "./metaLeadTracking";
import { redesignThemeIntegrationFixture, removeApprovedRedesignThemeIntegration } from "./fixtures/redesign-flow-theme-integration";
import { beforeThankYouIntakeUpdate } from "./fixtures/thankYouIntakeUpdate";

const source = (file: string) => {
  const value = beforeThankYouIntakeUpdate(file, readFileSync(file, "utf8"));
  return file in redesignThemeIntegrationFixture.files ? removeApprovedRedesignThemeIntegration(file, value) : value;
};
const page = source("client/src/pages/ThankYou.tsx");
const prior = (file: string) => execFileSync("git", ["show", `086bf775:${file}`], { encoding: "utf8" });
const STORAGE_KEY = "medmethod:appointment-deposit-conversion-fired";

/** Execute the shipped component with in-memory hooks and no browser/provider/network. */
function confirmationHarness(search: string, options: { storageDenied?: boolean; alreadyTracked?: boolean } = {}) {
  const storage = new Map(options.alreadyTracked ? [[STORAGE_KEY, "1"]] : []);
  const getItem = vi.fn((key: string) => { if (options.storageDenied) throw Error("storage denied"); return storage.get(key) ?? null; });
  const setItem = vi.fn((key: string, value: string) => { if (options.storageDenied) throw Error("storage denied"); storage.set(key, value); });
  const window = { location: { pathname: "/thank-you", search }, sessionStorage: { getItem, setItem }, dataLayer: { push: vi.fn() } };
  const cleanup = vi.fn(), install = vi.fn(() => cleanup);
  const states: unknown[] = [], dependencies: unknown[][] = [];
  let stateIndex = 0, effectIndex = 0, effects: Array<() => unknown> = [];
  const react = {
    Fragment: "Fragment",
    createElement: (type: any, props: any, ...children: any[]) => ({ type, props: { ...props, children } }),
    useState: (initial: any) => { const index = stateIndex++; if (!(index in states)) states[index] = typeof initial === "function" ? initial() : initial; return [states[index], () => { throw Error("unexpected state change"); }]; },
    useEffect: (effect: () => unknown, deps: unknown[]) => { const index = effectIndex++; if (!dependencies[index] || deps.some((dep, i) => dep !== dependencies[index][i])) effects.push(effect); dependencies[index] = [...deps]; },
  };
  const modules: Record<string, any> = {
    react: { __esModule: true, ...react },
    "react-helmet-async": { Helmet: "Helmet" },
    "@/lib/metaScheduleBooking": { installPhysicianScheduleListener: install },
    "@shared/homepagePayPalDemo": { homepagePayPalDemoConfirmationRequested },
    "lucide-react": Object.fromEntries(["CheckCircle", "Mail", "MessageSquare", "Clock", "HelpCircle", "ArrowRight", "BookOpen", "Download", "UserPlus"].map(name => [name, name])),
  };
  const exports: any = {};
  const js = ts.transpileModule(page, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.React } }).outputText;
  runInNewContext(js, { exports, React: react, window, require: (name: string) => { if (!(name in modules)) throw Error(name); return modules[name]; } });
  const render = () => { stateIndex = 0; effectIndex = 0; return exports.default(); };
  const flush = () => { const pending = effects; effects = []; return pending.map(effect => effect()); };
  return { window, storage, getItem, setItem, install, cleanup, render, flush };
}
function frames(tree: any): any[] {
  if (Array.isArray(tree)) return tree.flatMap(frames);
  if (!tree || typeof tree !== "object") return [];
  return [...(tree.type === "iframe" ? [tree] : []), ...frames(tree.props?.children)];
}

describe("confirmation-only demo flag", () => {
  it.each(["?prefill=demo", "?utm_source=qa&prefill=demo", "?prefill=other&prefill=demo", "?prefill=%64emo"])("recognizes the preserved handoff query %s", search => {
    const browser = { location: { pathname: "/thank-you", search } };
    expect(homepagePayPalDemoConfirmationRequested(browser)).toBe(true);
    expect(homepagePayPalDemoRequested(browser)).toBe(false);
  });
  it.each(["", "?prefill=test", "?prefill=DEMO", "?demo=1", "?prefill=demo-other"])("ordinary confirmation %s does not enable the demo guard", search => {
    expect(homepagePayPalDemoConfirmationRequested({ location: { pathname: "/thank-you", search } })).toBe(false);
  });
  it.each(["/", "/thank-you2", "/care-team-booking-confirmed", "/intake/", "/Tirzepatide-LP"])("does not broaden payment or confirmation scope on %s", pathname => {
    expect(homepagePayPalDemoConfirmationRequested({ location: { pathname, search: "?prefill=demo" } })).toBe(false);
    expect(isHomepagePayPalDemoPayment({ landingPage: `${pathname}?prefill=demo` })).toBe(pathname === "/");
  });
});

describe("actual thank-you hooks and existing calendar", () => {
  it.each(["?prefill=demo", "?prefill=other&prefill=demo"])("loads the unchanged Live calendar without conversion hooks for %s", search => {
    const h = confirmationHarness(search);
    const tree = h.render(); h.flush();
    expect(h.install).not.toHaveBeenCalled();
    expect(h.window.dataLayer.push).not.toHaveBeenCalled();
    expect(h.getItem).not.toHaveBeenCalled(); expect(h.setItem).not.toHaveBeenCalled();
    expect(frames(tree)).toHaveLength(1);
    expect(frames(tree)[0].props).toMatchObject({ src: "https://link.sendmeapro.com/widget/booking/Ew0Y6y4FVcwaZeb9Y826", loading: "eager", "data-appointment-calendar-embed": true });
  });
  it("captures demo before effects and keeps it across URL cleanup and re-render", () => {
    const h = confirmationHarness("?prefill=demo"); h.render();
    h.window.location.search = ""; h.flush(); h.render(); h.flush();
    expect(h.install).not.toHaveBeenCalled(); expect(h.window.dataLayer.push).not.toHaveBeenCalled(); expect(h.storage.size).toBe(0);
  });
  it("preserves the ordinary listener, its cleanup, booking signal and one-time dedupe", () => {
    const h = confirmationHarness(""); h.render(); const results = h.flush();
    expect(h.install).toHaveBeenCalledOnce(); expect(h.getItem).toHaveBeenCalledWith(STORAGE_KEY);
    expect(h.setItem).toHaveBeenCalledWith(STORAGE_KEY, "1");
    expect(h.window.dataLayer.push).toHaveBeenCalledOnce();
    expect(h.window.dataLayer.push).toHaveBeenCalledWith({ event: "booking_complete" });
    (results[0] as () => void)(); expect(h.cleanup).toHaveBeenCalledOnce();
    h.render(); h.flush(); expect(h.window.dataLayer.push).toHaveBeenCalledOnce();
    const refreshed = confirmationHarness("", { alreadyTracked: true }); refreshed.render(); refreshed.flush();
    expect(refreshed.install).toHaveBeenCalledOnce(); expect(refreshed.window.dataLayer.push).not.toHaveBeenCalled();
  });
  it("keeps the ordinary module dedupe when storage is denied", () => {
    const h = confirmationHarness("", { storageDenied: true }); h.render(); h.flush(); h.render(); h.flush();
    expect(h.window.dataLayer.push).toHaveBeenCalledOnce(); expect(h.install).toHaveBeenCalledOnce();
  });
  it("does not touch denied storage on demo arrival", () => {
    const h = confirmationHarness("?prefill=demo", { storageDenied: true }); h.render(); h.flush();
    expect(h.getItem).not.toHaveBeenCalled(); expect(h.setItem).not.toHaveBeenCalled(); expect(h.window.dataLayer.push).not.toHaveBeenCalled();
  });
  it("leaves all thank-you JSX, copy, calendar attributes and pricing text byte-identical", () => {
    const marker = "  return (\n    <>";
    expect(page.slice(page.indexOf(marker))).toBe(prior("client/src/pages/ThankYou.tsx").slice(prior("client/src/pages/ThankYou.tsx").indexOf(marker)));
  });
  it("retains the existing server Meta exclusion on the redirected document", () => {
    const req = { originalUrl: "/thank-you?prefill=demo", headers: {} };
    expect(metaLeadRequestExcluded(req, "production")).toBe(true);
    const injected = injectMetaLeadGate("<html><head></head><body></body></html>", req, "production");
    expect(injected).toContain("window.__mmdMetaLeadEligible=false;");
    expect(injected).not.toContain("fbevents.js");
  });
});

describe("exact approved redirect source scope", () => {
  it.each(HOMEPAGE_PAYPAL_DEMO_REDIRECT_SOURCE_PATHS)("reconstructs the entire previous %s and rejects unrelated changes", file => {
    expect(beforeHomepagePayPalDemoRedirect(file, source(file))).toBe(prior(file));
    expect(beforeHomepagePayPalDemoRedirect(file, prior(file))).toBe(prior(file));
    expect(() => beforeHomepagePayPalDemoRedirect(file, source(file) + "// unrelated change\n")).toThrow("source scope mismatch");
  });
  it("keeps normal provider order/capture, future-charge and webhook guards byte-identical", () => {
    for (const file of ["server/routers/paypal.ts", "client/src/components/home1/PayPalPaymentForm.tsx", "server/paypalPaymentWebhook.ts", "server/metaLeadTracking.ts", "client/public/meta-lead.js", "client/index.html", "client/src/pages/HomeHrt3.tsx"]) expect(source(file), file).toBe(prior(file));
  });
});
