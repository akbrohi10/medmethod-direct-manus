import { afterEach, describe, expect, it, vi } from "vitest";
import { createRedesignGlp1Api } from "./redesignGlp1Payment";
import { getTirzepatideLpNetvalveConfig } from "./redesignGlp1Netvalve";

afterEach(() => {vi.unstubAllEnvs(); vi.restoreAllMocks();});

function sandboxEnv() {
  vi.stubEnv("NODE_ENV", "production");
  vi.stubEnv("TIRZ_LP_NETVALVE_MODE", "live");
  vi.stubEnv("TIRZ_LP_NETVALVE_SANDBOX_API_KEY", "SANDBOX-ONLY-UNIT-KEY");
  vi.stubEnv("TIRZ_LP_NETVALVE_SANDBOX_CLIENT_ID", "SANDBOX-ONLY-UNIT-CLIENT");
  vi.stubEnv("TIRZ_LP_NETVALVE_SANDBOX_SITE_ID", "sandbox-only-unit-site");
  vi.stubEnv("TIRZ_LP_NETVALVE_LIVE_API_KEY", "LIVE-MUST-NOT-BE-USED");
  vi.stubEnv("TIRZ_LP_NETVALVE_LIVE_CLIENT_ID", "LIVE-CLIENT-MUST-NOT-BE-USED");
  vi.stubEnv("TIRZ_LP_NETVALVE_LIVE_SITE_ID", "live-must-not-be-used");
}
function store() {
  return {isConfigured: () => true, withRecord: vi.fn(async () => {throw new Error("No record access permitted in config/fields test");})};
}

describe("normal Live selector never changes redesign Sandbox", () => {
  it("keeps the existing redesign configuration helper fixed to the original Sandbox trio", () => {
    sandboxEnv();
    expect(getTirzepatideLpNetvalveConfig()).toEqual({mode: "sandbox", apiKey: "SANDBOX-ONLY-UNIT-KEY", clientId: "SANDBOX-ONLY-UNIT-CLIENT", siteId: "sandbox-only-unit-site"});
  });
  it("returns Sandbox through the actual redesign config action without provider or record access", async () => {
    sandboxEnv();
    const detached = store(), fetch = vi.fn(async () => {throw new Error("Provider forbidden");});
    const api = createRedesignGlp1Api({store: detached as never, fetch: fetch as never});
    expect(await api("config", {demo_mode: false})).toEqual({provider: "netvalve", mode: "sandbox"});
    expect(fetch).not.toHaveBeenCalled();
    expect(detached.withRecord).not.toHaveBeenCalled();
  });
  it("initializes only mocked Sandbox hosted fields through the actual redesign fields action", async () => {
    sandboxEnv();
    const token = "735be51c-350a-4d91-af8a-f26300804a9b";
    const scriptSrc = `https://tokenfield.uat.sandbox-netvalve.com/sdk/index.UnitTest.js?paymentToken=${token}`;
    const integrity = `sha384-${Buffer.alloc(48, 7).toString("base64")}`;
    const detached = store(), fetch = vi.fn(async () => new Response(JSON.stringify({responseCode: "GTW_1003", paymentToken: token, netvalveScriptSrc: scriptSrc, integrity})));
    const log = vi.spyOn(console, "info").mockImplementation(() => {});
    const api = createRedesignGlp1Api({store: detached as never, fetch: fetch as never});
    expect(await api("fields", {})).toEqual({provider: "netvalve", mode: "sandbox", scriptSrc, paymentToken: token, integrity});
    expect(fetch).toHaveBeenCalledTimes(1);
    const [url, init] = fetch.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://payment-api.uat.sandbox-netvalve.com/hpf/initializeSession");
    expect(init.method).toBe("GET");
    expect(init.headers).toMatchObject({"netvalve-api-key": "SANDBOX-ONLY-UNIT-KEY", "netvalve-client-id": "SANDBOX-ONLY-UNIT-CLIENT"});
    expect(JSON.stringify(fetch.mock.calls)).not.toContain("LIVE-MUST");
    expect(detached.withRecord).not.toHaveBeenCalled();
    expect(log).toHaveBeenCalledTimes(1);
  });
});
