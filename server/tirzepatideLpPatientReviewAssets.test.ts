import express from "express";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { request as httpRequest, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import config from "../client/public/assets/tirzepatide-lp-patient-reviews-config.json";

const { signed } = vi.hoisted(() => ({ signed: vi.fn<(key: string) => Promise<string>>() }));
vi.mock("./storage", () => ({ storageGetSignedUrl: signed }));
const upstream = vi.fn<typeof fetch>();
const servers: Server[] = [];
const photos = config.reviews.flatMap(review => [review.before, review.after]);
const webp = Buffer.from("524946460400000057454250", "hex");

beforeEach(() => {
  vi.resetModules(); signed.mockReset(); upstream.mockReset();
  signed.mockImplementation(async key => "https://public-review-assets.invalid/" + key);
  upstream.mockResolvedValue(new Response(new Uint8Array(webp), { headers: { "Content-Type": "image/webp" } }));
  vi.stubGlobal("fetch", upstream);
});
afterEach(async () => {
  await Promise.all(servers.splice(0).map(server => new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()))));
  vi.unstubAllGlobals();
});
async function route() {
  const { registerIntakeMedicationImageAssets } = await import("./intakeMedicationImageAssets");
  const app = express(); registerIntakeMedicationImageAssets(app);
  const server = app.listen(0, "127.0.0.1"); servers.push(server);
  await new Promise<void>(resolve => server.once("listening", resolve));
  return "http://127.0.0.1:" + (server.address() as AddressInfo).port;
}
function get(base: string, path: string, method = "GET") {
  return new Promise<{ status: number; headers: Record<string, unknown>; bytes: Buffer }>((resolve, reject) => {
    const request = httpRequest(base + path, { method, agent: false }, response => {
      const chunks: Buffer[] = []; response.on("data", chunk => chunks.push(Buffer.from(chunk)));
      response.on("end", () => resolve({ status: response.statusCode!, headers: response.headers, bytes: Buffer.concat(chunks) }));
    });
    request.on("error", reject); request.end();
  });
}

describe("Tirzepatide patient reviews: same-origin public photograph delivery", () => {
  it("derives exactly four frozen distinct public keys from the single reviews config", async () => {
    const { TIRZEPATIDE_PATIENT_REVIEW_IMAGE_KEYS, INTAKE_SELECTION_IMAGE_KEYS, INTAKE_MEDICATION_IMAGE_SOURCES } = await import("./intakeMedicationImageAssets");
    expect(TIRZEPATIDE_PATIENT_REVIEW_IMAGE_KEYS).toEqual(Object.fromEntries(photos.map(photo => [photo.src.split("/").at(-1), photo.managedKey])));
    expect(Object.keys(TIRZEPATIDE_PATIENT_REVIEW_IMAGE_KEYS)).toHaveLength(4);
    expect(Object.isFrozen(TIRZEPATIDE_PATIENT_REVIEW_IMAGE_KEYS)).toBe(true);
    expect(Object.keys(INTAKE_SELECTION_IMAGE_KEYS)).toHaveLength(7);
    expect(Object.keys(INTAKE_MEDICATION_IMAGE_SOURCES)).toHaveLength(7);
    for (const photo of photos) {
      expect(photo.src).toMatch(/^\/api\/intake\/assets\/tirz-patient-[a-z0-9_-]+\.webp$/);
      expect(photo.managedKey).toBe("public/" + photo.src.split("/").at(-1));
      expect(photo.width * 5).toBe(photo.height * 4);
      expect(INTAKE_SELECTION_IMAGE_KEYS).not.toHaveProperty(photo.src.split("/").at(-1)!);
      expect(INTAKE_MEDICATION_IMAGE_SOURCES).not.toHaveProperty(photo.src.split("/").at(-1)!);
    }
    expect(upstream).not.toHaveBeenCalled(); expect(signed).not.toHaveBeenCalled();
  });

  it.each(photos)("serves $src as image bytes without a browser redirect and caches GET/HEAD", async photo => {
    const base = await route(); const response = await get(base, photo.src);
    expect(response.status).toBe(200); expect(response.bytes).toEqual(webp);
    expect(response.headers["content-type"]).toBe("image/webp");
    expect(response.headers["x-content-type-options"]).toBe("nosniff");
    expect(response.headers["cache-control"]).toBe("public, max-age=86400");
    expect(response.headers.location).toBeUndefined();
    const head = await get(base, photo.src, "HEAD"); expect(head.status).toBe(200); expect(head.bytes.length).toBe(0);
    expect(signed).toHaveBeenCalledTimes(1); expect(signed).toHaveBeenCalledWith(photo.managedKey); expect(upstream).toHaveBeenCalledTimes(1);
  });

  it.each(["private-patient-upload.webp", "tirz-patient-arbitrary.webp", "tirz-patient-maryam-before.webp", "tirz-patient-maryam-before-5ef048cf_06e11292.webp", "tirz-patient-maryam-after-bf91d4e4_affac90d.webp", "__proto__", "constructor"])("rejects unknown or removed key %s without contacting storage", async name => {
    const base = await route(); const response = await get(base, "/api/intake/assets/" + name);
    expect(response.status).toBe(404); expect(response.headers["cache-control"]).toBe("no-store");
    expect(signed).not.toHaveBeenCalled(); expect(upstream).not.toHaveBeenCalled();
  });

  it("fails honestly and permits a later retry when upstream bytes are unavailable", async () => {
    upstream.mockRejectedValueOnce(new Error("offline")); const base = await route();
    const response = await get(base, photos[0].src); expect(response.status).toBe(503); expect(response.headers["retry-after"]).toBe("30");
    expect(response.headers.location).toBeUndefined(); expect(response.headers["cache-control"]).toBe("no-store");
    expect((await get(base, photos[0].src)).status).toBe(200); expect(upstream).toHaveBeenCalledTimes(2);
  });

  it("pins the original shared-handler bytes except the four exact review-key adaptations", () => {
    const source = readFileSync(new URL("./intakeMedicationImageAssets.ts", import.meta.url), "utf8");
    const fixture = JSON.parse(readFileSync(new URL("./fixtures/tirzepatideLpPatientReviewsDelta.json", import.meta.url), "utf8"));
    const delta = fixture.publicImageHandler; const hash = (s: string) => createHash("sha256").update(s).digest("hex");
    expect(hash(source)).toBe(delta.afterSHA256); let original = source;
    for (const patch of [...delta.patches].reverse()) {
      expect(original.split(patch.after)).toHaveLength(2); original = original.replace(patch.after, patch.before);
    }
    expect(hash(original)).toBe(delta.beforeSHA256);
    expect(original).not.toContain("TIRZEPATIDE_PATIENT_REVIEW_IMAGE_KEYS");
    expect(delta.patches).toHaveLength(4);
  });
});
