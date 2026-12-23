import { afterEach, describe, expect, it, vi } from "vitest";
import { createRedesignGlp1Api } from "./redesignGlp1Payment";
import { getTirzepatideLpNetvalveConfig } from "./redesignGlp1Netvalve";

afterEach(() => { vi.unstubAllEnvs(); vi.restoreAllMocks(); });

function modeEnv(mode: "sandbox" | "live") {
  vi.stubEnv("NODE_ENV", "production");
  vi.stubEnv("TIRZ_LP_NETVALVE_MODE", mode);
  for (const env of ["SANDBOX", "LIVE"]) {
    vi.stubEnv(`TIRZ_LP_NETVALVE_${env}_API_KEY`, `${env}-ONLY-UNIT-KEY`);
    vi.stubEnv(`TIRZ_LP_NETVALVE_${env}_CLIENT_ID`, `${env}-ONLY-UNIT-CLIENT`);
    vi.stubEnv(`TIRZ_LP_NETVALVE_${env}_SITE_ID`, `${env.toLowerCase()}-only-unit-site`);
  }
}
function store() {
  return { isConfigured: () => true, withRecord: vi.fn(async () => { throw new Error("No record access permitted in config/fields test"); }) };
}

// The owner's follow-up explicitly supersedes the original fixed-Sandbox isolation rule.
// Only configuration is shared; redesign's records, catalog and disabled senders remain separate.
describe("normal and redesign NetValve share the approved secret selector", () => {
  it.each(["sandbox", "live"] as const)("selects only the %s credential trio", mode => {
    modeEnv(mode);
    expect(getTirzepatideLpNetvalveConfig()).toEqual({ mode, apiKey: `${mode.toUpperCase()}-ONLY-UNIT-KEY`, clientId: `${mode.toUpperCase()}-ONLY-UNIT-CLIENT`, siteId: `${mode}-only-unit-site` });
  });
  it.each(["sandbox", "live"] as const)("returns %s through the actual config action without provider or record access", async mode => {
    modeEnv(mode);
    const detached = store(), fetch = vi.fn(async () => { throw new Error("Provider forbidden"); });
    const api = createRedesignGlp1Api({ store: detached as never, fetch: fetch as never });
    expect(await api("config", { demo_mode: false })).toEqual({ provider: "netvalve", mode });
    expect(fetch).not.toHaveBeenCalled(); expect(detached.withRecord).not.toHaveBeenCalled();
  });
  it.each(["sandbox", "live"] as const)("initializes only mocked %s hosted fields through the actual fields action", async mode => {
    modeEnv(mode);
    const token = "735be51c-350a-4d91-af8a-f26300804a9b";
    const sdkOrigin = mode === "sandbox" ? "https://tokenfield.uat.sandbox-netvalve.com" : "https://tokenfield.netvalve.com";
    const apiOrigin = mode === "sandbox" ? "https://payment-api.uat.sandbox-netvalve.com" : "https://api.netvalve.com";
    const scriptSrc = `${sdkOrigin}/sdk/index.UnitTest.js?paymentToken=${token}`;
    const integrity = `sha384-${Buffer.alloc(48, 7).toString("base64")}`;
    const detached = store(), fetch = vi.fn(async () => new Response(JSON.stringify({ responseCode: "GTW_1003", paymentToken: token, netvalveScriptSrc: scriptSrc, integrity })));
    const log = vi.spyOn(console, "info").mockImplementation(() => {});
    const api = createRedesignGlp1Api({ store: detached as never, fetch: fetch as never });
    expect(await api("fields", {})).toEqual({ provider: "netvalve", mode, scriptSrc, paymentToken: token, integrity });
    expect(fetch).toHaveBeenCalledTimes(1);
    const [url, init] = fetch.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe(apiOrigin + "/hpf/initializeSession"); expect(init.method).toBe("GET");
    expect(init.headers).toMatchObject({ "netvalve-api-key": `${mode.toUpperCase()}-ONLY-UNIT-KEY`, "netvalve-client-id": `${mode.toUpperCase()}-ONLY-UNIT-CLIENT` });
    expect(JSON.stringify(fetch.mock.calls)).not.toContain(`${mode === "live" ? "SANDBOX" : "LIVE"}-ONLY`);
    expect(detached.withRecord).not.toHaveBeenCalled(); expect(log).toHaveBeenCalledTimes(1);
  });
});
