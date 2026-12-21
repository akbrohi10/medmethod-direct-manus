import { tirzepatidePhase1Schema, type TirzepatidePhase1 } from "../../../../server/tirzepatideLpModel";
import catalog from "./glp1-catalog.json";

export type RedesignGlp1Phase1 = Omit<TirzepatidePhase1, "medication_choice"> & {
  medication_choice: string;
  drug: string;
  size: string;
  source: "redesign";
  care_selection?: "weight-only" | "weight-hormone";
};

/** Match the inherited email contract without provider or runtime dependencies. */
export function isRedesignGlp1EmailValid(input: unknown): boolean {
  return tirzepatidePhase1Schema.shape.email.safeParse(input).success;
}

/** Pure validation only: no provider, storage, sender, or runtime configuration. */
export function validateRedesignGlp1Phase1(input: unknown): RedesignGlp1Phase1 {
  const fail = () => { throw new Error("Please review your intake answers before payment."); };
  if (!input || typeof input !== "object" || Array.isArray(input)) return fail();
  const raw = { ...input } as Record<string, unknown>;
  const drug = raw.drug;
  if (typeof drug !== "string" || !Object.prototype.hasOwnProperty.call(catalog, drug) || raw.medication_choice !== drug || raw.source !== "redesign") return fail();
  const product = catalog[drug as keyof typeof catalog];
  const size = raw.size;
  if (typeof size !== "string" || !product.variants.some(v => v.plan === raw.plan && v.size === size)) return fail();
  const care = raw.care_selection;
  if (care !== undefined && care !== "weight-only" && care !== "weight-hormone") return fail();
  delete raw.drug; delete raw.size; delete raw.source; delete raw.care_selection;
  raw.medication_choice = "Yes";
  const parsed = tirzepatidePhase1Schema.safeParse(raw);
  if (!parsed.success) return fail();
  const p = parsed.data;
  const today = new Date();
  const [year, month, day] = p.date_of_birth.split("-").map(Number);
  const age = today.getUTCFullYear() - year - (today.getUTCMonth() + 1 < month || (today.getUTCMonth() + 1 === month && today.getUTCDate() < day) ? 1 : 0);
  if (age < 18) throw new Error("You must be 18 or older to use MedMethod Direct.");
  if (p.state !== p.shipping_state) throw new Error(`Your shipping address must be in ${p.state}, where you'll be treated. If you've moved, go back and update your state.`);
  return { ...p, medication_choice: drug, drug, size, source: "redesign", ...(care === undefined ? {} : { care_selection: care }) };
}
