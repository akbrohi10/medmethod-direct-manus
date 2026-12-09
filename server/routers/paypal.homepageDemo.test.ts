import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { HOMEPAGE_PAYPAL_DEMO_SOURCE } from "../../shared/homepagePayPalDemo";

const mocks = vi.hoisted(() => ({
  createPayment: vi.fn(), getPaymentById: vi.fn(), getPaypalSettings: vi.fn(),
  updatePayment: vi.fn(), sendPaymentEmailSafely: vi.fn(),
}));
vi.mock("../db", () => ({ ...mocks, getAllPayments: vi.fn(), upsertPaypalSettings: vi.fn() }));
vi.mock("../emailService", () => ({ sendPaymentEmailSafely: mocks.sendPaymentEmailSafely }));
import { chargePayPalVault, paypalRouter } from "./paypal";
const caller = paypalRouter.createCaller({} as never);
const settings = {
  mode: "live", activeProvider: "paypal", sandboxClientId: "sandbox-client",
  sandboxClientSecret: "sandbox-secret", liveClientId: "live-client", liveClientSecret: "live-secret",
};
const contact = { patientName: "Demo Patient", patientEmail: "demo@example.com", patientPhone: "+15555550100", landingPage: "/" };
const demoPayment = {
  id: 717, paymentProvider: "paypal", landingPage: HOMEPAGE_PAYPAL_DEMO_SOURCE,
  paypalOrderId: "ORDER-DEMO", paypalMode: "sandbox", status: "pending", depositAmount: 5000, remainingAmount: 14900,
};
function captureResult() {
  return { id: "ORDER-DEMO", status: "COMPLETED", purchase_units: [{ custom_id: "717", payments: { captures: [{ id: "CAPTURE-DEMO", status: "COMPLETED", amount: { currency_code: "USD", value: "50.00" } }] } }], payment_source: { card: { attributes: { vault: { id: "UNEXPECTED-VAULT", customer: { id: "UNEXPECTED-CUSTOMER" } } } } } };
}
function provider(body: unknown = { id: "ORDER-DEMO" }) {
  const fetchMock = vi.fn().mockResolvedValueOnce(new Response(JSON.stringify({ access_token: "mock-token" }), { status: 200 }))
    .mockResolvedValueOnce(new Response(JSON.stringify(body), { status: 201 }));
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}
beforeEach(() => {
  vi.clearAllMocks();
  mocks.getPaypalSettings.mockResolvedValue({ ...settings });
  mocks.createPayment.mockResolvedValue(717);
  mocks.getPaymentById.mockResolvedValue({ ...demoPayment });
  vi.stubGlobal("fetch", vi.fn(() => { throw new Error("Unexpected network access"); }));
});
afterEach(() => vi.unstubAllGlobals());

describe("homepage-only PayPal Sandbox override", () => {
  it("keeps ordinary public config Live and secret-free", async () => {
    expect(await caller.getPublicClientId()).toEqual({ clientId: "live-client", mode: "live", activeProvider: "paypal", applePayVaultWebhookConfigured: false });
    expect(fetch).not.toHaveBeenCalled();
  });
  it("uses Sandbox client even while the ordinary provider is Stripe/Live", async () => {
    mocks.getPaypalSettings.mockResolvedValue({ ...settings, activeProvider: "stripe" });
    expect(await caller.getPublicClientId({ homepageDemo: true })).toEqual({ clientId: "sandbox-client", mode: "sandbox", activeProvider: "paypal", applePayVaultWebhookConfigured: false });
    expect(fetch).not.toHaveBeenCalled();
  });
  it.each(["sandboxClientId", "sandboxClientSecret"])("missing %s never falls back to Live", async key => {
    mocks.getPaypalSettings.mockResolvedValue({ ...settings, [key]: null });
    expect(await caller.getPublicClientId({ homepageDemo: true })).toMatchObject({ clientId: null, mode: "sandbox", activeProvider: "paypal" });
    await expect(caller.createOrder({ ...contact, homepageDemo: true })).rejects.toMatchObject({ code: "PRECONDITION_FAILED" });
    expect(mocks.createPayment).not.toHaveBeenCalled();
    expect(fetch).not.toHaveBeenCalled();
  });
  it("absent settings cannot select another provider for demo", async () => {
    mocks.getPaypalSettings.mockResolvedValue(null);
    expect(await caller.getPublicClientId({ homepageDemo: true })).toMatchObject({ clientId: null, mode: "sandbox", activeProvider: "paypal" });
  });
  it("creates the unchanged $50 deposit on Sandbox with no future vault or real booking return", async () => {
    const fetchMock = provider();
    await expect(caller.createOrder({ ...contact, homepageDemo: true })).resolves.toEqual({ orderId: "ORDER-DEMO", paymentId: 717 });
    expect(fetchMock.mock.calls.map(call => call[0])).toEqual(["https://api-m.sandbox.paypal.com/v1/oauth2/token", "https://api-m.sandbox.paypal.com/v2/checkout/orders"]);
    expect(fetchMock.mock.calls[0][1].headers.Authorization).toBe(`Basic ${Buffer.from("sandbox-client:sandbox-secret").toString("base64")}`);
    expect(mocks.createPayment).toHaveBeenCalledWith(expect.objectContaining({ landingPage: HOMEPAGE_PAYPAL_DEMO_SOURCE, paypalMode: "sandbox", depositAmount: 5000, consultationTotalAmount: 19900, remainingAmount: 14900 }));
    const body = JSON.parse(fetchMock.mock.calls[1][1].body);
    expect(body.purchase_units[0].amount).toEqual({ currency_code: "USD", value: "50.00" });
    expect(body.payment_source.card.attributes.vault).toBeUndefined();
    expect(body.payment_source.card.experience_context.return_url).toBe("https://medmethoddirect.com/?prefill=demo");
  });
  it.each(["/masterclass", "/intake/", "/lp/hrt3", undefined])("rejects override for %s without writes or provider access", async landingPage => {
    await expect(caller.createOrder({ ...contact, landingPage, homepageDemo: true })).rejects.toMatchObject({ code: "BAD_REQUEST" });
    expect(mocks.createPayment).not.toHaveBeenCalled(); expect(fetch).not.toHaveBeenCalled();
  });
  it("rejects a forged demo record source without explicit override", async () => {
    await expect(caller.createOrder({ ...contact, landingPage: HOMEPAGE_PAYPAL_DEMO_SOURCE })).rejects.toMatchObject({ code: "BAD_REQUEST" });
    expect(mocks.createPayment).not.toHaveBeenCalled();
  });
  it("failed Sandbox authentication never retries Live", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response("unauthorized", { status: 401 })); vi.stubGlobal("fetch", fetchMock);
    await expect(caller.createOrder({ ...contact, homepageDemo: true })).rejects.toMatchObject({ code: "PRECONDITION_FAILED" });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0][0]).toContain("sandbox.paypal.com");
    expect(mocks.createPayment).not.toHaveBeenCalled();
  });
  it.each(["/", "/masterclass", "/lp/hrt3"])("retains ordinary Live order behavior on %s", async landingPage => {
    const fetchMock = provider(); await caller.createOrder({ ...contact, landingPage });
    expect(fetchMock.mock.calls[1][0]).toBe("https://api-m.paypal.com/v2/checkout/orders");
    expect(mocks.createPayment).toHaveBeenCalledWith(expect.objectContaining({ landingPage, paypalMode: "live", remainingAmount: 14900 }));
    expect(JSON.parse(fetchMock.mock.calls[1][1].body).payment_source.card.attributes.vault).toEqual({ store_in_vault: "ON_SUCCESS" });
  });
  it("verifies Sandbox capture with global mode still Live; no email, vault, customer or conversion claim", async () => {
    const fetchMock = provider(captureResult());
    await expect(caller.captureOrder({ orderId: "ORDER-DEMO", paymentId: 717, homepageDemo: true })).resolves.toEqual({ success: true, captureId: "CAPTURE-DEMO", hasVaultToken: false, homepageDemo: true });
    expect(fetchMock.mock.calls[1][0]).toBe("https://api-m.sandbox.paypal.com/v2/checkout/orders/ORDER-DEMO/capture");
    expect(fetchMock.mock.calls[1][1].headers).toMatchObject({ "PayPal-Request-Id": "homepage-sandbox-capture-717", Prefer: "return=representation" });
    expect(mocks.updatePayment).toHaveBeenCalledTimes(1);
    expect(mocks.updatePayment).toHaveBeenCalledWith(717, { status: "deposit_paid" });
    expect(mocks.sendPaymentEmailSafely).not.toHaveBeenCalled();
  });
  it("removing client demo flag cannot promote a persisted test to Live", async () => {
    const fetchMock = provider(captureResult()); await caller.captureOrder({ orderId: "ORDER-DEMO", paymentId: 717 });
    expect(fetchMock.mock.calls[1][0]).toContain("sandbox.paypal.com"); expect(mocks.sendPaymentEmailSafely).not.toHaveBeenCalled();
  });
  it.each([null, { ...demoPayment, paypalOrderId: "OTHER" }, { ...demoPayment, paymentProvider: "stripe" }, { ...demoPayment, paypalMode: "live" }, { ...demoPayment, landingPage: "/" }])("rejects mismatched stored record %# before provider access", async record => {
    mocks.getPaymentById.mockResolvedValue(record);
    await expect(caller.captureOrder({ orderId: "ORDER-DEMO", paymentId: 717, homepageDemo: true })).rejects.toMatchObject({ code: "BAD_REQUEST" });
    expect(fetch).not.toHaveBeenCalled(); expect(mocks.updatePayment).not.toHaveBeenCalled();
  });
  it.each(["order", "customId", "amount", "currency", "status", "captureStatus", "missingCapture", "multipleUnits", "multipleCaptures"])("rejects incorrect %s capture without marking paid", async fault => {
    const body = captureResult();
    if (fault === "order") body.id = "OTHER";
    if (fault === "customId") body.purchase_units[0].custom_id = "999";
    if (fault === "amount") body.purchase_units[0].payments.captures[0].amount.value = "49.00";
    if (fault === "currency") body.purchase_units[0].payments.captures[0].amount.currency_code = "EUR";
    if (fault === "status") body.status = "PENDING";
    if (fault === "captureStatus") body.purchase_units[0].payments.captures[0].status = "PENDING";
    if (fault === "missingCapture") body.purchase_units[0].payments.captures = [];
    if (fault === "multipleUnits") body.purchase_units.push(body.purchase_units[0]);
    if (fault === "multipleCaptures") body.purchase_units[0].payments.captures.push(body.purchase_units[0].payments.captures[0]);
    provider(body); await expect(caller.captureOrder({ orderId: "ORDER-DEMO", paymentId: 717, homepageDemo: true })).rejects.toBeDefined();
    expect(mocks.updatePayment).not.toHaveBeenCalled(); expect(mocks.sendPaymentEmailSafely).not.toHaveBeenCalled();
  });
  it("a paid demo cannot be captured twice", async () => {
    mocks.getPaymentById.mockResolvedValue({ ...demoPayment, status: "deposit_paid" });
    expect(await caller.captureOrder({ orderId: "ORDER-DEMO", paymentId: 717, homepageDemo: true })).toMatchObject({ success: true, homepageDemo: true });
    expect(fetch).not.toHaveBeenCalled(); expect(mocks.updatePayment).not.toHaveBeenCalled();
  });
  it("ordinary capture uses its saved Live mode after global settings change and still saves vault/emails", async () => {
    mocks.getPaypalSettings.mockResolvedValue({ ...settings, mode: "sandbox" });
    mocks.getPaymentById.mockResolvedValue({ ...demoPayment, landingPage: "/", paypalMode: "live" });
    const fetchMock = provider(captureResult()); await caller.captureOrder({ orderId: "ORDER-DEMO", paymentId: 717 });
    expect(fetchMock.mock.calls[1][0]).toBe("https://api-m.paypal.com/v2/checkout/orders/ORDER-DEMO/capture");
    expect(mocks.updatePayment).toHaveBeenCalledWith(717, expect.objectContaining({ paypalVaultToken: "UNEXPECTED-VAULT", paypalCustomerId: "UNEXPECTED-CUSTOMER" }));
    expect(mocks.sendPaymentEmailSafely).toHaveBeenCalledOnce();
  });
  it("demo scheduling is rejected without a DB write", async () => {
    await expect(caller.scheduleRemainingCharge({ paymentId: 717, appointmentDate: 1800000000000 })).rejects.toMatchObject({ code: "BAD_REQUEST" });
    expect(mocks.updatePayment).not.toHaveBeenCalled(); expect(fetch).not.toHaveBeenCalled();
  });
  it("even an admin/worker vault call cannot charge a demo using Live", async () => {
    expect(await chargePayPalVault(717, "FORGED-VAULT", "live")).toEqual({ success: false, error: "Homepage Sandbox tests cannot charge a future balance" });
    expect(fetch).not.toHaveBeenCalled(); expect(mocks.updatePayment).not.toHaveBeenCalled();
  });
});
