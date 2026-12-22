import { afterEach, describe, expect, it, vi } from "vitest";
import express from "express";
import { createServer } from "node:http";
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { registerRedesignGlp1Routes } from "./redesignGlp1Routes";
import { REDESIGN_MEDICAL_HEARTBEAT_PATH } from "./redesignGlp1MedicalHeartbeat";

async function withRoutes(enabled: boolean, run: (origin: string) => Promise<void>) {
  const directory = mkdtempSync(path.join(tmpdir(), "mmd-medical-routes-"));
  const root = path.join(directory, "standalone/website");
  mkdirSync(root, { recursive: true });
  mkdirSync(path.join(directory, "components"));
  copyFileSync(path.resolve("client/src/redesign/components/glp1-intake-session.js"), path.join(directory, "components/glp1-intake-session.js"));
  const app = express();
  registerRedesignGlp1Routes(app, root, enabled);
  const server = createServer(app);
  try {
    await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
    const address = server.address();
    if (!address || typeof address === "string") throw new Error("Missing test listener");
    await run(`http://127.0.0.1:${address.port}`);
  } finally {
    server.closeAllConnections();
    await new Promise<void>(resolve => server.close(() => resolve()));
    rmSync(directory, { recursive: true, force: true });
  }
}

afterEach(() => vi.unstubAllEnvs());

describe("isolated medical route integration", () => {
  it("mounts the callback but denies inactive operation before storage or identity calls", async () => {
    vi.stubEnv("REDESIGN_MEDICAL_REMINDER_SWEEP_ENABLED", "0");
    await withRoutes(true, async origin => {
      const response = await fetch(origin + REDESIGN_MEDICAL_HEARTBEAT_PATH, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ taskUid: "untrusted-body-is-ignored" }),
      });
      expect(response.status).toBe(503);
      expect(await response.json()).toEqual({ error: "Schedule unavailable" });
      expect(response.headers.get("cache-control")).toBe("no-store, private");
    });
  });

  it("does not mount either callback or medical asset when redesign is disabled", async () => {
    await withRoutes(false, async origin => {
      expect((await fetch(origin + REDESIGN_MEDICAL_HEARTBEAT_PATH, { method: "POST" })).status).toBe(404);
      expect((await fetch(origin + "/redesign/_intake-assets/glp1-intake-session.js")).status).toBe(404);
    });
  });

  it("serves the exact new session utility privately and rejects asset writes", async () => {
    await withRoutes(true, async origin => {
      const asset = origin + "/redesign/_intake-assets/glp1-intake-session.js";
      const response = await fetch(asset);
      expect(response.status).toBe(200);
      expect(await response.text()).toBe(readFileSync("client/src/redesign/components/glp1-intake-session.js", "utf8"));
      expect(response.headers.get("cache-control")).toBe("no-store, private");
      expect((await fetch(asset, { method: "POST" })).status).toBe(405);
    });
  });
});
