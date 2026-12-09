import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { beforeEach, afterEach, describe, expect, it, vi } from "vitest";
import { createTirzepatidePaidMetaClaim, injectTirzepatidePaidMetaEligibility, tirzepatidePaidMetaFrameHtml, registerTirzepatidePaidMetaFrame } from "./tirzepatideLpPaidMeta";
import type { TirzepatideLpOrderRecord } from "./tirzepatideLpRecords";
import type { TirzepatideLpPaymentStore } from "./tirzepatideLpPayment";
import { webcrypto } from "node:crypto";

const ORDER = "10000000-0000-4000-8000-000000000001", CHECKOUT = "20000000-0000-4000-8000-000000000002", EVENT = "30000000-0000-4000-8000-000000000003";
const NATIVE = "NV" + ORDER.replace(/-/g, "").toUpperCase(), TOKEN = "A".repeat(43), NOW = 1800000000000;
const auth = { clientCheckoutUUID: CHECKOUT, paymentToken: TOKEN, paypalOrderId: NATIVE };
function record(): TirzepatideLpOrderRecord {
  return { clientCheckoutUUID: CHECKOUT, internalOrderUUID: ORDER, paymentToken: TOKEN, paypalOrderId: NATIVE,
    provider: "netvalve", mode: "live", is_test: false, demo_mode: false, state: "verified", netvalveTransactionId: "1234567",
    totalCents: 32400, shippingCents: 2500, deliveries: { paid: { status: "sent", attempts: 1, nextAttemptAt: 0, httpStatus: 204 } },
    verifiedPayment: { internalOrderUUID: ORDER, paypalOrderId: NATIVE, captureId: "1234567", provider: "netvalve", mode: "live", is_test: false,
      status: "COMPLETED", currency: "USD", amount: "324.00", shipping_fee: "25.00", verifiedAt: NOW - 1000 } } as unknown as TirzepatideLpOrderRecord;
}
function harness(input = record()) {
  let saved = structuredClone(input), queue = Promise.resolve();
  const save = vi.fn(async (r: TirzepatideLpOrderRecord) => { saved = structuredClone(r); });
  const store = { withRecord: vi.fn((_id: string, work: (locked: any) => Promise<unknown>) => {
    const task = queue.then(() => work({ read: async () => structuredClone(saved), save }));
    queue = task.then(() => undefined, () => undefined); return task;
  }) } as unknown as TirzepatideLpPaymentStore<TirzepatideLpOrderRecord>;
  return { claim: createTirzepatidePaidMetaClaim(store, { randomUUID: () => EVENT, now: () => NOW }), save, store, current: () => saved };
}
beforeEach(() => vi.stubEnv("NODE_ENV", "production")); afterEach(() => vi.unstubAllEnvs());

describe("durable Corepay paid Lead permission", () => {
  it("returns only an independent random event ID after committing one claim and leaves payment/outbox unchanged", async () => {
    const h = harness(), before = structuredClone(h.current());
    expect(await h.claim(auth)).toEqual({ eligible: true, eventId: EVENT });
    expect(h.save).toHaveBeenCalledOnce();
    expect(h.current().paidMetaClaim).toEqual({ eventId: EVENT, claimedAt: NOW });
    const { paidMetaClaim: _claim, ...rest } = h.current(); expect(rest).toEqual(before);
    expect(await h.claim(auth)).toEqual({ eligible: false }); expect(h.save).toHaveBeenCalledOnce();
  });
  it("serializes simultaneous tabs and does not reissue after a new handler/restart", async () => {
    const h = harness(); const outcomes = await Promise.all(Array.from({ length: 12 }, () => h.claim(auth)));
    expect(outcomes.filter(r => r.eligible)).toHaveLength(1);
    expect(await createTirzepatidePaidMetaClaim(h.store)(auth)).toEqual({ eligible: false });
  });
  const badRecords: Array<[string, (r: TirzepatideLpOrderRecord) => void]> = [
    ["sandbox", r => { r.mode = "sandbox"; r.is_test = true; }], ["test", r => { r.is_test = true; }],
    ["demo", r => { r.demo_mode = true; }], ["simulation", r => { r.demoSimulation = { status: "checkout_complete" }; }],
    ["admin", r => { r.adminSample = {} as any; }], ["PayPal", r => { r.provider = "paypal"; }],
    ["pending", r => { r.state = "ready"; }], ["declined", r => { r.state = "declined"; }], ["uncertain", r => { r.state = "capture_uncertain"; }],
    ["missing capture verification", r => { r.verifiedPayment = undefined; }], ["wrong capture ID", r => { r.netvalveTransactionId = "7654321"; }],
    ["claimed flag", r => { r.paidMetaClaim = { eventId: EVENT, claimedAt: NOW }; }],
    ["wrong payment mode", r => { r.verifiedPayment!.mode = "sandbox"; }], ["payment is test", r => { r.verifiedPayment!.is_test = true; }],
    ["payment is pending", r => { r.verifiedPayment!.status = "PENDING" as any; }], ["wrong provider", r => { r.verifiedPayment!.provider = "paypal"; }],
    ["wrong currency", r => { r.verifiedPayment!.currency = "EUR" as any; }], ["wrong order", r => { r.verifiedPayment!.internalOrderUUID = CHECKOUT; }],
    ["wrong total", r => { r.verifiedPayment!.amount = "1.00"; }], ["wrong shipping", r => { r.verifiedPayment!.shipping_fee = "0.00"; }],
    ["no native reference", r => { r.verifiedPayment!.captureId = ""; }], ["bad timestamp", r => { r.verifiedPayment!.verifiedAt = NaN; }],
  ];
  it.each(badRecords)("suppresses %s", async (_name, change) => { const r = record(); change(r); const h = harness(r); expect(await h.claim(auth)).toEqual({ eligible: false }); expect(h.save).not.toHaveBeenCalled(); });
  it.each([{ ...auth, paymentToken: "B".repeat(43) }, { ...auth, paypalOrderId: "OTHERORDER" }, { ...auth, clientCheckoutUUID: "bad" }, { ...auth, email: "do-not-send@example.invalid" }, { ...auth, eventId: EVENT }])("rejects malformed, forged or extra input %j", async input => { const h = harness(); expect(await h.claim(input)).toEqual({ eligible: false }); expect(h.save).not.toHaveBeenCalled(); });
  it("fails closed on missing records, failed commits, clock rollback or nonrandom identifiers", async () => {
    const h = harness(); h.save.mockRejectedValueOnce(new Error("DB down")); expect(await h.claim(auth)).toEqual({ eligible: false });
    for (const id of [ORDER, CHECKOUT, "1234567", "patient-id"]) expect(await createTirzepatidePaidMetaClaim(h.store, { randomUUID: () => id, now: () => NOW })(auth)).toEqual({ eligible: false });
    expect(await createTirzepatidePaidMetaClaim(h.store, { randomUUID: () => EVENT, now: () => NOW - 2000 })(auth)).toEqual({ eligible: false });
    expect(await createTirzepatidePaidMetaClaim({ withRecord: async (_id, work) => work({ read: async () => null } as any) })(auth)).toEqual({ eligible: false });
  });
});

function child(enabled = true) {
  const listeners: Record<string, Function> = {}, scripts: any[] = [], messages: any[] = [];
  const parent = {}, w: any = { parent, addEventListener: (t: string, fn: Function) => { listeners[t] = fn; } }; w.window = w;
  (parent as any).postMessage = (data: unknown) => messages.push(data);
  const document = { createElement: () => ({}), getElementsByTagName: () => [{ parentNode: { insertBefore: (s: any) => scripts.push(s) } }] };
  runInNewContext(tirzepatidePaidMetaFrameHtml(enabled).match(/<script>([\s\S]*?)<\/script>/)![1], { window: w, document, get fbq() { return w.fbq; } });
  return { scripts, messages, dispatch: (data: any, origin = "https://medmethoddirect.com", source = parent) => listeners.message?.({ data, origin, source }), calls: () => Array.from(w.fbq?.queue ?? []).map((a: any) => Array.from(a)) };
}
describe("empty neutral measurement document", () => {
  it("loads one base PageView and a single parameter-free Lead with fourth-argument eventID", () => {
    const h = child(); expect(h.scripts).toEqual([]); h.dispatch({ type: "mmd_paid_meta_lead", eventId: EVENT }); expect(h.scripts).toEqual([]);
    h.dispatch({ type: "mmd_paid_meta_base" }); h.dispatch({ type: "mmd_paid_meta_base" });
    expect(h.calls()).toEqual([["set", "autoConfig", false, "1651526243430714"], ["init", "1651526243430714"], ["track", "PageView"]]);
    h.dispatch({ type: "mmd_paid_meta_lead", eventId: EVENT }); h.dispatch({ type: "mmd_paid_meta_lead", eventId: EVENT });
    expect(h.calls().at(-1)).toEqual(["track", "Lead", {}, { eventID: EVENT }]); expect(h.calls()).toHaveLength(4);
    expect(h.scripts).toHaveLength(1); expect(h.scripts[0].referrerPolicy).toBe("no-referrer");
    expect(tirzepatidePaidMetaFrameHtml(true)).not.toMatch(/<input|<form|<iframe|Tirzepatide|Corepay|patient|amount|value:|currency:/i);
  });
  it.each([{ type: "Purchase" }, { type: "mmd_paid_meta_base", email: "x" }, { type: "mmd_paid_meta_lead", eventId: EVENT, plan: "x" }, { type: "mmd_paid_meta_lead", eventId: "1234567" }])("rejects unknown or data-bearing child messages %j", data => { const h = child(); h.dispatch(data); expect(h.scripts).toEqual([]); });
  it("rejects wrong parent/origin and excludes nonproduction documents", () => { const h = child(); h.dispatch({ type: "mmd_paid_meta_base" }, "null"); h.dispatch({ type: "mmd_paid_meta_base" }, "https://evil.example"); h.dispatch({ type: "mmd_paid_meta_base" }, "https://medmethoddirect.com", {}); expect(h.scripts).toEqual([]); expect(child(false).messages).toEqual([]); });
  it.each(["development", "test", "production"])("injects eligibility for %s only", mode => {
    const html = '<script src="/assets/tirzepatide-lp-paid-meta.js?v=1" referrerpolicy="no-referrer"></script>';
    expect(injectTirzepatidePaidMetaEligibility(html, { originalUrl: "/Tirzepatide-LP", headers: {} } as any, mode)).toContain(`Eligible=${mode === "production" ? "true" : "false"}`);
    for (const q of ["?prefill=demo", "?demo=secret", "?admin=1", "?qa=1"]) expect(injectTirzepatidePaidMetaEligibility(html, { originalUrl: "/Tirzepatide-LP" + q, headers: {} } as any, mode)).toContain("Eligible=false");
  });
  it("registers one no-store/no-referrer endpoint and rejects query/hash aliases", () => {
    const app = { get: vi.fn() }; registerTirzepatidePaidMetaFrame(app as any); expect(app.get.mock.calls[0][0]).toBe("/mmd-measurement");
    const handler = app.get.mock.calls[0][1]; const res: any = { set: vi.fn().mockReturnThis(), type: vi.fn().mockReturnThis(), send: vi.fn(), status: vi.fn().mockReturnThis(), end: vi.fn() };
    handler({ originalUrl: "/mmd-measurement?secret=1", headers: {} }, res); expect(res.status).toHaveBeenCalledWith(404); expect(res.send).not.toHaveBeenCalled();
    handler({ originalUrl: "/mmd-measurement", headers: {} }, res); expect(res.set.mock.calls[0][0]["Referrer-Policy"]).toBe("no-referrer"); expect(res.send).toHaveBeenCalled();
  });
});

const gateSource = readFileSync(new URL("../client/public/assets/tirzepatide-lp-paid-meta.js", import.meta.url), "utf8");
function gate(query = "", production = false, storage = new Map<string, string>()) {
  const listeners: Record<string, Function> = {}, nodes: any[] = [], messages: any[] = [], logs: string[] = [];
  const childWindow = { postMessage: (d: unknown) => messages.push(d) };
  const document: any = { readyState: "complete", getElementById: () => null, createElement: () => ({ setAttribute: vi.fn(), contentWindow: childWindow }), body: { appendChild: (n: unknown) => nodes.push(n) } };
  const w: any = { __mmdTirzPaidMetaEligible: production, location: { protocol: "https:", hostname: "medmethoddirect.com", search: query, hash: "" }, console: { info: (s: string) => logs.push(s) },
    crypto: { subtle: webcrypto.subtle, randomUUID: () => EVENT }, localStorage: { getItem: (k: string) => storage.get(k) ?? null, setItem: (k: string, v: string) => storage.set(k, v) },
    addEventListener: (t: string, fn: Function) => { listeners[t] = fn; }, removeEventListener: () => undefined };
  // Script reads flags before existing HTML scrubs URLs; defer boot until after that scrub.
  document.readyState = "loading"; document.addEventListener = (t: string, fn: Function) => { listeners[t] = fn; };
  runInNewContext(gateSource, { window: w, document, URLSearchParams, TextEncoder, Uint8Array, Set });
  w.location.search = ""; listeners.DOMContentLoaded();
  return { nodes, messages, logs, w, storage, confirm: w.MmdTirzepatideLpPaidMeta.confirmed, ready: () => listeners.message?.({ source: childWindow, origin: "null", data: { type: "mmd_paid_meta_ready" } }) };
}
const liveReceipt = () => ({ internalOrderUUID: ORDER, provider: "netvalve", status: "COMPLETED", mode: "live", is_test: false, captureId: "1234567" });
describe("LP-only browser gate", () => {
  it("emits one event after a server claim, never sends an order or receipt to the child", async () => {
    const h = gate("?utm_source=example#ignored", true); h.ready(); const claim = vi.fn(async () => ({ eligible: true, eventId: EVENT }));
    expect(h.messages).toEqual([]); // Empty frame is dormant until a valid Live claim.
    expect(await h.confirm(liveReceipt(), claim)).toBe(true); expect(await h.confirm(liveReceipt(), claim)).toBe(false);
    expect(claim).toHaveBeenCalledOnce(); expect(h.messages).toEqual([{ type: "mmd_paid_meta_base" }, { type: "mmd_paid_meta_lead", eventId: EVENT }]);
    expect(JSON.stringify(h.messages)).not.toContain(ORDER); expect(h.nodes[0].src).toBe("/mmd-measurement");
    expect(h.nodes[0].setAttribute).toHaveBeenCalledWith("sandbox", "allow-scripts");
  });
  it("logs once in demo/Sandbox debug, never invokes live permission or loads Meta", async () => {
    const h = gate("?prefill=demo&meta_debug=1", true), claim = vi.fn();
    const r = { ...liveReceipt(), mode: "sandbox", is_test: true, captureId: null, simulated: true, payment_verified: false };
    expect(await h.confirm(r, claim)).toBe(true); expect(await h.confirm(r, claim)).toBe(false);
    expect(h.nodes).toEqual([]); expect(claim).not.toHaveBeenCalled(); expect(h.logs.filter(s => s.includes('"event":"Lead"'))).toHaveLength(1);
    const next = gate("?prefill=demo&meta_debug=1", true, h.storage); expect(await next.confirm(r, claim)).toBe(false); expect(next.nodes).toEqual([]);
  });
  it.each(["?prefill=demo", "?demo=secret", "?hjtest=secret", "?admin=1", "?qa=1", "?test=1", "?mode=sandbox", "?meta_debug=1&meta_debug=1", "?meta_debug=0", "?meta_debug=", "?meta_debug=invalid"])("excludes %s without debug", async query => { const h = gate(query, true), claim = vi.fn(); expect(await h.confirm(liveReceipt(), claim)).toBe(false); expect(h.nodes).toEqual([]); expect(claim).not.toHaveBeenCalled(); });
  it.each(["PENDING", "DECLINED", "FAILED", "APPROVED"])("never logs or claims %s", async status => { const h = gate("?meta_debug=1", true), claim = vi.fn(); expect(await h.confirm({ ...liveReceipt(), status }, claim)).toBe(false); expect(h.logs.filter(s => s.includes('"event":"Lead"'))).toEqual([]); expect(claim).not.toHaveBeenCalled(); });
  it("suppresses Sandbox, PayPal, malformed claims, storage errors and dirty URLs in live mode", async () => {
    for (const r of [{ ...liveReceipt(), mode: "sandbox", is_test: true }, { ...liveReceipt(), provider: "paypal" }, { ...liveReceipt(), payment_verified: false }]) { const h = gate("", true), claim = vi.fn(); expect(await h.confirm(r, claim)).toBe(false); expect(claim).not.toHaveBeenCalled(); }
    for (const result of [{ eligible: false }, { eligible: true, eventId: "1234567" }, { eligible: true, eventId: EVENT, email: "x" }]) { const h = gate("", true); h.ready(); expect(await h.confirm(liveReceipt(), async () => result)).toBe(false); expect(h.messages).toHaveLength(0); }
    const h = gate("", true); h.ready(); h.w.location.hash = "#checkout"; expect(await h.confirm(liveReceipt(), vi.fn())).toBe(false);
    const fail = gate("", true); fail.w.localStorage.setItem = () => { throw new Error(); }; expect(await fail.confirm(liveReceipt(), async () => ({ eligible: true, eventId: EVENT }))).toBe(false);
  });
  it("has no click, field, step, completion or external-request instrumentation", () => expect(gateSource).not.toMatch(/addEventListener\("(?:click|change|input|submit)|fbq\(|fetch\(|sendBeacon|XMLHttpRequest|https:\/\/www.facebook|Purchase|CompleteRegistration|InitiateCheckout|ViewContent|identify\(/));
});
