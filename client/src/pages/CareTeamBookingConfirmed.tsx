import { useEffect, useState } from "react";
import { Helmet } from "react-helmet-async";
import { ArrowRight, CalendarPlus, CheckCircle2, CircleHelp } from "lucide-react";
import { useRedesignFlowColors } from "@/lib/redesignFlowTheme";

const CARE_TEAM_DISCOVERY_CALL_CONVERSION_STORAGE_KEY =
  "medmethod:care-team-discovery-call-conversion-fired";
let careTeamDiscoveryCallConversionTracked = false;

const CARE_TEAM_APPOINTMENT_HANDOFF_KEY = "medmethod:care-team-calendar-handoff:v1";

export function careTeamReadAppointmentHandoff(storage: Pick<Storage, "getItem">, now = Date.now()): { start: number; end: number } | null {
  try {
    const raw = storage.getItem(CARE_TEAM_APPOINTMENT_HANDOFF_KEY);
    if (!raw) return null;
    const value = JSON.parse(raw);
    if (!value || value.version !== 1 || !Number.isSafeInteger(value.start) || !Number.isSafeInteger(value.end) || !Number.isSafeInteger(value.expiresAt) || value.expiresAt <= now || value.expiresAt - now > 10 * 60_000 || value.end <= value.start || value.end - value.start > 24 * 60 * 60_000) return null;
    if (!Number.isFinite(new Date(value.start).getTime()) || !Number.isFinite(new Date(value.end).getTime())) return null;
    return { start: value.start, end: value.end };
  } catch {
    return null;
  }
}

export function careTeamLocalCalendarTime(start: number): string {
  const date = new Date(start);
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

// Manual-entry validation remains unchanged when no verified handoff is available.
export function careTeamCalendarStart(value: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value)) return null;
  const [year, month, day, hour, minute] = value.split(/[-T:]/).map(Number);
  if (year < 2000 || year > 9999) return null;
  const start = new Date(year, month - 1, day, hour, minute);
  // Reject invalid dates and local times normalized across a daylight-saving gap.
  if (start.getFullYear() !== year || start.getMonth() !== month - 1 || start.getDate() !== day || start.getHours() !== hour || start.getMinutes() !== minute) return null;
  // A repeated clock time cannot identify the booked instant without an offset.
  for (const offset of [-120, -60, -30, 30, 60, 120]) {
    const candidate = new Date(start.getTime() + offset * 60_000);
    if (candidate.getFullYear() === year && candidate.getMonth() === month - 1 && candidate.getDate() === day && candidate.getHours() === hour && candidate.getMinutes() === minute) return null;
  }
  return start;
}

function careTeamCalendarStamp(date: Date): string {
  return date.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}Z$/, "Z");
}

export function careTeamGoogleCalendarUrl(start: Date, end = new Date(start.getTime() + 15 * 60_000)): string {
  const parameters = new URLSearchParams({
    action: "TEMPLATE",
    text: "MedMethod Direct Discovery Call",
    dates: `${careTeamCalendarStamp(start)}/${careTeamCalendarStamp(end)}`,
  });
  return `https://calendar.google.com/calendar/render?${parameters.toString()}`;
}

export function careTeamCalendarFile(start: Date, generatedAt = new Date(), end = new Date(start.getTime() + 15 * 60_000)): string {
  return [
    "BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//MedMethod Direct//Discovery Call//EN", "CALSCALE:GREGORIAN",
    "BEGIN:VEVENT", `UID:discovery-call-${careTeamCalendarStamp(start)}@medmethoddirect.com`,
    `DTSTAMP:${careTeamCalendarStamp(generatedAt)}`, `DTSTART:${careTeamCalendarStamp(start)}`,
    `DTEND:${careTeamCalendarStamp(end)}`,
    "SUMMARY:MedMethod Direct Discovery Call", "CLASS:PRIVATE", "END:VEVENT", "END:VCALENDAR", "",
  ].join("\r\n");
}

/**
 * GoHighLevel should redirect completed care-team bookings to this route.
 * The guards prevent duplicate conversion events when the confirmation page
 * is refreshed during a single browser session.
 */
export default function CareTeamBookingConfirmed() {
  useRedesignFlowColors();
  const [automaticAppointment] = useState(() => {
    try { return careTeamReadAppointmentHandoff(window.sessionStorage); } catch { return null; }
  });
  const [calendarTime, setCalendarTime] = useState(() => automaticAppointment ? careTeamLocalCalendarTime(automaticAppointment.start) : "");
  const [calendarEdited, setCalendarEdited] = useState(false);
  const [calendarError, setCalendarError] = useState("");
  const [calendarNotice, setCalendarNotice] = useState("");
  const [deviceTimeZone] = useState(() => Intl.DateTimeFormat().resolvedOptions().timeZone || "your device's local time zone");

  useEffect(() => {
    try { window.sessionStorage.removeItem(CARE_TEAM_APPOINTMENT_HANDOFF_KEY); } catch { /* The manual fallback remains available. */ }
  }, []);

  useEffect(() => {
    if (careTeamDiscoveryCallConversionTracked) return;

    try {
      if (window.sessionStorage.getItem(CARE_TEAM_DISCOVERY_CALL_CONVERSION_STORAGE_KEY) === "1") return;
      window.sessionStorage.setItem(CARE_TEAM_DISCOVERY_CALL_CONVERSION_STORAGE_KEY, "1");
    } catch {
      // Storage can be unavailable in privacy-restricted contexts. The module
      // guard still prevents duplicate tracking during the current visit.
    }

    careTeamDiscoveryCallConversionTracked = true;

    const w = window as typeof window & {
      dataLayer?: Array<Record<string, unknown>>;
    };

    w.dataLayer?.push({ event: "care_team_discovery_call_booked" });
  }, []);

  const addToCalendar = (provider: "google" | "apple") => {
    const useAutomatic = !!automaticAppointment && !calendarEdited;
    const start = useAutomatic ? new Date(automaticAppointment.start) : careTeamCalendarStart(calendarTime);
    setCalendarNotice("");
    if (!start) {
      setCalendarError(calendarTime ? "Check the date and time from your confirmation. If the time falls during a daylight-saving clock change, add the appointment directly in your calendar using the time zone shown in your confirmation." : "Enter the appointment date and time from your confirmation text first.");
      document.getElementById("care-team-calendar-time")?.focus();
      return;
    }
    setCalendarError("");
    const end = useAutomatic ? new Date(automaticAppointment.end) : new Date(start.getTime() + 15 * 60_000);
    if (provider === "google") {
      window.open(careTeamGoogleCalendarUrl(start, end), "_blank", "noopener,noreferrer");
      setCalendarNotice("Your Google Calendar draft opens in a new tab. Review the time and save it there.");
      return;
    }
    const url = URL.createObjectURL(new Blob([careTeamCalendarFile(start, new Date(), end)], { type: "text/calendar;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = "medmethod-direct-discovery-call.ics";
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
    setCalendarNotice("Open the downloaded .ics file in Apple Calendar, review the time, and add the event.");
  };

  return (
    <>
      <Helmet>
        <title>Your Free Discovery Call Is Confirmed | MedMethod Direct</title>
        <meta
          name="description"
          content="Your free 15-minute MedMethod Direct care-team discovery call is confirmed. Review your appointment confirmation for the scheduled details."
        />
        <meta name="robots" content="noindex, nofollow" />
        <link rel="canonical" href="https://www.medmethoddirect.com/care-team-booking-confirmed" />
      </Helmet>

      <style>{`
        [data-care-team-booking-confirmed] .care-team-gradient-text {
          color: #7A1E7E;
        }
        @supports (background-clip: text) or (-webkit-background-clip: text) {
          [data-care-team-booking-confirmed] .care-team-gradient-text {
            background-image: linear-gradient(to right, #E2388E 0%, #7A1E7E 100%);
            background-clip: text;
            -webkit-background-clip: text;
            color: transparent;
            -webkit-text-fill-color: transparent;
          }
        }
        [data-care-team-booking-confirmed] .care-team-gradient-button {
          background-image: linear-gradient(to right, #E2388E 0%, #7A1E7E 100%);
          color: #FFFFFF;
        }
        @media (forced-colors: active) {
          [data-care-team-booking-confirmed] .care-team-gradient-text {
            background-image: none;
            color: CanvasText;
            -webkit-text-fill-color: CanvasText;
          }
          [data-care-team-booking-confirmed] .care-team-gradient-button {
            background-image: none;
            color: ButtonText;
            border: 1px solid ButtonText;
          }
        }
      `}</style>

      <main
        data-care-team-booking-confirmed
        className="min-h-screen overflow-hidden px-5 py-8 text-[#35152f] sm:px-8 sm:py-12"
        style={{ background: "linear-gradient(to bottom, #FDF2F8 0%, #FFFFFF 520px)" }}
      >
        <div className="mx-auto max-w-[760px]">
          <section className="w-full rounded-[2rem] border border-[#f0dce5] bg-white px-6 py-10 text-center shadow-[0_24px_70px_rgba(91,38,77,0.13)] sm:px-12 sm:py-14">
            <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-[#FDF2F8] text-[#7A1E7E] shadow-[0_10px_24px_rgba(221,45,132,0.16)] sm:h-[4.5rem] sm:w-[4.5rem]">
              <CheckCircle2 className="h-9 w-9 stroke-[2.2] sm:h-10 sm:w-10" aria-hidden="true" />
            </div>

            <p className="mt-6 text-xs font-black uppercase tracking-[0.18em] text-[#7A1E7E]">
              Discovery Call Booked
            </p>
            <h1 className="care-team-gradient-text mt-3 font-serif text-4xl font-bold leading-[1.04] tracking-[-0.035em] sm:text-5xl">
              Your Free 15-Minute Call Is Scheduled.
            </h1>
            <div
              data-care-team-text-confirmation-reminder
              className="mx-auto mt-6 max-w-xl rounded-2xl border border-[#efc9df] bg-[#FDF2F8] px-5 py-5 text-left text-base font-bold leading-7 text-[#7A1E7E] sm:px-6 sm:text-lg"
            >
              One quick step to lock in your spot: reply 1 to the text message we just sent you to confirm your appointment.
            </div>

            <div className="mx-auto mt-8 max-w-xl rounded-2xl border border-[#ebc8d9] bg-[#fff7fb] px-5 py-5 text-left shadow-[0_12px_28px_rgba(143,42,100,0.08)] sm:px-6 sm:py-6">
              <div className="flex items-start gap-3">
                <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#FDF2F8] text-[#7A1E7E] sm:h-10 sm:w-10">
                  <CircleHelp className="h-5 w-5 stroke-[2.3]" aria-hidden="true" />
                </span>
                <div>
                  <p className="text-base font-black text-[#7A1E7E] sm:text-lg">What to expect</p>
                  <p className="mt-1.5 text-sm leading-6 text-[#655461] sm:text-base sm:leading-7">
                    A Care Team member can answer general questions about the MedMethod Direct program, scheduling, and whether it may be a good fit.
                  </p>
                </div>
              </div>
            </div>

            <p className="mx-auto mt-5 max-w-xl text-sm font-semibold leading-6 text-[#7a1e7e] sm:text-base">
              This free call provides general information only. It does not provide medical advice, diagnosis, or treatment recommendations.
            </p>
            <p className="mx-auto mt-4 max-w-xl text-sm leading-6 text-[#655461] sm:text-base">
              Please refer to your appointment confirmation for the scheduled date, time, and call details.
            </p>

            <section data-care-team-calendar-reminder className="mx-auto mt-6 max-w-xl" aria-label="Add your discovery call to your calendar">
              <p className="text-sm leading-6 text-[#655461]">
                {automaticAppointment ? "Your appointment time is filled in below. Review it before adding the event to your calendar." : <>Your appointment date and time aren&apos;t passed to this page. Enter them from your confirmation text to create a 15-minute calendar event.</>}
              </p>
              <div className="mt-4 text-left" data-hj-suppress data-cs-mask>
                <label htmlFor="care-team-calendar-time" className="block text-sm font-bold text-[#7A1E7E]">Appointment date and time</label>
                <input
                  id="care-team-calendar-time"
                  type="datetime-local"
                  step="60"
                  value={calendarTime}
                  onChange={(event) => { setCalendarTime(event.target.value); setCalendarEdited(true); setCalendarError(""); setCalendarNotice(""); }}
                  aria-invalid={!!calendarError}
                  aria-describedby="care-team-calendar-zone care-team-calendar-error"
                  className="mt-2 block min-h-12 w-full min-w-0 rounded-xl border border-[#c7afc8] bg-white px-3 py-3 text-sm text-[#35152f] focus:outline-none focus:ring-2 focus:ring-[#7A1E7E]"
                  data-hj-suppress
                  data-cs-mask
                />
                <p id="care-team-calendar-zone" className="mt-2 text-xs leading-5 text-[#655461]">Time zone: {deviceTimeZone}. Enter the appointment time in this zone.</p>
                <p id="care-team-calendar-error" role="alert" className="mt-2 text-sm font-semibold text-[#7A1E7E]">{calendarError}</p>
              </div>
              <div className="mt-4 grid gap-3 sm:grid-cols-2">
                <button type="button" onClick={() => addToCalendar("google")} className="care-team-gradient-button inline-flex min-h-12 items-center justify-center gap-2 rounded-xl px-4 py-3 text-sm font-bold shadow-sm transition duration-150 active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7A1E7E] focus-visible:ring-offset-4">
                  <CalendarPlus className="h-4 w-4 shrink-0" aria-hidden="true" />Add to Google Calendar
                </button>
                <button type="button" onClick={() => addToCalendar("apple")} className="care-team-gradient-button inline-flex min-h-12 items-center justify-center gap-2 rounded-xl px-4 py-3 text-sm font-bold shadow-sm transition duration-150 active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7A1E7E] focus-visible:ring-offset-4">
                  <CalendarPlus className="h-4 w-4 shrink-0" aria-hidden="true" />Add to Apple Calendar
                </button>
              </div>
              <p role="status" className="mt-3 text-xs leading-5 text-[#655461]">{calendarNotice}</p>
            </section>

            <section data-care-team-masterclass className="mx-auto mt-9 max-w-xl border-t border-[#f0dce5] pt-8" aria-labelledby="care-team-masterclass-title">
              <p className="text-xs font-black uppercase tracking-[0.18em] text-[#7A1E7E]">BEFORE YOUR CALL</p>
              <h2 id="care-team-masterclass-title" className="care-team-gradient-text mt-3 font-serif text-3xl font-bold leading-tight tracking-[-0.025em] sm:text-4xl">Watch Dr. Al-Deek&apos;s Masterclass</h2>
              <p className="mt-4 text-sm leading-6 text-[#655461] sm:text-base sm:leading-7">Most patients watch this before their call — it answers the questions everyone asks, so your 15 minutes can focus on you.</p>
              <div className="mt-5 aspect-video w-full overflow-hidden rounded-2xl border border-[#ebc8d9] bg-[#1b1022] shadow-sm">
                <iframe
                  src="https://www.youtube-nocookie.com/embed/UNYMLkd61z8?rel=0&playsinline=1"
                  title="Dr. Al-Deek's full masterclass"
                  className="h-full w-full border-0"
                  loading="lazy"
                  allow="accelerometer; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                  referrerPolicy="strict-origin-when-cross-origin"
                  allowFullScreen
                />
              </div>
            </section>

            <div className="mx-auto mt-8 max-w-xl">
              <a
                href="/"
                className="care-team-gradient-button inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-md px-6 py-3 text-sm font-black uppercase tracking-[0.055em] text-white shadow-[0_12px_24px_rgba(176,24,124,0.2)] transition duration-200 hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7A1E7E] focus-visible:ring-offset-4 active:scale-[0.97]"
              >
                Read More About Dr. Jumana Al-Deek
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </a>
              <p className="mt-4 text-sm font-semibold text-[#655461]">
                Questions? Call us at{" "}
                <a
                  href="tel:+18883627011"
                  className="whitespace-nowrap font-black text-[#7a1e7e] underline decoration-[#d85b9b]/60 underline-offset-4 transition hover:text-[#cf1475] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#d51b75] focus-visible:ring-offset-2"
                >
                  (888) 362-7011
                </a>
                .
              </p>
            </div>
          </section>
          <footer className="py-6 text-center text-xs text-[#655461]">&copy; {new Date().getFullYear()} MedMethod Direct. All rights reserved.</footer>
        </div>
      </main>
    </>
  );
}
