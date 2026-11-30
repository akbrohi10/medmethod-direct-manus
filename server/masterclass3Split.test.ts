import { describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { runInNewContext } from "node:vm";
import { beforeMasterclass3Split } from "./masterclass3SplitBaseline";
import { beforeMasterclass4Subhead } from "./masterclass4SubheadBaseline";

const root = new URL("../", import.meta.url);
const read = (path: string) => beforeMasterclass4Subhead(path, readFileSync(new URL(path, root), "utf8"));
const pagePath = "client/src/pages/Masterclass3.tsx";
const page = read(pagePath);
const additions: string[] = JSON.parse(read("server/fixtures/masterclass3-split-additions.json"));
const script = additions[0];
const old = (path: string) => execFileSync("git", ["show", `74e2d90c:${path}`], { cwd: root, encoding: "utf8" });

function execute(options: { cookie?: string; search?: string; pathname?: string; hash?: string; random?: number; protocol?: string; server?: boolean; readThrows?: boolean; writeThrows?: boolean; replaceThrows?: boolean } = {}) {
  const replace = vi.fn(() => { if (options.replaceThrows) throw new Error("blocked"); });
  const random = vi.fn(() => options.random ?? 0.1);
  const writes: string[] = [];
  let reads = 0;
  const document = Object.defineProperty({}, "cookie", {
    get() { reads++; if (options.readThrows) throw new Error("blocked"); return options.cookie ?? ""; },
    set(value: string) { if (options.writeThrows) throw new Error("blocked"); writes.push(value); },
  });
  const context: Record<string, unknown> = { document, Math: { random }, URLSearchParams };
  if (!options.server) context.window = { location: { pathname: options.pathname ?? "/masterclass3", search: options.search ?? "", hash: options.hash ?? "", protocol: options.protocol ?? "https:", replace } };
  const redirecting = runInNewContext(script + "\nmasterclass3SplitRedirecting;", context);
  return { redirecting, replace, random, writes, reads };
}

describe("V3-only 50/50 masterclass split", () => {
  it("reconstructs the entire V3 baseline by removing only three exact additions", () => {
    expect(additions).toHaveLength(3);
    let inverse = page;
    for (const addition of additions) {
      expect(inverse.split(addition)).toHaveLength(2);
      inverse = inverse.replace(addition, "");
    }
    expect(inverse).toBe(old(pagePath));
  });
  it("normalizes only the exact V3 additions while retaining unrelated edits for detection", () => {
    expect(beforeMasterclass3Split(pagePath, page)).toBe(old(pagePath));
    expect(beforeMasterclass3Split(pagePath, old(pagePath))).toBe(old(pagePath));
    expect(beforeMasterclass3Split("other", page)).toBe(page);
    expect(beforeMasterclass3Split(pagePath, page + "\n// unrelated\n")).not.toBe(old(pagePath));
  });
  it.each([0, 1, 2])("rejects incomplete or duplicated split addition %s", index => {
    expect(() => beforeMasterclass3Split(pagePath, page.replace(additions[index], ""))).toThrow();
    expect(() => beforeMasterclass3Split(pagePath, page + additions[index])).toThrow();
  });
  it("rejects changes inside the approved script instead of stripping arbitrary marked code", () => {
    expect(() => beforeMasterclass3Split(pagePath, page.replace("Math.random() < 0.5", "Math.random() < 0.9"))).toThrow();
  });
  it("executes in the lazy page module before component creation and suppresses B content/API mounting", () => {
    expect(page.indexOf(script)).toBeLessThan(page.indexOf("export default function Masterclass3()"));
    expect(page).toContain("useEffect(() => {\n    if (masterclass3SplitRedirecting) return;");
    expect(page).toContain("  if (masterclass3SplitRedirecting) return null;\n\n  return (");
  });
  it("keeps every other production file, including all V4 files, byte-identical", () => {
    const changed = execFileSync("git", ["diff", "--name-only", "74e2d90c", "--", "client", "server", "shared", "drizzle"], { cwd: root, encoding: "utf8" }).trim().split("\n").filter(Boolean);
    const untracked = execFileSync("git", ["ls-files", "--others", "--exclude-standard", "--", "client", "server", "shared", "drizzle"], { cwd: root, encoding: "utf8" }).trim().split("\n").filter(Boolean);
    // Existing tests may receive strict baseline-reader adaptations; production may not.
    const production = [...changed, ...untracked].filter(path => !path.startsWith("server/fixtures/") && !path.endsWith(".test.ts") && !path.endsWith("Baseline.ts")).filter(path => path !== "client/src/pages/Masterclass4.tsx" || read(path) !== old(path));
    expect(production).toEqual([pagePath]);
    for (const path of ["client/src/pages/Masterclass4.tsx", "client/src/lib/masterclass4VideoTracking.ts", "client/src/lib/masterclass4LoopCompletion.ts", "client/src/App.tsx", "client/index.html"]) expect(read(path)).toBe(old(path));
  });
  it.each(["", "mc_split=a", "mc_split=b"])("bypasses without reading/writing cookies or redirecting with existing %s", cookie => {
    const result = execute({ cookie, search: "?utm_source=facebook&split=off&fbclid=XYZ", random: 0.9 });
    expect(result.redirecting).toBe(false);
    expect(result.reads).toBe(0);
    expect(result.writes).toEqual([]);
    expect(result.replace).not.toHaveBeenCalled();
    expect(result.random).not.toHaveBeenCalled();
  });
  it.each(["?split=on&split=off", "?split=%6Fff", "?split=off&split=on"])("recognizes a real off parameter in %s", search => {
    const result = execute({ search, cookie: "mc_split=b" });
    expect(result.reads).toBe(0);
    expect(result.replace).not.toHaveBeenCalled();
  });
  it.each([0, 0.1, 0.499999])("assigns new A for random %s, with root-path 30-day first-party cookie", random => {
    const result = execute({ random });
    expect(result.redirecting).toBe(false);
    expect(result.writes).toEqual([`mc_split=a; Path=/; Max-Age=${30 * 24 * 60 * 60}; SameSite=Lax; Secure`]);
    expect(result.random).toHaveBeenCalledOnce();
    expect(result.replace).not.toHaveBeenCalled();
  });
  it.each([0.5, 0.9, 0.999999])("assigns new B for random %s and uses location.replace", random => {
    const result = execute({ random });
    expect(result.redirecting).toBe(true);
    expect(result.writes).toEqual([`mc_split=b; Path=/; Max-Age=${30 * 24 * 60 * 60}; SameSite=Lax; Secure`]);
    expect(result.replace.mock.calls).toEqual([["/masterclass4"]]);
  });
  it("retains A without rerandomizing, renewing the cookie or redirecting", () => {
    const result = execute({ cookie: "other=x; mc_split=a; end=y", random: 0.9 });
    expect(result.redirecting).toBe(false);
    expect(result.writes).toEqual([]);
    expect(result.random).not.toHaveBeenCalled();
    expect(result.replace).not.toHaveBeenCalled();
  });
  it("retains B without rerandomizing or renewing the cookie", () => {
    const result = execute({ cookie: "other=x; mc_split=b; end=y", random: 0.1 });
    expect(result.redirecting).toBe(true);
    expect(result.writes).toEqual([]);
    expect(result.random).not.toHaveBeenCalled();
    expect(result.replace.mock.calls).toEqual([["/masterclass4"]]);
  });
  it.each(["", "?utm_source=facebook&fbclid=XYZ", "?utm_source=face%62ook&utm_campaign=a+b&fbclid=XYZ%2fAb%2F&dup=1&dup=2&empty=&flag&encoded=%26%3d%2B&&tail=last"])("preserves the exact raw query bytes %s", search => {
    const result = execute({ cookie: "mc_split=b", search, hash: "#video" });
    expect(result.replace.mock.calls).toEqual([["/masterclass4" + search + "#video"]]);
  });
  it("does not confuse similarly named cookies or unrelated split text with the bypass", () => {
    const result = execute({ cookie: "not_mc_split=b; mc_split_extra=b", search: "?other=split%3Doff&split=OFF", random: 0.1 });
    expect(result.writes[0]).toMatch(/^mc_split=a;/);
    expect(result.random).toHaveBeenCalledOnce();
  });
  it("replaces an invalid bucket with a fresh valid assignment", () => {
    const result = execute({ cookie: "mc_split=unknown", random: 0.9 });
    expect(result.writes[0]).toMatch(/^mc_split=b;/);
    expect(result.redirecting).toBe(true);
  });
  it("works in local HTTP preview without requiring a Secure cookie", () => {
    expect(execute({ protocol: "http:" }).writes[0]).not.toContain("Secure");
  });
  it.each(["/masterclass4", "/masterclass3/", "/masterclass2", "/"])("does nothing outside the exact /masterclass3 route: %s", pathname => {
    const result = execute({ pathname, cookie: "mc_split=b" });
    expect(result.reads).toBe(0);
    expect(result.writes).toEqual([]);
    expect(result.replace).not.toHaveBeenCalled();
  });
  it("is safe when evaluated without a browser", () => {
    expect(execute({ server: true }).redirecting).toBe(false);
  });
  it.each([{ readThrows: true }, { writeThrows: true }, { cookie: "mc_split=b", replaceThrows: true }])("keeps the page available if browser APIs are restricted: %j", options => {
    expect(execute(options).redirecting).toBe(false);
  });
});
