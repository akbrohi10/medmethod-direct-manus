import { readFileSync, readdirSync, realpathSync } from "node:fs";
import path from "node:path";
import type { Express } from "express";

const prefix = "/redesign";
const policy = [
  "default-src 'none'",
  "script-src 'self' 'unsafe-inline'",
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "font-src 'self' https://fonts.gstatic.com data:",
  "img-src 'self' data:",
  "connect-src 'none'",
  "frame-src 'none'",
  "worker-src 'none'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'none'",
].join("; ");

// Run before supplied scripts: keep local design interactions, but never submit
// patient/contact data or silently navigate from a draft into a live workflow.
const reviewGuard = `<script data-mmd-redesign-preview>
(function () {
  "use strict";
  document.addEventListener("submit", function (event) {
    event.preventDefault(); event.stopImmediatePropagation();
    alert("Design preview only. No information was submitted; draft forms are not connected to the live site.");
  }, true);
  document.addEventListener("click", function (event) {
    var link = event.target.closest && event.target.closest("a[href]");
    if (!link) return;
    var target;
    try { target = new URL(link.getAttribute("href"), document.baseURI); } catch (_) { return; }
    if (target.origin === location.origin && target.pathname.indexOf("/redesign/") === 0) return;
    event.preventDefault(); event.stopImmediatePropagation();
    alert("External and live-site links are disabled in this design preview.");
  }, true);
})();
</script>`;

export function prepareRedesignPreviewHtml(html: string): string {
  return html.replace(/<head\b[^>]*>/i, (head) => `${head}\n<base href="/redesign/">\n${reviewGuard}`);
}

function collectFiles(root: string, relative = ""): Set<string> {
  const files = new Set<string>();
  for (const entry of readdirSync(path.join(root, relative), { withFileTypes: true })) {
    const name = path.posix.join(relative, entry.name);
    if (entry.name.startsWith(".") || entry.isSymbolicLink()) continue;
    if (entry.isDirectory()) {
      for (const file of Array.from(collectFiles(root, name))) files.add(file);
    } else if (entry.isFile()) files.add(name);
  }
  return files;
}

export function registerRedesignPreviewRoutes(app: Express, root: string, enabled: boolean): void {
  // Production explicitly returns 404 for this namespace; source drafts are not
  // copied into client/public or bundled into the existing frontend application.
  const files = enabled ? collectFiles(root) : new Set<string>();
  const realRoot = enabled ? realpathSync(root) : "";
  app.use(/^\/redesign(?=\/|$)/, (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("Referrer-Policy", "no-referrer");
    res.setHeader("X-Robots-Tag", "noindex, nofollow, noarchive");
    res.setHeader("Content-Security-Policy", policy);
    if (!enabled) { res.status(404).type("text").send("Redesign drafts are available in unpublished Preview only."); return; }
    if (req.method !== "GET" && req.method !== "HEAD") {
      res.setHeader("Allow", "GET, HEAD");
      res.status(405).type("text").send("Design preview is read-only."); return;
    }
    const queryAt = req.originalUrl.indexOf("?");
    const rawPath = queryAt === -1 ? req.originalUrl : req.originalUrl.slice(0, queryAt);
    const query = queryAt === -1 ? "" : req.originalUrl.slice(queryAt);
    if (rawPath === prefix) { res.redirect(302, prefix + "/" + query); return; }
    let relative: string;
    try { relative = decodeURIComponent(rawPath.slice(prefix.length + 1)); }
    catch { res.status(404).type("text").send("Draft not found."); return; }
    if (relative.includes("\\") || relative.includes("\0") || relative.split("/").some(part => part === "." || part === ".." || part.startsWith("."))) {
      res.status(404).type("text").send("Draft not found."); return;
    }
    if (!relative) relative = "index.html";
    else if (!files.has(relative) && /^[a-z0-9-]+\/?$/.test(relative)) {
      const alias = relative.replace(/\/$/, "") + ".html";
      if (files.has(alias)) { res.redirect(302, prefix + "/" + alias + query); return; }
    }
    if (!files.has(relative)) { res.status(404).type("text").send("Draft not found."); return; }
    const file = path.join(root, relative);
    try {
      const resolved = realpathSync(file);
      if (!resolved.startsWith(realRoot + path.sep)) throw new Error("Draft outside source root");
      const bytes = readFileSync(resolved);
      if (relative.endsWith(".html")) res.type("html").send(prepareRedesignPreviewHtml(bytes.toString("utf8")));
      else res.type(path.extname(relative)).send(bytes);
    } catch { res.status(404).type("text").send("Draft not found."); }
  });
}
