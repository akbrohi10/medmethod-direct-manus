import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import type { Request, Response } from "express";
import { allowTirzepatideDemoPage } from "./tirzepatideLpDemoHttp";
import { issueTirzepatideDemoCapability } from "./tirzepatideLpDemo";

function response() {
  const headers = new Map<string, string>();
  const res = {setHeader: vi.fn((key: string, value: string) => headers.set(key, value)), status: vi.fn(), type: vi.fn(), send: vi.fn()};
  res.status.mockReturnValue(res); res.type.mockReturnValue(res); res.send.mockReturnValue(res);
  return {res: res as unknown as Response, raw: res, headers};
}
const request = (query: object) => ({query} as Pick<Request, "query">);
describe("standalone Tirzepatide secret demo HTTP gate", () => {
  it("does not change normal page headers or responses", () => {
    const h = response();
    expect(allowTirzepatideDemoPage(request({}), h.res)).toBe(true);
    expect(h.raw.setHeader).not.toHaveBeenCalled(); expect(h.raw.send).not.toHaveBeenCalled();
  });
  it.each([{demo: ""}, {demo: "forged"}, {demo: ["one", "two"]}, {demo: {nested: "invalid"}}, {demo: "forged", prefill: "demo"}])("rejects invalid or unsigned demo entry before any HTML/checkout", query => {
    const h = response();
    expect(allowTirzepatideDemoPage(request(query), h.res)).toBe(false);
    expect(h.raw.status).toHaveBeenCalledWith(403);
    expect(h.headers.get("Cache-Control")).toBe("no-store, private");
    expect(h.headers.get("Referrer-Policy")).toBe("no-referrer");
    expect(h.raw.send).toHaveBeenCalledWith(expect.stringContaining("No checkout was opened"));
  });
  it("allows a signed token while blocking all remote scripts, frames, webhooks and tracking connections", () => {
    const h = response(), issued = issueTirzepatideDemoCapability();
    expect(allowTirzepatideDemoPage(request({demo: issued.token}), h.res)).toBe(true);
    const csp = h.headers.get("Content-Security-Policy")!;
    expect(csp).toContain("connect-src 'self'"); expect(csp).toContain("frame-src 'none'");
    expect(csp).toContain("script-src 'self' 'unsafe-inline'");
    expect(csp).not.toMatch(/paypal|facebook|hotjar|keragon|leadconnector|spruce/i);
    expect(h.raw.send).not.toHaveBeenCalled();
    expect(JSON.stringify([...h.headers])).not.toContain(issued.token);
  });
  it("allows plain ?prefill=demo with the same isolated demo CSP and no-store headers", () => {
    const h = response();
    expect(allowTirzepatideDemoPage(request({prefill: "demo"}), h.res)).toBe(true);
    expect(h.headers.get("Cache-Control")).toBe("no-store, private");
    const csp = h.headers.get("Content-Security-Policy")!;
    expect(csp).toContain("connect-src 'self'"); expect(csp).toContain("frame-src 'none'");
    expect(csp).not.toMatch(/paypal|facebook|hotjar|keragon|leadconnector|spruce/i);
  });
  it("rejects an expired signed capability", () => {
    const h = response();
    const expired = issueTirzepatideDemoCapability(Date.now() - 91 * 24 * 60 * 60 * 1000);
    expect(allowTirzepatideDemoPage(request({demo: expired.token}), h.res)).toBe(false);
    expect(h.raw.status).toHaveBeenCalledWith(403);
  });
  it("registers gates only on the standalone LP and retains the exact existing canonical redirect", () => {
    const source = readFileSync(new URL("./_core/index.ts", import.meta.url), "utf8");
    expect(source).toContain('res.redirect(301, "/Tirzepatide-LP" + query)');
    expect(source).toContain('app.get(["/Tirzepatide-LP", "/tirzepatide-lp.html", "/resume"], (req, res)');
    expect(source.match(/if \(!allowTirzepatideDemoPage\(req, res\)\) return;/g)).toHaveLength(2);
  });
});

describe("demo-only Keragon test option", () => {
  it("is signed-token only: bootstrap never forwards the keragon flag for the open link, and the router checks the signed context", () => {
    const html = readFileSync(new URL("../client/public/tirzepatide-lp.html", import.meta.url), "utf8");
    expect(html).toContain('token !== "open") entry.keragon = true');
    const router = readFileSync(new URL("./routers/tirzepatideLp.ts", import.meta.url), "utf8");
    expect(router).toContain("const tirzDemoKeragon = !tirzHotjarTest && !!tirzDemo && ctx.req.headers[TIRZEPATIDE_LP_KERAGON_HEADER] === \"1\"");
    expect(router).toContain("if (ctx.tirzDemoKeragon)");
    expect(router).toContain("testOrderPrefix: true");
  });
});
