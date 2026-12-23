/** Fixed NetValve environments for the normal /Tirzepatide-LP checkout only. */
export type TirzepatideLpNetvalveMode = "sandbox" | "live";

export const TIRZEPATIDE_LP_NETVALVE_ENVIRONMENTS = Object.freeze({
  sandbox: Object.freeze({
    apiOrigin: "https://payment-api.uat.sandbox-netvalve.com",
    sdkOrigin: "https://tokenfield.uat.sandbox-netvalve.com",
  }),
  live: Object.freeze({
    apiOrigin: "https://api.netvalve.com",
    sdkOrigin: "https://tokenfield.netvalve.com",
  }),
});

/** Only an absent selector defaults to Sandbox; invalid configured values fail closed. */
export function selectTirzepatideLpNetvalveMode(value: string | undefined): TirzepatideLpNetvalveMode {
  if (value === undefined) return "sandbox";
  if (value === "sandbox" || value === "live") return value;
  throw new Error("Checkout mode is unavailable.");
}
