import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { createServer, request, type IncomingHttpHeaders, type Server } from "node:http";
import path, { resolve } from "node:path";
import express from "express";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

const root = resolve(import.meta.dirname, "..");
const appSource = readFileSync(resolve(root, "client/src/App.tsx"), "utf8");
const serverSource = readFileSync(resolve(root, "server/_core/index.ts"), "utf8");
const localHtml = readFileSync(resolve(root, "client/public/tirzepatide-lp.html"));
const distHtmlPath = resolve(root, "dist/public/tirzepatide-lp.html");
const distHtml = existsSync(distHtmlPath) ? readFileSync(distHtmlPath) : undefined;
const blockStartComment = "  // Serve the supplied Tirzepatide prototype unchanged, isolated from live intake and payments.";
const blockEndComment = "  // Apple Pay / PayPal Live domain validation requires this exact dot-directory";
const redirectRegistration = String.raw`app.get(/^\/Tirzepatide-LP\/$/,`;
const canonicalRegistration = 'app.get(["/Tirzepatide-LP", "/tirzepatide-lp.html"],';
const querySuffixes = [
  "",
  "?",
  "?prefill=demo",
  "?utm_source=Meta+Ads&value=a%2Fb%26c%3Fd%3De&repeat=first&repeat=second&empty=&flag&lower=%2f&upper=%2F&encoded=%252F",
  "?token=one?two%3Fthree&return=%2FTirzepatide-LP%2F%3Fa%3D1&space=a+b%20c",
];
const methods = ["GET", "HEAD"] as const;
type Method = (typeof methods)[number];

type HttpResult = {
  status: number;
  body: Buffer;
  headers: IncomingHttpHeaders;
};

function extractStandaloneBlock() {
  const start = serverSource.indexOf(blockStartComment);
  const end = serverSource.indexOf(blockEndComment, start);
  if (start === -1 || end <= start) {
    throw new Error("Could not locate the complete Tirzepatide block before the Apple Pay comment");
  }
  // Preserve raw source and both handlers; only substitute the runtime directory below.
  return serverSource.slice(start, end);
}

function getResponse(port: number, url: string, method: Method): Promise<HttpResult> {
  return new Promise((resolveResponse, reject) => {
    // node:http sends the request target unchanged and never follows redirects.
    const req = request({
      hostname: "127.0.0.1",
      port,
      path: url,
      method,
      agent: false,
      headers: { "User-Agent": "facebookexternalhit/1.1" },
    }, res => {
      const parts: Buffer[] = [];
      res.on("data", part => parts.push(Buffer.from(part)));
      res.on("end", () => resolveResponse({
        status: res.statusCode!,
        body: Buffer.concat(parts),
        headers: res.headers,
      }));
      res.on("error", reject);
      res.on("aborted", () => reject(new Error("Local test response was aborted")));
    });
    req.on("error", reject);
    req.setTimeout(10000, () => req.destroy(new Error("Local test request timed out")));
    req.end();
  });
}

function expectOriginalDocument(result: HttpResult, method: Method, expectedHtml: Buffer) {
  expect(result.status).toBe(200);
  expect(result.headers.location).toBeUndefined();
  expect(result.headers["content-type"]).toContain("text/html");
  expect(Number(result.headers["content-length"])).toBe(expectedHtml.length);
  expect(result.body.equals(method === "GET" ? expectedHtml : Buffer.alloc(0))).toBe(true);
}

describe("Tirzepatide canonical redirect raw source", () => {
  it("removes the slash preview Route while retaining the canonical Route and standalone loader", () => {
    expect(appSource).not.toMatch(/<Route\b[^>]*\bpath\s*=\s*(?:\{\s*)?["']\/Tirzepatide-LP\/["']/);
    expect(appSource).toContain('<Route path="/Tirzepatide-LP" component={TirzepatideLandingStandaloneRedirect} />');
    expect(appSource).toContain('window.location.replace("/Tirzepatide-LP");');
  });

  it("removes the last frontend slash-form literal without changing the overlay exclusion", () => {
    const condition = String.raw`location.replace(/\/$/, "") === "/Tirzepatide-LP"`;
    expect(appSource).toContain(`if (${condition}) return null;`);
    expect(appSource).not.toContain('"/Tirzepatide-LP/"');
    const evaluate = new Function("location", `return ${condition};`);
    for (const location of ["/Tirzepatide-LP", "/Tirzepatide-LP/", "/Tirzepatide-LP//", "/Tirzepatide-LP/extra", "/tirzepatide-lp", "/feeling-stuck/", "/"]) {
      expect(evaluate(location)).toBe(location === "/Tirzepatide-LP" || location === "/Tirzepatide-LP/");
    }
    const newLine = `  if (${condition}) return null;`;
    const oldLine = '  if (location === "/Tirzepatide-LP" || location === "/Tirzepatide-LP/") return null;';
    expect(appSource.split(newLine)).toHaveLength(2);
    expect(appSource.replace(newLine, oldLine)).toBe(execFileSync("git", ["show", "f664a2ba:client/src/App.tsx"], { cwd: root, encoding: "utf8" }));
  });

  it("extracts both actual handlers through the next Apple Pay comment in their original order", () => {
    const block = extractStandaloneBlock();
    expect(block).toContain(redirectRegistration);
    expect(block).toContain(canonicalRegistration);
    expect(block).not.toContain('["/Tirzepatide-LP", "/Tirzepatide-LP/",');
    expect(block).toContain("res.sendFile(tirzepatideLandingHtml);");
    expect(block.indexOf(redirectRegistration)).toBeLessThan(block.indexOf(canonicalRegistration));
    expect(block).not.toContain(blockEndComment);
    expect(block.match(/\bapp\.get\(/g)).toHaveLength(2);

    const start = serverSource.indexOf(blockStartComment);
    const end = start + block.length;
    for (const nextHandler of [blockEndComment, "app.use(crawlerMiddleware)", "await setupVite(app, server)", "serveStatic(app)"]) {
      expect(serverSource.indexOf(nextHandler)).toBeGreaterThanOrEqual(end);
    }
  });

  it("reverses only the approved route and redirect edits to reconstruct both full a000cbae files", () => {
    const canonicalRoute = '        <Route path="/Tirzepatide-LP" component={TirzepatideLandingStandaloneRedirect} />\n';
    const removedRoute = '        <Route path="/Tirzepatide-LP/" component={TirzepatideLandingStandaloneRedirect} />\n';
    expect(appSource.split(canonicalRoute)).toHaveLength(2);
    expect(appSource).not.toContain(removedRoute);
    const normalizedExclusion = String.raw`  if (location.replace(/\/$/, "") === "/Tirzepatide-LP") return null;`;
    const originalExclusion = '  if (location === "/Tirzepatide-LP" || location === "/Tirzepatide-LP/") return null;';
    expect(appSource.split(normalizedExclusion)).toHaveLength(2);
    const restoredApp = appSource
      .replace(canonicalRoute, canonicalRoute + removedRoute)
      .replace(normalizedExclusion, originalExclusion);
    expect(restoredApp).toBe(execFileSync("git", ["show", "a000cbae:client/src/App.tsx"], {
      cwd: root,
      encoding: "utf8",
    }));

    const redirectBlock = [
      String.raw`  app.get(/^\/Tirzepatide-LP\/$/, (req, res) => {`,
      '    const queryIndex = req.originalUrl.indexOf("?");',
      '    const query = queryIndex === -1 ? "" : req.originalUrl.slice(queryIndex);',
      '    res.redirect(301, "/Tirzepatide-LP" + query);',
      "  });",
      "",
    ].join("\n");
    const originalRegistration = 'app.get(["/Tirzepatide-LP", "/Tirzepatide-LP/", "/tirzepatide-lp.html"],';
    expect(serverSource.split(redirectBlock)).toHaveLength(2);
    expect(serverSource.split(canonicalRegistration)).toHaveLength(2);
    const restoredServer = serverSource
      .replace(redirectBlock, "")
      .replace(canonicalRegistration, originalRegistration);
    expect(restoredServer).toBe(execFileSync("git", ["show", "a000cbae:server/_core/index.ts"], {
      cwd: root,
      encoding: "utf8",
    }));
  });

  it("keeps the original local HTML bytes unchanged", () => {
    expect(localHtml.length).toBe(4815645);
    expect(createHash("sha256").update(localHtml).digest("hex")).toBe(
      "853c9a56da1b66e72a108f5470e05cdeb85f3ae816807ef392887ce3d3afc32e",
    );
  });

  it.skipIf(!distHtml)("keeps the built HTML byte-identical to the original when the build exists", () => {
    expect(distHtml!.equals(localHtml)).toBe(true);
  });
});

describe.each(["development", "production"] as const)("Tirzepatide canonical redirect in %s", mode => {
  let server: Server;
  let port: number;
  let fallthrough: string[] = [];
  const expectedHtml = mode === "development" ? localHtml : distHtml;

  beforeAll(async () => {
    const app = express();
    // Leave Express's default non-strict routing intact to catch a redirect loop.
    expect(app.enabled("strict routing")).toBe(false);
    const mount = new Function(
      "app",
      "process",
      "path",
      "metaDir",
      extractStandaloneBlock().replaceAll("import.meta.dirname", "metaDir"),
    );
    mount(app, { env: { NODE_ENV: mode } }, path, resolve(root, mode === "development" ? "server/_core" : "dist"));
    app.use((req, res) => {
      fallthrough.push(req.originalUrl);
      res.status(418).type("text/plain").send("Unrelated downstream handler");
    });
    server = createServer(app);
    await new Promise<void>((resolveListening, reject) => {
      server.once("error", reject);
      server.listen(0, "127.0.0.1", () => {
        server.removeListener("error", reject);
        resolveListening();
      });
    });
    port = (server.address() as { port: number }).port;
  });

  beforeEach(() => {
    fallthrough = [];
  });

  afterAll(async () => {
    if (!server?.listening) return;
    await new Promise<void>((resolveClosed, reject) => {
      server.close(error => error ? reject(error) : resolveClosed());
    });
  });

  it("returns GET/HEAD 301 with the exact canonical Location and unmodified raw query suffix", async () => {
    for (const method of methods) {
      for (const query of querySuffixes) {
        const result = await getResponse(port, `/Tirzepatide-LP/${query}`, method);
        expect(result.status).toBe(301);
        expect(result.headers.location).toBe(`/Tirzepatide-LP${query}`);
        if (method === "HEAD") expect(result.body).toHaveLength(0);
      }
    }
    expect(fallthrough).toEqual([]);
  }, 30000);

  it.skipIf(!expectedHtml)("serves canonical and static aliases as GET/HEAD 200 with the exact original document", async () => {
    expect(expectedHtml!.equals(localHtml)).toBe(true);
    for (const method of methods) {
      for (const alias of ["/Tirzepatide-LP", "/tirzepatide-lp.html"]) {
        for (const query of querySuffixes) {
          const result = await getResponse(port, `${alias}${query}`, method);
          expectOriginalDocument(result, method, expectedHtml!);
        }
      }
    }
    expect(fallthrough).toEqual([]);
  }, 30000);

  it.skipIf(!expectedHtml)("manually follows each slash redirect exactly once to 200 without a redirect loop or fallback", async () => {
    for (const method of methods) {
      for (const query of querySuffixes) {
        const redirect = await getResponse(port, `/Tirzepatide-LP/${query}`, method);
        expect(redirect.status).toBe(301);
        expect(redirect.headers.location).toBe(`/Tirzepatide-LP${query}`);
        const followed = await getResponse(port, redirect.headers.location!, method);
        expectOriginalDocument(followed, method, expectedHtml!);
      }
    }
    expect(fallthrough).toEqual([]);
  }, 30000);

  it("does not intercept the unrelated Feeling Stuck slash route or similarly prefixed paths", async () => {
    const unrelatedPaths = ["/feeling-stuck/", "/Tirzepatide-LP//", "/Tirzepatide-LP/extra"];
    for (const method of methods) {
      for (const url of unrelatedPaths) {
        const result = await getResponse(port, url, method);
        expect(result.status).toBe(418);
        expect(result.headers.location).toBeUndefined();
        expect(result.body.equals(method === "GET" ? Buffer.from("Unrelated downstream handler") : Buffer.alloc(0))).toBe(true);
      }
    }
    expect(fallthrough).toEqual([...unrelatedPaths, ...unrelatedPaths]);
  });
});
