import { TRPCError } from "@trpc/server";
import { z } from "zod";
import { publicProcedure, router } from "../_core/trpc";
import { requireNetvalveFinancialActor } from "../netvalvePaymentsAccess";
import { tirzepatideLpDeferred } from "../tirzepatideLpRuntime";
import { TirzepatideLpDeferredError } from "../tirzepatideLpDeferred";

const financial = publicProcedure.use(async ({ ctx, next, type }) => {
  const actor = await requireNetvalveFinancialActor(ctx, type === "mutation");
  return next({ ctx: { ...ctx, financialActor: actor.id } });
});
const order = z.object({ orderId: z.string().uuid() }).strict();
const status = z.enum(["awaiting_card_setup", "setup_uncertain", "pending_medical_review", "pending_approval", "rejected", "charge_uncertain", "declined", "paid", "legacy_paid", "legacy_unpaid"]);
async function safe<T>(work: () => Promise<T>): Promise<T> {
  try { return await work(); }
  catch (error) { throw new TRPCError({ code: "BAD_REQUEST", message: error instanceof TirzepatideLpDeferredError ? error.message : "The payment action could not be completed. Do not retry a charge; reconcile its status." }); }
}
export const netvalvePaymentsRouter = router({
  readiness: financial.query(() => safe(tirzepatideLpDeferred.readiness)),
  list: financial.input(z.object({ page: z.number().int().min(1).max(1000), pageSize: z.number().int().min(1).max(100), status: status.optional() }).strict())
    .query(({ input }) => safe(() => tirzepatideLpDeferred.list(input))),
  detail: financial.input(order).query(({ input }) => safe(() => tirzepatideLpDeferred.detail(input.orderId))),
  recordMedicalApproval: financial.input(order.extend({ reference: z.string().trim().min(1).max(200).regex(/^[^\x00-\x1f\x7f]+$/) }).strict())
    .mutation(({ input, ctx }) => safe(() => tirzepatideLpDeferred.recordMedicalApproval(input.orderId, ctx.financialActor, { reference: input.reference }))),
  approve: financial.input(order).mutation(({ input, ctx }) => safe(() => tirzepatideLpDeferred.approve(input.orderId, ctx.financialActor))),
  reject: financial.input(order.extend({ reason: z.string().trim().min(1).max(500).regex(/^[^\x00-\x1f\x7f]+$/) }).strict())
    .mutation(({ input, ctx }) => safe(() => tirzepatideLpDeferred.reject(input.orderId, ctx.financialActor, input.reason))),
  reconcile: financial.input(order).mutation(({ input, ctx }) => safe(() => tirzepatideLpDeferred.reconcile(input.orderId, ctx.financialActor))),
});
