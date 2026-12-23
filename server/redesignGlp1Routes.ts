import { readFileSync } from "node:fs";
import path from "node:path";
import express, { type Express, type Request, type Response } from "express";
import { tirzepatideLpContentSecurityPolicy } from "./tirzepatideLpPrivacy";
import { applyRedesignSemaglutideScience } from "./redesignGlp1Science";
import { createRedesignMedicalHeartbeatHandler, REDESIGN_MEDICAL_HEARTBEAT_PATH } from "./redesignGlp1MedicalHeartbeat";

const intake = "/redesign/intake";
const assets = new Set(["glp1-intake-context.js", "glp1-intake-api.js", "glp1-intake-netvalve.js", "glp1-intake-session.js", "glp1-catalog.json"]);
function headers(res: Response): void {
  res.setHeader("Cache-Control", "no-store, private");
  res.setHeader("Referrer-Policy", "no-referrer");
  res.setHeader("X-Robots-Tag", "noindex, nofollow, noarchive");
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Content-Security-Policy", tirzepatideLpContentSecurityPolicy(process.env.TIRZ_LP_NETVALVE_MODE));
}
function sameOrigin(req: Request): boolean {
  try {
    const raw = req.get("origin");
    if (!raw) return false;
    const origin = new URL(raw);
    if (origin.origin !== raw || !["http:", "https:"].includes(origin.protocol)) return false;
    return [req.get("host"), req.get("x-original-host")].filter(Boolean).includes(origin.host);
  } catch { return false; }
}
/** Register before the draft guard; only intake routes and its inert authenticated schedule callback. */
export function registerRedesignGlp1Routes(app: Express, root: string, enabled: boolean): void {
  if (!enabled) return;
  app.post(REDESIGN_MEDICAL_HEARTBEAT_PATH, createRedesignMedicalHeartbeatHandler());
  const components = path.resolve(root, "../../components");
  app.all([intake, intake + "/"], (req, res) => {
    headers(res);
    // Any demo selector is provider-free, including malformed/duplicate attempts.
    if (new URLSearchParams(req.originalUrl.split("?")[1] ?? "").has("prefill")) {
      res.setHeader("Content-Security-Policy", tirzepatideLpContentSecurityPolicy("demo-provider-free"));
    }
    if (!["GET", "HEAD"].includes(req.method)) { res.setHeader("Allow", "GET, HEAD"); res.status(405).type("text").send("This intake page supports GET and HEAD only."); return; }
    if (req.path.endsWith("/")) { const query = req.originalUrl.includes("?") ? req.originalUrl.slice(req.originalUrl.indexOf("?")) : ""; res.redirect(302, intake + query); return; }
    try {
      const catalog = JSON.parse(readFileSync(path.join(components, "glp1-catalog.json"), "utf8"));
      const html = readFileSync(path.resolve(root, "../glp1-intake.html"), "utf8");
      const bootstrap = '<script data-mmd-redesign-catalog>window.MmdRedesignGlp1Catalog=' + JSON.stringify(catalog).replace(/</g, "\\u003c") + ';</script>';
      res.type("html").send(html.replace(/<head\b[^>]*>/i, head => head + "\n" + bootstrap));
    } catch { res.status(503).type("text").send("The redesign intake is temporarily unavailable. No information was submitted."); }
  });
  app.all("/redesign/_intake-assets/:file", (req, res) => {
    headers(res);
    if (!["GET", "HEAD"].includes(req.method)) { res.setHeader("Allow", "GET, HEAD"); res.status(405).end(); return; }
    if (!assets.has(req.params.file)) { res.status(404).end(); return; }
    try { res.type(path.extname(req.params.file)).send(readFileSync(path.join(components, req.params.file))); }
    catch { res.status(404).end(); }
  });
  app.all("/redesign/assets/tirzepatide/config.js", (req, res) => {
    headers(res);
    if (!["GET", "HEAD"].includes(req.method)) { res.setHeader("Allow", "GET, HEAD"); res.status(405).end(); return; }
    try {
      const source = readFileSync(path.join(root, "assets/tirzepatide/config.js"), "utf8");
      if ((source.match(/"#assessment"/g) || []).length !== 1) { res.status(503).end(); return; }
      const adapter = readFileSync(path.join(components, "glp1-landing-cta.js"), "utf8");
      res.type(".js").send(source.replace('"#assessment"', JSON.stringify(intake)) + "\n" + adapter);
    } catch { res.status(503).end(); }
  });
  // Existing page preparation still supplies its original theme, navigation and guard.
  app.get("/redesign/semaglutide", (_req, res, next) => {
    const send = res.send.bind(res);
    res.send = ((body: unknown) => send(typeof body === "string" && body.includes('<section class="science">') ? applyRedesignSemaglutideScience(body) : body)) as typeof res.send;
    next();
  });
  app.all("/redesign/_intake-api/:action", (req, res, next) => {
    headers(res);
    if (req.method !== "POST") { res.setHeader("Allow", "POST"); res.status(405).json({ error: "Method not allowed" }); return; }
    if (!sameOrigin(req)) { res.status(403).json({ error: "Same-origin intake requests only" }); return; }
    if (!req.is("application/json")) { res.status(415).json({ error: "JSON required" }); return; }
    next();
  }, express.json({ limit: "128kb", strict: true }), async (req, res) => {
    try {
      const { handleRedesignGlp1Api } = await import("./redesignGlp1Payment");
      res.json(await handleRedesignGlp1Api(req.params.action, req.body));
    } catch (error) {
      // Never log request bodies, contact/health fields, credentials or provider responses.
      const candidate = error && typeof error === "object" && "code" in error ? String(error.code) : "";
      const code = error instanceof Error && error.name === "ZodError" ? "invalid_input" : ["invalid_input", "invalid_token", "declined", "pending", "uncertain", "draft_conflict"].includes(candidate) ? candidate : "unavailable";
      const message = code === "declined"
        ? "Your card was declined. You were not charged. Please try another card or call us at (888) 362-7011."
        : code === "pending" || code === "uncertain"
          ? "We could not confirm your payment yet. Do not pay again. Check payment status or call (888) 362-7011."
          : code === "draft_conflict"
            ? "Your medical file changed in another tab. Refresh to restore the latest saved answers before continuing."
          : "The request could not be completed. Please review your information or call (888) 362-7011 for help.";
      res.status(code === "invalid_input" ? 400 : code === "invalid_token" ? 403 : code === "declined" ? 402 : code === "draft_conflict" ? 409 : 503).json({ error: message, code });
    }
  });
  app.use("/redesign/_intake-api", (error: unknown, _req: Request, res: Response, _next: express.NextFunction) => {
    headers(res);
    const tooLarge = error && typeof error === "object" && "type" in error && error.type === "entity.too.large";
    res.status(tooLarge ? 413 : 400).json({ error: "Invalid intake request. No information was submitted.", code: "invalid_input" });
  });
}
