import type { Response } from "express";

// PayPal's existing SDK and hosted card fields use both apex and subdomains.
// A CSP wildcard host does not also allow its apex host.
const PAYPAL_ORIGINS = [
  "https://paypal.com",
  "https://*.paypal.com",
  "https://paypalobjects.com",
  "https://*.paypalobjects.com",
].join(" ");

/** Normal standalone LP only: no external recording, analytics or ad endpoints. */
export const TIRZEPATIDE_LP_CONTENT_SECURITY_POLICY = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline' ${PAYPAL_ORIGINS}`,
  `connect-src 'self' ${PAYPAL_ORIGINS}`,
  `img-src 'self' data: ${PAYPAL_ORIGINS}`,
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "font-src 'self' data: https://fonts.gstatic.com",
  `frame-src 'self' ${PAYPAL_ORIGINS}`,
  "worker-src 'none'",
  "object-src 'none'",
  "base-uri 'self'",
  `form-action 'self' ${PAYPAL_ORIGINS}`,
].join("; ");

/**
 * Call only in the standalone LP GET handler, BEFORE the demo gate so its
 * provider-free/denied policy can overwrite this one. Never install globally.
 * No report-uri/report-to: violation reports can disclose intake/resume URLs.
 * Same-origin RPC and PayPal remain available; this is not a server-side
 * event-forwarding switch or a replacement for the LP's tracking hard-OFF gate.
 */
export function applyTirzepatideLpPrivacy(res: Pick<Response, "setHeader">): void {
  res.setHeader("Content-Security-Policy", TIRZEPATIDE_LP_CONTENT_SECURITY_POLICY);
}
