import { afterEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { initializeTirzepatideLpNetvalveFields } from "./tirzepatideLpNetvalve";
import { beforeTirzepatideLpDoctorReviews } from "./fixtures/tirzepatideLpDoctorReviewsDelta";
import { beforeTirzepatideLpLiveMode } from "./fixtures/tirzepatideLpLiveModeDelta";

const CONFIG = { mode: "sandbox" as const, apiKey: "PRIVATE-API-KEY", clientId: "PRIVATE-CLIENT-ID", siteId: "private-site-id" };
const TOKEN = "735be51c-350a-4d91-af8a-f26300804a9b";
const SDK = `https://tokenfield.uat.sandbox-netvalve.com/sdk/index.TestBuild.js?paymentToken=${TOKEN}&jwtToken=PRIVATE-JWT`;
const raw = () => ({ responseCode: "GTW_1003", paymentToken: TOKEN, netvalveScriptSrc: SDK, integrity: `sha384-${Buffer.alloc(48, 7).toString("base64")}`, extra: "PRIVATE-PATIENT-CARD-RESPONSE" });
const log = () => vi.spyOn(console, "info").mockImplementation(() => {});
function event(spy: ReturnType<typeof log>) {
  expect(spy).toHaveBeenCalledOnce();
  expect(spy.mock.calls[0]).toHaveLength(1);
  const line = String(spy.mock.calls[0][0]);
  expect(line.startsWith("[NetValveFields] ")).toBe(true);
  for (const secret of [CONFIG.apiKey, CONFIG.clientId, CONFIG.siteId, TOKEN, SDK, "PRIVATE-JWT", "PRIVATE-PATIENT", "PRIVATE-NETWORK", "PRIVATE-HEADER"]) expect(line).not.toContain(secret);
  const value = JSON.parse(line.slice("[NetValveFields] ".length));
  expect(Object.keys(value).sort()).toEqual(["deadline_fired", "diagnostic_id", "elapsed_ms", "event", "http_status", "outcome", "phase", "timeout_ms"].sort());
  expect(value.event).toBe("netvalve_hpf_initialize");
  expect(value.diagnostic_id).toMatch(/^[a-f0-9-]{36}$/);
  expect(value.elapsed_ms).toBeGreaterThanOrEqual(0);
  expect(Number.isInteger(value.elapsed_ms)).toBe(true);
  return value;
}
afterEach(() => { vi.restoreAllMocks(); vi.useRealTimers(); });

describe("initializer-only safe server diagnostics", () => {
  it("logs one fixed success record and leaves all five returned fields unchanged", async () => {
    const spy = log(), fetch = vi.fn(async () => new Response(JSON.stringify(raw())));
    const result = await initializeTirzepatideLpNetvalveFields({ config: () => CONFIG, fetch: fetch as any });
    expect(result).toEqual({ provider: "netvalve", mode: "sandbox", paymentToken: TOKEN, scriptSrc: SDK, integrity: raw().integrity });
    expect(event(spy)).toMatchObject({ phase: "validate", outcome: "success", http_status: 200, timeout_ms: 4000, deadline_fired: false });
    expect(fetch).toHaveBeenCalledOnce();
  });
  it("logs configuration failure without contacting the gateway or including its raw error", async () => {
    const spy = log(), fetch = vi.fn();
    await expect(initializeTirzepatideLpNetvalveFields({ config: () => { throw Error(CONFIG.apiKey); }, fetch })).rejects.toMatchObject({ code: "not_configured" });
    expect(event(spy)).toMatchObject({ phase: "config", outcome: "config_invalid", http_status: null, deadline_fired: false });
    expect(fetch).not.toHaveBeenCalled();
  });
  it("classifies a configuration-stage deadline without making an upstream request", async () => {
    const spy = log(), fetch = vi.fn();
    await expect(initializeTirzepatideLpNetvalveFields({ config: () => new Promise(() => {}), providerTimeoutMs: 5, fetch })).rejects.toMatchObject({ code: "not_configured" });
    expect(event(spy)).toMatchObject({ phase: "config", outcome: "deadline", http_status: null, timeout_ms: 5, deadline_fired: true });
    expect(fetch).not.toHaveBeenCalled();
  });
  it.each([400, 401, 403, 429, 500, 503])("records only HTTP %s and never reads the rejected response body", async status => {
    const spy = log(), response = new Response("PRIVATE-PATIENT-CARD-RESPONSE", { status, headers: { "PRIVATE-HEADER": CONFIG.apiKey } });
    const text = vi.spyOn(response, "text");
    await expect(initializeTirzepatideLpNetvalveFields({ config: () => CONFIG, fetch: vi.fn(async () => response) as any })).rejects.toMatchObject({ code: "provider_unavailable" });
    expect(event(spy)).toMatchObject({ phase: "fetch", outcome: "http_error", http_status: status, deadline_fired: false });
    expect(text).not.toHaveBeenCalled();
  });
  it("classifies a network exception without printing its message, stack or code", async () => {
    const spy = log();
    await expect(initializeTirzepatideLpNetvalveFields({ config: () => CONFIG, fetch: vi.fn(async () => { throw Object.assign(new Error("PRIVATE-NETWORK-" + CONFIG.apiKey), { code: "PRIVATE-NETWORK-CODE" }); }) as any })).rejects.toMatchObject({ code: "provider_unavailable" });
    expect(event(spy)).toMatchObject({ phase: "fetch", outcome: "network_error", http_status: null, deadline_fired: false });
  });
  it("does not mistake an upstream AbortError for the application deadline", async () => {
    const spy = log();
    await expect(initializeTirzepatideLpNetvalveFields({ config: () => CONFIG, fetch: vi.fn(async () => { throw new DOMException("PRIVATE-NETWORK", "AbortError"); }) as any })).rejects.toMatchObject({ code: "provider_unavailable" });
    expect(event(spy)).toMatchObject({ outcome: "network_error", deadline_fired: false });
  });
  it("records the actual deadline, aborts the request and ignores later resolution", async () => {
    const spy = log(); let resolve!: (response: Response) => void; let signal!: AbortSignal;
    const fetch = vi.fn((_url, init) => { signal = init.signal; return new Promise<Response>(r => { resolve = r; }); });
    const result = initializeTirzepatideLpNetvalveFields({ config: () => CONFIG, providerTimeoutMs: 5, fetch: fetch as any });
    await expect(result).rejects.toMatchObject({ code: "provider_unavailable" });
    expect(signal.aborted).toBe(true);
    expect(event(spy)).toMatchObject({ phase: "fetch", outcome: "deadline", http_status: null, timeout_ms: 5, deadline_fired: true });
    resolve(new Response(JSON.stringify(raw()))); await Promise.resolve(); await Promise.resolve();
    expect(spy).toHaveBeenCalledOnce(); expect(fetch).toHaveBeenCalledOnce();
  });
  it.each(["fetch", "body"])("ignores late %s rejection after the single deadline record", async phase => {
    const spy = log(); let reject!: (error: Error) => void;
    const pending = () => new Promise<never>((_resolve, r) => { reject = r; });
    const fetch = vi.fn(async () => phase === "fetch" ? pending() : { ok: true, status: 200, text: pending });
    await expect(initializeTirzepatideLpNetvalveFields({ config: () => CONFIG, providerTimeoutMs: 5, fetch: fetch as any })).rejects.toMatchObject({ code: "provider_unavailable" });
    expect(event(spy)).toMatchObject({ phase, outcome: "deadline", deadline_fired: true });
    reject(Error("PRIVATE-NETWORK")); await Promise.resolve(); await Promise.resolve();
    expect(spy).toHaveBeenCalledOnce();
  });
  it("bounds a stalled body read and preserves the received HTTP status", async () => {
    const spy = log(), response = { ok: true, status: 200, text: () => new Promise<string>(() => {}) };
    await expect(initializeTirzepatideLpNetvalveFields({ config: () => CONFIG, providerTimeoutMs: 5, fetch: vi.fn(async () => response) as any })).rejects.toMatchObject({ code: "provider_unavailable" });
    expect(event(spy)).toMatchObject({ phase: "body", outcome: "deadline", http_status: 200, deadline_fired: true });
  });
  it("reports a body read failure without raw response data", async () => {
    const spy = log(), response = { ok: true, status: 200, text: async () => { throw Error("PRIVATE-NETWORK"); } };
    await expect(initializeTirzepatideLpNetvalveFields({ config: () => CONFIG, fetch: vi.fn(async () => response) as any })).rejects.toMatchObject({ code: "provider_unavailable" });
    expect(event(spy)).toMatchObject({ phase: "body", outcome: "network_error", http_status: 200 });
  });
  it("rejects oversized response bodies without logging their content", async () => {
    const spy = log();
    await expect(initializeTirzepatideLpNetvalveFields({ config: () => CONFIG, fetch: vi.fn(async () => new Response("x".repeat(256001))) as any })).rejects.toMatchObject({ code: "provider_unavailable" });
    expect(event(spy)).toMatchObject({ phase: "body", outcome: "body_too_large", http_status: 200 });
  });
  it("classifies invalid JSON without logging provider text or parse exceptions", async () => {
    const spy = log();
    await expect(initializeTirzepatideLpNetvalveFields({ config: () => CONFIG, fetch: vi.fn(async () => new Response("PRIVATE-PATIENT-CARD-RESPONSE")) as any })).rejects.toMatchObject({ code: "provider_unavailable" });
    expect(event(spy)).toMatchObject({ phase: "json", outcome: "json_invalid", http_status: 200 });
  });
  it.each([null, [], { responseCode: "GTW_9001" }, { ...raw(), paymentToken: "4111111111111111" }, { ...raw(), integrity: "INVALID" }, { ...raw(), netvalveScriptSrc: SDK.replace("tokenfield.uat.sandbox-netvalve.com", "evil.invalid") }])("retains strict provider-response rejection for case %#", async response => {
    const spy = log();
    await expect(initializeTirzepatideLpNetvalveFields({ config: () => CONFIG, fetch: vi.fn(async () => new Response(JSON.stringify(response))) as any })).rejects.toMatchObject({ code: "payment_binding_rejected" });
    expect(event(spy)).toMatchObject({ phase: "validate", outcome: "guard_rejected", http_status: 200, deadline_fired: false });
  });
  it("failure-isolates logger exceptions from successful initialization", async () => {
    const spy = vi.spyOn(console, "info").mockImplementation(() => { throw Error("logger unavailable"); });
    await expect(initializeTirzepatideLpNetvalveFields({ config: () => CONFIG, fetch: vi.fn(async () => new Response(JSON.stringify(raw()))) as any })).resolves.toMatchObject({ provider: "netvalve", mode: "sandbox" });
    expect(spy).toHaveBeenCalledOnce();
  });
  it("failure-isolates logger exceptions from the original rejected result", async () => {
    const spy = vi.spyOn(console, "info").mockImplementation(() => { throw Error("logger unavailable"); });
    await expect(initializeTirzepatideLpNetvalveFields({ config: () => CONFIG, fetch: vi.fn(async () => new Response("private", { status: 401 })) as any })).rejects.toMatchObject({ code: "provider_unavailable" });
    expect(spy).toHaveBeenCalledOnce();
  });
  it("keeps the historical Sale, reconciliation, pricing, guards and clinical implementation byte-identical behind exact approved mode edits", () => {
    const file = "server/tirzepatideLpNetvalve.ts";
    const current = beforeTirzepatideLpLiveMode(file, readFileSync(file, "utf8")), baseline = execFileSync("git", ["show", `6642d2cc:${file}`], { encoding: "utf8", maxBuffer: 8 * 1024 * 1024 });
    const marker = "const forbidden = new Set([";
    expect(current.slice(current.indexOf(marker))).toBe(baseline.slice(baseline.indexOf(marker)));
    for (const path of ["server/routers/tirzepatideLp.ts", "server/tirzepatideLpPayment.ts", "client/tirzepatide-lp-netvalve.ts", "client/tirzepatide-lp-transport.ts", "client/public/tirzepatide-lp.html", "server/_core/index.ts"]) {
      const raw = readFileSync(path, "utf8");
      const source = ["server/tirzepatideLpPayment.ts", "server/_core/index.ts"].includes(path) ? raw : beforeTirzepatideLpLiveMode(path, raw);
      // Startup already includes the approved redesign work in the current baseline.
      const reference = path === "server/_core/index.ts" ? "98e15eac" : "6642d2cc";
      expect(path === "client/public/tirzepatide-lp.html" ? beforeTirzepatideLpDoctorReviews(path, source) : source, path).toBe(execFileSync("git", ["show", `${reference}:${path}`], { encoding: "utf8", maxBuffer: 8 * 1024 * 1024 }));
    }
  });
});
