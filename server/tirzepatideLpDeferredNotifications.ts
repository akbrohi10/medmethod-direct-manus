import type { DeferredPaymentRow } from "../shared/tirzepatideDeferred";

export type DeferredEmailContent = { key: string; subject: string; text: string };
/** Patient-only message content; no vault credential, card number or medical-file content. */
export function deferredEmailContent(order: DeferredPaymentRow, kind: "order_received" | "payment_received"): DeferredEmailContent {
  if (!order.orderId || !Number.isSafeInteger(order.totalCents) || order.totalCents < 0
    || !Number.isSafeInteger(order.shippingCents) || order.shippingCents < 0 || order.shippingCents > order.totalCents) throw new Error("Order confirmation is unavailable.");
  if (kind === "order_received" && (!order.card || !["pending_medical_review", "pending_approval", "paid"].includes(order.status))) throw new Error("Order confirmation requires saved-card enrollment.");
  if (kind === "payment_received" && order.status !== "paid") throw new Error("Payment confirmation requires verified payment.");
  const total = `$${(order.totalCents / 100).toFixed(2)} USD`;
  const shipping = `$${(order.shippingCents / 100).toFixed(2)} USD`;
  return {
    key: `${order.orderId}:${kind}:v1`,
    subject: kind === "order_received" ? "MedMethod Direct — order received" : "MedMethod Direct — payment confirmed",
    text: kind === "order_received"
      ? `Your order ${order.orderId} has been received. Your payment method was saved securely. No payment, authorization or funds hold was requested at checkout. Complete your medical file for clinical review. Only after medical approval and payment approval may we collect the agreed total of ${total}, including ${shipping} shipping. A rejected order will not be charged. This message does not confirm a prescription or shipment.`
      : `Payment of ${total}, including ${shipping} shipping, has been verified for order ${order.orderId}. This message confirms payment only; prescription and shipping updates are separate.`,
  };
}
