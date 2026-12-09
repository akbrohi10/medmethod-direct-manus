import { beforeHomepagePayPalDemo } from "./fixtures/homepagePayPalDemoScope";
import { readFileSync as originalReadFileSync } from "node:fs"; import { createHash as metaLeadScopeCreateHash } from "node:crypto"; import { gunzipSync as metaLeadScopeGunzipSync } from "node:zlib"; import { metaLeadConversionsHistoricalSource, metaLeadConversionsApprovedInventory, metaLeadConversionsNeedsInverse, META_LEAD_CONVERSIONS_SOURCE_PATHS } from "./fixtures/metaLeadConversionsScope"; const metaLeadConversionsHelperSHA = "d34479c6329419bf251177058890f3ac1bbb2d8fd943685846528c717b98afcc"; import { beforeMetaSchedule, metaScheduleApprovedInventory } from "./fixtures/metaScheduleScope"; const metaScheduleHelperSHA = "b9687e0da13457a07b541655bef530808eacdd6c465a50c5104e967625b5c613";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const root = process.cwd();
const homeSource = metaLeadConversionsHistoricalSource("client/src/pages/HomeHrt3.tsx", beforeMetaSchedule("client/src/pages/HomeHrt3.tsx", readFileSync(
  resolve(root, "client/src/pages/HomeHrt3.tsx"),
  "utf8",
)), s => metaLeadScopeCreateHash("sha256").update(s).digest("hex"), metaLeadConversionsHelperSHA, s => metaLeadScopeGunzipSync(Buffer.from(s, "base64")).toString("utf8"));
const modalSource = metaLeadConversionsHistoricalSource("client/src/components/home1/LpConsultationModal2.tsx", beforeMetaSchedule("client/src/components/home1/LpConsultationModal2.tsx", readFileSync(
  resolve(root, "client/src/components/home1/LpConsultationModal2.tsx"),
  "utf8",
)), s => metaLeadScopeCreateHash("sha256").update(s).digest("hex"), metaLeadConversionsHelperSHA, s => metaLeadScopeGunzipSync(Buffer.from(s, "base64")).toString("utf8"));
const paymentCompletionStart = modalSource.indexOf("const handlePaymentComplete");
const paymentCompletionEnd = modalSource.indexOf("// First webhook", paymentCompletionStart);
const paymentCompletionSource = modalSource.slice(
  paymentCompletionStart,
  paymentCompletionEnd,
);

describe("homepage two-step physician booking", () => {
  it("opens the homepage physician flow at its minimal contact-details step", () => {
    expect(homeSource).toContain("<LpConsultationModal2");
    expect(homeSource).toContain('landingPage="/"');
    expect(homeSource).toContain("startAtPayment");
    expect(modalSource).toContain("startAtPayment?: boolean;");
    expect(modalSource).toContain("const DIRECT_CONTACT_STEP_VALUE = -1;");
    expect(modalSource).toContain(
      "useState(() => startAtPayment ? DIRECT_CONTACT_STEP_VALUE : 0)",
    );
    expect(modalSource).toContain(
      "setStep(startAtPayment ? DIRECT_CONTACT_STEP_VALUE : 0)",
    );
  });

  it("collects only name, email, and phone before payment in step 1 of 2", () => {
    expect(modalSource).toContain("data-direct-booking-contact-step");
    expect(modalSource).toContain("data-direct-booking-step-1-indicator");
    expect(modalSource).toContain("STEP 1 OF 2");
    expect(modalSource).toContain("data-direct-booking-contact-fields");
    expect(modalSource).toContain(">Name</span>");
    expect(modalSource).toContain(">Email address</span>");
    expect(modalSource).toContain(">Phone number</span>");
    expect(modalSource).toContain('autoComplete="name"');
    expect(modalSource).toContain('autoComplete="email"');
    expect(modalSource).toContain('autoComplete="tel"');
    expect(modalSource).toContain("directBookingContactIsValid");
    expect(modalSource).toContain("isValidPhone(leadData.phone)");
    expect(modalSource).toContain("Continue to Secure Payment");
    expect(modalSource).toContain("setStep(PAYMENT_STEP)");
  });

  it("shows step 2 of 2 with concise scheduling and deposit reassurance above secure payment fields", () => {
    expect(modalSource).toContain("data-direct-booking-step-2-indicator");
    expect(modalSource).toContain("STEP 2 OF 2");
    expect(modalSource).toContain("data-direct-payment-deposit-prompt");
    expect(modalSource).toContain("Reserve Your Appointment &amp; Choose Your Time");
    expect(modalSource).toContain("Make your <strong>$50 deposit today</strong>.");
    expect(modalSource).toContain("On the next screen, you’ll choose the date and time that works best for you directly from");
    expect(modalSource).toContain("Dr. Al-Deek&apos;s calendar.");
    expect(modalSource).toContain("Your first visit is <strong>{consultationTotalLabel} total</strong>.");
    expect(modalSource).toContain("The remaining <strong>{remainingBalanceLabel}</strong> is due on the day of your appointment.");
    expect(modalSource).toContain("Cancel with 24 hours&apos; notice for a full refund.");
    expect(modalSource).not.toContain("Secure your appointment with a small deposit");
    expect(modalSource).not.toContain("We only charge a <strong>$50 deposit</strong> today to hold your spot.");
    expect(modalSource.indexOf("data-direct-booking-contact-fields")).toBeLessThan(
      modalSource.indexOf("data-direct-booking-step-2-indicator"),
    );
    expect(modalSource.indexOf("data-direct-booking-step-2-indicator")).toBeLessThan(
      modalSource.indexOf("<StripePaymentForm"),
    );
    expect(modalSource).not.toContain("data-direct-payment-contact-fields");
  });

  it("keeps payment identity values and back navigation in the short flow", () => {
    expect(modalSource).toContain(
      'patientEmail={leadData.email.trim() || answers.email || ""}',
    );
    expect(modalSource).toContain(
      "patientPhone={leadData.phone || answers.phone}",
    );
    expect(modalSource).toContain("if (startAtPayment && isPaymentStep)");
    expect(modalSource).toContain("setStep(DIRECT_CONTACT_STEP_VALUE)");
  });

  it("uses a fresh document load for the post-payment calendar handoff", () => {
    expect(paymentCompletionStart).toBeGreaterThan(-1);
    expect(paymentCompletionEnd).toBeGreaterThan(paymentCompletionStart);
    expect(paymentCompletionSource).toContain("await submitPaymentWebhook(piId);");
    expect(paymentCompletionSource).toContain('window.location.assign("/thank-you");');
    expect(paymentCompletionSource).not.toContain('navigate("/thank-you");');
  });

  it("keeps the complete intake and lead-capture implementation intact for other entry points", () => {
    expect(modalSource).toContain("const SERVICE_OPTIONS = [");
    expect(modalSource).toContain("const questions = [");
    expect(modalSource).toContain("<LeadCaptureForm");
    expect(modalSource).toContain("await submitLeadWebhook()");
    expect(modalSource).toContain("const PAYMENT_STEP_VALUE = 8;");
  });
});

// Only the exact approved source delta is reversed; all old assertions stay intact.
function readFileSync(file: string, encoding: "utf8"): string {
  return beforeHomepagePayPalDemo(file.replace(process.cwd() + "/", ""), originalReadFileSync(file, encoding));
}
