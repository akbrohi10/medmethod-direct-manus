/* =============================================================================
   Thank You / Booking Confirmation Page
   - Fires GTM dataLayer event for conversion tracking
   - Step 1: Book the physician appointment
   - Step 2: Unlock intake only after verified calendar completion
   ============================================================================= */
import { useEffect, useRef, useState } from "react";
import { Helmet } from "react-helmet-async";
import { installPhysicianScheduleListener, isPhysicianBookingComplete } from "@/lib/metaScheduleBooking";
import { homepagePayPalDemoConfirmationRequested } from "@shared/homepagePayPalDemo";
import { CheckCircle, Mail, MessageSquare, Clock, HelpCircle, ArrowRight, BookOpen, Download, UserPlus, Lock } from "lucide-react";
import { useRedesignFlowColors } from "@/lib/redesignFlowTheme";

const BRAND_PINK = "#E8339E";
const BRAND_PLUM = "#7A1E7E";
const THANK_YOU_CONVERSION_STORAGE_KEY = "medmethod:appointment-deposit-conversion-fired";
let thankYouConversionTracked = false;
const BOOKING_UI_HISTORY_KEY = "medmethodPhysicianBooking";

function readBookingConfirmed(homepageDemo: boolean): boolean {
  if (typeof window === "undefined") return false;
  try {
    const booking = window.history.state?.[BOOKING_UI_HISTORY_KEY];
    return !!booking && typeof booking === "object" && !Array.isArray(booking) &&
      Object.keys(booking).length === 4 && booking.version === 1 &&
      booking.path === "/thank-you" && booking.demo === homepageDemo && booking.booked === true;
  } catch {
    return false;
  }
}

function rememberBookingConfirmed(homepageDemo: boolean): void {
  try {
    const state = window.history.state;
    if (state !== null && state !== undefined && (typeof state !== "object" || Array.isArray(state))) return;
    // History-entry memory survives refresh but is not inherited by a new visit.
    // Preserve router state; store no patient data, provider receipt or URL change.
    window.history.replaceState({
      ...state,
      [BOOKING_UI_HISTORY_KEY]: { version: 1, path: "/thank-you", demo: homepageDemo, booked: true },
    }, "");
  } catch {
    // A verified booking still unlocks this page if history state is unavailable.
  }
}

const INTAKE_LINK = {
  href: "https://intake.medmethoddirect.com/my-intake",
  text: "Start my intake →",
  external: false,
};

const STEPS = [
  {
    icon: UserPlus,
    label: "Step 2",
    title: "Complete your intake and create your patient portal account",
    description:
      "Takes about 8–10 minutes. Share your health history so Dr. Al-Deek can review it before your visit. At the end, you'll create your patient portal account, or log in if you already have one.",
    color: BRAND_PINK,
    link: INTAKE_LINK,
  },
  {
    icon: Mail,
    label: "Step 3",
    title: "Accept your calendar invite",
    description:
      "Check your email for a calendar invitation and accept it. This confirms your time with our care team.",
    color: BRAND_PLUM,
    link: null,
  },
  {
    icon: MessageSquare,
    label: "Step 4",
    title: "Reply to our text to confirm your spot",
    description:
      "You'll receive a confirmation text shortly. Reply to confirm and lock in your time. Unconfirmed appointments are released within 24 hours.",
    color: BRAND_PINK,
    link: null,
  },
];

export default function ThankYou() {
  useRedesignFlowColors();
  const [homepageDemo] = useState(() => typeof window !== "undefined" && homepagePayPalDemoConfirmationRequested(window));
  useEffect(() => {
    if (homepageDemo) return;
    return installPhysicianScheduleListener();
  }, [homepageDemo]);
  // Track the completed appointment-deposit handoff once per browser session.
  // This route is reached after the $50 payment, before the calendar choice.
  useEffect(() => {
    if (homepageDemo || thankYouConversionTracked) return;

    try {
      if (window.sessionStorage.getItem(THANK_YOU_CONVERSION_STORAGE_KEY) === "1") return;
      window.sessionStorage.setItem(THANK_YOU_CONVERSION_STORAGE_KEY, "1");
    } catch {
      // Session storage may be unavailable in privacy-restricted contexts. The
      // module guard still prevents duplicate events during the current visit.
    }

    thankYouConversionTracked = true;

    const w = window as typeof window & {
      dataLayer?: Array<Record<string, unknown>>;
    };

    w.dataLayer?.push({ event: "booking_complete" });
  }, [homepageDemo]);

  const [bookingComplete, setBookingComplete] = useState(() => readBookingConfirmed(homepageDemo));
  const [highlightIntake, setHighlightIntake] = useState(false);
  const bookingHandled = useRef(bookingComplete);
  const focusIntakePending = useRef(false);
  const calendarCard = useRef<HTMLDivElement>(null);
  const intakeCard = useRef<HTMLDivElement>(null);
  const intakeAction = useRef<HTMLAnchorElement>(null);

  // UI completion is independent of analytics availability/exclusions. Reuse the
  // exact provider-origin, iframe-window, calendar and completion-envelope guard.
  useEffect(() => {
    if (window.location.pathname.replace(/\/$/, "").toLowerCase() !== "/thank-you") return;
    const onBooking = (event: MessageEvent) => {
      const frame = document.querySelector<HTMLIFrameElement>("iframe[data-appointment-calendar-embed]");
      if (bookingHandled.current || !isPhysicianBookingComplete(event, frame)) return;
      bookingHandled.current = true;
      focusIntakePending.current = true;
      rememberBookingConfirmed(homepageDemo);
      setBookingComplete(true);
    };
    window.addEventListener("message", onBooking);
    return () => window.removeEventListener("message", onBooking);
  }, [homepageDemo]);

  useEffect(() => {
    if (!bookingComplete || !focusIntakePending.current) return;
    focusIntakePending.current = false;
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    intakeCard.current?.scrollIntoView({ behavior: reducedMotion ? "instant" : "smooth", block: "start" });
    intakeAction.current?.focus({ preventScroll: true });
    setHighlightIntake(true);
    const timer = window.setTimeout(() => setHighlightIntake(false), 2500);
    return () => window.clearTimeout(timer);
  }, [bookingComplete]);

  const scrollToCalendar = () => {
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    calendarCard.current?.scrollIntoView({ behavior: reducedMotion ? "instant" : "smooth", block: "start" });
  };

  return (
    <>
      <Helmet>
        <title>You're Confirmed | MedMethod Direct</title>
        <meta name="description" content="Your Discovery Call is scheduled. Accept your calendar invite and reply to our text to confirm your spot." />
        <meta name="robots" content="noindex, nofollow" />
      </Helmet>

      <div className="min-h-screen bg-[#faf9f7] flex flex-col items-center justify-start px-4 pt-0 pb-12 md:pb-20">
        {/* Minimal Logo Header */}
        <div className="w-full max-w-2xl py-5 mb-6 flex items-center justify-between">
          <a href="/" className="inline-flex flex-col items-center leading-none" style={{ width: "fit-content" }}>
            <div className="flex items-baseline gap-0">
              <span
                className="font-black text-[#1a1a2e]"
                style={{ fontFamily: "Montserrat, sans-serif", fontSize: "1.3rem", letterSpacing: "-0.02em" }}
              >
                Med
              </span>
              <span
                className="font-black"
                style={{
                  fontFamily: "Montserrat, sans-serif",
                  fontSize: "1.3rem",
                  letterSpacing: "-0.02em",
                  backgroundImage: "linear-gradient(135deg, #E8339E 0%, #7A1E7E 100%)",
                  WebkitBackgroundClip: "text",
                  WebkitTextFillColor: "transparent",
                  backgroundClip: "text",
                }}
              >
                Method
              </span>
            </div>
            <div className="flex items-center gap-1 mt-0.5 w-full">
              <div className="h-px flex-1" style={{ background: "linear-gradient(90deg, #E8339E, #7A1E7E)" }} />
              <span
                className="text-[#1a1a2e] font-semibold tracking-[0.25em]"
                style={{ fontFamily: "Montserrat, sans-serif", fontSize: "0.5rem" }}
              >
                DIRECT
              </span>
              <div className="h-px flex-1" style={{ background: "linear-gradient(90deg, #7A1E7E, #E8339E)" }} />
            </div>
          </a>
          {/* Phone number — right side of header */}
          <a
            href="tel:+18883627011"
            className="inline-flex items-center gap-2 text-[#7A1E7E] hover:text-[#E8339E] transition-colors"
            style={{ fontFamily: "Montserrat, sans-serif" }}
          >
            <svg xmlns="http://www.w3.org/2000/svg" className="w-4 h-4 flex-shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z" />
            </svg>
            <div className="flex flex-col leading-tight">
              <span className="text-sm font-bold">(888) 362-7011</span>
              <span className="text-[10px] font-medium text-[#4a4a5a] hidden sm:block">Need help?</span>
            </div>
          </a>
        </div>

        {/* Confirmation Icon + Header */}
        <div className="text-center mb-10">
          <div className="inline-flex items-center justify-center w-20 h-20 rounded-full bg-gradient-to-br from-[#E8339E]/10 to-[#7A1E7E]/10 mb-6">
            <CheckCircle className="w-10 h-10 text-[#E8339E]" strokeWidth={1.8} />
          </div>
          <h1
            className="text-3xl md:text-4xl font-bold text-[#1a1a2e] mb-3"
            style={{ fontFamily: "Playfair Display, serif" }}
          >
            Payment Confirmed!
          </h1>
          <p
            className="text-[#4a4a5a] text-base md:text-lg max-w-md mx-auto"
            style={{ fontFamily: "Montserrat, sans-serif" }}
          >
            Your $50 deposit is confirmed. Two quick steps to get ready for your visit:
          </p>
          <ol
            aria-label="Visit preparation progress"
            aria-live="polite"
            className="flex items-start justify-center gap-2 sm:gap-4 mt-5 mx-auto max-w-lg text-left"
            style={{ fontFamily: "Montserrat, sans-serif" }}
          >
            <li aria-current={!bookingComplete ? "step" : undefined} className="flex-1 rounded-xl px-3 py-3 bg-[#E8339E]/5 border border-[#E8339E]/20">
              <span className="flex items-center gap-1.5 text-sm font-bold" style={{ color: BRAND_PLUM }}>
                {bookingComplete ? <CheckCircle className="w-4 h-4 shrink-0" aria-hidden="true" /> : <span aria-hidden="true">①</span>}
                Book your call
              </span>
              <span className="block mt-1 text-xs font-semibold" style={{ color: BRAND_PLUM }}>{bookingComplete ? "Booked" : "Current step"}</span>
            </li>
            <li aria-hidden="true" className="pt-4 text-[#9999a3]">→</li>
            <li aria-current={bookingComplete ? "step" : undefined} className={`flex-1 rounded-xl px-3 py-3 border ${bookingComplete ? "bg-[#E8339E]/5 border-[#E8339E]/20" : "bg-[#f0efed] border-[#e8e6e3]"}`}>
              <span className="flex items-start gap-1.5 text-sm font-bold" style={{ color: bookingComplete ? BRAND_PLUM : "#74747e" }}>
                <span aria-hidden="true">②</span> Complete your intake
              </span>
              <span className="flex items-center gap-1 mt-1 text-xs font-semibold" style={{ color: bookingComplete ? BRAND_PLUM : "#74747e" }}>
                {!bookingComplete && <Lock className="w-3 h-3 shrink-0" aria-hidden="true" />}
                {bookingComplete ? "Current step" : "Unlocks after booking"}
              </span>
            </li>
          </ol>
          {bookingComplete ? (
            <a
              href={INTAKE_LINK.href}
              data-intake-primary
              className="inline-flex w-full sm:w-auto items-center justify-center mt-5 px-8 py-4 rounded-full bg-gradient-to-r from-[#E8339E] to-[#7A1E7E] text-white text-base font-bold shadow-lg hover:shadow-xl hover:scale-[1.02] transition-all"
              style={{ fontFamily: "Montserrat, sans-serif" }}
            >
              {INTAKE_LINK.text}
            </a>
          ) : (
            <button
              type="button"
              onClick={scrollToCalendar}
              data-booking-primary
              aria-controls="physician-calendar-step"
              className="inline-flex w-full sm:w-auto items-center justify-center mt-5 px-8 py-4 rounded-full bg-gradient-to-r from-[#E8339E] to-[#7A1E7E] text-white text-base font-bold shadow-lg hover:shadow-xl hover:scale-[1.02] transition-all"
              style={{ fontFamily: "Montserrat, sans-serif" }}
            >
              Book my call ↓
            </button>
          )}
          <div className="inline-flex items-center gap-2 mt-4 px-4 py-2 rounded-full bg-[#E8339E]/5 border border-[#E8339E]/20">
            <span className="w-2 h-2 rounded-full bg-green-500 animate-pulse" />
            <span
              className="text-sm font-medium text-[#1a1a2e]"
              style={{ fontFamily: "Montserrat, sans-serif" }}
            >
              100% Virtual — No Office Visit Needed
            </span>
          </div>
        </div>

        {/* ── GHL Calendar Embed ── */}
        <div id="physician-calendar-step" ref={calendarCard} className="w-full max-w-2xl mb-10 scroll-mt-6">
          <div className="bg-white rounded-2xl border border-[#e8e6e3] shadow-sm overflow-hidden">
            <div className="px-6 pt-5 pb-3 border-b border-[#f0eee9]">
              <span className="block mb-1 text-xs font-bold tracking-[0.1em]" style={{ fontFamily: "Montserrat, sans-serif", color: BRAND_PINK }}>STEP 1</span>
              <h2
                className="text-lg font-bold text-[#1a1a2e]"
                style={{ fontFamily: "Montserrat, sans-serif" }}
              >
                Book Your 45-Min Appointment with Dr. Al-Deek
              </h2>
              <p
                className="text-sm text-[#4a4a5a] mt-0.5"
                style={{ fontFamily: "Montserrat, sans-serif" }}
              >
                Choose a date and time that works for you
              </p>
            </div>
            <div
              role="note"
              data-same-day-booking-notice
              className="mx-4 mt-4 mb-3 rounded-xl border px-4 py-3 sm:mx-6"
              style={{ backgroundColor: "#F0F8F5", borderColor: "#CDE3D8" }}
            >
              <p className="text-sm leading-relaxed" style={{ fontFamily: "Montserrat, sans-serif", color: "#24584A" }}>
                Booking for today? Please complete your intake before your appointment. If it isn't finished by then, we'll need to reschedule you.
              </p>
            </div>
            <iframe
              data-appointment-calendar-embed
              src="https://link.sendmeapro.com/widget/booking/Ew0Y6y4FVcwaZeb9Y826"
              style={{ width: "100%", height: "clamp(700px, 90vw, 900px)", border: "none" }}
              title="Book your appointment with Dr. Al-Deek"
              loading="eager"
            />
          </div>
        </div>

        {/* ── Info Band ── */}
        <div className="w-full max-w-2xl mb-8">
          <div className="bg-white rounded-2xl border border-[#e8e6e3] divide-y divide-[#f0eee9]">
            <div className="flex items-start gap-3 px-5 py-4">
              <span className="text-[#E8339E] mt-0.5 flex-shrink-0">📋</span>
              <p className="text-sm text-[#4a4a5a] leading-relaxed" style={{ fontFamily: "Montserrat, sans-serif" }}>
                <strong className="text-[#1a1a2e]">Your physician will review your intake information</strong> before the visit so your consultation is personalized from the first minute.
              </p>
            </div>
            <div className="flex items-start gap-3 px-5 py-4">
              <span className="text-[#E8339E] mt-0.5 flex-shrink-0">💳</span>
              <p className="text-sm text-[#4a4a5a] leading-relaxed" style={{ fontFamily: "Montserrat, sans-serif" }}>
                <strong className="text-[#1a1a2e]">Your remaining balance will be charged on the day of your appointment.</strong> No surprises.
              </p>
            </div>
          </div>
        </div>

        {/* ── What Happens Next heading ── */}
        <div className="w-full max-w-lg mb-5 text-center">
          <span
            className="text-xs font-extrabold tracking-[0.2em] uppercase"
            style={{ fontFamily: "Montserrat, sans-serif", color: BRAND_PINK }}
          >
            What Happens Next
          </span>
          <h3
            className="text-xl font-bold text-[#1a1a2e] mt-1"
            style={{ fontFamily: "Montserrat, sans-serif" }}
          >
            Complete these 3 steps to prepare for your visit
          </h3>
        </div>

        {/* ── Steps with cards + subtle connector ── */}
        <div className="w-full max-w-lg mb-10">
          {STEPS.map((step, i) => {
            const Icon = step.icon;
            const isLast = i === STEPS.length - 1;
            return (
              <div key={i}>
                {/* Step card */}
                <div
                  id={i === 0 ? "intake-step" : undefined}
                  ref={i === 0 ? intakeCard : undefined}
                  className="bg-white rounded-2xl border border-[#e8e6e3] p-6 shadow-sm scroll-mt-6"
                >
                  <div className="flex items-start gap-4">
                    <div
                      className="flex-shrink-0 w-12 h-12 rounded-xl flex items-center justify-center"
                      style={{ background: `linear-gradient(135deg, ${step.color}12, ${step.color}22)` }}
                    >
                      <Icon className="w-6 h-6" style={{ color: step.color }} />
                    </div>
                    <div className="flex-1 min-w-0">
                      <span
                        className="text-xs font-bold tracking-[0.1em] uppercase mb-1 block"
                        style={{ fontFamily: "Montserrat, sans-serif", color: step.color }}
                      >
                        {step.label}
                      </span>
                      <h2
                        className="text-lg font-bold text-[#1a1a2e] mb-1.5"
                        style={{ fontFamily: "Montserrat, sans-serif" }}
                      >
                        {step.title}
                      </h2>
                      <p
                        className="text-[#4a4a5a] text-sm leading-relaxed"
                        style={{ fontFamily: "Montserrat, sans-serif" }}
                      >
                        {step.description}
                      </p>
                      {step.link && (bookingComplete ? (
                        <a
                          ref={intakeAction}
                          href={step.link.href}
                          data-intake-step-action
                          data-booking-highlight={highlightIntake ? "true" : undefined}
                          className={`inline-flex items-center gap-2 mt-3 px-5 py-2.5 rounded-full bg-gradient-to-r from-[#E8339E] to-[#7A1E7E] text-white text-sm font-semibold shadow-md hover:shadow-lg hover:scale-[1.02] transition-all focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#7A1E7E] ${highlightIntake ? "ring-4 ring-[#E8339E]/30 ring-offset-4" : ""}`}
                          style={{ fontFamily: "Montserrat, sans-serif" }}
                        >
                          {step.link.text}
                        </a>
                      ) : (
                        <div className="mt-3">
                          <button
                            type="button"
                            disabled
                            aria-describedby="intake-unlock-note"
                            data-intake-locked
                            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-[#eeedeb] text-[#74747e] text-sm font-semibold cursor-not-allowed"
                            style={{ fontFamily: "Montserrat, sans-serif" }}
                          >
                            <Lock className="w-4 h-4 shrink-0" aria-hidden="true" />
                            {step.link.text}
                          </button>
                          <p id="intake-unlock-note" className="mt-2 text-xs font-medium text-[#74747e]" style={{ fontFamily: "Montserrat, sans-serif" }}>Unlocks after booking</p>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>

                {/* Connector dots between cards */}
                {!isLast && (
                  <div className="flex flex-col items-center py-2">
                    <div className="w-1 h-1 rounded-full bg-[#E8339E]/30" />
                    <div className="w-1 h-1 rounded-full bg-[#E8339E]/30 mt-1.5" />
                    <div className="w-1 h-1 rounded-full bg-[#E8339E]/30 mt-1.5" />
                  </div>
                )}
              </div>
            );
          })}
        </div>

        {/* Big Call Button */}
        <div className="w-full max-w-lg mb-10">
          <a
            href="tel:8883627011"
            className="flex items-center justify-center gap-3 w-full py-4 px-6 rounded-2xl bg-gradient-to-r from-[#E8339E] to-[#7A1E7E] text-white shadow-lg hover:shadow-xl hover:scale-[1.02] transition-all"
          >
            <svg xmlns="http://www.w3.org/2000/svg" className="w-6 h-6" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z" />
            </svg>
            <div className="text-left">
              <span
                className="block text-lg font-bold"
                style={{ fontFamily: "Montserrat, sans-serif" }}
              >
                (888) 362-7011
              </span>
              <span
                className="block text-xs text-white/80 font-medium"
                style={{ fontFamily: "Montserrat, sans-serif" }}
              >
                Questions? Call us anytime
              </span>
            </div>
          </a>
        </div>

        {/* Continue Exploring Link */}
        <div className="w-full max-w-lg text-center pt-6 border-t border-[#e8e6e3]">
          <a
            href="/"
            className="inline-flex items-center gap-2 text-[#4a4a5a] hover:text-[#E8339E] text-sm font-medium transition-colors"
            style={{ fontFamily: "Montserrat, sans-serif" }}
          >
            Continue exploring MedMethod Direct
            <ArrowRight className="w-4 h-4" />
          </a>
        </div>
      </div>
    </>
  );
}
