import { readFileSync } from "node:fs";
import { createContext, runInContext } from "node:vm";
import { describe, expect, it, vi } from "vitest";

const html = readFileSync(new URL("../client/public/tirzepatide-lp.html", import.meta.url), "utf8");
const note = html.slice(html.indexOf("        function defaultNote(id)"), html.indexOf("        function show()"));
const initialization = html.slice(html.indexOf("        function initializePayment()"), html.indexOf("        /* ---------------- Progress / chrome ---------------- */"));
const sandboxNote = "Corepay / NetValve Sandbox · Secure card fields. No real charge.";

function context(mode: string | null = null, demo = false) {
  const getPaymentMode = vi.fn(() => mode);
  const api = {getPaymentMode, init: vi.fn(async () => ({status: "ready"}))};
  const values = {api, demoEnabled: demo, demoInfo: {checkout: "simulated"}, P2: ["p2-intro"], FOOT_NOTES: {"v-checkout": sandboxNote},
    PHASE2_TIME: "about 5 minutes", netvalveSandboxReceipt: () => false, paymentReady: false, paymentInitializing: false,
    orderVerified: false, demoRequested: demo, demoAccessAllowed: () => true, phase1: () => ({}), setBusy: vi.fn(), showError: vi.fn(),
    paidScreen: vi.fn(), quote: null, quotes: {}, S: {plan: "monthly"}, renderQuote: vi.fn(), emitNeutral: vi.fn(), demoUnavailable: vi.fn(),
    flow: ["v-checkout"], idx: 0, noteEl: {textContent: "initial"}};
  const vm = createContext(values);
  runInContext(note + initialization, vm);
  return {vm, values, getPaymentMode};
}

describe("normal checkout selected-mode notice", () => {
  it("does not claim Sandbox before the server-selected mode is known", () => {
    const {vm} = context();
    expect(runInContext('defaultNote("v-checkout")', vm)).toBe("Corepay / NetValve · Secure card fields.");
  });
  it("labels Sandbox honestly after selected-mode initialization", async () => {
    const {vm, values} = context("sandbox");
    runInContext("initializePayment()", vm);
    await new Promise(resolve => setImmediate(resolve));
    expect(values.api.init).toHaveBeenCalledTimes(1);
    expect(values.paymentReady).toBe(true);
    expect(values.noteEl.textContent).toBe(sandboxNote);
  });
  it("warns that normal Live checkout charges the card without showing Sandbox or demo text", async () => {
    const {vm, values} = context("live");
    runInContext("initializePayment()", vm);
    await new Promise(resolve => setImmediate(resolve));
    expect(values.noteEl.textContent).toContain("Your card will be charged when you complete your order.");
    expect(values.noteEl.textContent).not.toMatch(/Sandbox|demo|No real charge/i);
  });
  it("keeps simulated demo provider-free even when the normal secret is Live", () => {
    const {vm, getPaymentMode} = context("live", true);
    expect(runInContext('defaultNote("v-checkout")', vm)).toBe("Simulated checkout — no payment transaction or charge. Dummy card display only.");
    expect(getPaymentMode).not.toHaveBeenCalled();
  });
  it("does not overwrite another screen after a delayed SDK initialization", async () => {
    const {vm, values} = context("live");
    values.flow[0] = "q-email";
    runInContext("initializePayment()", vm);
    await new Promise(resolve => setImmediate(resolve));
    expect(values.noteEl.textContent).toBe("initial");
  });
  it("retains normal Phase 2 wording and masking without changing clinical screens", () => {
    const {vm} = context("live");
    expect(runInContext('defaultNote("p2-intro")', vm)).toContain("Phase 2 · about 5 minutes ·");
    expect(html).toContain("data-hj-suppress");
    expect(html).toContain("data-cs-mask");
  });
});
