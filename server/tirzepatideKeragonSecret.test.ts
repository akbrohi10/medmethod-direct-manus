import "dotenv/config";
import { describe, expect, it } from "vitest";

// Explicitly opt in: this only probes the endpoint and never POSTs an event.
describe.skipIf(process.env.VALIDATE_TIRZ_KERAGON_SECRET !== "yes")("Tirzepatide Keragon server-side secret", () => {
  it("reaches a private HTTPS endpoint without emitting an event", async () => {
    const raw = process.env.KERAGON_TIRZ_LP_WEBHOOK_URL ?? "";
    let endpoint: URL | undefined;
    try { endpoint = new URL(raw); } catch { /* Never echo the capability URL. */ }
    expect(Boolean(endpoint && endpoint.protocol === "https:" && !endpoint.username && !endpoint.password)).toBe(true);
    let status = 0;
    try {
      const response = await fetch(raw, {
        method: "OPTIONS",
        redirect: "manual",
        signal: AbortSignal.timeout(10_000),
      });
      status = response.status;
      await response.body?.cancel();
    } catch { /* Network errors must not expose the URL. */ }
    console.info(`[Tirzepatide Keragon validation] OPTIONS status ${status}; no event POST sent.`);
    expect(status >= 200 && status < 500 && status !== 401 && status !== 403).toBe(true);
  }, 15_000);
});
