import { describe, expect, it, vi } from "vitest";
import { readFileSync, readdirSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { runInNewContext } from "node:vm";
import { beforeMasterclass3Split } from "./masterclass3SplitBaseline";
import { beforeMasterclass3HeadSplit, headSplitFixture } from "./masterclass3HeadSplitBaseline";

const root = new URL("../", import.meta.url);
const read = (path: string) => readFileSync(new URL(path, root), "utf8");
const pagePath = "client/src/pages/Masterclass3.tsx";
const htmlPath = "client/index.html";
const page = read(pagePath);
const html = read(htmlPath);
const scripts = [...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/g)];
const headScript = scripts.find(match => match[1].includes('id="mmd-masterclass3-split"'))!;
const script = headScript[2];
const old = (path: string, commit = "79eda93e") => execFileSync("git", ["show", `${commit}:${path}`], { cwd: root, encoding: "utf8" });

function execute(options: { cookie?: string; search?: string; pathname?: string; hash?: string; random?: number; protocol?: string; readThrows?: boolean; writeThrows?: boolean; writeIgnored?: boolean; replaceThrows?: boolean } = {}) {
  const replace = vi.fn(() => { if (options.replaceThrows) throw new Error("redirect blocked"); });
  const random = vi.fn(() => options.random ?? 0.1);
  const writes: string[] = [];
  let reads = 0;
  let writeAttempts = 0;
  const document = Object.defineProperty({}, "cookie", {
    get() { reads++; if (options.readThrows) throw new Error("cookie read blocked"); return options.cookie ?? ""; },
    set(value: string) { writeAttempts++; if (options.writeThrows) throw new Error("cookie write blocked"); if (!options.writeIgnored) writes.push(value); },
  });
  const context = { document, Math: { random }, URLSearchParams, window: { location: { pathname: options.pathname ?? "/masterclass3", search: options.search ?? "", hash: options.hash ?? "", protocol: options.protocol ?? "https:", replace } } };
  runInNewContext(script, context);
  return { replace, random, writes, reads, writeAttempts };
}

function clientFiles(directory: URL): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap(entry => {
    const path = new URL(entry.name + (entry.isDirectory() ? "/" : ""), directory);
    return entry.isDirectory() ? clientFiles(path) : [path.pathname];
  });
}

describe("sole early-head V3-only 50/50 masterclass split", () => {
  it("is the first synchronous inline head script, ahead of tags and the app bundle", () => {
    expect(scripts[0]).toBe(headScript);
    expect(headScript[1]).toBe(' id="mmd-masterclass3-split"');
    expect(html.indexOf(headScript[0])).toBeGreaterThan(html.indexOf('<meta charset="UTF-8" />'));
    expect(html.indexOf(headScript[0])).toBeLessThan(html.indexOf("<!-- Google Tag Manager -->"));
    expect(html.indexOf(headScript[0])).toBeLessThan(html.indexOf("</head>"));
    expect(html.indexOf(headScript[0])).toBeLessThan(html.indexOf('src="/src/main.tsx"'));
    expect(headScript[1]).not.toMatch(/src=|async|defer|type=/);
  });
  it("adds exactly one head block and preserves every other HTML byte including existing tags", () => {
    expect(html.split(headSplitFixture.headBlock)).toHaveLength(2);
    expect(html.replace(headSplitFixture.headBlock, "")).toBe(old(htmlPath));
    expect(beforeMasterclass3HeadSplit(htmlPath, html)).toBe(old(htmlPath));
  });
  it("removes exactly the old IIFE and its two obsolete guards, preserving all other V3 bytes", () => {
    const additions: string[] = JSON.parse(read("server/fixtures/masterclass3-split-additions.json"));
    expect(additions).toHaveLength(3);
    let inverse = old(pagePath);
    for (const addition of additions) {
      expect(inverse.split(addition)).toHaveLength(2);
      inverse = inverse.replace(addition, "");
    }
    expect(page).toBe(inverse);
    expect(page).not.toMatch(/MASTERCLASS3 SPLIT|masterclass3SplitRedirecting|mc_split|location\.replace|Math\.random/);
    expect(beforeMasterclass3HeadSplit(pagePath, page)).toBe(old(pagePath));
    expect(beforeMasterclass3Split(pagePath, page)).toBe(old(pagePath, "74e2d90c"));
  });
  it("has only one cookie-based split decision anywhere in the client", () => {
    const owners = clientFiles(new URL("client/", root)).filter(path => /\.(html|tsx?|js)$/.test(path) && readFileSync(path, "utf8").includes("mc_split"));
    expect(owners).toEqual([new URL(htmlPath, root).pathname]);
    expect(html.match(/Math\.random\(\) < 0\.5/g)).toHaveLength(1);
    expect(html.match(/location\.replace\("\/masterclass4"/g)).toHaveLength(1);
  });
  it("keeps all other production paths, including V4, routing, privacy and video trackers, byte-identical", () => {
    const changed = execFileSync("git", ["diff", "--name-only", "79eda93e", "--", "client", "server", "shared", "drizzle"], { cwd: root, encoding: "utf8" }).split("\n").filter(Boolean);
    const untracked = execFileSync("git", ["ls-files", "--others", "--exclude-standard", "--", "client", "server", "shared", "drizzle"], { cwd: root, encoding: "utf8" }).split("\n").filter(Boolean);
    const production = [...changed, ...untracked].filter(path => !path.startsWith("server/fixtures/") && !path.endsWith(".test.ts") && !path.endsWith("Baseline.ts"));
    expect(production.sort()).toEqual([htmlPath, pagePath].sort());
    for (const path of ["client/src/pages/Masterclass4.tsx", "client/src/lib/masterclass4VideoTracking.ts", "client/src/lib/masterclass4LoopCompletion.ts", "client/src/lib/masterclass3VideoTracking.ts", "client/src/App.tsx", "client/src/index.css", "client/src/pages/CareTeamBooking.tsx", "client/src/pages/CareTeamBookingConfirmed.tsx"]) expect(read(path)).toBe(old(path));
  });
  it("retains the complete todo prefix and every pre-existing unrelated unchecked item", () => {
    const baseline = old("todo.md");
    const current = read("todo.md");
    expect(current.startsWith(baseline)).toBe(true);
    expect(current.match(/^- \[ \].*$/gm)).toEqual(baseline.match(/^- \[ \].*$/gm));
  });
  it("does not normalize other paths or silently discard unrelated edits", () => {
    expect(beforeMasterclass3HeadSplit("other", html)).toBe(html);
    expect(beforeMasterclass3HeadSplit(htmlPath, old(htmlPath))).toBe(old(htmlPath));
    expect(beforeMasterclass3HeadSplit(pagePath, old(pagePath))).toBe(old(pagePath));
    expect(beforeMasterclass3HeadSplit(htmlPath, html + "\n<!-- unrelated -->\n")).not.toBe(old(htmlPath));
    expect(() => beforeMasterclass3HeadSplit(pagePath, page + "\n// unrelated\n")).toThrow();
  });
  it("rejects mutated or duplicated head blocks rather than stripping arbitrary marked code", () => {
    expect(() => beforeMasterclass3HeadSplit(htmlPath, html.replace("Math.random() < 0.5", "Math.random() < 0.9"))).toThrow();
    expect(() => beforeMasterclass3HeadSplit(htmlPath, html + headSplitFixture.headBlock)).toThrow();
  });
  it.each(["", "mc_split=a", "mc_split=b"])("bypasses before reading/writing cookies or randomizing with existing %s", cookie => {
    const result = execute({ cookie, search: "?utm_source=facebook&split=off&fbclid=XYZ", random: 0.9, readThrows: true, writeThrows: true });
    expect(result.reads).toBe(0);
    expect(result.writes).toEqual([]);
    expect(result.writeAttempts).toBe(0);
    expect(result.replace).not.toHaveBeenCalled();
    expect(result.random).not.toHaveBeenCalled();
  });
  it.each(["?split=on&split=off", "?split=%6Fff", "?split=off&split=on"])("recognizes a real off parameter in %s", search => {
    const result = execute({ search, cookie: "mc_split=b" });
    expect(result.reads).toBe(0);
    expect(result.replace).not.toHaveBeenCalled();
  });
  it.each([0, 0.1, 0.499999])("assigns new A for random %s, with exact root-path 30-day first-party cookie", random => {
    const result = execute({ random });
    expect(result.writes).toEqual(["mc_split=a; Path=/; Max-Age=2592000; SameSite=Lax; Secure"]);
    expect(result.random).toHaveBeenCalledOnce();
    expect(result.replace).not.toHaveBeenCalled();
  });
  it.each([0.5, 0.9, 0.999999])("assigns new B for random %s and uses location.replace", random => {
    const result = execute({ random });
    expect(result.writes).toEqual(["mc_split=b; Path=/; Max-Age=2592000; SameSite=Lax; Secure"]);
    expect(result.replace.mock.calls).toEqual([["/masterclass4"]]);
  });
  it("retains A without rerandomizing, renewing the cookie or redirecting", () => {
    const result = execute({ cookie: "other=x; mc_split=a; end=y", random: 0.9 });
    expect(result.writes).toEqual([]);
    expect(result.random).not.toHaveBeenCalled();
    expect(result.replace).not.toHaveBeenCalled();
  });
  it("retains B without rerandomizing or renewing the cookie", () => {
    const result = execute({ cookie: "other=x; mc_split=b; end=y", random: 0.1 });
    expect(result.writes).toEqual([]);
    expect(result.random).not.toHaveBeenCalled();
    expect(result.replace.mock.calls).toEqual([["/masterclass4"]]);
  });
  it.each(["", "?utm_source=facebook&fbclid=XYZ", "?utm_source=face%62ook&utm_campaign=a+b&fbclid=XYZ%2fAb%2F&dup=1&dup=2&empty=&flag&encoded=%26%3d%2B&&tail=last"])("preserves exact raw query bytes %s", search => {
    const result = execute({ cookie: "mc_split=b", search, hash: "#video%2fsection+2" });
    expect(result.replace.mock.calls).toEqual([["/masterclass4" + search + "#video%2fsection+2"]]);
  });
  it("does not confuse similarly named cookies or unrelated split text with the bypass", () => {
    const result = execute({ cookie: "not_mc_split=b; mc_split_extra=b", search: "?other=split%3Doff&split=OFF", random: 0.1 });
    expect(result.writes[0]).toMatch(/^mc_split=a;/);
    expect(result.random).toHaveBeenCalledOnce();
  });
  it.each(["mc_split=unknown", "mc_split=", "mc_split=B"])("replaces invalid bucket %s with a fresh valid assignment", cookie => {
    const result = execute({ cookie, random: 0.9 });
    expect(result.writes[0]).toMatch(/^mc_split=b;/);
    expect(result.replace).toHaveBeenCalledOnce();
  });
  it("works in local HTTP preview with the exact non-Secure cookie", () => {
    expect(execute({ protocol: "http:" }).writes).toEqual(["mc_split=a; Path=/; Max-Age=2592000; SameSite=Lax"]);
  });
  it.each(["/masterclass4", "/masterclass3/", "/masterclass2", "/", "/care-team-booking", "/intake/"])("does nothing outside the exact /masterclass3 route: %s", pathname => {
    const result = execute({ pathname, cookie: "mc_split=b", readThrows: true });
    expect(result.reads).toBe(0);
    expect(result.writes).toEqual([]);
    expect(result.replace).not.toHaveBeenCalled();
    expect(result.random).not.toHaveBeenCalled();
  });
  it.each([{ writeThrows: true }, { writeIgnored: true }, { readThrows: true, writeThrows: true }])("still redirects freshly drawn B when cookie storage is restricted: %j", options => {
    const result = execute({ ...options, random: 0.9, search: "?fbclid=XYZ&x=1&x=2", hash: "#video" });
    expect(result.writeAttempts).toBe(1);
    expect(result.replace.mock.calls).toEqual([["/masterclass4?fbclid=XYZ&x=1&x=2#video"]]);
  });
  it("keeps freshly drawn A available when the cookie write throws", () => {
    const result = execute({ random: 0.1, writeThrows: true });
    expect(result.writeAttempts).toBe(1);
    expect(result.replace).not.toHaveBeenCalled();
  });
  it("draws and redirects B if cookie reads are unavailable", () => {
    const result = execute({ readThrows: true, random: 0.9 });
    expect(result.reads).toBe(1);
    expect(result.random).toHaveBeenCalledOnce();
    expect(result.replace).toHaveBeenCalledOnce();
  });
  it.each([{ cookie: "mc_split=b" }, { random: 0.9, writeThrows: true }])("does not swallow redirect errors in a blanket catch: %j", options => {
    expect(() => execute({ ...options, replaceThrows: true })).toThrow("redirect blocked");
  });
});
