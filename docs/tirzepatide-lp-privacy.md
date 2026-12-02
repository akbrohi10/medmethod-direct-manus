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

The current Contentsquare documentation confirms the exact attribute is **`data-cs-mask`**. A marked element's text and all children are removed in the browser before collection, leaving a dimensioned empty placeholder. Its root `value`, `checked`, `src`, `data` and `alt` are removed. Replay interactions targeting removed descendants are not collected, but analytics clicks used for heatmaps/Zoning can still be collected. Some generic root attributes remain; sensitive values must not be put in IDs, classes or other attributes. This is why masks include whole answer parents and the entire funnel. [2]

The official migration FAQ explicitly says existing `data-hj-suppress` settings automatically apply to the Contentsquare project. The actual migrated release also lists both `[data-cs-mask]` and `[data-hj-suppress]` as full-masking selectors. Both attributes remain on the sensitive containers and controls; generated or displayed leaves inherit fully masked parents. No mask-removal exceptions were added. Contentsquare does not allow keystroke capture to be enabled. These vendor semantics plus inspected request payloads are not a substitute for the owner's replay review or approval for real clinical recording. [1] [2] [6]

## Fixed events and the separate recorder

`tirzepatide-lp-neutral-events.js` remains unchanged and local-only. Its frozen notification detail is `{event: "fixed_name"}`. It never calls `hj`, `_uxa`, identify, a data layer, storage or a network API, even if a tracker is present. Its immutable status remains `{siteId:6736717, recording:false, forwarding:false}`. There is no local helper switch for activation.

`tirzepatide-lp-hotjar-test.js` is separate. It requires server authorization, simulated-demo readiness, exact dummy identity, the initially masked funnel and a cleaned URL. It refuses a pre-existing tracker and loads existing site 6736717 once. It forwards only the 40 fixed neutral names plus **`qa_masking_test`**, with exactly two API arguments and no properties. An event-only API guard blocks non-event calls, including the migrated vendor’s automatic replay-link identity call and API replacements. [3]

The event transport stays **`hj('event', fixedName)`**, which the migrated tag bridges to its external-event collector. No event is also sent through `_uxa`. The native Contentsquare event command is `trackPageEvent`, not `addEvent`; its documentation limits collection to the first 40 page events per pageview. The standard dummy path is below that limit; excessive repeated navigation may reach vendor limits. No artificial pageviews, identifiers or alternate tags were added. [7] [8]

A repeat runtime run exposed a startup race: the migrated `hj.q.push` activates before collection can retain the first events. The small refinement queues Contentsquare's documented **`afterPageView`** callback before the same loader, then requires both that callback and migrated queue activation before forwarding. The callback ignores its entire vendor context: no session key, properties or other identifiers are read, saved or forwarded. Legacy `hj.scriptLoaded === true` readiness remains supported. The local readiness command is not an additional event send or tracker. End/expiry also prevent a late callback from releasing events. [8]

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

These requests are **not events-only**. Recording also carries public page markup/CSS, the clean URL/title, viewport/device timing, vendor session IDs and interaction/focus metadata. The inspected DOM omitted the whole funnel’s children, but this does not prove that every interaction selector or inferred choice is concealed in the replay interface. The owner’s actual recording review is still required; no dashboard login, recording screenshot or masking approval is claimed. The owner confirms sessions belong to **Contentsquare → MedMethod Direct → Replays**, project **1125048**, tag **`dc18ea178ab55`**. Filter the controlled session by `qa_masking_test`. Replay availability also depends on the project's replay allowance; analytics acceptance alone does not guarantee a dashboard replay. [6]

One eval attempt stayed blocked by CSP. Recording uploads and the dummy flow worked without allowing eval; there were no application page errors. The code has no switch to enable recording for real visitors. That remains a separate owner decision after review.

## Contentsquare confirmation and startup refinement — November 30, 2026

The post-refinement 390×844 dummy walkthrough completed 28 applicable screens. It made **12 tracker requests**, with exactly one original `hotjar-6736717.js` loader and one vendor-loaded `dc18ea178ab55.js` bootstrap, followed by migrated release **15.285.0**. Every Contentsquare collection POST carried project **1125048**. There is no separate Contentsquare installation or duplicate event transport. The original code reuse is also documented in the official migration FAQ. [4] [6]

All **34 neutral names used by this run** appeared once in decoded outgoing requests. `qa_masking_test` was first. The observed sequence was:

```text
qa_masking_test → lp_viewed → form_started
screen_step_01 through screen_step_14
screen_plan → screen_checkout → payment_started → payment_success
screen_step_15 through screen_step_22 → screen_step_24
screen_consents → screen_signature → form_submitted → screen_next_steps
```

The conditional flagged-detail screen was not applicable, so `screen_step_23` did not fire. Other actions fire only when actually performed. Every custom event object had only a fixed `name`, vendor event `type` and timestamp; no event properties or user attributes were added. This verifies the `hj` bridge at request level, not dashboard rendering or every unvisited branch. Final exit beacons were inspected, but not every exit response was awaited.

The initial replay upload again retained the dual-masked `#funnel` root with dimension-only style and **no children, shadow root, controls or patient content**. Gzip, base64-gzip and plain JSON were decoded. Tested dummy identity/contact/DOB/address/medication/signature strings, both private capabilities and the automatic replay-link user attribute were absent from inspected tracker requests. No PayPal, Keragon, GHL, Spruce, Meta or other clinical/marketing request occurred. End returned to ordinary demo OFF. The owner must still review the actual replay and its interaction display before any real-visitor activation.

The refinement changes only recorder readiness and its eight-character cache key. All **1,088 focused tests across 23 files**, TypeScript, production build, whitespace and source/built-asset parity passed. The standalone HTML is byte-identical to checkpoint `2cb1850e` except that script cache key; CSS and all 14 embedded images remain unchanged. Existing normal, open-demo, signed-demo and conflicting-link gates remain intact. The guide and append-only task log record this verification; no other page, payment, clinical integration, secret or dashboard setting changed. **Checkpoint only; no publication.**

## Regression checks and prior OFF-state QA

At prior controlled-test checkpoint `2cb1850e`, all **1,087 focused tests across 23 files**, whole-project TypeScript, production build, source/bundle cache-version parity and whitespace checks passed. CSS and all **14 embedded media assets** were byte-identical to privacy checkpoint `d08aa5f1`. Only controlled-QA notices and read-only behavior changed in that document; ordinary design/flow and all other pages remained unchanged. The final 1440×900 compact notice/read-only/End-OFF check also passed with no application errors or horizontal overflow. No full historical-site suite claim is made.

The preceding privacy checkpoint passed 971 focused tests across 20 files. Actual 390×844 open and 1440×900 signed dummy runs completed 28 screens, checked 148 masked nodes and exercised Back, validation, plan changes and unserved shipping with zero provider, clinical, advertising or tracker requests. A separate empty-field normal-page check initialized three visible secure PayPal fields in the existing Live mode, without card entry or any order/capture. Those prior screenshots were interface QA, not recordings. These historical results are not substituted for the controlled recording review.

## References

[1]: https://help.hotjar.com/hc/en-us/articles/115012439167-How-to-Suppress-Text-Images-and-Elements "Hotjar suppression of text, images and elements"
[2]: https://docs.contentsquare.com/en/web/personal-data-handling/ "Contentsquare personal data handling and full masking"
[3]: https://help.hotjar.com/hc/en-us/articles/4405109971095-Events-API-Reference "Hotjar Events API reference"
[4]: https://static.hotjar.com/c/hotjar-6736717.js?sv=6 "Current owner-confirmed property tracking loader"
[5]: https://help.hotjar.com/hc/en-us/articles/115011640307-Content-Security-Policies "Hotjar Content Security Policy requirements"
[6]: https://help.hotjar.com/hc/en-us/articles/46691014447761-Moving-from-Hotjar-to-Contentsquare-FAQs "Official Hotjar to Contentsquare migration FAQ"
[7]: https://docs.contentsquare.com/en/web/custom-page-events/ "Contentsquare custom page events and collection limits"
[8]: https://docs.contentsquare.com/en/web/command-reference/ "Contentsquare Tag API and afterPageView callback"

## Controlled recorder startup race repair — December 3, 2026

The owner reported valid `hotjarTestInfo` authorization followed by permanent `refused` state before dummy prefilling finished. The preceding recorder was reproduced in a browser with the actual authorization API and a deliberately delayed prefill: it stayed refused after the correct dummy fields arrived and made no tracker request. Only the recorder asset and its cache-version line in the standalone HTML are changed in production. The existing server authorization, double-capability binding, simulated checkout, masks, fixed event names, site ID and other pages remain unchanged.

Startup now holds in `waiting_for_demo` and checks every 100ms for at most 10 seconds after authorization. It still requires the real simulated-demo-ready notification, a scrubbed query/hash, all four exact dummy identity/signature values, both whole-funnel masks and no pre-existing tracker. Late URL scrubbing or prefilling can succeed without another ready event. Missing masks or a pre-existing tracker cause immediate permanent refusal once the readiness notification has arrived; authorization expiry always refuses. Missing fields, a missing funnel or a missing notification never load a tracker and time out as `readiness_timeout`. Repeated notifications cannot renew the deadline or duplicate the single pending poll. The pending poll is cleared on success or failure. The public status becomes `recording` only after the existing SDK/pageview readiness gates pass; a later script-load callback cannot downgrade it to `loader_loaded`. The original event-only identity guard, pageview callback and 30-minute document deadline remain intact.

The recorder SHA-256 is `5c1b71cbad2d844789731d6d723d76e96f5cc7ceec1e84d763e21709a2ff122f`, with matching cache key `5c1b71cb`. An exact full-document inverse of that single cache-key replacement reconstructs the preceding HTML SHA-256 `70beb902f97365389bf22243f4acd9c462e06dda7f8d2a3ed4def1bfc213fdcd`, proving that no page copy, styling, field, inline controller or other asset URL changed.

**Actual Chromium controlled tests:** an unmodified 390×844 preview run and a 1440×900 race run both completed all 28 applicable dummy screens. The race harness delayed the existing prefill by three seconds and the existing URL cleanup by 2.5 seconds; it did not mock authorization, application RPC, the tracker or checkout responses. The race transitioned from waiting to recording-requested after 3.05 seconds and then to `recording` when the SDK was ready. The normal run also reached `recording`. Both loaded the original `hotjar-6736717.js` exactly once (HTTP 200), then the vendor-owned `dc18ea178ab55.js` (HTTP 200). Each observed pageview HTTP 204, initial recording HTTP 200, resource-existence HTTP 200 and event HTTP 204 responses for project 1125048. Each made 12 tracker requests and transmitted the same 34 applicable neutral event objects; `qa_masking_test` appeared once, first, and the final `form_submitted`/`screen_next_steps` markers were included. All custom event objects contained only vendor type, fixed name and timestamp. Nested vendor `Reflect.apply` instrumentation counted twice per forwarded event; actual decoded transmitted event payloads, not that instrumentation count, proved deduplication.

Decoded recording uploads retained the whole dual-masked funnel root as a dimensioned placeholder with no child pointer, child controls, shadow root or patient content. Tested dummy contact, DOB, address, medication and signature strings and both private capabilities were absent from inspected tracker URLs, referrers and compressed/plain payloads. Both flows ended into ordinary demo OFF, with no Hotjar instance in the new document. Normal, open-demo and signed-demo browser entries remained OFF; six invalid/conflicting QA link combinations still returned 403. No PayPal, Keragon, GHL, Spruce, Meta or other clinical/marketing requests occurred. No real charge, booking, live patient submission or clinical message was created. The existing CSP still blocked an attempted vendor eval; it was not weakened, recording uploads worked, and both flows had no application page errors or horizontal overflow. Screenshots are browser interface evidence, not dashboard replay screenshots.

**Preview domain:** current public tag settings contain `hostnames:[""]`, `collectionEnabled:true`, `status:1` and `isLegacyHJ:true`. The migrated tag's actual hostname matcher treats that empty hostname entry as an allow-any wildcard. These settings and the successful preview-origin recording/pageview/event responses establish that this preview hostname is accepted for this controlled run. No live-domain test, publication, domain allowlist change or separate tag was needed. This does not guarantee dashboard replay availability, replay allowance or visual masking approval: the owner must still review Contentsquare → MedMethod Direct → Replays and filter `qa_masking_test`. The domain evidence and public references are saved outside the repository in `/home/ubuntu/tirz-race-qa/domain-findings.md`.

**Validation:** 1,733 focused tests across 31 files pass: 1,100 current Tirzepatide tests and 633 preserved webinar/removal tests. The recorder suite has 98 cases, including the delayed-readiness, deadline, mask, duplicate-start and full-HTML cache-inverse assertions. Whole-project TypeScript, production build, source/built recorder and HTML parity, and whitespace checks pass. The broad historical prototype/canonical suites still have 13 prior frozen-baseline failures and were left untouched; no full-site-suite claim is made. QA snapshots, request payloads, runtime state transitions, screenshots and fresh privately stored link are under `/home/ubuntu/tirz-race-qa/`.

**Release status:** no publication. The fresh double-capability link expires December 9, 2026 at 18:56:20 UTC, while each loaded controlled document remains limited to 30 minutes. Normal visitor recording is still OFF. The requested platform checkpoint is held pending owner confirmation that `publishing.auto_publish` is OFF; this setting remains absent from local metadata and the available project status result. No setting was changed or falsely claimed OFF. The previous unpublished webinar/retirement changes are preserved, not reset.

## Clock-skew authorization repair — December 3, 2026

The owner measured valid server expiries 37–48ms beyond the browser's strict 30-minute limit. The recorder now allows a **five-minute upper clock-skew tolerance**, but calculates its effective client deadline as `Math.min(server expires_at, client authorization receipt + 30 minutes)`. It still rejects expired/noninteger/unsafe timestamps and anything beyond the tolerance. Prefill retries do not renew that deadline: startup delay consumes the existing 30-minute budget. No server response, capability verifier, secret, tracker ID, masks, dummy-only gate, Sandbox/simulation gate, event allowlist, existing-tracker refusal, ten-second readiness retry or other page behavior changes. The sole production deltas relative to the preceding race repair are the recorder's timestamp check/client deadline and its cache version, now `7902a36e` (full recorder SHA-256 `7902a36ecdf1f6464441e51f5becf67b4d575265ef32684212a34ea75fdb0a57`). Reversing the cache key alone recovers the entire preceding HTML SHA-256 `b410b52f066367ab19df8f5f62454d3f8c5d84996eee115a52213d30057a852d`; the earlier whole-document historical assertion remains intact.

Seven added local tests cover +1ms, +37ms, +48ms, +2min and the exact +5min tolerance boundary, a delayed prefill that cannot renew the timer, and a shorter server deadline that stays shorter. Expiry just beyond 30min+5min is still rejected. Each accepted skew case ends precisely at the capped client deadline and cannot forward more events afterward. **1,740 focused tests in 31 files pass**, including 105 recorder cases and the unchanged webinar/removal regressions. Whole-project TypeScript, production build and source/dist HTML and recorder parity pass. Prior historical prototype/canonical frozen-baseline failures remain outside this focused result and were not edited.

Two new, independent Chromium browser contexts ran the actual authorization API, SDK and 28-screen simulated dummy flow: mobile390×844 with `Date.now()` deliberately **two minutes behind** and desktop1440×900 with the normal clock. Both reached `state:"recording"`, loaded `https://static.hotjar.com/c/hotjar-6736717.js?sv=6` exactly once (HTTP200), and sent accepted collection to project1125048 (recording200, pageview/events204). Each made12trackerrequests and transmitted34fixed neutral event objects with `qa_masking_test` once first; no event properties or tested dummy values/capabilities leaked in inspected requests. Both ended into ordinary demo OFF. Normal/open/signed demo entries stay OFF; six conflicting/invalid controlled links still403. No real PayPal charge/order, Keragon/GHL/Spruce/Meta/clinical send, booking, real patient submission, dashboard or domain configuration change occurred. Browser screenshots are interface evidence, not reviewed dashboard replays. The previously verified preview-domain acceptance remains applicable and actual preview collection again succeeded.

A new private controlled link was issued using the existing server-only signer, expires **December9,2026 at19:18:01UTC**, and is stored only outside the project under `/home/ubuntu/tirz-clock-skew-qa/`. The maximum capture duration remains30clientminutes. Request inspection, snapshots, test logs and browser status evidence are in that directory. The owner still reviews Contentsquare→MedMethodDirect→Replays, filtered `qa_masking_test`; no visual dashboard replay approval is claimed.

**Release:** nothing published or pushed. To honor the owner's instruction to apply/save directly without another confirmation while preserving the no-publication constraint, delivery uses a **local-only Git restore point**, with no hooks, remote push or managed publication operation. It also preserves the previously approved unpublished work. Its actual SHA is recorded in the delivered response and outside-project QA evidence. This is not a managed WebDev checkpoint uploaded to the owner's publication UI: that remains held because `publishing.auto_publish` is still unverified. No setting was changed or falsely claimed OFF.
