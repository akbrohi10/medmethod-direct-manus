import { randomUUID, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import type { Express, Request } from "express";
import { metaLeadRequestExcluded } from "./metaLeadTracking";
import type { TirzepatideLpPaymentStore } from "./tirzepatideLpPayment";
import type { TirzepatideLpOrderRecord } from "./tirzepatideLpRecords";

export const TIRZ_PAID_META_FRAME = "/mmd-measurement";
const PIXEL = "1651526243430714";
const ORIGINS = ["https://medmethoddirect.com", "https://www.medmethoddirect.com"];
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const authSchema = z.object({ clientCheckoutUUID: z.string().uuid(), paymentToken: z.string().regex(/^[A-Za-z0-9_-]{43}$/), paypalOrderId: z.string().regex(/^[A-Z0-9]{6,64}$/) }).strict();
export type TirzepatidePaidMetaClaim = Readonly<{ eligible: false } | { eligible: true; eventId: string }>;
const denied = Object.freeze({ eligible: false as const });
const cents = (v: unknown) => typeof v === "string" && /^(?:0|[1-9]\d*)\.\d{2}$/.test(v) && Number.isSafeInteger(Number(v.replace(".", ""))) ? Number(v.replace(".", "")) : -1;

/** Browser-only measurement permission. Never captures, calls a provider, or changes an outbox. */
export function createTirzepatidePaidMetaClaim(store: TirzepatideLpPaymentStore<TirzepatideLpOrderRecord>, options: { randomUUID?: () => string; now?: () => number } = {}) {
  return async (raw: unknown): Promise<TirzepatidePaidMetaClaim> => {
    const parsed = authSchema.safeParse(raw);
    if (!parsed.success) return denied;
    const input = parsed.data;
    try {
      return await store.withRecord(input.clientCheckoutUUID.toLowerCase(), async locked => {
        const r = await locked.read();
        const p = r?.verifiedPayment;
        if (!r || typeof r.paymentToken !== "string" || !/^[A-Za-z0-9_-]{43}$/.test(r.paymentToken) ||
            !timingSafeEqual(Buffer.from(r.paymentToken), Buffer.from(input.paymentToken)) ||
            r.clientCheckoutUUID.toLowerCase() !== input.clientCheckoutUUID.toLowerCase() || r.paypalOrderId !== input.paypalOrderId ||
            r.provider !== "netvalve" || r.mode !== "live" || r.is_test !== false || r.demo_mode !== false || r.demoSimulation || r.adminSample ||
            r.state !== "verified" || r.paidMetaClaim !== undefined || !p || p.provider !== "netvalve" || p.mode !== "live" || p.is_test !== false ||
            p.status !== "COMPLETED" || p.currency !== "USD" || p.internalOrderUUID !== r.internalOrderUUID || p.paypalOrderId !== r.paypalOrderId ||
            !/^NV[A-F0-9]{32}$/.test(p.paypalOrderId) || p.paypalOrderId !== "NV" + r.internalOrderUUID.replace(/-/g, "").toUpperCase() ||
            typeof p.captureId !== "string" || !/^[1-9]\d{0,63}$/.test(p.captureId) ||
            p.captureId !== r.netvalveTransactionId || cents(p.amount) !== r.totalCents || cents(p.shipping_fee) !== r.shippingCents ||
            !Number.isSafeInteger(p.verifiedAt) || p.verifiedAt <= 0) return denied;
        const eventId = (options.randomUUID ?? randomUUID)();
        const claimedAt = (options.now ?? Date.now)();
        if (!UUID.test(eventId) || eventId === r.internalOrderUUID || eventId === r.clientCheckoutUUID || eventId === p.captureId ||
            !Number.isSafeInteger(claimedAt) || claimedAt < p.verifiedAt) return denied;
        // Commit BEFORE returning permission. Lost replies, blocked SDKs and revisits never retry a Lead.
        r.paidMetaClaim = { eventId, claimedAt };
        await locked.save(r);
        return Object.freeze({ eligible: true as const, eventId });
      });
    } catch { return denied; } // Measurement failure must never turn a paid order into a failed checkout.
  };
}

export function injectTirzepatidePaidMetaEligibility(html: string, req: Pick<Request, "originalUrl" | "headers">, environment = process.env.NODE_ENV): string {
  const tag = '<script src="/assets/tirzepatide-lp-paid-meta.js?v=1" referrerpolicy="no-referrer"></script>';
  if (!html.includes(tag)) return html;
  const eligible = !metaLeadRequestExcluded(req, environment);
  return html.replace(tag, `<script>window.__mmdTirzPaidMetaEligible=${eligible ? "true" : "false"};</script>${tag}`);
}

/** No questionnaire DOM, cookies, parent access, URL parameters or user data in this opaque frame. */
export function tirzepatidePaidMetaFrameHtml(enabled: boolean): string {
  const bootstrap = enabled ? `(function(){
    if(window.parent===window)return;
    var base=false,lead=false;
    function valid(event){return event.source===window.parent&&${JSON.stringify(ORIGINS)}.indexOf(event.origin)>=0&&event.data&&typeof event.data==='object';}
    window.addEventListener('message',function(event){
      if(!valid(event))return;
      var d=event.data;
      if(d.type==='mmd_paid_meta_base'&&Object.keys(d).length===1&&!base){
        base=true;
        !function(f,b,e,v,n,t,s){if(f.fbq)return;n=f.fbq=function(){n.callMethod?n.callMethod.apply(n,arguments):n.queue.push(arguments)};if(!f._fbq)f._fbq=n;n.push=n;n.loaded=!0;n.version='2.0';n.queue=[];t=b.createElement(e);t.async=!0;t.src=v;t.referrerPolicy='no-referrer';s=b.getElementsByTagName(e)[0];s.parentNode.insertBefore(t,s)}(window,document,'script','https://connect.facebook.net/en_US/fbevents.js');
        fbq('set','autoConfig',false,'${PIXEL}');
        fbq('init','${PIXEL}');
        fbq('track','PageView');
      }else if(base&&!lead&&d.type==='mmd_paid_meta_lead'&&Object.keys(d).length===2&&typeof d.eventId==='string'&&${UUID.toString()}.test(d.eventId)){
        lead=true;
        fbq('track','Lead',{}, {eventID:d.eventId});
      }
    });
    window.parent.postMessage({type:'mmd_paid_meta_ready'},'*');
  })();` : "/* Measurement disabled. */";
  return `<!doctype html><html><head><meta charset="utf-8"><meta name="referrer" content="no-referrer"><meta name="robots" content="noindex,nofollow"><title>Measurement</title><script>${bootstrap}</script></head><body></body></html>`;
}

export function registerTirzepatidePaidMetaFrame(app: Express): void {
  app.get(TIRZ_PAID_META_FRAME, (req, res) => {
    if (req.originalUrl !== TIRZ_PAID_META_FRAME) { res.status(404).end(); return; }
    res.set({
      "Cache-Control": "no-store", "X-Robots-Tag": "noindex, nofollow", "Referrer-Policy": "no-referrer",
      "Content-Security-Policy": "default-src 'none'; script-src 'unsafe-inline' https://connect.facebook.net; connect-src https://www.facebook.com https://connect.facebook.net; img-src https://www.facebook.com; frame-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors https://medmethoddirect.com https://www.medmethoddirect.com",
    }).type("html").send(tirzepatidePaidMetaFrameHtml(!metaLeadRequestExcluded(req)));
  });
}
