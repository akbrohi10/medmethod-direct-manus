import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { DeferredPaymentRow } from "../shared/tirzepatideDeferred";
import {
  createTirzepatideLpDeferredEmailDelivery,
  type DeferredEmailDeliveryDependencies,
  type DeferredEmailKind,
} from "./tirzepatideLpDeferredEmailDelivery";

const boundaries = vi.hoisted(() => ({ readSettings: vi.fn(), decryptCredential: vi.fn() }));
// No real DB connection, provider request, encryption environment, writes or seed in this suite.
vi.mock("./db", () => ({ getEmailSettings: boundaries.readSettings }));
vi.mock("./emailCredentialCrypto", () => ({ decryptEmailCredential: boundaries.decryptCredential }));

const ORDER_ID = "00000000-0000-4000-8000-000000000001";
const MESSAGE_ID = "49a3999c-0ce1-4ea6-ab68-afcd6dc2e794";
const SECRET = "re_synthetic_secret_do_not_log";
function order(overrides: Partial<DeferredPaymentRow> = {}): DeferredPaymentRow {
  return { orderId: ORDER_ID, name: "SYNTHETIC_PRIVATE_NAME", email: "synthetic@example.invalid",
    phone: "SYNTHETIC_PRIVATE_PHONE", plan: "monthly", medicationCents: 14900, shippingCents: 2500,
    totalCents: 17400, currency: "USD", environment: "sandbox", status: "pending_medical_review",
    card: { brand: "visa", last4: "1111" }, transactionId: null, createdAt: 1, medicalSubmitted: false,
    medicalApproved: false, canApprove: false, canReject: true, canRecordMedicalApproval: false,
    activities: [], notifications: [], ...overrides };
}
function settings(overrides: Record<string, unknown> = {}) {
  return { enabled: 1, resendApiKeyEncrypted: "SYNTHETIC_CIPHERTEXT", senderName: "MedMethod Direct",
    senderEmail: "notifications@example.invalid", replyToEmail: "support@example.invalid", ...overrides };
}
function accepted() { return new Response(JSON.stringify({ id: MESSAGE_ID }), { status: 200 }); }
function harness(overrides: Partial<DeferredEmailDeliveryDependencies> = {}) {
  const transport = vi.fn<typeof fetch>().mockResolvedValue(accepted());
  const readSettings = vi.fn().mockResolvedValue(settings());
  const decryptCredential = vi.fn().mockReturnValue(SECRET);
  const sender = createTirzepatideLpDeferredEmailDelivery({ policy: "provider", transport,
    readSettings, decryptCredential, ...overrides });
  return { sender, transport, readSettings, decryptCredential };
}

beforeEach(() => {
  vi.clearAllMocks();
  boundaries.readSettings.mockResolvedValue(settings());
  boundaries.decryptCredential.mockReturnValue(SECRET);
  // Fail closed if the module ever starts using a global transport instead of its injected mock.
  vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("Native fetch must not be called")));
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

describe("deferred email mock-only runtime default", () => {
  it("mocks both safe templates without reading enabled settings, decrypting or using global fetch", async () => {
    const sender = createTirzepatideLpDeferredEmailDelivery();
    expect(await sender.readiness()).toEqual({ ready: false, reason: "mock_only" });
    expect(await sender.send(order(), "order_received")).toEqual({ status: "mocked" });
    expect(await sender.send(order({ status: "paid" }), "payment_received")).toEqual({ status: "mocked" });
    expect(boundaries.readSettings).not.toHaveBeenCalled();
    expect(boundaries.decryptCredential).not.toHaveBeenCalled();
    expect(fetch).not.toHaveBeenCalled();
  });

  it("does not unlock delivery merely by injecting a transport", async () => {
    const transport = vi.fn<typeof fetch>();
    const sender = createTirzepatideLpDeferredEmailDelivery({ transport });
    expect(await sender.send(order(), "order_received")).toEqual({ status: "mocked" });
    expect(transport).not.toHaveBeenCalled();
    expect(boundaries.readSettings).not.toHaveBeenCalled();
  });

  it("requires an explicit transport even with provider policy and enabled settings", async () => {
    const sender = createTirzepatideLpDeferredEmailDelivery({ policy: "provider" });
    expect(await sender.readiness()).toEqual({ ready: false, reason: "transport_not_configured" });
    expect(await sender.send(order(), "order_received")).toEqual({ status: "skipped", reason: "transport_not_configured" });
    expect(boundaries.readSettings).not.toHaveBeenCalled();
    expect(fetch).not.toHaveBeenCalled();
  });

  it("uses existing settings read/decrypt helpers only in explicitly injected provider mode", async () => {
    const transport = vi.fn<typeof fetch>().mockResolvedValue(accepted());
    const sender = createTirzepatideLpDeferredEmailDelivery({ policy: "provider", transport });
    expect(await sender.send(order(), "order_received")).toEqual({ status: "sent", messageId: MESSAGE_ID });
    expect(boundaries.readSettings).toHaveBeenCalledTimes(1);
    expect(boundaries.decryptCredential).toHaveBeenCalledWith("SYNTHETIC_CIPHERTEXT");
    expect(fetch).not.toHaveBeenCalled();
  });
});

describe("safe template and recipient boundary", () => {
  it("sends only the server row recipient to the fixed endpoint with stable provider key", async () => {
    const h = harness();
    expect(await h.sender.send(order(), "order_received")).toEqual({ status: "sent", messageId: MESSAGE_ID });
    expect(h.transport).toHaveBeenCalledTimes(1);
    const [url, request] = h.transport.mock.calls[0];
    expect(url).toBe("https://api.resend.com/emails");
    expect(request).toMatchObject({ method: "POST", redirect: "error", signal: expect.any(AbortSignal),
      headers: { Authorization: `Bearer ${SECRET}`, "Content-Type": "application/json",
        "Idempotency-Key": `${ORDER_ID}:order_received:v1` } });
    const body = JSON.parse(String(request?.body));
    expect(body).toEqual({ from: "MedMethod Direct <notifications@example.invalid>",
      to: ["synthetic@example.invalid"], reply_to: "support@example.invalid",
      subject: "MedMethod Direct — order received", text: expect.any(String) });
    expect(body.text).toContain("No payment, authorization or funds hold was requested at checkout");
    expect(body.text).toContain("$174.00");
    expect(body.text).toContain("$25.00 USD shipping");
    expect(body.text).not.toMatch(/SYNTHETIC_PRIVATE|1111|SYNTHETIC_CIPHERTEXT|re_synthetic/);
    expect(h.decryptCredential).toHaveBeenCalledWith("SYNTHETIC_CIPHERTEXT");
  });

  it("has a separate verified-payment template and key without a delivery claim", async () => {
    const h = harness();
    expect(await h.sender.send(order({ status: "paid" }), "payment_received")).toEqual({ status: "sent", messageId: MESSAGE_ID });
    const [, request] = h.transport.mock.calls[0];
    expect(request?.headers).toMatchObject({ "Idempotency-Key": `${ORDER_ID}:payment_received:v1` });
    const body = JSON.parse(String(request?.body));
    expect(body.subject).toBe("MedMethod Direct — payment confirmed");
    expect(body.text).toContain("Payment of $174.00");
    expect(body.text).toContain("prescription and shipping updates are separate");
  });

  it.each(["other@example.invalid,second@example.invalid", "User <user@example.invalid>",
    "patient@example.invalid\r\nBcc: other@example.invalid", " patient@example.invalid", "", "no-at-sign",
    "..patient@example.invalid", "patient@-invalid.example"])("rejects unsafe recipient %j before configuration", async email => {
    const h = harness();
    expect(await h.sender.send(order({ email }), "order_received")).toEqual({ status: "failed", reason: "recipient_unavailable" });
    expect(h.transport).not.toHaveBeenCalled(); expect(h.readSettings).not.toHaveBeenCalled();
  });

  it.each(["deposit_paid", "balance_paid", "ORDER_RECEIVED", "<script>", "", null])("rejects non-allowlisted template %j", async kind => {
    const h = harness();
    expect(await h.sender.send(order(), kind as DeferredEmailKind)).toEqual({ status: "failed", reason: "invalid_input" });
    expect(h.transport).not.toHaveBeenCalled();
  });

  it.each(["to", "recipient", "subject", "text", "providerUrl", "vault"])("rejects extra caller-controlled field %s", async key => {
    const h = harness();
    expect(await h.sender.send({ ...order(), [key]: "injected" }, "order_received")).toEqual({ status: "failed", reason: "invalid_input" });
    expect(h.transport).not.toHaveBeenCalled();
  });

  it("does not execute a recipient accessor", async () => {
    const getter = vi.fn(() => "wrong@example.invalid");
    const row = order(); Object.defineProperty(row, "email", { enumerable: true, get: getter });
    const h = harness();
    expect(await h.sender.send(row, "order_received")).toEqual({ status: "failed", reason: "invalid_input" });
    expect(getter).not.toHaveBeenCalled(); expect(h.transport).not.toHaveBeenCalled();
  });

  it("snapshots recipient and template before asynchronous configuration so later mutation cannot redirect", async () => {
    let resolve!: (value: ReturnType<typeof settings>) => void;
    const h = harness({ readSettings: () => new Promise(r => { resolve = r; }) });
    const row = order(); const pending = h.sender.send(row, "order_received");
    row.email = "wrong@example.invalid"; row.orderId = MESSAGE_ID; row.totalCents = 1;
    resolve(settings()); await pending;
    const body = JSON.parse(String(h.transport.mock.calls[0][1]?.body));
    expect(body.to).toEqual(["synthetic@example.invalid"]); expect(body.text).toContain(ORDER_ID);
    expect(body.text).toContain("$174.00");
  });

  it.each([
    { status: "awaiting_card_setup" }, { status: "rejected" }, { card: null }, { currency: "EUR" },
    { environment: "live" }, { totalCents: 17401 }, { shippingCents: -1 }, { medicationCents: 1.5 },
    { medicationCents: -1 }, { totalCents: NaN },
  ])("rejects unsafe order template state %#", async overrides => {
    const h = harness();
    expect(await h.sender.send(order(overrides as Partial<DeferredPaymentRow>), "order_received")).toEqual({ status: "failed", reason: "template_unavailable" });
    expect(h.transport).not.toHaveBeenCalled();
  });

  it("never sends a payment confirmation for an unverified state", async () => {
    const h = harness();
    expect(await h.sender.send(order(), "payment_received")).toEqual({ status: "failed", reason: "template_unavailable" });
    expect(h.transport).not.toHaveBeenCalled();
  });
});

describe("safe configuration readiness and skipping", () => {
  it.each([
    [null, "settings_missing"], [settings({ enabled: 0 }), "settings_disabled"],
    [settings({ enabled: "true" }), "settings_disabled"], [settings({ resendApiKeyEncrypted: null }), "settings_incomplete"],
    [settings({ senderEmail: null }), "settings_incomplete"],
    [settings({ senderEmail: "wrong@example.invalid,other@example.invalid" }), "settings_invalid"],
    [settings({ replyToEmail: "wrong@example.invalid\r\nBcc: other@example.invalid" }), "settings_invalid"],
    [settings({ senderName: "Name <wrong@example.invalid>" }), "settings_invalid"],
    [settings({ senderName: "Name\nInjected" }), "settings_invalid"],
  ])("reports safe readiness and skips incomplete/disabled configuration %#", async (config, reason) => {
    const h = harness({ readSettings: vi.fn().mockResolvedValue(config) });
    expect(await h.sender.readiness()).toEqual({ ready: false, reason });
    expect(await h.sender.send(order(), "order_received")).toEqual({ status: "skipped", reason });
    expect(h.transport).not.toHaveBeenCalled(); expect(h.decryptCredential).not.toHaveBeenCalled();
  });

  it("reports readiness without returning contacts, ciphertext or plaintext secret", async () => {
    const h = harness();
    expect(await h.sender.readiness()).toEqual({ ready: true, reason: "ready" });
    expect(h.transport).not.toHaveBeenCalled();
  });

  it("contains settings and decryption errors without echoing or logging raw errors", async () => {
    const logger = vi.spyOn(console, "error"); const warning = vi.spyOn(console, "warn"); const log = vi.spyOn(console, "log");
    const privateError = new Error(`${SECRET} synthetic@example.invalid SYNTHETIC_CIPHERTEXT`);
    const settingsFailure = harness({ readSettings: vi.fn().mockRejectedValue(privateError) });
    expect(await settingsFailure.sender.send(order(), "order_received")).toEqual({ status: "skipped", reason: "configuration_unavailable" });
    const decryptFailure = harness({ decryptCredential: vi.fn(() => { throw privateError; }) });
    expect(await decryptFailure.sender.send(order(), "order_received")).toEqual({ status: "skipped", reason: "credential_unavailable" });
    expect(settingsFailure.transport).not.toHaveBeenCalled(); expect(decryptFailure.transport).not.toHaveBeenCalled();
    expect(logger).not.toHaveBeenCalled(); expect(warning).not.toHaveBeenCalled(); expect(log).not.toHaveBeenCalled();
  });

  it.each(["", "secret", "re_short", "re_abc\r\nHeader: private", null])("rejects malformed decrypted credentials %j", async key => {
    const h = harness({ decryptCredential: vi.fn().mockReturnValue(key) });
    expect(await h.sender.send(order(), "order_received")).toEqual({ status: "skipped", reason: "credential_unavailable" });
    expect(h.transport).not.toHaveBeenCalled();
  });
});

describe("provider outcome truthfulness and no retries", () => {
  it.each([400, 401, 403, 422, 429])("returns failed on explicit HTTP %i rejection without reading raw provider body", async status => {
    const json = vi.fn().mockRejectedValue(new Error(`${SECRET} synthetic@example.invalid`));
    const h = harness({ transport: vi.fn<typeof fetch>().mockResolvedValue({ ok: false, status, json } as unknown as Response) });
    expect(await h.sender.send(order(), "order_received")).toEqual({ status: "failed", reason: "provider_rejected", httpStatus: status });
    expect(json).not.toHaveBeenCalled();
  });

  it.each([301, 408, 409, 500, 502, 503, 504])("returns unknown for HTTP %i without retry", async status => {
    const h = harness(); h.transport.mockResolvedValue(new Response("private body", { status }));
    expect(await h.sender.send(order(), "order_received")).toEqual({ status: "unknown", reason: "provider_unavailable", httpStatus: status });
    expect(h.transport).toHaveBeenCalledTimes(1);
  });

  it("contains transport errors with no error/contact/key logging and no retry", async () => {
    const logger = vi.spyOn(console, "error"); const log = vi.spyOn(console, "log"); const warning = vi.spyOn(console, "warn");
    const h = harness(); h.transport.mockRejectedValue(new Error(`${SECRET} synthetic@example.invalid`));
    const result = await h.sender.send(order(), "order_received");
    expect(result).toEqual({ status: "unknown", reason: "transport_error" });
    expect(h.transport).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(result)).not.toMatch(/re_synthetic|synthetic@example/);
    expect(logger).not.toHaveBeenCalled(); expect(log).not.toHaveBeenCalled(); expect(warning).not.toHaveBeenCalled();
  });

  it.each([null, {}, [], "sent", { id: "" }, { id: "synthetic@example.invalid" },
    { id: "re_synthetic_secret" }, { id: 123 }, { id: MESSAGE_ID, message: "private data" },
    { data: { id: MESSAGE_ID } }])("returns unknown for malformed accepted JSON %#", async body => {
    const h = harness(); h.transport.mockResolvedValue(new Response(JSON.stringify(body), { status: 200 }));
    expect(await h.sender.send(order(), "order_received")).toEqual({ status: "unknown", reason: "malformed_provider_response" });
    expect(h.transport).toHaveBeenCalledTimes(1);
  });

  it("returns unknown for invalid accepted JSON without retry", async () => {
    const h = harness(); h.transport.mockResolvedValue(new Response("not JSON", { status: 200 }));
    expect(await h.sender.send(order(), "order_received")).toEqual({ status: "unknown", reason: "malformed_provider_response" });
    expect(h.transport).toHaveBeenCalledTimes(1);
  });

  it.each([undefined, { status: 200, ok: false }, { status: 700, ok: true },
    { status: 200, ok: true, redirected: true }, { status: 200, ok: true, url: "https://wrong.example/emails" }])("fails closed on malformed response envelope %#", async response => {
    const h = harness(); h.transport.mockResolvedValue(response as unknown as Response);
    expect(await h.sender.send(order(), "order_received")).toEqual({ status: "unknown", reason: "malformed_provider_response" });
    expect(h.transport).toHaveBeenCalledTimes(1);
  });
});

describe("bounded whole-attempt deadline and abort", () => {
  it.each([0, -1, 4001, NaN, Infinity, 1.5])("rejects invalid timeout %j", timeoutMs => {
    expect(() => createTirzepatideLpDeferredEmailDelivery({ timeoutMs })).toThrow(/timeout must be an integer/);
  });

  it("aborts a hung transport, returns unknown and never retries", async () => {
    vi.useFakeTimers();
    const h = harness({ timeoutMs: 30 }); h.transport.mockImplementation(() => new Promise(() => {}));
    const pending = h.sender.send(order(), "order_received");
    await vi.advanceTimersByTimeAsync(30);
    expect(await pending).toEqual({ status: "unknown", reason: "timeout" });
    expect(h.transport.mock.calls[0][1]?.signal?.aborted).toBe(true);
    await vi.advanceTimersByTimeAsync(1000); expect(h.transport).toHaveBeenCalledTimes(1);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("aborts and returns unknown if accepted response parsing hangs", async () => {
    vi.useFakeTimers();
    const h = harness({ timeoutMs: 30 });
    h.transport.mockResolvedValue({ ok: true, status: 200, json: () => new Promise(() => {}) } as unknown as Response);
    const pending = h.sender.send(order(), "order_received");
    await vi.advanceTimersByTimeAsync(30);
    expect(await pending).toEqual({ status: "unknown", reason: "timeout" });
    expect(h.transport.mock.calls[0][1]?.signal?.aborted).toBe(true);
    expect(h.transport).toHaveBeenCalledTimes(1);
  });

  it("skips pre-dispatch timeout and never dispatches after a late configuration read", async () => {
    vi.useFakeTimers(); let resolve!: (value: ReturnType<typeof settings>) => void;
    const h = harness({ timeoutMs: 30, readSettings: () => new Promise(r => { resolve = r; }) });
    const pending = h.sender.send(order(), "order_received");
    await vi.advanceTimersByTimeAsync(30);
    expect(await pending).toEqual({ status: "skipped", reason: "pre_dispatch_timeout" });
    resolve(settings()); await vi.advanceTimersByTimeAsync(1000);
    expect(h.transport).not.toHaveBeenCalled();
  });

  it("returns a bounded safe readiness result for a hung settings read", async () => {
    vi.useFakeTimers(); const h = harness({ timeoutMs: 30, readSettings: () => new Promise(() => {}) });
    const pending = h.sender.readiness(); await vi.advanceTimersByTimeAsync(30);
    expect(await pending).toEqual({ ready: false, reason: "pre_dispatch_timeout" });
    expect(h.transport).not.toHaveBeenCalled(); expect(vi.getTimerCount()).toBe(0);
  });

  it("clears the deadline after accepted dispatch and does not abort later", async () => {
    vi.useFakeTimers(); const h = harness({ timeoutMs: 30 });
    expect(await h.sender.send(order(), "order_received")).toEqual({ status: "sent", messageId: MESSAGE_ID });
    expect(vi.getTimerCount()).toBe(0); await vi.advanceTimersByTimeAsync(1000);
    expect(h.transport.mock.calls[0][1]?.signal?.aborted).toBe(false);
  });
});
