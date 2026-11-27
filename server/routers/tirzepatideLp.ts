import { TRPCError } from "@trpc/server";
import { z } from "zod";
import { publicProcedure, router, superAdminOrAdminProcedure } from "../_core/trpc";
import { getIntakeTextPaymentConfig } from "../intakeTextPaymentService";
import { getTirzepatideShippingConfig, updateTirzepatideShippingConfig } from "../tirzepatideLpConfiguration";
import { patientQuote, Glp1ShippingUnservedError } from "../tirzepatideLpShipping";
import { TirzepatideLpPaymentError, type TirzepatideLpCaptureInput } from "../tirzepatideLpPayment";
import { completeTirzepatideFile, createTirzepatideOrder, getTirzepatideDelivery, kickTirzepatideDelivery,
  restoreTirzepatidePayment, resumeTirzepatideFile, retryTirzepatideDeclined, tirzepatideLpOrigin,
  tirzepatideLpPayment, tirzepatideLpStore } from "../tirzepatideLpRuntime";
import { sendTirzepatideAdminSamples } from "../tirzepatideLpAdminSamples";
import { issueTirzepatideDemoCapability, validateTirzepatideDemoHeader, assertTirzepatideDemoOrder, isTirzepatideOpenDemoHeader, openDemoRateLimitOk } from "../tirzepatideLpDemo";
import { TIRZEPATIDE_LP_KERAGON_HEADER } from "../tirzepatideLpDemo";
import { randomUUID } from "node:crypto";
import { createTirzepatideDemoSimulation } from "../tirzepatideLpDemoSimulation";

const auth = z.object({clientCheckoutUUID: z.string().uuid(), paymentToken: z.string().regex(/^[A-Za-z0-9_-]{43}$/), paypalOrderId: z.string().regex(/^[A-Z0-9]{6,64}$/)}).strict();
const capability = z.string().regex(/^[A-Za-z0-9_-]{43}$/);
const simulation = createTirzepatideDemoSimulation({store: tirzepatideLpStore});
const denied = () => new TRPCError({code: "FORBIDDEN", message: "This demo link is unavailable or expired. Request a new link from an administrator."});
const patient = publicProcedure.use(async ({ctx, next}) => {
  ctx.res.setHeader("Cache-Control", "no-store, private"); ctx.res.setHeader("Referrer-Policy", "no-referrer");
  try { tirzepatideLpOrigin(ctx.req); } catch { throw new TRPCError({code: "FORBIDDEN", message: "Checkout origin is unavailable."}); }
  let tirzDemo: ReturnType<typeof validateTirzepatideDemoHeader>;
  try { tirzDemo = validateTirzepatideDemoHeader(ctx.req); } catch { throw denied(); }
  const tirzOpenDemo = !tirzDemo && isTirzepatideOpenDemoHeader(ctx.req);
  return next({ctx: {...ctx, tirzDemo, tirzOpenDemo}});
});
async function safe<T>(work: () => Promise<T>): Promise<T> {
  try { return await work(); } catch (e) {
    throw new TRPCError({code: "BAD_REQUEST", message: e instanceof TirzepatideLpPaymentError ? e.message : "This request could not be completed. Please check your information or contact the Care Team; do not make another payment."});
  }
}
/** Synthetic records can never be passed to the actual PayPal service, even without a demo header. */
async function guardProviderOrder(value: TirzepatideLpCaptureInput, demo: boolean) {
  await tirzepatideLpStore.withRecord(value.clientCheckoutUUID, async locked => {
    const record = await locked.read();
    if (record?.demoSimulation) throw denied();
    if (demo) assertTirzepatideDemoOrder(record);
  });
}
export const tirzepatideLpRouter = router({
  issueDemoLink: superAdminOrAdminProcedure.mutation(() => issueTirzepatideDemoCapability()),
  demoInfo: patient.query(({ctx}) => {
    if (!ctx.tirzDemo && !ctx.tirzOpenDemo) throw denied();
    return {enabled: true as const, mode: "sandbox" as const, checkout: "simulated" as const, expires_at: ctx.tirzDemo ? ctx.tirzDemo.expires_at : Date.now() + 24 * 60 * 60_000};
  }),
  demoCheckout: patient.input(z.object({checkout_uuid: z.string().uuid(), phase1: z.unknown()}).strict()).mutation(({input, ctx}) => {
    if (!ctx.tirzDemo && !ctx.tirzOpenDemo) throw denied();
    if (ctx.tirzOpenDemo && !openDemoRateLimitOk(String(ctx.req.ip ?? ctx.req.headers["x-forwarded-for"] ?? "unknown"))) throw new TRPCError({code: "TOO_MANY_REQUESTS", message: "Too many demo runs from this connection. Please try again later."});
    return safe(() => simulation.checkout(input, tirzepatideLpOrigin(ctx.req)));
  }),
  demoComplete: patient.input(z.object({auth, medical: z.unknown()}).strict()).mutation(({input, ctx}) => {
    if (!ctx.tirzDemo && !ctx.tirzOpenDemo) throw denied();
    return safe(async () => {
      const result = await simulation.complete(input);
      // Opt-in ?demo=<token>&keragon=1: signed-token links only (never the open link).
      // Sends FIXED dummy Test Tirzepatide events (TEST- order id), never what the demo user typed.
      if (ctx.tirzDemo && ctx.req.headers[TIRZEPATIDE_LP_KERAGON_HEADER] === "1") {
        try {
          const sent = await sendTirzepatideAdminSamples(randomUUID(), tirzepatideLpOrigin(ctx.req), {testOrderPrefix: true});
          console.info(`[demo] keragon test events host=${sent.keragon_host} paid=${sent.paid_http_status} medical=${sent.medical_http_status}`);
        } catch { console.info("[demo] keragon test events failed to send"); }
      }
      return result;
    });
  }),
  config: patient.input(z.object({demo_mode: z.boolean()}).strict()).query(({input, ctx}) => {
    if (input.demo_mode && !ctx.tirzDemo) throw denied();
    return safe(async () => {
      const demo = !!ctx.tirzDemo;
      const config = await getIntakeTextPaymentConfig(demo ? {demo_mode: true} : undefined);
      if (!config.clientId || !config.clientSecret || !tirzepatideLpStore.isConfigured() || (demo && config.mode !== "sandbox")) throw new Error();
      return {clientId: config.clientId, mode: config.mode};
    });
  }),
  quote: patient.input(z.object({state: z.string().trim().min(1).max(50), plan: z.enum(["monthly", "quarter"])}).strict()).query(({input}) => safe(async () => {
    try { return {served: true, ...patientQuote({...input, config: await getTirzepatideShippingConfig()})}; }
    catch (e) { if (!(e instanceof Glp1ShippingUnservedError)) throw e;
      return {served: false, state: input.state, plan: input.plan, medication_cents: input.plan === "monthly" ? 14900 : 29900,
        shipping_fee: "0.00", total: "0.00", message: e.patientMessage}; }
  })),
  createOrder: patient.input(z.object({checkout_uuid: z.string().uuid(), phase1: z.unknown(), demo_mode: z.boolean()}).strict())
    .mutation(({input, ctx}) => {
      if (input.demo_mode && !ctx.tirzDemo) throw denied();
      return safe(() => createTirzepatideOrder({...input, demo_mode: !!ctx.tirzDemo}, tirzepatideLpOrigin(ctx.req)));
    }),
  capture: patient.input(auth).mutation(({input, ctx}) => safe(async () => {
    await guardProviderOrder(input, !!ctx.tirzDemo);
    const receipt = await tirzepatideLpPayment.capture(input);
    if (receipt.status === "COMPLETED" && !ctx.tirzDemo) kickTirzepatideDelivery(input.clientCheckoutUUID);
    return receipt;
  })),
  status: patient.input(auth).mutation(({input, ctx}) => safe(async () => {
    await guardProviderOrder(input, !!ctx.tirzDemo);
    const receipt = await tirzepatideLpPayment.status(input);
    if (receipt.status === "COMPLETED" && !ctx.tirzDemo) kickTirzepatideDelivery(input.clientCheckoutUUID);
    return receipt;
  })),
  retryDeclined: patient.input(auth).mutation(({input, ctx}) => safe(async () => { await guardProviderOrder(input, !!ctx.tirzDemo); return retryTirzepatideDeclined(input); })),
  complete: patient.input(z.object({auth, medical: z.unknown()}).strict()).mutation(({input, ctx}) => safe(async () => { await guardProviderOrder(input.auth, !!ctx.tirzDemo); return completeTirzepatideFile(input.auth, input.medical); })),
  restore: patient.input(z.object({payment_token: capability}).strict()).mutation(({input, ctx}) => {
    if (ctx.tirzDemo) throw denied();
    return safe(() => restoreTirzepatidePayment(input.payment_token));
  }),
  resume: patient.input(z.object({token: capability}).strict()).mutation(({input, ctx}) => {
    if (ctx.tirzDemo) throw denied();
    return safe(() => resumeTirzepatideFile(input.token));
  }),
  getShippingConfig: superAdminOrAdminProcedure.query(() => safe(getTirzepatideShippingConfig)),
  updateShippingConfig: superAdminOrAdminProcedure.input(z.object({config: z.unknown()}).strict()).mutation(({input}) => safe(() => updateTirzepatideShippingConfig(input.config))),
  getOrders: superAdminOrAdminProcedure.query(() => safe(async () => (await tirzepatideLpStore.list(100)).filter(r => !r.adminSample).map(r => ({
    order_id: r.internalOrderUUID, name: `${r.snapshot.first_name} ${r.snapshot.last_name}`, email: r.snapshot.email,
    plan: r.plan === "monthly" ? "Monthly" : "3-Month", amount: (r.totalCents / 100).toFixed(2), pharmacy_route: r.shipping?.pharmacy_route,
    status: r.demoSimulation ? "Demo — no payment or clinical submission" : r.completedAt ? "ready_for_review" : r.verifiedPayment ? "paid_medical_file_pending" : r.state,
    is_test: r.is_test, keragon_failed: r.keragonFailed === true,
    delivery_status: [r.deliveries?.paid?.status, r.deliveries?.medical?.status].filter(Boolean).join(" / ") || "Not sent",
  })))),
  resendKeragon: superAdminOrAdminProcedure.input(z.object({order_id: z.string().uuid()}).strict()).mutation(({input}) => safe(async () => {
    const uuid = await tirzepatideLpStore.findByOrderUUID(input.order_id); if (!uuid) throw new Error();
    await (await getTirzepatideDelivery()).resendFailed(uuid); return {queued: true};
  })),
  sendTestEvents: superAdminOrAdminProcedure.input(z.object({request_id: z.string().uuid()}).strict()).mutation(({input, ctx}) => safe(() => sendTirzepatideAdminSamples(input.request_id, tirzepatideLpOrigin(ctx.req)))),
});
