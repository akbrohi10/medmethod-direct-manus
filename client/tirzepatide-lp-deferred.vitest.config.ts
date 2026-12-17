import { defineConfig } from "vitest/config";
import { fileURLToPath } from "node:url";

/** Patient-only mock tests; no application startup, provider or database access. */
export default defineConfig({
  root: fileURLToPath(new URL("../", import.meta.url)),
  test: {
    environment: "node",
    include: ["client/tirzepatide-lp-deferred*.test.ts"],
  },
});
