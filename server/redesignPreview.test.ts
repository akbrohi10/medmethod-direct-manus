import { afterAll, beforeAll, describe, expect, it } from "vitest";
import express from "express";
import { createServer, type Server } from "node:http";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { prepareRedesignPreviewHtml, registerRedesignPreviewRoutes } from "./redesignPreview";
import { REDESIGN_FLOW_THEME_SCRIPT } from "./redesignFlowThemeHtml";
import { removeApprovedRedesignThemeIntegration } from "./fixtures/redesign-flow-theme-integration";
import { removeApprovedRedesignGlp1PageResponse, removeApprovedRedesignGlp1ConfigResponse } from "./fixtures/redesign-glp1-response";

const workspace = path.resolve(import.meta.dirname, "../client/src/redesign");
const root = path.join(workspace, "standalone/website");
const manifest = JSON.parse(readFileSync(path.join(workspace, "import-manifest.json"), "utf8")) as {
  files: { path: string; bytes: number; sha256: string }[];
};
const files = new Set(manifest.files.map(file => file.path));
let server: Server;
let productionServer: Server;
let origin: string;
let productionOrigin: string;
async function start(enabled: boolean): Promise<{ server: Server; origin: string }> {
  const app = express();
  registerRedesignPreviewRoutes(app, enabled ? root : "/missing-source-must-not-be-read", enabled);
  app.get("/", (_req, res) => res.type("html").send("Existing homepage unchanged"));
  app.get("/redesign-other", (_req, res) => res.send("Existing unrelated route"));
  const running = createServer(app);
  await new Promise<void>(resolve => running.listen(0, "127.0.0.1", resolve));
  const address = running.address();
  if (!address || typeof address === "string") throw new Error("Missing test listener");
  return { server: running, origin: `http://127.0.0.1:${address.port}` };
}
beforeAll(async () => {
  const preview = await start(true);
  server = preview.server; origin = preview.origin;
  const production = await start(false);
  productionServer = production.server; productionOrigin = production.origin;
});
afterAll(async () => {
  await Promise.all([server, productionServer].map(s => new Promise<void>(resolve => { s.closeAllConnections(); s.close(() => resolve()); })));
});

describe("Uploaded redesign source preservation", () => {
  it("records the complete package inventory", () => {
    expect(manifest.files).toHaveLength(101);
    expect(manifest.files.filter(f => f.path.endsWith(".html"))).toHaveLength(22);
  });
  it.each(manifest.files)("preserves original bytes: $path", file => {
    const bytes = readFileSync(path.join(root, file.path));
    expect(bytes.length).toBe(file.bytes);
    expect(createHash("sha256").update(bytes).digest("hex")).toBe(file.sha256);
  });
});

describe("Current application preservation", () => {
  it("changes the existing server entry only through two exact additive lines", () => {
    let source = readFileSync(path.join(import.meta.dirname, "_core/index.ts"), "utf8");
    source = removeApprovedRedesignThemeIntegration("server/_core/index.ts", source);
    const additions = [
      'import { registerRedesignPreviewRoutes } from "../redesignPreview";\n',
      '  registerRedesignPreviewRoutes(app, path.resolve(import.meta.dirname, "../../client/src/redesign/standalone/website"), process.env.NODE_ENV === "development");\n',
    ];
    for (const addition of additions) {
      expect(source.split(addition)).toHaveLength(2);
      source = source.replace(addition, "");
    }
    expect(createHash("sha256").update(source).digest("hex")).toBe("583825e432873cd319e752f36648f2564aa3fdd183f817e20c1d982b33e43f95");
  });
  it("excludes standalone drafts from automatic frontend style discovery", () => {
    expect(readFileSync(path.join(workspace, "standalone/.gitignore"), "utf8")).toMatch(/^website\/$/m);
  });
});

describe("Actual isolated HTTP preview", () => {
  it.each(manifest.files.filter(f => f.path.endsWith(".html") && f.path !== "pricing.html"))("serves direct clean URL with only response-time additions: $path", async file => {
    const route = file.path === "index.html" ? "/redesign/" : "/redesign/" + file.path.slice(0, -5);
    const response = await fetch(`${origin}${route}`, { redirect: "manual" });
    expect(response.status).toBe(200);
    expect(response.headers.get("location")).toBeNull();
    const source = readFileSync(path.join(root, file.path), "utf8");
    const html = removeApprovedRedesignGlp1PageResponse(file.path, await response.text(), prepareRedesignPreviewHtml(source, files, file.path));
    expect(html).toBe(prepareRedesignPreviewHtml(source, files, file.path));
    const originalScripts = source.match(/<script\b[\s\S]*?<\/script\s*>/gi) || [];
    const previewScripts = (html.match(/<script\b[\s\S]*?<\/script\s*>/gi) || []).filter(script => script !== REDESIGN_FLOW_THEME_SCRIPT && !/^<script data-mmd-redesign-(?:preview|hormone-booking)>/.test(script));
    expect(previewScripts).toEqual(originalScripts);
    const anchors = html.match(/<a\b[^>]*>/gi) || [];
    for (const anchor of anchors) expect(anchor).not.toMatch(/\shref\s*=\s*["'][a-z0-9-]+\.html(?:[?#"'])/i);
    expect(response.headers.get("x-robots-tag")).toBe("noindex, nofollow, noarchive");
    expect(response.headers.get("referrer-policy")).toBe("no-referrer");
    expect(response.headers.get("cache-control")).toBe("no-store");
    const csp = response.headers.get("content-security-policy")!;
    expect(csp).toContain("connect-src 'none'");
    expect(csp).toContain("form-action 'none'");
    expect(csp).toContain(["hormone-therapy.html", "menopause.html"].includes(file.path) ? "frame-src 'self'" : "frame-src 'none'");
    expect(csp).not.toContain("frame-ancestors 'none'");
  });
  it.each(manifest.files.filter(f => !f.path.endsWith(".html")))("serves exact isolated asset bytes: $path", async file => {
    const response = await fetch(`${origin}/redesign/${file.path}`);
    expect(response.status).toBe(200);
    const bytes = removeApprovedRedesignGlp1ConfigResponse(file.path, Buffer.from(await response.arrayBuffer()), readFileSync(path.join(root, file.path)));
    expect(createHash("sha256").update(bytes).digest("hex")).toBe(file.sha256);
  });
  it("serves the uploaded homepage at the namespace root", async () => {
    const response = await fetch(`${origin}/redesign/`);
    expect(await response.text()).toBe(prepareRedesignPreviewHtml(readFileSync(path.join(root, "index.html"), "utf8"), files, "index.html"));
  });
  it.each(["/redesign", "/redesign/index", "/redesign/index/", "/redesign/menopause/"])("retains raw query in clean namespace redirects: %s", async route => {
    const response = await fetch(`${origin}${route}?x=%2F%2b&x=1`, { redirect: "manual" });
    expect(response.status).toBe(302);
    expect(response.headers.get("location")).toBe(`${route.includes("menopause") ? "/redesign/menopause" : "/redesign/"}?x=%2F%2b&x=1`);
  });
  it.each(manifest.files.filter(f => f.path.endsWith(".html")))("redirects old HTML address inward without query loss: $path", async file => {
    const response = await fetch(`${origin}/redesign/${file.path}?x=%2F%2b&x=1`, { redirect: "manual" });
    expect(response.status).toBe(302);
    expect(response.headers.get("location")).toBe(`${file.path === "index.html" ? "/redesign/" : "/redesign/" + file.path.slice(0, -5)}?x=%2F%2b&x=1`);
  });
  it("preserves the supplied pricing services redirect without exposing an HTML address", async () => {
    const response = await fetch(`${origin}/redesign/pricing?x=%2F%2b&x=1`, { redirect: "manual" });
    expect(response.status).toBe(302);
    expect(response.headers.get("location")).toBe("/redesign/?x=%2F%2b&x=1#services");
  });
  it.each(["POST", "PUT", "DELETE", "PATCH"])("rejects %s before any provider activity", async method => {
    const response = await fetch(`${origin}/redesign/`, { method, body: "dummy" });
    expect(response.status).toBe(405);
    expect(response.headers.get("allow")).toBe("GET, HEAD");
  });
  it("supports asset HEAD without a body", async () => {
    const response = await fetch(`${origin}/redesign/assets/logo-mmd.png`, { method: "HEAD" });
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toContain("image/png");
    expect(await response.text()).toBe("");
  });
  it.each(["missing.html", "%2e%2e%2fpackage.json", "assets%2f..%2f..%2fpackage.json", "%5cpackage.json", "%00index.html", ".git/config", "%ZZ"])("rejects unknown or escaping source path: %s", async relative => {
    const response = await fetch(`${origin}/redesign/${relative}`);
    expect(response.status).toBe(404);
    expect(await response.text()).not.toContain('"dependencies"');
  });
  it.each(["/", "/redesign-other"])("does not intercept an existing route: %s", async route => {
    const response = await fetch(`${origin}${route}`);
    expect(response.status).toBe(200);
    expect(response.headers.has("x-robots-tag")).toBe(false);
    expect(await response.text()).toContain("Existing");
  });
  it.each(["/redesign", "/redesign/", "/redesign/index.html", "/redesign/menopause", "/redesign/pricing", "/redesign/assets/logo-mmd.png"])("never exposes draft files when registration is explicitly disabled: %s", async route => {
    const response = await fetch(`${productionOrigin}${route}`);
    expect(response.status).toBe(404);
    expect(await response.text()).toContain("unpublished Preview only");
  });
});

describe("Clean preview link destinations", () => {
  it.each([
    ["menopause.html", "/redesign/menopause"],
    ["organizations.html?for=brokers&x=%2F%2b#team", "/redesign/organizations?for=brokers&x=%2F%2b#team"],
    ["index.html#services", "/redesign/#services"],
    ["weight-loss.html?x=1&amp;x=2#medications", "/redesign/weight-loss?x=1&amp;x=2#medications"],
    ["unknown.html", "unknown.html"],
    ["https://medmethoddirect.com/menopause.html", "https://medmethoddirect.com/menopause.html"],
    ["assets/logo-mmd.png", "assets/logo-mmd.png"],
    ["#assessment", "#assessment"],
  ])("rewrites only a known local page: %s", (href, expected) => {
    const source = `<html><head></head><body><a href="${href}">Unchanged label</a></body></html>`;
    const html = prepareRedesignPreviewHtml(source, files);
    expect(html).toContain(`<a href="${expected}">Unchanged label</a>`);
  });
  it("leaves metadata, script strings, comments and asset references intact", () => {
    const source = `<html><head><link rel="canonical" href="index.html"><script>var example='<a href="menopause.html">';</script></head><body><!-- <a href="menopause.html"> --><img src="assets/logo-mmd.png"><a href='menopause.html#faq'>Read</a></body></html>`;
    const html = prepareRedesignPreviewHtml(source, files);
    expect(html).toContain('<link rel="canonical" href="index.html">');
    expect(html).toContain(`<script>var example='<a href="menopause.html">';</script>`);
    expect(html).toContain('<!-- <a href="menopause.html"> -->');
    expect(html).toContain('<img src="assets/logo-mmd.png">');
    expect(html).toContain("<a href='/redesign/menopause#faq'>Read</a>");
  });
  it("keeps native same-page anchor and relative-asset resolution on a clean page", () => {
    const html = prepareRedesignPreviewHtml('<html><head></head><body><a href="#request">Start</a><img src="assets/logo-mmd.png"></body></html>', files);
    expect(html).not.toContain("<base");
    expect(new URL("#request", "https://preview.example/redesign/menopause?source=qa").href).toBe("https://preview.example/redesign/menopause?source=qa#request");
    expect(new URL("assets/logo-mmd.png", "https://preview.example/redesign/menopause?source=qa").pathname).toBe("/redesign/assets/logo-mmd.png");
  });
});

describe("Review guard behavior before supplied scripts", () => {
  function harness() {
    const handlers: Record<string, (event: any) => void> = {};
    const alerts: string[] = [];
    const html = prepareRedesignPreviewHtml('<html><head><script>/* supplied */</script></head></html>');
    const source = html.match(/<script data-mmd-redesign-preview>([\s\S]*?)<\/script>/)![1];
    vm.runInNewContext(source, {
      document: { baseURI: "https://preview.example/redesign/", addEventListener: (type: string, callback: any, capture: boolean) => { expect(capture).toBe(true); handlers[type] = callback; } },
      URL, location: { origin: "https://preview.example" }, alert: (text: string) => alerts.push(text),
    });
    return { handlers, alerts, html };
  }
  it("injects capture handlers ahead of original script without changing its content", () => {
    const { html } = harness();
    expect(html).not.toContain("<base");
    expect(html.indexOf("data-mmd-redesign-preview")).toBeLessThan(html.indexOf("/* supplied */"));
    expect(html).toContain("<script>/* supplied */</script>");
  });
  it("stops submission and the prototype's misleading success handler", () => {
    const { handlers, alerts } = harness();
    let prevented = false, stopped = false;
    handlers.submit({ preventDefault: () => { prevented = true; }, stopImmediatePropagation: () => { stopped = true; } });
    expect(prevented && stopped).toBe(true);
    expect(alerts[0]).toContain("No information was submitted");
  });
  it.each(["menopause.html", "assets/logo-mmd.png", "#services", "/redesign/weight-loss.html?plan=1#assessment"])("keeps local draft navigation: %s", href => {
    const { handlers, alerts } = harness();
    let prevented = false;
    handlers.click({ target: { closest: () => ({ getAttribute: () => href }) }, preventDefault: () => { prevented = true; }, stopImmediatePropagation: () => {} });
    expect(prevented).toBe(false); expect(alerts).toHaveLength(0);
  });
  it.each(["https://medmethoddirect.md-hq.com/", "https://medmethoddirect.com/", "/api/trpc/anything", "tel:+18883627011", "mailto:support@medmethoddirect.com", "javascript:alert(1)"])("blocks real/external workflow navigation: %s", href => {
    const { handlers, alerts } = harness();
    let prevented = false, stopped = false;
    handlers.click({ target: { closest: () => ({ getAttribute: () => href }) }, preventDefault: () => { prevented = true; }, stopImmediatePropagation: () => { stopped = true; } });
    expect(prevented && stopped).toBe(true); expect(alerts).toHaveLength(1);
  });
});
