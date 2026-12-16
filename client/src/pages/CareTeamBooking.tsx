/* =============================================================================
   Care Team Booking Page — MedMethod Direct
   Simple landing page with embedded SendMeAPro booking calendar
   ============================================================================= */
import { useEffect, useRef } from "react";
import {
  CARE_TEAM_BOOKING_CONFIRMATION_PATH,
  CARE_TEAM_CALENDAR_ORIGIN,
  getCareTeamConfirmationRedirectTarget,
} from "@/lib/careTeamBookingRedirect";

import {
  armExternalMetaLead,
  isVerifiedCareTeamBookingSuccess,
} from "@/lib/metaLeadProviderSuccess";
import { isRedesignFlowTheme } from "@/lib/redesignFlowTheme";

const LOGO = "/manus-storage/medmethod-logo-navbar_99a2ea82.png";

export const CARE_TEAM_APPOINTMENT_HANDOFF_KEY = "medmethod:care-team-calendar-handoff:v1";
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

export default function CareTeamBooking() {
  const calendarRef = useRef<HTMLIFrameElement>(null);
  const bookingCompletedRef = useRef(false);

  useEffect(() => {
    let pendingAppointment: { start: number; end: number; fingerprint: string; receivedAt: number } | null = null;
    try { window.sessionStorage.removeItem(CARE_TEAM_APPOINTMENT_HANDOFF_KEY); } catch { /* Keep the existing manual fallback. */ }
    const handleCalendarMessage = (event: MessageEvent) => {
      if (event.origin !== CARE_TEAM_CALENDAR_ORIGIN) return;
      if (!calendarRef.current?.contentWindow || event.source !== calendarRef.current.contentWindow) return;
      if (Array.isArray(event.data) && event.data[0] === "set-sticky-contacts" && event.data[1] === "_ud") {
        const appointment = careTeamProviderAppointment(event.data);
        pendingAppointment = appointment ? { ...appointment, fingerprint: event.data[4], receivedAt: Date.now() } : null;
        return;
      }
      if (isVerifiedCareTeamBookingSuccess(event, calendarRef.current.contentWindow)) {
        if (bookingCompletedRef.current) return;
        bookingCompletedRef.current = true;
        try {
          const completedAt = Date.now();
          if (pendingAppointment && pendingAppointment.fingerprint === event.data[1].fingerprint && completedAt >= pendingAppointment.receivedAt && completedAt - pendingAppointment.receivedAt <= 2 * 60_000) {
            window.sessionStorage.setItem(CARE_TEAM_APPOINTMENT_HANDOFF_KEY, JSON.stringify({
              version: 1, start: pendingAppointment.start, end: pendingAppointment.end,
              expiresAt: completedAt + CALENDAR_HANDOFF_TTL_MS,
            }));
          }
        } catch { /* Calendar prefill must never prevent booking confirmation. */ }
        pendingAppointment = null;
        armExternalMetaLead(CARE_TEAM_BOOKING_CONFIRMATION_PATH);
        window.location.assign(CARE_TEAM_BOOKING_CONFIRMATION_PATH);
        return;
      }

      // Legacy provider navigation remains independent of Lead authorization.
      // modify-parent-url can also mean payment URL cleanup, never completion.
      const confirmationTarget = getCareTeamConfirmationRedirectTarget(event.data);
      if (!confirmationTarget) return;

      window.location.assign(confirmationTarget);
    };

    window.addEventListener("message", handleCalendarMessage);

    // Load the form embed script
    const existing = document.querySelector('script[src="https://link.sendmeapro.com/js/form_embed.js"]');
    if (!existing) {
      const script = document.createElement("script");
      script.src = "https://link.sendmeapro.com/js/form_embed.js";
      script.type = "text/javascript";
      script.async = true;
      document.body.appendChild(script);
    }

    return () => { pendingAppointment = null; window.removeEventListener("message", handleCalendarMessage); };
  }, []);

  return (
    <div className="min-h-screen bg-white" style={{ fontFamily: "Montserrat, sans-serif" }}>
      {/* ── HEADER ─────────────────────────────────────────────────── */}
      <header className="bg-white border-b border-gray-100 shadow-sm">
        <div className="w-full px-4 sm:px-6 lg:px-8 flex items-center justify-between h-14 relative">
          {/* Logo — far left */}
          <a href="/" className="flex items-center shrink-0">
            <img
              src={isRedesignFlowTheme() ? "/assets/redesign-care-team-logo.png" : LOGO}
              alt="MedMethod Direct"
              className="h-8 sm:h-11 w-auto object-contain"
              style={{ clipPath: "inset(0 0 30% 0)", marginBottom: "-6px" }}
              loading="eager"
            />
          </a>
          {/* Phone — centered */}
          <a
            href="tel:+18883627011"
            className="absolute left-1/2 -translate-x-1/2 flex items-center gap-1.5 font-bold text-[#E8339E] hover:text-[#7A1E7E] transition-colors whitespace-nowrap"
            style={{ fontFamily: "Montserrat, sans-serif" }}
          >
            <svg xmlns="http://www.w3.org/2000/svg" className="w-4 h-4 sm:w-5 sm:h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z"/></svg>
            <span className="text-[13px] sm:text-[15px]">(888) 362-7011</span>
          </a>
          {/* Patient Login — far right */}
          <a
            href="https://medmethoddirect.md-hq.com/"
            target="_blank"
            rel="noopener noreferrer"
            className="shrink-0 px-3 sm:px-4 py-1.5 sm:py-2 rounded-full text-[11px] sm:text-[13px] font-semibold border border-gray-300 text-gray-600 hover:border-[#E8339E] hover:text-[#E8339E] transition-colors whitespace-nowrap"
            style={{ fontFamily: "Montserrat, sans-serif" }}
          >
            Patient Login
          </a>
        </div>
      </header>

      {/* ── MAIN CONTENT ───────────────────────────────────────────── */}
      <main className="max-w-3xl mx-auto px-4 sm:px-6 py-8 sm:py-12">
        {/* Heading */}
        <div className="text-center mb-8">
          <h1
            className="text-2xl sm:text-3xl lg:text-4xl font-extrabold text-gray-900 mb-3"
            style={{ fontFamily: "Montserrat, sans-serif" }}
          >
            Book a Free 15-Minute Discovery Call
          </h1>
          <p className="text-gray-600 text-base sm:text-lg max-w-xl mx-auto" style={{ fontFamily: "Montserrat, sans-serif" }}>
            Have questions about our program, scheduling, or whether MedMethod Direct may be a good fit? Our care team can provide general program information.
          </p>
          <p className="mt-3 text-sm font-semibold text-[#7A1E7E] max-w-xl mx-auto" style={{ fontFamily: "Montserrat, sans-serif" }}>
            This free call does not provide medical advice or clinical guidance.
          </p>
        </div>

        {/* Embedded Calendar */}
        <div className="w-full">
          <iframe
            ref={calendarRef}
            // Verified GHL ct(a) honors redirect=false after posting booking-complete.
            // Parent owns the same confirmation redirect to avoid a postMessage /
            // provider top-navigation race before synchronous one-use arming.
            src="https://link.sendmeapro.com/widget/booking/18sbmUpLKjc7pcLE8jdN?redirect=false"
            allow="payment"
            style={{ width: "100%", border: "none", overflow: "hidden", minHeight: "700px" }}
            scrolling="no"
            id="18sbmUpLKjc7pcLE8jdN_1788980907986"
            title="Care Team Booking Calendar"
          />
        </div>
      </main>

      {/* ── FOOTER ─────────────────────────────────────────────────── */}
      <footer className="bg-gray-50 border-t border-gray-100 py-6">
        <div className="max-w-3xl mx-auto px-4 text-center">
          <p className="text-xs text-gray-400" style={{ fontFamily: "Montserrat, sans-serif" }}>
            &copy; {new Date().getFullYear()} MedMethod Direct. All rights reserved.
          </p>
        </div>
      </footer>
    </div>
  );
}
