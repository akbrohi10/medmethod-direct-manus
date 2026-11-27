import type { Express } from "express";
import { createExpressMiddleware } from "@trpc/server/adapters/express";
import { eq } from "drizzle-orm";
import { router } from "./_core/trpc";
import { createContext } from "./_core/context";
import { sdk } from "./_core/sdk";
import { tirzepatideLpRouter } from "./routers/tirzepatideLp";
import { tirzepatideLpDocuments } from "./tirzepatideLpDocuments";
import { getTirzepatideDelivery, tirzepatideLpPayment, tirzepatideLpStore } from "./tirzepatideLpRuntime";
import { getDb } from "./db";
import { tirzepatideLpConfig } from "../drizzle/schema";

export function registerTirzepatideLpRoutes(app: Express) {
  tirzepatideLpDocuments.register(app);
  // The standalone client POSTs even queries so state/plan never appear in request URLs.
  // This adapter is isolated; no method/behavior changes to the existing application tRPC endpoint.
  app.use("/api/tirzepatide-lp/trpc", createExpressMiddleware({router: router({tirzepatideLp: tirzepatideLpRouter}), createContext, allowMethodOverride: true}));
  // Prepared only. No cron is created/enabled here, at startup, or through the admin panel.
  app.post("/api/scheduled/tirzepatide-lp", async (req, res) => {
    let taskUid: string;
    try { const user = await sdk.authenticateRequest(req); if (!user.isCron || !user.taskUid) return res.status(403).json({error: "cron-only"}); taskUid = user.taskUid; }
    catch { return res.status(403).json({error: "cron-only"}); }
    try {
      const db = await getDb(); if (!db) throw new Error();
      const rows = await db.select().from(tirzepatideLpConfig).where(eq(tirzepatideLpConfig.scheduleCronTaskUid, taskUid)).limit(1);
      if (!rows[0] || rows[0].workerEnabled !== 1) return res.json({ok: true, skipped: "disabled-or-orphan"});
      const delivery = await getTirzepatideDelivery();
      const candidates = await tirzepatideLpStore.candidates(Date.now(), 5);
      for (const uuid of candidates) {
        const record = await tirzepatideLpStore.withRecord(uuid, locked => locked.read());
        if (!record || record.is_test || record.mode !== "live" || record.adminSample) continue;
        try {
          if (record.state === "verified") await delivery.process(uuid);
          else if (record.paypalOrderId && ["ready", "capture_uncertain"].includes(record.state)) {
            // GET reconciliation only: never auto-capture or replace an uncertain payment.
            await tirzepatideLpPayment.status({clientCheckoutUUID: uuid, paymentToken: record.paymentToken, paypalOrderId: record.paypalOrderId});
            await delivery.process(uuid);
          }
        } catch { /* Keep the encrypted record due; never expose clinical/provider errors. */ }
      }
      return res.json({ok: true, processed: candidates.length});
    } catch { return res.status(500).json({error: "Delivery worker unavailable.", context: {callback: "/api/scheduled/tirzepatide-lp"}, timestamp: Date.now()}); }
  });
}
