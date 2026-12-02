import {
  afterAll,
  afterEach,
  beforeAll,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import { existsSync, readFileSync } from "node:fs";
import { createServer, request as httpRequest, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import path from "node:path";
import express from "express";
import { registerRetiredFranchiseTopPicksRoutes } from "./franchiseTopPicksRoutes";
import { registerMenopauseWebinarRoutes } from "./menopauseWebinarRoutes";

// Never evaluate a legacy registration import, read its configuration, or call a provider.
vi.mock("./franchiseTopPicksRegistration", () => {
  throw new Error(
    "Retired routes must not import the legacy registration implementation."
  );
});

const root = path.resolve(import.meta.dirname, "..");
const read = (file: string) => readFileSync(path.join(root, file), "utf8");
const webinarPath = path.join(
  root,
  "client/public/menopause-webinar/index.html"
);
const webinarBytes = readFileSync(webinarPath);
// Real loopback HTTP remains separate from the global provider-fetch tripwire.
const nativeFetch = globalThis.fetch;
const providerFetch = vi
  .fn<typeof fetch>()
  .mockRejectedValue(
    new Error("Unexpected provider request from a retired route")
  );
const pageMessage = "This page has been removed.";
const registrationMessage = {
  ok: false,
  error: "This registration page has been removed.",
};
const rawQuery = "?utm_source=retired&x=one+two&x=%2f&empty=";
const pageRoutes = [
  "/replace-9to5",
  "/replace-9to5/",
  "/replace-9to5/index.html",
  "/replace-9to5/index.html/",
].flatMap(route => [route, route + rawQuery]);
const endpointRoutes = [
  "/api/franchise-top-picks/register",
  "/api/franchise-top-picks/register/",
].flatMap(route => [route, route + rawQuery]);

function expectRetirementHeaders(headers: Headers) {
  expect(headers.get("cache-control")).toBe("no-store");
  expect(headers.get("x-content-type-options")).toBe("nosniff");
  expect(headers.get("referrer-policy")).toBe("no-referrer");
  expect(headers.get("x-robots-tag")).toBe("noindex");
  expect(headers.get("location")).toBeNull();
  expect(headers.get("allow")).toBeNull();
}

function expectNoOldPageContent(body: string) {
  expect(body).not.toMatch(
    /<!doctype|<html|<form|data-reg|Franchise Top Picks|ftp-replace-9to5|zoom\.us|watchUrl|questionnaireUrl/i
  );
}

type LocalResponse = { status: number; headers: Headers; body: Buffer };

/** node:http permits TRACE as well as the standard browser-compatible methods. */
function requestLocal(
  origin: string,
  route: string,
  method: string,
  chunks: readonly string[] = [],
  leaveBodyOpen = false
): Promise<LocalResponse> {
  return new Promise((resolve, reject) => {
    const req = httpRequest(
      new URL(route, origin),
      {
        method,
        agent: false,
        headers: {
          "Content-Type": "application/json",
          ...(chunks.length ? { "Transfer-Encoding": "chunked" } : {}),
        },
      },
      res => {
        const body: Buffer[] = [];
        res.on("data", chunk => body.push(Buffer.from(chunk)));
        res.on("error", reject);
        res.on("end", () => {
          // A response must arrive before this deliberately incomplete body ends.
          if (leaveBodyOpen) req.end();
          const headers = new Headers();
          for (const [name, value] of Object.entries(res.headers)) {
            if (value !== undefined)
              headers.set(
                name,
                Array.isArray(value) ? value.join(", ") : value
              );
          }
          resolve({
            status: res.statusCode ?? 0,
            headers,
            body: Buffer.concat(body),
          });
        });
      }
    );
    req.on("error", reject);
    req.setTimeout(2_000, () =>
      req.destroy(new Error("Isolated retirement response timed out"))
    );
    for (const chunk of chunks) req.write(chunk);
    if (!leaveBodyOpen) req.end();
  });
}

describe("retired replace-9to5 source wiring", () => {
  it("removes the public document instead of keeping an active imported page", () => {
    expect(
      existsSync(path.join(root, "client/public/replace-9to5/index.html"))
    ).toBe(false);
    expect(existsSync(path.join(root, "client/public/replace-9to5.html"))).toBe(
      false
    );
    // The historical fixture and shared media deliberately need not be deleted.
  });

  // Source tests can run before a build. Opt in after a fresh build, rather than
  // mistakenly inspecting a stale dist from before the approved deletion.
  it.skipIf(process.env.VERIFY_RETIRED_PAGE_DIST !== "1")(
    "excludes the removed document from freshly built dist/public",
    () => {
      expect(existsSync(path.join(root, "dist/public/index.html"))).toBe(true);
      expect(
        existsSync(path.join(root, "dist/public/replace-9to5/index.html"))
      ).toBe(false);
      expect(existsSync(path.join(root, "dist/public/replace-9to5.html"))).toBe(
        false
      );
    }
  );

  it("removes the React redirect component, routes, and overlay exclusion while preserving the webinar", () => {
    const app = read("client/src/App.tsx");
    expect(app).not.toContain("FranchiseTopPicksStandaloneRedirect");
    expect(app).not.toContain("/replace-9to5");
    expect(app).toContain("function MenopauseWebinarStandaloneRedirect()");
    expect(app).toContain(
      '<Route path="/menopause-webinar" component={MenopauseWebinarStandaloneRedirect} />'
    );
    // Later owner-approved cleanup removes the duplicate slash page entry.
    expect(app).not.toContain(
      '<Route path="/menopause-webinar/" component={MenopauseWebinarStandaloneRedirect} />'
    );
    expect(app).toContain(
      'if (location === "/menopause-webinar" || location === "/menopause-webinar/") return null;'
    );
  });

  it("mounts retirement before parsers, crawler, and SPA fallthrough", () => {
    const core = read("server/_core/index.ts");
    const mount = "  registerRetiredFranchiseTopPicksRoutes(app);";
    expect(core).toContain(
      'import { registerRetiredFranchiseTopPicksRoutes } from "../franchiseTopPicksRoutes";'
    );
    expect(core.split(mount)).toHaveLength(2);
    expect(core).not.toMatch(
      /\bregisterFranchiseTopPicksRoutes\b|\bregisterFranchiseTopPicksRegistration\b|\bfranchiseTopPicksRegistration\b/
    );
    const retirementPosition = core.indexOf(mount);
    for (const later of [
      "  registerMenopauseWebinarRoutes(app);",
      '  app.use(express.json({ limit: "50mb" }));',
      '  app.use(express.urlencoded({ limit: "50mb", extended: true }));',
      "  app.use(crawlerMiddleware)",
      "await setupVite(app, server)",
      "serveStatic(app)",
    ])
      expect(core.indexOf(later), later).toBeGreaterThan(retirementPosition);
  });

  it("does not import or mount the retained legacy registration implementation", () => {
    const routes = read("server/franchiseTopPicksRoutes.ts");
    expect(routes).not.toMatch(
      /\bfranchiseTopPicksRegistration\b|\bregisterFranchiseTopPicksRegistration\b|\bcreateFranchiseTopPicksRegistrationHandler\b/
    );
    expect(routes).not.toMatch(
      /\bfetch\s*\(|process\.env|JSON\.parse|express\.(?:json|urlencoded)\s*\(|sendFile\s*\(|redirect\s*\(/
    );
    expect(
      existsSync(path.join(root, "server/franchiseTopPicksRegistration.ts"))
    ).toBe(true);
    expect(
      existsSync(
        path.join(root, "server/franchiseTopPicksRegistration.test.ts")
      )
    ).toBe(true);
    expect(
      existsSync(path.join(root, "server/menopauseWebinarRegistration.test.ts"))
    ).toBe(true);
  });
});

describe("isolated retired-page HTTP routing", () => {
  let server: Server;
  let origin: string;
  const downstreamParser = vi.fn();

  beforeAll(async () => {
    vi.stubGlobal("fetch", providerFetch);
    const app = express();
    app.get("/existing-protected", (_req, res) =>
      res.status(202).send("untouched")
    );
    registerRetiredFranchiseTopPicksRoutes(app);
    // Use the actual neighboring route, not a stand-in response.
    registerMenopauseWebinarRoutes(app, webinarPath);
    app.use((_req, _res, next) => {
      downstreamParser();
      next();
    });
    app.use(express.json({ limit: "1kb" }));
    app.use((_req, res) => res.status(404).send("fallthrough"));
    server = createServer(app);
    await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
    origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });

  afterEach(() => {
    expect(providerFetch).not.toHaveBeenCalled();
    providerFetch.mockClear();
    downstreamParser.mockClear();
  });

  afterAll(async () => {
    vi.unstubAllGlobals();
    if (server) {
      await new Promise<void>((resolve, reject) => {
        server.close(error => (error ? reject(error) : resolve()));
        server.closeAllConnections();
      });
    }
  });

  describe.each(["GET", "HEAD", "POST"])("%s removed page aliases", method => {
    it.each(pageRoutes)(
      "returns 410 without redirect or old content at %s",
      async route => {
        const res = await nativeFetch(origin + route, {
          method,
          redirect: "manual",
        });
        expect(res.status).toBe(410);
        expect(res.redirected).toBe(false);
        expectRetirementHeaders(res.headers);
        expect(res.headers.get("content-type")).toMatch(/^text\/plain\b/);
        const body = await res.text();
        expect(body).toBe(method === "HEAD" ? "" : pageMessage);
        expectNoOldPageContent(body);
        expect(downstreamParser).not.toHaveBeenCalled();
      }
    );
  });

  describe.each([
    "GET",
    "HEAD",
    "POST",
    "PUT",
    "PATCH",
    "DELETE",
    "OPTIONS",
    "TRACE",
    "PROPFIND",
  ])("%s retired registration endpoint", method => {
    it.each(endpointRoutes)(
      "returns the same local 410 at %s without provider calls",
      async route => {
        const res = await requestLocal(origin, route, method);
        expect(res.status).toBe(410);
        expectRetirementHeaders(res.headers);
        expect(res.headers.get("content-type")).toMatch(/^application\/json\b/);
        if (method === "HEAD") expect(res.body.length).toBe(0);
        else
          expect(JSON.parse(res.body.toString("utf8"))).toEqual(
            registrationMessage
          );
        expect(downstreamParser).not.toHaveBeenCalled();
      }
    );
  });

  it.each([
    {
      label: "otherwise valid JSON",
      chunks: [
        '{"name":"Taylor Example","email":"taylor@example.test","phone":"2025550123","sms":false,"source":"/replace-9to5"}',
      ],
    },
    {
      label: "invalid JSON streamed in chunks",
      chunks: ['{"name":', "not-json}"],
    },
    {
      label: "oversized JSON streamed in chunks",
      chunks: ['{"padding":"', "x".repeat(32_768), "x".repeat(32_768), '"}'],
    },
  ])(
    "retires $label before body parsing or provider dispatch",
    async ({ chunks }) => {
      const res = await requestLocal(origin, endpointRoutes[0], "POST", chunks);
      expect(res.status).toBe(410);
      expectRetirementHeaders(res.headers);
      expect(JSON.parse(res.body.toString("utf8"))).toEqual(
        registrationMessage
      );
      expect(downstreamParser).not.toHaveBeenCalled();
    }
  );

  it("responds before a chunked JSON body is complete without consuming or validating it", async () => {
    const res = await requestLocal(
      origin,
      endpointRoutes[0],
      "POST",
      ['{"unfinished":'],
      true
    );
    expect(res.status).toBe(410);
    expectRetirementHeaders(res.headers);
    expect(JSON.parse(res.body.toString("utf8"))).toEqual(registrationMessage);
    expect(downstreamParser).not.toHaveBeenCalled();
  });

  it.each([
    "/replace-9to5-extra",
    "/replace-9to5/nested",
    "/replace-9to5/index.html/nested",
    "/replace-9to5//",
    "/Replace-9to5",
    "/replace%2d9to5",
    "/api/franchise-top-picks/register-extra",
    "/api/franchise-top-picks/register/nested",
    "/api/franchise-top-picks/register//",
    "/api/franchise-top-picks/other",
    "/api/Franchise-top-picks/register",
    "/api/register",
    "/api/menopause-webinar/other",
    "/menopause-webinar-extra",
    "/intake/",
    "/masterclass3",
    "/Tirzepatide-LP",
  ])("does not intercept unrelated or neighboring path %s", async route => {
    const res = await nativeFetch(origin + route, { redirect: "manual" });
    expect(res.status).toBe(404);
    expect(await res.text()).toBe("fallthrough");
    expect(res.headers.get("x-robots-tag")).toBeNull();
  });

  it("leaves an earlier existing endpoint unchanged", async () => {
    const res = await nativeFetch(origin + "/existing-protected");
    expect(res.status).toBe(202);
    expect(await res.text()).toBe("untouched");
  });

  it.each([
    "/menopause-webinar",
    "/menopause-webinar/",
    "/menopause-webinar" + rawQuery,
  ])(
    "still serves the actual neighboring webinar byte-for-byte at %s",
    async route => {
      let res = await nativeFetch(origin + route, { redirect: "manual" });
      if (route === "/menopause-webinar/") {
        expect(res.status).toBe(308);
        expect(res.headers.get("location")).toBe("/menopause-webinar");
        res = await nativeFetch(origin + res.headers.get("location"), { redirect: "manual" });
      }
      expect(res.status).toBe(200);
      expect(res.headers.get("content-type")).toMatch(/^text\/html\b/);
      expect(res.headers.get("cache-control")).toBe("no-store");
      expect(Buffer.from(await res.arrayBuffer())).toEqual(webinarBytes);
      expect(downstreamParser).not.toHaveBeenCalled();
    }
  );
});
