import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { readFileSync, existsSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { beforePayPalManualRetry, isPayPalManualRetryPath } from "./fixtures/paypalManualRetryDelta";
import { homepageApplePaySource, homepageApplePayBytes } from "./fixtures/homepageApplePayDelta";
const fixture = JSON.parse(readFileSync(new URL("./fixtures/paypalManualRetryDelta.json", import.meta.url), "utf8"));
const hash = (value: string | Buffer) => createHash("sha256").update(value).digest("hex");
const old = (path: string) => execFileSync("git", ["show", `${fixture.checkpoint}:${path}`], { maxBuffer: 4 * 1024 * 1024 });
describe("exact approved admin PayPal manual-retry scope", () => {
  it.each(Object.keys(fixture.assets))("reconstructs %s completely and rejects unknown bytes", path => {
    const source = homepageApplePaySource(path, readFileSync(path, "utf8")), restored = beforePayPalManualRetry(path, source);
    expect(hash(source)).toBe(fixture.assets[path].afterSHA256);
    expect(Buffer.from(restored)).toEqual(old(path));
    expect(beforePayPalManualRetry(path, restored)).toBe(restored);
    expect(() => beforePayPalManualRetry(path, source + " ")).toThrow("Unrecognized");
  });
  it("refuses unrelated inverse paths", () => expect(() => beforePayPalManualRetry("client/src/pages/Home.tsx", "anything")).toThrow("Unrecognized"));
  it("preserves every other tracked file and all 101 uploaded originals", () => {
    const tree = execFileSync("git", ["ls-tree", "-r", "-z", fixture.checkpoint], { maxBuffer: 4 * 1024 * 1024 }).toString().split("\0").filter(Boolean);
    let protectedFiles = 0, originals = 0;
    for (const entry of tree) {
      const tab = entry.indexOf("\t"), [mode, type, expected] = entry.slice(0, tab).split(" "), path = entry.slice(tab + 1);
      if (type !== "blob" || mode === "120000" || path === "todo.md" || isPayPalManualRetryPath(path)) continue;
      expect(existsSync(path), path).toBe(true);
      const bytes = homepageApplePayBytes(path, readFileSync(path));
      expect(createHash("sha1").update(`blob ${bytes.length}\0`).update(bytes).digest("hex"), path).toBe(expected);
      protectedFiles++;
      if (path.startsWith("client/src/redesign/standalone/website/")) originals++;
    }
    expect(protectedFiles).toBeGreaterThan(1250); expect(originals).toBe(101);
  });
  it("preserves the whole previous append-only ledger", () => { const prefix = old("todo.md"); expect(readFileSync("todo.md").subarray(0, prefix.length)).toEqual(prefix); });
  it.each(["drizzle/schema.ts", "server/db.ts", "server/scheduledPaymentState.ts", "server/scheduledPaymentOperations.ts", "server/scheduledChargeHandler.ts", "server/paypalPaymentWebhook.ts", "client/public/tirzepatide-lp.html", "server/redesignGlp1Payment.ts", "server/redesignGlp1MedicalHeartbeat.ts"])("does not change protected %s", path => expect(homepageApplePayBytes(path, readFileSync(path))).toEqual(old(path)));
});
