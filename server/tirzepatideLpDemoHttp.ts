import type { Request, Response } from "express";
import { verifyTirzepatideDemoCapability } from "./tirzepatideLpDemo";

/** Applies only to the standalone LP. Normal patient responses are unchanged. */
export function allowTirzepatideDemoPage(req: Pick<Request, "query">, res: Response): boolean {
  const requested = Object.hasOwn(req.query, "demo") || req.query.prefill === "demo";
  if (!requested) return true;
  res.setHeader("Cache-Control", "no-store, private");
  res.setHeader("Referrer-Policy", "no-referrer");
  const token = req.query.demo;
  if (typeof token !== "string" || !verifyTirzepatideDemoCapability(token)) {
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
