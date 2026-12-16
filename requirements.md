# MedMethod Direct requirements

The existing website, routes and integrations remain in place. Earlier project requirements and completed work are recorded in `todo.md`; this change does not retire requirements for other pages or flows.

## Tirzepatide landing page doctor and reviews

Apply these changes exclusively to the existing `/Tirzepatide-LP` page. Save a checkpoint only; do not publish. Automatic publishing must remain off.

The doctor section has no headshot or biography paragraph. Its eyebrow reads “Meet your medical director”, its headline reads “Certified in both obesity medicine and menopause care.”, and its title line reads “Dr. Al-Deek, DO · Board-Certified in Obesity Medicine (ABOM) · Menopause Society Certified Practitioner (MSCP) · 50,000+ patients seen”. Two credential badges sit side by side and have the exact labels “Menopause Society Certified Practitioner (MSCP)” and “Board-certified in Obesity Medicine (ABOM)”. Badges must never show a broken image; clean text badges are the fallback when a working official asset is unavailable. All references on this page use “Dr. Al-Deek, DO”, with no “Jumana” in body copy, FAQ, alternative text or metadata. Remove the entire separate hero provider chip containing the doctor headshot, name and Co-Founder & Medical Director role. The surrounding hero image, copy, benefits, What's Included accordion, pricing and actions remain unchanged.

Patient reviews show Diane M. and Cassie R. only, centered as two cards on desktop and stacked on mobile. Their existing text, photographs, design, result figures and exact “Individual results vary” disclaimer remain unchanged. The shared review array and generic renderer remain usable for a third real review later; no dummy third review is added.

All other page content, prices, section order, styling, quiz branching and answers, plan/checkout, Corepay/NetValve payment processing and security checks, Phase 2, consents, signature, submission payloads, tracking and masking remain unchanged. Real-visitor recording stays off. Verification must not create a payment, order, clinical submission, booking, lead, webhook or message. Provide desktop and mobile screenshots of the doctor and review sections.

## Same-project redesign workspace

Keep a separate `client/src/redesign/` area for new page designs, page-local components, scoped styles and standalone HTML drafts. Import every file from the owner's `medmethod-website.zip` byte-for-byte into `standalone/website/`, preserving its page names and asset structure. Keep every current page, public URL, database connection, payment flow and integration unchanged. No existing page is replaced or archived by this import.

Once the owner approves a replacement, promote that page individually while keeping its existing public URL. Preserve the previous page version in the project-root `archive/` folder, outside the public/static directories and active application imports. Do not move current pages or shared dependencies into the archive before approval. Use the existing backend and functional flows rather than duplicating them.

Serve the uploaded static documents in an isolated `/redesign/` review namespace on Preview and, under the owner's latest explicit approval, the public domain. Preserve their relative assets, page navigation and uploaded source bytes; add existing wiring and safeguards at response time. Do not load the shared application shell, analytics or recording code on the static drafts or add them to existing live navigation/sitemaps. Prototype draft forms remain disconnected from existing APIs, and submissions and external/live-site navigation remain blocked except for the specifically approved hormone-therapy and menopause actions below. Public access must not replace any existing live page.

Use clean page addresses without `.html`: the uploaded homepage is `/redesign/`, and other supplied pages use `/redesign/<page-name>`. Serve these addresses directly, redirect old `.html` and trailing-slash variants inward, and rewrite known local page links only in preview responses. Preserve query strings and hashes. Keep the supplied pricing page's existing services-section redirect, and leave original source files, assets, scripts and current live pages unchanged.

Future React drafts must have scoped styles that do not affect current pages. The workspace is part of the same project, not a separate database or payment/messaging environment; use dummy data and provider-mocked checks, with real submissions and messages disabled during QA. Keep automatic publishing off. The latest owner request authorizes one publication to make all 22 existing `/redesign/` pages publicly accessible; it does not authorize page replacements, new assessment wiring, provider activity or recording activation. Future changes remain checkpoint-only unless separately authorized.

## Approved draft booking actions

On `/redesign/hormone-therapy` and `/redesign/menopause` only, every “Book your visit · $50 deposit” link opens the same existing homepage consultation modal and its contact-details → $50 deposit flow. Reuse the unchanged component, backend, secure card integration and currently enabled payment provider/mode; do not create another checkout, change settings, or force Sandbox. Isolate its stylesheet from the static drafts so each design remains unchanged. Preserve the existing modal close/exit behavior and its existing confirmation destinations.

All free 15-minute call links on these two pages, including each booking-section call link, navigate to exactly `/care-team-booking`. Allow only these marked links to leave the static preview; all other draft navigation/form safeguards remain. No current homepage, shared payment component, live page, integration or imported source file changes. QA mocks all API/provider writes and booking destinations and never pays, submits contact information or makes a booking. Save a checkpoint only, without publication.

## Redesign-only green/teal flow theme

Apply the existing redesign green/teal palette to all 22 supplied `/redesign/` pages and their existing connected downstream screens. Use a redesign-origin theme flag so the same shared deposit popup, supported secure-card fields, booking-page shell, intake/payment UI and confirmation/thank-you screens use green when reached from redesign, while ordinary live pink pages retain their current colors. Match buttons, progress bars, selected states, labels, links, focus accents, icons, loaders and error accents. Enabled green buttons with white text must meet WCAG AA text contrast. Only color-related properties change; preserve wording, fields, spacing, typography, layout, prices, provider/mode, API/webhook behavior, pixel events, tracking and masking.

Provide a complete pre-change CTA inventory. The owner explicitly chose to preserve every existing CTA destination: do not connect unfinished `#assessment` anchors, add a weight-loss deposit flow, create calendars or activate draft forms. Only hormone-therapy and menopause currently connect to the shared deposit/free-call flow. Weight-loss screenshots cover its existing draft interactions; no connected popup, booking or thank-you screenshot may be fabricated for that page.

Keep uploaded source files byte-identical and apply the theme at response/runtime level. The theme flag is presentation-only, not a payment/demo/tracking authorization. Keep it separate from patient, appointment, conversion and payment storage. Reset on normal live-page entry and fail safely when storage is unavailable. Website CSS cannot recolor cross-origin calendar widgets, bank verification screens or the external patient portal. Preserve their destinations and settings, and report vendor-owned branding rather than changing shared vendor configuration or claiming it is fully recolored.

Verify desktop/mobile popup, booking shell and thank-you states using mocked APIs/provider results only; no real payment, order, patient submission, booking, webhook or message. Preserve real-visitor recording off. Keep automatic publishing off; the latest public-access request authorizes the one publication described above.

## Admin Payments: cancel future balance collection

In the existing Admin Payments table, provide a per-record “Cancel scheduled payment” control for deposit-paid or failed payments with a positive remaining balance, including payments without a cron identifier. Require an explicit confirmation that displays the actual remaining amount rather than assuming $149. Cancelling must durably prevent automatic remaining-balance charges, callbacks and retries, without refunding the deposit, cancelling or changing the appointment, or reversing a completed charge. Pending deposits and fully paid records are not eligible.

Show “Future charge cancelled” after confirmed success and keep that state after refresh. Hide the ordinary Schedule and Charge Now controls for cancelled records; neither public scheduling, booking callbacks nor manual/bulk charge paths may silently re-enable collection. A separate authenticated-admin “Reschedule charge” action must require explicit confirmation and a new future charge date. Failed cancellation/rescheduling must not display false success. An already-started charge may be too late to stop and must be reported honestly.

Preserve both existing Stripe and PayPal modes, credentials, deposit processing, appointments, prices, integrations and all unrelated pages. Test with mocked database/provider/API operations and synthetic records only: do not cancel an actual payment, run a real charge/sweep/retry, book an appointment or send a patient message. Save a checkpoint without publishing; automatic publishing remains off.
