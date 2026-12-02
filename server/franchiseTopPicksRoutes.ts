import type { Express } from "express";

/** Retired import: prevent old page links or cached forms from reaching a provider. */
export function registerRetiredFranchiseTopPicksRoutes(app: Express) {
  const headers = {
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "no-referrer",
    "X-Robots-Tag": "noindex",
  };

  app.all(/^\/replace-9to5(?:\/index\.html)?\/?$/, (_req, res) => {
    res.set(headers).status(410).type("text/plain").send("This page has been removed.");
  });
  app.all(/^\/api\/franchise-top-picks\/register\/?$/, (_req, res) => {
    res.set(headers).status(410).json({
      ok: false,
      error: "This registration page has been removed.",
    });
  });
}
