import "dotenv/config";
import { describe, expect, it } from "vitest";

// Explicit opt-in: normal test/build runs never contact a gateway.
// This endpoint only initializes secure card fields; no card data or Sale API.
const enabled = process.env.RUN_TIRZ_LP_NETVALVE_SANDBOX_AUTH_CHECK === "1";
const keys = [
  "TIRZ_LP_NETVALVE_SANDBOX_API_KEY",
  "TIRZ_LP_NETVALVE_SANDBOX_CLIENT_ID",
  "TIRZ_LP_NETVALVE_SANDBOX_SITE_ID",
] as const;

function required(name: (typeof keys)[number]): string {
  const value = process.env[name]?.trim();
  if (!value || /[\r\n]/.test(value)) throw new Error(`Missing or invalid ${name}`);
  return value;
}

describe.skipIf(!enabled)("NetValve Sandbox credential validation (no charge)", () => {
  it("authenticates and initializes a hosted-field session on the fixed Sandbox endpoint", async () => {
    const apiKey = required(keys[0]);
    const clientId = required(keys[1]);
    const siteId = required(keys[2]);
    // Assert booleans, never secret values, so assertion output cannot expose them.
    expect(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(siteId), "Sandbox Site ID must be a UUID").toBe(true);
    let response: Response;
    try {
      response = await fetch("https://payment-api.uat.sandbox-netvalve.com/hpf/initializeSession", {
        method: "GET",
        redirect: "error",
        headers: {
          Accept: "application/json",
          "netvalve-api-key": apiKey,
          "netvalve-client-id": clientId,
        },
        signal: AbortSignal.timeout(15_000),
      });
    } catch {
      throw new Error("NetValve Sandbox hosted-field initialization could not be reached; no charge attempted");
    }
    if (!response.ok) throw new Error(`NetValve Sandbox hosted-field initialization returned HTTP ${response.status}; no charge attempted`);
    let data: Record<string, unknown>;
    try {
      data = await response.json();
    } catch {
      throw new Error("NetValve Sandbox returned invalid JSON; no charge attempted");
    }
    expect(data.responseCode === "GTW_1003", "Sandbox must confirm successful hosted-field session initialization").toBe(true);
    expect(typeof data.paymentToken === "string" && data.paymentToken.length > 0, "Sandbox must issue a hosted-field payment token").toBe(true);
    let sdkUrl: URL;
    try {
      sdkUrl = new URL(String(data.netvalveScriptSrc));
    } catch {
      throw new Error("NetValve Sandbox did not return a valid SDK URL");
    }
    expect(sdkUrl.protocol === "https:" && sdkUrl.hostname.endsWith(".sandbox-netvalve.com") && !sdkUrl.username && !sdkUrl.password, "SDK URL must remain on the HTTPS NetValve Sandbox domain").toBe(true);
    // Do not print, save, or fetch the returned capability-bearing SDK URL here.
    console.info("NetValve Sandbox auth check passed: hosted fields initialized; no card submitted, no sale or charge attempted. Site ID format checked; routing/merchant usability still requires Sandbox transaction testing.");
  }, 20_000);
});
