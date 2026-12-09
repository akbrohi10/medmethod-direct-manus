import { validateTirzepatidePhase1, type TirzepatidePhase1 } from "../server/tirzepatideLpModel";
import type { TirzepatideLpCaptureInput, TirzepatideLpReceipt } from "../server/tirzepatideLpPayment";
import type { TirzepatideLpApi, TirzepatideLpInitializeDependencies, TirzepatideLpQuote } from "./tirzepatide-lp-transport";
import type { TirzepatideLpCardSubmitResult } from "./tirzepatide-lp-card-fields";

export interface TirzepatideDemoSimulationRpc {
  quote: {query(input: {state: string; plan: "monthly" | "quarter"}): Promise<TirzepatideLpQuote>};
  demoCheckout: {mutate(input: {checkout_uuid: string; phase1: TirzepatidePhase1}): Promise<{receipt: TirzepatideLpReceipt; auth: TirzepatideLpCaptureInput}>};
  demoComplete: {mutate(input: {auth: TirzepatideLpCaptureInput; medical: unknown}): Promise<{status: "completed"}>};
}
const errorMessage = "The demo walkthrough could not be completed. No payment or clinical submission was made.";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const TOKEN = /^[A-Za-z0-9_-]{43}$/;
const MONEY = /^(?:0|[1-9]\d*)\.\d{2}$/;
function freeze<T>(value: T): T {
  if (value && typeof value === "object") { Object.values(value).forEach(freeze); Object.freeze(value); }
  return value;
}
function notify(work: () => unknown) { try { void Promise.resolve(work()).catch(() => undefined); } catch { /* Presentation only. */ } }

/** No SDK, secure frames, provider order or card input. Only the isolated demo RPCs. */
export function createTirzepatideDemoSimulationTransport({rpc, randomUUID, onConfirmedPayment}: {
  rpc: TirzepatideDemoSimulationRpc; randomUUID: () => string;
  onConfirmedPayment?(receipt: Readonly<TirzepatideLpReceipt>): unknown;
}): Readonly<TirzepatideLpApi> {
  let dependencies: TirzepatideLpInitializeDependencies | undefined;
  let busy = false;
  let checkoutUUID: string | undefined;
  let snapshot: TirzepatidePhase1 | undefined;
  let auth: TirzepatideLpCaptureInput | undefined;
  let receipt: Readonly<TirzepatideLpReceipt> | null = null;
  let completed = false;
  const setBusy = (value: boolean) => { busy = value; notify(() => dependencies?.onBusy(value)); };
  const showError = () => notify(() => dependencies?.onError(errorMessage));
  const initialize = async (input?: TirzepatideLpInitializeDependencies) => {
    if (!input) return Object.freeze({status: "unavailable" as const});
    dependencies ??= input;
    return Object.freeze({status: "ready" as const});
  };
  const submit = async (phase1?: unknown): Promise<TirzepatideLpCardSubmitResult> => {
    if (busy) return Object.freeze({status: "blocked", reason: "busy"});
    if (receipt) return Object.freeze({status: "blocked", reason: "verified"});
    if (!dependencies) return Object.freeze({status: "blocked", reason: "not-ready"});
    setBusy(true);
    try {
      snapshot ??= freeze(validateTirzepatidePhase1(phase1 ?? dependencies.getPhase1()));
      checkoutUUID ??= randomUUID();
      if (!UUID.test(checkoutUUID)) throw new Error();
      notify(() => dependencies?.onPaymentAttempt?.("started"));
      const result = await rpc.demoCheckout.mutate({checkout_uuid: checkoutUUID, phase1: snapshot});
      const r = result?.receipt, a = result?.auth;
      if (!r || !a || r.status !== "COMPLETED" || r.mode !== "sandbox" || r.is_test !== true ||
          r.simulated !== true || r.payment_verified !== false || r.captureId !== null ||
          r.paypalOrderId !== "DEMONOPAYMENT" || !UUID.test(r.internalOrderUUID) || !MONEY.test(r.amount) ||
          !MONEY.test(r.shipping_fee) || a.clientCheckoutUUID !== checkoutUUID ||
          a.paypalOrderId !== "DEMONOPAYMENT" || !TOKEN.test(a.paymentToken)) throw new Error();
      auth = freeze({...a});
      receipt = freeze({internalOrderUUID: r.internalOrderUUID, paypalOrderId: "DEMONOPAYMENT", captureId: null,
        amount: r.amount, shipping_fee: r.shipping_fee, mode: "sandbox", is_test: true, status: "COMPLETED",
        simulated: true, payment_verified: false});
      notify(() => onConfirmedPayment?.(receipt!));
      notify(() => dependencies?.onVerified(receipt!));
      return Object.freeze({status: "verified", orderID: "DEMONOPAYMENT"});
    } catch {
      // Keep the UUID and snapshot on lost acknowledgements: no duplicate demo order.
      notify(() => dependencies?.onPaymentAttempt?.("failed"));
      showError(); return Object.freeze({status: "error"});
    } finally { setBusy(false); }
  };
  return Object.freeze({
    initialize, init: initialize, submit,
    async getDemoInfo() { return null; },
    async quote(input: {state: string; plan: "monthly" | "quarter"}) {
      const q = await rpc.quote.query(input);
      return Object.freeze({served: q.served, state: q.state, plan: q.plan, medication_cents: q.medication_cents,
        shipping_fee: q.shipping_fee, total: q.total, ...(q.message ? {message: q.message} : {})});
    },
    async complete(medical: unknown) {
      if (busy || !auth || !receipt) throw new Error(errorMessage);
      if (completed) return Object.freeze({status: "completed" as const});
      setBusy(true);
      try {
        const result = await rpc.demoComplete.mutate({auth, medical: structuredClone(medical)});
        if (result?.status !== "completed") throw new Error();
        completed = true; return Object.freeze({status: "completed" as const});
      } catch { showError(); throw new Error(errorMessage); }
      finally { setBusy(false); }
    },
    async restore() { throw new Error(errorMessage); },
    async resume() { throw new Error(errorMessage); },
    getReceipt: () => receipt,
  });
}
