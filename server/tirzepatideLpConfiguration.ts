import { eq } from "drizzle-orm";
import { getDb } from "./db";
import { tirzepatideLpConfig } from "../drizzle/schema";
import { Glp1ShippingConfigSchema, loadGlp1ShippingConfig, type Glp1ShippingConfig } from "./tirzepatideLpShipping";

export async function getTirzepatideShippingConfig(): Promise<Glp1ShippingConfig> {
  const db = await getDb();
  if (!db) throw new Error("Shipping configuration is unavailable.");
  const rows = await db.select().from(tirzepatideLpConfig).where(eq(tirzepatideLpConfig.id, 1)).limit(1);
  return rows[0]?.shippingConfigJson
    ? Glp1ShippingConfigSchema.parse(JSON.parse(rows[0].shippingConfigJson))
    : loadGlp1ShippingConfig();
}

/** Authorization is enforced by the admin-only tRPC procedure, never browser flags. */
export async function updateTirzepatideShippingConfig(value: unknown): Promise<Glp1ShippingConfig> {
  const now = Date.now();
  const config = Glp1ShippingConfigSchema.parse(value);
  config.last_updated = new Date(now).toISOString();
  const db = await getDb();
  if (!db) throw new Error("Shipping configuration is unavailable.");
  await db.insert(tirzepatideLpConfig).values({id: 1, shippingConfigJson: JSON.stringify(config), updatedAt: now})
    .onDuplicateKeyUpdate({set: {shippingConfigJson: JSON.stringify(config), updatedAt: now}});
  return config;
}
