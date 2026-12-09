import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { beforeTirzepatideLpPaidMeta } from "./fixtures/tirzepatideLpPaidMetaDelta";
const read = (path: string) => readFileSync(new URL("../" + path, import.meta.url), "utf8");
const hash = (value: string) => createHash("sha256").update(value).digest("hex");
const fixture = JSON.parse(read("server/fixtures/tirzepatideLpPaidMetaDelta.json"));
const paths = ["client/public/assets/tirzepatide-lp-transport.js", "client/public/tirzepatide-lp.html", "client/tirzepatide-lp-demo-simulation.ts", "client/tirzepatide-lp-netvalve.ts", "client/tirzepatide-lp-transport.ts", "server/_core/index.ts", "server/routers/tirzepatideLp.ts", "server/tirzepatideLpRecords.ts"];
describe("paid Meta exact approved scope", () => {
  it("limits the recorded delta to exactly eight existing production files", () => {
    expect(fixture.baselineCheckpoint).toBe("9604ccf447c0638d275bd3afd9555f3e17303fde");
    expect(Object.keys(fixture.assets).sort()).toEqual([...paths].sort());
  });
  it.each(paths)("reconstructs the entire prior file and rejects any unrecorded edit: %s", path => {
    const current = read(path), before = beforeTirzepatideLpPaidMeta(path, current), delta = fixture.assets[path];
    expect(hash(current)).toBe(delta.afterSHA256); expect(hash(before)).toBe(delta.beforeSHA256);
    expect(beforeTirzepatideLpPaidMeta(path, before)).toBe(before);
    for (const source of [current + "\n", before + "\n", current.replace(/\S/, "!")]) expect(() => beforeTirzepatideLpPaidMeta(path, source)).toThrow(/Unrecognized/);
  });
  it("rejects every unlisted path", () => expect(() => beforeTirzepatideLpPaidMeta("client/src/App.tsx", "")).toThrow(/path/));
  it("preserves all existing inline scripts and CSS in the standalone LP", () => {
    const html = read("client/public/tirzepatide-lp.html"), before = beforeTirzepatideLpPaidMeta("client/public/tirzepatide-lp.html", html);
    const scripts = (s: string) => [...s.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/g)].map(m => m[1]).filter(Boolean);
    expect(scripts(html)).toEqual(scripts(before));
    expect([...html.matchAll(/<style\b[^>]*>[\s\S]*?<\/style>/g)].map(m => m[0])).toEqual([...before.matchAll(/<style\b[^>]*>[\s\S]*?<\/style>/g)].map(m => m[0]));
    expect(html.indexOf('src="/assets/tirzepatide-lp-paid-meta.js')).toBeLessThan(html.indexOf("var params = new URLSearchParams"));
    expect(html).toContain('src="/assets/tirzepatide-lp-paid-meta.js?v=1" referrerpolicy="no-referrer"');
    expect(html).toContain("/assets/tirzepatide-lp-transport.js?v=" + hash(read("client/public/assets/tirzepatide-lp-transport.js")).slice(0, 8));
  });
  it.each([
    ["client/public/meta-lead.js", "9f1471d8b93fa9dac320dd552aa4855b26add0a5430af92ff292c57e3f8ee27d"],
    ["server/metaLeadTracking.ts", "48058737ef93e1e60f56ab4f22719d8b69d4a700068b7b4450dac0305aa56b59"],
    ["server/publicMarketingMetaPixel.ts", "e535cf2abb63a61e6b37eb308644799c2687d91e26aa6f25d419344eb13e38d5"],
    ["server/tirzepatideLpPrivacy.ts", "ef0a1db8abe7f253ef66f2834f39d2f6a0026186f7c90251b30e1f804033f146"],
  ])("does not alter existing shared tracking or parent CSP: %s", (path, expected) => expect(hash(read(path))).toBe(expected));
});
