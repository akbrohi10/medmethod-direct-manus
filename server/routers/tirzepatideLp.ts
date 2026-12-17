import { TRPCError } from "@trpc/server";
import { z } from "zod";
import { publicProcedure, router, superAdminOrAdminProcedure } from "../_core/trpc";
import { getTirzepatideLpNetvalveConfig, initializeTirzepatideLpNetvalveFields } from "../tirzepatideLpNetvalve";
import { getTirzepatideShippingConfig, updateTirzepatideShippingConfig } from "../tirzepatideLpConfiguration";
import { patientQuote, Glp1ShippingUnservedError } from "../tirzepatideLpShipping";
import { TirzepatideLpPaymentError, type TirzepatideLpCaptureInput } from "../tirzepatideLpPayment";
import { completeTirzepatideFile, createTirzepatideOrder, getTirzepatideDelivery, kickTirzepatideDelivery,
  restoreTirzepatidePayment, resumeTirzepatideFile, retryTirzepatideDeclined, tirzepatideLpOrigin,
  tirzepatideLpPayment, tirzepatideLpStore, tirzepatideLpDeferred, restoreTirzepatideDeferred } from "../tirzepatideLpRuntime";
import { sendTirzepatideAdminSamples } from "../tirzepatideLpAdminSamples";
import { issueTirzepatideDemoCapability, validateTirzepatideDemoHeader, assertTirzepatideDemoOrder, isTirzepatideOpenDemoHeader, openDemoRateLimitOk } from "../tirzepatideLpDemo";
import { TIRZEPATIDE_LP_KERAGON_HEADER } from "../tirzepatideLpDemo";
import { randomUUID } from "node:crypto";
import { createTirzepatideDemoSimulation } from "../tirzepatideLpDemoSimulation";
import { validateTirzepatideHotjarTestHeader } from "../tirzepatideLpHotjarTest";
import { validateTirzepatidePhase1 } from "../tirzepatideLpModel";
import { tirzepatideMedicalSchema } from "../tirzepatideLpMedical";
import { TIRZEPATIDE_LP_MEDICATION_CENTS } from "../../shared/tirzepatideLpPlans";
import { createTirzepatidePaidMetaClaim } from "../tirzepatideLpPaidMeta";
import { metaLeadRequestExcluded } from "../metaLeadTracking";
import { TirzepatideLpDeferredError } from "../tirzepatideLpDeferred";

const auth = z.object({clientCheckoutUUID: z.string().uuid(), paymentToken: z.string().regex(/^[A-Za-z0-9_-]{43}$/), paypalOrderId: z.string().regex(/^[A-Z0-9]{6,64}$/)}).strict();
const captureAuth = auth.extend({netvalvePaymentToken: z.string().uuid().optional()}).strict();
const capability = z.string().regex(/^[A-Za-z0-9_-]{43}$/);
const simulation = createTirzepatideDemoSimulation({store: tirzepatideLpStore});
const claimPaidLead = createTirzepatidePaidMetaClaim(tirzepatideLpStore);
const denied = () => new TRPCError({code: "FORBIDDEN", message: "This demo link is unavailable or expired. Request a new link from an administrator."});
const hotjarSimulationRoutes = new Set(["hotjarTestInfo", "demoInfo", "demoCheckout", "demoComplete", "quote"]);
const providerRoutes = new Set(["config", "netvalveFields", "createOrder", "capture", "status", "retryDeclined", "complete", "restore", "resume", "claimPaidLead", "deferredReadiness", "beginDeferred", "enrollDeferred", "deferredStatus", "completeDeferred", "restoreDeferred"]);
const patient = publicProcedure.use(async ({ctx, next, path}) => {
  ctx.res.setHeader("Cache-Control", "no-store, private"); ctx.res.setHeader("Referrer-Policy", "no-referrer");
  try { tirzepatideLpOrigin(ctx.req); } catch { throw new TRPCError({code: "FORBIDDEN", message: "Checkout origin is unavailable."}); }
  const tirzHotjarTest = validateTirzepatideHotjarTestHeader(ctx.req);
  let tirzDemo: ReturnType<typeof validateTirzepatideDemoHeader>;
  try { tirzDemo = validateTirzepatideDemoHeader(ctx.req); } catch { throw denied(); }
  const tirzOpenDemo = !tirzDemo && isTirzepatideOpenDemoHeader(ctx.req);
  if (tirzHotjarTest && (!tirzDemo || tirzOpenDemo || !hotjarSimulationRoutes.has(path.split(".").at(-1)!))) throw denied();
  if ((tirzDemo || tirzOpenDemo || tirzHotjarTest) && providerRoutes.has(path.split(".").at(-1)!)) throw denied();
  const tirzDemoKeragon = !tirzHotjarTest && !!tirzDemo && ctx.req.headers[TIRZEPATIDE_LP_KERAGON_HEADER] === "1";
  return next({ctx: {...ctx, tirzDemo, tirzOpenDemo, tirzHotjarTest, tirzDemoKeragon}});
});
// Even an authenticated administrator cannot mix QA recording with provider/admin workflows.
const admin = superAdminOrAdminProcedure.use(({ctx, next}) => {
  if (validateTirzepatideHotjarTestHeader(ctx.req)) throw denied();
  return next();
});
async function safe<T>(work: () => Promise<T>): Promise<T> {
  try { return await work(); } catch (e) {
    throw new TRPCError({code: "BAD_REQUEST", message: e instanceof TirzepatideLpPaymentError || e instanceof TirzepatideLpDeferredError ? e.message : "This request could not be completed. Please check your information or contact the Care Team; do not make another payment."});
  }
}
/** Synthetic records can never be passed to either processor, even without a demo header. */
async function guardProviderOrder(value: TirzepatideLpCaptureInput, demo: boolean) {
  await tirzepatideLpStore.withRecord(value.clientCheckoutUUID, async locked => {
    const record = await locked.read();
    if (record?.demoSimulation) throw denied();
    if (demo) assertTirzepatideDemoOrder(record);
  });
}
const DUMMY_NOTE = "Demo data only — no clinical submission.";
/** QA recordings are restricted to the existing dummy identity; normal demo edits remain unchanged. */
function assertHotjarDummyPhase1(raw: unknown): void {
  let p: ReturnType<typeof validateTirzepatidePhase1>;
  try { p = validateTirzepatidePhase1(raw); } catch { throw denied(); }
  const expected = {first_name: "Demo", last_name: "Patient", email: "demo.patient@example.com", phone: "+14045550123", date_of_birth: "1985-01-15",
    state: "Georgia", shipping_address_line1: "123 Demo St", shipping_address_line2: "", shipping_city: "Atlanta", shipping_state: "Georgia", shipping_zip: "30301"};
  if (Object.entries(expected).some(([key, value]) => p[key as keyof typeof p] !== value) ||
      !["", `Demo procedure — January 2025. ${DUMMY_NOTE}`].includes(p.surgery_details)) throw denied();
}
function assertHotjarDummyMedical(raw: unknown): void {
  const parsed = tirzepatideMedicalSchema.safeParse(raw);
  if (!parsed.success) throw denied();
  const m = parsed.data;
  if (m.signature_typed_name !== "Demo Patient" || !["", DUMMY_NOTE].includes(m.optional_notes) ||
      !["", "None"].includes(m.contraception) || !["", "None"].includes(m.allergies_text) ||
      !["", "Demo gastric sleeve"].includes(m.weight_loss_surgery_type) || !["", "2021 (demo)"].includes(m.weight_loss_surgery_when) ||
      Object.values(m.flagged_details).some(value => value !== DUMMY_NOTE) ||
      m.current_medications.some(med => !((med.name === "Metformin" && med.dosage === "500 mg") || (med.name === "Vitamin D" && med.dosage === "1000 IU")) || med.directions !== "")) throw denied();
}
export const tirzepatideLpRouter = router({
  issueDemoLink: admin.mutation(() => issueTirzepatideDemoCapability()),
  hotjarTestInfo: patient.query(({ctx}) => {
    if (!ctx.tirzHotjarTest || !ctx.tirzDemo || ctx.tirzOpenDemo || ctx.tirzDemoKeragon) throw denied();
    return ctx.tirzHotjarTest;
  }),
  demoInfo: patient.query(({ctx}) => {
    if (!ctx.tirzDemo && !ctx.tirzOpenDemo) throw denied();
    return {enabled: true as const, mode: "sandbox" as const, checkout: "simulated" as const, expires_at: ctx.tirzDemo ? ctx.tirzDemo.expires_at : Date.now() + 24 * 60 * 60_000};
  }),
  demoCheckout: patient.input(z.object({checkout_uuid: z.string().uuid(), phase1: z.unknown()}).strict()).mutation(({input, ctx}) => {
    if (!ctx.tirzDemo && !ctx.tirzOpenDemo) throw denied();
    if (ctx.tirzOpenDemo && !openDemoRateLimitOk(String(ctx.req.ip ?? ctx.req.headers["x-forwarded-for"] ?? "unknown"))) throw new TRPCError({code: "TOO_MANY_REQUESTS", message: "Too many demo runs from this connection. Please try again later."});
    if (ctx.tirzHotjarTest) assertHotjarDummyPhase1(input.phase1);
    return safe(() => simulation.checkout(input, tirzepatideLpOrigin(ctx.req)));
  }),
  demoComplete: patient.input(z.object({auth, medical: z.unknown()}).strict()).mutation(({input, ctx}) => {
    if (!ctx.tirzDemo && !ctx.tirzOpenDemo) throw denied();
    if (ctx.tirzHotjarTest) assertHotjarDummyMedical(input.medical);
    return safe(async () => {
      if (ctx.tirzHotjarTest) await tirzepatideLpStore.withRecord(input.auth.clientCheckoutUUID, async locked => {
        const record = await locked.read();
        assertTirzepatideDemoOrder(record);
        if (!(record as {demoSimulation?: unknown}).demoSimulation) throw denied();
        assertHotjarDummyPhase1((record as unknown as {snapshot: unknown}).snapshot);
      });
      const result = await simulation.complete(input);
      // Opt-in ?demo=<token>&keragon=1: signed-token links only (never the open link).
      // Sends FIXED dummy Test Tirzepatide events (TEST- order id), never what the demo user typed.
      if (ctx.tirzDemoKeragon) {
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
      if (!tirzepatideLpStore.isConfigured()) throw new Error();
      const config = await getTirzepatideLpNetvalveConfig();
      if (config.mode !== "sandbox") throw new Error();
      return {provider: "netvalve" as const, mode: "sandbox" as const};
    });
  }),
  netvalveFields: patient.query(() => safe(async () => {
    if (!(await tirzepatideLpDeferred.readiness()).enrollmentEnabled) throw new TirzepatideLpDeferredError("not_configured");
    if (!tirzepatideLpStore.isConfigured()) throw new Error();
    return initializeTirzepatideLpNetvalveFields();
  })),
  quote: patient.input(z.object({state: z.string().trim().min(1).max(50), plan: z.enum(["monthly", "quarter"])}).strict()).query(({input}) => safe(async () => {
    try { return {served: true, ...patientQuote({...input, config: await getTirzepatideShippingConfig()})}; }
    catch (e) { if (!(e instanceof Glp1ShippingUnservedError)) throw e;
      return {served: false, state: input.state, plan: input.plan, medication_cents: TIRZEPATIDE_LP_MEDICATION_CENTS[input.plan],
        shipping_fee: "0.00", total: "0.00", message: e.patientMessage}; }
  })),
  createOrder: patient.input(z.object({checkout_uuid: z.string().uuid(), phase1: z.unknown(), demo_mode: z.boolean()}).strict())
    .mutation(({input, ctx}) => {
      if (input.demo_mode && !ctx.tirzDemo) throw denied();
      return safe(async () => {
        if (!(await tirzepatideLpDeferred.readiness()).enrollmentEnabled) throw new TirzepatideLpDeferredError("not_configured");
        return createTirzepatideOrder({...input, demo_mode: !!ctx.tirzDemo}, tirzepatideLpOrigin(ctx.req));
      });
    }),
  deferredReadiness: patient.query(() => safe(tirzepatideLpDeferred.readiness)),
  beginDeferred: patient.input(z.object({ auth, consent: z.object({ accepted: z.literal(true), version: z.string().min(1).max(100), totalCents: z.number().int().positive() }).strict() }).strict())
    .mutation(({ input }) => safe(() => tirzepatideLpDeferred.begin(input.auth, input.consent))),
  enrollDeferred: patient.input(z.object({ auth, hpfToken: z.string().uuid() }).strict())
    .mutation(({ input }) => safe(() => tirzepatideLpDeferred.enroll(input.auth, input.hpfToken))),
  deferredStatus: patient.input(z.object({ auth }).strict()).mutation(({ input }) => safe(() => tirzepatideLpDeferred.patientStatus(input.auth))),
  completeDeferred: patient.input(z.object({ auth, medical: z.unknown() }).strict()).mutation(({ input }) => safe(async () => {
    const result = await tirzepatideLpDeferred.submitMedical(input.auth, input.medical);
    if (result.status !== "pending_approval" && result.status !== "paid") throw new TirzepatideLpDeferredError("medical_required");
    return { status: "completed" as const };
  })),
  restoreDeferred: patient.input(z.object({ payment_token: capability }).strict()).mutation(({ input }) => safe(() => restoreTirzepatideDeferred(input.payment_token))),
  capture: patient.input(captureAuth).mutation(({input, ctx}) => safe(async () => {
    await guardProviderOrder(input, !!ctx.tirzDemo);
    const receipt = await tirzepatideLpPayment.capture(input);
    if (receipt.status === "COMPLETED" && receipt.mode === "live" && !receipt.is_test && !ctx.tirzDemo) kickTirzepatideDelivery(input.clientCheckoutUUID);
    return receipt;
  })),
  status: patient.input(auth).mutation(({input, ctx}) => safe(async () => {
    await guardProviderOrder(input, !!ctx.tirzDemo);
    const receipt = await tirzepatideLpPayment.status(input);
    if (receipt.status === "COMPLETED" && receipt.mode === "live" && !receipt.is_test && !ctx.tirzDemo) kickTirzepatideDelivery(input.clientCheckoutUUID);
    return receipt;
  })),
  claimPaidLead: patient.input(auth).mutation(({input, ctx}) => {
    if (ctx.user || ctx.tirzDemo || ctx.tirzOpenDemo || ctx.tirzHotjarTest || metaLeadRequestExcluded(ctx.req)) return { eligible: false as const };
    return claimPaidLead(input);
  }),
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
  getShippingConfig: admin.query(() => safe(getTirzepatideShippingConfig)),
  updateShippingConfig: admin.input(z.object({config: z.unknown()}).strict()).mutation(({input}) => safe(() => updateTirzepatideShippingConfig(input.config))),
  getOrders: admin.query(() => safe(async () => (await tirzepatideLpStore.list(100)).filter(r => !r.adminSample).map(r => ({
    order_id: r.internalOrderUUID, name: `${r.snapshot.first_name} ${r.snapshot.last_name}`, email: r.snapshot.email,
    plan: r.plan === "monthly" ? "Monthly" : "3-Month", amount: (r.totalCents / 100).toFixed(2), pharmacy_route: r.shipping?.pharmacy_route,
    status: r.demoSimulation ? "Demo — no payment or clinical submission" : r.completedAt ? "ready_for_review" : r.verifiedPayment ? "paid_medical_file_pending" : r.state,
    is_test: r.is_test, keragon_failed: r.keragonFailed === true,
    delivery_status: [r.deliveries?.paid?.status, r.deliveries?.medical?.status].filter(Boolean).join(" / ") || "Not sent",
  })))),
  resendKeragon: admin.input(z.object({order_id: z.string().uuid()}).strict()).mutation(({input}) => safe(async () => {
    const uuid = await tirzepatideLpStore.findByOrderUUID(input.order_id); if (!uuid) throw new Error();
    await (await getTirzepatideDelivery()).resendFailed(uuid); return {queued: true};
  })),
  sendTestEvents: admin.input(z.object({request_id: z.string().uuid()}).strict()).mutation(({input, ctx}) => safe(() => sendTirzepatideAdminSamples(input.request_id, tirzepatideLpOrigin(ctx.req)))),
});
