import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { beforeRedesignGlp1Mode } from "./fixtures/redesignGlp1ModeDelta";
import { beforePayPalManualRetry, isPayPalManualRetryPath } from "./fixtures/paypalManualRetryDelta";
import { homepageApplePaySource, homepageApplePayBytes } from "./fixtures/homepageApplePayDelta";
const checkpoint = "66ebf28102a91a2ec0b4b04348704af600b51a7b";
const fixture = JSON.parse(readFileSync(new URL("./fixtures/redesignGlp1ModeDelta.json", import.meta.url), "utf8"));
const assets = { ...fixture.assets, ...fixture.testAssets };
const changed = new Set([...Object.keys(assets), "requirements.md", "architecture.md", "todo.md", "server/fixtures/tirzepatideLpLiveModeDelta.ts", "server/tirzepatideLpLiveModeScope.test.ts"]);
const sha = (value: string | Buffer) => createHash("sha256").update(value).digest("hex");
const old = (path: string) => execFileSync("git", ["show", `${checkpoint}:${path}`], { encoding: "utf8", maxBuffer: 8 * 1024 * 1024 });
describe("exact redesign-only shared mode scope", () => {
  it.each(Object.keys(assets))("reconstructs prior %s exactly and rejects unknown edits", path => {
    const bytes = homepageApplePaySource(path, readFileSync(path, "utf8")), current = isPayPalManualRetryPath(path) ? beforePayPalManualRetry(path, bytes) : bytes, restored = beforeRedesignGlp1Mode(path, current);
    expect(sha(current)).toBe(assets[path].afterSHA256); expect(sha(restored)).toBe(assets[path].beforeSHA256);
    expect(restored).toBe(old(path)); expect(beforeRedesignGlp1Mode(path, restored)).toBe(restored);
    expect(() => beforeRedesignGlp1Mode(path, current + " ")).toThrow("Unrecognized");
  });
  it("rejects arbitrary inverse paths", () => { expect(() => beforeRedesignGlp1Mode("client/src/pages/Home.tsx", "anything")).toThrow("Unrecognized"); });
  it("changes only payment-status and payment-note fragments in the original redesign HTML", () => {
    const path = "client/src/redesign/standalone/glp1-intake.html", current = readFileSync(path, "utf8"), restored = beforeRedesignGlp1Mode(path, current);
    expect(fixture.assets[path].patches).toHaveLength(3);
    for (const style of restored.match(/<style\b[^>]*>[\s\S]*?<\/style>/g) ?? []) expect(current).toContain(style);
    for (const id of ["q-goal", "q-bmi", "q-state", "q-name", "p2-meds", "p2-consents", "p2-sign"]) {
      const start = restored.indexOf(`data-screen="${id}"`), end = restored.indexOf("</section>", start);
      expect(start).toBeGreaterThan(-1); expect(end).toBeGreaterThan(start); expect(current).toContain(restored.slice(start, end));
    }
  });
  it("keeps every other prior tracked file byte-identical, including normal checkout and all uploaded originals", () => {
    const tree = execFileSync("git", ["ls-tree", "-r", "-z", checkpoint], { maxBuffer: 4 * 1024 * 1024 }).toString().split("\0").filter(Boolean);
    let count = 0, originals = 0;
    for (const entry of tree) {
      const tab = entry.indexOf("\t"), [mode, type, hash] = entry.slice(0, tab).split(" "), path = entry.slice(tab + 1);
      if (type !== "blob" || mode === "120000" || changed.has(path)) continue;
      expect(existsSync(path), path).toBe(true);
      const source = homepageApplePayBytes(path, readFileSync(path)), bytes = isPayPalManualRetryPath(path) ? Buffer.from(beforePayPalManualRetry(path, source.toString("utf8"))) : source, actual = createHash("sha1").update(`blob ${bytes.length}\0`).update(bytes).digest("hex");
      expect(actual, path).toBe(hash); count++;
      if (path.startsWith("client/src/redesign/standalone/website/")) originals++;
    }
    expect(count).toBeGreaterThan(1250); expect(originals).toBe(101);
  });
  it("preserves the entire previous append-only task ledger", () => {
    const baseline = Buffer.from(old("todo.md")); expect(readFileSync("todo.md").subarray(0, baseline.length)).toEqual(baseline);
  });
  it("retains disabled delivery and no provider work at import or added worker activation", () => {
    expect(readFileSync("server/redesignGlp1Medical.ts", "utf8")).toBe(old("server/redesignGlp1Medical.ts"));
    expect(readFileSync("server/redesignGlp1MedicalSchedule.ts", "utf8")).toBe(old("server/redesignGlp1MedicalSchedule.ts"));
    expect(readFileSync("server/redesignGlp1MedicalHeartbeat.ts", "utf8")).toBe(old("server/redesignGlp1MedicalHeartbeat.ts"));
    expect(readFileSync("server/redesignGlp1Payment.ts", "utf8")).toContain("clinical_dispatch:\"disabled\"");
    expect(readFileSync("client/src/redesign/components/glp1-intake-api.js", "utf8")).toContain('clinical_dispatch: "disabled", sent: false');
  });
});
