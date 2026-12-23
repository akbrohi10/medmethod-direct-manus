import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { beforeTirzepatideLpLiveMode } from "./fixtures/tirzepatideLpLiveModeDelta";
import { beforeRedesignGlp1Mode, isRedesignGlp1ModePath } from "./fixtures/redesignGlp1ModeDelta";
import { beforePayPalManualRetry, isPayPalManualRetryPath } from "./fixtures/paypalManualRetryDelta";
import { homepageApplePaySource, homepageApplePayBytes } from "./fixtures/homepageApplePayDelta";

const checkpoint = "98e15eac16ada4c474f35750bb4b379cbc8f7898";
const fixture = JSON.parse(readFileSync(new URL("./fixtures/tirzepatideLpLiveModeDelta.json", import.meta.url), "utf8"));
const changed = new Set([
  ...Object.keys(fixture.assets), "requirements.md", "architecture.md", "todo.md",
  "server/tirzepatideLpNetvalve.test.ts", "server/tirzepatideLpNetvalveTransport.test.ts",
  "server/tirzepatideLpNetvalveDiagnostics.test.ts", "server/tirzepatideLpRouter.test.ts",
  "server/tirzepatideLpPrivacy.test.ts", "server/fixtures/tirzepatideLpHeroDoctorRemovalDelta.ts",
  "server/fixtures/tirzepatideLpPaidMetaDelta.ts",
]);
const sha = (value: string | Buffer) => createHash("sha256").update(value).digest("hex");

describe("exact normal-LP mode-change scope", () => {
  it.each(Object.keys(fixture.assets))("reconstructs the entire previous %s without normalizing unrelated bytes", path => {
    const current = homepageApplePaySource(path, readFileSync(path, "utf8")), source = isRedesignGlp1ModePath(path) ? beforeRedesignGlp1Mode(path, current) : current;
    expect(sha(source)).toBe(fixture.assets[path].afterSHA256);
    const restored = beforeTirzepatideLpLiveMode(path, source);
    expect(sha(restored)).toBe(fixture.assets[path].beforeSHA256);
    expect(beforeTirzepatideLpLiveMode(path, restored)).toBe(restored);
    expect(() => beforeTirzepatideLpLiveMode(path, source + " ")).toThrow("Unrecognized");
  });
  it("rejects unrecognized inverse paths", () => {
    expect(() => beforeTirzepatideLpLiveMode("client/src/pages/Home.tsx", "anything")).toThrow("Unrecognized");
  });
  it("changes only two payment-note fragments in the standalone HTML", () => {
    expect(fixture.assets["client/public/tirzepatide-lp.html"].patches).toHaveLength(2);
    const source = readFileSync("client/public/tirzepatide-lp.html", "utf8");
    const restored = beforeTirzepatideLpLiveMode("client/public/tirzepatide-lp.html", source);
    for (const block of restored.match(/<style\b[^>]*>[\s\S]*?<\/style>/g) ?? []) expect(source).toContain(block);
    expect(source).toContain('"v-checkout": "Corepay / NetValve Sandbox · Secure card fields. No real charge."');
  });
  it("changes only the Sandbox-helper import in the existing redesign payment file", () => {
    const path = "server/redesignGlp1Payment.ts", source = beforeRedesignGlp1Mode(path, readFileSync(path, "utf8"));
    expect(fixture.assets[path].patches).toHaveLength(1);
    expect(source.replace('import { getTirzepatideLpNetvalveConfig, initializeTirzepatideLpNetvalveFields } from "./redesignGlp1Netvalve";', 'import { getTirzepatideLpNetvalveConfig, initializeTirzepatideLpNetvalveFields } from "./tirzepatideLpNetvalve";')).toBe(beforeTirzepatideLpLiveMode(path, source));
  });
  it("keeps every other prior tracked file byte-identical, including uploaded originals and previous medical work", () => {
    const tree = execFileSync("git", ["ls-tree", "-r", "-z", checkpoint], {maxBuffer: 4 * 1024 * 1024}).toString().split("\0").filter(Boolean);
    let protectedFiles = 0;
    for (const entry of tree) {
      const tab = entry.indexOf("\t"), [mode, type, hash] = entry.slice(0, tab).split(" "), path = entry.slice(tab + 1);
      if (type !== "blob" || mode === "120000" || changed.has(path)) continue;
      expect(existsSync(path), path).toBe(true);
      const source = homepageApplePayBytes(path, readFileSync(path)), current = isPayPalManualRetryPath(path) ? Buffer.from(beforePayPalManualRetry(path, source.toString("utf8"))) : source, bytes = isRedesignGlp1ModePath(path) ? Buffer.from(beforeRedesignGlp1Mode(path, current.toString("utf8"))) : current;
      const actual = createHash("sha1").update(`blob ${bytes.length}\0`).update(bytes).digest("hex");
      expect(actual, path).toBe(hash);
      protectedFiles++;
    }
    expect(protectedFiles).toBeGreaterThan(1200);
  });
  it("retains the append-only todo prefix from the completed prior checkpoint", () => {
    const baseline = execFileSync("git", ["show", `${checkpoint}:todo.md`], {maxBuffer: 4 * 1024 * 1024});
    expect(readFileSync("todo.md").subarray(0, baseline.length)).toEqual(baseline);
  });
});
