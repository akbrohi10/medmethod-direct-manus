/** Test-only exact reversible CareTeamBooking handoff diff from baseline 8f57272b.
 * No source reads, production imports, or historical fixture/hash overrides. */
import { createHash } from "node:crypto";

export const CARE_TEAM_AUTOMATIC_CALENDAR_BOOKING_PATH = "client/src/pages/CareTeamBooking.tsx";
export const CARE_TEAM_AUTOMATIC_CALENDAR_BEFORE_SHA = "1f1309cd4ded4bb01cccbb252af5bd6bee96f34f47ebc2d3d9f7c54eec2ff5bb";
export const CARE_TEAM_AUTOMATIC_CALENDAR_AFTER_SHA = "f0065f6406be6056bbcf57d39c072573ad7ab1085c9b5632c14ca4b4c0757d59";

// Offsets are exact string positions in the frozen before/after sources.
export const CARE_TEAM_AUTOMATIC_CALENDAR_BOOKING_DIFF = [
  {
    beforeOffset: 653,
    afterOffset: 653,
    before: "",
    after: String.raw`export const CARE_TEAM_APPOINTMENT_HANDOFF_KEY = "medmethod:care-team-calendar-handoff:v1";
const CALENDAR_HANDOFF_TTL_MS = 10 * 60_000;

// Current GHL FormCore posts appointment fields in _ud before booking-complete.
// Do not retain its contact payload; only these validated instants leave this page.
export function careTeamProviderInstant(value: unknown): number | null {
  if (typeof value !== "string") return null;
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,3})?)?(?:Z|[+-]\d{2}:\d{2})$/.test(value)) {
    const [year, month, day, hour, minute] = value.slice(0, 16).split(/[-T:]/).map(Number);
    const wall = new Date(Date.UTC(year, month - 1, day, hour, minute));
    if (year < 2000 || year > 9999 || wall.getUTCFullYear() !== year || wall.getUTCMonth() !== month - 1 || wall.getUTCDate() !== day || wall.getUTCHours() !== hour || wall.getUTCMinutes() !== minute) return null;
    const date = new Date(value);
    return Number.isFinite(date.getTime()) ? date.getTime() : null;
  }
  // FormCore uses dayjs(value).locale(en).format("llll") or the 24-hour
  // format below, in THIS browser's local zone, not the calendar's selected zone.
  const match = value.match(/^(Sun|Mon|Tue|Wed|Thu|Fri|Sat), (Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec) (\d{1,2}), (\d{4}) (\d{1,2}):(\d{2})(?: (AM|PM))?$/);
  if (!match) return null;
  const [, weekday, monthName, dayText, yearText, hourText, minuteText, meridiem] = match;
  const month = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"].indexOf(monthName);
  const year = Number(yearText), day = Number(dayText), minute = Number(minuteText);
  let hour = Number(hourText);
  if (year < 2000 || year > 9999 || minute > 59 || (meridiem ? hour < 1 || hour > 12 : hour > 23)) return null;
  if (meridiem) hour = hour % 12 + (meridiem === "PM" ? 12 : 0);
  const date = new Date(year, month, day, hour, minute);
  if (date.getFullYear() !== year || date.getMonth() !== month || date.getDate() !== day || date.getHours() !== hour || date.getMinutes() !== minute || ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][date.getDay()] !== weekday) return null;
  for (const offset of [-120, -60, -30, 30, 60, 120]) {
    const alternative = new Date(date.getTime() + offset * 60_000);
    if (alternative.getFullYear() === year && alternative.getMonth() === month && alternative.getDate() === day && alternative.getHours() === hour && alternative.getMinutes() === minute) return null;
  }
  return date.getTime();
}

export function careTeamProviderAppointment(data: unknown): { start: number; end: number } | null {
  if (!Array.isArray(data) || data.length !== 5 || data[0] !== "set-sticky-contacts" || data[1] !== "_ud" || typeof data[2] !== "string" || data[2].length > 100_000 || typeof data[4] !== "string" || !data[4].trim()) return null;
  try {
    const appointment = JSON.parse(data[2])?.appointment;
    if (!appointment || typeof appointment !== "object" || Array.isArray(appointment)) return null;
    const start = careTeamProviderInstant(appointment.start_time);
    if (start === null) return null;
    const suppliedEnd = appointment.end_time;
    const end = suppliedEnd == null || suppliedEnd === "" ? start + 15 * 60_000 : careTeamProviderInstant(suppliedEnd);
    if (end === null || end <= start || end - start > 24 * 60 * 60_000) return null;
    return { start, end };
  } catch {
    return null;
  }
}

`,
  },
  {
    beforeOffset: 818,
    afterOffset: 4249,
    before: "",
    after: `    let pendingAppointment: { start: number; end: number; fingerprint: string; receivedAt: number } | null = null;
    try { window.sessionStorage.removeItem(CARE_TEAM_APPOINTMENT_HANDOFF_KEY); } catch { /* Keep the existing manual fallback. */ }
`,
  },
  {
    beforeOffset: 1050,
    afterOffset: 4728,
    before: "",
    after: `      if (Array.isArray(event.data) && event.data[0] === "set-sticky-contacts" && event.data[1] === "_ud") {
        const appointment = careTeamProviderAppointment(event.data);
        pendingAppointment = appointment ? { ...appointment, fingerprint: event.data[4], receivedAt: Date.now() } : null;
        return;
      }
`,
  },
  {
    beforeOffset: 1231,
    afterOffset: 5233,
    before: "",
    after: `        try {
          const completedAt = Date.now();
          if (pendingAppointment && pendingAppointment.fingerprint === event.data[1].fingerprint && completedAt >= pendingAppointment.receivedAt && completedAt - pendingAppointment.receivedAt <= 2 * 60_000) {
            window.sessionStorage.setItem(CARE_TEAM_APPOINTMENT_HANDOFF_KEY, JSON.stringify({
              version: 1, start: pendingAppointment.start, end: pendingAppointment.end,
              expiresAt: completedAt + CALENDAR_HANDOFF_TTL_MS,
            }));
          }
        } catch { /* Calendar prefill must never prevent booking confirmation. */ }
        pendingAppointment = null;
`,
  },
  {
    beforeOffset: 2194,
    afterOffset: 6855,
    before: '    return () => window.removeEventListener("message", handleCalendarMessage);\n',
    after: '    return () => { pendingAppointment = null; window.removeEventListener("message", handleCalendarMessage); };\n',
  },
] as const;

function sha256(source: string): string {
  return createHash("sha256").update(source).digest("hex");
}

export function beforeCareTeamAutomaticCalendar(path: string, source: string): string {
  if (path !== CARE_TEAM_AUTOMATIC_CALENDAR_BOOKING_PATH) {
    throw Error("Care-team automatic calendar path scope mismatch");
  }
  const sourceSHA = sha256(source);
  if (sourceSHA === CARE_TEAM_AUTOMATIC_CALENDAR_BEFORE_SHA) return source;
  if (sourceSHA !== CARE_TEAM_AUTOMATIC_CALENDAR_AFTER_SHA) {
    throw Error("Care-team automatic calendar source SHA mismatch");
  }
  for (const fragment of [...CARE_TEAM_AUTOMATIC_CALENDAR_BOOKING_DIFF].reverse()) {
    const offset = fragment.afterOffset;
    if (source.slice(offset, offset + fragment.after.length) !== fragment.after) {
      throw Error("Care-team automatic calendar positioned fragment mismatch");
    }
    source = source.slice(0, offset) + fragment.before + source.slice(offset + fragment.after.length);
  }
  if (sha256(source) !== CARE_TEAM_AUTOMATIC_CALENDAR_BEFORE_SHA) {
    throw Error("Care-team automatic calendar restored baseline SHA mismatch");
  }
  return source;
}
