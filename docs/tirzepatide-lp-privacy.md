# Tirzepatide LP privacy preparation — capture OFF

The standalone `/Tirzepatide-LP` funnel is prepared with initial and dynamic masks and fixed-name local navigation/action events. **Hotjar recording and event forwarding remain OFF.** Site ID **6736717** is owner-confirmed for medmethoddirect.com. No duplicate loader was installed, no dashboard settings were changed, and this update is checkpoint-only, not published.

## Open the dummy walkthrough

[Open the fully prefilled preview demo](https://3000-iwgocu23tbk4fbm4omk8n-541ff8d3.sg2.manus.computer/Tirzepatide-LP?prefill=demo).

The page automatically opens with dummy answers, contact/shipping details, medications, consents and signature. Click Continue through the funnel; simulated checkout makes no PayPal transaction or charge. The “DEMO DATA — SANDBOX” banner remains visible. Reopen the same link to start again. The query disappears after the application reads it; that is intentional.

This link **does not create a Hotjar recording**. Recording is OFF, and ordinary demo/test/admin sessions must remain excluded even after any future patient-mode activation. Reviewing a recorded dummy session will require separate explicit authorization for a tightly controlled QA capture. No such exception or enabling parameter exists in this checkpoint. The signed demo link is preserved privately, but it is not needed for this walkthrough. Do not add the separately supported Keragon test-send option for privacy QA.

After the owner publishes the checkpoint separately, the same `/Tirzepatide-LP?prefill=demo` path on medmethoddirect.com will contain these privacy changes. The live site has not been updated by this task.

## Masking and request protection

Both `data-hj-suppress` and `data-cs-mask` cover the entire funnel, individual screens, whole option groups, option cards, checkbox rows and their parent containers. Full plan-card/radio-group parents are masked on the landing page as well as in the funnel. Inputs and labels are individually masked too. This redundancy prevents reliance on text-only masking of a selected child.

Order summaries, totals, calculated shipping/state text, health carryover, medication/allergy controls, consents, typed signatures/previews and next-step echoes sit inside masked parents. Generated medication rows and flagged-detail controls are masked before insertion. No upload UI was added; any future upload must receive equivalent initial parent and preview/file-name protection.

The normal standalone document now has a route-scoped Content Security Policy that permits its own assets/RPC, Google Fonts and existing PayPal resources, but blocks external tracker scripts, connections, pixels and frames. The stricter existing demo policy still wins and excludes PayPal as well as trackers. No CSP reporting endpoint was added, avoiding sensitive URL disclosure in violation reports. This does not alter shared GTM, other pages, payment settings, or server-side clinical integrations.

Card fields remain the existing PayPal Advanced Card Fields. Their parents are masked, no `data-hj-allow-iframe` or unmask exception was added, and no application-owned card inputs were introduced. With capture OFF and tracker endpoints blocked, they are unrecorded in this checkpoint. This is not a claim that a future active tracker configuration has passed recorded-session review.

Legacy Hotjar suppression covers text/image content, but is not a verified guarantee that selected-state styling or click locations disappear. Contentsquare documents removal of a masked element’s content/children, while preserving some attributes/styles of the marked root. That is why masks include whole answer-group parents and the entire funnel rather than just selected buttons. Active-recording privacy remains unverified until a controlled recording and request review passes. [1] [2]

## Neutral events

`client/public/assets/tirzepatide-lp-neutral-events.js` emits only a local browser `mmd-tirzepatide-neutral-event` notification whose frozen detail is `{event: "fixed_name"}`. It never calls `hj`, `_uxa`, `identify`, a data layer, storage or a network API, even if a tracker is already present. Unknown names and extra arguments are rejected. `MmdTirzepatideLpNeutralEvents.status()` reports `{siteId: 6736717, recording: false, forwarding: false}`; the API/status are immutable and there is no URL or global switch to enable forwarding.

The 24 stable step markers map as follows. Phase 1 uses `screen_step_01` through `screen_step_14` in this order: goal, biological sex, pregnancy/breastfeeding, measurements/BMI, goal weight, conditions, surgery, GLP-1 history, state, name, email, phone, DOB, medication preference. Phase 2 uses `screen_step_15` through `screen_step_24`: introduction, medications, allergies, gastrointestinal history, kidney history, eye history, weight-loss surgery, pregnancy plans, flagged details, optional notes. These descriptions are for this guide only; they are not event payloads.

The other screen markers are `screen_plan`, `screen_checkout`, `screen_consents`, `screen_signature` and `screen_next_steps`. Conditional screens retain stable IDs and emit only if visited. Re-showing the same current screen does not emit again; returning to a previously visited screen after Back does.

The fixed action names are:

```text
lp_viewed
lp_cta_clicked
form_started
form_back
form_validation_error
plan_selected
payment_started
payment_success
payment_failed
form_submitted
lp_state_unserved
```

No answer, plan choice, error message, price, contact data, medical data, signature, order/capture ID or other identifier accompanies an event. Payment attempts include secure-frame Enter and obey existing busy/retry guards. Uncertain payment outcomes are not labeled definitive failures. Normal payment success follows strict server receipt verification; submission follows successful completion and fires once. Simulation emits the same local navigation markers solely for QA, never a Hotjar conversion or verified real-payment claim. Hotjar’s documented event API takes fixed event names; no user attributes or custom parameters are prepared. [3]

Even opaque screen sequences can reveal conditional branches when an active tracker records which screens were skipped. Whole-container masking therefore must not be treated as sufficient clinical privacy clearance by itself. This must be addressed in any later activation review; nothing is transmitted now.

## URL and flow preservation

The early head bootstrap caches existing demo parameters and the `/resume` fragment in one-shot closures before removing query/hash content from the visible URL. The resume token is consumed by the existing secure resume API. Tokens are not placed into DOM attributes, storage or neutral events. Normal parameters that the application does not use are removed as unnecessary. The existing clinical/payment submission flow, shipping calculations, demo authorization, routing and other pages remain unchanged.

## QA completed on November 30, 2026 UTC

All **971 focused tests across 20 files** passed, including 86 neutral-helper tests, 18 scoped CSP tests, mask-parent/dynamic-field tests, payment callbacks and existing Tirzepatide integration tests. Whole-project TypeScript, production build and whitespace checks passed. Generated bundle and built HTML/helper match source. Static markup/copy/design match the starting page after removing only mask attributes and the added script/its whitespace; CSS and all 14 embedded media assets match exactly. No full historical-site test-suite claim is made.

Actual Chromium walkthroughs at **390×844** with open demo and **1440×900** with signed demo completed all 28 applicable screens. They checked 148 marked controls/containers, exercised Back, missing-name validation, generic plan changes and an unsupported shipping state, and reached simulated checkout, medical completion and next steps. Each sent requests only to the preview and Google Fonts: **zero PayPal, Keragon, GHL, Spruce, Meta, Hotjar or Contentsquare requests**. Pre-existing tracker API sentinels were not called.

Both browser runs produced this local sequence, with intentional repeats caused by Back and plan clicks:

```text
lp_viewed, form_started, screen_step_01, lp_cta_clicked,
screen_step_02, form_back, screen_step_01, screen_step_02,
screen_step_03, screen_step_04, screen_step_05, screen_step_06,
screen_step_07, screen_step_08, screen_step_09, screen_step_10,
form_validation_error, screen_step_11, screen_step_12,
screen_step_13, screen_step_14, screen_plan, screen_checkout,
lp_state_unserved, form_back, screen_plan, plan_selected,
plan_selected, screen_checkout, payment_started, payment_success,
screen_step_15, screen_step_16, screen_step_17, screen_step_18,
screen_step_19, screen_step_20, screen_step_21, screen_step_22,
screen_step_24, screen_consents, screen_signature,
form_submitted, screen_next_steps
```

`screen_step_23` is conditional and was correctly skipped in these dummy runs; its mapping and generated masked fields were tested locally. `payment_failed` was checked with mocked decline/failure callbacks, not a fresh transaction. There were no real bookings, charges, patient submissions, webhook sends or schedule changes.

A separate normal-page, empty-field check confirmed query cleanup and actual existing PayPal SDK initialization. The server-selected mode was **Live**, unchanged. No card data was entered and **no order/capture request was made**. Each field had one visible cross-origin `www.paypal.com/smart/card-field` iframe plus a hidden blank SDK helper frame, with no recording-allow attribute. Requests were limited to the preview, fonts and existing PayPal SDK/telemetry hosts, with zero tracker requests. These normal-page checks did not process a Live or Sandbox payment.

Screenshots were inspected as patient-interface QA only, not Hotjar recordings. The preview CSP blocked one eval attempt per run; the flow and secure fields still initialized, and no application page errors occurred. The policy was not weakened to allow eval. No masked recording screenshot or successful recorded-session privacy review is claimed, because capture stayed OFF throughout.

## References

[1]: https://help.hotjar.com/hc/en-us/articles/115012439167-How-to-Suppress-Text-Images-and-Elements "Hotjar suppression of text, images and elements"
[2]: https://docs.contentsquare.com/en/web/personal-data-handling/ "Contentsquare personal data handling and full masking"
[3]: https://help.hotjar.com/hc/en-us/articles/4405109971095-Events-API-Reference "Hotjar Events API reference"
