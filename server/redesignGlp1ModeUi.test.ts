import { createServer } from "node:http";
import { readFileSync } from "node:fs";
import path from "node:path";
import vm from "node:vm";
import express from "express";
import { afterEach, describe, expect, it, vi } from "vitest";
import { registerRedesignGlp1Routes } from "./redesignGlp1Routes";
import { TIRZEPATIDE_LP_CONTENT_SECURITY_POLICY } from "./tirzepatideLpPrivacy";

const root = path.resolve("client/src/redesign/standalone/website");
const html = readFileSync("client/src/redesign/standalone/glp1-intake.html", "utf8");
const wrapper = readFileSync("client/src/redesign/components/glp1-intake-api.js", "utf8");
const live = "https://tokenfield.netvalve.com", sandbox = "https://tokenfield.uat.sandbox-netvalve.com";
afterEach(() => { vi.unstubAllEnvs(); vi.restoreAllMocks(); });
async function document(mode: string | undefined, query = "") {
  vi.stubEnv("TIRZ_LP_NETVALVE_MODE", mode);
  const app = express(); registerRedesignGlp1Routes(app, root, true);
  const server = createServer(app);
  await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
  const address = server.address(); if (!address || typeof address === "string") throw Error("Missing listener");
  try {
    const response = await fetch(`http://127.0.0.1:${address.port}/redesign/intake${query}`);
    return { status: response.status, csp: response.headers.get("content-security-policy")!, text: await response.text(), referrer: response.headers.get("referrer-policy") };
  } finally { server.closeAllConnections(); await new Promise<void>(resolve => server.close(() => resolve())); }
}
describe("real redesign document follows the shared secret-selected privacy policy", () => {
  it.each(["sandbox", "live", undefined] as const)("permits only the selected %s hosted fields origin", async mode => {
    const result = await document(mode), expected = mode === "live" ? live : sandbox;
    expect(result.status).toBe(200); expect(result.referrer).toBe("no-referrer");
    for (const directive of ["script-src", "connect-src", "frame-src"]) expect(result.csp.split("; ").find(v => v.startsWith(directive))).toContain(expected);
    expect(result.csp).not.toContain(mode === "live" ? sandbox : live);
    expect(result.csp).not.toMatch(/hotjar|contentsquare|facebook|report-uri|report-to|\*/);
    if (mode !== "live") expect(result.csp).toBe(TIRZEPATIDE_LP_CONTENT_SECURITY_POLICY);
  });
  it.each(["LIVE", "", " live", "invalid"])("invalid selector %j allows no provider", async mode => {
    const result = await document(mode); expect(result.status).toBe(200);
    expect(result.csp).not.toContain("netvalve"); expect(result.csp).toContain("frame-src 'none'");
  });
  it.each(["?prefill=demo", "?prefill=invalid", "?prefill=demo&prefill=demo"])("keeps %s provider-free despite the Live selector", async query => {
    const result = await document("live", query); expect(result.status).toBe(200);
    expect(result.csp).not.toContain("netvalve"); expect(result.csp).toContain("frame-src 'none'");
    expect(result.text).toContain("glp1-intake-api.js");
  });
});
function actualFunction(name: string, next: string) {
  const start = html.indexOf(`        function ${name}(`), end = html.indexOf(next, start);
  if (start < 0 || end <= start) throw Error("Missing actual function boundary");
  return html.slice(start, end);
}
const notes = actualFunction("netvalveSandboxReceipt", "        function show()");
function note(mode: unknown, options: { demo?: boolean; receipt?: any; screen?: string } = {}) {
  const scope: any = { api: { getPaymentMode: () => mode, getReceipt: () => options.receipt ?? null }, demoEnabled: options.demo ?? false,
    demoInfo: { checkout: "simulated" }, P2: ["p2-intro"], PHASE2_TIME: "about 5 minutes", FOOT_NOTES: { "v-checkout": "Corepay / NetValve Sandbox · Secure card fields. No real charge.", "v-plan": "Original plan note" }, screen: options.screen ?? "v-checkout" };
  vm.runInNewContext(notes + ";result=defaultNote(screen);", scope); return scope.result;
}
describe("actual redesign checkout note functions", () => {
  it("Live clearly discloses a charge, never a Sandbox no-charge claim", () => {
    expect(note("live")).toBe("Corepay / NetValve · Secure card fields. Your card will be charged when you complete your order.");
    expect(note("live")).not.toMatch(/Sandbox|No real charge/);
  });
  it("Sandbox retains the original test notice", () => { expect(note("sandbox")).toBe("Corepay / NetValve Sandbox · Secure card fields. No real charge."); });
  it.each([null, undefined, "INVALID"])("unknown mode %s has an honest neutral notice", mode => { expect(note(mode)).toBe("Corepay / NetValve · Secure card fields."); });
  it("demo wins over Live and remains a simulated checkout", () => { expect(note("live", { demo: true })).toContain("Simulated checkout — no payment transaction or charge"); });
  it("old Sandbox receipt keeps its original medical test notice under current Live", () => {
    expect(note("live", { screen: "p2-intro", receipt: { provider: "netvalve", status: "COMPLETED", mode: "sandbox", is_test: true } })).toContain("SANDBOX TEST — no real charge");
  });
  it("Live receipt has no false Sandbox medical notice", () => { expect(note("live", { screen: "p2-intro", receipt: { provider: "netvalve", status: "COMPLETED", mode: "live", is_test: false } })).not.toMatch(/SANDBOX|no real charge/); });
  it("unrelated plan note is unchanged", () => { expect(note("live", { screen: "v-plan" })).toBe("Original plan note"); });
  it("checkout initialization updates only its current-screen note after readiness", async () => {
    const initialize = actualFunction("initializePayment", "        /* ---------------- Progress / chrome");
    const scope: any = { demoAccessAllowed: () => true, recoveryPending: false, recoveryBlocked: false, paymentReady: false, paymentInitializing: false,
      orderVerified: false, api: { init: vi.fn(async () => ({ status: "ready" })) }, phase1: vi.fn(), setBusy: vi.fn(), paymentError: vi.fn(), paidScreen: vi.fn(), quote: {},
      context: {}, quotes: {}, S: { plan: "monthly" }, shippingState: vi.fn(), showError: vi.fn(), emitNeutral: vi.fn(), demoRequested: false,
      demoUnavailable: vi.fn(), renderQuote: vi.fn(), defaultNote: () => note("live"), flow: ["v-checkout"], idx: 0, noteEl: { textContent: "old" } };
    vm.runInNewContext(initialize + ";initializePayment();", scope); await new Promise(resolve => setTimeout(resolve, 0));
    expect(scope.paymentReady).toBe(true); expect(scope.noteEl.textContent).toContain("Your card will be charged");
    scope.paymentReady = false; scope.flow = ["q-email"]; scope.noteEl.textContent = "email unchanged";
    vm.runInNewContext("initializePayment();", scope); await new Promise(resolve => setTimeout(resolve, 0)); expect(scope.noteEl.textContent).toBe("email unchanged");
  });
});
function wrapperHarness(mode: "sandbox" | "live", demo = false) {
  let callbacks: any;
  const phase = { drug: "tirzepatide", size: "", plan: "monthly", medication_choice: "tirzepatide", source: "redesign",
    first_name: "Synthetic", last_name: "Patient", email: "synthetic@example.invalid", height_feet: 5, height_inches: 10, weight_lbs: 220,
    medical_conditions: [], biological_sex: "Male" };
  const receipt = { provider: "netvalve", internalOrderUUID: "ee6fc51f-b2cc-4d13-a459-0b1f05b018a0", amount: "154.00", shipping_fee: "25.00", captureId: "100001", mode, is_test: mode === "sandbox", status: "COMPLETED" };
  const window: any = { console: { info: vi.fn() }, fetch: vi.fn(async () => { throw Error("Network forbidden"); }),
    MmdRedesignGlp1Context: { valid: true, demoRequested: demo, getSelection: () => ({ drug: phase.drug, plan: phase.plan, size: phase.size }) },
    MmdRedesignNetvalveTransport: () => ({ init: async (input: any) => { callbacks = input; return { status: "ready" }; }, getPaymentMode: () => mode, getReceipt: () => receipt }) };
  vm.runInNewContext(wrapper, { window, document: { querySelector: () => null }, Promise, Set, Uint8Array });
  return { api: window.MmdRedesignGlp1Api, window, phase, receipt, verified: () => callbacks.onVerified(receipt) };
}
describe("actual redesign wrapper keeps mode read-only and payment log truthful", () => {
  it.each(["sandbox", "live"] as const)("returns %s and derives disabled payload mode/test flag from the original receipt", async mode => {
    const h = wrapperHarness(mode); expect(h.api.getPaymentMode()).toBeNull();
    await h.api.init({ getPhase1: () => h.phase, onVerified: vi.fn() });
    expect(h.api.getPaymentMode()).toBe(mode); h.verified();
    const payload = h.window.console.info.mock.calls[0][1];
    expect(payload.payment_environment).toBe(mode); expect(payload.is_test).toBe(mode === "sandbox");
    expect(payload.clinical_dispatch).toBe("disabled"); expect(payload.sent).toBe(false); expect(h.window.fetch).not.toHaveBeenCalled();
  });
  it("mock demo mode remains Sandbox without creating a normal transport or making requests", () => {
    const h = wrapperHarness("live", true); expect(h.api.getPaymentMode()).toBe("sandbox"); expect(h.window.fetch).not.toHaveBeenCalled();
  });
});
