import { readFileSync } from "node:fs";
import { registerMetaLeadFrame, injectMetaLeadGate } from "../metaLeadTracking";
import "dotenv/config";
import express, { type NextFunction, type Request, type Response } from "express";
import { createServer } from "http";
import net from "net";
import path from "path";
import { createExpressMiddleware } from "@trpc/server/adapters/express";
import { registerOAuthRoutes } from "./oauth";
import { registerStorageProxy } from "./storageProxy";
import { appRouter } from "../routers";
import { createContext } from "./context";
import { serveStatic, setupVite } from "./vite";
import { chargeRemainingHandler, ensureGlobalSweepCron } from "../scheduledChargeHandler";
import { ghlBookingWebhookHandler } from "../ghlWebhookHandler";
import { crawlerMiddleware } from "../crawlerMiddleware";
import { paypalPaymentWebhookHandler } from "../paypalPaymentWebhook";
import { stripePaymentWebhookHandler } from "../stripePaymentWebhook";
import { careTeamBookingWebhookHandler } from "../careTeamBookingWebhook";
import { registerIntakePaymentRoutes } from "../intakePaymentRoutes";
import { registerHormoneQuizRoutes } from "../hormoneQuizRoutes";
import { serveQuizPreviewResults } from "../hormoneQuizPreviewResults";
import { intakeTextPaymentSweep } from "../intakeTextPaymentWorker";
import { registerTirzepatideLpRoutes } from "../tirzepatideLpRoutes";
import { allowTirzepatideDemoPage } from "../tirzepatideLpDemoHttp";
import { applyTirzepatideLpPrivacy } from "../tirzepatideLpPrivacy";
import { renderTirzepatideLpPriceHtml } from "../tirzepatideLpPriceHtml";
import { registerTirzepatidePaidMetaFrame, injectTirzepatidePaidMetaEligibility } from "../tirzepatideLpPaidMeta";
import { registerRetiredFranchiseTopPicksRoutes } from "../franchiseTopPicksRoutes";
import { registerMenopauseWebinarRoutes } from "../menopauseWebinarRoutes";
import { registerRedesignPreviewRoutes } from "../redesignPreview";
import { injectRedesignFlowTheme } from "../redesignFlowThemeHtml";

function isPortAvailable(port: number): Promise<boolean> {
  return new Promise(resolve => {
    const server = net.createServer();
    server.listen(port, () => {
      server.close(() => resolve(true));
    });
    server.on("error", () => resolve(false));
  });
}

async function findAvailablePort(startPort: number = 3000): Promise<number> {
  for (let port = startPort; port < startPort + 20; port++) {
    if (await isPortAvailable(port)) {
      return port;
    }
  }
  throw new Error(`No available port found starting from ${startPort}`);
}

async function startServer() {
  const app = express();
  const server = createServer(app);
  const redesignRoot = process.env.NODE_ENV === "development"
    ? path.resolve(import.meta.dirname, "../../client/src/redesign/standalone/website")
    : path.resolve(import.meta.dirname, "redesign/standalone/website");
  registerRedesignPreviewRoutes(app, redesignRoot, true);
  // ── Stripe payment webhook — MUST be registered BEFORE express.json() ──────
  // Stripe signature verification requires the raw request body (a Buffer).
  // express.raw() captures it before express.json() parses it away.
  // This route fires ONLY for /lp/glp1 and /lp/hrt3 payments.
  // Setup: Stripe Dashboard → Developers → Webhooks → Add endpoint
  //   URL: https://medmethoddirect.com/api/webhooks/stripe-payment
  //   Events: payment_intent.succeeded
  app.post(
    "/api/webhooks/stripe-payment",
    express.raw({ type: "application/json" }),
    stripePaymentWebhookHandler
  );
  // PayPal payment webhook — fires when a PayPal capture completes and when a
  // consented masterclass Apple Pay vault token finishes saving.
  // Setup: PayPal Developer Dashboard → your app → Webhooks → Add Webhook
  //   URL: https://medmethoddirect.com/api/webhooks/paypal-payment
  //   Events: PAYMENT.CAPTURE.COMPLETED, VAULT.PAYMENT-TOKEN.CREATED
  app.post(
    "/api/webhooks/paypal-payment",
    express.json(),
    paypalPaymentWebhookHandler
  );

  registerRetiredFranchiseTopPicksRoutes(app);
  registerMenopauseWebinarRoutes(app);
  // Configure body parser with larger size limit for file uploads
  app.use(express.json({ limit: "50mb" }));
  app.use(express.urlencoded({ limit: "50mb", extended: true }));
  // Keep malformed or oversized checkout submissions from being surfaced as a
  // gateway reset. This runs immediately after body parsing, before payment
  // and static route registration; other errors continue to Express handlers.
  app.use((error: unknown, _req: Request, res: Response, next: NextFunction) => {
    const parserError = error as { type?: string; status?: number; statusCode?: number } | undefined;
    if (parserError?.type === "entity.too.large") {
      return res.status(413).json({ error: "Intake payload is too large. Please shorten any free-text answers and try again." });
    }
    if (parserError?.type === "entity.parse.failed" || parserError?.status === 400 || parserError?.statusCode === 400) {
      return res.status(400).json({ error: "The intake request body is invalid. Please reload the form and try again." });
    }
    next(error);
  });
  // Replit migration mode can serve backed-up assets from
  // client/public/manus-storage instead of the Manus Forge signing proxy.
  if (process.env.LOCAL_ASSET_MODE !== "true") {
    registerStorageProxy(app);
  }
  registerOAuthRoutes(app);
  // Scheduled cron endpoints — MUST be registered before tRPC and Vite fallthrough
  // Legacy per-payment endpoint (kept for any old cron jobs still in flight)
  app.post("/api/scheduled/charge-remaining", chargeRemainingHandler);
  // Global hourly sweep — charges all due deposit_paid payments
  app.post("/api/scheduled/sweep-due-charges", chargeRemainingHandler);
  // Register the global hourly sweep cron job (idempotent — safe to call on every startup)
  // Manus uses Heartbeat to register the hourly sweep. On Replit, set this
  // flag and run `pnpm sweep` from a Scheduled Deployment instead.
  if (process.env.DISABLE_MANUS_HEARTBEAT !== "true") {
    ensureGlobalSweepCron().catch((err: unknown) =>
      console.error("[Startup] Failed to register global sweep cron:", err)
    );
  }
  // GHL booking webhook — fires when a patient books an appointment in the GHL calendar
  // Setup: GHL → Settings → Integrations → Webhooks → Add Webhook
  // URL: https://medmethoddirect.com/api/ghl/booking-confirmed
  // Events: Appointment Created / Appointment Booked
  app.post("/api/ghl/booking-confirmed", ghlBookingWebhookHandler);
  // Care-team calendar details — authenticated GHL workflow webhook.
  // URL: https://medmethoddirect.com/api/webhooks/care-team-booking
  app.post("/api/webhooks/care-team-booking", careTeamBookingWebhookHandler);
  // Weight-loss intake: pre-payment Keragon handoff plus one-time $49 PayPal card checkout.
  // The endpoints read the currently selected PayPal sandbox/live configuration.
  registerIntakePaymentRoutes(app);
  registerHormoneQuizRoutes(app);
  registerMetaLeadFrame(app);
  app.post("/api/scheduled/intake-text-payments", intakeTextPaymentSweep);
  registerTirzepatideLpRoutes(app);
  registerTirzepatidePaidMetaFrame(app);
  const textResumeHtml = process.env.NODE_ENV === "development"
    ? path.resolve(import.meta.dirname, "../../client/public/intake/text-payment-resume.html")
    : path.resolve(import.meta.dirname, "public/intake/text-payment-resume.html");
  app.get(["/intake/resume", "/intake/resume/", "/intake/text-payment-resume.html"], (_req, res) => {
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("Referrer-Policy", "no-referrer");
    res.setHeader("X-Robots-Tag", "noindex, nofollow, noarchive");
    res.setHeader("Content-Security-Policy", "default-src 'none'; script-src 'self'; connect-src 'self'; style-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'");
    res.sendFile(textResumeHtml);
  });

  // Permanent compliance and legacy-route redirects — registered before tRPC,
  // crawler metadata, Vite, and static fallthrough so the HTTP response is a
  // genuine 301 rather than a client-side SPA navigation.
  app.get("/male", (_req, res) => res.redirect(301, "/"));
  app.get("/before-you-start-treatment", (_req, res) => res.redirect(301, "/"));
  app.get("/the-menopause-weight-loss-trap", (_req, res) => res.redirect(301, "/"));
  app.get("/guide/how-it-works", (_req, res) => res.redirect(301, "/"));
  app.get("/start/women", (_req, res) => res.redirect(301, "/"));
  app.get("/pricing-guide", (_req, res) => res.redirect(301, "/"));
  app.get("/blog", (_req, res) =>
    res.redirect(301, "https://drjumanaaldeek.com/blog")
  );
  app.get("/blog/*", (_req, res) =>
    res.redirect(301, "https://drjumanaaldeek.com/blog")
  );
  app.get("/lp/glp1", (_req, res) => res.redirect(301, "/lp/WL"));
  app.get(["/home-1", "/home-v1", "/home-2", "/home-3"], (_req, res) =>
    res.redirect(301, "/")
  );
  app.get("/lp/hrt", (_req, res) => res.redirect(301, "/lp/hrt3"));

  // The supplied supplements store is a self-contained demo; keep its original
  // hash-based catalog/cart UI isolated from the site's payment and intake flows.
  const supplementsHtml = process.env.NODE_ENV === "development"
    ? path.resolve(import.meta.dirname, "../../client/supplements.html")
    : path.resolve(import.meta.dirname, "public/supplements.html");
  app.get(["/supplements", "/supplements/"], (_req, res) => {
    res.sendFile(supplementsHtml);
  });

  // The supplied weight-loss landing and its intake questionnaire are static UX
  // prototypes. Serve their original documents directly so their bundled CSS and
  // script behavior remain isolated from the existing React application.
  const weightLossIntakeHtml = process.env.NODE_ENV === "development"
    ? path.resolve(import.meta.dirname, "../../client/weight-loss-intake.html")
    : path.resolve(import.meta.dirname, "public/weight-loss-intake.html");
  const intakePrototypeHtml = process.env.NODE_ENV === "development"
    ? path.resolve(import.meta.dirname, "../../client/intake/index.html")
    : path.resolve(import.meta.dirname, "public/intake/index.html");
  const intakeThankYouHtml = process.env.NODE_ENV === "development"
    ? path.resolve(import.meta.dirname, "../../client/intake/thank-you/index.html")
    : path.resolve(import.meta.dirname, "public/intake/thank-you/index.html");
  app.get(["/weight-loss-intake", "/weight-loss-intake/"], (_req, res) => {
    res.sendFile(weightLossIntakeHtml);
  });
  app.get(["/intake/thank-you", "/intake/thank-you/", "/confirmation", "/confirmation/"], (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("Referrer-Policy", "no-referrer");
    res.setHeader("X-Robots-Tag", "noindex, nofollow");
    res.type("html").send(injectRedesignFlowTheme(injectMetaLeadGate(readFileSync(intakeThankYouHtml, "utf8"), req)));
  });
  app.get(["/intake", "/intake/"], (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    res.type("html").send(injectRedesignFlowTheme(injectMetaLeadGate(readFileSync(intakePrototypeHtml, "utf8"), req)));
  });

  // Preserve the supplied quiz as an isolated standalone document, without site CSS or tracking.
  const hormoneSymptomQuizHtml = process.env.NODE_ENV === "development"
    ? path.resolve(import.meta.dirname, "../../client/public/hormone-symptom-quiz.html")
    : path.resolve(import.meta.dirname, "public/hormone-symptom-quiz.html");
  app.get(["/hormone-symptom-quiz", "/hormone-symptom-quiz/", "/hormone-symptom-quiz.html"], (req, res) => {
    // Quiz only: exclude session capture, including an SDK already running in this document.
    // Response policy applies before scripts execute; masking alone cannot hide answer-selection clicks.
    res.setHeader("Content-Security-Policy", "default-src 'self'; script-src 'self' 'unsafe-inline'; connect-src 'self'; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com data:; frame-src 'none'; worker-src 'none'; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors https://manus.im https://*.manus.im https://manus.ai https://*.manus.ai");
    res.setHeader("Referrer-Policy", "no-referrer");
    if (serveQuizPreviewResults(req, res, hormoneSymptomQuizHtml)) return;
    res.sendFile(hormoneSymptomQuizHtml);
  });

  // Serve the supplied Feeling Stuck quiz unchanged, outside the shared SPA and tracking.
  const feelingStuckQuizHtml = process.env.NODE_ENV === "development"
    ? path.resolve(import.meta.dirname, "../../client/public/feeling-stuck.html")
    : path.resolve(import.meta.dirname, "public/feeling-stuck.html");
  app.get(["/feeling-stuck", "/feeling-stuck/", "/feeling-stuck.html"], (_req, res) => {
    res.sendFile(feelingStuckQuizHtml);
  });

  // Serve the standalone Tirzepatide funnel, isolated from other intake flows and shared trackers.
  const tirzepatideLandingHtml = process.env.NODE_ENV === "development"
    ? path.resolve(import.meta.dirname, "../../client/public/tirzepatide-lp.html")
    : path.resolve(import.meta.dirname, "public/tirzepatide-lp.html");
  app.get(/^\/Tirzepatide-LP\/$/, (req, res) => {
    if (!allowTirzepatideDemoPage(req, res)) return;
    const queryIndex = req.originalUrl.indexOf("?");
    const query = queryIndex === -1 ? "" : req.originalUrl.slice(queryIndex);
    res.redirect(301, "/Tirzepatide-LP" + query);
  });
  app.get(["/Tirzepatide-LP", "/tirzepatide-lp.html", "/resume"], (req, res) => {
    res.setHeader("Cache-Control", "no-store, private");
    res.setHeader("Referrer-Policy", "no-referrer");
    res.setHeader("X-Robots-Tag", "noindex, nofollow, noarchive");
    applyTirzepatideLpPrivacy(res);
    if (!allowTirzepatideDemoPage(req, res)) return;
    res.type("html").send(injectRedesignFlowTheme(injectTirzepatidePaidMetaEligibility(renderTirzepatideLpPriceHtml(readFileSync(tirzepatideLandingHtml, "utf8")), req)));
  });

  // Apple Pay / PayPal Live domain validation requires this exact dot-directory
  // URL. Serve the supplied association file explicitly because Express static
  // middleware ignores dot-directories by default.
  const applePayDomainAssociationFile = process.env.NODE_ENV === "development"
    ? path.resolve(import.meta.dirname, "../../client/public/.well-known/apple-developer-merchantid-domain-association")
    : path.resolve(import.meta.dirname, "public/.well-known/apple-developer-merchantid-domain-association");
  app.get("/.well-known/apple-developer-merchantid-domain-association", (_req, res) => {
    res.type("application/octet-stream");
    res.setHeader("Cache-Control", "no-store");
    res.sendFile(applePayDomainAssociationFile);
  });

  // tRPC API
  app.use(
    "/api/trpc",
    createExpressMiddleware({
      router: appRouter,
      createContext,
    })
  );
  // Crawler detection middleware — serves minimal HTML with OG tags to social media bots
  // Must be BEFORE Vite/static serving so bots get the meta tags, not the SPA shell
  app.use(crawlerMiddleware);

  // development mode uses Vite, production mode uses static files
  if (process.env.NODE_ENV === "development") {
    await setupVite(app, server);
  } else {
    serveStatic(app);
  }

  const preferredPort = parseInt(process.env.PORT || "3000");
  const port = await findAvailablePort(preferredPort);

  if (port !== preferredPort) {
    console.log(`Port ${preferredPort} is busy, using port ${port} instead`);
  }

  server.listen(port, () => {
    console.log(`Server running on http://localhost:${port}/`);
  });
}

startServer().catch(console.error);
