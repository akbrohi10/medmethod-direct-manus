import type { Express } from "express";
import path from "node:path";
import { registerMenopauseWebinarRegistration } from "./menopauseWebinarRegistration";

/** A separate MMD adaptation; neither the imported template nor older webinars change. */
export function registerMenopauseWebinarRoutes(app: Express, htmlPath?: string) {
  registerMenopauseWebinarRegistration(app);
  const documentPath = htmlPath ?? (process.env.NODE_ENV === "development"
    ? path.resolve(import.meta.dirname, "../client/public/menopause-webinar/index.html")
    : path.resolve(import.meta.dirname, "public/menopause-webinar/index.html"));

  app.get(/^\/menopause-webinar(?:\/index\.html)?\/?$/, (req, res) => {
    if (req.path !== "/menopause-webinar") {
      const query = req.originalUrl.includes("?") ? req.originalUrl.slice(req.originalUrl.indexOf("?")) : "";
      res.redirect(308, "/menopause-webinar" + query);
      return;
    }
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Referrer-Policy", "no-referrer");
    res.sendFile(documentPath);
  });
}
