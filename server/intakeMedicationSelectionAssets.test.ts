import express from "express";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { request as httpRequest, type IncomingHttpHeaders, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Never import the real storage implementation or use a real provider URL.
const { signedUrlLookup } = vi.hoisted(() => ({
  signedUrlLookup: vi.fn<(key: string) => Promise<string>>(),
}));
vi.mock("./storage", () => ({ storageGetSignedUrl: signedUrlLookup }));

const expectedSelectionKeys: Readonly<Record<string, string>> = {
  "intake-selection-compounded-semaglutide_b2e302b5.webp": "public/intake-selection-compounded-semaglutide_b2e302b5.webp",
  "intake-selection-compounded-tirzepatide_befe39c4.webp": "public/intake-selection-compounded-tirzepatide_befe39c4.webp",
  "intake-selection-compounded-liraglutide_fdef8ab4.webp": "public/intake-selection-compounded-liraglutide_fdef8ab4.webp",
  "intake-selection-wegovy-direct-novocare_80242592.webp": "public/intake-selection-wegovy-direct-novocare_80242592.webp",
  "intake-selection-wegovy-pill-direct-novocare_6997ff70.webp": "public/intake-selection-wegovy-pill-direct-novocare_6997ff70.webp",
  "intake-selection-zepbound-kwikpen-direct-lillydirect_3ef6b999.webp": "public/intake-selection-zepbound-kwikpen-direct-lillydirect_3ef6b999.webp",
  "intake-selection-foundayo-pill-direct-lillydirect_3371978c.webp": "public/intake-selection-foundayo-pill-direct-lillydirect_3371978c.webp",
};
const selectionFilenames = Object.keys(expectedSelectionKeys);
const firstSelectionFilename = selectionFilenames[0];
const root = resolve(import.meta.dirname, "..");
// Portable header-sniff fixture only, not medication artwork. Full asset bytes
// and image decoding are checked separately over actual preview/browser HTTP.
const webpFixture = Buffer.from([0x52, 0x49, 0x46, 0x46, 4, 0, 0, 0, 0x57, 0x45, 0x42, 0x50]);
const png = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10, 42]);
const jpeg = Buffer.from([0xff, 0xd8, 0xff, 42]);
const upstream = vi.fn<typeof fetch>();
const servers: Server[] = [];

function signedUrl(key: string): string {
  return `https://intake-assets.invalid/${key}?offline-test=1`;
}

function imageResponse(bytes: Buffer = webpFixture, contentType = "image/webp", status = 200): Response {
  return new Response(new Uint8Array(bytes), { status, headers: { "content-type": contentType } });
}

function sizedWebp(size: number): Buffer {
  const bytes = Buffer.alloc(size);
  webpFixture.copy(bytes, 0, 0, Math.min(size, 12));
  return bytes;
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>(complete => { resolve = complete; });
  return { promise, resolve };
}

beforeEach(() => {
  vi.resetModules(); // The route's module-local byte/in-flight cache starts fresh for each test.
  signedUrlLookup.mockReset();
  signedUrlLookup.mockImplementation(async key => signedUrl(key));
  upstream.mockReset();
  upstream.mockRejectedValue(new Error("Unexpected upstream fetch in offline test"));
  vi.stubGlobal("fetch", upstream);
});

afterEach(async () => {
  await Promise.all(servers.splice(0).map(server => new Promise<void>((complete, reject) => {
    server.close(error => error ? reject(error) : complete());
  })));
  vi.unstubAllGlobals();
});

async function route(): Promise<string> {
  const { registerIntakeMedicationImageAssets } = await import("./intakeMedicationImageAssets");
  const app = express();
  registerIntakeMedicationImageAssets(app);
  const server = app.listen(0, "127.0.0.1");
  servers.push(server);
  await new Promise<void>((complete, reject) => {
    server.once("listening", complete);
    server.once("error", reject);
  });
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
}

type AssetResponse = { status: number; headers: IncomingHttpHeaders; bytes: Buffer };

function request(base: string, filename: string, method = "GET"): Promise<AssetResponse> {
  // Only loopback HTTP is used here; global fetch is reserved exclusively for the mocked upstream.
  const url = new URL(`/api/intake/assets/${encodeURIComponent(filename)}`, base);
  if (url.hostname !== "127.0.0.1") throw new Error("Only localhost requests are allowed");
  return new Promise((complete, reject) => {
    const req = httpRequest(url, { method, agent: false }, res => {
      const chunks: Buffer[] = [];
      res.on("data", chunk => chunks.push(Buffer.from(chunk)));
      res.on("error", reject);
      res.on("end", () => complete({ status: res.statusCode!, headers: res.headers, bytes: Buffer.concat(chunks) }));
    });
    req.setTimeout(3_000, () => req.destroy(new Error("Local asset request timed out")));
    req.on("error", reject);
    req.end();
  });
}

function expectSuccess(response: AssetResponse, bytes: Buffer, mimeType = "image/webp"): void {
  expect(response.status).toBe(200);
  expect(response.headers["content-type"]).toBe(mimeType);
  expect(response.headers["cache-control"]).toBe("public, max-age=86400");
  expect(response.headers["x-content-type-options"]).toBe("nosniff");
  expect(response.headers["retry-after"]).toBeUndefined();
  expect(response.bytes.equals(bytes)).toBe(true);
}

function expectUnavailable(response: AssetResponse): void {
  expect(response.status).toBe(503);
  expect(response.headers["cache-control"]).toBe("no-store");
  expect(response.headers["retry-after"]).toBe("30");
  expect(response.bytes).toHaveLength(0);
}

describe("offline public intake selection image delivery", () => {
  it("exports exactly seven frozen managed keys matching the asset metadata", async () => {
    const { INTAKE_SELECTION_IMAGE_KEYS } = await import("./intakeMedicationImageAssets");
    const fixture = JSON.parse(readFileSync(resolve(root, "server/fixtures/intakeMedicationCompactUi.json"), "utf8")) as {
      managedImages: Record<string, string>;
    };
    const metadata = Object.values(fixture.managedImages);
    const metadataKeys = Object.fromEntries(metadata.map(path => {
      const key = path.replace(/^\/manus-storage\//, "");
      return [key.split("/").at(-1)!, key];
    }));

    expect(metadata).toHaveLength(7);
    expect(INTAKE_SELECTION_IMAGE_KEYS).toEqual(expectedSelectionKeys);
    expect(INTAKE_SELECTION_IMAGE_KEYS).toEqual(metadataKeys);
    expect(Object.keys(INTAKE_SELECTION_IMAGE_KEYS)).toHaveLength(7);
    expect(Object.isFrozen(INTAKE_SELECTION_IMAGE_KEYS)).toBe(true);
    expect(Reflect.set(INTAKE_SELECTION_IMAGE_KEYS, "arbitrary.webp", "private/arbitrary.webp")).toBe(false);
    expect(Reflect.set(INTAKE_SELECTION_IMAGE_KEYS, firstSelectionFilename, "private/changed.webp")).toBe(false);
    expect(INTAKE_SELECTION_IMAGE_KEYS).toEqual(expectedSelectionKeys);
    expect(signedUrlLookup).not.toHaveBeenCalled();
    expect(upstream).not.toHaveBeenCalled();
  });

  it("preserves the exact seven legacy mappings from baseline 8a29256b", async () => {
    const baseline = execFileSync("git", ["show", "8a29256b:server/intakeMedicationImageAssets.ts"], {
      cwd: root, encoding: "utf8",
    });
    const baselineBlock = baseline.match(/export const INTAKE_MEDICATION_IMAGE_SOURCES[^=]*=\s*\{([\s\S]*?)\n\};/)?.[1];
    expect(baselineBlock).toBeDefined();
    const baselineSources = Object.fromEntries(Array.from(
      baselineBlock!.matchAll(/"([^"]+)":\s*"([^"]+)"/g), match => [match[1], match[2]],
    ));
    const { INTAKE_MEDICATION_IMAGE_SOURCES } = await import("./intakeMedicationImageAssets");
    expect(Object.keys(baselineSources)).toHaveLength(7);
    expect(INTAKE_MEDICATION_IMAGE_SOURCES).toEqual(baselineSources);
    expect(Object.keys(INTAKE_MEDICATION_IMAGE_SOURCES)).toEqual(Object.keys(baselineSources));
    expect(signedUrlLookup).not.toHaveBeenCalled();
    expect(upstream).not.toHaveBeenCalled();
  });

  it("uses the portable header-sniff fixture with the pinned RIFF/WEBP bytes", () => {
    expect(webpFixture.length).toBe(12);
    expect(webpFixture.subarray(0, 4).toString("ascii")).toBe("RIFF");
    expect(webpFixture.subarray(8, 12).toString("ascii")).toBe("WEBP");
    expect(createHash("sha256").update(webpFixture).digest("hex"))
      .toBe("3fe79651a92ea3850c3fc3dd9519a67c7f70b598fa238a3fd92042f6446e6452");
  });

  it.each(selectionFilenames)("serves %s through its fixed signed key and reuses success bytes for GET/HEAD", async filename => {
    // Byte sniffing, not the upstream image subtype or filename, chooses the public MIME type.
    upstream.mockResolvedValue(imageResponse(webpFixture, "image/jpeg"));
    const base = await route();
    expectSuccess(await request(base, filename), webpFixture);
    expectSuccess(await request(base, filename), webpFixture);
    const head = await request(base, filename, "HEAD");
    expectSuccess(head, Buffer.alloc(0));
    expect(head.headers["content-length"]).toBe(String(webpFixture.length));
    expect(signedUrlLookup).toHaveBeenCalledTimes(1);
    expect(signedUrlLookup).toHaveBeenCalledWith(expectedSelectionKeys[filename]);
    expect(upstream).toHaveBeenCalledTimes(1);
    expect(upstream.mock.calls[0][0]).toBe(signedUrl(expectedSelectionKeys[filename]));
    expect(upstream.mock.calls[0][1]?.signal).toBeInstanceOf(AbortSignal);
  });

  it("supports a cold HEAD and reuses its fetched bytes for a later GET", async () => {
    upstream.mockResolvedValue(imageResponse());
    const base = await route();
    expectSuccess(await request(base, firstSelectionFilename, "HEAD"), Buffer.alloc(0));
    expectSuccess(await request(base, firstSelectionFilename), webpFixture);
    expect(signedUrlLookup).toHaveBeenCalledTimes(1);
    expect(upstream).toHaveBeenCalledTimes(1);
  });

  it("fetches all seven unchanged legacy sources directly and preserves PNG/JPEG sniffing", async () => {
    const { INTAKE_MEDICATION_IMAGE_SOURCES } = await import("./intakeMedicationImageAssets");
    const legacyEntries = Object.entries(INTAKE_MEDICATION_IMAGE_SOURCES);
    upstream.mockImplementation(async input => {
      const index = legacyEntries.findIndex(([, source]) => source === String(input));
      if (index < 0) throw new Error("Unexpected legacy source");
      return imageResponse(index < 3 ? jpeg : png, "image/webp");
    });
    const base = await route();
    for (const [index, [filename, source]] of legacyEntries.entries()) {
      const bytes = index < 3 ? jpeg : png;
      const mime = index < 3 ? "image/jpeg" : "image/png";
      expectSuccess(await request(base, filename), bytes, mime);
      expectSuccess(await request(base, filename, "HEAD"), Buffer.alloc(0), mime);
      expect(upstream.mock.calls[index][0]).toBe(source);
      expect(upstream.mock.calls[index][1]?.signal).toBeInstanceOf(AbortSignal);
    }
    expect(upstream).toHaveBeenCalledTimes(7);
    expect(signedUrlLookup).not.toHaveBeenCalled();
  });

  it.each([
    "unknown.webp",
    "intake-selection-compounded-semaglutide.webp",
    "intake-selection-compounded-semaglutide_b2e302b5.webp.extra",
    "public/intake-selection-compounded-semaglutide_b2e302b5.webp",
    "/manus-storage/public/intake-selection-compounded-semaglutide_b2e302b5.webp",
    "private/patient-upload.webp",
    "../intake-selection-compounded-semaglutide_b2e302b5.webp",
    "constructor",
    "__proto__",
    "toString",
  ])("rejects non-allowlisted key %s without storage lookup or upstream fetch", async filename => {
    const base = await route();
    for (const method of ["GET", "HEAD"]) {
      const response = await request(base, filename, method);
      expect(response.status).toBe(404);
      expect(response.headers["cache-control"]).toBe("no-store");
      expect(response.headers["retry-after"]).toBeUndefined();
      expect(response.bytes).toHaveLength(0);
    }
    expect(signedUrlLookup).not.toHaveBeenCalled();
    expect(upstream).not.toHaveBeenCalled();
  });

  it.each([
    ["network failure", () => Promise.reject(new Error("Offline upstream failure"))],
    ["HTTP failure", async () => imageResponse(webpFixture, "image/webp", 502)],
    ["non-image content type", async () => imageResponse(webpFixture, "text/html")],
    ["missing content type", async () => new Response(new Uint8Array(webpFixture))],
    ["malformed image bytes", async () => imageResponse(Buffer.from("not an image"))],
    ["invalid PNG bytes", async () => imageResponse(Buffer.from("not-a-png"), "image/png")],
    ["invalid JPEG bytes", async () => imageResponse(Buffer.from([0xff, 0xd8, 0]), "image/jpeg")],
    ["WebP shorter than twelve bytes", async () => imageResponse(webpFixture.subarray(0, 11))],
    ["WEBP marker without RIFF", async () => imageResponse(Buffer.from("NOPE\x00\x00\x00\x00WEBP"))],
    ["RIFF header without WEBP", async () => imageResponse(Buffer.from("RIFF\x00\x00\x00\x00WAVE"))],
    ["RIFF marker at the wrong offset", async () => imageResponse(Buffer.concat([Buffer.from("!"), webpFixture]))],
    ["WEBP marker at the wrong offset", async () => imageResponse(Buffer.from("RIFF\x00\x00\x00WEBP\x00"))],
    ["high-bit corruption in RIFF bytes", async () => {
      const bytes = Buffer.from(webpFixture);
      bytes[0] |= 0x80;
      return imageResponse(bytes);
    }],
    ["high-bit corruption in WEBP bytes", async () => {
      const bytes = Buffer.from(webpFixture);
      bytes[8] |= 0x80;
      return imageResponse(bytes);
    }],
    ["oversized WebP", async () => imageResponse(sizedWebp(2_000_001))],
    ["body read failure", async () => {
      const response = imageResponse();
      Object.defineProperty(response, "arrayBuffer", { value: async () => { throw new Error("Offline body failure"); } });
      return response;
    }],
  ] as const)("returns retry-safe 503 for %s, evicts the failure, and caches a successful retry", async (_label, failure) => {
    upstream.mockImplementationOnce(failure).mockResolvedValue(imageResponse());
    const base = await route();
    expectUnavailable(await request(base, firstSelectionFilename));
    expectSuccess(await request(base, firstSelectionFilename), webpFixture);
    expectSuccess(await request(base, firstSelectionFilename), webpFixture);
    expect(signedUrlLookup).toHaveBeenCalledTimes(2);
    expect(signedUrlLookup).toHaveBeenNthCalledWith(1, expectedSelectionKeys[firstSelectionFilename]);
    expect(signedUrlLookup).toHaveBeenNthCalledWith(2, expectedSelectionKeys[firstSelectionFilename]);
    expect(upstream).toHaveBeenCalledTimes(2);
  });

  it.each([12, 2_000_000])("accepts the specified WebP sniff/size boundary of %i bytes", async size => {
    const bytes = sizedWebp(size);
    upstream.mockResolvedValue(imageResponse(bytes));
    const base = await route();
    expectSuccess(await request(base, firstSelectionFilename), bytes);
    expect(signedUrlLookup).toHaveBeenCalledTimes(1);
    expect(upstream).toHaveBeenCalledTimes(1);
  });

  it("returns retry-safe 503 for signed lookup failure without fetching, then permits a retry", async () => {
    signedUrlLookup.mockRejectedValueOnce(new Error("Offline signed lookup failure"));
    upstream.mockResolvedValue(imageResponse());
    const base = await route();
    expectUnavailable(await request(base, firstSelectionFilename));
    expect(upstream).not.toHaveBeenCalled();
    expectSuccess(await request(base, firstSelectionFilename), webpFixture);
    expectSuccess(await request(base, firstSelectionFilename, "HEAD"), Buffer.alloc(0));
    expect(signedUrlLookup).toHaveBeenCalledTimes(2);
    expect(upstream).toHaveBeenCalledTimes(1);
  });

  it("shares an in-flight signed lookup across concurrent GET/HEAD requests", async () => {
    const lookup = deferred<string>();
    signedUrlLookup.mockImplementationOnce(() => lookup.promise);
    upstream.mockResolvedValue(imageResponse());
    const base = await route();
    const get = request(base, firstSelectionFilename);
    const head = request(base, firstSelectionFilename, "HEAD");
    try {
      await vi.waitFor(() => expect(signedUrlLookup).toHaveBeenCalledTimes(1));
      expect(upstream).not.toHaveBeenCalled();
    } finally {
      lookup.resolve(signedUrl(expectedSelectionKeys[firstSelectionFilename]));
    }
    const responses = await Promise.all([get, head]);
    expectSuccess(responses[0], webpFixture);
    expectSuccess(responses[1], Buffer.alloc(0));
    expectSuccess(await request(base, firstSelectionFilename), webpFixture);
    expect(signedUrlLookup).toHaveBeenCalledTimes(1);
    expect(upstream).toHaveBeenCalledTimes(1);
  });

  it("shares an in-flight upstream fetch across concurrent requests and retains success bytes", async () => {
    const fetchResult = deferred<Response>();
    upstream.mockImplementationOnce(() => fetchResult.promise);
    const base = await route();
    const requests = [request(base, firstSelectionFilename), request(base, firstSelectionFilename)];
    try {
      await vi.waitFor(() => expect(upstream).toHaveBeenCalledTimes(1));
    } finally {
      fetchResult.resolve(imageResponse());
    }
    for (const response of await Promise.all(requests)) expectSuccess(response, webpFixture);
    expectSuccess(await request(base, firstSelectionFilename), webpFixture);
    expect(signedUrlLookup).toHaveBeenCalledTimes(1);
    expect(upstream).toHaveBeenCalledTimes(1);
  });
});
