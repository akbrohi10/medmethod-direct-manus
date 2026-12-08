/** Shared medication prices; shipping and payment verification remain server-owned. */
export const TIRZEPATIDE_LP_MEDICATION_CENTS = Object.freeze({
  monthly: 14900,
  quarter: 29900,
} as const);

export const TIRZEPATIDE_LP_PLANS = Object.freeze({
  monthly: Object.freeze({
    name: "Monthly – Tirzepatide (1-Month Supply)",
    price: TIRZEPATIDE_LP_MEDICATION_CENTS.monthly / 100,
  }),
  quarter: Object.freeze({
    name: "3 Months – Tirzepatide (3-Month Supply)",
    price: TIRZEPATIDE_LP_MEDICATION_CENTS.quarter / 100,
  }),
});
