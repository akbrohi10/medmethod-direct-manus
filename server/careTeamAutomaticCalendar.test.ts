import { afterEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { transformSync } from "esbuild";
import { CARE_TEAM_APPOINTMENT_HANDOFF_KEY, careTeamProviderAppointment, careTeamProviderInstant } from "../client/src/pages/CareTeamBooking";
import { careTeamReadAppointmentHandoff, careTeamLocalCalendarTime, careTeamGoogleCalendarUrl, careTeamCalendarFile } from "../client/src/pages/CareTeamBookingConfirmed";
import { isVerifiedCareTeamBookingSuccess } from "../client/src/lib/metaLeadProviderSuccess";
import { CARE_TEAM_BOOKING_CONFIRMATION_PATH, CARE_TEAM_CALENDAR_ORIGIN, getCareTeamConfirmationRedirectTarget } from "../client/src/lib/careTeamBookingRedirect";
import { redesignThemeIntegrationFixture, removeApprovedRedesignThemeIntegration } from "./fixtures/redesign-flow-theme-integration";

const root = new URL("../", import.meta.url);
const bookingPath = "client/src/pages/CareTeamBooking.tsx";
const confirmedPath = "client/src/pages/CareTeamBookingConfirmed.tsx";
const read = (path: string) => {
  const value = readFileSync(new URL(path, root), "utf8");
  return path in redesignThemeIntegrationFixture.files ? removeApprovedRedesignThemeIntegration(path, value) : value;
};
const old = (path: string) => execFileSync("git", ["show", `8f57272b:${path}`], { cwd: root, encoding: "utf8" });
const booking = read(bookingPath), confirmed = read(confirmedPath);
const previousZone = process.env.TZ;
afterEach(() => { vi.restoreAllMocks(); if (previousZone === undefined) delete process.env.TZ; else process.env.TZ = previousZone; });
const start = Date.parse("2026-12-08T14:30:00Z"), end = start + 15 * 60_000;
const sticky = (appointment: unknown, fingerprint = "QA-FINGERPRINT") => ["set-sticky-contacts", "_ud", JSON.stringify({ appointment, first_name: "Test", email: "test+calendar@example.com", phone: "+15555550100" }), "QA-LOCATION", fingerprint];
const complete = (fingerprint = "QA-FINGERPRINT", calendarId = "18sbmUpLKjc7pcLE8jdN") => ["msgsndr-booking-complete", { fingerprint, calendarId }];
function storage() {
  const values = new Map<string, string>();
  return { values, getItem: (key: string) => values.get(key) ?? null, setItem: (key: string, value: string) => values.set(key, value), removeItem: (key: string) => values.delete(key) };
}
function harness() {
  const state = storage(), frame = {}, assign = vi.fn(), arm = vi.fn();
  let listener: (event: unknown) => void = () => {};
  const window = { sessionStorage: state, location: { assign }, addEventListener: (_: string, fn: typeof listener) => { listener = fn; }, removeEventListener: vi.fn() };
  const prefix = "  useEffect(() => {";
  const first = booking.indexOf(prefix) + prefix.length;
  const body = booking.slice(first, booking.indexOf("  }, []);", first));
  const js = transformSync(body, { loader: "ts", target: "es2022" }).code;
  const run = new Function("window", "document", "calendarRef", "bookingCompletedRef", "CARE_TEAM_APPOINTMENT_HANDOFF_KEY", "CALENDAR_HANDOFF_TTL_MS", "careTeamProviderAppointment", "isVerifiedCareTeamBookingSuccess", "CARE_TEAM_CALENDAR_ORIGIN", "CARE_TEAM_BOOKING_CONFIRMATION_PATH", "getCareTeamConfirmationRedirectTarget", "armExternalMetaLead", js);
  const cleanup = run(window, { querySelector: () => ({}) }, { current: { contentWindow: frame } }, { current: false }, CARE_TEAM_APPOINTMENT_HANDOFF_KEY, 600_000, careTeamProviderAppointment, isVerifiedCareTeamBookingSuccess, CARE_TEAM_CALENDAR_ORIGIN, CARE_TEAM_BOOKING_CONFIRMATION_PATH, getCareTeamConfirmationRedirectTarget, arm);
  return { state, assign, arm, cleanup, send: (data: unknown, origin = CARE_TEAM_CALENDAR_ORIGIN, source = frame) => listener({ data, origin, source }) };
}

describe("automatic care-team calendar handoff", () => {
  it("preserves every booking-page visual byte and confirmation markup outside the calendar section", () => {
    const visual = (source: string) => source.slice(source.indexOf("  return (\n    <div"));
    expect(visual(booking)).toBe(visual(old(bookingPath)));
    const content = (source: string) => {
      const rendered = source.slice(source.indexOf("  return (\n    <>"));
      const from = rendered.indexOf("            <section data-care-team-calendar-reminder");
      const to = rendered.indexOf("            <section data-care-team-masterclass");
      return rendered.slice(0, from) + rendered.slice(to);
    };
    expect(content(confirmed)).toBe(content(old(confirmedPath)));
  });
  it("keeps all other production files unchanged from the follow-up baseline", () => {
    const changed = execFileSync("git", ["diff", "--name-only", "8f57272b", "--", "client", "server", "shared", "drizzle"], { cwd: root, encoding: "utf8" }).split("\n").filter(path => path && !path.endsWith(".test.ts"));
    expect(changed).toEqual([bookingPath, confirmedPath]);
    for (const path of ["client/src/pages/Masterclass3.tsx", "client/src/pages/Masterclass4.tsx", "client/src/lib/metaLeadProviderSuccess.ts", "client/src/lib/careTeamBookingRedirect.ts", "server/careTeamConfirmationPrivacy.ts", "server/crawlerMiddleware.ts", "client/src/App.tsx", "client/index.html", "client/src/index.css"]) expect(read(path)).toBe(old(path));
  });
  it("parses explicit-offset ISO instants rather than assuming a device timezone", () => {
    process.env.TZ = "Asia/Kolkata";
    expect(careTeamProviderInstant("2026-12-08T09:30:00-05:00")).toBe(start);
    expect(careTeamProviderInstant("2026-12-08T14:30:00Z")).toBe(start);
  });
  it("parses the actual provider English 12-hour and 24-hour browser-local formatting", () => {
    process.env.TZ = "America/New_York";
    expect(careTeamProviderInstant("Tue, Dec 8, 2026 9:30 AM")).toBe(start);
    expect(careTeamProviderInstant("Tue, Dec 08, 2026 09:30")).toBe(start);
    expect(careTeamProviderInstant("Tue, Dec 8, 2026 12:00 PM")).toBe(Date.parse("2026-12-08T17:00:00Z"));
    expect(careTeamProviderInstant("Tue, Dec 8, 2026 12:00 AM")).toBe(Date.parse("2026-12-08T05:00:00Z"));
  });
  it("resolves the same provider clock format using the actual summer offset", () => {
    process.env.TZ = "America/New_York";
    expect(careTeamProviderInstant("Tue, Jul 7, 2026 9:30 AM")).toBe(Date.parse("2026-07-07T13:30:00Z"));
    expect(careTeamProviderInstant("2026-11-01T01:30:00-05:00")).toBe(Date.parse("2026-11-01T06:30:00Z"));
  });
  it("rejects malformed, ambiguous or invalid times and unsupported locale formats", () => {
    process.env.TZ = "America/New_York";
    for (const value of [null, 123, "", "2026-02-30T10:00:00Z", "2026-12-08T24:00:00Z", "2026-12-08T14:30", "Tue, Dec 8, 2026 13:00 PM", "Mon, Dec 8, 2026 9:30 AM", "Sun, Nov 1, 2026 1:30 AM", "Sun, Mar 8, 2026 2:30 AM", "Mar, Dic 8, 2026 9:30 AM"]) expect(careTeamProviderInstant(value)).toBeNull();
  });
  it("extracts only start/end from the actual sticky message", () => {
    expect(careTeamProviderAppointment(sticky({ start_time: "2026-12-08T14:30:00Z", end_time: "2026-12-08T14:45:00Z" }))).toEqual({ start, end });
  });
  it("computes exactly 15 minutes only when an end time is absent", () => {
    for (const end_time of [undefined, null, ""]) expect(careTeamProviderAppointment(sticky({ start_time: "2026-12-08T14:30:00Z", end_time }))).toEqual({ start, end });
  });
  it("uses the exposed end time, but refuses an invalid or reversed end", () => {
    expect(careTeamProviderAppointment(sticky({ start_time: "2026-12-08T14:30:00Z", end_time: "2026-12-08T14:50:00Z" }))).toEqual({ start, end: end + 5 * 60_000 });
    for (const end_time of ["garbage", "2026-12-08T14:20:00Z", "2026-12-09T14:45:00Z"]) expect(careTeamProviderAppointment(sticky({ start_time: "2026-12-08T14:30:00Z", end_time }))).toBeNull();
  });
  it("rejects wrong sticky message shape, iframe identity record and absent appointment", () => {
    for (const data of [null, [], ["set-sticky-contacts", "embedded_iframe_x", "x", "loc", "fp"], ["set-sticky-contacts", "_ud", "{", "loc", "fp"], ["set-sticky-contacts", "_ud", JSON.stringify({ appointment: [] }), "loc", "fp"], sticky({ start_time: "2026-12-08T14:30:00Z" }, "")]) expect(careTeamProviderAppointment(data)).toBeNull();
  });
  it("does not persist or navigate on sticky-contact data alone", () => {
    const h = harness(); h.send(sticky({ start_time: "2026-12-08T14:30:00Z" }));
    expect(h.state.values.size).toBe(0); expect(h.assign).not.toHaveBeenCalled(); expect(h.arm).not.toHaveBeenCalled();
  });
  it("stores only numeric times/expiry after the matching verified completion and uses the unchanged bare redirect", () => {
    const now = Date.now(); vi.spyOn(Date, "now").mockReturnValue(now);
    const h = harness(); h.send(sticky({ start_time: "2026-12-08T14:30:00Z", end_time: "2026-12-08T14:45:00Z" })); h.send(complete());
    const raw = h.state.getItem(CARE_TEAM_APPOINTMENT_HANDOFF_KEY)!;
    expect(JSON.parse(raw)).toEqual({ version: 1, start, end, expiresAt: now + 600_000 });
    expect(raw).not.toMatch(/Test|calendar@example|5555550100|fingerprint|contact|QA-/);
    expect(h.assign).toHaveBeenCalledOnce();
    expect(h.assign).toHaveBeenCalledWith("/care-team-booking-confirmed");
    expect(h.arm).toHaveBeenCalledOnce();
    expect(h.arm).toHaveBeenCalledWith("/care-team-booking-confirmed");
    h.send(complete()); expect(h.assign).toHaveBeenCalledTimes(1);
  });
  it("rejects wrong origins, wrong frames and wrong calendar completions", () => {
    const h = harness();
    h.send(sticky({ start_time: "2026-12-08T14:30:00Z" }), "https://evil.example");
    h.send(complete(), "https://evil.example");
    h.send(sticky({ start_time: "2026-12-08T14:30:00Z" }), CARE_TEAM_CALENDAR_ORIGIN, {});
    h.send(complete(), CARE_TEAM_CALENDAR_ORIGIN, {});
    h.send(complete("QA-FINGERPRINT", "different-calendar"));
    expect(h.state.values.size).toBe(0); expect(h.assign).not.toHaveBeenCalled();
  });
  it("uses the manual fallback on mismatched fingerprint or no appointment data", () => {
    for (const withData of [false, true]) {
      const h = harness(); if (withData) h.send(sticky({ start_time: "2026-12-08T14:30:00Z" }, "OTHER-FINGERPRINT"));
      h.send(complete()); expect(h.state.values.size).toBe(0); expect(h.assign).toHaveBeenCalledOnce();
    }
  });
  it("discards outdated pending messages and malformed replacement data", () => {
    const clock = vi.spyOn(Date, "now").mockReturnValue(1_000);
    const h = harness(); h.send(sticky({ start_time: "2026-12-08T14:30:00Z" })); clock.mockReturnValue(121_001); h.send(complete()); expect(h.state.values.size).toBe(0);
    const next = harness(); next.send(sticky({ start_time: "2026-12-08T14:30:00Z" })); next.send(sticky({ start_time: "invalid" })); next.send(complete()); expect(next.state.values.size).toBe(0);
  });
  it("rejects a pending time when the device clock rolls backward", () => {
    const clock = vi.spyOn(Date, "now").mockReturnValue(10_000);
    const h = harness(); h.send(sticky({ start_time: "2026-12-08T14:30:00Z" })); clock.mockReturnValue(9_000); h.send(complete());
    expect(h.state.values.size).toBe(0); expect(h.assign).toHaveBeenCalledOnce();
  });
  it("keeps a legacy navigation-only redirect from authorizing calendar prefill or Meta Lead", () => {
    const h = harness(); h.send(sticky({ start_time: "2026-12-08T14:30:00Z" })); h.send(["modify-parent-url", "https://medmethoddirect.com/care-team-booking-confirmed"]);
    expect(h.assign).toHaveBeenCalledOnce(); expect(h.arm).not.toHaveBeenCalled(); expect(h.state.values.size).toBe(0);
  });
  it("never blocks confirmation when sessionStorage is unavailable", () => {
    const h = harness(); h.state.setItem = () => { throw new Error("storage blocked"); };
    h.send(sticky({ start_time: "2026-12-08T14:30:00Z" })); expect(() => h.send(complete())).not.toThrow(); expect(h.assign).toHaveBeenCalledOnce();
  });
  it("reads only a valid bounded-expiry handoff and returns no other stored fields", () => {
    const s = storage(), now = Date.now();
    s.setItem(CARE_TEAM_APPOINTMENT_HANDOFF_KEY, JSON.stringify({ version: 1, start, end, expiresAt: now + 600_000, extra: "not returned" }));
    expect(careTeamReadAppointmentHandoff(s, now)).toEqual({ start, end });
  });
  it("keeps initial reads pure for StrictMode and falls back when storage access fails", () => {
    const s = storage(), now = Date.now();
    s.setItem(CARE_TEAM_APPOINTMENT_HANDOFF_KEY, JSON.stringify({ version: 1, start, end, expiresAt: now + 600_000 }));
    expect(careTeamReadAppointmentHandoff(s, now)).toEqual({ start, end });
    expect(careTeamReadAppointmentHandoff(s, now)).toEqual({ start, end });
    expect(s.values.size).toBe(1);
    expect(careTeamReadAppointmentHandoff({ getItem() { throw new Error("blocked"); } }, now)).toBeNull();
  });
  it("rejects expired, invalid or far-future handoff records", () => {
    const s = storage(), now = Date.now();
    for (const record of [null, { version: 2, start, end, expiresAt: now+1000 }, { version: 1, start, end, expiresAt: now }, { version: 1, start, end, expiresAt: now+600_001 }, { version: 1, start: "date", end, expiresAt: now+1000 }, { version: 1, start, end: start, expiresAt: now+1000 }]) {
      s.setItem(CARE_TEAM_APPOINTMENT_HANDOFF_KEY, JSON.stringify(record)); expect(careTeamReadAppointmentHandoff(s, now)).toBeNull();
    }
    s.setItem(CARE_TEAM_APPOINTMENT_HANDOFF_KEY, "{"); expect(careTeamReadAppointmentHandoff(s, now)).toBeNull();
  });
  it("shows the received instant in the same device zone used by the manual field", () => {
    process.env.TZ = "America/New_York"; expect(careTeamLocalCalendarTime(start)).toBe("2026-12-08T09:30");
    process.env.TZ = "Asia/Kolkata"; expect(careTeamLocalCalendarTime(start)).toBe("2026-12-08T20:00");
  });
  it("uses the actual supplied end for both calendar providers", () => {
    const finish = new Date(end + 5 * 60_000);
    expect(new URL(careTeamGoogleCalendarUrl(new Date(start), finish)).searchParams.get("dates")).toBe("20261208T143000Z/20261208T145000Z");
    expect(careTeamCalendarFile(new Date(start), new Date(), finish)).toContain("DTEND:20261208T145000Z\r\n");
  });
  it("keeps automatic instants exact until the visitor edits the field and consumes storage after mount", () => {
    expect(confirmed).toContain("!!automaticAppointment && !calendarEdited");
    expect(confirmed).toContain("new Date(automaticAppointment.start)");
    expect(confirmed).toContain("new Date(automaticAppointment.end)");
    expect(confirmed).toContain("setCalendarEdited(true)");
    expect(confirmed).toContain("window.sessionStorage.removeItem(CARE_TEAM_APPOINTMENT_HANDOFF_KEY)");
    expect(confirmed).not.toMatch(/location\.(?:search|hash)|fingerprint|contactId/);
    expect(booking).not.toContain("localStorage");
  });
});
