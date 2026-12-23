import { readFileSync } from "node:fs";
import type { Request, Response } from "express";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { issueTirzepatideDemoCapability } from "./tirzepatideLpDemo";
import { allowTirzepatideDemoPage } from "./tirzepatideLpDemoHttp";
import {
  applyTirzepatideLpPrivacy,
  TIRZEPATIDE_LP_CONTENT_SECURITY_POLICY as normalPolicy,
} from "./tirzepatideLpPrivacy";
import { renderTirzepatideLpPriceHtml } from "./tirzepatideLpPriceHtml";
import { injectTirzepatidePaidMetaEligibility } from "./tirzepatideLpPaidMeta";
import { injectRedesignFlowTheme } from "./redesignFlowThemeHtml";

const source = readFileSync(new URL("./_core/index.ts", import.meta.url), "utf8");
const routes = ["/Tirzepatide-LP", "/tirzepatide-lp.html", "/resume"];
const registration = source.match(
  /app\.get\(\["\/Tirzepatide-LP", "\/tirzepatide-lp\.html", "\/resume"\], \(req, res\) => \{[\s\S]*?\n  \}\);/
)?.[0];
const landingHtml = '<span data-lp-price="monthly">Loading price</span><span data-lp-billed="quarter">Loading billed amount</span>';
const readLandingHtml = vi.fn(() => landingHtml);

function response() {
  const headers = new Map<string, string>();
  const raw = {
    setHeader: vi.fn((name: string, value: string) => headers.set(name.toLowerCase(), value)),
    status: vi.fn(),
    type: vi.fn(),
    send: vi.fn(),
    sendFile: vi.fn(),
  };
  raw.status.mockReturnValue(raw);
  raw.type.mockReturnValue(raw);
  raw.send.mockReturnValue(raw);
  return { res: raw as unknown as Response, raw, headers };
}

// Execute only the actual scoped registration, not index.ts startup (which has
// cron/provider side effects). The handler, route list and call order are real.
function registeredHandler() {
  if (!registration) throw new Error("Standalone LP GET registration was not found");
  const app = { get: vi.fn() };
  new Function(
    "app", "applyTirzepatideLpPrivacy", "allowTirzepatideDemoPage", "tirzepatideLandingHtml",
    "readFileSync", "renderTirzepatideLpPriceHtml", "injectTirzepatidePaidMetaEligibility",
    "injectRedesignFlowTheme",
    registration,
  )(app, applyTirzepatideLpPrivacy, allowTirzepatideDemoPage, "/local/tirzepatide-lp.html",
    readLandingHtml, renderTirzepatideLpPriceHtml, injectTirzepatidePaidMetaEligibility, injectRedesignFlowTheme);
  expect(app.get).toHaveBeenCalledOnce();
  expect(app.get.mock.calls[0][0]).toEqual(routes);
  return app.get.mock.calls[0][1] as (req: Pick<Request, "query">, res: Response) => void;
}

function directives(policy = normalPolicy): Map<string, string[]> {
  return new Map(policy.split(";").map(directive => {
    const [name, ...values] = directive.trim().split(/\s+/);
    return [name, values];
  }));
}

// A focused source matcher for the policy's explicit HTTPS hosts, data: and
// 'self'. This is not a substitute for real browser NetValve initialization QA.
function permits(directive: string, target: string, policy = normalPolicy): boolean {
  const parsed = directives(policy);
  const sources = parsed.get(directive) ?? parsed.get("default-src") ?? [];
  const url = new URL(target, "https://medmethoddirect.com");
  return sources.some(value => {
    if (value === "'self'") return url.origin === "https://medmethoddirect.com";
    if (value === "data:") return url.protocol === "data:";
    if (!value.startsWith("https://") || url.protocol !== "https:" || url.port) return false;
    const host = value.slice("https://".length);
    return host.startsWith("*.")
      ? url.hostname.endsWith(host.slice(1)) && url.hostname !== host.slice(2)
      : url.hostname === host;
  });
}

beforeEach(() => {
  vi.stubEnv("JWT_SECRET", "lp-privacy-unit-tests-only");
  vi.stubEnv("TIRZ_LP_NETVALVE_MODE", undefined);
  readLandingHtml.mockClear();
});
afterEach(() => vi.unstubAllEnvs());

describe("standalone Tirzepatide LP privacy integration", () => {
  it("hooks only the three-path GET document handler, before its demo gate", () => {
    expect(source).toContain('import { applyTirzepatideLpPrivacy } from "../tirzepatideLpPrivacy";');
    expect(source.match(/applyTirzepatideLpPrivacy\(res\);/g)).toHaveLength(1);
    expect(registration).toBeDefined();
    expect(registration!.indexOf("applyTirzepatideLpPrivacy(res);")).toBeLessThan(
      registration!.indexOf("if (!allowTirzepatideDemoPage(req, res)) return;"),
    );
    registeredHandler();
    for (const route of ["/", "/lp/WL", "/intake/resume", "/api/trpc", "/Tirzepatide-LP/"]) {
      expect(routes).not.toContain(route);
    }
  });

  it.each(routes)("serves normal %s with CSP and existing no-store/no-referrer headers", path => {
    const h = response();
    registeredHandler()({ query: {}, path } as Pick<Request, "query">, h.res);
    expect(h.headers.get("content-security-policy")).toBe(normalPolicy);
    expect(h.headers.get("cache-control")).toBe("no-store, private");
    expect(h.headers.get("referrer-policy")).toBe("no-referrer");
    expect(h.headers.get("x-robots-tag")).toBe("noindex, nofollow, noarchive");
    expect(readLandingHtml).toHaveBeenCalledOnce();
    expect(readLandingHtml).toHaveBeenCalledWith("/local/tirzepatide-lp.html", "utf8");
    expect(h.raw.type).toHaveBeenCalledWith("html");
    expect(h.raw.send).toHaveBeenCalledOnce();
    expect(h.raw.send).toHaveBeenCalledWith(renderTirzepatideLpPriceHtml(landingHtml));
    expect(h.raw.sendFile).not.toHaveBeenCalled();
    expect(h.raw.status).not.toHaveBeenCalled();
  });

  it.each(["open", "signed"])("lets the stricter %s demo CSP overwrite the normal policy", mode => {
    const query = mode === "open" ? { prefill: "demo" } : { demo: issueTirzepatideDemoCapability().token };
    const baseline = response();
    expect(allowTirzepatideDemoPage({ query }, baseline.res)).toBe(true);
    const h = response();
    registeredHandler()({ query }, h.res);
    const policy = h.headers.get("content-security-policy")!;
    expect(policy).toBe(baseline.headers.get("content-security-policy"));
    expect(directives(policy).get("connect-src")).toEqual(["'self'"]);
    expect(directives(policy).get("frame-src")).toEqual(["'none'"]);
    expect(permits("script-src", "https://www.paypal.com/sdk/js", policy)).toBe(false);
    expect(permits("script-src", "https://tokenfield.uat.sandbox-netvalve.com/sdk/index.js", policy)).toBe(false);
    expect(policy).not.toMatch(/paypal|netvalve|report-uri|report-to/i);
    expect(readLandingHtml).toHaveBeenCalledOnce();
    expect(readLandingHtml).toHaveBeenCalledWith("/local/tirzepatide-lp.html", "utf8");
    expect(h.raw.type).toHaveBeenCalledWith("html");
    expect(h.raw.send).toHaveBeenCalledOnce();
    expect(h.raw.send).toHaveBeenCalledWith(renderTirzepatideLpPriceHtml(landingHtml));
    expect(h.raw.sendFile).not.toHaveBeenCalled();
    expect(JSON.stringify([...h.headers])).not.toContain(query.demo ?? "no-token-present");
  });

  it("retains the invalid-demo deny-all policy and returns 403 before sending HTML", () => {
    const h = response();
    registeredHandler()({ query: { demo: "forged" } }, h.res);
    expect(h.headers.get("content-security-policy")).toBe("default-src 'none'; frame-ancestors 'none'");
    expect(h.raw.status).toHaveBeenCalledWith(403);
    expect(h.raw.send).toHaveBeenCalledWith(expect.stringContaining("No checkout was opened"));
    expect(readLandingHtml).not.toHaveBeenCalled();
    expect(h.raw.sendFile).not.toHaveBeenCalled();
  });
});

describe("normal LP CSP resource allowlist", () => {
  it("permits same-origin app/assets/RPC and embedded data images", () => {
    expect(permits("script-src", "/assets/tirzepatide-lp-transport.js")).toBe(true);
    expect(permits("connect-src", "/api/trpc/tirzepatideLp.checkout")).toBe(true);
    expect(permits("img-src", "data:image/png;base64,AA==")).toBe(true);
    expect(directives().get("script-src")).toContain("'unsafe-inline'");
    expect(directives().get("style-src")).toContain("'unsafe-inline'");
  });

  it("permits existing Google font CSS/files but not font-origin scripts or connections", () => {
    expect(permits("style-src", "https://fonts.googleapis.com/css2?family=DM+Sans")).toBe(true);
    expect(permits("font-src", "https://fonts.gstatic.com/s/dmsans/font.woff2")).toBe(true);
    for (const directive of ["script-src", "connect-src", "frame-src"]) {
      expect(permits(directive, "https://fonts.googleapis.com/collect")).toBe(false);
      expect(permits(directive, "https://fonts.gstatic.com/collect")).toBe(false);
    }
  });

  it("permits only the verified Sandbox SDK and secure-field origin", () => {
    for (const directive of ["script-src", "connect-src", "frame-src"]) {
      expect(permits(directive, "https://tokenfield.uat.sandbox-netvalve.com/sdk/index.js")).toBe(true);
      expect(directives().get(directive)?.filter(value => value.startsWith("https://"))).toEqual([
        "https://tokenfield.uat.sandbox-netvalve.com",
      ]);
    }
    expect(directives().get("form-action")).toEqual(["'self'"]);
    expect(directives().get("img-src")).toEqual(["'self'", "data:"]);
  });

  it.each(["paypal.com", "www.paypal.com", "www.sandbox.paypal.com", "paypalobjects.com", "www.paypalobjects.com", "c.paypalobjects.com", "api.netvalve.com", "payment-api.uat.sandbox-netvalve.com", "tokenfield.netvalve.com", "other.sandbox-netvalve.com"])(
    "does not authorize browser payment traffic to %s", host => {
      for (const directive of ["script-src", "connect-src", "img-src", "frame-src", "form-action"]) {
        expect(permits(directive, `https://${host}/resource`)).toBe(false);
      }
    },
  );

  it("denies lookalike or insecure Sandbox origins", () => {
    for (const host of ["tokenfield.uat.sandbox-netvalve.com.evil.example", "evil-tokenfield.uat.sandbox-netvalve.com"]) {
      expect(permits("script-src", `https://${host}/sdk/index.js`)).toBe(false);
    }
    expect(permits("script-src", "http://tokenfield.uat.sandbox-netvalve.com/sdk/index.js")).toBe(false);
  });

  it("denies external tracker/recording scripts, connections, pixels and frames by default", () => {
    const trackers = [
      "static.hotjar.com", "script.hotjar.com", "in.hotjar.com", "ws.hotjar.com",
      "contentsquare.com", "t.contentsquare.net", "cdn.contentsquare.net",
      "connect.facebook.net", "www.facebook.com", "www.meta.com",
      "www.google-analytics.com", "region1.google-analytics.com", "analytics.google.com",
      "www.googletagmanager.com", "www.googleadservices.com", "stats.g.doubleclick.net",
      "cdn.segment.com", "api.mixpanel.com", "cdn.amplitude.com", "www.clarity.ms",
      "services.leadconnectorhq.com", "sprucehealth.com", "hooks.keragon.com", "unlisted-tracker.example",
      "sentry.io", "o4510495069896704.ingest.us.sentry.io", "browser.sentry-cdn.com",
    ];
    for (const host of trackers) {
      for (const directive of ["script-src", "connect-src", "img-src", "frame-src", "form-action", "media-src"]) {
        expect(permits(directive, `https://${host}/collect`), `${directive}: ${host}`).toBe(false);
      }
    }
    expect(permits("connect-src", "wss://ws.hotjar.com/session")).toBe(false);
    for (const host of ["paypal.com.evil.example", "evilpaypal.com", "paypalobjects.com.evil.example", "evilpaypalobjects.com"]) {
      expect(permits("script-src", `https://${host}/sdk/js`)).toBe(false);
    }
    expect(permits("script-src", "http://www.paypal.com/sdk/js")).toBe(false);
  });

  it("does not add CSP reporting endpoints or broad external bypasses", () => {
    const h = response();
    applyTirzepatideLpPrivacy(h.res);
    expect([...h.headers.keys()]).toEqual(["content-security-policy"]);
    expect(directives().has("report-uri")).toBe(false);
    expect(directives().has("report-to")).toBe(false);
    expect(normalPolicy).not.toMatch(/unsafe-eval|https:;|\breport-uri\b|\breport-to\b/i);
    expect(directives().get("worker-src")).toEqual(["'none'"]);
    expect(directives().get("object-src")).toEqual(["'none'"]);
    expect(directives().get("base-uri")).toEqual(["'self'"]);
    for (const values of directives().values()) {
      expect(values).not.toContain("*");
      expect(values).not.toContain("https:");
      expect(values).not.toContain("http:");
    }
  });
});
