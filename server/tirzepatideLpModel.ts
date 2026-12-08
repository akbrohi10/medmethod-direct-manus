import { z } from "zod";
import { TIRZEPATIDE_LP_MEDICATION_CENTS } from "../shared/tirzepatideLpPlans";

const text = (max = 500) => z.string().trim().max(max);
const yesNo = z.enum(["Yes", "No"]);
const conditions = [
  "Medullary thyroid cancer (MTC)", "Family history of MTC",
  "Multiple Endocrine Neoplasia Syndrome Type 2 (MEN 2)", "Active cancer",
  "Active drug or alcohol misuse", "Eating disorders", "Bipolar disorder",
  "Schizophrenia", "Pancreatitis", "Type 1 diabetes", "Insulin dependent Type 2 diabetes",
  "Any known liver disease", "Active gallbladder disease", "Chronic or persistent low blood sugar",
] as const;
export const TIRZ_STATES = ["Alabama", "Alaska", "Arizona", "Arkansas", "California", "Colorado", "Connecticut", "Delaware", "District of Columbia", "Florida", "Georgia", "Hawaii", "Idaho", "Illinois", "Indiana", "Iowa", "Kansas", "Kentucky", "Louisiana", "Maine", "Maryland", "Massachusetts", "Michigan", "Minnesota", "Mississippi", "Missouri", "Montana", "Nebraska", "Nevada", "New Hampshire", "New Jersey", "New Mexico", "New York", "North Carolina", "North Dakota", "Ohio", "Oklahoma", "Oregon", "Pennsylvania", "Rhode Island", "South Carolina", "South Dakota", "Tennessee", "Texas", "Utah", "Vermont", "Virginia", "Washington", "West Virginia", "Wisconsin", "Wyoming"] as const;
const phone = text(40).transform(v => {
  let d = v.replace(/\D/g, "");
  if (d.length === 11 && d.startsWith("1")) d = d.slice(1);
  return d.length === 10 ? `+1${d}` : "";
}).refine(v => /^\+1\d{10}$/.test(v), "A US mobile number is required.");
const date = text(10).regex(/^\d{4}-\d{2}-\d{2}$/).refine(v => {
  const d = new Date(`${v}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v && d.getTime() <= Date.now();
}, "A valid date of birth is required.");

// Strict allowlist: unknown card, processor, amount, currency and token fields are rejected.
export const tirzepatidePhase1Schema = z.object({
  first_name: text(100).min(1), last_name: text(100).min(1), email: text(254).email(), phone,
  date_of_birth: date, state: z.enum(TIRZ_STATES), biological_sex: z.enum(["Female", "Male"]),
  primary_goal: z.enum(["Sustainable Weight Loss", "Rapid Weight Loss", "Improve Metabolic Health", "Lower My Blood Sugar", "Increase Energy Levels"]),
  pregnancy_breastfeeding: z.union([yesNo, z.literal("")]),
  height_feet: z.number().int().min(3).max(8), height_inches: z.number().int().min(0).max(11),
  weight_lbs: z.number().min(50).max(900), goal_weight_lbs: z.number().min(50).max(900),
  medical_conditions: z.array(z.enum(conditions)).max(conditions.length),
  recent_upcoming_surgery: yesNo, surgery_details: text(3000),
  prior_glp1_use: z.enum(["Never Taken", "Currently taking", "Taken in the past"]),
  medication_choice: z.enum(["Yes", "No", "Not sure", "Tirzepatide", "Semaglutide", "Not Sure"]), plan: z.enum(["monthly", "quarter"]),
  shipping_address_line1: text(300).min(1), shipping_address_line2: text(300).default(""),
  shipping_city: text(100).min(1), shipping_state: z.enum(TIRZ_STATES), shipping_zip: text(5).regex(/^\d{5}$/),
}).strict().superRefine((p, ctx) => {
  if (p.biological_sex === "Female" && !p.pregnancy_breastfeeding) ctx.addIssue({code:"custom", path:["pregnancy_breastfeeding"], message:"This answer is required."});
  if (p.recent_upcoming_surgery === "Yes" && !p.surgery_details) ctx.addIssue({code:"custom", path:["surgery_details"], message:"Surgery details are required."});
});
export type TirzepatidePhase1 = z.infer<typeof tirzepatidePhase1Schema>;
export function validateTirzepatidePhase1(value: unknown): TirzepatidePhase1 {
  const parsed = tirzepatidePhase1Schema.safeParse(value);
  if (!parsed.success) throw new Error("The checkout information is incomplete or invalid.");
  return parsed.data;
}
export function phase1Measurements(p: TirzepatidePhase1) {
  const height_inches = p.height_feet * 12 + p.height_inches;
  return { height_inches, bmi: Math.round(703 * p.weight_lbs / (height_inches * height_inches) * 10) / 10 };
}
export function tirzepatidePhase1Summary(p: TirzepatidePhase1) {
  const measures = phase1Measurements(p);
  const isOpennessAnswer = p.medication_choice === "Yes" || p.medication_choice === "No" || p.medication_choice === "Not sure";
  return [
    `What’s your primary goal?: ${p.primary_goal}`,
    `What’s your biological sex?: ${p.biological_sex}`,
    `Are you currently pregnant or breastfeeding?: ${p.biological_sex === "Male" ? "Not applicable" : p.pregnancy_breastfeeding}`,
    `Your height & current weight: ${p.height_feet} ft ${p.height_inches} in; ${p.weight_lbs} lbs; BMI ${measures.bmi}`,
    `What’s your goal weight?: ${p.goal_weight_lbs} lbs`,
    `Have you ever been diagnosed with any of the following?: ${p.medical_conditions.join(", ") || "None of these"}`,
    `Any recent surgeries or procedures — or any scheduled in the next 3 months?: ${p.recent_upcoming_surgery}${p.surgery_details ? ` — ${p.surgery_details}` : ""}`,
    `Have you ever taken a GLP-1 medication?: ${p.prior_glp1_use}`,
    `What state do you live in?: ${p.state}`,
    ...(isOpennessAnswer ? [`If our doctor recommends it, are you open to another GLP-1 option?: ${p.medication_choice}`] : []),
    `What’s your name?: ${p.first_name} ${p.last_name}`,
    `What’s your email?: ${p.email}`, `What’s your mobile number?: ${p.phone}`,
    `What’s your date of birth?: ${p.date_of_birth}`,
    ...(!isOpennessAnswer ? [`Which medication are you interested in?: ${p.medication_choice}`] : []),
  ].join("\n");
}
export type TirzepatidePaymentReference = {
  order_id: string; capture_id: string; amount_cents: number; shipping_fee_cents: number;
  currency: "USD"; environment: "sandbox" | "live"; paid_at: string;
  capture_status: "COMPLETED"; is_test: boolean;
  /** Trusted server-stored provider identity; absent on historical PayPal records. */
  payment_processor?: "paypal" | "netvalve";
  shipping?: {pharmacy_route: "HoustonRx" | "Promise" | "West Egg"; shipping_service: string; shipments_in_plan: number; vials_per_shipment: number};
};
export function tirzepatidePaidPayload(p: TirzepatidePhase1, orderId: string, payment: TirzepatidePaymentReference, submittedAt: string) {
  // The server caller must obtain this reference from the dedicated capture verifier.
  // Admin-only dummy samples are a separate path, never this patient-event mapper.
  const medicationCents = TIRZEPATIDE_LP_MEDICATION_CENTS[p.plan];
  if (payment.environment !== "live" || payment.is_test !== false || payment.capture_status !== "COMPLETED"
    || payment.currency !== "USD" || !Number.isSafeInteger(payment.shipping_fee_cents) || payment.shipping_fee_cents < 0
    || !Number.isSafeInteger(payment.amount_cents) || payment.amount_cents !== medicationCents + payment.shipping_fee_cents
    || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(orderId)
    || (payment.payment_processor !== undefined && !["paypal", "netvalve"].includes(payment.payment_processor))
    || !/^[A-Z0-9]{6,64}$/.test(payment.order_id)
    || !(payment.payment_processor === "netvalve" ? /^[1-9][0-9]{0,19}$/ : /^[A-Z0-9]{6,64}$/).test(payment.capture_id)
    || !Number.isFinite(Date.parse(payment.paid_at)) || !Number.isFinite(Date.parse(submittedAt))) {
    throw new Error("A verified live payment is required.");
  }
  return paidFields(p, orderId, payment, submittedAt);
}

/** Admin sample path only: no provider order/capture is represented as real or verified. */
export function tirzepatideTestPaidPayload(p: TirzepatidePhase1, orderId: string, payment: TirzepatidePaymentReference, submittedAt: string) {
  if (p.first_name !== "Test" || p.last_name !== "Tirzepatide" || p.email !== "test+tirz@medmethoddirect.com"
    || p.phone !== "+15555550100" || payment.environment !== "sandbox" || payment.is_test !== true
    || !payment.order_id.startsWith("TESTONLY") || !payment.capture_id.startsWith("TESTONLY")) throw new Error("Dummy sample data is required.");
  return {...paidFields(p, orderId, payment, submittedAt), is_test: true, payment_environment: "sandbox", payment_verified: false};
}

function paidFields(p: TirzepatidePhase1, orderId: string, payment: TirzepatidePaymentReference, submittedAt: string) {
  return {
    event: "mmd_lp.order_paid", order_id: orderId, intake_version: "tirzepatide_lp", submitted_at: submittedAt,
    first_name: p.first_name, last_name: p.last_name, email: p.email, phone: p.phone,
    date_of_birth: p.date_of_birth, state: p.state, biological_sex: p.biological_sex,
    shipping_address_line1: p.shipping_address_line1, shipping_address_line2: p.shipping_address_line2,
    shipping_city: p.shipping_city, shipping_state: p.shipping_state, shipping_zip: p.shipping_zip,
    medication_choice: p.medication_choice === "Not Sure" ? "Not sure" : p.medication_choice,
    plan: p.plan === "monthly" ? "Monthly" : "3-Month", amount_paid: (payment.amount_cents / 100).toFixed(2),
    shipping_fee: (payment.shipping_fee_cents / 100).toFixed(2), currency: payment.currency,
    payment_processor: payment.payment_processor === "netvalve" ? "corepay" : "paypal",
    ...(payment.payment_processor === "netvalve" ? {payment_gateway: "netvalve"} : {}),
    payment_transaction_id: payment.capture_id, paid_at: payment.paid_at,
    ...(payment.shipping ? {pharmacy_route: payment.shipping.pharmacy_route, shipping_service: payment.shipping.shipping_service,
      shipments_in_plan: payment.shipping.shipments_in_plan, vials_per_shipment: payment.shipping.vials_per_shipment,
      cerbo_task_description: `Route: ${payment.shipping.pharmacy_route} · Shipping $${(payment.shipping_fee_cents / 100).toFixed(2)}`} : {}),
    primary_goal: p.primary_goal, pregnancy_breastfeeding: p.biological_sex === "Male" ? "Not applicable" : p.pregnancy_breastfeeding,
    ...phase1Measurements(p), weight_lbs: p.weight_lbs, goal_weight_lbs: p.goal_weight_lbs,
    medical_conditions: p.medical_conditions.join(", ") || "None of these", recent_upcoming_surgery: p.recent_upcoming_surgery,
    surgery_details: p.surgery_details, prior_glp1_use: p.prior_glp1_use, phase1_summary: tirzepatidePhase1Summary(p),
    status: "paid_medical_file_pending",
  };
}
