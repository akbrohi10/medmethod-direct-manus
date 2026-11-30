import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import {
  beforeCareTeamAutomaticCalendar,
  CARE_TEAM_AUTOMATIC_CALENDAR_AFTER_SHA,
  CARE_TEAM_AUTOMATIC_CALENDAR_BEFORE_SHA,
  CARE_TEAM_AUTOMATIC_CALENDAR_BOOKING_DIFF,
  CARE_TEAM_AUTOMATIC_CALENDAR_BOOKING_PATH,
} from "./fixtures/careTeamAutomaticCalendarScope";

const path = CARE_TEAM_AUTOMATIC_CALENDAR_BOOKING_PATH;
const baseline = execFileSync("git", ["show", `8f57272b:${path}`], {
  cwd: process.cwd(),
  encoding: "utf8",
});
const approved = readFileSync(resolve(process.cwd(), path), "utf8");
const sha256 = (source: string) => createHash("sha256").update(source).digest("hex");

describe("care-team automatic calendar exact test-reader inverse", () => {
  it("pins both complete sources and reconstructs the baseline byte-for-byte", () => {
    expect(sha256(baseline)).toBe(CARE_TEAM_AUTOMATIC_CALENDAR_BEFORE_SHA);
    expect(sha256(approved)).toBe(CARE_TEAM_AUTOMATIC_CALENDAR_AFTER_SHA);
    const restored = beforeCareTeamAutomaticCalendar(path, approved);
    expect(Buffer.from(restored)).toEqual(Buffer.from(baseline));
    expect(sha256(restored)).toBe(CARE_TEAM_AUTOMATIC_CALENDAR_BEFORE_SHA);
  });

  it("contains only four exact insertions and one replacement and reverses exactly", () => {
    expect(CARE_TEAM_AUTOMATIC_CALENDAR_BOOKING_DIFF).toHaveLength(5);
    expect(CARE_TEAM_AUTOMATIC_CALENDAR_BOOKING_DIFF.filter(fragment => fragment.before === "")).toHaveLength(4);
    let reconstructed = baseline;
    for (const fragment of [...CARE_TEAM_AUTOMATIC_CALENDAR_BOOKING_DIFF].reverse()) {
      const offset = fragment.beforeOffset;
      expect(reconstructed.slice(offset, offset + fragment.before.length)).toBe(fragment.before);
      reconstructed = reconstructed.slice(0, offset) + fragment.after + reconstructed.slice(offset + fragment.before.length);
    }
    expect(Buffer.from(reconstructed)).toEqual(Buffer.from(approved));
    expect(beforeCareTeamAutomaticCalendar(path, reconstructed)).toBe(baseline);
  });

  it("permits the exact baseline unchanged and is idempotent", () => {
    expect(beforeCareTeamAutomaticCalendar(path, baseline)).toBe(baseline);
    expect(beforeCareTeamAutomaticCalendar(path, beforeCareTeamAutomaticCalendar(path, approved))).toBe(baseline);
  });

  it("rejects unlisted edits, whitespace changes, and partial or duplicated approved fragments", () => {
    const mutations = [
      approved.replace("Book a Free 15-Minute Discovery Call", "Book an Unapproved Call"),
      approved.replace("CARE_TEAM_CALENDAR_ORIGIN) return;", "CARE_TEAM_CALENDAR_ORIGIN) return false;"),
      approved + "\n",
      approved.slice(0, -1),
      approved.replaceAll("\n", "\r\n"),
      baseline + "\n",
      baseline.replace("Book a Free 15-Minute Discovery Call", "Book an Unapproved Call"),
    ];
    for (const fragment of CARE_TEAM_AUTOMATIC_CALENDAR_BOOKING_DIFF) {
      const offset = fragment.afterOffset;
      mutations.push(
        approved.slice(0, offset) + fragment.before + approved.slice(offset + fragment.after.length),
        approved.slice(0, offset) + fragment.after + approved.slice(offset),
        approved.slice(0, offset) + " " + approved.slice(offset),
      );
    }
    for (const mutation of mutations) {
      expect(() => beforeCareTeamAutomaticCalendar(path, mutation)).toThrow("Care-team automatic calendar source SHA mismatch");
    }
  });

  it("rejects every unlisted path, including aliases, for both approved and baseline sources", () => {
    for (const otherPath of [
      "client/src/pages/CareTeamBookingConfirmed.tsx",
      "client/src/pages/HomeHrt3.tsx",
      "./" + path,
      resolve(process.cwd(), path),
      path.replaceAll("/", "\\"),
      "unlisted/" + path,
      "client/src/pages/../pages/CareTeamBooking.tsx",
      "",
    ]) {
      for (const source of [approved, baseline]) {
        expect(() => beforeCareTeamAutomaticCalendar(otherPath, source)).toThrow("Care-team automatic calendar path scope mismatch");
      }
    }
  });
});
