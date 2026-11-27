import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  GLP1_PHARMACY_PRIORITY,
  GLP1_ROUTING_STATES,
  Glp1ShippingConfigSchema,
  Glp1ShippingConfigError,
  Glp1ShippingUnservedError,
  TIRZEPATIDE_LP_MEDICATION_CENTS,
  glp1ShippingConfigSchema,
  loadGlp1ShippingConfig,
  normalizeGlp1ShippingState,
  patientQuote,
  quoteTirzepatideLpShipping,
  type Glp1PharmacyRoute,
  type Glp1RoutingStatus,
  type Glp1ShippingConfig,
  type Glp1ShippingPlan,
} from "./tirzepatideLpShipping";

vi.mock("node:fs", async () => {
  const actual = await vi.importActual<typeof import("node:fs")>("node:fs");
  return { ...actual, readFileSync: vi.fn(actual.readFileSync) };
});

beforeEach(async () => {
  vi.stubEnv("NODE_ENV", "test");
  const actual = await vi.importActual<typeof import("node:fs")>("node:fs");
  vi.mocked(readFileSync).mockReset().mockImplementation(actual.readFileSync);
});

afterEach(() => vi.unstubAllEnvs());

// Independent copy of the approved table: HoustonRx / Promise / West Egg.
const stateCases: Array<{
  state: string;
  statuses: [Glp1RoutingStatus, Glp1RoutingStatus, Glp1RoutingStatus];
  route: Glp1PharmacyRoute;
  monthly: number;
  quarter: number;
}> = [
  {
    state: "Alabama",
    statuses: ["ACTIVE", "NO", "NO"],
    route: "HoustonRx",
    monthly: 2500,
    quarter: 2500,
  },
  {
    state: "Arizona",
    statuses: ["ACTIVE", "ACTIVE", "ACTIVE"],
    route: "HoustonRx",
    monthly: 2500,
    quarter: 2500,
  },
  {
    state: "Colorado",
    statuses: ["ACTIVE", "ACTIVE", "ACTIVE"],
    route: "HoustonRx",
    monthly: 2500,
    quarter: 2500,
  },
  {
    state: "District of Columbia",
    statuses: ["NO", "ACTIVE", "NO"],
    route: "Promise",
    monthly: 3000,
    quarter: 3000,
  },
  {
    state: "Florida",
    statuses: ["ACTIVE", "ACTIVE", "ACTIVE"],
    route: "HoustonRx",
    monthly: 2500,
    quarter: 2500,
  },
  {
    state: "Georgia",
    statuses: ["ACTIVE", "ACTIVE", "ACTIVE"],
    route: "HoustonRx",
    monthly: 2500,
    quarter: 2500,
  },
  {
    state: "Illinois",
    statuses: ["ACTIVE", "ACTIVE", "ACTIVE"],
    route: "HoustonRx",
    monthly: 2500,
    quarter: 2500,
  },
  {
    state: "Maryland",
    statuses: ["ACTIVE", "ACTIVE", "ACTIVE"],
    route: "HoustonRx",
    monthly: 2500,
    quarter: 2500,
  },
  {
    state: "Michigan",
    statuses: ["PENDING", "ACTIVE", "ACTIVE"],
    route: "Promise",
    monthly: 3000,
    quarter: 3000,
  },
  {
    state: "New Jersey",
    statuses: ["ACTIVE", "ACTIVE", "ACTIVE"],
    route: "HoustonRx",
    monthly: 2500,
    quarter: 2500,
  },
  {
    state: "North Carolina",
    statuses: ["NO", "ACTIVE", "ACTIVE"],
    route: "Promise",
    monthly: 3000,
    quarter: 3000,
  },
  {
    state: "Ohio",
    statuses: ["NO", "ACTIVE", "ACTIVE"],
    route: "Promise",
    monthly: 3000,
    quarter: 3000,
  },
  {
    state: "Pennsylvania",
    statuses: ["ACTIVE", "ACTIVE", "ACTIVE"],
    route: "HoustonRx",
    monthly: 2500,
    quarter: 2500,
  },
  {
    state: "Tennessee",
    statuses: ["ACTIVE", "ACTIVE", "NO"],
    route: "HoustonRx",
    monthly: 2500,
    quarter: 2500,
  },
  {
    state: "Texas",
    statuses: ["ACTIVE", "NO", "ACTIVE"],
    route: "HoustonRx",
    monthly: 2500,
    quarter: 2500,
  },
  {
    state: "Virginia",
    statuses: ["PENDING", "PENDING", "ACTIVE"],
    route: "West Egg",
    monthly: 3000,
    quarter: 9000,
  },
  {
    state: "Washington",
    statuses: ["ACTIVE", "ACTIVE", "ACTIVE"],
    route: "HoustonRx",
    monthly: 2500,
    quarter: 2500,
  },
];

const services = {
  HoustonRx: "Overnight",
  Promise: "Express Overnight",
  "West Egg": "Overnight cold-chain",
};

function mutableConfig(): Glp1ShippingConfig {
  return structuredClone(loadGlp1ShippingConfig());
}

function captureError(callback: () => unknown): Error {
  try {
    callback();
  } catch (error) {
    expect(error).toBeInstanceOf(Error);
    return error as Error;
  }
  throw new Error("Expected callback to throw");
}

function deepFreeze<T>(value: T): T {
  if (value && typeof value === "object") {
    Object.values(value).forEach(deepFreeze);
    Object.freeze(value);
  }
  return value;
}

function amount(cents: number): string {
  return (cents / 100).toFixed(2);
}

describe("approved GLP-1 shipping config", () => {
  it("loads the exact table, timestamp, priority, fees and editable default plans from disk", () => {
    const config = loadGlp1ShippingConfig();
    expect(Glp1ShippingConfigSchema).toBe(glp1ShippingConfigSchema);
    expect(glp1ShippingConfigSchema.safeParse(config).success).toBe(true);
    expect(config.priority).toEqual(["HoustonRx", "Promise", "West Egg"]);
    expect(config.priority).toEqual(GLP1_PHARMACY_PRIORITY);
    expect(new Date(config.last_updated).toISOString()).toBe(
      config.last_updated
    );
    expect(Object.keys(config.routing).sort()).toEqual(
      [...GLP1_ROUTING_STATES].sort()
    );
    expect(config.fees).toEqual({
      HoustonRx: { shipping_service: "Overnight", per_shipment_cents: 2500 },
      Promise: {
        shipping_service: "Express Overnight",
        florida_per_shipment_cents: 2500,
        other_state_per_shipment_cents: 3000,
      },
      "West Egg": {
        shipping_service: "Overnight cold-chain",
        per_vial_per_strength_cents: 3000,
      },
    });
    expect(config.plans).toEqual({
      monthly: { shipments_in_plan: 1, vials_per_shipment: 1 },
      quarter: { shipments_in_plan: 1, vials_per_shipment: 3 },
    });
    expect(TIRZEPATIDE_LP_MEDICATION_CENTS).toEqual({
      monthly: 14900,
      quarter: 29900,
    });
  });

  it("resolves development JSON relative to the module, not the working directory", () => {
    loadGlp1ShippingConfig();
    expect(readFileSync).toHaveBeenCalledWith(
      resolve(import.meta.dirname, "../config/glp1-shipping.json"),
      "utf8"
    );
  });

  it("resolves production JSON beside the bundled module in config/", () => {
    const config = loadGlp1ShippingConfig();
    vi.mocked(readFileSync).mockReturnValue(JSON.stringify(config));
    vi.stubEnv("NODE_ENV", "production");
    expect(loadGlp1ShippingConfig()).toEqual(config);
    expect(readFileSync).toHaveBeenLastCalledWith(
      resolve(import.meta.dirname, "config/glp1-shipping.json"),
      "utf8"
    );
  });

  it("rereads disk on every load rather than caching a mutable snapshot", () => {
    const first = loadGlp1ShippingConfig();
    first.plans.quarter.shipments_in_plan = 9;
    const second = loadGlp1ShippingConfig();
    expect(second).not.toBe(first);
    expect(second.plans.quarter.shipments_in_plan).toBe(1);
    expect(readFileSync).toHaveBeenCalledTimes(2);
  });

  const invalidMutations: Array<[string, (config: any) => void]> = [
    [
      "unknown root field",
      config => {
        config.debug = true;
      },
    ],
    [
      "unknown pharmacy",
      config => {
        config.routing.Georgia.OtherPharmacy = "ACTIVE";
      },
    ],
    [
      "unknown state",
      config => {
        config.routing.California = config.routing.Georgia;
      },
    ],
    [
      "unknown routing key",
      config => {
        config.routing.notes = "note";
      },
    ],
    [
      "missing state",
      config => {
        delete config.routing.Georgia;
      },
    ],
    [
      "missing route status",
      config => {
        delete config.routing.Georgia.Promise;
      },
    ],
    [
      "unknown fees pharmacy",
      config => {
        config.fees.OtherPharmacy = config.fees.HoustonRx;
      },
    ],
    [
      "unknown fee field",
      config => {
        config.fees.HoustonRx.notes = "note";
      },
    ],
    [
      "unknown plan",
      config => {
        config.plans.annual = config.plans.quarter;
      },
    ],
    [
      "wrong quarterly plan spelling",
      config => {
        config.plans.quarterly = config.plans.quarter;
        delete config.plans.quarter;
      },
    ],
    [
      "unknown schedule field",
      config => {
        config.plans.quarter.medication_cents = 1;
      },
    ],
    [
      "reordered priority",
      config => {
        config.priority = ["Promise", "HoustonRx", "West Egg"];
      },
    ],
    [
      "short priority",
      config => {
        config.priority = ["HoustonRx", "Promise"];
      },
    ],
    [
      "duplicate priority",
      config => {
        config.priority = ["HoustonRx", "Promise", "Promise"];
      },
    ],
    [
      "extra priority route",
      config => {
        config.priority.push("OtherPharmacy");
      },
    ],
    [
      "unknown status",
      config => {
        config.routing.Georgia.HoustonRx = "AVAILABLE";
      },
    ],
    [
      "lowercase status",
      config => {
        config.routing.Georgia.HoustonRx = "active";
      },
    ],
    [
      "invalid timestamp",
      config => {
        config.last_updated = "not a date";
      },
    ],
    [
      "non-ISO timestamp",
      config => {
        config.last_updated = "November 27, 2026";
      },
    ],
    [
      "date without time",
      config => {
        config.last_updated = "2026-11-27";
      },
    ],
    [
      "wrong service",
      config => {
        config.fees.HoustonRx.shipping_service = "Ground";
      },
    ],
    [
      "negative fee",
      config => {
        config.fees.HoustonRx.per_shipment_cents = -1;
      },
    ],
    [
      "fractional fee",
      config => {
        config.fees.HoustonRx.per_shipment_cents = 2.5;
      },
    ],
    [
      "numeric string fee",
      config => {
        config.fees.HoustonRx.per_shipment_cents = "2500";
      },
    ],
    [
      "unsafe fee",
      config => {
        config.fees.HoustonRx.per_shipment_cents = Number.MAX_SAFE_INTEGER + 1;
      },
    ],
    [
      "zero shipment count",
      config => {
        config.plans.monthly.shipments_in_plan = 0;
      },
    ],
    [
      "negative vial count",
      config => {
        config.plans.quarter.vials_per_shipment = -1;
      },
    ],
    [
      "fractional vial count",
      config => {
        config.plans.quarter.vials_per_shipment = 1.5;
      },
    ],
    [
      "unsafe shipment count",
      config => {
        config.plans.monthly.shipments_in_plan = Number.MAX_SAFE_INTEGER + 1;
      },
    ],
  ];

  it.each(invalidMutations)(
    "rejects %s both in schema and in server quotes",
    (_label, mutate) => {
      const config = mutableConfig();
      mutate(config);
      expect(glp1ShippingConfigSchema.safeParse(config).success).toBe(false);
      expect(() =>
        quoteTirzepatideLpShipping({
          state: "Georgia",
          plan: "monthly",
          config,
        })
      ).toThrow(Glp1ShippingConfigError);
    }
  );

  it("accepts ISO offsets and editable positive schedule values without normalizing them away", () => {
    const config = mutableConfig();
    config.last_updated = "2026-11-28T01:30:00+08:00";
    config.plans.quarter = { shipments_in_plan: 3, vials_per_shipment: 2 };
    expect(glp1ShippingConfigSchema.parse(config)).toEqual(config);
  });

  it.each(["invalid JSON", "invalid schema", "read failure"])(
    "hides internal details on %s",
    failure => {
      if (failure === "invalid JSON") {
        vi.mocked(readFileSync).mockReturnValue(
          '{"secret":"private-provider-setting"'
        );
      } else if (failure === "invalid schema") {
        vi.mocked(readFileSync).mockReturnValue(
          '{"secret":"private-provider-setting"}'
        );
      } else {
        vi.mocked(readFileSync).mockImplementation(() => {
          throw new Error("ENOENT /internal/private-provider-setting.json");
        });
      }
      const error = captureError(loadGlp1ShippingConfig);
      expect(error).toBeInstanceOf(Glp1ShippingConfigError);
      expect(error.message).not.toMatch(
        /private-provider|ENOENT|internal|secret/
      );
    }
  );
});

describe("all 17 states, monthly and quarter", () => {
  it.each(stateCases)(
    "$state preserves approved statuses and routes/fees",
    row => {
      const config = loadGlp1ShippingConfig();
      expect(
        GLP1_PHARMACY_PRIORITY.map(
          route =>
            config.routing[row.state as keyof typeof config.routing][route]
        )
      ).toEqual(row.statuses);
      for (const plan of ["monthly", "quarter"] as const) {
        expect(
          quoteTirzepatideLpShipping({ state: row.state, plan, config })
        ).toEqual({
          shippingCents: row[plan],
          pharmacy_route: row.route,
          shipping_service: services[row.route],
          shipments_in_plan: 1,
          vials_per_shipment: plan === "monthly" ? 1 : 3,
          config_updated_at: config.last_updated,
        });
      }
    }
  );

  it.each(["monthly", "quarter"] as const)(
    "also loads defaults when no override is supplied: %s",
    plan => {
      expect(
        quoteTirzepatideLpShipping({ state: "Virginia", plan }).shippingCents
      ).toBe(plan === "monthly" ? 3000 : 9000);
    }
  );

  it.each(["California", "CA", "california"])(
    "blocks %s for BOTH plans with exact safe patient text",
    state => {
      for (const plan of ["monthly", "quarter"] as const) {
        const error = captureError(() =>
          quoteTirzepatideLpShipping({ state, plan })
        );
        expect(error).toBeInstanceOf(Glp1ShippingUnservedError);
        expect(error).toMatchObject({
          code: "GLP1_STATE_UNSERVED",
          state: "California",
          patientMessage:
            "We don't ship to California yet. Questions? Call our Care Team at (888) 362-7011.",
          message:
            "We don't ship to California yet. Questions? Call our Care Team at (888) 362-7011.",
        });
        expect(JSON.stringify(error)).not.toMatch(/HoustonRx|Promise|West Egg/);
      }
    }
  );

  it("blocks every US state outside the 17 approved entries", () => {
    const codes = [
      "AK",
      "AR",
      "CA",
      "CT",
      "DE",
      "HI",
      "ID",
      "IN",
      "IA",
      "KS",
      "KY",
      "LA",
      "ME",
      "MA",
      "MN",
      "MS",
      "MO",
      "MT",
      "NE",
      "NV",
      "NH",
      "NM",
      "NY",
      "ND",
      "OK",
      "OR",
      "RI",
      "SC",
      "SD",
      "UT",
      "VT",
      "WV",
      "WI",
      "WY",
    ];
    const config = loadGlp1ShippingConfig();
    for (const state of codes) {
      for (const plan of ["monthly", "quarter"] as const) {
        expect(() =>
          quoteTirzepatideLpShipping({ state, plan, config })
        ).toThrow(Glp1ShippingUnservedError);
      }
    }
  });

  it.each([
    [" ga ", "Georgia"],
    [" fLoRiDa ", "Florida"],
    ["DC", "District of Columbia"],
    [" district   of columbia ", "District of Columbia"],
    [" nc ", "North Carolina"],
    ["VA", "Virginia"],
  ])("normalizes %s to %s", (input, expectedState) => {
    expect(normalizeGlp1ShippingState(input)).toBe(expectedState);
    expect(patientQuote({ state: input, plan: "monthly" }).state).toBe(
      expectedState
    );
  });

  it.each([
    "",
    "__proto__",
    "constructor",
    "<script>private</script>",
    "West Egg",
    "DC <img>",
  ])("fails closed without echoing unknown input %s", state => {
    const error = captureError(() =>
      quoteTirzepatideLpShipping({ state, plan: "monthly" })
    );
    expect(error).toBeInstanceOf(Glp1ShippingUnservedError);
    expect(error.message).toBe(
      "We don't ship to your state yet. Questions? Call our Care Team at (888) 362-7011."
    );
  });

  it("rejects invalid plan values instead of silently using monthly", () => {
    expect(() =>
      quoteTirzepatideLpShipping({
        state: "Georgia",
        plan: "quarterly" as Glp1ShippingPlan,
      })
    ).toThrow();
  });
});

describe("ACTIVE-only fixed-priority fallback", () => {
  it("HoustonRx wins when all three routes are ACTIVE, regardless of a cheaper alternative", () => {
    const config = mutableConfig();
    config.fees["West Egg"].per_vial_per_strength_cents = 0;
    expect(
      quoteTirzepatideLpShipping({ state: "Georgia", plan: "quarter", config })
        .pharmacy_route
    ).toBe("HoustonRx");
  });

  it.each(["PENDING", "NO"] as const)(
    "skips HoustonRx %s and uses Promise Florida pricing",
    status => {
      const config = mutableConfig();
      config.routing.Florida.HoustonRx = status;
      for (const plan of ["monthly", "quarter"] as const) {
        expect(
          quoteTirzepatideLpShipping({ state: "Florida", plan, config })
        ).toMatchObject({
          pharmacy_route: "Promise",
          shipping_service: "Express Overnight",
          shippingCents: 2500,
        });
      }
    }
  );

  it.each(["Michigan", "North Carolina", "Ohio", "District of Columbia"])(
    "Promise charges non-Florida per shipment in %s",
    state => {
      const config = mutableConfig();
      config.plans.quarter.shipments_in_plan = 3;
      expect(
        quoteTirzepatideLpShipping({ state, plan: "quarter", config })
      ).toMatchObject({
        pharmacy_route: "Promise",
        shippingCents: config.fees.Promise.other_state_per_shipment_cents * 3,
        shipments_in_plan: 3,
        vials_per_shipment: 3,
      });
    }
  );

  it.each([
    ["NO", "NO"],
    ["NO", "PENDING"],
    ["PENDING", "NO"],
    ["PENDING", "PENDING"],
  ] as const)(
    "skips HoustonRx %s and Promise %s for ACTIVE West Egg",
    (houston, promise) => {
      const config = mutableConfig();
      config.routing.Georgia.HoustonRx = houston;
      config.routing.Georgia.Promise = promise;
      expect(
        quoteTirzepatideLpShipping({
          state: "Georgia",
          plan: "quarter",
          config,
        })
      ).toMatchObject({
        pharmacy_route: "West Egg",
        shippingCents: 9000,
      });
    }
  );

  it.each(["PENDING", "NO"] as const)(
    "unserved when the final West Egg route is %s",
    status => {
      const config = mutableConfig();
      config.routing.Virginia["West Egg"] = status;
      const error = captureError(() =>
        quoteTirzepatideLpShipping({
          state: "Virginia",
          plan: "quarter",
          config,
        })
      );
      expect(error).toBeInstanceOf(Glp1ShippingUnservedError);
      expect(error.message).toBe(
        "We don't ship to Virginia yet. Questions? Call our Care Team at (888) 362-7011."
      );
    }
  );

  it("Texas falls directly from HoustonRx to West Egg because Promise is NO", () => {
    const config = mutableConfig();
    config.routing.Texas.HoustonRx = "PENDING";
    expect(
      quoteTirzepatideLpShipping({ state: "Texas", plan: "monthly", config })
    ).toMatchObject({
      pharmacy_route: "West Egg",
      shippingCents: 3000,
    });
  });

  it("Alabama becomes unserved when HoustonRx is not ACTIVE", () => {
    const config = mutableConfig();
    config.routing.Alabama.HoustonRx = "PENDING";
    expect(() =>
      quoteTirzepatideLpShipping({ state: "Alabama", plan: "monthly", config })
    ).toThrow(Glp1ShippingUnservedError);
  });
});

describe("editable schedules, override preservation and public allowlist", () => {
  it("uses an explicit durable override without a disk read and without modifying frozen values", () => {
    const config = mutableConfig();
    config.last_updated = "2026-11-28T00:00:00.000Z";
    config.plans.quarter = { shipments_in_plan: 3, vials_per_shipment: 2 };
    config.fees["West Egg"].per_vial_per_strength_cents = 3100;
    const before = structuredClone(config);
    deepFreeze(config);
    vi.mocked(readFileSync).mockImplementation(() => {
      throw new Error("Override must not read disk");
    });
    expect(
      quoteTirzepatideLpShipping({ state: "Virginia", plan: "quarter", config })
    ).toEqual({
      shippingCents: 3100 * 3 * 2,
      pharmacy_route: "West Egg",
      shipping_service: "Overnight cold-chain",
      shipments_in_plan: 3,
      vials_per_shipment: 2,
      config_updated_at: before.last_updated,
    });
    expect(config).toEqual(before);
  });

  it("HoustonRx charges by shipment, not vial; monthly and quarter edits are independent", () => {
    const config = mutableConfig();
    config.plans.monthly = { shipments_in_plan: 2, vials_per_shipment: 4 };
    config.plans.quarter = { shipments_in_plan: 3, vials_per_shipment: 2 };
    expect(
      quoteTirzepatideLpShipping({ state: "Georgia", plan: "monthly", config })
    ).toMatchObject({
      shippingCents: 2500 * 2,
      shipments_in_plan: 2,
      vials_per_shipment: 4,
    });
    expect(
      quoteTirzepatideLpShipping({ state: "Georgia", plan: "quarter", config })
    ).toMatchObject({
      shippingCents: 2500 * 3,
      shipments_in_plan: 3,
      vials_per_shipment: 2,
    });
    expect(config.plans).toEqual({
      monthly: { shipments_in_plan: 2, vials_per_shipment: 4 },
      quarter: { shipments_in_plan: 3, vials_per_shipment: 2 },
    });
  });

  it("preserves editable fee overrides and fixed server-only medication prices", () => {
    const config = mutableConfig();
    config.fees.HoustonRx.per_shipment_cents = 2750;
    config.fees.Promise.florida_per_shipment_cents = 2600;
    config.fees.Promise.other_state_per_shipment_cents = 3200;
    config.routing.Florida.HoustonRx = "NO";
    expect(
      patientQuote({ state: "Georgia", plan: "monthly", config })
    ).toMatchObject({
      medication_cents: 14900,
      shipping_fee: amount(2750),
      total: amount(14900 + 2750),
    });
    expect(
      patientQuote({ state: "Florida", plan: "quarter", config })
    ).toMatchObject({
      medication_cents: 29900,
      shipping_fee: amount(2600),
      total: amount(29900 + 2600),
    });
    expect(
      patientQuote({ state: "Michigan", plan: "quarter", config })
    ).toMatchObject({
      medication_cents: 29900,
      shipping_fee: amount(3200),
      total: amount(29900 + 3200),
    });
  });

  it.each(stateCases)(
    "public mapper for $state exposes only state, plan and prices",
    row => {
      const config = loadGlp1ShippingConfig();
      for (const plan of ["monthly", "quarter"] as const) {
        const result = patientQuote({ state: row.state, plan, config });
        const medication = TIRZEPATIDE_LP_MEDICATION_CENTS[plan];
        expect(result).toEqual({
          state: row.state,
          plan,
          medication_cents: medication,
          shipping_fee: amount(row[plan]),
          total: amount(medication + row[plan]),
        });
        expect(JSON.stringify(result)).not.toMatch(
          /HoustonRx|Promise|West Egg|pharmacy|shipping_service|config_updated_at/
        );
      }
    }
  );

  it("patient mapper also blocks California rather than producing a medication-only quote", () => {
    expect(() =>
      patientQuote({ state: "California", plan: "monthly" })
    ).toThrow(Glp1ShippingUnservedError);
    expect(() =>
      patientQuote({ state: "California", plan: "quarter" })
    ).toThrow(Glp1ShippingUnservedError);
  });

  it("fails closed if multiplication exceeds safe integer cents", () => {
    const config = mutableConfig();
    config.plans.quarter.vials_per_shipment = Number.MAX_SAFE_INTEGER;
    expect(() =>
      quoteTirzepatideLpShipping({ state: "Virginia", plan: "quarter", config })
    ).toThrow(Glp1ShippingConfigError);
  });

  it("fails closed if total exceeds safe integer cents even when shipping is safe", () => {
    const config = mutableConfig();
    config.fees.HoustonRx.per_shipment_cents = Number.MAX_SAFE_INTEGER;
    expect(
      quoteTirzepatideLpShipping({ state: "Georgia", plan: "monthly", config })
        .shippingCents
    ).toBe(Number.MAX_SAFE_INTEGER);
    expect(() =>
      patientQuote({ state: "Georgia", plan: "monthly", config })
    ).toThrow(Glp1ShippingConfigError);
  });
});
