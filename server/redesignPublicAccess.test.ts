import { afterAll, beforeAll, describe, expect, it } from "vitest";
import express from "express";
import { createServer, type Server } from "node:http";
import { createHash } from "node:crypto";
import { readFileSync, existsSync } from "node:fs";
import path from "node:path";
import { registerRedesignPreviewRoutes } from "./redesignPreview";
import { redesignPublicAccessFixture, removeApprovedRedesignPublicAccess } from "./fixtures/redesign-public-access-integration";
import { REDESIGN_DEVELOPMENT_PREAMBLE, stripRedesignDevelopmentPreamble } from "../scripts/redesign-deposit-build";
import { removeApprovedRedesignGlp1ConfigResponse } from "./fixtures/redesign-glp1-response";

const root = path.resolve(import.meta.dirname, "..");
const runtime = path.join(root, "dist/redesign/standalone/website");
const manifest = JSON.parse(readFileSync(path.join(root, "client/src/redesign/import-manifest.json"), "utf8")) as { files: { path: string; bytes: number; sha256: string }[] };
let server: Server;
let origin: string;
beforeAll(async () => {
  const app = express();
  registerRedesignPreviewRoutes(app, runtime, true);
  app.use(express.static(path.join(root, "dist/public")));
  app.get("/redesign-other", (_req, res) => res.send("Existing route unchanged"));
  server = createServer(app);
  await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("Missing public-package listener");
  origin = `http://127.0.0.1:${address.port}`;
});
afterAll(async () => {
  if (server) await new Promise<void>(resolve => { server.closeAllConnections(); server.close(() => resolve()); });
});

describe("Exact public-access integration scope", () => {
  it("pins the prior theme checkpoint and four existing production integration files", () => {
    expect(redesignPublicAccessFixture.baseline).toBe("92cc515ae326f4a0a6e02686cda7e107b846f448");
    expect(Object.keys(redesignPublicAccessFixture.files)).toEqual(["server/_core/index.ts", "server/redesignPreview.ts", "vite.config.ts", "package.json"]);
  });
  it.each(Object.keys(redesignPublicAccessFixture.files))("restores every prior byte outside approved public-hosting changes: %s", file => {
    const source = readFileSync(path.join(root, file), "utf8");
    expect(removeApprovedRedesignPublicAccess(file, source)).not.toBe(source);
    expect(() => removeApprovedRedesignPublicAccess(file, source + "\n")).toThrow("Unrecorded");
  });
  it("enables exactly the existing namespace with development and compiled-runtime roots", () => {
    const core = readFileSync(path.join(root, "server/_core/index.ts"), "utf8");
    expect(core).toContain('path.resolve(import.meta.dirname, "../../client/src/redesign/standalone/website")');
    expect(core).toContain('path.resolve(import.meta.dirname, "redesign/standalone/website")');
    expect(core).toContain("registerRedesignPreviewRoutes(app, redesignRoot, true);");
  });
  it("removes only the known development preamble from the existing child for compilation", () => {
    const source = readFileSync(path.join(root, "client/src/redesign/components/hormone-deposit-form.html"), "utf8");
    expect(stripRedesignDevelopmentPreamble(source) + REDESIGN_DEVELOPMENT_PREAMBLE).not.toBe(source);
    expect(stripRedesignDevelopmentPreamble(source)).toBe(source.replace(REDESIGN_DEVELOPMENT_PREAMBLE, ""));
    expect(() => stripRedesignDevelopmentPreamble(source.replace(REDESIGN_DEVELOPMENT_PREAMBLE, ""))).toThrow("Unexpected");
    expect(() => stripRedesignDevelopmentPreamble(source + REDESIGN_DEVELOPMENT_PREAMBLE)).toThrow("Unexpected");
  });
});

describe("Actual isolated production package", () => {
  it.each(manifest.files)("packages every uploaded file byte-for-byte: $path", file => {
    const bytes = readFileSync(path.join(runtime, file.path));
    expect(bytes.length).toBe(file.bytes);
    expect(createHash("sha256").update(bytes).digest("hex")).toBe(file.sha256);
  });
  it.each(manifest.files.filter(file => file.path.endsWith(".html")))("serves each existing clean public page: $path", async file => {
    const route = file.path === "index.html" ? "/redesign/" : "/redesign/" + file.path.slice(0, -5);
    const response = await fetch(origin + route, { redirect: "manual" });
    if (file.path === "pricing.html") {
      expect(response.status).toBe(302);
      expect(response.headers.get("location")).toBe("/redesign/#services");
      return;
    }
    expect(response.status).toBe(200);
    const html = await response.text();
    expect(html).toContain("data-mmd-redesign-flow-theme");
    expect(html).toContain("data-mmd-redesign-preview");
    expect(response.headers.get("x-robots-tag")).toBe("noindex, nofollow, noarchive");
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(response.headers.get("content-security-policy")).toContain("form-action 'none'");
    if (["hormone-therapy.html", "menopause.html"].includes(file.path)) {
      const anchors = html.match(/<a\b[^>]*>/gi) || [];
      expect(anchors.filter(anchor => anchor.includes('data-mmd-redesign-deposit="approved"'))).toHaveLength(4);
      expect(anchors.filter(anchor => anchor.includes('data-mmd-redesign-care-call="approved"'))).toHaveLength(4);
      expect(response.headers.get("content-security-policy")).toContain("frame-src 'self'");
    }
  });
  it.each(manifest.files.filter(file => !file.path.endsWith(".html")))("serves original isolated public asset bytes: $path", async file => {
    const response = await fetch(origin + "/redesign/" + file.path);
    expect(response.status).toBe(200);
    expect(createHash("sha256").update(removeApprovedRedesignGlp1ConfigResponse(file.path, Buffer.from(await response.arrayBuffer()), readFileSync(path.join(runtime, file.path)))).digest("hex")).toBe(file.sha256);
  });
  it("serves the compiled existing child and every referenced local JS/CSS asset", async () => {
    const response = await fetch(origin + "/redesign/_deposit");
    expect(response.status).toBe(200);
    const html = await response.text();
    expect(html).not.toMatch(/\/@react-refresh|\/src\/redesign\/components\/HormoneDepositForm\.tsx|__vite_plugin_react_preamble_installed__/);
    expect(html).not.toContain('id="manus-runtime"');
    expect(html).toContain("data-mmd-redesign-flow-theme");
    expect(html).toContain("/assets/");
    const assets = [...html.matchAll(/(?:src|href)="(\/assets\/[^\"]+)"/g)].map(match => match[1]);
    expect(assets.length).toBeGreaterThan(2);
    for (const asset of assets) {
      const result = await fetch(origin + asset);
      expect(result.status).toBe(200);
      expect(Buffer.from(await result.arrayBuffer())).toEqual(readFileSync(path.join(root, "dist/public", asset.split("?")[0])));
      expect(result.headers.get("content-type")).not.toContain("text/html");
    }
    expect(existsSync(path.join(root, "dist/public/src/redesign/components/hormone-deposit-form.html"))).toBe(false);
  });
  it("preserves the original bridge bytes and does not expose sources in the static root", () => {
    expect(readFileSync(path.join(root, "dist/redesign/components/hormone-deposit-bridge.js"))).toEqual(readFileSync(path.join(root, "client/src/redesign/components/hormone-deposit-bridge.js")));
    expect(existsSync(path.join(root, "dist/public/redesign"))).toBe(false);
  });
  it.each(["POST", "PUT", "DELETE", "PATCH"])("keeps prototype namespace read-only for %s", async method => {
    const response = await fetch(origin + "/redesign/", { method, body: "dummy" });
    expect(response.status).toBe(405);
  });
  it.each(["/redesign/menopause/", "/redesign/menopause.html", "/redesign/index.html"])("preserves exact query on existing clean redirect: %s", async route => {
    const response = await fetch(origin + route + "?x=%2F%2b&x=1", { redirect: "manual" });
    expect(response.status).toBe(302);
    expect(response.headers.get("location")).toBe((route.includes("menopause") ? "/redesign/menopause" : "/redesign/") + "?x=%2F%2b&x=1");
  });
  it("leaves the existing root HTML and unrelated namespace unchanged", async () => {
    const response = await fetch(origin + "/");
    expect(response.status).toBe(200);
    expect(await response.text()).toBe(readFileSync(path.join(root, "dist/public/index.html"), "utf8"));
    expect(response.headers.has("x-robots-tag")).toBe(false);
    expect(await (await fetch(origin + "/redesign-other")).text()).toBe("Existing route unchanged");
  });
  it.each(["/redesign/missing", "/redesign/%2e%2e%2fpackage.json", "/redesign/assets%2f..%2f..%2fpackage.json", "/redesign/.git/config"])("rejects unknown/traversal path: %s", async route => {
    const response = await fetch(origin + route);
    expect(response.status).toBe(404);
    expect(await response.text()).not.toContain('"dependencies"');
  });
});
