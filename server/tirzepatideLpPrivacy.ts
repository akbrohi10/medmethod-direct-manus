import type { Response } from "express";
import { TIRZEPATIDE_LP_NETVALVE_ENVIRONMENTS, selectTirzepatideLpNetvalveMode } from "../shared/tirzepatideLpNetvalveEnvironments";

// This exact Sandbox policy is also used by /redesign/intake. Never broaden it.
const NETVALVE_SANDBOX_ORIGIN = "https://tokenfield.uat.sandbox-netvalve.com";

/** Sandbox-only export retained for the isolated redesign intake. */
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

/** Only one exact SDK/frame origin is allowed; malformed mode denies all vendors. */
export function tirzepatideLpContentSecurityPolicy(value: string | undefined): string {
  let sdkOrigin: string | undefined;
  try { sdkOrigin = TIRZEPATIDE_LP_NETVALVE_ENVIRONMENTS[selectTirzepatideLpNetvalveMode(value)].sdkOrigin; }
  catch { /* Invalid secret mode: same-origin UI remains usable, checkout fails closed. */ }
  if (sdkOrigin === NETVALVE_SANDBOX_ORIGIN) return TIRZEPATIDE_LP_CONTENT_SECURITY_POLICY;
  return [
    "default-src 'self'",
    `script-src 'self' 'unsafe-inline'${sdkOrigin ? ` ${sdkOrigin}` : ""}`,
    `connect-src 'self'${sdkOrigin ? ` ${sdkOrigin}` : ""}`,
    "img-src 'self' data:",
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
    "font-src 'self' data: https://fonts.gstatic.com",
    `frame-src ${sdkOrigin ? `'self' ${sdkOrigin}` : "'none'"}`,
    "worker-src 'none'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
  ].join("; ");
}

/**
 * Normal standalone LP GET only, BEFORE the provider-free demo policy overwrite.
 * Never install globally or replace the Sandbox-only redesign policy export.
 * No report-uri/report-to, recording endpoints or iframe telemetry permissions.
 */
export function applyTirzepatideLpPrivacy(res: Pick<Response, "setHeader">): void {
  res.setHeader("Content-Security-Policy", tirzepatideLpContentSecurityPolicy(process.env.TIRZ_LP_NETVALVE_MODE));
}
