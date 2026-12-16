import { readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { runInNewContext } from "node:vm";
import ts from "typescript";
import { describe, expect, it, vi } from "vitest";
import { homepagePayPalDemoRequested, isHomepagePayPalDemoPayment } from "../shared/homepagePayPalDemo";
import { beforeHomepagePayPalDemo } from "./fixtures/homepagePayPalDemoScope";
import { redesignThemeIntegrationFixture, removeApprovedRedesignThemeIntegration } from "./fixtures/redesign-flow-theme-integration";
const source = (file: string) => {
  const value = readFileSync(file, "utf8");
  return file in redesignThemeIntegrationFixture.files ? removeApprovedRedesignThemeIntegration(file, value) : value;
};
const html = source("client/index.html");
const head = html.match(/<script id="mmd-homepage-paypal-demo">([\s\S]*?)<\/script>/)![1];
const modal = source("client/src/components/home1/LpConsultationModal2.tsx");
const card = source("client/src/components/home1/PayPalPaymentForm.tsx");
function documentFlag(pathname: string, search: string) {
  const window = { location: { pathname, search } };
  runInNewContext(head, { window, URLSearchParams });
  return window as typeof window & { __mmdHomepagePayPalDemo: boolean };
}
describe("homepage demo entry and isolation", () => {
  it.each(["?prefill=demo", "?utm_source=qa&prefill=demo", "?prefill=other&prefill=demo", "?prefill=%64emo"])("captures %s before any later URL cleanup", search => {
    const window = documentFlag("/", search); window.location.search = "";
    expect(homepagePayPalDemoRequested(window)).toBe(true);
    expect(Object.getOwnPropertyDescriptor(window, "__mmdHomepagePayPalDemo")).toMatchObject({ writable: false, configurable: false });
  });
  it.each(["", "?prefill=test", "?demo=1", "?prefill=DEMO", "?prefill=demo-other"])("ordinary entry %s remains ordinary", search => {
    expect(homepagePayPalDemoRequested(documentFlag("/", search))).toBe(false);
  });
  it.each(["/masterclass", "/masterclass3", "/intake/", "/Tirzepatide-LP"])("does not affect %s", pathname => {
    expect(homepagePayPalDemoRequested(documentFlag(pathname, "?prefill=demo"))).toBe(false);
    expect(homepagePayPalDemoRequested({ location: { pathname, search: "?prefill=demo" }, __mmdHomepagePayPalDemo: true })).toBe(false);
  });
  it("does not persist the flag across a new normal document", () => {
    expect(homepagePayPalDemoRequested(documentFlag("/", "?prefill=demo"))).toBe(true);
    expect(homepagePayPalDemoRequested(documentFlag("/", ""))).toBe(false);
    expect(head).not.toMatch(/localStorage|sessionStorage|cookie|fetch|fbq|dataLayer|replaceState/);
  });
  it("loads the tiny entry capture before GTM and the app without changing masterclass split", () => {
    expect(html.indexOf('id="mmd-homepage-paypal-demo"')).toBeLessThan(html.indexOf("<!-- Google Tag Manager -->"));
    const prior = execFileSync("git", ["show", "6c0e1312:client/index.html"], { encoding: "utf8" });
    expect(html.replace(/    <script id="mmd-homepage-paypal-demo">[\s\S]*?<\/script>\n/, "")).toBe(prior);
  });
  it("limits the persistent test marker to its exact source", () => {
    expect(isHomepagePayPalDemoPayment({ landingPage: "/?prefill=demo" })).toBe(true);
    for (const landingPage of ["/", "/masterclass", "/intake/", "/?prefill=demo&other=1"]) expect(isHomepagePayPalDemoPayment({ landingPage })).toBe(false);
  });
  it.each(["client/index.html", "client/src/pages/HomeHrt3.tsx", "client/src/components/home1/LpConsultationModal2.tsx", "client/src/components/home1/PayPalPaymentForm.tsx", "server/routers/paypal.ts"])("strictly reconstructs baseline and rejects unrelated mutations in %s", file => {
    expect(beforeHomepagePayPalDemo(file, source(file))).toBe(execFileSync("git", ["show", `6c0e1312:${file}`], { encoding: "utf8" }));
    expect(() => beforeHomepagePayPalDemo(file, source(file) + "// unrelated change\n")).toThrow("source scope mismatch");
  });
  it("keeps all homepage content identical except demo import, one state and modal prop", () => {
    const current = source("client/src/pages/HomeHrt3.tsx")
      .replace('import { homepagePayPalDemoRequested } from "@shared/homepagePayPalDemo";\n', "")
      .replace('  const [homepageDemo] = useState(() => typeof window !== "undefined" && homepagePayPalDemoRequested(window));\n', "")
      .replace('        homepageDemo={homepageDemo}\n', "");
    expect(current).toBe(execFileSync("git", ["show", "6c0e1312:client/src/pages/HomeHrt3.tsx"], { encoding: "utf8" }));
  });
});

/** Execute the actual TSX with an in-memory hook dispatcher, not a browser or SDK. */
function paymentHarness(homepageDemo: boolean, mode = homepageDemo ? "sandbox" : "live", landingPage = "/") {
  const states: any[] = [], refs: any[] = [];
  let stateIndex = 0, refIndex = 0;
  let effects: (() => unknown)[] = [];
  const query = vi.fn(() => ({ data: { clientId: `${mode}-client`, mode, applePayVaultWebhookConfigured: false }, isLoading: false }));
  const mutate = vi.fn((_: unknown, callbacks: any) => callbacks.onSuccess({ orderId: "ORDER", paymentId: 717 }));
  const remember = vi.fn(), arm = vi.fn(), onComplete = vi.fn(), onError = vi.fn();
  const react = {
    createElement: (type: any, props: any, ...children: any[]) => ({ type, props: { ...props, children } }),
    useState: (initial: any) => { const i = stateIndex++; if (!(i in states)) states[i] = typeof initial === "function" ? initial() : initial; return [states[i], (next: any) => { states[i] = typeof next === "function" ? next(states[i]) : next; }]; },
    useRef: (initial: any) => { const i = refIndex++; return refs[i] ??= { current: initial }; },
    useEffect: (effect: () => unknown) => effects.push(effect),
  };
  const captureMutation = vi.fn((options: any) => ({ options, mutate: vi.fn(), isPending: false }));
  const modules: Record<string, any> = {
    react: { __esModule: true, default: react, ...react },
    "@/lib/trpc": { trpc: { paypal: { getPublicClientId: { useQuery: query }, createOrder: { useMutation: () => ({ mutate, isPending: false }) }, captureOrder: { useMutation: captureMutation } } } },
    "@/lib/metaLeadPaymentHooks": { rememberPaymentLeadProvenance: remember, armVerifiedPaymentLead: arm },
    "@paypal/react-paypal-js": { PayPalScriptProvider: "SDK", PayPalCardFieldsProvider: "FIELDS", PayPalCardFieldsForm: "CARD", usePayPalCardFields: () => ({}) },
    "lucide-react": { CreditCard: "ICON", Lock: "ICON" }, "./PayPalApplePayOption": { default: "APPLE" },
  };
  const exported: any = {};
  const js = ts.transpileModule(card, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.React, esModuleInterop: true } }).outputText;
  runInNewContext(js, { exports: exported, React: react, require: (name: string) => { if (!(name in modules)) throw Error(name); return modules[name]; }, console });
  const render = () => {
    stateIndex = 0; refIndex = 0; effects = [];
    const tree = exported.default({ patientName: "Demo", patientEmail: "demo@example.com", patientPhone: "+15555550100", landingPage, homepageDemo, metaLeadExcluded: false, enableApplePay: true, consultationTotalAmountCents: 19900, remainingAmountCents: 14900, referralCreditAmountCents: 0, onComplete, onError });
    const pending = effects; effects = []; pending.forEach(effect => effect()); return tree;
  };
  return { render, query, mutate, captureMutation, arm, remember, onComplete, onError };
}
describe("actual inline PayPal component with mocked hooks and SDK", () => {
  it.each([true, false])("passes the correct config and order flag for demo=%s", demo => {
    const h = paymentHarness(demo); h.render();
    expect(h.query).toHaveBeenCalledWith(demo ? { homepageDemo: true } : undefined);
    expect(h.mutate.mock.calls[0][0]).toEqual({ patientName: "Demo", patientEmail: "demo@example.com", patientPhone: "+15555550100", landingPage: "/", ...(demo ? { homepageDemo: true } : {}) });
    expect(h.remember).toHaveBeenCalledWith("paypal", "ORDER", { excluded: demo });
    const tree = h.render();
    expect(tree.type).toBe("SDK");
    expect(tree.props.options).toMatchObject({ clientId: `${demo ? "sandbox" : "live"}-client`, components: "card-fields", vault: !demo });
    expect(h.mutate).toHaveBeenCalledTimes(1);
  });
  it.each([["live", "/"], ["sandbox", "/masterclass"]])("wrong demo %s config or %s source cannot create an order", (mode, path) => {
    const h = paymentHarness(true, mode, path); h.render();
    expect(h.mutate).not.toHaveBeenCalled();
    expect(JSON.stringify(h.render())).toContain("Sandbox checkout is unavailable");
  });
  it("demo capture requires server test classification, does not arm Meta, and retains input flags", () => {
    const h = paymentHarness(true); h.render(); const tree = h.render();
    const child = tree.props.children.find((c: any) => c?.props?.orderId);
    expect(child.props.homepageDemo).toBe(true);
    child.type(child.props);
    const options = h.captureMutation.mock.calls[0][0];
    options.onSuccess({ success: true, homepageDemo: true }, { orderId: "ORDER" });
    expect(h.onComplete).toHaveBeenCalledOnce(); expect(h.arm).not.toHaveBeenCalled();
    options.onSuccess({ success: true, metaLeadLivePayment: true }, { orderId: "ORDER" });
    expect(h.onComplete).toHaveBeenCalledOnce(); expect(h.onError).toHaveBeenCalledOnce();
  });
});
describe("actual modal success callback and automation guards", () => {
  it.each([true, false])("success demo=%s follows only its intended handoff", async demo => {
    const start = modal.indexOf("  const handlePaymentComplete = async");
    const end = modal.indexOf("  // First webhook:", start);
    const snippet = modal.slice(start, end) + '\nhandlePaymentComplete("MOCK");';
    const setDemoPaid = vi.fn(), submitPaymentWebhook = vi.fn(), assign = vi.fn();
    const js = ts.transpileModule(snippet, { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText;
    await runInNewContext(js, { isHomepageDemo: demo, setDemoPaid, submitPaymentWebhook, window: { location: { assign } } });
    if (demo) { expect(setDemoPaid).toHaveBeenCalledWith(true); expect(submitPaymentWebhook).not.toHaveBeenCalled(); expect(assign).toHaveBeenCalledOnce(); expect(assign).toHaveBeenCalledWith("/thank-you?prefill=demo"); }
    else { expect(setDemoPaid).not.toHaveBeenCalled(); expect(submitPaymentWebhook).toHaveBeenCalledWith("MOCK"); expect(assign).toHaveBeenCalledWith("/thank-you"); }
  });
  it("blocks demo lead/payment messages and GHL booking listener; hides referral/skip controls", () => {
    expect(modal).toContain('const isHomepageDemo = homepageDemo && landingPage === "/" && startAtPayment;');
    expect(modal).toContain('const referralCodeEnabled = landingPage === "/" && !isHomepageDemo;');
    expect(modal).toContain('if (isHomepageDemo) return;\n    window.addEventListener("message", handleMessage);');
    expect(modal).toContain('const submitLeadWebhook = async () => {\n    if (isHomepageDemo) return;');
    expect(modal).toContain('const submitPaymentWebhook = async (paymentIntentId?: string | null) => {\n    if (isHomepageDemo) return;');
    expect(modal).toContain('import.meta.env.DEV && !isHomepageDemo');
    expect(modal).toContain('data-homepage-sandbox-confirmed data-hj-suppress data-cs-mask');
    expect(modal).toContain('setDemoPaid(false);');
  });
});
