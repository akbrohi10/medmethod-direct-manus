# Tirzepatide LP payment and integration report

**The standalone `/Tirzepatide-LP` funnel now uses the existing PayPal inline Card Fields integration.** It has been tested with real Sandbox orders and captures, not Live charges. The website is checkpoint-only; nothing has been published and the durable retry/reminder worker has not been activated.

## Published payment processor: read-only finding

The published `/masterclass3` 45-minute visit button opens the existing consultation modal. Its public configuration returned HTTP 200 with `activeProvider: "paypal"` and `mode: "live"`. The deployed bundle uses **PayPal Advanced Card Payments / Card Fields**, with the `card-fields` SDK component and the site's existing server create/capture procedures. This is inline hosted secure card input, not a PayPal button, popup or external checkout redirect. [1] [2] [3]

That inspection stopped at blank contact entry. It did not submit contact details, create a Live order, enter a card, charge money or book a visit. Both previously saved Live and Sandbox credential pairs were reused unchanged. The site-wide mode remains Live; `?prefill=demo` and the fixed dummy identity force Sandbox for this standalone funnel.

## Connected checkout and preserved flow

The original standalone design, question sequence and remaining flow are retained: Phase 1 → plan → checkout → Phase 2 → consents → typed signature → confirmation. Only the integration hooks and necessary shipping/payment presentation were added. Card number, expiry and CVC are now PayPal-hosted fields. The application does not read their values or send them to its server, Keragon, GHL, Meta or Hotjar. Server order creation and capture follow the existing PayPal configuration. [4]

The server owns the medication price—$149 Monthly or $299 3-Month—plus the state/plan shipping calculation. It freezes the order snapshot and verifies the exact USD total, internal UUID/custom ID, provider order, capture ID, final capture status and payment mode before issuing a paid receipt. An order status alone cannot establish capture success. Compact provider responses are reconciled by a guarded authenticated order GET; an actual mismatch cannot be repaired by this fallback. [5]

The Complete Order button is locked during processing, and duplicate submissions use stable provider request IDs and durable order records. A confirmed decline stays on checkout, retains shipping/contact information and shows exactly:

> Your card was declined. Please check the details or try a different card.

A safe retry requires server confirmation that the previous order is definitively unpaid. An uncertain capture does not automatically create a second charge. A verified receipt opens Phase 2, and paid restoration/resume cannot return the patient to an unpaid checkout.

## Actual Sandbox acceptance tests

**18/18 real order-total scenarios passed**, covering both plans for Georgia, Florida, Alabama, Texas, Michigan, North Carolina, District of Columbia, Ohio and Virginia. Every authenticated provider GET agreed with the server quote and UUID binding. Repeating each checkout UUID returned the same order IDs with no additional provider create POST.

HoustonRx states in that run charged $25 shipping: $174 Monthly / $324 3-Month. Promise states charged $30: $179 / $329. Virginia routed to West Egg: $30 Monthly shipping and $90 3-Month shipping, giving $179 / $389. California was blocked for both plans before any provider request or durable order record. [Full state/plan evidence](/home/ubuntu/tirz-qa/sandbox-order-totals.md)

The **actual decline then safe-retry test** used the public official Sandbox test card in PayPal's cross-origin fields. A localhost-only QA harness added PayPal's documented `INSTRUMENT_DECLINED` negative-testing header to the first Sandbox capture. PayPal returned HTTP 422. The page showed the exact decline message, stayed on checkout, had no receipt, preserved the address and re-enabled retry. The next attempt, with that test header removed, returned HTTP 201 and verified **$174.00 USD**, including **$25.00 shipping**. No account-wide negative-testing setting or production test flag was changed; the harness was stopped afterward. [5] [6]

```json
{
  "test": "Sandbox decline followed by server-authorized retry",
  "internalOrderUUID": "e28821e0-9958-4b5e-a418-093f96f5bb26",
  "paypalOrderId": "0B507549UG829591X",
  "captureId": "5VF6734403065451D",
  "amount": "174.00",
  "shipping_fee": "25.00",
  "currency": "USD",
  "mode": "sandbox",
  "is_test": true,
  "status": "COMPLETED"
}
```

An additional **ordinary preview end-to-end test**—without the negative-test harness or capture-RPC interception—successfully captured the same total and completed all remaining medical screens, all three consents and the typed signature. It reached `v-confirm`, displayed $174.00, had no page errors and no horizontal overflow at 390×844.

```json
{
  "test": "Ordinary preview Sandbox capture and medical completion",
  "internalOrderUUID": "211db97a-f57b-4924-b762-24f6d1953c90",
  "paypalOrderId": "76U017412E613190E",
  "captureId": "3VH487043B961370N",
  "amount": "174.00",
  "shipping_fee": "25.00",
  "currency": "USD",
  "mode": "sandbox",
  "is_test": true,
  "status": "COMPLETED",
  "medical_completed_screen": "v-confirm"
}
```

A preliminary preview attempt timed out before the API loaded. Another attempt rejected the QA script's synthetic expiry entry before a verified capture. Using normal keystrokes in PayPal's masked expiry field resolved the test-entry issue; the successful result above supersedes those failed attempts. No failed attempt is presented as completion evidence. [Sanitized full-flow evidence](/home/ubuntu/tirz-qa/browser-full-flow.json)

## Shipping configuration

`config/glp1-shipping.json` contains the exact 17-state status matrix. Routing considers **ACTIVE only**, in the requested HoustonRx → Promise → West Egg order. `PENDING` and `NO` do not qualify. Unlisted states are unserved. The admin editor persists overrides and a server-owned last-updated timestamp without changing the other intake's state list.

HoustonRx costs $25 per shipment. Promise costs $25 per Florida shipment and $30 elsewhere. West Egg costs $30 per vial per strength. Shipment/vial multipliers are applied by the server. Monthly currently uses one shipment/one vial; 3-Month uses one shipment/three vials, as your provisional editable defaults. Confirm actual fulfillment counts before publication if those assumptions change.

The plan cards and checkout show “Overnight shipping to [State]: $XX”, medication, shipping and total, including the arithmetic formula. They use residence as fallback until a shipping state is chosen, then recalculate from the actual shipping state. Patient quotes hide pharmacy names. The exact unsupported-state notice is shown and checkout is blocked:

> We don't ship to California yet. Questions? Call our Care Team at (888) 362-7011.

## Keragon events, private PDFs and durable records

`server/tirzepatideLpRuntime.ts` binds the verified capture to `mmd_lp.order_paid`. The event contains contact/DOB/state, shipping address, plan, medication interest, flat Phase 1 fields and readable summary, capture reference/amount, routing/service/fee/counts and the Cerbo task description. Only verified **Live, non-test** payments enter patient event delivery. Sandbox/demo captures do not send patient order or medical-completion events.

After server validation of Phase 2, all consents and the typed signature, the medical file is saved durably before confirmation. `mmd_lp.medical_file_completed` contains the same UUID/contact, medication rows and readable text, allergies, medical answers, notes, consent timestamps, signature date/method, Phase 2 summary and four exact private URL/document-name pairs. Patient medication directions remain empty because the original page does not collect them; the separate admin sample explicitly labels its fabricated directions as sample-only.

The new `tirzepatide_lp_orders` table stores encrypted order/contact/medical/delivery records. `tirzepatide_lp_config` stores routing overrides and disabled worker ownership. The migration creates only these new tables; existing tables were not altered. Private PDFs use encrypted object storage and HMAC capability routes with exactly 24-hour validity, `no-store` and `no-referrer` headers; no public storage URL is exposed.

The authorized **admin dummy sample pair was sent once** using UUID `311b50cc-56bc-4a8c-8787-a1f0cc53ec77`. Keragon returned **204 for order_paid and 204 for medical_file_completed**. The sample has Test / Tirzepatide, test+tirz@medmethoddirect.com, +15555550100, DOB 1985-01-15, Georgia and two sample medications. `is_test: true` and `payment_verified: false` are explicit. No PayPal order or charge was created by the admin action.

All four private sample links returned **HTTP 200/application/pdf**, and the PDFs visibly say **ADMIN SAMPLE — NO REAL PAYMENT**. Their links expire on November 28, 2026 at approximately **18:00 UTC**; exact deadlines are in the handoff. A separate signed dummy object with an elapsed deadline returned **HTTP 404**, without invalidating those four links. [Both exact JSON payloads, PDF links and Cerbo mapping steps](/home/ubuntu/tirz-qa/keragon-samples-and-mapping.md)

HTTP 204 confirms Keragon accepted the POSTs. It does **not** prove a downstream Cerbo patient, task, encounter or document was created. The handoff uses documented Cerbo action names and identifies the new-document upload action as an account-level check rather than inventing one. [7] [8]

## Retry, admin and reminder controls

Patient delivery uses a durable outbox with a maximum 10-second POST timeout and up to three background retries after the first attempt, with 60/120/240-second backoff deadlines. Preparation failures also persist, retry and eventually set the failure flag. Network/PDF work runs outside the order guard so the medical confirmation is not held behind webhook delivery. Terminal webhook logging contains only status code and UUID.

The existing `/admin/settings` screen now has a **Tirzepatide LP** tab with routing/status editing, order and failed-order visibility, **Resend** and **Send test Keragon events**. OAuth-admin or the existing super-admin session is required. Resend queues failed events only; successful acknowledgements are not replayed. The admin test request UUID is durably deduplicated, including after an interrupted response.

For a verified Live order still unfinished after 24 hours, the prepared worker uses the existing server-side `GHL_INTAKE_WEBHOOK_URL` to send a contact-only reminder with the `tirz-lp-medical-pending` tag and a generic `/resume#random-token` link. It does not send health answers, medications, summaries, signed forms or PDFs to GHL. The resume capability is random, hash-indexed, expires after 24 hours and is consumed once. The fragment is stripped immediately before restoration; contact/medical information is not placed in the URL.

**The worker is deliberately disabled and no cron was created.** Publish this checkpoint first, then activate the one-minute managed Heartbeat for `/api/scheduled/tirzepatide-lp` and persist its task UID in the dedicated config row. Retry/reminder deadlines are durable, but automatic retries and the 24-hour reminder will not run until that activation. GHL's reminder workflow also needs its contact/tag/resume mapping; no actual 24-hour GHL reminder delivery is claimed here.

## Privacy and validation status

The standalone funnel is initially `data-hj-suppress` and loads no new Meta or Hotjar tracker. The actual dummy browser run contacted only the preview, PayPal/PayPal telemetry and existing font domains; it made no Meta or Hotjar requests. The `lp_state_unserved` neutral hook is prepared for a pre-existing `window.hj` only in non-demo sessions, but this standalone page has no active Hotjar tracker. No event receipt, QA recording or privacy certification is claimed.

Final validation passed **582 focused tests across 12 files**, whole-project TypeScript and the production build. Mock suites cover server verification/idempotency, shipping, encrypted storage, private PDF access/expiry, medical validation, transport/secure fields, router/admin authorization and durable retry/reminder/resume behavior. These mocked cases are distinct from the actual PayPal and Keragon tests above. The entire historical site test suite was not rerun and is not claimed to pass.

Other pages, their existing payment configuration, existing intake/quiz webhooks, credential pairs and global trackers were not changed. Infrastructure changes are limited to the isolated LP API/private-document/disabled-worker registration, generic resume route, dedicated tables, build configuration and the new admin tab.

## Screenshots — actual 390×844 dummy QA

[Inline secure fields](/home/ubuntu/tirz-qa/inline-card-fields.png) · [Exact Sandbox decline](/home/ubuntu/tirz-qa/sandbox-decline.png) · [Verified Sandbox payment](/home/ubuntu/tirz-qa/sandbox-payment-result.png) · [Medical file completed](/home/ubuntu/tirz-qa/sandbox-medical-completed.png)

[Medication/shipping/total summary](/home/ubuntu/tirz-qa/mobile-order-summary.png) · [Both plan shipping totals](/home/ubuntu/tirz-qa/mobile-plan-shipping.png) · [Unserved-state checkout block](/home/ubuntu/tirz-qa/mobile-unserved-state.png)

The decline screenshot was captured before the final summary-label spacing correction. The current summary and plan screenshots show the corrected readable prices.

## References

[1]: https://medmethoddirect.com/masterclass3 "Published Masterclass V3 page"
[2]: https://medmethoddirect.com/api/trpc/paypal.getPublicClientId "Published public PayPal configuration procedure"
[3]: https://medmethoddirect.com/assets/LpConsultationModal2-ru5kYWqe.js "Published consultation and card-payment bundle inspected November 27"
[4]: https://developer.paypal.com/platforms/checkout/advanced/integrate "PayPal Advanced Card Payments integration guidance"
[5]: https://developer.paypal.com/credit-card-number-generator "PayPal official Sandbox test-card guidance"
[6]: https://developer.paypal.com/negative-testing/request-headers "PayPal Sandbox negative-testing request headers"
[7]: https://cerbo.zendesk.com/hc/en-us/articles/38984018706075-Keragon-Integration "Cerbo supported Keragon actions, updated August 2026"
[8]: https://help.keragon.com/hc/en-us/articles/19674690023570-Working-with-files "Keragon file URL and upload guidance"
