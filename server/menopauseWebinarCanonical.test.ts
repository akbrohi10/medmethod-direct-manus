import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import path from "node:path";
import express from "express";
import {
  afterAll,
  afterEach,
  beforeAll,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import { registerMenopauseWebinarRoutes } from "./menopauseWebinarRoutes";
import { beforeMobileLogo } from "./testHelpers/menopauseWebinarMobileLogo";

const root = path.resolve(import.meta.dirname, "..");
const htmlPath = path.join(root, "client/public/menopause-webinar/index.html");
const frozenHtml = readFileSync(htmlPath);
const frozenSha256 =
  "c8d08460ed69c576be7a583291fbe6d58a8384aeaf122cb8c24e4a99c17c39e5";
const canonicalPath = "/menopause-webinar";
const rawQuery = "?utm_source=facebook&fbclid=A%2bB&x=one+two&x=%2F&empty=";
const queries = ["", rawQuery] as const;
const methods = ["GET", "HEAD"] as const;
type Method = (typeof methods)[number];

// Keep the test client's native fetch separate from the denied provider boundary.
// The actual registration handler captures the denied global fetch when mounted.
const nativeFetch = globalThis.fetch.bind(globalThis);
const deniedProviderFetch = vi.fn<typeof fetch>(async () => {
  throw new Error(
    "External provider fetch is forbidden in canonical-route tests"
  );
});

function expectDocumentHeaders(response: Response) {
  expect(response.status).toBe(200);
  expect(response.headers.get("location")).toBeNull();
  expect(response.headers.get("content-type")).toMatch(
    /^text\/html; charset=utf-8$/i
  );
  expect(response.headers.get("content-length")).toBe(
    String(frozenHtml.length)
  );
  expect(response.headers.get("cache-control")).toBe("no-store");
  expect(response.headers.get("x-content-type-options")).toBe("nosniff");
  expect(response.headers.get("referrer-policy")).toBe("no-referrer");
  expect(response.redirected).toBe(false);
}

async function expectDocumentBody(response: Response, method: Method) {
  const body = Buffer.from(await response.arrayBuffer());
  if (method === "HEAD") {
    expect(body.length).toBe(0);
  } else {
    // Buffer equality, not a text decode/re-encode: every document byte is frozen.
    expect(body.equals(frozenHtml)).toBe(true);
    expect(createHash("sha256").update(beforeMobileLogo(body.toString("utf8"))).digest("hex")).toBe(frozenSha256);
  }
}

describe("menopause webinar has one bare canonical URL, without global app or workers", () => {
  let server: Server | undefined;
  let base: string;

  async function request(requestPath: string, method: Method) {
    // Only this test's ephemeral loopback origin may use the saved native fetch.
    const url = new URL(base + requestPath);
    if (url.origin !== base || !requestPath.startsWith("/")) {
      throw new Error(
        "Canonical test requests must stay on the isolated loopback app"
      );
    }
    return nativeFetch(url, {
      method,
      redirect: "manual",
      signal: AbortSignal.timeout(5_000),
    });
  }

  beforeAll(async () => {
    vi.stubEnv("MMD_MENOPAUSE_WEBINAR_WEBHOOK_URL", undefined);
    vi.stubGlobal("fetch", deniedProviderFetch);
    const app = express();
    registerMenopauseWebinarRoutes(app, htmlPath);
    app.use((req, res) => {
      res.setHeader("X-Canonical-Test-Fallthrough", "untouched");
      res.status(418).send(`untouched fallback: ${req.originalUrl}`);
    });
    server = createServer(app);
    await new Promise<void>((resolve, reject) => {
      server!.once("error", reject);
      server!.listen(0, "127.0.0.1", () => {
        server!.off("error", reject);
        resolve();
      });
    });
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });

  afterEach(() => {
    expect(deniedProviderFetch).not.toHaveBeenCalled();
    expect(process.env.MMD_MENOPAUSE_WEBINAR_WEBHOOK_URL).toBeUndefined();
  });

  afterAll(async () => {
    try {
      if (server) {
        await new Promise<void>((resolve, reject) => {
          server!.close(error => (error ? reject(error) : resolve()));
          server!.closeIdleConnections();
        });
      }
    } finally {
      vi.unstubAllGlobals();
      vi.unstubAllEnvs();
    }
  });

  it("freezes the entire approved HTML except the later exact mobile-header CSS, including video source and controller", () => {
    expect(createHash("sha256").update(beforeMobileLogo(frozenHtml.toString("utf8"))).digest("hex")).toBe(
      frozenSha256
    );
    const html = frozenHtml.toString("utf8");
    expect(html.match(/<link\b[^>]*\brel="canonical"[^>]*>/g)).toEqual([
      '<link rel="canonical" href="https://medmethoddirect.com/menopause-webinar">',
    ]);
    // The whole-file SHA above protects every source/controller byte, not just these landmarks.
    for (const marker of [
      'previewVideoUrl: "/manus-storage/replacement-speaking-event-web_3c5c62ae.mp4"',
      "video.src = CONFIG.previewVideoUrl;",
      "async function attemptPlayback(){",
      "function syncCover(){ cover.hidden = hasPlaybackStarted; }",
      "video.loop = false;",
      "video.muted = true;\n  video.defaultMuted = true;",
      "source: location.pathname",
    ]) {
      expect(html).toContain(marker);
    }
  });

  it("keeps exactly one bare App Route and the existing standalone overlay exclusion", () => {
    const app = readFileSync(path.join(root, "client/src/App.tsx"), "utf8");
    const webinarRoutes = (app.match(/<Route\b[^>]*>/g) ?? []).filter(route =>
      /\bpath\s*=\s*["']\/menopause-webinar\/?["']/.test(route)
    );
    expect(webinarRoutes).toEqual([
      '<Route path="/menopause-webinar" component={MenopauseWebinarStandaloneRedirect} />',
    ]);
    expect(app).not.toMatch(
      /<Route\b[^>]*\bpath\s*=\s*["']\/menopause-webinar\/["']/
    );
    expect(app).toContain(
      'if (location === "/menopause-webinar" || location === "/menopause-webinar/") return null;'
    );
  });

  describe.each(methods)("%s canonical routing", method => {
    it.each(queries)(
      "serves the bare URL with query %j directly as unchanged HTML",
      async query => {
        const response = await request(canonicalPath + query, method);
        expectDocumentHeaders(response);
        expect(response.url).toBe(base + canonicalPath + query);
        await expectDocumentBody(response, method);
      }
    );

    it("does not mistake alias-looking query values for a noncanonical path", async () => {
      const query =
        "?next=/menopause-webinar/&document=/index.html&encoded=%2Fmenopause-webinar%2Findex.html%2F";
      const response = await request(canonicalPath + query, method);
      expectDocumentHeaders(response);
      expect(response.url).toBe(base + canonicalPath + query);
      await expectDocumentBody(response, method);
    });

    describe.each([
      "/menopause-webinar/",
      "/menopause-webinar/index.html",
      "/menopause-webinar/index.html/",
    ])("alias %s", alias => {
      it.each(queries)(
        "permanently redirects query %j once, with exact raw Location and no reload loop",
        async query => {
          const response = await request(alias + query, method);
          expect(response.status).toBe(308);
          expect(response.redirected).toBe(false);
          expect(response.url).toBe(base + alias + query);
          const location = response.headers.get("location");
          expect(location).toBe(canonicalPath + query);
          const redirectBody = Buffer.from(await response.arrayBuffer());
          if (method === "HEAD") expect(redirectBody.length).toBe(0);

          // Follow exactly the one advertised hop, still with automatic redirects disabled.
          const followed = await request(location!, method);
          expectDocumentHeaders(followed);
          expect(followed.url).toBe(base + canonicalPath + query);
          expect(new URL(followed.url).pathname).toBe(canonicalPath);
          await expectDocumentBody(followed, method);

          // Reloading the final URL must remain a direct 200, not bounce back to slash/SPA.
          const reloaded = await request(canonicalPath + query, method);
          expectDocumentHeaders(reloaded);
          expect(reloaded.url).toBe(followed.url);
          await expectDocumentBody(reloaded, method);
        }
      );
    });

    it.each([
      "/menopause-webinar-extra",
      "/menopause-webinars",
      "/menopause-webinar/deeper",
      "/menopause-webinar//",
      "/menopause-webinar/index.html/extra",
      "/menopause-webinar/index.htm",
      "/menopause-webinar/index.html//",
      "/another/menopause-webinar/",
      "/masterclass2",
      "/replace-9to5",
    ])(
      "leaves unrelated or similar path %s to downstream routing",
      async route => {
        const response = await request(route + rawQuery, method);
        expect(response.status).toBe(418);
        expect(response.headers.get("location")).toBeNull();
        expect(response.headers.get("x-canonical-test-fallthrough")).toBe(
          "untouched"
        );
        expect(response.redirected).toBe(false);
        const body = await response.text();
        expect(body).toBe(
          method === "HEAD" ? "" : `untouched fallback: ${route}${rawQuery}`
        );
      }
    );
  });
});
