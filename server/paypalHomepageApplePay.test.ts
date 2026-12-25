import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  createPayment: vi.fn(), getPaymentById: vi.fn(), getPaypalSettings: vi.fn(),
  updatePayment: vi.fn(), compareAndSetPaymentState: vi.fn(), sendPaymentEmailSafely: vi.fn(),
}));
vi.mock("./db", () => ({ ...mocks, getAllPayments: vi.fn(), upsertPaypalSettings: vi.fn() }));
vi.mock("./emailService", () => ({ sendPaymentEmailSafely: mocks.sendPaymentEmailSafely }));
import { paypalRouter } from "./routers/paypal";

const caller = paypalRouter.createCaller({} as never);
const input = { patientName: "Synthetic Patient", patientEmail: "synthetic@example.test", patientPhone: "555-0100", landingPage: "/" as const, saveForFuture: true as const, expectedRemainingAmountCents: 14900 };
const settings = { mode: "sandbox", activeProvider: "paypal", sandboxClientId: "mock-sandbox-client", sandboxClientSecret: "mock-sandbox-secret", sandboxWebhookId: "mock-sandbox-webhook", liveClientId: "mock-live-client", liveClientSecret: "mock-live-secret", liveWebhookId: "mock-live-webhook" };
const consent = new Date("2026-12-01T00:00:00Z");
const payment = { id: 501, status: "pending", paymentProvider: "paypal", landingPage: "/", paypalOrderId: "ORDER-501", paypalMode: "sandbox", depositAmount: 5000, remainingAmount: 14900, consultationTotalAmount: 19900, referralCreditAmount: 0, paypalVaultPaymentSource: "apple_pay", paypalApplePayConsentAt: consent, paypalVaultToken: null, paypalCustomerId: null, paypalApplePayVaultStatus: null, scheduledChargePaymentCronTaskUid: null };
const amount = { currency_code: "USD", value: "50.00" };
const nativeCapture = () => ({ id: "NATIVE-501", status: "COMPLETED", amount: { ...amount }, supplementary_data: { related_ids: { order_id: "ORDER-501" } } });
const nativeOrder = () => ({ id: "ORDER-501", status: "COMPLETED", purchase_units: [{ custom_id: "501", amount: { ...amount }, payments: { captures: [{ id: "NATIVE-501", status: "COMPLETED", amount: { ...amount } }] } }] });
const wrapper = () => ({ id: "ORDER-501", status: "COMPLETED", payment_source: { apple_pay: { attributes: { vault: { id: "VAULT-501", status: "VAULTED", customer: { id: "CUSTOMER-501" } } } } } });
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
let fetchMock: ReturnType<typeof vi.fn>;

beforeEach(() => {
  vi.resetAllMocks();
  mocks.getPaypalSettings.mockResolvedValue({ ...settings });
  mocks.createPayment.mockResolvedValue(501);
  mocks.getPaymentById.mockResolvedValue({ ...payment });
  mocks.compareAndSetPaymentState.mockResolvedValue(true);
  fetchMock = vi.fn(async () => { throw new Error("Unexpected mocked HTTP request"); });
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => vi.unstubAllGlobals());

function mockCreate(body: unknown = { id: "ORDER-501" }, status = 201) {
  fetchMock.mockResolvedValueOnce(json({ access_token: "mock-token" })).mockResolvedValueOnce(json(body, status));
}
function mockCapture(options: { wrapper?: unknown; order?: unknown; native?: unknown; wrapperStatus?: number; orderStatus?: number; nativeStatus?: number; nativeFailure?: boolean } = {}) {
  fetchMock.mockResolvedValueOnce(json({ access_token: "mock-token" }))
    .mockResolvedValueOnce(json(options.wrapper ?? wrapper(), options.wrapperStatus ?? 201))
    .mockResolvedValueOnce(json(options.order ?? nativeOrder(), options.orderStatus ?? 200));
  if (options.nativeFailure) fetchMock.mockRejectedValueOnce(new Error("mock-private-native-error"));
  else fetchMock.mockResolvedValueOnce(json(options.native ?? nativeCapture(), options.nativeStatus ?? 200));
}
function expectNoPaymentSuccess() {
  expect(mocks.updatePayment).not.toHaveBeenCalled();
  expect(mocks.compareAndSetPaymentState).not.toHaveBeenCalled();
  expect(mocks.sendPaymentEmailSafely).not.toHaveBeenCalled();
}

describe("homepage Apple Pay create contract", () => {
  it.each(["sandbox", "live"])("creates the normal $199/$50/$149 visit in %s with original source and consent", async mode => {
    mocks.getPaypalSettings.mockResolvedValue({ ...settings, mode });
    mockCreate();
    await expect(caller.createApplePayOrder(input)).resolves.toEqual({ orderId: "ORDER-501", paymentId: 501 });
    expect(mocks.createPayment).toHaveBeenCalledWith(expect.objectContaining({ landingPage: "/", consultationTotalAmount: 19900, depositAmount: 5000, remainingAmount: 14900, referralCreditAmount: 0, referralCode: null, paypalMode: mode, paypalVaultPaymentSource: "apple_pay", paypalApplePayConsentAt: expect.any(Date), status: "pending" }));
    const request = JSON.parse(fetchMock.mock.calls[1][1].body);
    expect(request.purchase_units).toEqual([{ amount, description: "MedMethod Direct — $50 consultation deposit", custom_id: "501" }]);
    expect(request.payment_source.apple_pay).toEqual({ stored_credentials: { payment_initiator: "CUSTOMER", payment_type: "RECURRING" }, attributes: { vault: { store_in_vault: "ON_SUCCESS" } } });
    expect(request.payment_source.card).toBeUndefined();
    expect(fetchMock.mock.calls[1][1].headers["PayPal-Request-Id"]).toBe("homepage-apple-pay-501");
    expect(mocks.updatePayment).toHaveBeenCalledWith(501, { paypalOrderId: "ORDER-501" });
    expect(mocks.sendPaymentEmailSafely).not.toHaveBeenCalled();
  });
  it("normalizes only the homepage LECTURE50 quote to $149/$50/$99", async () => {
    mockCreate();
    await caller.createApplePayOrder({ ...input, referralCode: "  lecture50  ", expectedRemainingAmountCents: 9900 });
    expect(mocks.createPayment).toHaveBeenCalledWith(expect.objectContaining({ referralCode: "LECTURE50", referralCreditAmount: 5000, consultationTotalAmount: 14900, depositAmount: 5000, remainingAmount: 9900, landingPage: "/" }));
  });
  it("keeps the optional disclosed amount backward-compatible for masterclass", async () => {
    mockCreate();
    const { expectedRemainingAmountCents: _, ...base } = input;
    await caller.createApplePayOrder({ ...base, landingPage: "/masterclass" });
    expect(mocks.createPayment).toHaveBeenCalledWith(expect.objectContaining({ landingPage: "/masterclass", remainingAmount: 14900 }));
    expect(fetchMock.mock.calls[1][1].headers["PayPal-Request-Id"]).toBe("masterclass-apple-pay-501");
  });
  it.each([
    ["redesign source", { landingPage: "/redesign/hormone-therapy" }], ["demo source", { landingPage: "/?prefill=demo" }],
    ["demo flag", { homepageDemo: true }], ["missing source", { landingPage: undefined }],
    ["missing consent", { saveForFuture: undefined }], ["false consent", { saveForFuture: false }],
    ["invalid code", { referralCode: "INVALID" }], ["empty supplied code", { referralCode: " " }],
    ["masterclass referral", { landingPage: "/masterclass", referralCode: "LECTURE50" }],
    ["normal amount mismatch", { expectedRemainingAmountCents: 9900 }],
    ["referral amount mismatch", { referralCode: "LECTURE50", expectedRemainingAmountCents: 14900 }],
    ["fractional amount", { expectedRemainingAmountCents: 14900.5 }], ["negative amount", { expectedRemainingAmountCents: -1 }],
  ])("rejects %s before provider requests or payment writes", async (_, changes) => {
    await expect(caller.createApplePayOrder({ ...input, ...changes } as never)).rejects.toMatchObject({ code: "BAD_REQUEST" });
    expect(fetchMock).not.toHaveBeenCalled();
    expect(mocks.createPayment).not.toHaveBeenCalled();
    expectNoPaymentSuccess();
  });
  it.each([
    ["missing settings", null], ["inactive provider", { ...settings, activeProvider: "stripe" }],
    ["invalid mode", { ...settings, mode: "production" }], ["missing mode", { ...settings, mode: null }],
    ["missing sandbox webhook despite live webhook", { ...settings, sandboxWebhookId: null }],
    ["missing live webhook despite sandbox webhook", { ...settings, mode: "live", liveWebhookId: null }],
  ])("rejects %s before provider requests or payment writes", async (_, config) => {
    mocks.getPaypalSettings.mockResolvedValue(config);
    await expect(caller.createApplePayOrder(input)).rejects.toMatchObject({ code: "PRECONDITION_FAILED" });
    expect(fetchMock).not.toHaveBeenCalled();
    expect(mocks.createPayment).not.toHaveBeenCalled();
    expectNoPaymentSuccess();
  });
  it("does not create a record when matching credentials are absent", async () => {
    mocks.getPaypalSettings.mockResolvedValue({ ...settings, sandboxClientSecret: null });
    await expect(caller.createApplePayOrder(input)).rejects.toMatchObject({ code: "PRECONDITION_FAILED" });
    expect(fetchMock).not.toHaveBeenCalled();
    expect(mocks.createPayment).not.toHaveBeenCalled();
  });
  it("requires the matching vault webhook for masterclass too", async () => {
    mocks.getPaypalSettings.mockResolvedValue({ ...settings, sandboxWebhookId: null });
    await expect(caller.createApplePayOrder({ ...input, landingPage: "/masterclass" })).rejects.toMatchObject({ code: "PRECONDITION_FAILED" });
    expect(fetchMock).not.toHaveBeenCalled();
    expect(mocks.createPayment).not.toHaveBeenCalled();
  });
  it.each(["provider rejection", "network failure", "missing order ID", "malformed response"])("returns safe order failure for %s", async failure => {
    fetchMock.mockResolvedValueOnce(json({ access_token: "mock-token" }));
    if (failure === "network failure") fetchMock.mockRejectedValueOnce(new Error("mock-private-provider-body"));
    else if (failure === "malformed response") fetchMock.mockResolvedValueOnce(new Response("mock-private-provider-body"));
    else fetchMock.mockResolvedValueOnce(json(failure === "missing order ID" ? {} : { error: "mock-private-provider-body" }, failure === "provider rejection" ? 422 : 201));
    await expect(caller.createApplePayOrder(input)).rejects.not.toThrow("mock-private-provider-body");
    expectNoPaymentSuccess();
  });
});

describe("homepage Apple Pay exact native capture proof", () => {
  it.each(["sandbox", "live"])("returns only independently proven native success in stored %s", async mode => {
    mocks.getPaymentById.mockResolvedValue({ ...payment, paypalMode: mode });
    // The active mode may switch; the record still uses its original merchant environment.
    mocks.getPaypalSettings.mockResolvedValue({ ...settings, mode: mode === "live" ? "sandbox" : "live" });
    mockCapture();
    await expect(caller.captureApplePayOrder({ orderId: "ORDER-501", paymentId: 501 })).resolves.toEqual({ success: true, captureId: "NATIVE-501", hasVaultToken: true, vaultStatus: "VAULTED", ...(mode === "live" ? { metaLeadLivePayment: true } : {}) });
    expect(fetchMock.mock.calls.map(call => call[0])).toEqual([`${mode === "live" ? "https://api-m.paypal.com" : "https://api-m.sandbox.paypal.com"}/v1/oauth2/token`, `${mode === "live" ? "https://api-m.paypal.com" : "https://api-m.sandbox.paypal.com"}/v2/checkout/orders/ORDER-501/capture`, `${mode === "live" ? "https://api-m.paypal.com" : "https://api-m.sandbox.paypal.com"}/v2/checkout/orders/ORDER-501`, `${mode === "live" ? "https://api-m.paypal.com" : "https://api-m.sandbox.paypal.com"}/v2/payments/captures/NATIVE-501`]);
    expect(fetchMock.mock.calls[1][1].headers["PayPal-Request-Id"]).toBe("apple-pay-capture-501-ORDER-501");
    expect(mocks.compareAndSetPaymentState).toHaveBeenCalledWith(expect.objectContaining({ id: 501, status: "pending" }), expect.objectContaining({ status: "deposit_paid", paypalVaultPaymentSource: "apple_pay", paypalApplePayConsentAt: consent, paypalApplePayVaultStatus: "vaulted", paypalVaultToken: "VAULT-501", paypalCustomerId: "CUSTOMER-501" }));
    expect(mocks.sendPaymentEmailSafely).toHaveBeenCalledWith({ paymentId: 501, templateKey: "deposit_paid", chargedAmount: 5000, transactionId: "NATIVE-501" });
    expect(mocks.updatePayment).not.toHaveBeenCalled();
  });
  it("keeps verified referral deposit exactly $50 with the stored $99 balance unchanged", async () => {
    mocks.getPaymentById.mockResolvedValue({ ...payment, consultationTotalAmount: 14900, remainingAmount: 9900, referralCode: "LECTURE50", referralCreditAmount: 5000 });
    mockCapture();
    await caller.captureApplePayOrder({ orderId: "ORDER-501", paymentId: 501 });
    expect(mocks.compareAndSetPaymentState.mock.calls[0][1]).not.toHaveProperty("remainingAmount");
    expect(mocks.sendPaymentEmailSafely.mock.calls[0][0].chargedAmount).toBe(5000);
  });
  it("records delayed Apple Pay vaulting without substituting a card vault or resetting consent", async () => {
    mockCapture({ wrapper: { id: "ORDER-501", status: "COMPLETED", payment_source: { apple_pay: { attributes: { vault: { status: "APPROVED", customer: { id: "CUSTOMER-501" } } } }, card: { attributes: { vault: { id: "CARD-MUST-NOT-BE-USED", status: "VAULTED" } } } } } });
    await expect(caller.captureApplePayOrder({ orderId: "ORDER-501", paymentId: 501 })).resolves.toMatchObject({ hasVaultToken: false, vaultStatus: "APPROVED" });
    expect(mocks.compareAndSetPaymentState.mock.calls[0][1]).toMatchObject({ paypalApplePayVaultStatus: "pending", paypalApplePayConsentAt: consent, paypalCustomerId: "CUSTOMER-501", paypalVaultPaymentSource: "apple_pay" });
    expect(mocks.compareAndSetPaymentState.mock.calls[0][1]).not.toHaveProperty("paypalVaultToken");
  });
  it("preserves an already stored ready Apple Pay token/customer when the wrapper omits vault data", async () => {
    mocks.getPaymentById.mockResolvedValue({ ...payment, paypalVaultToken: "EXISTING-VAULT", paypalCustomerId: "EXISTING-CUSTOMER", paypalApplePayVaultStatus: "vaulted" });
    mockCapture({ wrapper: { id: "ORDER-501", status: "COMPLETED" } });
    await expect(caller.captureApplePayOrder({ orderId: "ORDER-501", paymentId: 501 })).resolves.toMatchObject({ hasVaultToken: true });
    expect(mocks.compareAndSetPaymentState.mock.calls[0][1]).toMatchObject({ paypalApplePayVaultStatus: "vaulted", paypalApplePayConsentAt: consent });
    expect(mocks.compareAndSetPaymentState.mock.calls[0][1]).not.toHaveProperty("paypalVaultToken");
    expect(mocks.compareAndSetPaymentState.mock.calls[0][1]).not.toHaveProperty("paypalCustomerId");
  });
  it.each([
    ["missing record", null], ["wrong provider", { ...payment, paymentProvider: "stripe" }],
    ["wrong source", { ...payment, landingPage: "/redesign/" }], ["wrong order", { ...payment, paypalOrderId: "OTHER" }],
    ["missing mode", { ...payment, paypalMode: null }], ["invalid mode", { ...payment, paypalMode: "production" }],
    ["wrong deposit", { ...payment, depositAmount: 4999 }], ["missing deposit", { ...payment, depositAmount: undefined }],
    ["wrong vault source", { ...payment, paypalVaultPaymentSource: "card" }],
    ["unmarked homepage card checkout", { ...payment, paypalVaultPaymentSource: null }],
    ["missing homepage consent", { ...payment, paypalApplePayConsentAt: null }],
    ["already deposit paid", { ...payment, status: "deposit_paid" }], ["already fully paid", { ...payment, status: "fully_paid" }],
    ["failed record", { ...payment, status: "failed" }], ["cancelled record", { ...payment, scheduledChargePaymentCronTaskUid: "cancelled-by-admin-501" }],
  ])("rejects %s without recapture or other provider calls", async (_, record) => {
    mocks.getPaymentById.mockResolvedValue(record);
    await expect(caller.captureApplePayOrder({ orderId: "ORDER-501", paymentId: 501 })).rejects.toThrow();
    expect(fetchMock).not.toHaveBeenCalled();
    expectNoPaymentSuccess();
  });
  it.each(["PENDING", "DECLINED", "APPROVED"])("rejects POST wrapper %s without false success", async status => {
    mockCapture({ wrapper: { ...wrapper(), status } });
    await expect(caller.captureApplePayOrder({ orderId: "ORDER-501", paymentId: 501 })).rejects.toThrow();
    expectNoPaymentSuccess();
  });
  it("rejects a mismatched POST wrapper identity", async () => {
    mockCapture({ wrapper: { ...wrapper(), id: "OTHER" } });
    await expect(caller.captureApplePayOrder({ orderId: "ORDER-501", paymentId: 501 })).rejects.toThrow();
    expectNoPaymentSuccess();
  });
  it.each(["DECLINED", "PENDING", "FAILED", "REFUNDED"])("never trusts COMPLETED wrapper over native %s", async status => {
    mockCapture({ native: { ...nativeCapture(), status } });
    await expect(caller.captureApplePayOrder({ orderId: "ORDER-501", paymentId: 501 })).rejects.toMatchObject({ code: "CONFLICT" });
    expectNoPaymentSuccess();
  });
  it.each(["order ID", "custom ID", "unit count", "missing captures", "capture count", "order amount", "order currency", "embedded amount", "native amount", "native currency", "native capture ID", "native order ID", "order not completed", "native missing status"])("rejects independent proof mismatch: %s", async mismatch => {
    const order = nativeOrder(); const native = nativeCapture();
    const unit = order.purchase_units[0];
    if (mismatch === "order ID") order.id = "OTHER";
    if (mismatch === "custom ID") unit.custom_id = "999";
    if (mismatch === "unit count") order.purchase_units.push(unit);
    if (mismatch === "missing captures") unit.payments.captures = [];
    if (mismatch === "capture count") unit.payments.captures.push(unit.payments.captures[0]);
    if (mismatch === "order amount") unit.amount.value = "49.99";
    if (mismatch === "order currency") unit.amount.currency_code = "EUR";
    if (mismatch === "embedded amount") unit.payments.captures[0].amount.value = "49.99";
    if (mismatch === "native amount") native.amount.value = "49.99";
    if (mismatch === "native currency") native.amount.currency_code = "EUR";
    if (mismatch === "native capture ID") native.id = "OTHER";
    if (mismatch === "native order ID") native.supplementary_data.related_ids.order_id = "OTHER";
    if (mismatch === "order not completed") order.status = "APPROVED";
    if (mismatch === "native missing status") native.status = "";
    mockCapture({ order, native });
    await expect(caller.captureApplePayOrder({ orderId: "ORDER-501", paymentId: 501 })).rejects.toMatchObject({ code: "CONFLICT" });
    expectNoPaymentSuccess();
  });
  it.each(["native GET fails", "native GET throws", "order GET fails", "native null"])("never falls back to embedded success when %s", async failure => {
    mockCapture({ nativeStatus: failure === "native GET fails" ? 503 : 200, nativeFailure: failure === "native GET throws", orderStatus: failure === "order GET fails" ? 503 : 200, native: failure === "native null" ? [] : nativeCapture() });
    await expect(caller.captureApplePayOrder({ orderId: "ORDER-501", paymentId: 501 })).rejects.toMatchObject({ code: "CONFLICT" });
    expectNoPaymentSuccess();
  });
  it.each(["provider rejection", "network failure", "malformed wrapper"])("keeps capture error safe for %s", async failure => {
    fetchMock.mockResolvedValueOnce(json({ access_token: "mock-token" }));
    if (failure === "network failure") fetchMock.mockRejectedValueOnce(new Error("mock-private-provider-body"));
    else if (failure === "malformed wrapper") fetchMock.mockResolvedValueOnce(new Response("mock-private-provider-body"));
    else fetchMock.mockResolvedValueOnce(json({ error: "mock-private-provider-body" }, 422));
    await expect(caller.captureApplePayOrder({ orderId: "ORDER-501", paymentId: 501 })).rejects.not.toThrow("mock-private-provider-body");
    expectNoPaymentSuccess();
  });
  it.each(["status", "order", "mode", "source", "deposit", "remaining balance", "total", "referral credit", "consent", "vault token", "customer", "vault status", "cancelled"])("refuses a changed fresh %s after native proof without writes or email", async change => {
    const fresh = { ...payment, scheduledChargePaymentCronTaskUid: null as string | null, paypalVaultToken: null as string | null, paypalCustomerId: null as string | null, paypalApplePayVaultStatus: null as string | null };
    if (change === "status") fresh.status = "deposit_paid";
    if (change === "order") fresh.paypalOrderId = "OTHER";
    if (change === "mode") fresh.paypalMode = "live";
    if (change === "source") fresh.landingPage = "/masterclass";
    if (change === "deposit") fresh.depositAmount = 4900;
    if (change === "remaining balance") fresh.remainingAmount = 9900;
    if (change === "total") fresh.consultationTotalAmount = 14900;
    if (change === "referral credit") fresh.referralCreditAmount = 5000;
    if (change === "consent") fresh.paypalApplePayConsentAt = new Date("2026-12-02T00:00:00Z");
    if (change === "vault token") fresh.paypalVaultToken = "FRESH-TOKEN";
    if (change === "customer") fresh.paypalCustomerId = "FRESH-CUSTOMER";
    if (change === "vault status") fresh.paypalApplePayVaultStatus = "vaulted";
    if (change === "cancelled") fresh.scheduledChargePaymentCronTaskUid = "cancelled-by-admin-501";
    mocks.getPaymentById.mockResolvedValueOnce(payment).mockResolvedValueOnce(fresh);
    mockCapture();
    await expect(caller.captureApplePayOrder({ orderId: "ORDER-501", paymentId: 501 })).rejects.toMatchObject({ code: "CONFLICT" });
    expectNoPaymentSuccess();
  });
  it("uses the identical capture request identity after an unverified callback retry", async () => {
    const first = nativeCapture(); first.status = "PENDING";
    mockCapture({ native: first });
    await expect(caller.captureApplePayOrder({ orderId: "ORDER-501", paymentId: 501 })).rejects.toMatchObject({ code: "CONFLICT" });
    mockCapture();
    await caller.captureApplePayOrder({ orderId: "ORDER-501", paymentId: 501 });
    expect(fetchMock.mock.calls.filter(call => String(call[0]).endsWith("/capture")).map(call => call[1].headers["PayPal-Request-Id"])).toEqual(["apple-pay-capture-501-ORDER-501", "apple-pay-capture-501-ORDER-501"]);
  });
  it("never sends a second capture or email after a verified deposit is already stored", async () => {
    mockCapture();
    mocks.compareAndSetPaymentState.mockImplementation(async (expected, data) => {
      mocks.getPaymentById.mockResolvedValue({ ...expected, ...data });
      return true;
    });
    await caller.captureApplePayOrder({ orderId: "ORDER-501", paymentId: 501 });
    await expect(caller.captureApplePayOrder({ orderId: "ORDER-501", paymentId: 501 })).rejects.toMatchObject({ code: "CONFLICT" });
    expect(fetchMock.mock.calls.filter(call => String(call[0]).endsWith("/capture"))).toHaveLength(1);
    expect(mocks.sendPaymentEmailSafely).toHaveBeenCalledTimes(1);
  });
  it("never reports success or emails if the atomic state guard loses", async () => {
    mocks.compareAndSetPaymentState.mockResolvedValue(false);
    mockCapture();
    await expect(caller.captureApplePayOrder({ orderId: "ORDER-501", paymentId: 501 })).rejects.toMatchObject({ code: "CONFLICT" });
    expect(mocks.sendPaymentEmailSafely).not.toHaveBeenCalled();
    expect(mocks.updatePayment).not.toHaveBeenCalled();
  });
});

const additionalSources = ["/free-masterclass", "/lp/hrt2", "/lp/hrt3", "/lp/WL"] as const;

describe.each(additionalSources)("new shared consultation Apple Pay source %s", landingPage => {
  it.each(["sandbox", "live"])("creates an exact $50 deposit and $149 balance in %s without rewriting the source", async mode => {
    mocks.getPaypalSettings.mockResolvedValue({ ...settings, mode });
    mockCreate();
    await expect(caller.createApplePayOrder({ ...input, landingPage })).resolves.toEqual({ orderId: "ORDER-501", paymentId: 501 });
    expect(mocks.createPayment).toHaveBeenCalledWith(expect.objectContaining({ landingPage, consultationTotalAmount: 19900, depositAmount: 5000, remainingAmount: 14900, referralCode: null, referralCreditAmount: 0, paypalMode: mode, paypalVaultPaymentSource: "apple_pay", paypalApplePayConsentAt: expect.any(Date) }));
    expect(JSON.parse(fetchMock.mock.calls[1][1].body).purchase_units[0].amount).toEqual(amount);
    expect(mocks.sendPaymentEmailSafely).not.toHaveBeenCalled();
  });
  it.each(["sandbox", "live"])("captures only independently verified native $50 payment in the stored %s mode", async mode => {
    mocks.getPaymentById.mockResolvedValue({ ...payment, landingPage, paypalMode: mode });
    mocks.getPaypalSettings.mockResolvedValue({ ...settings, mode: mode === "live" ? "sandbox" : "live" });
    mockCapture();
    await expect(caller.captureApplePayOrder({ orderId: "ORDER-501", paymentId: 501 })).resolves.toMatchObject({ success: true, captureId: "NATIVE-501", hasVaultToken: true });
    expect(mocks.compareAndSetPaymentState).toHaveBeenCalledWith(expect.objectContaining({ landingPage, paypalMode: mode, remainingAmount: 14900 }), expect.objectContaining({ status: "deposit_paid", paypalVaultPaymentSource: "apple_pay", paypalApplePayConsentAt: consent }));
    expect(mocks.sendPaymentEmailSafely).toHaveBeenCalledTimes(1);
    expect(mocks.sendPaymentEmailSafely.mock.calls[0][0]).toMatchObject({ chargedAmount: 5000, transactionId: "NATIVE-501" });
  });
  it.each([null, undefined])("rejects missing wallet consent %s before provider work", async paypalApplePayConsentAt => {
    mocks.getPaymentById.mockResolvedValue({ ...payment, landingPage, paypalApplePayConsentAt });
    await expect(caller.captureApplePayOrder({ orderId: "ORDER-501", paymentId: 501 })).rejects.toMatchObject({ code: "BAD_REQUEST" });
    expect(fetchMock).not.toHaveBeenCalled();
    expectNoPaymentSuccess();
  });
  it("does not convert an unmarked existing card record into Apple Pay", async () => {
    mocks.getPaymentById.mockResolvedValue({ ...payment, landingPage, paypalVaultPaymentSource: null });
    await expect(caller.captureApplePayOrder({ orderId: "ORDER-501", paymentId: 501 })).rejects.toMatchObject({ code: "BAD_REQUEST" });
    expect(fetchMock).not.toHaveBeenCalled();
    expectNoPaymentSuccess();
  });
  it.each(["PENDING", "DECLINED"])("native %s never saves success or sends email", async status => {
    mocks.getPaymentById.mockResolvedValue({ ...payment, landingPage });
    mockCapture({ native: { ...nativeCapture(), status } });
    await expect(caller.captureApplePayOrder({ orderId: "ORDER-501", paymentId: 501 })).rejects.toMatchObject({ code: "CONFLICT" });
    expectNoPaymentSuccess();
  });
  it("rejects unsupported referral pricing before provider work", async () => {
    await expect(caller.createApplePayOrder({ ...input, landingPage, referralCode: "LECTURE50", expectedRemainingAmountCents: 9900 })).rejects.toMatchObject({ code: "BAD_REQUEST" });
    expect(fetchMock).not.toHaveBeenCalled();
    expect(mocks.createPayment).not.toHaveBeenCalled();
  });
  it("requires the selected mode's configured webhook even when the opposite is configured", async () => {
    mocks.getPaypalSettings.mockResolvedValue({ ...settings, sandboxWebhookId: null });
    await expect(caller.createApplePayOrder({ ...input, landingPage })).rejects.toMatchObject({ code: "PRECONDITION_FAILED" });
    expect(fetchMock).not.toHaveBeenCalled();
    expect(mocks.createPayment).not.toHaveBeenCalled();
  });
  it("preserves cancellation without recapturing", async () => {
    mocks.getPaymentById.mockResolvedValue({ ...payment, landingPage, scheduledChargePaymentCronTaskUid: "cancelled-by-admin-501" });
    await expect(caller.captureApplePayOrder({ orderId: "ORDER-501", paymentId: 501 })).rejects.toMatchObject({ code: "CONFLICT" });
    expect(fetchMock).not.toHaveBeenCalled();
    expectNoPaymentSuccess();
  });
});
