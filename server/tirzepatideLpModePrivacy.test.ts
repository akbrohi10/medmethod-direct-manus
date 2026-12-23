import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { TIRZEPATIDE_LP_NETVALVE_ENVIRONMENTS as environments, selectTirzepatideLpNetvalveMode } from "../shared/tirzepatideLpNetvalveEnvironments";
import { applyTirzepatideLpPrivacy, tirzepatideLpContentSecurityPolicy, TIRZEPATIDE_LP_CONTENT_SECURITY_POLICY } from "./tirzepatideLpPrivacy";
import { beforeRedesignGlp1Mode } from "./fixtures/redesignGlp1ModeDelta";

const directives = (policy: string) => new Map(policy.split(";").map(part => {
  const [name, ...values] = part.trim().split(/\s+/);
  return [name, values] as const;
}));
afterEach(() => vi.unstubAllEnvs());

describe("normal Tirzepatide LP secret mode and privacy isolation", () => {
  it.each([undefined, "sandbox"])("defaults only absent mode to Sandbox (%s)", mode => {
    expect(selectTirzepatideLpNetvalveMode(mode)).toBe("sandbox");
    expect(tirzepatideLpContentSecurityPolicy(mode)).toBe(TIRZEPATIDE_LP_CONTENT_SECURITY_POLICY);
  });
  it("uses the official Production REST and separately verified Token Fields origins", () => {
    expect(selectTirzepatideLpNetvalveMode("live")).toBe("live");
    expect(environments.live).toEqual({apiOrigin: "https://api.netvalve.com", sdkOrigin: "https://tokenfield.netvalve.com"});
    expect(Object.isFrozen(environments)).toBe(true);
    expect(Object.isFrozen(environments.live)).toBe(true);
  });
  it.each(["", "Live", "SANDBOX", " live", "sandbox ", "production", "live\n", "undefined"])("fails closed on unsupported configured mode %j", mode => {
    expect(() => selectTirzepatideLpNetvalveMode(mode)).toThrow("Checkout mode is unavailable.");
    const policy = tirzepatideLpContentSecurityPolicy(mode);
    expect(policy).not.toContain("netvalve");
    expect(directives(policy).get("frame-src")).toEqual(["'none'"]);
  });
  it.each(["sandbox", "live"] as const)("allows only the exact %s hosted-field origin", mode => {
    const policy = tirzepatideLpContentSecurityPolicy(mode);
    for (const directive of ["script-src", "connect-src", "frame-src"]) {
      const values = directives(policy).get(directive)!;
      expect(values.filter(value => value.startsWith("https://"))).toEqual([environments[mode].sdkOrigin]);
      expect(values).not.toContain(environments[mode === "live" ? "sandbox" : "live"].sdkOrigin);
      expect(values).not.toContain(environments[mode].apiOrigin);
      expect(values).not.toContain("*");
    }
    expect(policy).not.toMatch(/hotjar|contentsquare|facebook|sentry|report-uri|report-to|unsafe-eval/);
    expect(directives(policy).get("form-action")).toEqual(["'self'"]);
    expect(directives(policy).get("img-src")).toEqual(["'self'", "data:"]);
  });
  it("uses the secret mode on the existing scoped normal-page privacy call", () => {
    vi.stubEnv("TIRZ_LP_NETVALVE_MODE", "live");
    const setHeader = vi.fn();
    applyTirzepatideLpPrivacy({setHeader});
    expect(setHeader).toHaveBeenCalledTimes(1);
    expect(setHeader).toHaveBeenCalledWith("Content-Security-Policy", tirzepatideLpContentSecurityPolicy("live"));
  });
  it("does not grant Production hosts to the shared redesign Sandbox constant", () => {
    vi.stubEnv("TIRZ_LP_NETVALVE_MODE", "live");
    expect(TIRZEPATIDE_LP_CONTENT_SECURITY_POLICY).toContain(environments.sandbox.sdkOrigin);
    expect(TIRZEPATIDE_LP_CONTENT_SECURITY_POLICY).not.toContain(environments.live.sdkOrigin);
    const source = beforeRedesignGlp1Mode("server/redesignGlp1Routes.ts", readFileSync(new URL("./redesignGlp1Routes.ts", import.meta.url), "utf8"));
    expect(source).toContain('import { TIRZEPATIDE_LP_CONTENT_SECURITY_POLICY } from "./tirzepatideLpPrivacy"');
    expect(source).not.toContain("tirzepatideLpContentSecurityPolicy");
  });
});
