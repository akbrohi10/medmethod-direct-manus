/** Existing shared-deposit source identifiers, not additional public routes.
 * Masterclass2/3/4 share /masterclass; the two redesign overlays retain /.
 * Separate checkouts, arbitrary redesign pages and demo sources are excluded.
 */
export const CONSULTATION_APPLE_PAY_SOURCES = [
  "/",
  "/masterclass",
  "/free-masterclass",
  "/lp/hrt2",
  "/lp/hrt3",
  "/lp/WL",
] as const;

export type ConsultationApplePaySource = typeof CONSULTATION_APPLE_PAY_SOURCES[number];

export function isConsultationApplePaySource(source: unknown): source is ConsultationApplePaySource {
  return CONSULTATION_APPLE_PAY_SOURCES.some(allowed => source === allowed);
}
