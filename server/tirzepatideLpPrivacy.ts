import type { Response } from "express";

// Actual Sandbox Token Fields SDK and secure frames share this exact origin.
// Do not allow production gateways, wildcard hosts or the SDK's bundled telemetry.
const NETVALVE_SANDBOX_ORIGIN = "https://tokenfield.uat.sandbox-netvalve.com";

/** Normal standalone LP only: no external recording, analytics or ad endpoints. */
export const TIRZEPATIDE_LP_CONTENT_SECURITY_POLICY = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline' ${NETVALVE_SANDBOX_ORIGIN}`,
  `connect-src 'self' ${NETVALVE_SANDBOX_ORIGIN}`,
  "img-src 'self' data:",
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "font-src 'self' data: https://fonts.gstatic.com",
  `frame-src 'self' ${NETVALVE_SANDBOX_ORIGIN}`,
  "worker-src 'none'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
].join("; ");

/**
 * Call only in the standalone LP GET handler, BEFORE the demo gate so its
 * provider-free/denied policy can overwrite this one. Never install globally.
 * No report-uri/report-to: violation reports can disclose intake/resume URLs.
 * Same-origin RPC and NetValve Sandbox remain available; this is not a server-side
 * event-forwarding switch or a replacement for the LP's tracking hard-OFF gate.
 */
export function applyTirzepatideLpPrivacy(res: Pick<Response, "setHeader">): void {
  res.setHeader("Content-Security-Policy", TIRZEPATIDE_LP_CONTENT_SECURITY_POLICY);
}
