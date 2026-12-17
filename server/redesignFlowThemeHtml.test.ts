import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { injectRedesignFlowTheme, REDESIGN_FLOW_THEME_SCRIPT, REDESIGN_FLOW_THEME_STYLE } from "./redesignFlowThemeHtml";
import { redesignThemeIntegrationFixture, removeApprovedRedesignThemeIntegration } from "./fixtures/redesign-flow-theme-integration";
import { beforeThankYouIntakeUpdate } from "./fixtures/thankYouIntakeUpdate";

const root = path.resolve(import.meta.dirname, "..");
describe("Color-only response bootstrap", () => {
  const original = '<!doctype html><html><head class="original"><meta charset="utf-8"><script id="tracking">window.original=true</script><style>.x{color:pink}</style></head><body><a href="/care-team-booking?x=%2F#original">Original CTA</a><form action="/unchanged"><input name="original"></form></body></html>';
  it("adds only synchronous script and scoped stylesheet around unchanged head bytes", () => {
    const result = injectRedesignFlowTheme(original);
    expect(result).toBe(original.replace('<head class="original">', `<head class="original">\n${REDESIGN_FLOW_THEME_SCRIPT}`).replace('</head>', `${REDESIGN_FLOW_THEME_STYLE}\n</head>`));
    expect(result.replace(`\n${REDESIGN_FLOW_THEME_SCRIPT}`, "").replace(`${REDESIGN_FLOW_THEME_STYLE}\n`, "")).toBe(original);
    expect(result.indexOf(REDESIGN_FLOW_THEME_SCRIPT)).toBeLessThan(result.indexOf('id="tracking"'));
    expect(result.indexOf(REDESIGN_FLOW_THEME_STYLE)).toBeGreaterThan(result.indexOf('</style>'));
    expect(REDESIGN_FLOW_THEME_SCRIPT).not.toMatch(/async|defer|type=/);
  });
  it("is idempotent", () => expect(injectRedesignFlowTheme(injectRedesignFlowTheme(original))).toBe(injectRedesignFlowTheme(original)));
  it("does not replace content when no head exists", () => expect(injectRedesignFlowTheme('<p>Unchanged fragment</p>')).toBe('<p>Unchanged fragment</p>'));
  it("handles uppercase head syntax", () => expect(injectRedesignFlowTheme('<HEAD><TITLE>Original</TITLE></HEAD>')).toContain(REDESIGN_FLOW_THEME_SCRIPT));
});

describe("Exact reviewed integration delta", () => {
  it("pins the pre-theme checkpoint and the twelve allowed color-only production integrations", () => {
    expect(redesignThemeIntegrationFixture.baseline).toBe("057423e9b0ab2760ca61f034e609661cff6fa653");
    expect(Object.keys(redesignThemeIntegrationFixture.files)).toEqual(["client/index.html", "client/src/App.tsx", "client/src/components/home1/PayPalPaymentForm.tsx", "client/src/components/home1/StripePaymentForm.tsx", "server/_core/index.ts", "server/redesignPreview.ts", "client/src/components/home1/LpConsultationModal2.tsx", "client/src/pages/ThankYou.tsx", "client/src/pages/CareTeamBookingConfirmed.tsx", "client/src/pages/ThanksPayment.tsx", "client/src/pages/CareTeamBooking.tsx", "client/weight-loss-intake.html"]);
  });
  it.each(Object.keys(redesignThemeIntegrationFixture.files))("restores all original bytes outside approved theme seams: %s", file => {
    const source = beforeThankYouIntakeUpdate(file, readFileSync(path.join(root, file), "utf8"));
    expect(removeApprovedRedesignThemeIntegration(file, source)).not.toBe(source);
    expect(() => removeApprovedRedesignThemeIntegration(file, source + "\n")).toThrow("Unrecorded");
  });
  it("leaves shared payment defaults and callbacks outside the color-only seams", () => {
    for (const file of ["client/src/components/home1/PayPalPaymentForm.tsx", "client/src/components/home1/StripePaymentForm.tsx"]) {
      const current = readFileSync(path.join(root, file), "utf8");
      const original = removeApprovedRedesignThemeIntegration(file, current);
      expect(current).toContain('const BRAND_PINK = "#E8339E";');
      expect(original).toContain('const BRAND_PINK = "#E8339E";');
      expect(current).toContain("isRedesignFlowTheme() ?");
    }
  });
  it("keeps the booking wordmark intrinsic dimensions and pinned color-only copy", () => {
    const logo = readFileSync(path.join(root, "client/public/assets/redesign-care-team-logo.png"));
    expect(logo.subarray(1, 4).toString()).toBe("PNG");
    expect([logo.readUInt32BE(16), logo.readUInt32BE(20)]).toEqual([1536, 321]);
    expect(createHash("sha256").update(logo).digest("hex")).toBe("9bb543f31469ac7b59c842dd745d5886b81d3d8cf2d91d3aea198fb313ae1971");
    const booking = readFileSync(path.join(root, "client/src/pages/CareTeamBooking.tsx"), "utf8");
    expect(booking).toContain('src={isRedesignFlowTheme() ? "/assets/redesign-care-team-logo.png" : LOGO}');
    expect(booking).toContain('const LOGO = "/manus-storage/medmethod-logo-navbar_99a2ea82.png";');
  });
  it("preserves standalone weight-loss intake sendFile headers, range and conditional-response handling", () => {
    const core = readFileSync(path.join(root, "server/_core/index.ts"), "utf8");
    expect(core).toContain('app.get(["/weight-loss-intake", "/weight-loss-intake/"], (_req, res) => {\n    res.sendFile(weightLossIntakeHtml);\n  });');
    const html = readFileSync(path.join(root, "client/weight-loss-intake.html"), "utf8");
    expect(html.split("data-mmd-redesign-flow-theme")).toHaveLength(3);
    const original = removeApprovedRedesignThemeIntegration("client/weight-loss-intake.html", html);
    expect(html.replace(`  ${REDESIGN_FLOW_THEME_SCRIPT}\n`, "").replace(`  ${REDESIGN_FLOW_THEME_STYLE.slice(0, -1)} />\n`, "")).toBe(original);
  });
});
