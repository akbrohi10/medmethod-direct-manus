import {readFileSync} from "node:fs";
import {runInNewContext} from "node:vm";
import {describe, expect, it, vi} from "vitest";
const html = readFileSync("client/public/tirzepatide-lp.html", "utf8");
const bootstrap = html.match(/<script>([\s\S]*?)<\/script>/)![1];
const transport = readFileSync("client/tirzepatide-lp-transport.ts", "utf8");
function run(search: string, hash = "", pathname = "/Tirzepatide-LP") {
  const location = {search, hash, pathname};
  const replaceState = vi.fn(() => { location.search = ""; location.hash = ""; }); const setAttribute = vi.fn();
  const window: any = {location, history: {replaceState}};
  runInNewContext(bootstrap, {window, document: {documentElement: {setAttribute}}, URLSearchParams});
  return {window, replaceState, setAttribute};
}
describe("controlled QA entry privacy", () => {
  it("captures both tokens in separate one-shot closures before cleaning all query/hash", () => {
    const {window, replaceState} = run("?demo=private-demo&hjtest=private-qa&email=dummy%40example.test", "#private");
    expect(replaceState).toHaveBeenCalledWith(null, "", "/Tirzepatide-LP");
    const demo = window.MmdTirzepatideLpTakeDemoEntry, qa = window.MmdTirzepatideLpTakeHotjarTestEntry;
    expect(demo()).toEqual({requested: true, token: "private-demo"});
    expect(qa()).toEqual({requested: true, token: "private-qa"});
    expect(window.MmdTirzepatideLpTakeDemoEntry).toBeUndefined();
    expect(window.MmdTirzepatideLpTakeHotjarTestEntry).toBeUndefined();
    expect(demo()).toEqual({requested: false, token: null});
    expect(qa()).toEqual({requested: false, token: null});
    expect(JSON.stringify(window)).not.toContain("private-qa");
  });
  it("QA presence disables optional clinical test header even before validation", () => {
    const {window} = run("?demo=private-demo&hjtest=private-qa&keragon=1");
    expect(window.MmdTirzepatideLpTakeDemoEntry()).not.toHaveProperty("keragon");
  });
  it.each(["", "?prefill=demo", "?demo=private-demo"]) ("ordinary entry %s never requests QA", search => {
    const {window} = run(search);
    expect(window.MmdTirzepatideLpTakeHotjarTestEntry()).toEqual({requested: false, token: null});
  });
  it("invalid duplicate QA values are requested but cannot enable the private client", () => {
    const {window} = run("?demo=private-demo&hjtest=a&hjtest=b");
    expect(window.MmdTirzepatideLpTakeHotjarTestEntry()).toEqual({requested: true, token: null});
  });
  it("ordinary signed Keragon demo remains unchanged", () => {
    const {window} = run("?demo=private-demo&keragon=1");
    expect(window.MmdTirzepatideLpTakeDemoEntry()).toEqual({requested: true, token: "private-demo", keragon: true});
  });
  it("resume still consumes its original hash separately", () => {
    const {window} = run("", "#private-resume", "/resume");
    expect(window.MmdTirzepatideLpTakeResumeEntry()).toBe("private-resume");
    expect(window.MmdTirzepatideLpTakeResumeEntry).toBeUndefined();
  });
  it("all capability RPCs remain POST-only, with headers rather than URL or storage", () => {
    expect(transport).toContain('methodOverride: "POST"');
    expect(transport).toContain('"x-mmd-tirz-hjtest": hotjarTestEntry.token');
    expect(transport).toContain('!hotjarTestEntry.requested && demoEntry.keragon');
    expect(transport).toContain('? client.tirzepatideLp.hotjarTestInfo.query() : Promise.resolve(null)');
    expect(transport).toContain('enumerable: false, configurable: false, writable: false');
    expect(transport).not.toMatch(/(?:localStorage|sessionStorage|identify|dataLayer)/);
  });
  it("recorder is present before notifications and only simulated ready is announced", () => {
    expect(html.indexOf('/assets/tirzepatide-lp-hotjar-test.js')).toBeLessThan(html.indexOf('emitNeutral("lp_viewed")'));
    expect(html).toContain('if (info.checkout === "simulated") window.dispatchEvent(new Event("mmd-tirzepatide-demo-ready"))');
  });
});
