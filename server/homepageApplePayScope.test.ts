import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { beforeHomepageApplePay, isHomepageApplePayPath } from "./fixtures/homepageApplePayDelta";

const fixture = JSON.parse(readFileSync(new URL("./fixtures/homepageApplePayDelta.json", import.meta.url), "utf8"));
const hash = (source: string | Buffer) => createHash("sha256").update(source).digest("hex");
const old = (path: string) => execFileSync("git", ["show", `${fixture.checkpoint}:${path}`], { maxBuffer: 8 * 1024 * 1024 });

describe("exact homepage Apple Pay approved scope", () => {
  it.each(Object.keys(fixture.assets))("reconstructs the full prior %s and rejects unknown edits", path => {
    const source = readFileSync(path, "utf8");
    expect(hash(source)).toBe(fixture.assets[path].afterSHA256);
    const restored = beforeHomepageApplePay(path, source);
    expect(Buffer.from(restored)).toEqual(old(path));
    expect(beforeHomepageApplePay(path, restored)).toBe(restored);
    expect(() => beforeHomepageApplePay(path, source + " ")).toThrow("Unrecognized");
  });
  it("refuses arbitrary inverse paths", () => {
    expect(() => beforeHomepageApplePay("client/src/pages/Masterclass4.tsx", "anything")).toThrow("Unrecognized");
  });
  it("preserves every other prior tracked file and all 101 uploaded originals", () => {
    const tree = execFileSync("git", ["ls-tree", "-r", "-z", fixture.checkpoint], { maxBuffer: 8 * 1024 * 1024 }).toString().split("\0").filter(Boolean);
    let count = 0, originals = 0;
    for (const entry of tree) {
      const tab = entry.indexOf("\t"), [mode, type, expected] = entry.slice(0, tab).split(" "), path = entry.slice(tab + 1);
      if (type !== "blob" || mode === "120000" || path === "todo.md" || isHomepageApplePayPath(path)) continue;
      expect(existsSync(path), path).toBe(true);
      const bytes = readFileSync(path);
      expect(createHash("sha1").update(`blob ${bytes.length}\0`).update(bytes).digest("hex"), path).toBe(expected);
      count++;
      if (path.startsWith("client/src/redesign/standalone/website/")) originals++;
    }
    expect(count).toBeGreaterThan(1250);
    expect(originals).toBe(101);
  });
  it("preserves the entire previous append-only ledger", () => {
    const prefix = old("todo.md");
    expect(readFileSync("todo.md").subarray(0, prefix.length)).toEqual(prefix);
  });
  it.each([
    "server/paypalBalanceProof.ts", "server/paypalBalanceCollector.ts", "server/db.ts", "drizzle/schema.ts",
    "server/scheduledPaymentState.ts", "server/scheduledPaymentOperations.ts", "server/scheduledChargeHandler.ts",
    "client/src/pages/HomeHrt3.tsx", "client/src/pages/Masterclass3.tsx", "client/src/pages/Masterclass4.tsx",
    "client/src/pages/ThankYou.tsx", "client/src/pages/CareTeamBooking.tsx", "client/public/tirzepatide-lp.html",
    "client/src/redesign/standalone/glp1-intake.html", "client/public/.well-known/apple-developer-merchantid-domain-association",
  ])("does not change protected %s", path => expect(readFileSync(path)).toEqual(old(path)));
  it("changes only the association response MIME in server startup", () => {
    const path = "server/_core/index.ts", source = readFileSync(path, "utf8");
    expect(source.replace('res.type("application/octet-stream");', 'res.type("text/plain");')).toBe(old(path).toString("utf8"));
  });
});
