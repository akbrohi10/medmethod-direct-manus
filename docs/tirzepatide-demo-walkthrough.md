# Tirzepatide private demo walkthrough

The standalone `/Tirzepatide-LP` now supports an administrator-issued secret link for the approved fast walkthrough. It is a **simulated checkout**, not a PayPal Sandbox capture. Normal patient checkout continues to use the existing PayPal secure Card Fields and enabled payment configuration.

## How to use

Open the original secret link supplied privately to the owner. It opens the first quiz question automatically. Click Continue through the prefilled quiz, choose a plan, complete the simulated checkout, and continue through the medical file, consents, signature, and next steps. No typing is needed for the default walkthrough.

The prefill uses Demo Patient, demo.patient@example.com, (404) 555-0123, DOB January 15, 1985, and 123 Demo St, Atlanta, Georgia 30301. The two sample medications are Metformin 500 mg and Vitamin D 1000 IU. Required consents and the dummy typed signature are prefilled. Applicable conditional detail fields receive clearly labeled demo text when opened; user edits are preserved.

Change the shipping State at checkout to test eligibility and fees. Use Back to change the plan before completing checkout. The actual existing server shipping calculation remains active. Georgia monthly is $149 + $25 shipping = $174. Michigan monthly is $149 + $30 shipping = $179. Virginia three-month is $299 + $90 shipping = $389. California is unserved and blocks checkout with the existing Care Team message.

The secret query is removed from the address bar immediately for privacy. To restart, reopen the original secret link rather than refreshing or copying the cleaned URL. Keep the original link private: possession of the valid link grants access to the dummy walkthrough. Issuance requires an administrator, and links expire after 90 days.

Administrators can generate, open, and copy a fresh link in Settings → Tirzepatide LP → Private demo walkthrough. The live-domain version requires this checkpoint to be published by the owner first. This task does not publish.

## No-charge and no-send boundaries

Every funnel screen and the landing page after closing the walkthrough show **DEMO DATA — SANDBOX**. Checkout displays a noneditable dummy card and explicitly says it is simulated. It loads no PayPal SDK or payment frames, creates no PayPal order, and makes no capture or charge. Card display values are not included in API bodies.

Demo records are encrypted in the existing durable store and marked `mode: sandbox`, `is_test: true`, and `demo_mode: true`. The simulation status is stored separately from payment verification. A simulated receipt explicitly contains `simulated: true`, `payment_verified: false`, and `captureId: null`. These records cannot enter the real payment capture/status/retry/restore path.

No Keragon/Cerbo, GHL, Spruce, Meta Pixel, or Hotjar messages are sent. Static console diagnostics say what would have been sent. Demo records have no verified payment, clinical outbox, delivery entries, PDF artifacts, or worker deadline. The existing scheduled worker remains disabled; this task creates or activates no schedule.

## Validation completed November 27, 2026 UTC

Actual Chromium walkthroughs at 390×844 and 1440×900 completed all 28 applicable screens without typing, including simulated checkout, two medications, all three consents, signature, and confirmation. The persistent banner was checked on every screen and after closing. Both runs passed the shipping checks above. The initial default path correctly skips the inapplicable conditional details screen.

Request inspection found only the preview origin and Google font hosts. There were zero PayPal, Keragon, GHL, Spruce, Meta, Hotjar, or Contentsquare requests; zero payment frames; zero tracker calls; no card number in API bodies; and no capability in subsequent query URLs, referrers, DOM markup, browser storage, or console output. Both runs had no page or console errors and no horizontal overflow. No RPC mocking or third-party request interception was used.

Read-only checks of both completed browser-generated records confirmed zero provider create/capture attempts, no verified payment/outbox/deliveries/PDFs, no worker eligibility, and saved dummy medical data, two medications, consents, and signature. Invalid, blank, duplicated, unsigned legacy, and correctly signed expired demo links were rejected with HTTP 403. Anonymous link issuance was rejected with HTTP 403. Normal page loading retained its existing response headers, closed funnel, empty contact fields, and hidden demo banners.

All 861 focused Tirzepatide tests across 18 files passed. Whole-project TypeScript, production build, generated transport bundle, current-source/built HTML equality, and whitespace checks passed. This is not a claim that the entire historical project test suite was rerun.

All 14 original embedded media assets were preserved byte-for-byte. Other pages, global payment mode and credentials, other webhooks, and global tracking configuration were not changed. Checkpoint only; no publication, real payment, live patient submission, clinical message, booking, or fresh field-mapping sample send.

## Open mode: `/Tirzepatide-LP?prefill=demo`

Anyone can open `/Tirzepatide-LP?prefill=demo` with no secret token. It runs the same fully prefilled, simulated, sandbox-only walkthrough (no PayPal, Keragon, GHL, Spruce, Meta or Hotjar; DEMO DATA banner; shipping still calculated). Each run stores an encrypted test/demo record with zero provider attempts. The open marker can only reach the isolated simulation procedures (`demoInfo`, `demoCheckout`, `demoComplete`), never real PayPal, restore/resume or real records, and is limited to 40 simulated checkouts per hour per connection. The secret `?demo=<token>` link still works; forged or blank `?demo=` values still return 403.

## Optional Keragon test send: `?demo=<token>&keragon=1`

Only with the signed secret link (never the open `?prefill=demo` link). When the simulated walkthrough completes, the server sends two FIXED dummy events (`mmd_lp.order_paid`, `mmd_lp.medical_file_completed`) to `KERAGON_TIRZ_LP_WEBHOOK_URL`: Test Tirzepatide, test+tirz@medmethoddirect.com, `is_test: true`, order_id `TEST-<uuid>`, private 24-hour PDFs. Whatever the tester typed is never sent. GHL, Spruce, Meta and Hotjar stay off. Server log: `[demo] keragon test events host=… paid=<status> medical=<status>`.
