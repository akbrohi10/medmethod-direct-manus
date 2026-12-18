import { readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import fixture from "./fixtures/thank-you-booking-notice.json";
import { beforeThankYouBookingNotice } from "./fixtures/thankYouBookingNotice";
import { beforeThankYouBookingHistoryGate } from "./fixtures/thankYouBookingHistoryGate";

const source = beforeThankYouBookingHistoryGate(fixture.path, readFileSync(fixture.path, "utf8"));
const baseline = execFileSync("git", ["show", `${fixture.baseline}:${fixture.path}`], { encoding: "utf8" });
const copy = "Booking for today? Please complete your intake before your appointment. If it isn't finished by then, we'll need to reschedule you.";

function luminance(hex: string): number {
  const rgb = hex.match(/[0-9a-f]{2}/gi)!.map(value => parseInt(value, 16) / 255)
    .map(value => value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4);
  return 0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2];
}

describe("static same-day booking reminder scope", () => {
  it("pins the shipped page and reverses exactly one approved insertion", () => {
    expect(createHash("sha256").update(source).digest("hex")).toBe(fixture.afterSHA);
    expect(source.slice(fixture.start, fixture.end)).toBe(fixture.insertion);
    expect(beforeThankYouBookingNotice(fixture.path, source)).toBe(baseline);
    expect(createHash("sha256").update(baseline).digest("hex")).toBe(fixture.beforeSHA);
  });
  it("shows the exact copy once immediately above the unchanged iframe", () => {
    expect(source.split(copy)).toHaveLength(2);
    expect(source.slice(fixture.end)).toMatch(/^            <iframe\n              data-appointment-calendar-embed/);
    expect(fixture.insertion).toContain('role="note"');
    expect(fixture.insertion).toContain("data-same-day-booking-notice");
    expect(fixture.insertion).not.toMatch(/hidden|role="alert"|<input|<button|onChange|onClick|bookingComplete|sameDay|Date\(|fetch\(/);
  });
  it("uses readable mobile typography and calm green styling with AA text contrast", () => {
    expect(fixture.insertion).toContain('className="text-sm leading-relaxed"');
    expect(fixture.insertion).toContain('fontFamily: "Montserrat, sans-serif"');
    expect(fixture.insertion).toContain('backgroundColor: "#F0F8F5"');
    expect(fixture.insertion).toContain('borderColor: "#CDE3D8"');
    expect(fixture.insertion).toContain('color: "#24584A"');
    expect((luminance("F0F8F5") + 0.05) / (luminance("24584A") + 0.05)).toBeGreaterThanOrEqual(4.5);
  });
  it("leaves all existing page logic, tracking, calendar and intake markup byte-identical", () => {
    expect(source.slice(0, fixture.start) + source.slice(fixture.end)).toBe(baseline);
    for (const path of ["client/src/lib/metaScheduleBooking.ts", "client/public/meta-lead.js"]) {
      expect(readFileSync(path, "utf8")).toBe(execFileSync("git", ["show", `${fixture.baseline}:${path}`], { encoding: "utf8" }));
    }
  });
  it.each(["\n", " ", "// unrecorded\n"])("rejects unrecorded source changes %j", extra => {
    expect(() => beforeThankYouBookingNotice(fixture.path, source + extra)).toThrow("Unrecorded");
  });
  it("passes only the exact saved baseline and unrelated paths unchanged", () => {
    expect(beforeThankYouBookingNotice(fixture.path, baseline)).toBe(baseline);
    expect(beforeThankYouBookingNotice("other.tsx", "other")).toBe("other");
  });
});
