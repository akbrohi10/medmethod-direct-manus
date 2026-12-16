import { readFileSync, readdirSync, realpathSync } from "node:fs";
import path from "node:path";
import type { Express } from "express";
import { injectRedesignFlowTheme } from "./redesignFlowThemeHtml";
import { replaceRedesignReserveForm } from "./redesignReserveActions";
import { applyRedesignSupplementsLink } from "./redesignSupplementsLink";
import { registerRedesignGlp1Routes } from "./redesignGlp1Routes";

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

function cleanPagePath(file: string): string {
  return file === "index.html" ? prefix + "/" : prefix + "/" + file.slice(0, -5);
}

export function prepareRedesignPreviewHtml(html: string, files: ReadonlySet<string> = new Set<string>(), sourceFile?: string, componentsRoot = path.resolve(import.meta.dirname, "../client/src/redesign/components")): string {
  // Rewrite only local anchor destinations for known supplied pages. Assets,
  // external URLs, metadata, scripts, copy and original source bytes stay intact.
  html = replaceRedesignReserveForm(html, sourceFile);
  const bookingTrack = sourceFile === "hormone-therapy.html" ? "hormone-therapy" : sourceFile === "menopause.html" ? "menopause" : undefined;
  html = html.replace(/<script\b[\s\S]*?<\/script\s*>|<style\b[\s\S]*?<\/style\s*>|<!--[\s\S]*?-->|<a\b[^>]*>/gi, tag => {
    if (!/^<a\b/i.test(tag)) return tag;
    if (bookingTrack) {
      const track = /\sdata-track=["']([^"']+)["']/.exec(tag)?.[1];
      if (track === bookingTrack + "_book") {
        return tag.replace(/\shref\s*=\s*(["'])[^"']*\1/i, ' href="/redesign/_deposit" data-mmd-redesign-deposit="approved"');
      }
      if (track === bookingTrack + "_call" || track === bookingTrack + "_form_call") {
        return tag.replace(/\shref\s*=\s*(["'])[^"']*\1/i, ' href="/care-team-booking" data-mmd-redesign-care-call="approved"');
      }
    }
    return tag.replace(/(\s)href(\s*=\s*)(["'])([^"']*)\3/i, (attribute, space, equals, quote, value) => {
      const local = /^([a-z0-9-]+\.html)([?#][\s\S]*)?$/i.exec(value);
      if (!local || !files.has(local[1])) return attribute;
      return `${space}href${equals}${quote}${cleanPagePath(local[1])}${local[2] || ""}${quote}`;
    });
  });
  const bridge = bookingTrack
    ? `<script data-mmd-redesign-hormone-booking>${readFileSync(path.join(componentsRoot, "hormone-deposit-bridge.js"), "utf8")}</script>`
    : "";
  const guard = bookingTrack ? reviewGuard.replace(
    '    if (target.origin === location.origin && target.pathname.indexOf("/redesign/") === 0) return;',
    '    if (link.getAttribute("data-mmd-redesign-care-call") === "approved" && target.origin === location.origin && target.pathname === "/care-team-booking" && !target.search && !target.hash) return;\n    if (target.origin === location.origin && target.pathname.indexOf("/redesign/") === 0) return;',
  ) : reviewGuard;
  return injectRedesignFlowTheme(applyRedesignSupplementsLink(html.replace(/<head\b[^>]*>/i, (head) => `${head}\n${guard}${bridge ? "\n" + bridge : ""}`), sourceFile));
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
  // The owner-approved public namespace uses its isolated packaged source tree.
  // An explicitly disabled registration still never reads or serves draft files.
  registerRedesignGlp1Routes(app, root, enabled);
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
    if (relative === "_deposit") {
      // Render only the unchanged homepage modal in its own styled document;
      // do not load HomeHrt3, App, site tags, or the static draft's prototype form.
      res.setHeader("Content-Security-Policy", "object-src 'none'; base-uri 'self'; worker-src 'none'");
      res.type("html").send(injectRedesignFlowTheme(readFileSync(path.resolve(root, "../../components/hormone-deposit-form.html"), "utf8")));
      return;
    }
    if (/^[a-z0-9-]+\.html$/.test(relative) && files.has(relative)) {
      res.redirect(302, cleanPagePath(relative) + query); return;
    }
    if (!relative) relative = "index.html";
    else if (/^[a-z0-9-]+\/?$/.test(relative) && files.has(relative.replace(/\/$/, "") + ".html")) {
      const file = relative.replace(/\/$/, "") + ".html";
      if (relative.endsWith("/") || file === "index.html") {
        res.redirect(302, cleanPagePath(file) + query); return;
      }
      relative = file;
    }
    // The supplied pricing document is already a services-section redirect.
    // Keep that behavior in the clean namespace without an intermediate .html URL.
    if (relative === "pricing.html") {
      res.redirect(302, prefix + "/" + query + "#services"); return;
    }
    if (!files.has(relative)) { res.status(404).type("text").send("Draft not found."); return; }
    const file = path.join(root, relative);
    try {
      const resolved = realpathSync(file);
      if (!resolved.startsWith(realRoot + path.sep)) throw new Error("Draft outside source root");
      const bytes = readFileSync(resolved);
      if (relative === "hormone-therapy.html" || relative === "menopause.html") res.setHeader("Content-Security-Policy", policy.replace("frame-src 'none'", "frame-src 'self'"));
      if (relative.endsWith(".html")) res.type("html").send(prepareRedesignPreviewHtml(bytes.toString("utf8"), files, relative, path.resolve(root, "../../components")));
      else res.type(path.extname(relative)).send(bytes);
    } catch { res.status(404).type("text").send("Draft not found."); }
  });
}
