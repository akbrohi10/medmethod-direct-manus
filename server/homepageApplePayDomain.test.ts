import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { createServer } from "node:http";
import { resolve } from "node:path";
import { runInNewContext } from "node:vm";
import express from "express";
import { describe, expect, it } from "vitest";

const domainPath = "/.well-known/apple-developer-merchantid-domain-association";
const associationFile = resolve("client/public/.well-known/apple-developer-merchantid-domain-association");
const source = readFileSync("server/_core/index.ts", "utf8");
const route = source.match(/  app\.get\("\/\.well-known\/apple-developer-merchantid-domain-association",[\s\S]*?\n  \}\);/)?.[0];

async function withRealRoute(run: (url: string) => Promise<void>) {
  if (!route) throw new Error("Apple Pay association route missing");
  const app = express();
  runInNewContext(route, { app, applePayDomainAssociationFile: associationFile });
  const server = createServer(app);
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("Test listener unavailable");
  try { await run(`http://127.0.0.1:${address.port}${domainPath}`); }
  finally { await new Promise<void>((done, reject) => server.close(error => error ? reject(error) : done())); }
}

describe("homepage Apple Pay association response", () => {
  it("serves the actual unchanged bytes as a binary file with no redirect", async () => {
    await withRealRoute(async url => {
      const result = await fetch(url, { redirect: "manual" });
      expect(result.status).toBe(200);
      expect(result.headers.get("content-type")).toBe("application/octet-stream");
      expect(result.headers.get("cache-control")).toBe("no-store");
      expect(result.headers.get("location")).toBeNull();
      const bytes = Buffer.from(await result.arrayBuffer());
      expect(bytes).toEqual(readFileSync(associationFile));
      expect(createHash("sha256").update(bytes).digest("hex")).toBe("cdb19c18ab558f50994fb98413eaad9d495b552a2fdf07505e4fb4f5777e4969");
    });
  });
  it("HEAD preserves binary headers and exposes no body or redirect", async () => {
    await withRealRoute(async url => {
      const result = await fetch(url, { method: "HEAD", redirect: "manual" });
      expect(result.status).toBe(200);
      expect(result.headers.get("content-type")).toBe("application/octet-stream");
      expect(result.headers.get("location")).toBeNull();
      expect(await result.text()).toBe("");
    });
  });
});
