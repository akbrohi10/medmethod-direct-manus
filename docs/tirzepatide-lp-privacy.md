# Tirzepatide LP privacy safeguards and controlled QA

**Recording remains OFF for normal visitors and ordinary demo/test/admin sessions.** The owner explicitly authorized a single exception: a double-secret, dummy-only simulated Sandbox browser document can request recording from existing site **6736717**. No dashboard settings or other pages changed. This update is checkpoint-only, not published.

## Open a walkthrough or controlled test

[The open preview walkthrough](https://3000-iwgocu23tbk4fbm4omk8n-541ff8d3.sg2.manus.computer/Tirzepatide-LP?prefill=demo) is fully prefilled and **does not record**. It preserves the ordinary “DEMO DATA — SANDBOX” banner and simulated, no-charge checkout. Reopen it to start again.

For recording review, use the separate private preview link delivered to the owner. Its shape is `/Tirzepatide-LP?demo=<signed capability>&hjtest=<separate signed capability>`. Actual capabilities are not stored in this project or guide. The second capability is HMAC-bound to the exact signed demo capability, uses a separate signing domain and expires after at most seven days. Missing QA means OFF. Invalid, expired, duplicate, open-demo, resume or Keragon combinations fail closed. Do not add `keragon=1`: any such combination is rejected.

The controlled link opens the prefilled simulated walkthrough automatically. All free-text, contact, measurement, date and signature controls are read-only before the loader starts. Fixed dummy options, checkboxes and state choices remain interactive for review. Only the approved Demo Patient identity, dummy address and medical free text are accepted at QA simulation endpoints. No real PayPal fields, transaction or charge occurs.

The link enables only that loaded document, not a site-wide setting. Each test has a fixed maximum **30-minute** browser deadline. Use **End Hotjar test**, reload, or leave the document to end it; the fresh ordinary demo has no tracker. Reopen the original private link while it remains valid to start another run. Keep it private: anyone possessing both bearer capabilities can open a dummy test during its lifetime. The query disappears after the application reads it; that is intentional.

The new code is available on the unpublished preview. A live-domain version would require a separate owner publication. This task does not publish.

## Access and integration isolation

Both capabilities are consumed from one-shot closures before query/hash removal, then sent only in private headers through the existing POST tRPC transport. Neither enters markup, storage, event payloads, captured URLs or referrers. The public `hotjarTestInfo` response contains only enabled/site/Sandbox/simulated values and a capture deadline. Ordinary documents do not make this authorization RPC.

QA may use only `hotjarTestInfo`, `demoInfo`, `quote`, `demoCheckout` and `demoComplete`. Provider-backed configuration, order, capture, status, retry, restore, resume, clinical completion and admin operations are rejected in QA before service work. The optional signed-demo Keragon send is forcibly disabled. QA completion verifies the stored simulated order and dummy snapshot. **No Keragon, GHL, Spruce, Meta or PayPal send occurs in this mode.** Normal payment/clinical behavior, global mode and other pages remain unchanged.

The normal standalone Content Security Policy permits its own assets/RPC, Google Fonts and existing PayPal resources but blocks external trackers. The ordinary-demo policy remains unchanged and also excludes PayPal. Only a validated controlled QA document gets a separate policy permitting the existing Hotjar HTTPS/WSS origins and the exact `t.contentsquare.net` migrated-library fallback. No broad external origin, unsafe-eval or CSP reporting endpoint was added. Shared GTM and tags on other pages are untouched. [5]

## Masks and card fields

Both `data-hj-suppress` and `data-cs-mask` cover the whole funnel, individual screens, complete option groups/cards, checkbox rows, plan-card/radio-group parents on both landing and funnel, inputs and labels. Order summaries/totals, shipping/state echoes, medication/allergy controls, consents, signature previews and next-step echoes sit inside masked parents. Generated medication rows and flagged-detail controls are masked before insertion. No upload interface was added; future uploads need equivalent initial parent and preview/file-name protection.

Normal card fields remain existing PayPal Advanced Card Fields. Their parents are masked; no recording-allow or unmask exception and no application-owned card input was introduced. With ordinary capture OFF, they remain unrecorded. Controlled QA instead uses the masked dummy display and loads no provider fields.

Legacy Hotjar suppression is not a verified guarantee that selected-state styling or click locations disappear. Contentsquare full masking removes a marked element’s content/children while preserving some root attributes/styles. This is why masks include whole answer parents and the entire funnel. Root masking alone is not approval for clinical recording. [1] [2]

## Fixed events and the separate recorder

`tirzepatide-lp-neutral-events.js` remains unchanged and local-only. Its frozen notification detail is `{event: "fixed_name"}`. It never calls `hj`, `_uxa`, identify, a data layer, storage or a network API, even if a tracker is present. Its immutable status remains `{siteId:6736717, recording:false, forwarding:false}`. There is no local helper switch for activation.

`tirzepatide-lp-hotjar-test.js` is separate. It requires server authorization, simulated-demo readiness, exact dummy identity, the initially masked funnel and a cleaned URL. It refuses a pre-existing tracker and loads existing site 6736717 once. It forwards only the 40 fixed neutral names plus **`qa_masking_test`**, with exactly two API arguments and no properties. An event-only API guard blocks non-event calls, including the migrated vendor’s automatic replay-link identity call and API replacements. Startup events wait for legacy or migrated queue activation so the QA tag is not lost during initialization. [3]

Phase 1 stable markers `screen_step_01`–`screen_step_14` map to goal, biological sex, pregnancy/breastfeeding, measurements/BMI, goal weight, conditions, surgery, GLP-1 history, state, name, email, phone, DOB and medication preference. Phase 2 `screen_step_15`–`screen_step_24` map to introduction, medications, allergies, gastrointestinal history, kidney history, eye history, weight-loss surgery, pregnancy plans, flagged details and optional notes. These descriptions are guide text only, never event payloads. Conditional screens emit only when visited, using their stable ID.

Other screen markers are `screen_plan`, `screen_checkout`, `screen_consents`, `screen_signature` and `screen_next_steps`. Action names are:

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

Custom events never include answers, plan choice, errors, prices, contact/medical data, signatures, order/capture IDs or other identifiers. Payment callbacks preserve verification, busy/retry behavior and secure-frame Enter support; uncertain results are not labeled definitive failure. Normal success follows server verification and submission follows successful completion once. In QA, simulated payment/submission markers are not claims of real payment or clinical submission. Even neutral conditional screen sequences may reveal branches: only dummy QA sequences are sent, and patient recording stays OFF.

## Actual controlled browser and request inspection

A 390×844 Chromium dummy run completed all **28 applicable screens**. It sent **11 tracker requests** only to `static.hotjar.com` and `content.hotjar.io`. The existing property loader dynamically routed through its Contentsquare one-app library; no second tag was installed. [4]

Three script downloads and the settings response were HTTP 200. The pageview and observed event responses were 204; the initial recording upload and resource-existence response were 200. Other final beacons were observed at document exit; not every exit response was awaited. Gzip, base64-gzip and plain JSON payloads were inspected. `qa_masking_test` appeared **once** in the transmitted event batch. The recorded funnel root retained its generic attributes but had **no child pointer or patient controls/content**.

Both capabilities and the tested dummy email, name/signature, DOB, contact/address and medication strings were absent from inspected tracker URLs, referrers and bodies. The automatic `contentsquare_replay_link` user attribute was absent after the event-only guard. End test returned to a fresh ordinary demo with no `hj` and capture OFF. Actual normal, open-demo and signed-demo documents made no tracker/provider request; six invalid/conflicting QA combinations returned 403. No real charge, booking, clinical webhook or marketing send occurred.

These requests are **not events-only**. Recording also carries public page markup/CSS, the clean URL/title, viewport/device timing, vendor session IDs and interaction/focus metadata. The inspected DOM omitted the whole funnel’s children, but this does not prove that every interaction selector or inferred choice is concealed in the replay interface. The owner’s actual recording review is still required; no dashboard login, recording screenshot or masking approval is claimed. Look in the current **Contentsquare Session Replay/Recordings** interface if the legacy Hotjar dashboard has no session, and filter by `qa_masking_test`.

One eval attempt stayed blocked by CSP. Recording uploads and the dummy flow worked without allowing eval; there were no application page errors. The code has no switch to enable recording for real visitors. That remains a separate owner decision after review.

## Regression checks and prior OFF-state QA

All **1,087 focused tests across 23 files**, whole-project TypeScript, production build, source/bundle cache-version parity and whitespace checks passed. CSS and all **14 embedded media assets** are byte-identical to privacy checkpoint `d08aa5f1`. Only controlled-QA notices and read-only behavior change in that document; ordinary design/flow and all other pages remain unchanged. The final 1440×900 compact notice/read-only/End-OFF check also passed with no application errors or horizontal overflow. No full historical-site suite claim is made.

The preceding privacy checkpoint passed 971 focused tests across 20 files. Actual 390×844 open and 1440×900 signed dummy runs completed 28 screens, checked 148 masked nodes and exercised Back, validation, plan changes and unserved shipping with zero provider, clinical, advertising or tracker requests. A separate empty-field normal-page check initialized three visible secure PayPal fields in the existing Live mode, without card entry or any order/capture. Those prior screenshots were interface QA, not recordings. These historical results are not substituted for the controlled recording review.

## References

[1]: https://help.hotjar.com/hc/en-us/articles/115012439167-How-to-Suppress-Text-Images-and-Elements "Hotjar suppression of text, images and elements"
[2]: https://docs.contentsquare.com/en/web/personal-data-handling/ "Contentsquare personal data handling and full masking"
[3]: https://help.hotjar.com/hc/en-us/articles/4405109971095-Events-API-Reference "Hotjar Events API reference"
[4]: https://static.hotjar.com/c/hotjar-6736717.js?sv=6 "Current owner-confirmed property tracking loader"
[5]: https://help.hotjar.com/hc/en-us/articles/115011640307-Content-Security-Policies "Hotjar Content Security Policy requirements"
