import type { Request, Response } from "express";
import { verifyTirzepatideDemoCapability } from "./tirzepatideLpDemo";
import { validateTirzepatideHotjarTestQuery } from "./tirzepatideLpHotjarTest";

/** Applies only to the standalone LP. Normal patient responses are unchanged. */
export function allowTirzepatideDemoPage(req: Pick<Request, "query"> & Partial<Pick<Request, "path" | "originalUrl">>, res: Response): boolean {
  // A present QA capability is validated BEFORE every normal/open/signed fallback.
  if (Object.hasOwn(req.query, "hjtest")) {
    res.setHeader("Cache-Control", "no-store, private");
    res.setHeader("Referrer-Policy", "no-referrer");
    try {
      const pathname = req.path ?? req.originalUrl?.split(/[?#]/, 1)[0];
      if (pathname?.replace(/\/+$/, "").toLowerCase() === "/resume") throw new Error("QA resume is unavailable.");
      validateTirzepatideHotjarTestQuery(req);
    } catch {
      res.setHeader("Content-Security-Policy", "default-src 'none'; frame-ancestors 'none'");
      res.status(403).type("text").send("This Hotjar test link is unavailable or expired. No checkout was opened.");
      return false;
    }
    // Hotjar-only dummy recording. No broad https:/wss:, provider, Meta or reporting origins.
    const hotjar = "https://hotjar.com https://*.hotjar.com https://hotjar.io https://*.hotjar.io";
    const sockets = "wss://hotjar.com wss://*.hotjar.com wss://hotjar.io wss://*.hotjar.io";
    res.setHeader("Content-Security-Policy", [
      "default-src 'self'", `script-src 'self' 'unsafe-inline' ${hotjar} https://t.contentsquare.net`, `connect-src 'self' ${hotjar} ${sockets}`,
      `style-src 'self' 'unsafe-inline' https://fonts.googleapis.com ${hotjar}`, `font-src 'self' https://fonts.gstatic.com ${hotjar}`,
      `img-src 'self' data: ${hotjar}`, `frame-src ${hotjar}`, "object-src 'none'", "worker-src 'none'",
      "base-uri 'self'", "form-action 'self'",
    ].join("; "));
    return true;
  }
  const open = req.query.prefill === "demo" && !Object.hasOwn(req.query, "demo");
  const pf = req.query.prefill;
  const prefillDemo = pf === "demo" || (Array.isArray(pf) && pf.includes("demo"));
  const requested = Object.hasOwn(req.query, "demo") || prefillDemo;
  if (!requested) return true;
  res.setHeader("Cache-Control", "no-store, private");
  res.setHeader("Referrer-Policy", "no-referrer");
  const token = req.query.demo;
  const valid = open || (typeof token === "string" && !!verifyTirzepatideDemoCapability(token));
  if (!valid) {
    res.setHeader("Content-Security-Policy", "default-src 'none'; frame-ancestors 'none'");
    res.status(403).type("text").send("This demo link is unavailable or expired. Request a new secret demo link from an administrator. No checkout was opened.");
    return false;
  }
  // The approved fast walkthrough has NO PayPal SDK, provider frames or remote
  // webhook calls. Browser-enforced deny rules also block Meta/Hotjar/Spruce/GHL.
  res.setHeader("Content-Security-Policy", [
    "default-src 'self'", "script-src 'self' 'unsafe-inline'", "connect-src 'self'",
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com", "font-src 'self' https://fonts.gstatic.com",
    "img-src 'self' data:", "frame-src 'none'", "object-src 'none'", "worker-src 'none'",
    "base-uri 'self'", "form-action 'self'",
  ].join("; "));
  return true;
}
