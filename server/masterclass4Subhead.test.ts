import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { beforeMasterclass4Subhead, V4_SUBHEAD_PATH, V4_OLD_SUBHEAD, V4_NEW_SUBHEAD } from "./masterclass4SubheadBaseline";
import { beforeMasterclass3HeadSplit } from "./masterclass3HeadSplitBaseline";

const root = new URL("../", import.meta.url);
const read = (path: string) => beforeMasterclass3HeadSplit(path, readFileSync(new URL(path, root), "utf8"));
const old = (path: string) => execFileSync("git", ["show", `88109cbd:${path}`], { cwd: root, encoding: "utf8" });
const page = read(V4_SUBHEAD_PATH);

describe("V4-only exact hero subhead replacement", () => {
  it("changes only one exact text line and reconstructs every other baseline byte", () => {
    expect(page.split(V4_NEW_SUBHEAD)).toHaveLength(2);
    expect(page).not.toContain(V4_OLD_SUBHEAD);
    expect(page.replace(V4_NEW_SUBHEAD, V4_OLD_SUBHEAD)).toBe(old(V4_SUBHEAD_PATH));
  });
  it("retains the exact subhead element, position in markup, styling and typography", () => {
    const start = '            <p data-masterclass3-subheadline className="mx-auto mt-3 max-w-[810px] text-[0.82rem] font-semibold leading-snug text-[#6e5364] sm:mt-4 sm:text-base">\n';
    expect(page).toContain(start + V4_NEW_SUBHEAD + "            </p>");
    expect(page.indexOf(start)).toBeGreaterThan(page.indexOf("Hot flashes. Waking up at 3 AM."));
    expect(page.indexOf(start)).toBeLessThan(page.indexOf("            <video"));
  });
  it("leaves V3, the split script, routing, styles, video and modal helpers untouched", () => {
    for (const path of ["client/src/pages/Masterclass3.tsx", "client/src/App.tsx", "client/src/index.css", "client/index.html", "client/src/lib/masterclass4VideoTracking.ts", "client/src/lib/masterclass4LoopCompletion.ts", "client/src/lib/masterclass3VideoTracking.ts", "client/src/components/masterclass3/Masterclass3FullBio.tsx", "client/src/components/home1/LpConsultationModal2.tsx"]) {
      expect(read(path)).toBe(old(path));
    }
    expect(read("client/src/pages/Masterclass3.tsx")).toContain(V4_OLD_SUBHEAD);
    expect(read("client/src/pages/Masterclass3.tsx")).not.toContain(V4_NEW_SUBHEAD);
  });
  it("allows no other production path to change", () => {
    const changed = execFileSync("git", ["diff", "--name-only", "88109cbd"], { cwd: root, encoding: "utf8" }).split("\n");
    const untracked = execFileSync("git", ["ls-files", "--others", "--exclude-standard"], { cwd: root, encoding: "utf8" }).split("\n");
    const production = [...changed, ...untracked].filter(path => path && path !== "todo.md" && !path.endsWith(".test.ts") && !path.endsWith("Baseline.ts"))
      .filter(path => path !== "server/fixtures/masterclass3-head-split.json")
      .filter(path => !["client/index.html", "client/src/pages/Masterclass3.tsx"].includes(path) || read(path) !== old(path));
    expect(production).toEqual([V4_SUBHEAD_PATH]);
  });
  it("normalizes only the approved V4 line and leaves unrelated changes visible", () => {
    expect(beforeMasterclass4Subhead(V4_SUBHEAD_PATH, page)).toBe(old(V4_SUBHEAD_PATH));
    expect(beforeMasterclass4Subhead(V4_SUBHEAD_PATH, old(V4_SUBHEAD_PATH))).toBe(old(V4_SUBHEAD_PATH));
    expect(beforeMasterclass4Subhead("other", page)).toBe(page);
    expect(beforeMasterclass4Subhead(V4_SUBHEAD_PATH, page + "\n// unrelated\n")).not.toBe(old(V4_SUBHEAD_PATH));
  });
  it("rejects duplicate or malformed approved text rather than broadly stripping content", () => {
    expect(() => beforeMasterclass4Subhead(V4_SUBHEAD_PATH, page + V4_NEW_SUBHEAD)).toThrow();
    expect(() => beforeMasterclass4Subhead(V4_SUBHEAD_PATH, page.replace(V4_NEW_SUBHEAD, V4_NEW_SUBHEAD.trim() + "\n"))).toThrow();
    expect(() => beforeMasterclass4Subhead(V4_SUBHEAD_PATH, page + V4_OLD_SUBHEAD)).toThrow();
  });
});
