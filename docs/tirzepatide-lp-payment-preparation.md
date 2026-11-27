# Published MedMethod Direct card-payment inspection

Inspected November 27, 2026 UTC. The published-site inspection was read-only: no contact submission, checkout order creation, card entry, charge, booking, credential change, or website publication.

## Processor, integration and active mode

The **45-minute visit booking action on `/masterclass3`** opens the existing on-page consultation modal. Its first screen collects name, email and phone before payment. The published configuration endpoint returned **HTTP 200**, **`activeProvider: "paypal"`**, and **`mode: "live"`**. A public client ID was present; neither it nor any secret is reproduced here. [1] [2]

The published checkout bundle loads **PayPal Advanced Card Payments / PayPal Card Fields**, with `card-fields` as an SDK component. It uses the `@paypal/react-paypal-js` Card Fields integration and the site's server-side `paypal.createOrder` and `paypal.captureOrder` procedures. This is an **inline secure card-fields integration**, not a PayPal-button checkout, external hosted-checkout redirect, or popup payment flow. After capture, the existing checkout advances to its booking step. [3]

I stopped at contact entry because mounting the existing payment screen creates an order. This confirms the deployed integration and active mode, **not a newly executed transaction or current merchant Card Fields eligibility**. No live card-field screenshot is claimed.

A separate read-only check confirmed that **both existing Sandbox and Live credential pairs are saved**. Tirzepatide can reuse those credentials without adding a processor, account or credential pair. Its acceptance testing will select Sandbox locally; the saved site-wide mode remains Live.

## What is prepared, and what is not connected

The preparation code contains a dedicated server-owned pricing and capture-verification service, a strict Phase 1 data model and paid-event mapper, and a dormant PayPal Card Fields bridge for the standalone page. The bridge delegates number, expiry and CVC input to PayPal secure fields; it does not read card values, load trackers, log provider errors or persist browser data. Processing locks, sanitized errors and the exact requested decline message are covered by mocked tests.

The payment service has an injectable storage contract that requires cross-process locking and independently committed records before provider calls. **The production encrypted database adapter is not implemented.** The service prepares a paid-event outbox record only for eligible live, non-test captures, but there is no Keragon delivery worker. The bridge is not loaded by the landing page, and no Tirzepatide API or checkout wiring has been registered.

The original standalone HTML remains unchanged. Its checkout is still explicitly a prototype and uses an in-memory simulation. This checkpoint therefore **does not provide a working payment or Keragon/Cerbo funnel**. Completed-medical-file processing, private consent and summary PDFs, retry delivery, admin test/resend actions and the contact-only GHL reminder/resume flow remain to be implemented.

## Shipping is required before payment acceptance testing

The original page displays **$149 Monthly** and **$299 3-Month**, each **plus shipping**. It defines no shipping charge, and no existing shipping calculator was found in the inspected application source. A flat amount, plan/state rate table, or existing carrier-rate service must be specified before a server-verified checkout total can be demonstrated.

The prepared payment service fails closed if no shipping calculation is supplied. Fees present in unit-test fixtures are **mock test data only**, not a business shipping rule. Shipping has not been silently set to zero.

## Payment and webhook testing limits

PayPal's Card Fields guidance requires server-side order creation and capture. The verifier must check the exact USD amount and order binding. [4] Its official test-card guide also shows that an order can have status **`COMPLETED` while its capture is `DECLINED`**. Capture status must therefore be checked independently; order status alone is not payment success. [5]

Official Sandbox cards and rejection triggers must be used only with Sandbox credentials and endpoints. Sandbox negative testing may require an account setting; no such account setting has been changed here. [5] [6]

The prepared modules have been exercised with mocked provider responses, not real Sandbox merchant captures. The requested screenshots of mounted secure fields, a decline and a success, and a real captured-total log **remain pending** the shipping rule and completed dedicated integration. No acceptance evidence has been fabricated.

The separately supplied `KERAGON_TIRZ_LP_WEBHOOK_URL` is stored server-side. Non-submitting OPTIONS and HEAD checks returned HTTP 403. Those responses do not establish whether event POST delivery will succeed. No Keragon sample events have been sent. Keragon's HTTP webhook trigger must be active in its published Keragon workflow; this does **not** authorize publishing the website. [7]

No website publication, real payment, patient submission, PDF upload, GHL message or new production worker activation has occurred. This report is not a PCI, HIPAA or tracking-privacy certification.

## References

[1]: https://medmethoddirect.com/masterclass3 "Published Masterclass V3 page"
[2]: https://medmethoddirect.com/api/trpc/paypal.getPublicClientId "Published public PayPal configuration procedure"
[3]: https://medmethoddirect.com/assets/LpConsultationModal2-ru5kYWqe.js "Published consultation and card-payment bundle inspected November 27"
[4]: https://developer.paypal.com/platforms/checkout/advanced/integrate "PayPal Advanced Card Payments integration guidance"
[5]: https://developer.paypal.com/credit-card-number-generator "PayPal Sandbox card numbers and decline test cases"
[6]: https://developer.paypal.com/negative-testing/overview "PayPal Sandbox negative-testing overview"
[7]: https://help.keragon.com/hc/en-us/articles/26592306434578-Using-the-HTTP-Webhook-Trigger "Keragon HTTP Webhook Trigger setup"
