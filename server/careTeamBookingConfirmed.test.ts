import { readFileSync } from "node:fs"; import { createHash as metaLeadScopeCreateHash } from "node:crypto"; import { gunzipSync as metaLeadScopeGunzipSync } from "node:zlib"; import { metaLeadConversionsHistoricalSource, metaLeadConversionsApprovedInventory, metaLeadConversionsNeedsInverse, META_LEAD_CONVERSIONS_SOURCE_PATHS } from "./fixtures/metaLeadConversionsScope"; const metaLeadConversionsHelperSHA = "d34479c6329419bf251177058890f3ac1bbb2d8fd943685846528c717b98afcc"; import { beforeMetaSchedule, metaScheduleApprovedInventory } from "./fixtures/metaScheduleScope"; const metaScheduleHelperSHA = "b9687e0da13457a07b541655bef530808eacdd6c465a50c5104e967625b5c613";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const pageSource = metaLeadConversionsHistoricalSource("client/src/pages/CareTeamBookingConfirmed.tsx", beforeMetaSchedule("client/src/pages/CareTeamBookingConfirmed.tsx", readFileSync(
  resolve(process.cwd(), "client/src/pages/CareTeamBookingConfirmed.tsx"),
  "utf8",
)), s => metaLeadScopeCreateHash("sha256").update(s).digest("hex"), metaLeadConversionsHelperSHA, s => metaLeadScopeGunzipSync(Buffer.from(s, "base64")).toString("utf8"));
const appSource = metaLeadConversionsHistoricalSource("client/src/App.tsx", beforeMetaSchedule("client/src/App.tsx", readFileSync(resolve(process.cwd(), "client/src/App.tsx"), "utf8")), s => metaLeadScopeCreateHash("sha256").update(s).digest("hex"), metaLeadConversionsHelperSHA, s => metaLeadScopeGunzipSync(Buffer.from(s, "base64")).toString("utf8"));
const metaPixelBootstrapSource = metaLeadConversionsHistoricalSource("client/src/lib/metaPixelBootstrap.ts", beforeMetaSchedule("client/src/lib/metaPixelBootstrap.ts", readFileSync(
  resolve(process.cwd(), "client/src/lib/metaPixelBootstrap.ts"),
  "utf8",
)), s => metaLeadScopeCreateHash("sha256").update(s).digest("hex"), metaLeadConversionsHelperSHA, s => metaLeadScopeGunzipSync(Buffer.from(s, "base64")).toString("utf8"));

describe("care-team discovery-call confirmation", () => {
  it("registers a dedicated public confirmation route separate from the discovery-call calendar", () => {
    expect(appSource).toContain('const CareTeamBookingConfirmed = lazy(() => import("@/pages/CareTeamBookingConfirmed"));');
    expect(appSource).toContain('<Route path="/care-team-booking-confirmed" component={CareTeamBookingConfirmed} />');
    expect(appSource).toContain('<Route path="/care-team-booking" component={CareTeamBooking} />');
  });

  it("keeps the scheduled-call headline with the approved gradient and replaces both plain reminders", () => {
    expect(pageSource).not.toContain("Your Free Call Is Confirmed.");
    expect(pageSource).toContain('<h1 className="care-team-gradient-text mt-3 font-serif text-4xl font-bold leading-[1.04] tracking-[-0.035em] sm:text-5xl">');
    expect(pageSource).toContain("Your Free 15-Minute Call Is Scheduled.");
    expect(pageSource).not.toContain("Your free 15-minute call with the MedMethod Direct Care Team has been scheduled.");
    expect(pageSource).toContain("data-care-team-text-confirmation-reminder");
    expect(pageSource).toContain("One quick step to lock in your spot: reply 1 to the text message we just sent you to confirm your appointment.");
    expect(pageSource).not.toContain("Please reply to the text message you&apos;ll receive to confirm your spot.");
    expect(pageSource).toContain("data-care-team-calendar-reminder");
    expect(pageSource).toContain("Add to Google Calendar");
    expect(pageSource).toContain("Add to Apple Calendar");
    expect(pageSource).not.toContain("Don&apos;t forget to add this appointment to your calendar.");
    expect(pageSource).toContain("This free call provides general information only.");
    expect(pageSource).toContain("It does not provide medical advice, diagnosis, or treatment recommendations.");
    expect(pageSource).toContain("Please refer to your appointment confirmation for the scheduled date, time, and call details.");
    expect(pageSource).not.toMatch(/\$50|deposit|payment|physician visit|remaining balance/i);
  });

  it("keeps the guarded dataLayer signal and uses the route-aware Lead Pixel", () => {
    expect(pageSource).toContain('const CARE_TEAM_DISCOVERY_CALL_CONVERSION_STORAGE_KEY =');
    expect(pageSource).toContain('window.sessionStorage.getItem(CARE_TEAM_DISCOVERY_CALL_CONVERSION_STORAGE_KEY)');
    expect(pageSource).toContain('window.sessionStorage.setItem(CARE_TEAM_DISCOVERY_CALL_CONVERSION_STORAGE_KEY, "1")');
    expect(pageSource).toContain('w.dataLayer?.push({ event: "care_team_discovery_call_booked" })');
    expect(pageSource).not.toContain("fbq");
    expect(metaPixelBootstrapSource).toContain('["/care-team-booking-confirmed", "Lead"]');
    expect(metaPixelBootstrapSource).not.toContain('["/care-team-booking-confirmed", "Schedule"]');
    expect(metaPixelBootstrapSource).toContain('"fbq(\'track\', \'Lead\');"');
  });

  it("does not restore the paused provider-dependent Add to Calendar component", () => {
    expect(pageSource).not.toContain("CareTeamAddToCalendar");
    expect(pageSource).not.toContain("Preparing calendar options");
    expect(pageSource).not.toContain("Calendar details are still processing");
  });
});
