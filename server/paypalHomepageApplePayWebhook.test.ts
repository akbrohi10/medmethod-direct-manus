import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ getDb: vi.fn(), getPaypalSettings: vi.fn(), getPayPalClient: vi.fn() }));
vi.mock("./db", () => ({ getDb: mocks.getDb, getPaypalSettings: mocks.getPaypalSettings }));
vi.mock("./routers/paypal", () => ({ getPayPalClient: mocks.getPayPalClient }));
vi.mock("./stripePaymentWebhook", () => ({ WEBHOOK_CONFIG: { GHL_PAYMENT_WEBHOOK_URL: "https://never-called.example.test", ALLOWED_LANDING_PAGES: [], MAX_ATTEMPTS: 1, BACKOFF_BASE_MS: 0 } }));
// Predicate constructors and the database are detached. The evaluator below
// applies every actual production filter, including the final fresh-state WHERE.
vi.mock("drizzle-orm", async importOriginal => ({
  ...await importOriginal<typeof import("drizzle-orm")>(),
  eq: (column: { name: string }, value: unknown) => ({ kind: "eq", column: column.name, value }),
  isNull: (column: { name: string }) => ({ kind: "null", column: column.name }),
  notLike: (column: { name: string }, value: string) => ({ kind: "notLike", column: column.name, value }),
  and: (...children: unknown[]) => ({ kind: "and", children }),
  or: (...children: unknown[]) => ({ kind: "or", children }),
}));
import { paypalPaymentWebhookHandler } from "./paypalPaymentWebhook";

type Predicate = { kind: "eq" | "null" | "notLike" | "and" | "or"; column?: string; value?: unknown; children?: Predicate[] };
type Row = Record<string, unknown>;
function matches(row: Row, predicate: Predicate): boolean {
  if (predicate.kind === "and") return predicate.children!.every(child => matches(row, child));
  if (predicate.kind === "or") return predicate.children!.some(child => matches(row, child));
  const value = row[predicate.column!];
  if (predicate.kind === "eq") return value === predicate.value;
  if (predicate.kind === "null") return value == null;
  return typeof value === "string" && !value.startsWith(String(predicate.value).replace(/%$/, ""));
}
const settings = { sandboxWebhookId: "mock-sandbox-webhook", liveWebhookId: "mock-live-webhook" };
const headers: Record<string, string> = {
  "paypal-auth-algo": "SHA256withRSA", "paypal-cert-url": "https://mock-paypal.example.test/cert",
  "paypal-transmission-id": "mock-transmission", "paypal-transmission-sig": "mock-signature", "paypal-transmission-time": "2026-12-01T00:00:00Z",
};
const row = (changes: Row = {}): Row => ({ id: 601, paymentProvider: "paypal", paypalMode: "sandbox", landingPage: "/", status: "deposit_paid", paypalVaultPaymentSource: "apple_pay", paypalApplePayVaultStatus: "pending", paypalCustomerId: "CUSTOMER-601", paypalVaultToken: null, scheduledChargePaymentCronTaskUid: null, ...changes });
const event = () => ({ event_type: "VAULT.PAYMENT-TOKEN.CREATED", resource: { id: "VAULT-601", customer: { id: "CUSTOMER-601" } } });
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
let rows: Row[];
let beforeUpdate: (() => void) | null;
let db: { select: ReturnType<typeof vi.fn>; update: ReturnType<typeof vi.fn>; insert: ReturnType<typeof vi.fn> };
let fetchMock: ReturnType<typeof vi.fn>;
let selectedPredicate: Predicate;
let updatedPredicate: Predicate;

function response() {
  return { statusCode: 200, body: undefined as unknown, status(code: number) { this.statusCode = code; return this; }, json(body: unknown) { this.body = body; return this; } };
}
async function invoke(body: unknown = event(), requestHeaders = headers) {
  const res = response();
  await paypalPaymentWebhookHandler({ body, header: (name: string) => requestHeaders[name] } as never, res as never);
  return res;
}
function verifyAs(mode: "sandbox" | "live") {
  fetchMock.mockImplementation(async (url: string) => {
    if (!url.endsWith("/v1/notifications/verify-webhook-signature")) throw new Error("Unexpected mocked HTTP request");
    const matchesMode = mode === "sandbox" ? url.startsWith("https://api-m.sandbox.paypal.com/") : url.startsWith("https://api-m.paypal.com/");
    return json({ verification_status: matchesMode ? "SUCCESS" : "FAILURE" });
  });
}
beforeEach(() => {
  vi.resetAllMocks();
  rows = [row()]; beforeUpdate = null;
  db = {
    select: vi.fn(() => ({ from: () => ({ where: async (predicate: Predicate) => { selectedPredicate = predicate; return rows.filter(record => matches(record, predicate)).map(record => ({ ...record })); } }) })),
    update: vi.fn(() => ({ set: (data: Row) => ({ where: async (predicate: Predicate) => {
      updatedPredicate = predicate; beforeUpdate?.();
      const matching = rows.filter(record => matches(record, predicate));
      matching.forEach(record => Object.assign(record, data));
      return [{ affectedRows: matching.length }];
    } }) })),
    insert: vi.fn(() => { throw new Error("No GHL/log inserts are authorized in vault tests"); }),
  };
  mocks.getDb.mockResolvedValue(db);
  mocks.getPaypalSettings.mockResolvedValue({ ...settings });
  mocks.getPayPalClient.mockImplementation(async (mode: string) => ({ baseUrl: mode === "live" ? "https://api-m.paypal.com" : "https://api-m.sandbox.paypal.com", token: "mock-token" }));
  fetchMock = vi.fn(async () => { throw new Error("Unexpected mocked HTTP request"); });
  vi.stubGlobal("fetch", fetchMock);
  verifyAs("sandbox");
});
afterEach(() => vi.unstubAllGlobals());

describe("delayed homepage Apple Pay vault webhook mode/source isolation", () => {
  it.each([["sandbox", "/"], ["live", "/"], ["sandbox", "/masterclass"], ["live", "/masterclass"]] as const)("vaults only the matching verified %s %s Apple Pay deposit", async (mode, source) => {
    rows = [row({ paypalMode: mode, landingPage: source }), row({ id: 602, paypalMode: mode === "sandbox" ? "live" : "sandbox" }), row({ id: 603, landingPage: "/redesign/" }), row({ id: 604, paypalVaultPaymentSource: "card" })];
    verifyAs(mode);
    const res = await invoke();
    expect(res.statusCode).toBe(200);
    expect(res.body).toEqual({ received: true, vaulted: true });
    expect(rows[0]).toMatchObject({ paypalVaultToken: "VAULT-601", paypalApplePayVaultStatus: "vaulted" });
    expect(rows.slice(1).every(record => record.paypalVaultToken === null)).toBe(true);
    expect(db.update).toHaveBeenCalledTimes(1);
    expect(db.insert).not.toHaveBeenCalled();
    expect(fetchMock).toHaveBeenCalledTimes(2);
    for (const [url, request] of fetchMock.mock.calls) {
      expect(url).toMatch(/\/v1\/notifications\/verify-webhook-signature$/);
      const payload = JSON.parse(request.body);
      expect(payload).toEqual({ auth_algo: headers["paypal-auth-algo"], cert_url: headers["paypal-cert-url"], transmission_id: headers["paypal-transmission-id"], transmission_sig: headers["paypal-transmission-sig"], transmission_time: headers["paypal-transmission-time"], webhook_id: url.includes("sandbox") ? settings.sandboxWebhookId : settings.liveWebhookId, webhook_event: event() });
    }
    expect(matches(row({ paypalMode: mode, landingPage: source }), selectedPredicate)).toBe(true);
    expect(matches(row({ paypalMode: mode, landingPage: source, id: 601 }), updatedPredicate)).toBe(true);
  });
  it.each([
    ["opposite environment", { paypalMode: "live" }], ["invalid mode", { paypalMode: "production" }], ["missing mode", { paypalMode: null }],
    ["redesign", { landingPage: "/redesign/" }], ["demo", { landingPage: "/__homepage_paypal_demo__" }], ["other landing page", { landingPage: "/hrt" }],
    ["card vault", { paypalVaultPaymentSource: "card" }], ["unmarked source", { paypalVaultPaymentSource: null }],
    ["pending deposit", { status: "pending" }], ["fully paid", { status: "fully_paid" }], ["failed deposit", { status: "failed" }],
    ["different provider", { paymentProvider: "stripe" }], ["already vaulted", { paypalApplePayVaultStatus: "vaulted" }],
    ["existing token", { paypalVaultToken: "EXISTING-TOKEN" }], ["different customer", { paypalCustomerId: "OTHER" }],
    ["cancelled", { scheduledChargePaymentCronTaskUid: "cancelled-by-admin-601" }], ["cancellation pending", { scheduledChargePaymentCronTaskUid: "cancelled-by-admin-pending-601" }],
  ])("ignores %s without any vault write", async (_, changes) => {
    rows = [row(changes)];
    const res = await invoke();
    expect(res.body).toEqual({ ignored: true, reason: "unmatched_or_ambiguous_apple_pay_vault" });
    expect(db.update).not.toHaveBeenCalled();
    expect(db.insert).not.toHaveBeenCalled();
  });
  it("does not let a verified Live webhook update the Sandbox record", async () => {
    verifyAs("live");
    const res = await invoke();
    expect(res.body).toEqual({ ignored: true, reason: "unmatched_or_ambiguous_apple_pay_vault" });
    expect(db.update).not.toHaveBeenCalled();
  });
  it("ignores ambiguous matching homepage/masterclass records instead of picking one", async () => {
    rows = [row(), row({ id: 602, landingPage: "/masterclass" })];
    const res = await invoke();
    expect(res.body).toEqual({ ignored: true, reason: "unmatched_or_ambiguous_apple_pay_vault" });
    expect(db.update).not.toHaveBeenCalled();
  });
  it.each([
    ["cancelled after lookup", { scheduledChargePaymentCronTaskUid: "cancelled-by-admin-601" }],
    ["status changed", { status: "fully_paid" }], ["mode changed", { paypalMode: "live" }],
    ["source changed", { landingPage: "/redesign/" }], ["vault source changed", { paypalVaultPaymentSource: "card" }],
    ["source changed to another allowed source", { landingPage: "/masterclass" }],
    ["token arrived", { paypalVaultToken: "FRESH-TOKEN" }], ["already vaulted", { paypalApplePayVaultStatus: "vaulted" }],
    ["customer changed", { paypalCustomerId: "OTHER" }], ["scheduler marker changed", { scheduledChargePaymentCronTaskUid: "collecting-balance-new" }],
  ])("final WHERE protects fresh state when %s", async (_, changes) => {
    beforeUpdate = () => Object.assign(rows[0], changes);
    const res = await invoke();
    expect(res.body).toEqual({ ignored: true, reason: "apple_pay_vault_state_changed" });
    expect(rows[0]).toMatchObject(changes);
    expect(rows[0].paypalVaultToken).not.toBe("VAULT-601");
    expect(db.insert).not.toHaveBeenCalled();
  });
  it("is idempotent when the same delayed token notification arrives twice", async () => {
    expect((await invoke()).body).toEqual({ received: true, vaulted: true });
    expect((await invoke()).body).toEqual({ ignored: true, reason: "unmatched_or_ambiguous_apple_pay_vault" });
    expect(db.update).toHaveBeenCalledTimes(1);
  });
});

describe("vault webhook signature and safe failure boundary", () => {
  it.each(Object.keys(headers))("requires signed header %s before any lookup/write", async missingHeader => {
    const incomplete = { ...headers }; delete incomplete[missingHeader];
    const res = await invoke(event(), incomplete);
    expect(res.statusCode).toBe(401);
    expect(res.body).toEqual({ error: "Invalid PayPal Apple Pay vault webhook signature" });
    expect(db.select).not.toHaveBeenCalled(); expect(db.update).not.toHaveBeenCalled(); expect(fetchMock).not.toHaveBeenCalled();
  });
  it("fails closed when no vault webhook is configured", async () => {
    mocks.getPaypalSettings.mockResolvedValue({ sandboxWebhookId: null, liveWebhookId: null });
    const res = await invoke();
    expect(res.statusCode).toBe(503);
    expect(db.select).not.toHaveBeenCalled(); expect(db.update).not.toHaveBeenCalled(); expect(fetchMock).not.toHaveBeenCalled();
  });
  it.each(["FAILURE", "unknown status", "provider rejection", "network failure", "missing credentials"])("rejects signature %s before lookup/write", async failure => {
    if (failure === "network failure") fetchMock.mockRejectedValue(new Error("mock-private-provider-body"));
    else if (failure === "missing credentials") mocks.getPayPalClient.mockResolvedValue(null);
    else fetchMock.mockResolvedValue(json({ verification_status: failure }, failure === "provider rejection" ? 503 : 200));
    const res = await invoke();
    expect(res.statusCode).toBe(401);
    expect(res.body).toEqual({ error: "Invalid PayPal Apple Pay vault webhook signature" });
    expect(db.select).not.toHaveBeenCalled(); expect(db.update).not.toHaveBeenCalled();
  });
  it("rejects an environment-ambiguous signature instead of trusting the first success", async () => {
    fetchMock.mockImplementation(async () => json({ verification_status: "SUCCESS" }));
    const res = await invoke();
    expect(res.statusCode).toBe(401);
    expect(db.select).not.toHaveBeenCalled(); expect(db.update).not.toHaveBeenCalled();
  });
  it("uses only a configured matching environment even if current merchant mode switched", async () => {
    mocks.getPaypalSettings.mockResolvedValue({ mode: "live", sandboxWebhookId: settings.sandboxWebhookId, liveWebhookId: null });
    const res = await invoke();
    expect(res.body).toEqual({ received: true, vaulted: true });
    expect(mocks.getPayPalClient).toHaveBeenCalledWith("sandbox");
    expect(mocks.getPayPalClient).not.toHaveBeenCalledWith("live");
  });
  it.each([{ customer: { id: "CUSTOMER-601" } }, { id: "VAULT-601" }, { id: "", customer: { id: "CUSTOMER-601" } }, { id: 123, customer: { id: "CUSTOMER-601" } }, { id: "VAULT-601", customer: { id: 123 } }])("ignores incomplete or malformed vault identity %j", async resource => {
    const res = await invoke({ event_type: "VAULT.PAYMENT-TOKEN.CREATED", resource });
    expect(res.body).toEqual({ ignored: true, reason: "missing_vault_identity" });
    expect(db.select).not.toHaveBeenCalled(); expect(db.update).not.toHaveBeenCalled();
  });
  it("keeps update failures safe without raw provider/database data or success", async () => {
    db.update.mockImplementation(() => { throw new Error("mock-private-database-body"); });
    const res = await invoke();
    expect(res.statusCode).toBe(500);
    expect(res.body).toEqual({ error: "Apple Pay vault verification or update is unavailable" });
    expect(rows[0].paypalVaultToken).toBeNull();
    expect(db.insert).not.toHaveBeenCalled();
  });
});

describe.each(["/free-masterclass", "/lp/hrt2", "/lp/hrt3", "/lp/WL"])("delayed vault for newly approved source %s", landingPage => {
  it.each(["sandbox", "live"] as const)("updates only the signed original %s mode record", async paypalMode => {
    rows = [row({ landingPage, paypalMode }), row({ id: 602, landingPage, paypalMode: paypalMode === "live" ? "sandbox" : "live" }), row({ id: 603, landingPage, paypalMode, paypalVaultPaymentSource: "card" })];
    verifyAs(paypalMode);
    expect((await invoke()).body).toEqual({ received: true, vaulted: true });
    expect(rows[0]).toMatchObject({ landingPage, paypalMode, paypalVaultToken: "VAULT-601", paypalApplePayVaultStatus: "vaulted" });
    expect(rows[1].paypalVaultToken).toBeNull();
    expect(rows[2].paypalVaultToken).toBeNull();
    expect(db.update).toHaveBeenCalledTimes(1);
    expect(db.insert).not.toHaveBeenCalled();
    expect((await invoke()).body).toEqual({ ignored: true, reason: "unmatched_or_ambiguous_apple_pay_vault" });
    expect(db.update).toHaveBeenCalledTimes(1);
  });
  it("requires an unambiguous customer across all newly allowed sources", async () => {
    rows = [row({ landingPage }), row({ id: 602, landingPage: landingPage === "/lp/hrt2" ? "/lp/hrt3" : "/lp/hrt2" })];
    expect((await invoke()).body).toEqual({ ignored: true, reason: "unmatched_or_ambiguous_apple_pay_vault" });
    expect(db.update).not.toHaveBeenCalled();
  });
  it("rejects source changes to another newly allowed source after selection", async () => {
    rows = [row({ landingPage })];
    beforeUpdate = () => { rows[0].landingPage = landingPage === "/lp/hrt2" ? "/lp/hrt3" : "/lp/hrt2"; };
    expect((await invoke()).body).toEqual({ ignored: true, reason: "apple_pay_vault_state_changed" });
    expect(rows[0].paypalVaultToken).toBeNull();
  });
  it("preserves cancelled scheduled payments", async () => {
    rows = [row({ landingPage, scheduledChargePaymentCronTaskUid: "cancelled-by-admin-601" })];
    expect((await invoke()).body).toEqual({ ignored: true, reason: "unmatched_or_ambiguous_apple_pay_vault" });
    expect(db.update).not.toHaveBeenCalled();
  });
  it("rejects an unsigned event before any lookup or update", async () => {
    rows = [row({ landingPage })];
    expect((await invoke(event(), {})).statusCode).toBe(401);
    expect(db.select).not.toHaveBeenCalled();
    expect(db.update).not.toHaveBeenCalled();
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
