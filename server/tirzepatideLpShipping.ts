import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { z } from "zod";

export const GLP1_PHARMACY_PRIORITY = [
  "HoustonRx",
  "Promise",
  "West Egg",
] as const;
export const glp1PharmacySchema = z.enum(GLP1_PHARMACY_PRIORITY);
export const glp1RoutingStatusSchema = z.enum(["ACTIVE", "PENDING", "NO"]);
export const glp1ShippingPlanSchema = z.enum(["monthly", "quarter"]);

export type Glp1PharmacyRoute = z.infer<typeof glp1PharmacySchema>;
export type Glp1RoutingStatus = z.infer<typeof glp1RoutingStatusSchema>;
export type Glp1ShippingPlan = z.infer<typeof glp1ShippingPlanSchema>;

export const GLP1_ROUTING_STATES = [
  "Alabama",
  "Arizona",
  "Colorado",
  "District of Columbia",
  "Florida",
  "Georgia",
  "Illinois",
  "Maryland",
  "Michigan",
  "New Jersey",
  "North Carolina",
  "Ohio",
  "Pennsylvania",
  "Tennessee",
  "Texas",
  "Virginia",
  "Washington",
] as const;

export const glp1RoutingStateSchema = z.enum(GLP1_ROUTING_STATES);
export type Glp1RoutingState = z.infer<typeof glp1RoutingStateSchema>;

const safeCentsSchema = z
  .number()
  .int()
  .nonnegative()
  .max(Number.MAX_SAFE_INTEGER);
const positiveCountSchema = z
  .number()
  .int()
  .positive()
  .max(Number.MAX_SAFE_INTEGER);

export const glp1StateRoutingSchema = z
  .object({
    HoustonRx: glp1RoutingStatusSchema,
    Promise: glp1RoutingStatusSchema,
    "West Egg": glp1RoutingStatusSchema,
  })
  .strict();

export const glp1PlanScheduleSchema = z
  .object({
    shipments_in_plan: positiveCountSchema,
    vials_per_shipment: positiveCountSchema,
  })
  .strict();

/** Strict at every level: unknown states, pharmacies, statuses and fields fail closed. */
export const glp1ShippingConfigSchema = z
  .object({
    last_updated: z.iso.datetime({ offset: true }),
    priority: z.tuple([
      z.literal("HoustonRx"),
      z.literal("Promise"),
      z.literal("West Egg"),
    ]),
    routing: z.record(glp1RoutingStateSchema, glp1StateRoutingSchema),
    fees: z
      .object({
        HoustonRx: z
          .object({
            shipping_service: z.literal("Overnight"),
            per_shipment_cents: safeCentsSchema,
          })
          .strict(),
        Promise: z
          .object({
            shipping_service: z.literal("Express Overnight"),
            florida_per_shipment_cents: safeCentsSchema,
            other_state_per_shipment_cents: safeCentsSchema,
          })
          .strict(),
        "West Egg": z
          .object({
            shipping_service: z.literal("Overnight cold-chain"),
            per_vial_per_strength_cents: safeCentsSchema,
          })
          .strict(),
      })
      .strict(),
    plans: z
      .object({
        monthly: glp1PlanScheduleSchema,
        quarter: glp1PlanScheduleSchema,
      })
      .strict(),
  })
  .strict();

export const Glp1ShippingConfigSchema = glp1ShippingConfigSchema;
export type Glp1ShippingConfig = z.infer<typeof glp1ShippingConfigSchema>;

/** Server-only medication prices. Plan scheduling overrides never change these. */
export const TIRZEPATIDE_LP_MEDICATION_CENTS = Object.freeze({
  monthly: 14900,
  quarter: 29900,
});

const US_STATE_NAMES = {
  AL: "Alabama",
  AK: "Alaska",
  AZ: "Arizona",
  AR: "Arkansas",
  CA: "California",
  CO: "Colorado",
  CT: "Connecticut",
  DE: "Delaware",
  DC: "District of Columbia",
  FL: "Florida",
  GA: "Georgia",
  HI: "Hawaii",
  ID: "Idaho",
  IL: "Illinois",
  IN: "Indiana",
  IA: "Iowa",
  KS: "Kansas",
  KY: "Kentucky",
  LA: "Louisiana",
  ME: "Maine",
  MD: "Maryland",
  MA: "Massachusetts",
  MI: "Michigan",
  MN: "Minnesota",
  MS: "Mississippi",
  MO: "Missouri",
  MT: "Montana",
  NE: "Nebraska",
  NV: "Nevada",
  NH: "New Hampshire",
  NJ: "New Jersey",
  NM: "New Mexico",
  NY: "New York",
  NC: "North Carolina",
  ND: "North Dakota",
  OH: "Ohio",
  OK: "Oklahoma",
  OR: "Oregon",
  PA: "Pennsylvania",
  RI: "Rhode Island",
  SC: "South Carolina",
  SD: "South Dakota",
  TN: "Tennessee",
  TX: "Texas",
  UT: "Utah",
  VT: "Vermont",
  VA: "Virginia",
  WA: "Washington",
  WV: "West Virginia",
  WI: "Wisconsin",
  WY: "Wyoming",
} as const;

/** Returns a canonical US state name; unknown input is never echoed to patients. */
export function normalizeGlp1ShippingState(state: string): string | undefined {
  if (typeof state !== "string") return undefined;
  const normalized = state.trim().replace(/\s+/g, " ");
  const code = normalized.toUpperCase();
  if (Object.prototype.hasOwnProperty.call(US_STATE_NAMES, code)) {
    return US_STATE_NAMES[code as keyof typeof US_STATE_NAMES];
  }
  return Object.values(US_STATE_NAMES).find(
    name => name.toLowerCase() === normalized.toLowerCase()
  );
}

export class Glp1ShippingUnservedError extends Error {
  readonly code = "GLP1_STATE_UNSERVED";
  readonly patientMessage: string;
  readonly state: string;

  constructor(state: string) {
    const safeState = normalizeGlp1ShippingState(state) ?? "your state";
    const patientMessage = `We don't ship to ${safeState} yet. Questions? Call our Care Team at (888) 362-7011.`;
    super(patientMessage);
    this.name = "Glp1ShippingUnservedError";
    this.state = safeState;
    this.patientMessage = patientMessage;
  }
}

export class Glp1ShippingConfigError extends Error {
  readonly code = "GLP1_SHIPPING_CONFIG_INVALID";

  constructor() {
    super(
      "Shipping configuration is unavailable. Please call our Care Team at (888) 362-7011."
    );
    this.name = "Glp1ShippingConfigError";
  }
}

function parseConfig(config: unknown): Glp1ShippingConfig {
  const parsed = glp1ShippingConfigSchema.safeParse(config);
  if (!parsed.success) throw new Glp1ShippingConfigError();
  return parsed.data;
}

/**
 * Read afresh from the module-relative config directory; no import-time
 * snapshot, cache, environment variables, database calls, or network requests.
 * The parent's production build copies the JSON to dist/config beside index.js.
 * Parent callers may instead supply a validated durable-admin override to quote().
 */
export function loadGlp1ShippingConfig(): Glp1ShippingConfig {
  try {
    const configPath =
      process.env.NODE_ENV === "production"
        ? resolve(import.meta.dirname, "config/glp1-shipping.json")
        : resolve(import.meta.dirname, "../config/glp1-shipping.json");
    const source = readFileSync(configPath, "utf8");
    return parseConfig(JSON.parse(source));
  } catch {
    // Do not expose filesystem paths, JSON contents or internal validation details.
    throw new Glp1ShippingConfigError();
  }
}

export type TirzepatideLpShippingInput = {
  state: string;
  plan: Glp1ShippingPlan;
  config?: Glp1ShippingConfig;
};

export type TirzepatideLpShippingQuote = {
  shippingCents: number;
  pharmacy_route: Glp1PharmacyRoute;
  shipping_service: "Overnight" | "Express Overnight" | "Overnight cold-chain";
  shipments_in_plan: number;
  vials_per_shipment: number;
  config_updated_at: string;
};

/**
 * Deterministic and non-mutating with a supplied config. Without one, reads the
 * server-side JSON. ONLY ACTIVE routes are available, in the exact fixed priority.
 * West Egg's fee is per vial/strength, not per shipment: every vial in the editable
 * schedule is charged once, even when the shipment contains multiple strengths.
 */
export function quoteTirzepatideLpShipping({
  state,
  plan,
  config,
}: TirzepatideLpShippingInput): TirzepatideLpShippingQuote {
  const validPlan = glp1ShippingPlanSchema.parse(plan);
  const validConfig =
    config === undefined ? loadGlp1ShippingConfig() : parseConfig(config);
  const canonicalState = normalizeGlp1ShippingState(state);
  const routingState = glp1RoutingStateSchema.safeParse(canonicalState);
  if (!routingState.success) throw new Glp1ShippingUnservedError(state);

  const routing = validConfig.routing[routingState.data];
  const pharmacy = validConfig.priority.find(
    route => routing[route] === "ACTIVE"
  );
  if (!pharmacy) throw new Glp1ShippingUnservedError(state);

  const schedule = validConfig.plans[validPlan];
  let perShipmentCents: number;
  switch (pharmacy) {
    case "HoustonRx":
      perShipmentCents = validConfig.fees.HoustonRx.per_shipment_cents;
      break;
    case "Promise":
      perShipmentCents =
        canonicalState === "Florida"
          ? validConfig.fees.Promise.florida_per_shipment_cents
          : validConfig.fees.Promise.other_state_per_shipment_cents;
      break;
    case "West Egg":
      perShipmentCents =
        validConfig.fees["West Egg"].per_vial_per_strength_cents *
        schedule.vials_per_shipment;
      break;
  }
  const shippingCents = perShipmentCents * schedule.shipments_in_plan;
  if (
    !Number.isSafeInteger(perShipmentCents) ||
    !Number.isSafeInteger(shippingCents)
  ) {
    throw new Glp1ShippingConfigError();
  }

  return {
    shippingCents,
    pharmacy_route: pharmacy,
    shipping_service: validConfig.fees[pharmacy].shipping_service,
    shipments_in_plan: schedule.shipments_in_plan,
    vials_per_shipment: schedule.vials_per_shipment,
    config_updated_at: validConfig.last_updated,
  };
}

export type TirzepatideLpPatientQuote = {
  state: string;
  plan: Glp1ShippingPlan;
  medication_cents: number;
  shipping_fee: string;
  total: string;
};

function formatDollars(cents: number): string {
  // Integer-based formatting avoids precision loss for large validated amounts.
  const value = BigInt(cents);
  const hundred = BigInt(100);
  return `${value / hundred}.${(value % hundred).toString().padStart(2, "0")}`;
}

/** Explicit public allowlist: no pharmacy, service or internal config metadata. */
export function patientQuote(
  input: TirzepatideLpShippingInput
): TirzepatideLpPatientQuote {
  const quote = quoteTirzepatideLpShipping(input);
  const medicationCents = TIRZEPATIDE_LP_MEDICATION_CENTS[input.plan];
  const totalCents = medicationCents + quote.shippingCents;
  if (!Number.isSafeInteger(totalCents)) throw new Glp1ShippingConfigError();
  return {
    state: normalizeGlp1ShippingState(input.state)!,
    plan: input.plan,
    medication_cents: medicationCents,
    shipping_fee: formatDollars(quote.shippingCents),
    total: formatDollars(totalCents),
  };
}
