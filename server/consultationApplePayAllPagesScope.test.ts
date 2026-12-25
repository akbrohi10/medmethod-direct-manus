import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { describe, expect, it } from "vitest";
import { CONSULTATION_APPLE_PAY_SOURCES, isConsultationApplePaySource } from "../shared/consultationApplePay";

const fixture = () => JSON.parse(readFileSync(new URL("./fixtures/consultationApplePayAllPagesDelta.json", import.meta.url), "utf8"));
const hash = (bytes: string | Buffer) => createHash("sha256").update(bytes).digest("hex");
const baseline = "3adf603a2590949be2ebd3d1cb6255d79f208460";
const old = (path: string) => execFileSync("git", ["show", `${baseline}:${path}`], { maxBuffer: 8 * 1024 * 1024 });

function restore(path: string, bytes: Buffer): Buffer {
  const delta = fixture().assets[path];
  if (!delta || hash(bytes) !== delta.afterSHA256) throw Error("Unrecognized approved extension bytes");
  let restored = bytes;
  for (const patch of [...delta.patches].reverse()) {
    const after = Buffer.from(patch.after);
    if (!Number.isSafeInteger(patch.afterOffset) || patch.afterOffset < 0 || !restored.subarray(patch.afterOffset, patch.afterOffset + after.length).equals(after)) throw Error("Unexpected extension fragment");
    restored = Buffer.concat([restored.subarray(0, patch.afterOffset), Buffer.from(patch.before), restored.subarray(patch.afterOffset + after.length)]);
  }
  if (hash(restored) !== delta.beforeSHA256) throw Error("Extension inverse mismatch");
  return restored;
}

describe("exact ten-entry consultation Apple Pay scope", () => {
  it("has only the six existing source identifiers, without invented route aliases", () => {
    expect(CONSULTATION_APPLE_PAY_SOURCES).toEqual(["/", "/masterclass", "/free-masterclass", "/lp/hrt2", "/lp/hrt3", "/lp/WL"]);
  });
  it.each(CONSULTATION_APPLE_PAY_SOURCES)("accepts exact source %s", source => expect(isConsultationApplePaySource(source)).toBe(true));
  it.each([undefined, null, "", "/lp/WL2", "/Tirzepatide-LP", "/masterclass2", "/test-payment", "/lp/glp1", "/lp/hrt", "/lp/wl", "/lp/hrt2/", "/?prefill=demo", "/__homepage_paypal_demo__", "/redesign/intake", "/redesign/hormone-therapy", "/redesign/menopause", "/redesign/weight-loss"])("rejects non-source %s", source => expect(isConsultationApplePaySource(source)).toBe(false));
  it.each([
    ["/", "client/src/pages/HomeHrt3.tsx", "/"],
    ["/masterclass2", "client/src/pages/MasterclassVideoFirst.tsx", "/masterclass"],
    ["/masterclass3", "client/src/pages/Masterclass3.tsx", "/masterclass"],
    ["/masterclass4", "client/src/pages/Masterclass4.tsx", "/masterclass"],
    ["/free-masterclass", "client/src/pages/FreeMasterclass.tsx", "/free-masterclass"],
    ["/lp/hrt2", "client/src/pages/LpHrt2.tsx", "/lp/hrt2"],
    ["/lp/hrt3", "client/src/pages/LpHrt3.tsx", "/lp/hrt3"],
    ["/lp/WL", "client/src/pages/LpGlp1.tsx", "/lp/WL"],
    ["/redesign/hormone-therapy", "client/src/redesign/components/HormoneDepositForm.tsx", "/"],
    ["/redesign/menopause", "client/src/redesign/components/HormoneDepositForm.tsx", "/"],
  ])("preserves existing page %s and its supported shared form source", (_, path, source) => {
    const bytes = readFileSync(path);
    expect(bytes).toEqual(old(path));
    expect(bytes.toString()).toContain("LpConsultationModal2");
    if (path.endsWith("LpHrt2.tsx")) expect(readFileSync("client/src/components/home1/LpConsultationModal2.tsx", "utf8")).toContain('landingPage = "/lp/hrt2"');
    else expect(bytes.toString()).toContain(`landingPage="${source}"`);
    expect(isConsultationApplePaySource(source)).toBe(true);
  });
  it("preserves every other prior tracked file, all routes, green theme and 101 uploaded originals", () => {
    const assets = fixture().assets;
    const tree = execFileSync("git", ["ls-tree", "-r", "-z", baseline], { maxBuffer: 8 * 1024 * 1024 }).toString().split("\0").filter(Boolean);
    let preserved = 0, originals = 0;
    for (const entry of tree) {
      const tab = entry.indexOf("\t"), [mode, type, expected] = entry.slice(0, tab).split(" "), path = entry.slice(tab + 1);
      if (type !== "blob" || mode === "120000" || path === "todo.md" || Object.hasOwn(assets, path)) continue;
      const bytes = readFileSync(path);
      expect(createHash("sha1").update(`blob ${bytes.length}\0`).update(bytes).digest("hex"), path).toBe(expected);
      preserved++;
      if (path.startsWith("client/src/redesign/standalone/website/")) originals++;
    }
    expect(preserved).toBeGreaterThan(1250);
    expect(originals).toBe(101);
  });
  it("reconstructs each complete previous file and rejects unrecorded edits", () => {
    for (const path of Object.keys(fixture().assets)) {
      const bytes = readFileSync(path);
      expect(restore(path, bytes), path).toEqual(old(path));
      expect(() => restore(path, Buffer.concat([bytes, Buffer.from(" ")]))).toThrow("Unrecognized");
    }
    expect(() => restore("client/src/App.tsx", readFileSync("client/src/App.tsx"))).toThrow("Unrecognized");
  });
  it("preserves the entire previous append-only task ledger", () => {
    const prefix = old("todo.md");
    expect(readFileSync("todo.md").subarray(0, prefix.length)).toEqual(prefix);
  });
  it.each(["/redesign/hormone-therapy", "/redesign/menopause"])("actual bridge creates a same-origin payment-enabled masked iframe on %s", pathname => {
    const source = readFileSync("client/src/redesign/components/hormone-deposit-bridge.js", "utf8");
    const listeners: Record<string, (event: any) => void> = {};
    const elements: any[] = [];
    const body = { style: { overflow: "auto" }, appendChild: (element: any) => elements.push(element) };
    const document = { body, addEventListener: (name: string, callback: any) => { listeners[name] = callback; }, createElement: (tag: string) => ({ tag, attributes: {} as Record<string, string>, style: {}, setAttribute(name: string, value: string) { this.attributes[name] = value; }, appendChild(element: any) { elements.push(element); }, addEventListener() {}, focus() {} }) };
    runInNewContext(source, { document, window: { addEventListener() {} }, location: { pathname, origin: "https://medmethoddirect.com" }, URL });
    listeners.click({ target: { closest: () => ({ focus() {} }) }, preventDefault() {}, stopImmediatePropagation() {} });
    const frame = elements.find(element => element.tag === "iframe");
    expect(frame.src).toBe("/redesign/_deposit");
    expect(frame.attributes).toMatchObject({ allow: "payment", "data-hj-suppress": "", "data-cs-mask": "" });
    expect(frame.referrerPolicy).toBe("no-referrer");
    expect(source.replace('    frame.setAttribute("allow", "payment");\n', "")).toBe(old("client/src/redesign/components/hormone-deposit-bridge.js").toString());
  });
});
