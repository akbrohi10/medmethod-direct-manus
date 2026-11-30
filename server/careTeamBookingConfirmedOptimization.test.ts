import { afterEach, describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { careTeamCalendarStart, careTeamGoogleCalendarUrl, careTeamCalendarFile } from "../client/src/pages/CareTeamBookingConfirmed";

const root = new URL("../", import.meta.url);
const pagePath = "client/src/pages/CareTeamBookingConfirmed.tsx";
const read = (path: string) => readFileSync(new URL(path, root), "utf8");
const old = (path: string) => execFileSync("git", ["show", `3a1a4d23:${path}`], { cwd: root, encoding: "utf8" });
const page = read(pagePath);
const originalZone = process.env.TZ;
afterEach(() => { if (originalZone === undefined) delete process.env.TZ; else process.env.TZ = originalZone; });

const utcStart = () => new Date("2026-12-08T14:30:00Z");

describe("care-team confirmation optimization only", () => {
  it("allows only the approved two-page calendar handoff follow-up in production", () => {
    const changed = execFileSync("git", ["diff", "--name-only", "8f57272b", "--", "client", "server", "shared", "drizzle"], { cwd: root, encoding: "utf8" }).split("\n");
    const untracked = execFileSync("git", ["ls-files", "--others", "--exclude-standard", "--", "client", "server", "shared", "drizzle"], { cwd: root, encoding: "utf8" }).split("\n");
    expect([...changed, ...untracked].filter(path => path && !path.endsWith(".test.ts") && !path.endsWith("Baseline.ts") && !path.startsWith("server/fixtures/"))).toEqual(["client/src/pages/CareTeamBooking.tsx", pagePath]);
    for (const path of ["client/src/pages/Masterclass3.tsx", "client/src/pages/Masterclass4.tsx", "client/src/lib/careTeamBookingRedirect.ts", "client/src/lib/metaLeadProviderSuccess.ts", "client/src/App.tsx", "client/src/index.css", "client/index.html", "server/careTeamConfirmationPrivacy.ts", "server/crawlerMiddleware.ts"]) expect(read(path)).toBe(old(path));
  });
  it("preserves every required line and the existing read-more and phone destinations", () => {
    for (const text of ["Your Free 15-Minute Call Is Scheduled.", "What to expect", "A Care Team member can answer general questions about the MedMethod Direct program, scheduling, and whether it may be a good fit.", "This free call provides general information only. It does not provide medical advice, diagnosis, or treatment recommendations.", "Please refer to your appointment confirmation for the scheduled date, time, and call details.", "Read More About Dr. Jumana Al-Deek", "Questions? Call us at", "(888) 362-7011"]) {
      expect(old(pagePath)).toContain(text);
      expect(page).toContain(text);
    }
    expect(page).toMatch(/href="\/"\s+className="care-team-gradient-button[\s\S]*?Read More About Dr\. Jumana Al-Deek/);
    expect(page).toContain('href="tel:+18883627011"');
  });
  it("uses the exact highlighted reply-1 step and removes the former plain prompts", () => {
    expect(page.split("One quick step to lock in your spot: reply 1 to the text message we just sent you to confirm your appointment.")).toHaveLength(2);
    expect(page).not.toContain("Please reply to the text message you&apos;ll receive to confirm your spot.");
    expect(page).not.toContain("Don&apos;t forget to add this appointment to your calendar.");
    expect(page).toContain("bg-[#FDF2F8]");
  });
  it("uses the exact brand gradient with V4-style scoped fallbacks and deep-purple accents", () => {
    expect(page).toContain("linear-gradient(to right, #E2388E 0%, #7A1E7E 100%)");
    expect(page).toContain("linear-gradient(to bottom, #FDF2F8 0%, #FFFFFF 520px)");
    expect(page).toContain("background-clip: text;");
    expect(page).toContain("color: #FFFFFF;");
    expect(page).toContain("@media (forced-colors: active)");
    expect(page).toContain("color: CanvasText;");
    for (const selector of page.matchAll(/^\s*(\[data-care-team-booking-confirmed\][^{]+)\{/gm)) expect(selector[1]).toMatch(/^\[data-care-team-booking-confirmed\] /);
  });
  it("keeps the required section order and one masterclass iframe with no autoplay", () => {
    const positions = ["Your Free 15-Minute Call Is Scheduled.", "One quick step to lock in your spot:", "What to expect", "<section data-care-team-calendar-reminder", "<section data-care-team-masterclass", "Read More About Dr. Jumana Al-Deek", "Questions? Call us at", "<footer"].map(text => page.indexOf(text));
    expect(positions.every(position => position >= 0)).toBe(true);
    expect(positions).toEqual([...positions].sort((a, b) => a - b));
    expect(page).toContain("BEFORE YOUR CALL");
    expect(page).toContain("Watch Dr. Al-Deek&apos;s Masterclass");
    expect(page).toContain("Most patients watch this before their call — it answers the questions everyone asks, so your 15 minutes can focus on you.");
    expect(page.match(/<iframe\b/g)).toHaveLength(1);
    expect(page).toContain('src="https://www.youtube-nocookie.com/embed/UNYMLkd61z8?rel=0&playsinline=1"');
    expect(page).not.toMatch(/autoplay|autoPlay|enablejsapi/);
  });
  it("leaves the original guarded tracking effect byte-identical and adds no tracking calls", () => {
    const effect = (s: string) => { const start = s.indexOf("  useEffect(() => {\n    if (careTeamDiscoveryCallConversionTracked)"); return s.slice(start, s.indexOf("  }, []);", start) + "  }, []);".length); };
    expect(effect(page)).toBe(effect(old(pagePath)));
    expect(page).not.toMatch(/fbq\(|hj\(|gtag\(|identify\(|fetch\(/);
    expect(page.match(/dataLayer\?\.push/g)).toHaveLength(1);
  });
  it("preserves the manual fallback and avoids appointment details in queries, hashes or provider identifiers", () => {
    expect(page).toContain('useState("")');
    expect(page).toContain("Your appointment date and time aren&apos;t passed to this page.");
    expect(page).toContain("Intl.DateTimeFormat().resolvedOptions().timeZone");
    expect(page).not.toMatch(/location\.(?:search|hash)|fingerprint|calendarId/);
    expect(page).toContain('data-hj-suppress data-cs-mask');
    expect(page).toContain('type="datetime-local"');
    expect(page).toContain("Enter the appointment date and time from your confirmation text first.");
  });
  it("builds the Google template with only the generic title and exact 15-minute UTC boundaries", () => {
    const url = new URL(careTeamGoogleCalendarUrl(utcStart()));
    expect(url.origin).toBe("https://calendar.google.com");
    expect(url.pathname).toBe("/calendar/render");
    expect(Object.fromEntries(url.searchParams)).toEqual({ action: "TEMPLATE", text: "MedMethod Direct Discovery Call", dates: "20261208T143000Z/20261208T144500Z" });
  });
  it("builds a valid private one-event ICS with matching UTC times and CRLF lines", () => {
    const ics = careTeamCalendarFile(utcStart(), new Date("2026-12-01T10:00:00Z"));
    expect(ics).toContain("DTSTAMP:20261201T100000Z\r\n");
    expect(ics).toContain("DTSTART:20261208T143000Z\r\nDTEND:20261208T144500Z\r\n");
    expect(ics).toContain("SUMMARY:MedMethod Direct Discovery Call\r\nCLASS:PRIVATE");
    expect(ics).toContain("UID:discovery-call-20261208T143000Z@medmethoddirect.com");
    expect(ics).toContain("VERSION:2.0");
    expect(ics.match(/BEGIN:VEVENT/g)).toHaveLength(1);
    expect(ics.endsWith("END:VCALENDAR\r\n")).toBe(true);
    expect(ics.replace(/\r\n/g, "")).not.toMatch(/[\r\n]/);
    expect(ics).not.toMatch(/ATTENDEE|ORGANIZER|email|phone|fingerprint|patient|symptom/);
  });
  it("handles midnight and year rollover by adding 15 actual minutes", () => {
    const url = new URL(careTeamGoogleCalendarUrl(new Date("2026-12-31T23:55:00Z")));
    expect(url.searchParams.get("dates")).toBe("20261231T235500Z/20270101T001000Z");
  });
  it("parses visitor-entered UTC-device local time without an assumed date", () => {
    process.env.TZ = "UTC";
    expect(careTeamCalendarStart("2026-12-08T14:30")?.toISOString()).toBe("2026-12-08T14:30:00.000Z");
    expect(careTeamCalendarStart("")).toBeNull();
  });
  it("uses the device zone for winter and summer times", () => {
    process.env.TZ = "America/New_York";
    expect(careTeamCalendarStart("2026-12-08T09:30")?.toISOString()).toBe("2026-12-08T14:30:00.000Z");
    expect(careTeamCalendarStart("2026-07-08T09:30")?.toISOString()).toBe("2026-07-08T13:30:00.000Z");
  });
  it("rejects missing, malformed and normalized invalid dates", () => {
    process.env.TZ = "UTC";
    for (const input of ["", "2026-12-08", "2026-12-08T14:30Z", "2026-02-30T10:00", "2026-13-01T10:00", "2026-12-08T24:00", "2026-12-08T12:60", "2026-1-1T01:00", "1999-12-08T10:00"]) expect(careTeamCalendarStart(input)).toBeNull();
  });
  it("refuses nonexistent or ambiguous DST clock-change times instead of guessing", () => {
    process.env.TZ = "America/New_York";
    expect(careTeamCalendarStart("2026-03-08T02:30")).toBeNull();
    expect(careTeamCalendarStart("2026-11-01T01:30")).toBeNull();
    expect(careTeamCalendarStart("2026-11-01T03:30")?.toISOString()).toBe("2026-11-01T08:30:00.000Z");
  });
});
