# Testimonial Update Task (separate task — not part of Stripe payment system)

- [x] Audit current testimonial task scope; canceled because reviews/testimonials must come from genuine, approved customer records
- [x] Do not write fabricated state-specific testimonials or fictional personas
- [x] Do not add unverified wellness-advisor claims to testimonials
- [x] Do not create fictional patient personas for testimonial content
- [x] Do not deploy fabricated testimonials to location pages
- [x] Verify TypeScript compiles at 0 errors
- [x] Confirm no testimonial rendering changes were made
- [x] Save checkpoint documenting the policy-safe cancellation

## Stripe Payment System (Admin Dashboard + /lp/hrt2)

- [x] Database schema: `stripe_settings` and `payments` tables created and migrated
- [x] Backend tRPC router: `server/routers/stripe.ts` with key management + payment intents
- [x] Admin dashboard: `/admin/settings` — Stripe key management (test/live toggle, key entry)
- [x] Admin dashboard: payments tab with all payment records
- [x] Stripe Elements integration: `StripePaymentForm.tsx` replaces mock card form in LpConsultationModal2
- [x] GHL webhooks preserved unchanged in LpConsultationModal2
- [x] All 11 vitest tests passing
- [x] Promote owner user to admin role in database — auto-assigned on first login via upsertUser (OWNER_OPEN_ID check)
- [x] Scheduled $149 charge: Heartbeat cron job to charge remaining balance on appointment date
  - /api/scheduled/charge-remaining Express handler (server/scheduledChargeHandler.ts)
  - scheduleRemainingCharge tRPC mutation creates Heartbeat cron at 09:00 UTC on appointment date
  - Handler mounted in server/_core/index.ts before tRPC middleware
  - scheduledChargePaymentCronTaskUid column added to payments table

## Super Admin Login System

- [x] Add bcrypt for password hashing
- [x] Add super_admin_credentials table to schema (email, passwordHash)
- [x] Seed super admin: akbrohi4567@gmail.com with strong hashed password
- [x] tRPC router: superAdmin.login mutation (email + password → JWT session, sa_session cookie)
- [x] tRPC router: superAdmin.logout mutation
- [x] tRPC router: superAdmin.me query (session check)
- [x] Build /admin/login page with email/password form
- [x] Update AdminSettings to accept super admin session (not just Manus OAuth admin)
- [x] Run tests and save checkpoint

## Brand Ambassador Page Design Refinements

- [x] Global: subtle dot-grid or gradient texture on #F9F9F9 sections, 80-100px section padding, body text #444444
- [x] Hero: gradient orbs (pink bottom-right, purple top-left), stat badges row, larger H1
- [x] Why Join Cards: copy update card 2, box shadows, icon tint, hover glow border, eyebrow label
- [x] How It Works: copy update step 3, thicker gradient line (3px), sub-labels per step, gradient wash background
- [x] Ambassador Guidelines: decorative gradient bar left of paragraph, gradient checkmarks, card container around checklist
- [x] FAQ: copy updates (2 items), left border accent on open item, animated chevron, row spacing
- [x] Closing CTA Banner: diagonal gradient, white button with purple text + shadow, abstract white circle shape
- [x] Ready to Apply form: MMD logo lockup, subtext above form, styled inputs, gradient submit button

## Brand Ambassador Page — Final Visual Polish Pass

- [x] Global: force all paragraph/description text to #444444, reduce dot-grid opacity to 3%
- [x] Section 1 Hero: full-width gradient divider line between hero and Section 2, enlarge right orb
- [x] Section 2 Cards: 32px internal padding, 56px icon circles, watermark numbers (01/02/03) at 4% opacity, fix body text color
- [x] Section 3 How It Works: 4px gradient top border strip, fix italic sub-labels to #888780
- [x] Section 4 Guidelines: vertically center left column, 40px card padding, gradient top accent bar on checklist card
- [x] Section 5 FAQ: 20px top/bottom row padding, lavender #F8F0FF 40% background wash, purple #7A1E7E question text when expanded
- [x] Section 6 CTA Banner: second white circle (10% opacity) top-right, stronger button shadow 0 6px 20px rgba(0,0,0,0.25)
- [x] Section 7 Form: card container (white, 1px #E0E0E0 border, 16px radius, shadow), 4px gradient top bar, MMD logo lockup, subtext above first field, styled inputs, gradient submit button
- [x] Run tests and save checkpoint

## Admin Dashboard — Mode-Filtered Stats

- [x] Add `stripeMode` column to payments table (enum: test | live)
- [x] Tag new payments with active mode at creation time in createDepositIntent
- [x] Filter listPayments by active mode (only show payments for current mode)
- [x] Filter stats cards (Total Payments, Revenue Collected) by active mode
- [x] Run tests and save checkpoint

## GHL Appointment Date Capture — Auto-Schedule $149 Charge

- [x] Option A: GHL webhook endpoint POST /api/ghl/booking-confirmed — match email to payment, schedule $149 charge
- [x] Option B: postMessage listener in LpConsultationModal2 — capture date from GHL iframe, call scheduleRemainingCharge
- [x] appointmentDate column already present in payments table (bigint, UTC ms)
- [x] scheduleRemainingCharge updated: publicProcedure, status/double-schedule guards, empty session token for Heartbeat
- [x] Run tests and save checkpoint (27 tests passing)

## Dr. Al-Deek Booking Page

- [x] Create dedicated booking page at /dr-aldeek-booking with doctor name + calendar embed

## Crawler-Detection Middleware for Social Media Link Previews

- [x] Create server/crawlerMiddleware.ts with bot user-agent detection (Facebook, Twitter, WhatsApp, iMessage, LinkedIn, Telegram, Slack, Discord)
- [x] Define per-route OG meta map (/, /dr-aldeek-booking, /lp/hrt, /lp/hrt2, /lp/glp1, state pages)
- [x] Return minimal HTML with correct OG/Twitter meta tags for detected bots
- [x] Mount middleware in server/_core/index.ts before static file serving
- [x] Write vitest tests for crawler middleware
- [x] Verify no regressions (pnpm test)
- [x] Save checkpoint

## /lp/hrt2 Pricing Copy Updates

- [x] Hero CTA: change button text from "Start Your Plan — Only $50 Today" to "Reserve Your Spot — $50 Deposit" and add subtext "$50 deposit today, $149 due at your visit — $199 total for Month 1."
- [x] Pricing card: add line under Month 1 $199 — "$199 total for Month 1 — $50 today to reserve your appointment, $149 due the day of your visit."
- [x] Add medication cost disclosure near pricing table
- [x] FAQ: add "How much does medication cost?" entry
- [x] Consistency check: all standalone "$50" mentions must be paired with deposit/total language
- [x] Save checkpoint

## New Landing Page /lp/hrt3

- [x] Create client/src/pages/LpHrt3.tsx with MedicalTeam hero + hrt2 sections from "How HRT Works" onward
- [x] Wire all CTAs to LpConsultationModal2 (same as /lp/hrt2)
- [x] Register /lp/hrt3 route in App.tsx
- [x] Save checkpoint
## Stripe Payment Webhook → GHL (payment_success)
- [x] Audit existing codebase: Stripe setup, existing webhook handlers, schema
- [x] Add payment_webhook_log table to drizzle/schema.ts (idempotency + attempt logging)
- [x] Run db:push migration and apply SQL via webdev_execute_sql
- [x] Create server/stripePaymentWebhook.ts — POST /api/webhooks/stripe-payment handler
- [x] Scope filter: only fires for /lp/glp1 and /lp/hrt3 (ALLOWED_LANDING_PAGES)
- [x] Idempotency: skip if transaction_id already delivered (success=1 row in DB)
- [x] Retry logic: exponential backoff, up to 3 attempts, logs every attempt
- [x] Flat JSON payload with all 14 fields always present (empty string not omitted)
- [x] Register route in server/_core/index.ts BEFORE express.json() for raw body
- [x] Add STRIPE_WEBHOOK_SECRET and GHL_PAYMENT_WEBHOOK_URL to env.ts
- [x] Write vitest tests (18 tests, all passing)
- [x] Send 2 test payloads to GHL — both HTTP 200 confirmed
- [x] Save checkpoint (version 4a621e4a)

## Mobile & UX Audit
- [x] ThankYou page: add "WHAT HAPPENS NEXT" heading above the 3 steps
- [x] ThankYou page: make calendar iframe height responsive (taller on mobile)
- [x] LpHrt2: add sticky mobile CTA (Book Now + Call Now) matching LpHrt3 and LpGlp1
- [x] LpHrt2: add hero-cta-sentinel div to trigger sticky CTA after scroll
- [x] crawlerMiddleware.ts: update GLP-1 description to include "GLP-1" keyword
- [x] crawlerMiddleware.test.ts: update tests to use .toContain() for flexible title matching
- [x] All 72 tests passing
- [x] Save checkpoint

## PayPal Payment Option

- [x] Add paypalSettings table to drizzle schema (test/live client ID + secret, active provider toggle)
- [x] Add paymentProvider field to payments table (stripe | paypal)
- [x] Run DB migration for new schema
- [x] Build PayPal server router (createOrder, captureOrder, scheduleRemainingCharge, chargeNow)
- [x] Build PayPal GHL webhook handler (mirrors stripePaymentWebhook.ts)
- [x] Build PayPal checkout UI component (PayPalButtons from @paypal/react-paypal-js)
- [x] Update LpConsultationModal2 to render Stripe or PayPal form based on active provider
- [x] Update AdminSettings: add PayPal settings tab, provider toggle, webhook URL display
- [x] All 72 tests passing

## WL2 Intake Form → GHL Webhook

- [x] Send completed `/lp/WL2` intake details to the supplied GHL webhook through a secure server-side endpoint
- [x] Preserve the existing payment and calendar-booking flow if the webhook is temporarily unavailable
- [x] Add automated coverage for the WL2 intake webhook payload and failure handling
- [x] Run tests and save checkpoint

## WL2 One-Time $15 Payment Flow

- [x] Create $15 one-time Stripe and PayPal payment procedures for `/lp/WL2` only
- [x] Store successful WL2 payments as `Fully Paid` with no remaining $149 balance or scheduled charge
- [x] Replace the shared $50/$149 payment forms only in the WL2 modal and update related payment copy
- [x] Add Vitest coverage and verify the existing payment flows remain unchanged
- [x] Run tests and save checkpoint

## WL2 Embedded Booking Step

- [x] Replace the final WL2 calendar step with the booking and follow-up content from `/thank-you2` inside the intake modal
- [x] Keep WL2 patients inside the modal after the $15 payment with no redirect to a separate page
- [x] Test the embedded booking flow and save checkpoint

## WL2 Embedded Booking Follow-Up

- [x] Return Stripe 3DS completions to the WL2 intake modal instead of `/thank-you2`
- [x] Restore WL2 booking prefill data and show the embedded final booking step after authentication
- [x] Add targeted coverage for the WL2 booking-step resume behavior, run tests, and save checkpoint

## WL2 Resume-Flow Validation

- [x] Add tests for persisted WL2 resume data, 3DS return parsing, and cleared resume state after confirmation
- [x] Route the WL2 modal through the tested resume helpers before opening embedded booking content
- [x] Run focused and full tests, then save checkpoint

## WL2 Payment-Step Performance

- [x] Identify and remove avoidable sequential loading before WL2 card fields render
- [x] Improve WL2 payment loading feedback without changing checkout behavior
- [x] Run tests and save checkpoint

## WL2 Preview Payment Skip

- [x] Restrict a WL2 payment-skip control to recognized preview environments
- [x] Add a preview-only button that opens the embedded booking step without charging a card
- [x] Test visibility rules, run tests, and save checkpoint

## WL2 Loading Performance

- [x] Audit WL2 images, fonts, scripts, and embedded calendar loading for avoidable delays
- [x] Optimize high-impact WL2 asset and third-party loading without visual changes
- [x] Validate performance improvements, run tests, and save checkpoint

## WL2 Intake Completion

- [x] Replace the Age field with Date of Birth and send the date to the WL2 GHL webhook
- [x] Require all relevant WL2 intake answers before allowing advancement
- [x] Add a clear scroll cue and completion state for lower intake questions
- [x] Test the improved intake flow and save checkpoint

## WL2 Intake Completion Follow-Up

- [x] Require or normalize the visible Height (in) input before WL2 progression
- [x] Add focused tests for the Date of Birth payload and full intake progression gate
- [x] Run full validation and save the WL2 intake completion checkpoint

## WL2 Post-Payment Thank-You Redirect

- [x] Remove the WL2 modal booking step and show only three intake progress steps
- [x] Redirect successful WL2 $15 payments, including Stripe 3DS returns, to `/thank-you2`
- [x] Preserve the WL2 payment webhook and test the post-payment redirect flow
- [x] Save checkpoint

## WL2 Post-Payment Redirect Validation

- [x] Extract and test the WL2 payment-success redirect and webhook handoff
- [x] Route both standard capture and Stripe 3DS success through the tested handoff
- [x] Run full validation and save the post-payment redirect checkpoint

## WL2 First-Step Usability Repair

- [x] Replace written WL2 scroll instructions with a visual-only scroll affordance
- [x] Simplify the WL2 Date of Birth selection experience
- [x] Fix the WL2 Next-button progression gate after required first-step fields are completed
- [x] Test the repaired first-step flow and save checkpoint

## WL2 First-Step UI Validation

- [x] Add focused coverage for the completed first-step Next-button state and visual scroll affordance
- [x] Run full tests and save the WL2 first-step usability checkpoint

## WL2 First-Step Component Validation

- [x] Add targeted component-source coverage for the WL2 Next-button and visual scroll affordance
- [x] Run full validation and save the WL2 first-step usability checkpoint

## WL2 Guided Missing-Field Validation

- [x] Identify the first missing required WL2 intake answer in form order
- [x] Show a clear notice, highlight the missing field, and scroll it into view when Next is attempted
- [x] Test the guided validation flow and save checkpoint

## WL2 GHL Field-Remapping Test

- [x] Send one updated, clearly labeled WL2 test intake with Date of Birth to the configured GHL webhook
- [x] Confirm delivery details for GHL field remapping

## WL2 Labs Helper Text

- [x] Remove the lab-sharing helper text shown after selecting “Yes, I have labs” on `/lp/WL2`
- [x] Validate the targeted UI change and save checkpoint

## WL2 Mobile Form Continuation

- [x] Remove competing mobile page actions while the WL2 intake modal is open
- [x] Strengthen the visual-only cue that additional required intake content continues below the fold
- [x] Validate the revised mobile intake experience and save checkpoint

## WL2 Intake Mobile Action Isolation

- [x] Hide the page-level Call Now and Book My Appt. sticky bar whenever the WL2 intake modal is open
- [x] Confirm the sticky bar remains visible on the landing page after the modal is closed
- [x] Run focused validation and save checkpoint

## WL2 Social-Proof Refinement

- [x] Tighten the social-proof section spacing and improve visual separation
- [x] Add a restrained brand-accent line and clearer dividers without adding cards
- [x] Validate the refined social-proof section and save checkpoint

## WL2 Social-Proof Statistic Copy

- [x] Change the displayed patient statistic from 10,000+ to 10K+ on `/lp/WL2`
- [x] Validate the targeted copy update and save checkpoint

## WL2 Patient Statistic Typography

- [x] Replace the 10K+ serif treatment with a clean bold sans-serif treatment
- [x] Tighten the supporting Patients Seen spacing and validate the adjustment
- [x] Save checkpoint

## WL2 Conversion-Focused Section Order

- [x] Remove the Your Customized Treatment Plan / ongoing-care section from `/lp/WL2`
- [x] Place Medication Pricing before How It Works on `/lp/WL2`
- [x] Validate the simplified section order and save checkpoint

## WL2 Thank-You Meta Purchase Tracking

- [x] Add Meta Pixel ID 1589326469554181 initialization and Purchase event to `/thank-you2` only
- [x] Add targeted coverage confirming the event is isolated to the WL2 thank-you page
- [x] Test the conversion event integration and save checkpoint

## WL2 Responsive Hero Alignment

- [x] Correct the tablet and mobile hero copy-to-image alignment on `/lp/WL2`
- [x] Remove unintended intermediate-layout whitespace while preserving the approved desktop hero
- [x] Validate responsive hero composition and save checkpoint

## WL2 Thank-You Meta Pixel Verification

- [x] Verify the deployed `/thank-you2` Meta Pixel initialization and Purchase event for Pixel ID 1589326469554181
- [x] Confirm the page event path needs no code repair; the sandbox browser blocks third-party Meta script execution
- [x] Validate the queued init and Purchase calls and save checkpoint

## WL2 Full Meta Pixel Bootstrap

- [x] Replace the `/thank-you2` tracking logic with the supplied full Meta Pixel bootstrap
- [x] Add PageView, Purchase, and no-script fallback tracking for Pixel ID 1589326469554181 on `/thank-you2` only
- [x] Validate the full tracking markup and save checkpoint

## WL2 Header-Based Meta Pixel Repair

- [x] Move the supplied Meta Pixel bootstrap into the static document header for `/thank-you2`
- [x] Remove duplicate page-level Pixel bootstrap while preserving the WL2 dataLayer event
- [x] Validate header-based PageView and Purchase markup and save checkpoint

## WL2 Meta Pixel Delivery Diagnosis

- [x] Trace live Meta Pixel runtime, requests, and GTM/sitewide tracking interactions on `/thank-you2`
- [x] Repair the confirmed tracking-delivery root cause without duplicating Pixel events
- [x] Validate the live event-delivery path and save checkpoint

## WL2 Navbar Logo Removal

- [x] Remove the clickable logo from the `/lp/WL2` navbar to prevent users navigating to homepage

## Meta Pixel Complete Removal

- [x] Remove Meta Pixel 1589326469554181 from static header (index.html)
- [x] Remove Meta Pixel from ThankYou2 component (useEffect)
- [x] Remove noscript pixel fallback from body
- [x] Update tests to verify pixel is fully removed
- [x] Preserve GTM dataLayer event (booking_complete_wl2) for future use

## Affiliate Ref Code in Stripe Metadata

- [x] Pass affiliate `ref` URL parameter into Stripe PaymentIntent metadata as `affiliate_code` for $50 deposit

## Care Team Booking Page

- [x] Create `/care-team-booking` page with embedded SendMeAPro calendar
- [x] Add header with logo, phone number, and Patient Login
- [x] Register route in App.tsx

## Complete Replit Migration Package

- [x] Inventory application runtime, database schema, hosted assets, secrets, integrations, and scheduled workflows
- [x] Confirm production medical-data security and hosting requirements; user selected empty tables/test data only with no live records
- [x] Create a schema-only MySQL migration package with no patient or payment records
- [x] Create an inventory and backup plan for public images, fonts, icons, and uploaded files
- [x] Prepare Replit-compatible setup files and a safe environment-variable template without secret values
- [x] Document database-data, storage, payment, webhook, authentication, scheduler, and domain migration steps
- [x] Validate the portable build and migration materials without connecting to the production database
- [x] Save a checkpoint and deliver the migration package

## Production Deployment Entrypoint Repair

- [x] Restore the production main-server bundle at `dist/index.js`
- [x] Preserve separate Replit helper bundles for sweep and super-admin seed commands
- [x] Validate TypeScript, tests, build output, and production startup on an isolated port
- [x] Save and deliver a deployment-ready checkpoint

## Replit Duplication Guide
- [x] Write a copy-paste Replit Agent prompt that preserves the existing application and migration scope
- [x] Write ordered setup instructions for code, public assets, empty MySQL schema, Secrets, payment test modes, webhooks, and the hourly sweep
- [x] Validate the guide against the current repository and migration archives
- [x] Save and deliver the Replit duplication guide

## Custom Domain Return from Replit to Manus

- [x] Inspect public DNS and HTTPS responses for `medmethoddirect.com` and `www.medmethoddirect.com`
- [x] Identify and document the stale Replit DNS records without changing email or verification records
- [x] Verify both hostnames route to the Manus deployment after DNS correction

## PayPal Settings Query Repair

- [x] Inspect the expected `paypal_settings` schema, query implementation, current database columns, and runtime error details
- [x] Clear the stale application database connection state without changing existing payment configuration data
- [x] Run the full regression suite and verify PayPal public settings retrieval
- [x] Verify the homepage and PayPal settings endpoint after the server repair

## Remove Male Page

- [x] Locate the `/male` route, page component, internal links, sitemap entries, and metadata references
- [x] Remove the `/male` page and all project references without affecting other routes
- [x] Verify `/male` returns the not-found page and run the full test/build checks
- [x] Save a publishable checkpoint for removing `/male` from the live website

## LegitScript Compliance Audit Review

- [x] Extract the complete LegitScript feedback from `MMD.pages`
- [x] Classify each finding by requirement, risk, affected URL, and required supporting evidence
- [x] Compare every finding with the current website without changing live content
- [x] Prepare a prioritized proposed change plan for user approval before implementation

## LegitScript Compliance Website Remediation

- [x] Define neutral replacement copy and enumerate all affected routes, shared components, and location templates
- [x] Temporarily unpublish `/blog/semaglutide-vs-tirzepatide-women-midlife` and remove its public references
- [x] Remove compounded-versus-brand pricing, affordability, and Wegovy/Zepbound comparison framing from the homepage and landing pages
- [x] Remove flagged quantified testimonials, hormone-linked weight-loss claims, and “Just results” from all affected pages
- [x] Replace repeated “same active ingredient” and compounded-affordability language across location pages and shared medication content
- [x] Add automated compliance regression checks for every explicitly prohibited claim
- [x] Validate affected routes, TypeScript, the complete test suite, and the production build
- [x] Save a publishable compliance-remediation checkpoint

## 2026-08-25 Compliance Instructions Gap Review

- [x] Extract every requirement from `MMD_Website_Update_Instructions_2026-08-25.docx`
- [x] Compare each requirement with the current website and completed LegitScript remediation
- [x] Classify each item as complete, partial, missing, conflicting, or requiring clarification
- [x] Prepare a no-change gap report for user approval before any implementation

## 2026-08-25 Compliance Instructions Implementation

- [x] Add the required permanent `/male` redirect to `/` and remove remaining hidden men’s-testosterone references
- [x] Replace every outdated 9-state/17-state list and remove Tennessee, New Jersey, Alabama, Washington State, and Ohio
- [x] Remove all prohibited brand names, body/muscle/result phrases, comparisons, and disallowed service categories from visible and hidden content
- [x] Audit and correct every remaining blog post, book page, metadata field, structured-data block, label, public index file, and legacy route
- [x] Add the exact compounded-medication and Florida women’s-testosterone disclosures wherever required
- [x] Restrict fitness-app copy to weight-loss pages using the exact approved Everfit wording
- [x] Repair or remove every broken, placeholder, misleading, or outdated footer link and label
- [x] Add automated compliance and redirect regression coverage
- [x] Validate all affected routes, footer links, TypeScript, full tests, production build, and representative page rendering
- [x] Produce the required five-section deletion report and save a publishable checkpoint

## Colleague-Facing Compliance Change Report

- [x] Collect reliable pre-update and post-update screenshots for representative website pages
- [x] Write a concise shareable summary of removed content, rewritten sections, redirects, licensing corrections, disclosures, and preserved functionality
- [x] Add labeled before-and-after visuals and validation evidence to the report
- [x] Quality-check the report against checkpoint `bb04542e` and deliver the report with supporting images

## Florida Women’s Testosterone Disclosure Placement

- [x] Inventory every page using the Florida women’s testosterone disclosure and identify clipped or misplaced instances
- [x] Move each disclosure beside relevant treatment content without changing the mandated wording
- [x] Verify desktop and mobile spacing, readability, exact wording, tests, and production build
- [x] Save and deliver the corrected disclosure-placement checkpoint

## Comprehensive Compliance Before-and-After Verification Package

- [x] Map every material compliance edit to matched screenshot evidence or technical verification
- [x] Build an isolated pre-compliance environment without altering the live site or current project
- [x] Capture matched historical and current screenshots for the representative homepage, locations, HRT, weight-loss, legal, blog, city-template, and removed-route pages
- [x] Document repeated city-page changes with template-level file counts, disclosure coverage, and compliance scan evidence
- [x] Collect redirect, metadata, sitemap, hidden-content, disclosure, test, and preserved-system evidence
- [x] Write and quality-check a requirement-by-requirement verification report tied directly to `MMD_Website_Update_Instructions_2026-08-25.docx`
- [x] Write and quality-check a separate report containing only improvements completed beyond the supplied requirements
- [x] Deliver both reports, supporting images, and the updated documentation checkpoint

## Exact 12-Jurisdiction Correction from Supplied Instructions

- [x] Replace Nevada, Oregon, and West Virginia with Georgia, Illinois, and Michigan in every visible and hidden licensing reference
- [x] Verify the exact approved list on the homepage, landing pages, locations, Terms, metadata, structured data, social proof, and public indexes
- [x] Update compliance regression tests to enforce the supplied jurisdiction list and reject the incorrect substitutions
- [x] Re-run TypeScript, all tests, production build, source scans, and representative page verification
- [x] Recapture affected current screenshots and update both verification reports before delivery

## Georgia, Illinois, and Michigan State Hub Pages

- [x] Audit all Nevada, Oregon, and West Virginia patient-service references while preserving the physician’s legitimate West Virginia education credential
- [x] Remove Nevada, Oregon, and West Virginia location pages, routes, links, metadata, structured data, social proof, sitemap, and public-index references
- [x] Build compliant Georgia, Illinois, and Michigan state hub pages using the approved MedMethod location template and exact required disclosures
- [x] Register the three new state routes and update the locations directory, navigation, sitemap, crawler metadata, social proof, and public indexes
- [x] Add route and compliance regression coverage for removed and added state routes
- [x] Validate desktop and mobile rendering, links, TypeScript, all tests, production build, and state-reference scans
- [x] Update verification documentation and save a publishable checkpoint

## Homepage and New State-Hub Compliance/UX Audit

- [x] Review the approved compliance requirements and define the homepage/state-hub audit criteria
- [x] Audit the homepage for content flow, CTA hierarchy, disclosures, navigation, readability, and mobile usability
- [x] Audit the locations directory and Georgia, Illinois, and Michigan hubs for compliance, coherence, SEO, links, conversion flow, and responsive layout
- [x] Validate findings with source review, route checks, browser screenshots, and automated scans without changing website content
- [x] Prepare a prioritized no-change audit report with recommended fixes for user approval

## Minimal Homepage Compliance Copy Corrections

- [x] Qualify the final homepage CTA so a prescription is described only as clinically appropriate rather than guaranteed
- [x] Replace quantified result timelines and broad benefit-versus-risk language in the homepage FAQ with neutral patient-specific wording
- [x] Confirm no state-page, layout, pricing, payment, booking, tracking, or integration changes are introduced
- [x] Run focused compliance checks, TypeScript, tests, production build, and homepage visual verification
- [x] Save and deliver the minimal homepage copy-only checkpoint

## Shipping Policy Page and Footer Link

- [x] Create a dedicated Shipping Policy page using the exact substantive content supplied in `Med_Method_Direct_Shipping_Policy1.pdf`
- [x] Register the public Shipping Policy route with appropriate page metadata and existing legal-page styling
- [x] Add a Shipping Policy link to the footer Legal & Compliance section without changing the footer design
- [x] Add regression coverage for the route, policy content, and footer link
- [x] Validate TypeScript, tests, production build, route response, footer navigation, and desktop/mobile rendering
- [x] Save and deliver the Shipping Policy update checkpoint

## Sitewide Licensing Count Wording

- [x] Find every customer-facing “12 jurisdictions” licensing-count reference
- [x] Replace the approved count wording with “12 states” while preserving the exact location list
- [x] Update regression coverage to enforce the new customer-facing wording
- [x] Validate affected pages, TypeScript, tests, production build, and responsive rendering
- [x] Save and deliver the sitewide licensing-count wording checkpoint

## Homepage Preview API Query Pattern Error

- [x] Reproduce the homepage `/?from_webdev=1` API query error from browser, network, and server logs
- [x] Trace “The string did not match the expected pattern” to the exact request, URL, or input source
- [x] Apply the smallest safe repair without changing unrelated homepage or payment behavior
- [x] Add focused regression coverage for the confirmed failure mode
- [x] Validate homepage runtime, affected API calls, TypeScript, tests, production build, and browser logs
- [x] Save and deliver the homepage API query repair checkpoint

## Homepage Medication Options Simplification

- [x] Simplify only the homepage medication-options introduction and two treatment cards
- [x] Remove repeated pricing, fulfillment, shipping, and generalized patient-protocol clutter from that homepage section
- [x] Use “FDA-approved alternatives” rather than prohibited brand-comparison terminology
- [x] Preserve the exact required compounded-medication disclosure without changing a word
- [x] Confirm no other page, pricing flow, booking flow, payment flow, or integration is modified
- [x] Add focused regression coverage and validate TypeScript, tests, production build, and desktop/mobile rendering
- [x] Save and present the homepage-only revision for user approval before applying it elsewhere

## Homepage Intake Other Option

- [x] Add one sixth homepage intake option labeled “Other” with no follow-up field
- [x] Preserve the existing five approved service choices and balanced two-column layout
- [x] Confirm “Other” is included in the existing `services_selected` GHL webhook value
- [x] Confirm no other modal step, question, payment, booking, or external integration changes
- [x] Add focused regression coverage and validate TypeScript, tests, production build, and desktop/mobile modal rendering
- [x] Save and deliver the homepage intake update

## Homepage Intake Live-Event Attribution Option

- [x] Add “Live event or webinar” between “Dr. Al-Deek’s book” and “Podcast” in the homepage intake attribution list
- [x] Preserve the existing optional attribution step, Skip action, Other behavior, and GHL payload mapping
- [x] Confirm no service-choice, question, payment, booking, or webhook endpoint changes
- [x] Interactively confirm the unchanged intake sequence advances normally without any new required field
- [x] Add focused regression coverage and validate TypeScript, tests, production build, and responsive rendering
- [x] Save and deliver the homepage attribution update

## Footer Services Column Removal

- [x] Remove the complete Services column and its five service links from every active website footer variant
- [x] Rebalance the remaining footer columns without changing their content or destinations
- [x] Confirm the removed service links remain available only where intentionally used outside the footer
- [x] Add focused regression coverage and validate TypeScript, tests, production build, footer links, and desktop/mobile rendering
- [x] Save and deliver the footer-only update

## Homepage LECTURE50 Referral Credit

- [x] Add a homepage-only Referral Code field to checkout with Apply Code feedback and no effect on shared landing-page checkout flows
- [x] Validate LECTURE50 securely on the server and apply a $50 consultation credit while preserving the $50 deposit
- [x] Reduce only the appointment-day balance from $149 to $99 for valid LECTURE50 payments; retain $149 for standard payments
- [x] Persist referral code, credit amount, total visit price, deposit, and remaining balance with each applicable payment
- [x] Apply the correct deferred charge for both Stripe and PayPal payment paths and prevent client-side amount tampering
- [x] Include referral-credit details in Stripe/PayPal metadata and the current GHL lead/payment payloads
- [x] Preserve standard checkout, payment, booking, scheduling, affiliate, WL2, and admin behavior
- [x] Add focused regression coverage and validate database migration, TypeScript, all tests, production build, payment APIs, and desktop/mobile checkout rendering
- [x] Save and deliver the homepage referral-credit checkout checkpoint
- [x] Confirm the homepage and intake modal render normally in preview; avoid creating a disposable live PayPal order during visual validation because the active provider is currently live
- [x] Confirm the refreshed homepage mounts the updated consultation modal normally without browser-console or network errors
- [x] Confirm the open homepage modal owns the isolated referral-pricing state before payment-provider rendering
- [x] Verify the desktop checkout shows the homepage-only Referral Code field above standard $199/$50/$149 pricing without creating a live PayPal order during inspection
- [x] Verify LECTURE50 updates the desktop checkout to a $149 total, $50 deposit, $99 later balance, and visible $50 referral credit without creating a live PayPal order or charge
- [x] Confirm the applied desktop checkout has no horizontal overflow and that browser-only interception prevented live PayPal and referral API writes during visual inspection
- [x] Verify the applied LECTURE50 checkout remains readable and unclipped at a simulated 375-pixel mobile width
- [x] Restore the browser’s original fetch behavior and remove all temporary validation-only styling after checkout inspection

## Retired Menopause Book Page Discovery Cleanup

- [x] Remove `/the-menopause-weight-loss-trap` from the active sitemap so search engines are no longer told it is an indexable page
- [x] Remove the obsolete `/book` client shortcut that points to the retired internal URL
- [x] Replace the remaining internal BookTeaser link with the existing external Barnes & Noble destination
- [x] Preserve the server-side HTTP 301 redirect from `/the-menopause-weight-loss-trap` to `/`
- [x] Add regression coverage for sitemap exclusion, route removal, external book linking, and redirect preservation
- [x] Validate TypeScript, all tests, production build, sitemap XML, live-style HTTP behavior, and absence of active internal discovery references
- [x] Save and deliver the retired-page discovery cleanup checkpoint
- [x] Defer Google Search Console sitemap resubmission at the user’s request; the live sitemap cleanup is already published and verified

## Auditor Follow-Up: Blog and Location FAQ Language

- [x] Locate the complete affected sentence or paragraph containing “improved body composition” and “protecting and building muscle mass” in the menopause weight-gain blog
- [x] Remove the full affected blog sentence or paragraph rather than relying on a disclaimer
- [x] Locate every shared and page-level occurrence of the hormonal weight gain, low energy, low libido, and hormonal imbalance FAQ language
- [x] Remove the full affected location FAQ language from all 84 remaining page-level duplicates
- [x] Add regression coverage that prohibits the auditor-flagged phrases in the blog and location-page sources
- [x] Validate TypeScript, all 157 tests, production build, source-wide phrase scans, affected blog rendering, and representative location pages
- [x] Save and deliver the auditor-requested compliance-removal checkpoint

## Website Loading-Speed and Mobile-Usability Audit

- [x] Audit six representative live journeys only: homepage, locations directory, Georgia state hub, Alexandria city page, menopause weight-gain blog, and `/lp/WL2`
- [x] Inspect the shared state-hub and city-page templates once rather than loading every individual location URL
- [x] Measure response timing, page weight, Core Web Vitals indicators, render-blocking work, image loading, and third-party impact
- [x] Check desktop and 375-pixel mobile rendering for overflow, clipping, readability, tap targets, navigation, and layout stability
- [x] Inspect fresh browser, network, and server logs for runtime or API errors during representative page loads
- [x] Classify findings by high, medium, and low priority without changing website code
- [x] Deliver a concise no-change audit with only clearly justified optimization recommendations

## Additional LegitScript Auditor Remediation

- [x] Remove the flagged visceral-fat, insulin-sensitivity, root-cause, and compounded semaglutide/tirzepatide benefit claims from the menopause weight-gain article
- [x] Remove the flagged days-to-weeks, transformative, hormone-optimization, and combined hormone/GLP-1 benefit claims from the food-noise article
- [x] Remove Virtual Urgent Care from every homepage service reference, including hidden metadata or structured content
- [x] Neutralize the homepage phrases “come out of it stronger,” “fix what’s actually happening inside,” and “feel like yourself again” without redesigning the page
- [x] Review the supplied homepage title and description; retain them because they identify approved services and do not contain the auditor-flagged outcome claims
- [x] Unpublish the incomplete hormone-therapy weight/sleep/metabolism article from its route, source, blog registry, links, sitemap, and public discovery while preserving a permanent redirect to `/blog`
- [x] Add focused regression coverage for all newly prohibited claims, removed service references, metadata, and retired article discovery
- [x] Validate TypeScript, all 159 tests, production build, source scans, route behavior, and desktop/mobile rendering of affected public pages
- [x] Save and deliver the auditor-requested compliance update

## Thank-You Remaining-Balance Notice

- [x] Change only `/thank-you` to say “Your remaining balance will be charged on the day of your appointment. No surprises.”
- [x] Remove the displayed dollar amount from that notice because the remaining balance may vary
- [x] Preserve `/thank-you2`, checkout totals, LECTURE50 credit logic, deferred-charge amounts, payment scheduling, and webhook behavior
- [x] Add focused regression coverage and validate TypeScript, all 161 tests, production build, and desktop/mobile `/thank-you` rendering
- [x] Save and deliver the `/thank-you` wording-only checkpoint

## Live Webinar Hero-Only Landing Page

- [x] Create a new public route at `/live-webinar`
- [x] Build only the hero section; do not add section two, footer expansion, registration workflow, database fields, or webhook behavior
- [x] Use the approved headline: “Women are taking the TIME to learn about Perimenopause & Menopause. Are You?”
- [x] Include Dr. Jumana Al-Deek’s physician authority line and authorship of *The Menopause Weight Loss Trap*
- [x] Add a polished speaking-event video placeholder that can be replaced after the final video is uploaded
- [x] Include a clear Reserve My Seat CTA placeholder without inventing event date, time, capacity, or registration behavior
- [x] Add appropriate page title, description, canonical URL, and educational-event disclaimer
- [x] Add focused route/content regression coverage and validate TypeScript, all 165 tests, production build, and desktop/mobile rendering
- [x] Save and present the hero-only page for review before building any additional section

## Live Webinar Masterclass-Style Hero Revision

- [x] Replace the soft split-page composition with one bold, unified masterclass-style hero panel
- [x] Position the speaking-event video placeholder on the left where the reference presenter appears
- [x] Overlay the approved “Women are taking the TIME…” message on the left video placeholder
- [x] Place the webinar title, concise supporting copy, Dr. Al-Deek authority details, and Reserve My Seat CTA on the right
- [x] Keep the page hero-only with no form, date, countdown, media logos, false scarcity, footer expansion, or section two
- [x] Preserve noindex review status, canonical metadata, educational disclaimer, and placeholder-only CTA behavior
- [x] Update focused regression coverage and validate TypeScript, all 165 tests, production build, HTTP 200, and desktop/mobile rendering
- [x] Save and present the revised hero for approval before adding any additional page section

## Live Webinar Supplied-Mockup Recreation

- [x] Rebuild `/live-webinar` to closely match the supplied light cream editorial mockup rather than the dark masterclass concept
- [x] Preserve the mockup’s headline hierarchy, complete symptom list, conversation banner, event-details row, CTA, trust row, video area, and physician authority card
- [x] Use clearly labeled placeholders for the speaking-event video, Dr. Al-Deek photo, book image, date, and time
- [x] Keep the supplied draft wording unchanged for visual review, including Low Energy and Low Libido, until the user separately approves compliance copy revisions
- [x] Keep the page hero-only, registration inactive, and noindex with no database, webhook, payment, countdown, or additional section
- [x] Update focused regression coverage and validate TypeScript, all 165 tests, production build, HTTP 200, and desktop/mobile visual fidelity
- [x] Save and present the mockup-matched draft for user review before replacing placeholders or changing copy

## Live Webinar Balanced Conversion Hero

- [x] Keep “WOMEN ARE” on one desktop line and reduce headline scale enough to improve visual balance
- [x] Arrange the upper row as headline/symptoms beside the speaking-event video placeholder
- [x] Arrange the lower row as the physician authority card beside the event details, CTA, and one concise trust line
- [x] Move the primary CTA higher so it appears within the initial desktop viewport on standard laptop screens
- [x] Remove repeated Free and Live Online trust labels while retaining the event details and Live Q&A message
- [x] Preserve all current draft wording and placeholders, inactive registration, noindex metadata, educational disclaimer, and hero-only scope
- [x] Update focused regression coverage and validate TypeScript, all 166 tests, production build, HTTP 200, and desktop/mobile hierarchy
- [x] Save and present the balanced hero for conversion review before replacing assets or adding section two

## Live Webinar Video Integration

- [x] Inspect the supplied speaking-event video: 85.8 seconds, 1080×1080 H.264/AAC MOV, 135 MB original; prepare an 8.2 MB 720×720 H.264/AAC MP4 for browser delivery
- [x] Note that the supplied video contains the embedded phrase “Feel Like Yourself Again”; keep the webinar page noindex and flag this for compliance review before public launch
- [x] Copy the source video outside the project and upload the web-ready MP4 and poster to permanent project storage
- [x] Replace only the `/live-webinar` video placeholder with a responsive, accessible player
- [x] Keep playback user-initiated with native controls, plays-inline behavior, metadata preloading, and no autoplay with sound
- [x] Supersede the initial user-initiated setting with reliable muted autoplay while retaining inline playback, visible controls, and user-controlled sound; subsequently superseded by the user’s audible-autoplay request
- [x] Replace muted autoplay with an immediate sound-on autoplay attempt while retaining visible controls and a clear play fallback when the browser blocks audible autoplay; subsequently refined to visibility-based playback
- [x] Attempt sound-on playback when the video is substantially visible, pause when it leaves view, resume when it returns, and retain the Play Video With Sound fallback when browser policy blocks autoplay
- [x] Preserve the balanced hero, all current copy, photo/book/date/time placeholders, inactive registration, noindex metadata, and hero-only scope
- [x] Verify the square video and controls remain centered, readable, and unclipped in both desktop and 375-pixel mobile layouts
- [x] Verify the browser-policy Play Video With Sound fallback is prominent, readable, and comfortably tappable on desktop and mobile
- [x] Update focused regression coverage and validate TypeScript, all 166 tests, production build, byte-range video delivery, HTTP 200, and desktop/mobile playback layout
- [x] Verify sound-on playback while substantially visible, pause after scrolling out of view, and audible resume after returning to view in a controlled Chromium behavior test
- [x] Save and deliver the webinar video integration checkpoint

## Live Webinar Book-Cover Integration

- [x] Inspect the supplied 550×724 PNG book-cover image without altering or regenerating the artwork
- [x] Copy the source image outside the project, verify an identical SHA-256 checksum, and upload the unchanged 725,822-byte PNG to permanent project storage
- [x] Replace only the Book Image Placeholder on `/live-webinar` with the supplied cover, descriptive alt text, lazy loading, and asynchronous decoding
- [x] Preserve the authority-card layout, video behavior, doctor-photo/date/time placeholders, inactive registration, noindex metadata, and hero-only scope
- [x] Update focused regression coverage and validate TypeScript, all 166 tests across 33 files, production build, permanent 725,822-byte PNG delivery with matching checksum, HTTP 200, clean runtime logs, and desktop/mobile rendering
- [x] Save and deliver the webinar book-cover integration checkpoint

## Live Webinar Book-Cover Size and Frame Refinement

- [x] Enlarge the existing supplied book cover in the physician authority card
- [x] Remove the surrounding white card, border, padding, and frame while preserving the cover artwork itself
- [x] Preserve all other webinar content, hierarchy, video behavior, remaining placeholders, inactive registration, noindex metadata, and hero-only scope
- [x] Run focused coverage, TypeScript, and desktop/mobile rendering checks; the interim opaque-cover crop was superseded by the user-supplied transparent version before full validation
- [x] Do not checkpoint the interim opaque-cover crop; replace it with the user-supplied transparent artwork in the next refinement

## Live Webinar Transparent Book-Cover Refinement

- [x] Preserve the newly supplied 1060×1484 transparent 1,967,503-byte RGBA PNG unchanged outside the project, verify its matching SHA-256 checksum, and upload it to permanent project storage
- [x] Replace the current opaque book asset with the new transparent version while keeping the larger frameless presentation
- [x] Preserve all other webinar content, hierarchy, video behavior, remaining placeholders, inactive registration, noindex metadata, and hero-only scope
- [x] Update focused regression coverage and validate TypeScript, all 166 tests across 33 files, production build, permanent 1,967,503-byte PNG delivery with matching SHA-256 checksum, HTTP 200, clean runtime logs, and desktop/mobile rendering
- [x] Save and deliver the transparent book-cover checkpoint

## Live Webinar Video and Symptom Hierarchy Revision

- [x] Raise the webinar video within the upper hero composition so it aligns more closely with the headline
- [x] Move the complete existing symptom prompt and list beneath the headline-and-video row without changing its wording
- [x] Preserve CTA visibility, video playback behavior and fallback, authority card, transparent book cover, remaining placeholders, inactive registration, noindex metadata, and hero-only scope
- [x] Update focused regression coverage and validate TypeScript, all 166 tests across 33 files, production build, HTTP 200, clean runtime logs, desktop/mobile order, and the unchanged visibility-based video playback behavior and fallback
- [x] Save and deliver the approved webinar hierarchy checkpoint

## Live Webinar Video-Only Replacement

- [x] Inspect and archive the newly supplied 141,027,877-byte, 85.9-second, 1080×1080 H.264/AAC MOV unchanged outside the project with matching SHA-256 checksum
- [x] Prepare a 7,483,620-byte 720×720 H.264/AAC web MP4 and 720×720 poster, upload both to permanent project storage, and retain the unchanged original outside the project
- [x] Replace only the current `/live-webinar` video and poster asset references
- [x] Preserve the current layout, copy, video controls, sound-on autoplay attempt, 60% visibility pause/resume behavior, sound fallback, placeholders, inactive registration, noindex metadata, and hero-only scope
- [x] Update focused regression coverage and validate TypeScript, all 166 tests across 33 files, production build, exact permanent media delivery with byte ranges, HTTP 200, clean runtime logs, desktop/mobile rendering, and the unchanged 60%-visibility playback and sound-fallback logic
- [x] Save and deliver the webinar video-only replacement checkpoint

## Live Webinar Headshot-Only Replacement

- [x] Inspect and archive the newly supplied 1254×1254 RGB PNG headshot unchanged outside the project; verify its 1,866,276-byte size and matching SHA-256 checksum
- [x] Upload the unchanged supplied headshot to permanent project storage
- [x] Replace only the `Dr. Photo Placeholder` on `/live-webinar` with the supplied headshot and descriptive alternative text
- [x] Preserve the current layout, copy, video and autoplay behavior, symptom band, transparent book cover, event placeholders, inactive registration, noindex metadata, and hero-only scope
- [x] Update focused regression coverage and validate TypeScript, all 166 tests across 33 files, production build, exact permanent 1,866,276-byte image delivery with matching SHA-256 checksum, HTTP 200, clean runtime logs, and desktop/mobile rendering
- [x] Save and deliver the webinar headshot-only replacement checkpoint

## Live Webinar Zoom RSVP Banner

- [x] Add a visually distinct full-width banner above the existing `/live-webinar` hero content
- [x] Use only the approved banner copy: `LIVE ON ZOOM` and `RSVP NOW — SAVE YOUR FREE SPOT`
- [x] Make the live Zoom format and RSVP action immediately clear on desktop and mobile without unverified scarcity language
- [x] Preserve all existing hero copy, replacement video and autoplay behavior, symptom band, headshot, transparent book cover, event placeholders, inactive registration, noindex metadata, disclaimer, and hero-only scope
- [x] Update focused regression coverage and validate TypeScript, all 166 tests across 33 files, production build, HTTP 200, clean runtime logs, and desktop/mobile banner hierarchy and rendering
- [x] Save and deliver the standalone Zoom RSVP banner checkpoint

## Live Webinar Mobile Zoom RSVP Banner Refinement

- [x] Restyle only the mobile banner to use the supplied stacked hierarchy: `LIVE ON ZOOM`, `RSVP NOW`, divider, and `SAVE YOUR FREE SPOT!`
- [x] Emphasize `LIVE` and `FREE SPOT!` with the brand-pink accent against a deep-purple mobile banner
- [x] Preserve the current compact horizontal desktop banner at the `sm` breakpoint and above
- [x] Preserve all other webinar copy, media, autoplay behavior, symptom band, authority card, event placeholders, inactive registration, noindex metadata, disclaimer, and hero-only scope
- [x] Update focused regression coverage and validate TypeScript, all 166 tests across 33 files, production build, HTTP 200, clean runtime logs, reference-inspired 375px mobile rendering, and preserved desktop presentation
- [x] Save and deliver the mobile Zoom RSVP banner refinement checkpoint

## Live Webinar Desktop Authorship Alignment Repair

- [x] Keep `Author of` and *The Menopause Weight Loss Trap* in one continuous credential text flow and prevent the `Author of` label from splitting on desktop
- [x] Preserve the exact authorship wording and existing mobile authority-card presentation
- [x] Preserve all other webinar layout, banner, copy, media, autoplay behavior, symptom band, headshot, book cover, event placeholders, inactive registration, noindex metadata, disclaimer, and hero-only scope
- [x] Update focused regression coverage and validate TypeScript, all 166 tests across 33 files, production build, HTTP 200, clean runtime logs, corrected desktop text flow, and preserved mobile authority-card rendering
- [x] Save and deliver the desktop authorship-alignment repair checkpoint

## Live Webinar Mobile Inline-Playback Repair

- [x] Prevent the webinar video from opening the device’s native full-screen player when started on supported mobile browsers
- [x] Keep playback embedded inside the `/live-webinar` video frame with standard and WebKit inline-playback attributes plus native full-screen, picture-in-picture, and remote-playback suppression
- [x] Preserve native controls, the sound-on autoplay attempt, 60% visibility pause/resume behavior, blocked-autoplay fallback, video/poster assets, layout, and all page content
- [x] Add focused regression coverage and validate TypeScript, all 166 tests across 33 files, production build, compiled standard/WebKit inline safeguards, HTTP 200, clean runtime logs, embedded 375px rendering, and unchanged desktop layout
- [x] Save and deliver the mobile inline-playback repair checkpoint

## Live Webinar Educational Content and RSVP Section

- [x] Add a polished second section beneath the current hero using the supplied “Understand What’s Really Happening to Your Body After 35” introduction
- [x] Include the supplied six-item `What You’ll Learn` list without omitting or silently rewriting any user-provided point
- [x] Add the supplied informed-care message, live Q&A invitation, `FREE LIVE WEBINAR • LIMITED TO THE FIRST 100 RSVPs` line, and `Reserve Your Free Spot` CTA
- [x] Keep the new CTA inactive with the existing coming-soon feedback until registration is separately approved
- [x] Preserve the hero, Zoom banner, inline video and autoplay behavior, symptom band, headshot, book cover, event placeholders, noindex metadata, and educational disclaimer
- [x] Update focused regression coverage for exact content, all six learning outcomes, second-section scope, inactive registration, and preserved review safeguards
- [x] Validate TypeScript, all 167 tests across 33 files, production build, HTTP 200, clean runtime logs, and final desktop/mobile rendering including the required testosterone disclosure
- [x] Save and deliver the webinar educational-content section checkpoint

## Live Webinar As Seen In Social Proof

- [x] Preserve and use the supplied NTD and Yahoo Health files; retrieve clean logo assets for Flow Space, SingleCare, Scary Mommy, and Daily Mail because their repeated `imgo.jpg` uploads overwrote one another
- [x] Prepare and upload deployment-safe permanent logo assets outside the project directory without fabricating, redesigning, recoloring, or adding outlets
- [x] Add a compact static `As Seen In` section between the current hero and the educational section
- [x] Use one balanced desktop logo row and a readable mobile grid with accurate alternative text and no implied endorsement language
- [x] Preserve every existing webinar section, copy, media, autoplay and inline-playback behavior, inactive registration, noindex metadata, disclosures, and review safeguards
- [x] Add focused regression coverage and validate all six permanent logo assets, TypeScript, all 168 tests across 33 files, production build, HTTP 200, fresh browser/network logs, and final desktop/mobile rendering
- [x] Save and deliver the webinar As Seen In checkpoint

## Live Webinar Slim As Seen In Strip Refinement

- [x] Replace the individual white logo cards with one slim full-width purple media strip matching the supplied reference direction
- [x] Present all six existing outlet logos directly in a consistent monochrome light treatment without changing outlet names or adding new brands
- [x] Keep one compact logo row on desktop and a proportionate wrapped mobile treatment without horizontal overflow
- [x] Preserve the section’s position between the hero and educational content plus every other webinar element and behavior
- [x] Update focused regression coverage and validate TypeScript, all 168 tests across 33 files, production build, all six permanent monochrome assets, HTTP 200, clean runtime logs, the slim one-row desktop strip, and compact two-row mobile treatment
- [x] Save and deliver the slim As Seen In strip checkpoint

## Live Webinar Featured In Heading Refinement

- [x] Replace only the social-proof heading copy from `As Seen In` to `Featured In`
- [x] Make the heading larger, bolder, solid white, and easy to read on desktop and mobile while keeping the strip compact
- [x] Preserve the purple strip, all six monochrome outlet logos, section placement, and every other webinar element and behavior
- [x] Update focused regression coverage and validate TypeScript, all 168 tests across 33 files, production build, HTTP 200, clean current runtime logs, clear Featured In heading, and preserved desktop/mobile logo strip
- [x] Save and deliver the Featured In heading refinement checkpoint

## Live Webinar 2 Lean Reference Variation

- [x] Create a new review-only route at `/live-webinar2` without changing `/live-webinar`
- [x] Match the supplied lean reference structure with a slim brand bar, centered webinar promise, concise supporting line, dominant RSVP action, event row, and compact video/learning-content split
- [x] Reuse the current approved webinar video, poster, learning content, physician identity, and six monochrome Featured In logos without duplicating media files
- [x] Add a clearly labeled non-running countdown placeholder that displays neutral placeholder values and does not imply a real deadline until the event date is provided
- [x] Keep all RSVP actions inactive with coming-soon feedback, and retain `noindex, nofollow`, educational disclaimer, required testosterone disclosure, and review-only status
- [x] Place the compact Featured In strip at the bottom of `/live-webinar2`
- [x] Register the new route and add focused regression coverage for route isolation, lean structure, placeholder countdown, inactive registration, reused assets, and review safeguards
- [x] Validate TypeScript, all 174 tests across 34 files, production build, `/live-webinar2` and unchanged `/live-webinar` HTTP 200 responses, compiled inline-video safeguards, clean current runtime logs, final desktop/mobile rendering, placeholder countdown, disclosures, and bottom Featured In strip
- [x] Save and deliver the `/live-webinar2` variation checkpoint

## Live Webinar 2 Compact Disclosure Footnote

- [x] Remove only the large Medication Disclosures card from `/live-webinar2`
- [x] Place the exact required testosterone disclosure beneath the Featured In logos as a visually minimal but readable legal footnote
- [x] Preserve the exact mandated wording with 9px mobile and 10px larger-screen text, 80% white contrast, and readable line height
- [x] Preserve `/live-webinar`, the `/live-webinar2` layout and content, countdown placeholder, inactive RSVP actions, video behavior, logos, noindex metadata, and all other safeguards
- [x] Update focused regression coverage and validate compliance tests, TypeScript, all 174 tests across 34 files, production build, `/live-webinar2` and unchanged `/live-webinar` HTTP 200 responses, clean current logs, and desktop/mobile rendering of the compact readable footnote beneath Featured In
- [x] Save and deliver the compact disclosure-footnote checkpoint

## Live Webinar 2 Disclosure Separation

- [x] Move the exact testosterone disclosure completely outside and below the purple Featured In footer
- [x] Present the disclosure on a separate neutral background so it cannot be interpreted as part of the media-feature section
- [x] Preserve the exact mandated wording and compact readable 9px mobile/10px larger-screen typography
- [x] Preserve `/live-webinar`, every other `/live-webinar2` element and behavior, inactive RSVP actions, noindex metadata, and all review safeguards
- [x] Update focused regression coverage and validate compliance tests, TypeScript, all 174 tests across 34 files, production build, `/live-webinar2` and unchanged `/live-webinar` HTTP 200 responses, zero current browser or first-party network errors, no new server errors, and desktop/mobile rendering of the compact neutral footnote outside Featured In
- [x] Save and deliver the separated disclosure-footnote checkpoint

## Live Webinar 2 Top-Header Removal

- [x] Remove only the dark MedMethod / Live Education header from the top of `/live-webinar2`
- [x] Rebalance the opening white-space so the Free Live Webinar hero begins cleanly at the top of the card
- [x] Preserve `/live-webinar`, all `/live-webinar2` copy, countdown placeholder, inactive RSVP actions, inline video behavior, Featured In section, separated disclosure, noindex metadata, and review safeguards
- [x] Update focused regression coverage and validate TypeScript, all 174 tests across 34 files, production build, `/live-webinar2` and unchanged `/live-webinar` HTTP 200 responses, zero current browser, first-party network, or new server errors, and desktop/mobile rendering with the hero beginning cleanly after header removal
- [x] Save and deliver the `/live-webinar2` top-header removal checkpoint

## Live Webinar 2 Upper-Page Balance Refinement

- [x] Recompose the desktop headline into two intentional balanced lines while preserving its exact wording and natural mobile wrapping
- [x] Tighten only the upper hero’s vertical spacing between the webinar label, headline, supporting copy, CTA, and event row
- [x] Visually unify the Live on Zoom date block and placeholder countdown as one centered event-details composition
- [x] Preserve `/live-webinar`, all `/live-webinar2` wording, video and autoplay behavior, countdown placeholder status, inactive RSVP actions, learning content, Featured In section, separated disclosure, noindex metadata, and safeguards
- [x] Update focused regression coverage and validate TypeScript, all 174 tests across 34 files, production build, `/live-webinar2` and unchanged `/live-webinar` HTTP 200 responses, zero current browser, first-party network, or new server errors, and desktop/mobile rendering with balanced headline wrapping, tighter upper spacing, and a unified event row
- [x] Save and deliver the `/live-webinar2` upper-page balance checkpoint

## Live Webinar 2 Revision-Prompt Implementation

- [x] Change every visible age reference on `/live-webinar2` from 35 to 40 and add the exact author byline with the book title italicized
- [x] Add the existing MedMethod Direct logo, a non-underlined uppercase webinar label, and the line `Live and free — for women in Florida.` above the fold
- [x] Add an inline First Name and Email form as a clearly inactive review element, plus recording and Privacy Policy copy, without any webhook or data submission
- [x] Create one editable webinar-event configuration for the date display and future countdown, retain visible bracketed event tokens, and keep the timer non-running until real details are provided
- [x] Move the compact Featured In strip directly below the first CTA/form area and preserve all six existing monochrome logos
- [x] Add a presenter block using the existing headshot and book cover, a visible `[CREDENTIALS — BOARD CERTIFICATION, SPECIALTY, YEARS IN PRACTICE]` token, and the exact author identification
- [x] Reduce What You’ll Learn from six points to the four supplied points in the exact requested order
- [x] Add a visible `Watch: [VIDEO LENGTH]` label, preserve a minimum 44px play target and the current inline autoplay/pause safeguards
- [x] Make every CTA read `Reserve My Free Spot`, keep every action consistently focused on the inactive top form, and add a final CTA above the disclaimers
- [x] Preserve `noindex, nofollow`, the exact educational and testosterone disclosures, `/live-webinar`, all existing media assets, and the review-only status
- [x] Document remaining bracketed tokens in source (`[DAY]`, `[MONTH]`, `[DATE]`, `[TIME]`, `[TIMEZONE]`, `[DURATION]`, `[VIDEO LENGTH]`, and `[CREDENTIALS — BOARD CERTIFICATION, SPECIALTY, YEARS IN PRACTICE]`) and add focused regression coverage for the complete revision prompt
- [x] Validate 390px-first rendering, 1440px desktop layout, TypeScript, all 176 tests across 34 files, production build, `/live-webinar2` and unchanged `/live-webinar` HTTP 200 responses, compiled inactive-form and inline-video safeguards, zero current server or browser errors, only expected status-0 third-party Google tracking entries, and preserved page behavior
- [x] Save and deliver the revised `/live-webinar2` checkpoint

## Live Webinar 2 Second Revision Prompt — Nationwide Education

- [x] Rebuild the `/live-webinar2` hero into the requested 55/45 desktop text-and-video split and the specified mobile stacking order, using 16:9 video only on the smallest viewport to fit the logo-through-video sequence
- [x] Use the exact age-35+ webinar audience eyebrow, revised two-line hero promise, author subheadline, and nationwide educational availability treatment without implying clinical availability
- [x] Add the inactive two-field form, recording/privacy lines, date/time token line, and primary CTA in the requested hero order
- [x] Move the countdown into a slim full-width bar below the hero and drive date/time/timezone display from one editable configuration while retaining visible unfilled tokens
- [x] Move Featured In below the countdown bar, preserve the thin mobile-readable strip, and retain all six existing outlet logos
- [x] Add the compact presenter strip under the desktop video and the fuller presenter block beneath four revised learning bullets using existing real media plus visible credential tokens
- [x] Add the requested video-length label and retain the current autoplay and inline-playback behavior until the user revisits it
- [x] Preserve inactive registration, noindex review status, exact educational disclaimer, separate exact testosterone sentences, and replace only the outdated availability sentence with `[APPROVED AVAILABILITY DISCLAIMER]`
- [x] Keep `/live-webinar` unchanged and prevent new external links other than the existing Privacy Policy link
- [x] Document all bracketed tokens and their locations in `docs/Live_Webinar2_Remaining_Tokens.md` and add focused regression coverage for the complete second revision prompt
- [x] Validate 390px-first rendering, desktop layout, TypeScript, all 177 tests across 34 files, production build, `/live-webinar2` and unchanged `/live-webinar` HTTP 200 responses, compiled inactive-form, availability-token, and inline-video safeguards, zero current server/browser/first-party 5xx errors, and preserved current video behavior
- [x] Save and deliver the second `/live-webinar2` revision checkpoint

## Live Webinar 2 Countdown Placement Refinement

- [x] Move the existing dormant countdown bar above the `/live-webinar2` hero video while preserving the review-only state, responsive layout, inactive form, disclosures, Featured In placement, current video behavior, and unchanged `/live-webinar`
- [x] Update focused regression coverage and validate desktop/mobile rendering, route isolation, TypeScript, all 177 tests across 34 files, production build, both webinar HTTP 200 responses, and current runtime logs with no browser or first-party 5xx errors
- [x] Save and deliver the countdown-placement refinement checkpoint

## Live Webinar 2 Countdown Visual Refinement

- [x] Restyle the countdown above the `/live-webinar2` video as a simple modern panel matching the supplied reference: light surface, compact clock label, bold four-part dark clock, and restrained inactive-state note
- [x] Preserve the countdown’s existing inactive event configuration, readable mobile layout, video placement and behavior, inactive form, Featured In strip, disclosures, noindex review status, and unchanged `/live-webinar`
- [x] Update focused regression coverage and validate responsive rendering, TypeScript, all 178 tests across 34 files, production build, both webinar routes, and current runtime logs with no browser or first-party 5xx errors
- [x] Save and deliver the refined countdown visual checkpoint

## Live Webinar 2 Opening Simplification

- [x] Remove the MedMethod logo from the `/live-webinar2` opening and tighten the top spacing so the webinar label becomes the first visual element
- [x] Preserve the primary headline and purple promise while tightening their mobile and desktop spacing and line-height
- [x] Replace the long opening doctor/book paragraph with `A free educational webinar with Dr. Jumana Al-Deek.` and retain the full author/book identification in the existing presenter section
- [x] Move the nationwide educational availability line out of the opening copy stack to a quieter position below the video/form area without implying nationwide clinical availability
- [x] Preserve the countdown above the video, inactive form and event tokens, current video behavior, Featured In strip, disclosures, noindex review status, and unchanged `/live-webinar`
- [x] Update focused regression coverage and validate responsive hierarchy, TypeScript, all 179 tests across 34 files, production build, both webinar routes returning HTTP 200, and current runtime logs with no browser or first-party 5xx errors
- [x] Save and deliver the simplified opening checkpoint

## Live Webinar 2 Four-Box Countdown Simplification

- [x] Keep only the four dark countdown value boxes and their Days, Hours, Minutes, and Seconds labels above the `/live-webinar2` video
- [x] Remove the countdown panel background, border, clock icon, Event Countdown label, timezone text, divider, and inactive activation note
- [x] Preserve the existing dormant timing configuration, countdown values, placement above the video, responsive layout, inactive form, video behavior, Featured In strip, disclosures, noindex review status, and unchanged `/live-webinar`
- [x] Update focused regression coverage and validate responsive rendering, TypeScript, all 179 tests across 34 files, production build, both webinar routes returning HTTP 200, and current runtime logs with no browser or first-party 5xx errors
- [x] Save and deliver the four-box countdown checkpoint

## Live Webinar 2 Centered Reference-Inspired Redesign

- [x] Replace the `/live-webinar2` 55/45 desktop split with a focused single centered conversion column inspired by the supplied reference without copying its black-and-gold commercial style
- [x] Add a rounded top banner reading `LIVE ON ZOOM · FREE EDUCATIONAL WEBINAR` so the event format is immediately clear on desktop and mobile
- [x] Center the existing age-35+ label, approved headline, purple promise, and short Dr. Al-Deek educational introduction with a stronger compact hierarchy
- [x] Place a wider responsive webinar video directly below the centered message and retain the current inline, visibility-based playback safeguards and video-length token
- [x] Place one prominent `Reserve My Free Spot` CTA immediately below the video, followed by the four-box countdown and the visual-only First Name/Email form with existing event, recording, privacy, and nationwide educational details
- [x] Retain the presenter treatments, four learning outcomes, Featured In strip, exact disclosures, all unresolved factual tokens, noindex review status, and unchanged `/live-webinar`
- [x] Update focused regression coverage and validate mobile/desktop hierarchy, CTA focus behavior, video safeguards, TypeScript, all 179 tests across 34 files, production build, both webinar routes returning HTTP 200, and current runtime logs with no browser or first-party 5xx errors
- [x] Save and deliver the centered redesign checkpoint

## Live Webinar 2 Failed Visual-Editor Paragraph Deletion Repair

- [x] Identify the current paragraph corresponding to the stale visual-editor target near the former line 188 as `Free Live Webinar · For Women 35+` and confirm it was still present
- [x] Remove only the intended paragraph from `/live-webinar2` without changing the centered Live-on-Zoom banner, headline, video, CTA, countdown, form, or lower sections
- [x] Update focused regression coverage and validate mobile/desktop rendering, TypeScript, all 179 tests across 34 files, production build, both webinar routes returning HTTP 200, and current runtime logs with no browser or first-party 5xx errors
- [x] Save and deliver the visual-edit repair checkpoint

## Live Webinar 2 Symptom-First Headline Update

- [x] Replace the current `/live-webinar2` headline with `Women 35+: Struggling With Weight Gain, Poor Sleep, Hot Flashes or Mood Swings?`
- [x] Add `Understand Perimenopause, Menopause, Hormone Therapy & Medical Weight Loss.` directly beneath the symptom-first headline
- [x] Position `A free educational webinar with Dr. Jumana Al-Deek.` after the new topic line and preserve the centered conversion hierarchy
- [x] Preserve the Live-on-Zoom banner, video and playback behavior, CTA, countdown, inactive form, lower sections, exact disclosures, noindex review status, and unchanged `/live-webinar`
- [x] Update focused regression coverage and validate responsive hierarchy, TypeScript, all 179 tests across 34 files, production build, both webinar routes returning HTTP 200, and current runtime logs with no browser or first-party 5xx errors
- [x] Save and deliver the symptom-first headline checkpoint

## Live Webinar 2 Supplied Pink-and-Plum Hero Design

- [x] Restyle only the `/live-webinar2` upper section to closely follow the supplied pink-and-plum reference while retaining the current approved copy
- [x] Rebuild the top banner as a rounded pink-to-plum gradient capsule with separate camera and education icon circles, a centered divider, and the exact Live on Zoom / Free Educational Webinar labels
- [x] Match the supplied centered hierarchy with a pink `Women 35+:` lead, dark symptom headline, pink topic line, short magenta divider, and the doctor introduction with Dr. Jumana Al-Deek emphasized
- [x] Add a restrained soft-pink decorative background treatment around the hero without introducing a new media asset or reducing text contrast
- [x] Restyle the existing webinar video with the supplied rounded white frame, compact gradient video-length pill, prominent gradient play control, and dark sound fallback while preserving the real video, poster, controls, inline playback, and visibility behavior
- [x] Preserve the primary CTA, four-box countdown, inactive form, all event and credential tokens, lower sections, Featured In strip, exact disclosures, noindex review status, and unchanged `/live-webinar`
- [x] Update focused regression coverage and validate desktop/mobile fidelity, accessibility, playback safeguards, CTA behavior, TypeScript, all 179 tests across 34 files, production build, both webinar routes returning HTTP 200, and current runtime logs with no browser or first-party 5xx errors
- [x] Save and deliver the supplied-design checkpoint

## Live Webinar 2 Authority and Event-Information Cleanup

- [x] Replace the plain hero doctor introduction with a compact authority block using the existing real headshot, Dr. Jumana Al-Deek’s name, and the supported line `Physician and author of The Menopause Weight Loss Trap`
- [x] Remove the redundant compact presenter row near the form while retaining the fuller presenter section and its unfilled detailed credential token lower on the page
- [x] Consolidate date, time, timezone, duration, and Live Q&A into one clean centered event-details strip using the existing unresolved factual tokens
- [x] Combine the recording and Privacy Policy statements into one quiet supporting line beneath the event strip
- [x] Simplify nationwide wording to `This free educational webinar is available nationwide.` and remove the `See states` toggle and `[STATE LIST]` display because the webinar itself is educational and nationwide
- [x] Preserve the supplied pink-and-plum hero design, real video and playback safeguards, CTA, four-box countdown, visual-only inactive form, fuller presenter section, Featured In strip, exact disclosures, noindex review status, and unchanged `/live-webinar`
- [x] Update remaining-token documentation and focused regression coverage, then validate desktop/mobile hierarchy, accessibility, TypeScript, all 179 tests across 34 files, production build, both webinar routes returning HTTP 200, and current runtime logs with no browser or first-party 5xx errors
- [x] Save and deliver the authority/event cleanup checkpoint

## Live Webinar 2 Women 35+ Punctuation Update

- [x] Verify the visual editor successfully changed the visible hero lead from `Women 35+:` to `Women 35+`
- [x] Synchronize the hero accessibility label and focused regression safeguards so the removed colon is consistent everywhere
- [x] Preserve all other `/live-webinar2` content, supplied design, functionality, review safeguards, and unchanged `/live-webinar`
- [x] Validate desktop/mobile rendering, TypeScript, 29 focused checks, all 179 tests across 34 files, production build, both webinar routes returning HTTP 200, and current runtime logs with no browser or first-party 5xx errors
- [x] Save and deliver the punctuation-update checkpoint

## Live Webinar 2 Immediate Masterclass Clarity

- [x] Change the right side of the top banner from `Free Educational Webinar` to `Free Live Masterclass`
- [x] Add a separate `For Women 35+` audience label immediately above the symptom headline and remove `Women 35+` from the headline itself
- [x] Keep the symptom headline and topic line otherwise unchanged, preserving the direct three-second audience/topic hierarchy
- [x] Add a new `Reserve Your Free Spot` CTA between the physician authority block and the video, wired to the existing inactive visual-only registration form behavior
- [x] Preserve the existing primary CTA below the video, countdown, form, event information, real video and playback safeguards, lower sections, exact disclosures, noindex review status, and unchanged `/live-webinar`
- [x] Update focused regression coverage and validate desktop/mobile hierarchy, CTA behavior, accessibility, TypeScript, 29 focused checks, all 179 tests across 34 files, production build, both webinar routes returning HTTP 200, and current runtime logs with no browser or first-party 5xx errors
- [x] Save and deliver the immediate-masterclass-clarity checkpoint

## Live Webinar 2 Educational Webinar Banner Copy

- [x] Replace `Free Live Masterclass` in the `/live-webinar2` top banner with `A Free Educational Webinar`; superseded before checkpoint by the user’s single-message banner clarification
- [x] Preserve `Live on Zoom`, the audience label, symptom headline, above-video CTA, and every other page element and safeguard; preservation of `Live on Zoom` was explicitly superseded before checkpoint
- [x] Update focused regression coverage and validate mobile rendering, TypeScript, 29 focused checks, all 179 tests across 34 files, and production build for the interim wording; final responsive/route/log validation moves to the superseding task below
- [x] Do not create an interim educational-webinar banner-copy checkpoint because the user refined the design before checkpointing

## Live Webinar 2 Single-Message Educational Banner

- [x] Replace the entire top banner contents with one large centered `A FREE EDUCATIONAL WEBINAR` message
- [x] Remove `Live on Zoom`, both banner icons, and the center divider from the top banner only
- [x] Preserve the audience label, symptom headline, physician authority, both CTAs, video, countdown, inactive form, lower sections, exact disclosures, noindex review status, and unchanged `/live-webinar`
- [x] Update focused regression coverage and validate mobile/desktop rendering, accessibility, TypeScript, 29 focused checks, all 179 tests across 34 files, production build, both webinar routes returning HTTP 200, and current runtime logs with no browser or first-party 5xx errors
- [x] Save and deliver the single-message educational-banner checkpoint

## Live Webinar 2 Authority Intro Empty-Paragraph Cleanup

- [x] Verify the visual editor successfully removed `A free educational webinar with` from the physician authority block
- [x] Remove the resulting empty paragraph element so the authority block contains no blank semantic or layout residue
- [x] Preserve Dr. Jumana Al-Deek’s name, physician/author line, headshot, surrounding hero hierarchy, all safeguards, and unchanged `/live-webinar`
- [x] Update focused regression coverage and validate mobile/desktop rendering, TypeScript, 29 focused checks, all 179 tests across 34 files, production build, both webinar routes returning HTTP 200, and current runtime logs with no browser or first-party 5xx errors
- [x] Save and deliver the authority-intro cleanup checkpoint

## Live Webinar 2 Confirmed Event Date and Top Countdown

- [x] Set the event configuration to Wednesday, September 23, 2026 at 7:00 PM Eastern Time using an explicit daylight-saving-aware ISO timestamp
- [x] Display `WEDNESDAY, SEPTEMBER 23 · 7:00 PM ET` directly beneath the `A FREE EDUCATIONAL WEBINAR` banner
- [x] Move and restyle the live four-part Days/Hours/Minutes/Seconds countdown as a compact ticker directly beneath the confirmed date/time
- [x] Remove the duplicated lower countdown and repeated event-date/time line while retaining duration and Live Q&A information in the form-support area
- [x] Preserve visual-only inactive registration, recording/privacy/nationwide notes, both CTAs, real video and playback safeguards, lower sections, exact disclosures, noindex review status, and unchanged `/live-webinar`
- [x] Update remaining-token documentation and focused regression coverage, then validate the live countdown, responsive rendering, accessibility, TypeScript, 29 focused checks, all 179 tests across 34 files, production build, both webinar routes returning HTTP 200, and current runtime logs with no browser or first-party 5xx errors
- [x] Save and deliver the confirmed-event top-countdown checkpoint

## Live Webinar 2 Sliding Featured-In Logo Row

- [x] Replace the Featured In logo grid on `/live-webinar2` with one continuous horizontal row that loops smoothly across desktop and mobile
- [x] Use only the existing six approved outlet logos and duplicate the same set solely to create a seamless visual loop without adding or implying new media features
- [x] Pause the sliding row on hover and keyboard focus, hide the duplicate logo set from assistive technology, and disable motion when the visitor prefers reduced motion
- [x] Preserve the Featured In heading, purple strip, logo identities and alt text, section placement, exact disclosures, noindex review status, all other `/live-webinar2` content and behavior, and unchanged `/live-webinar`
- [x] Update focused regression coverage and validate responsive single-row motion, accessibility, TypeScript, 29 focused checks, all 179 tests across 34 files, production build, both webinar routes returning HTTP 200, and current runtime logs with no browser or first-party 5xx errors
- [x] Save and deliver the sliding Featured In checkpoint

## Live Webinar 2 Form, Support Card, and Presenter Removal

- [x] Remove the pictured First Name and Email visual-only form section from `/live-webinar2`
- [x] Remove the pictured duration/Live Q&A, recording, Privacy Policy, and nationwide educational support card from `/live-webinar2`
- [x] Remove the pictured large lower presenter card, including its detailed credentials token and book-cover treatment
- [x] Preserve the compact physician authority row near the top, the confirmed date and live countdown, both CTA buttons and inactive feedback behavior, video and playback safeguards, sliding Featured In strip, learning content, final CTA, exact disclosures, noindex review status, and unchanged `/live-webinar`
- [x] Remove obsolete form-focus logic, refs, imports, and no-longer-visible duration, privacy, credentials, and presenter tokens without introducing a registration integration
- [x] Update remaining-token documentation and focused regression coverage, then validate responsive flow, CTA behavior, accessibility, TypeScript, 29 focused checks, all 179 tests across 34 files, production build, both webinar routes returning HTTP 200, and current runtime logs with no browser or first-party 5xx errors
- [x] Save and deliver the section-removal checkpoint

## Live Webinar 2 Above-Video CTA Removal

- [x] Remove the `Reserve Your Free Spot` button positioned above the `/live-webinar2` video
- [x] Keep all remaining registration buttons as `Reserve My Free Spot` and preserve their inactive review-only feedback
- [x] Preserve the authority row, confirmed date/countdown, video and playback safeguards, sliding Featured In strip, learning content, final CTA, exact disclosures, noindex review status, and unchanged `/live-webinar`
- [x] Update focused regression coverage and validate mobile/desktop flow, CTA consistency, TypeScript, 29 focused checks, all 179 tests across 34 files, production build, both webinar routes returning HTTP 200, and current runtime logs with no browser or first-party 5xx errors
- [x] Save and deliver the above-video CTA-removal checkpoint

## Live Webinar 2 CTA Limited-Capacity Line

- [x] Add `LIMITED ZOOM CAPACITY` as smaller secondary text inside the first `Reserve My Free Spot` button directly beneath the video
- [x] Preserve the first CTA’s inactive review-only behavior and keep the two later `Reserve My Free Spot` buttons unchanged
- [x] Preserve all other `/live-webinar2` content, layout, playback safeguards, disclosures, noindex review status, and unchanged `/live-webinar`
- [x] Update focused regression coverage and validate mobile/desktop CTA rendering, TypeScript, 29 focused checks, all 179 tests across 34 files, production build, both webinar routes returning HTTP 200, and current runtime logs with no browser or first-party 5xx errors
- [x] Save and deliver the limited-capacity CTA checkpoint

## Live Webinar 2 Final CTA and Disclosure Removal

- [x] Remove the complete `Ready to save your free spot?` final CTA card from `/live-webinar2`
- [x] Remove the complete testosterone disclosure footer from `/live-webinar2` following the user’s explicit confirmation after the compliance-risk warning
- [x] Keep the removal isolated from `/live-webinar`, other treatment pages, and their existing disclosure requirements
- [x] Remove obsolete CTA-count and page-specific disclosure expectations while preserving the learning section, informed-care content, first video CTA, sliding Featured In strip, educational disclaimer, noindex review status, and all other page behavior
- [x] Update remaining-token documentation and narrowly scoped focused/compliance regression safeguards, then validate mobile/desktop flow, TypeScript, 29 focused checks, all 179 tests across 34 files, production build, both webinar routes returning HTTP 200, and current runtime logs with no browser or first-party 5xx errors
- [x] Save and deliver the final-CTA/disclosure-removal checkpoint

## Live Webinar 2 Light Card Learning-Section Redesign

- [x] Restyle only the `/live-webinar2` What You’ll Learn section using a warm ivory/blush background that remains visually distinct from the purple Featured In strip
- [x] Present the existing four learning points as white rounded cards with subtle blush borders, soft shadows, pink circular checkmarks, and restrained top accent lines
- [x] Use a two-by-two card grid on desktop and one stacked column on mobile, with the existing `Reserve My Free Spot` CTA centered beneath all four cards
- [x] Preserve the exact current What You’ll Learn label, `Clear answers for your next chapter.` heading, every learning-point word and order, CTA copy and inactive behavior, and all surrounding page content
- [x] Update focused regression coverage and validate exact copy preservation, responsive rendering, accessibility, TypeScript, 29 focused checks, all 179 tests across 34 files, production build, both webinar routes returning HTTP 200, and current runtime logs with no browser or first-party 5xx errors
- [x] Save and deliver the light-card learning-section checkpoint

## Live Webinar 2 Mockup-Based Learning-Section Replacement

- [x] Replace the current `/live-webinar2` learning-section heading with `Because You Deserve to Know`
- [x] Add the approved subtitle `Evidence-based insights you can actually use — so you can feel informed, confident, and in control.`
- [x] Replace the current four learning cards with the three approved numbered cards and their exact new title/body wording from the supplied mockup
- [x] Match the supplied stacked card design with pink number badges, topic-specific line icons, large pale-pink icon circles, white rounded cards, and a warm blush section background
- [x] Keep the three cards stacked on mobile and use a balanced responsive treatment on desktop without changing the approved wording
- [x] Preserve the existing `Reserve My Free Spot` CTA beneath the cards, its inactive feedback, all surrounding `/live-webinar2` content and safeguards, and unchanged `/live-webinar`
- [x] Update focused regression coverage and validate exact new copy, responsive rendering, accessibility, TypeScript, 29 focused checks, all 179 tests across 34 files, production build, both webinar routes returning HTTP 200, and current runtime logs with no browser or first-party 5xx errors
- [x] Save and deliver the mockup-based learning-section checkpoint

## Live Webinar 2 Cleaner Learning-Section Refinement

- [x] Remove the bulky outer learning-section border and shadow so the warm blush area feels open and closer to the original reference
- [x] Keep all three learning cards in one spacious vertical column on mobile and desktop with wider card proportions and more deliberate whitespace
- [x] Enlarge the heading, subtitle, topic icons, card titles, and supporting copy while improving mobile text width and line breaks
- [x] Simplify card borders and shadows while retaining the approved pink number badges, pale-pink icon circles, white cards, and warm blush background
- [x] Preserve every approved heading, subtitle, card title, supporting sentence, card order, CTA copy and behavior, surrounding `/live-webinar2` content, safeguards, and unchanged `/live-webinar`
- [x] Update focused regression coverage and validate clean reference fidelity, copy preservation, mobile/desktop rendering, accessibility, TypeScript, 29 focused checks, all 179 tests across 34 files, production build, both webinar routes returning HTTP 200, and current runtime logs with no browser or first-party 5xx errors
- [x] Save and deliver the cleaner learning-section refinement checkpoint

## Live Webinar 2 GLP-1 Learning-Card Restoration

- [x] Restore a fourth numbered learning card using the previously approved GLP-1 wording removed during the mockup redesign
- [x] Style card four with the same white card, pink number badge, pale-pink icon circle, typography, spacing, border, and shadow as cards one through three
- [x] Keep the GLP-1 card fourth in the approved learning order and preserve every word in the other three cards, section heading, subtitle, CTA, surrounding page, safeguards, and unchanged `/live-webinar`
- [x] Update focused regression coverage and validate four-card order, mobile/desktop rendering, accessibility, TypeScript, 29 focused checks, all 179 tests across 34 files, production build, both webinar routes returning HTTP 200, and current runtime logs with no browser or first-party 5xx errors
- [x] Save and deliver the GLP-1 learning-card restoration checkpoint

## Live Webinar 2 Learning-Card Geometry Repair

- [x] Rebuild all four learning-card icon areas to match the supplied reference with a larger pale-pink circle and a smaller numbered badge positioned at its upper-left edge
- [x] Eliminate number/icon overlap by reserving independent badge and icon geometry with consistent offsets across cards one through four
- [x] Optimize mobile and desktop card width, height, internal spacing, icon size, title width, body-copy width, and line-height to match the clean reference proportions
- [x] Keep all four cards visually consistent, including the restored GLP-1 card, without changing any heading, subtitle, card title, supporting sentence, order, CTA, or surrounding page content
- [x] Update focused regression coverage and validate overlap prevention, exact copy preservation, mobile/desktop rendering, accessibility, TypeScript, 29 focused checks, all 179 tests across 34 files, production build, both webinar routes returning HTTP 200, and current runtime logs with no browser or first-party 5xx errors
- [x] Save and deliver the learning-card geometry-repair checkpoint

## Live Webinar 2 First-Card Icon Prototype

- [x] Prototype only card one with a custom hormone/molecule line icon that more closely matches the supplied reference artwork
- [x] Reduce the excess white space above card one’s icon while preserving clear separation between the numbered badge, pale-pink circle, icon, and text
- [x] Keep cards two through four, every heading and card word, card order, CTA, surrounding page content, safeguards, and unchanged `/live-webinar` untouched pending user approval
- [x] Add focused regression coverage for the isolated custom icon and card-one spacing, then validate mobile/desktop rendering, accessibility, TypeScript, 22 focused checks, all 179 tests across 34 files, production build, both webinar routes returning HTTP 200, and current browser/first-party logs without new route or 5xx failures
- [x] Save and deliver the card-one icon prototype checkpoint for approval before updating the remaining icons

## Live Webinar 2 Supplied Molecule Artwork Prototype

- [x] Preserve the newly supplied combined 1536×1024 PNG outside the project and extract only the top-left hormone/molecule artwork for card one
- [x] Trim excess canvas and prepare a clean transparent card-one molecule asset without altering the supplied artwork’s pink line style
- [x] Upload the prepared icon to permanent project storage and replace only the rejected custom SVG on card one
- [x] Preserve card-one wording and geometry, cards two through four, all surrounding page content, safeguards, and unchanged `/live-webinar` pending user approval
- [x] Update focused regression coverage and validate exact supplied-asset use, mobile/desktop rendering, accessibility, TypeScript, 22 focused checks, all 179 tests across 34 files, production build, both webinar routes returning HTTP 200, and current-session browser, server, and first-party logs without errors or 5xx responses
- [x] Save and deliver the supplied-artwork card-one prototype checkpoint before updating the remaining icons

## Live Webinar 2 Card-One Landscape Proportion Repair

- [x] Re-proportion only learning card one into a shorter landscape shape that matches the supplied reference on mobile and desktop
- [x] Enlarge card one’s pale-pink molecule circle and numbered badge while preserving their clean relative placement and the exact supplied molecule asset
- [x] Widen card one’s text column and tighten its title/body typography and line-height to reduce unnecessary wrapping and vertical height
- [x] Keep card-one wording exact and leave cards two through four, the section heading/subtitle, CTA, surrounding page content, safeguards, and unchanged `/live-webinar` untouched pending approval
- [x] Update focused regression coverage and validate card-one aspect, icon scale, text wrapping, mobile/desktop rendering, accessibility, TypeScript, 22 focused checks, all 179 tests across 34 files, production build, both webinar routes returning HTTP 200, and current-session browser, server, and first-party logs without errors or 5xx responses
- [x] Save and deliver the card-one landscape-proportion checkpoint for approval

## Live Webinar 2 Enhanced Card-One Design Prototype

- [x] Develop a refined visual concept for card one using enhanced design exploration while preserving its exact supplied molecule artwork and wording
- [x] Reduce the numbered badge to approximately 40px mobile and 52px desktop and reposition it as a supporting label rather than the dominant graphic
- [x] Change card one’s title from near-black to an inviting warm deep plum and refine title/body font sizes and line-heights for a calmer hierarchy
- [x] Balance card-one icon scale, text width, internal spacing, and landscape proportions without changing cards two through four
- [x] Preserve every word, card order, CTA, surrounding `/live-webinar2` content, safeguards, and unchanged `/live-webinar` pending user approval
- [x] Update focused regression coverage and validate visual balance, mobile/desktop rendering, accessibility, TypeScript, 29 focused checks, all 179 tests across 34 files, production build, both webinar routes returning HTTP 200, and current-session server, browser, and first-party logs without errors or 5xx responses
- [x] Save and deliver the enhanced card-one prototype checkpoint for approval before updating the remaining cards

## Live Webinar 2 55+ Readability Typography Prototype

- [x] Darken the learning-section subtitle to warm gray `#514A52`, increase it to medium weight, and refine its responsive size and line-height for easier reading by women 55+
- [x] Update only card one’s title to warm deep plum `#432943` at 800 weight with the approved 18–20px mobile and 22–24px desktop scale
- [x] Update only card one’s supporting text to warm gray `#514A52`, medium weight, and a more readable 16–17px mobile and 18–19px desktop scale with 1.45–1.6 line-height
- [x] Leave cards two through four unchanged for direct visual comparison and preserve every word, icon, card order, CTA, surrounding page content, safeguards, and unchanged `/live-webinar`
- [x] Update focused regression coverage and validate readability, contrast, mobile/desktop rendering, accessibility, TypeScript, 29 focused checks, all 179 tests across 34 files, production build, both webinar routes returning HTTP 200, and current-session server, browser, and first-party logs without errors or 5xx responses
- [x] Save and deliver the 55+-readability card-one prototype checkpoint for comparison

## Live Webinar 2 Card-One Rich-Berry Title Color

- [x] Change only card one’s title color from `#432943` to the approved rich berry `#6F2754`
- [x] Preserve card one’s 800 weight, responsive font size, wording, supporting-text color, icon, geometry, and cards two through four unchanged for comparison
- [x] Update focused regression coverage and validate mobile/desktop rendering, contrast, TypeScript, 29 focused checks, all 179 tests across 34 files, production build, both webinar routes returning HTTP 200, and current-session server, browser, and first-party logs without errors or 5xx responses
- [x] Save and deliver the card-one rich-berry title-color checkpoint

## Live Webinar 2 Card-One Brand-Magenta Title Color

- [x] Change only card one’s title color from `#6F2754` to the approved existing brand magenta `#DD2D84`
- [x] Preserve card one’s 800 weight, responsive font size, wording, supporting-text color, icon, geometry, and cards two through four unchanged for comparison
- [x] Update focused regression coverage and validate mobile/desktop rendering, contrast, TypeScript, 29 focused checks, all 179 tests across 34 files, production build, both webinar routes returning HTTP 200, and current-session server, browser, and first-party logs without errors or 5xx responses
- [x] Save and deliver the card-one brand-magenta title-color checkpoint

## Live Webinar 2 Homepage-Inspired Card-One Example

- [x] Refine only card one with a cleaner white surface, lighter blush border, and softer restrained shadow inspired by the live MedMethod Direct homepage
- [x] Keep card one’s approved brand-magenta `#DD2D84` title, dark warm-gray body, restrained number badge, pale-blush icon field, exact supplied molecule artwork, and landscape proportions
- [x] Leave cards two through four, every word, card order, CTA, surrounding `/live-webinar2` content, safeguards, and unchanged `/live-webinar` untouched for comparison
- [x] Update focused regression coverage and validate visual contrast, mobile/desktop rendering, accessibility, TypeScript, 29 focused checks, all 179 tests across 34 files, production build, both webinar routes returning HTTP 200, and current-session server, browser, and first-party logs without errors or 5xx responses
- [x] Save and deliver the homepage-inspired card-one example checkpoint for approval

## Live Homepage Inspiration Review for Webinar Cards

- [x] Review `https://medmethoddirect.com` as the user-provided brand reference without changing the website
- [x] Identify the homepage’s strongest reusable color, typography, spacing, card, and physician-authority design cues
- [x] Recommend a specific brand-consistent direction for the `/live-webinar2` learning cards before any further implementation

## Live Webinar 2 Seven-Item Learning Checklist

- [x] Remove the complete four-card learning presentation, card-specific icon assets, numbered badges, and card-only geometry without affecting other page sections
- [x] Replace it with the exact approved `What You’ll Learn` and `Because You Deserve to Know.` hierarchy plus all seven supplied checklist items in the supplied order
- [x] Present one accessible vertical checklist with magenta checkmarks, bold readable titles, dark warm-gray explanations, and light blush dividers on the existing warm background
- [x] Preserve the existing `Reserve My Free Spot` CTA beneath the checklist, every surrounding `/live-webinar2` section and behavior, safeguards, and unchanged `/live-webinar`
- [x] Update focused regression coverage and validate exact copy, seven-item order, accessibility, mobile/desktop rendering, TypeScript, 29 focused checks, all 179 tests across 34 files, production build, both webinar routes returning HTTP 200, and current-session server, browser, and first-party logs without errors or 5xx responses
- [x] Save and deliver the seven-item checklist checkpoint

## Admin Resend Email Settings and Homepage Payment Notifications

- [x] Audit the current `/admin/settings` architecture, homepage $50 payment completion paths, LECTURE50 $99 remaining-balance logic, appointment-date scheduled charge handler, Stripe/PayPal flows, GHL webhooks, and existing notification helpers without changing behavior
- [x] Present and confirm direct transactional delivery as the selected architecture, including non-blocking payment behavior and permanent delivery idempotency
- [x] Store the admin-entered Resend API key with AES-256-GCM encryption in the database, never return it in full, support masked replacement/removal, and avoid plaintext persistence or logs
- [x] Add database-backed email delivery settings, two editable email templates, update timestamps, and permanent unique payment-event delivery logs
- [x] Add secure server-side Resend delivery with a global enable/disable toggle, verified sender address, test-email action, template-variable validation, HTML/text rendering, provider idempotency, and clear disabled/unconfigured failure states
- [x] Add an Email Settings tab/section to `/admin/settings` matching the existing dashboard design, with masked API-key management, status, enable toggle, sender configuration, test recipient, test-send action, editable subject/HTML/plain-text templates, and recent delivery history
- [x] Send the first customer email only after a successful homepage Stripe or PayPal $50 payment and include the correct $149 or referral-adjusted $99 remaining balance without altering payment, affiliate, GHL, booking, or referral behavior
- [x] Send the second customer email after successful Stripe or PayPal remaining-balance charges, using the actual persisted amount and preventing duplicate delivery during scheduled, manual, or retry paths
- [x] Preserve email silence when the admin toggle is disabled, when credentials/sender are incomplete, or when a payment/charge is unsuccessful; record delivery outcomes without blocking successful payments
- [x] Add Vitest coverage for encrypted credentials, admin-only settings, masked key handling, templates, enable gating, HTML escaping, Resend failure isolation, $50 triggers, $149/$99 rendering, permanent idempotency, and unchanged WL2 one-time payment flows
- [x] Validate the three schema-backed tables, 26 focused checks, all 194 tests across 38 files, TypeScript, production build, payment-flow isolation, both payment providers, `/`, `/admin/settings`, `/api/health` HTTP 200, protected email tRPC HTTP 403 when unauthorized, and clean current-session runtime logs; authenticated visual verification and a live Resend test remain owner activation steps because no admin session or API key was supplied
- [x] Save and deliver the completed Resend email-notification checkpoint with activation instructions

## Live Webinar Click-Triggered SendMeAPro Registration Form

- [x] Inspect both live webinar CTA implementations, current review-only behavior, reusable dialog patterns, third-party embed conventions, and focused regression coverage
- [x] Add one reusable accessible webinar-registration dialog that mounts the supplied SendMeAPro Webinar Form iframe only after a webinar CTA is clicked
- [x] Route the CTA buttons on `/live-webinar` and `/live-webinar2` to the click-triggered form without changing existing video, payment, intake, scheduling, or email behavior
- [x] Avoid automatic or duplicate GHL form-script installation; preserve responsive iframe height, close behavior, keyboard escape, focus return, and clear loading/error handling
- [x] Update focused webinar tests for the authorized registration behavior and preserve route-isolation safeguards outside the intended CTA change
- [x] Validate 20 focused webinar checks and all 196 tests across 39 files, TypeScript, production build, both webinar routes returning HTTP 200, desktop/mobile rendering, form opening on both routes with no submitted test lead, clean post-fix browser/dev-server logs, and zero post-fix first-party 5xx responses
- [x] Save and deliver the webinar registration-form checkpoint with practical live-form testing guidance

## Shared Footer LegitScript Approval Badge

- [x] Inspect the shared footer, related footer regression coverage, and the supplied LegitScript image/link endpoints
- [x] Add the supplied LegitScript approval badge to both shared public footer variants with the exact verification URL, accessible image text, secure new-tab behavior, responsive centered placement, and a durable project-hosted copy of the supplied seal
- [x] Confirm existing footer content and public-page footer reuse remain intact; update focused regression coverage
- [x] Validate the badge endpoint, responsive footer rendering, 4 focused footer checks and all 197 tests across 39 files, TypeScript, production build, homepage/blog/Virginia HTTP 200 responses, and current runtime logs with no new errors or first-party 5xx responses
- [x] Save and deliver the LegitScript footer-badge checkpoint

## Live Webinar 2 LegitScript Footer Badge

- [x] Inspect the current `/live-webinar2` bottom section and focused webinar regression coverage before adding the badge
- [x] Add the existing durable LegitScript Certified seal to a centered, polished `/live-webinar2` footer treatment with the exact verification link and secure accessible behavior
- [x] Preserve all existing webinar content, countdown, video, CTA/form, featured logos, learning checklist, and educational-disclosure behavior; update focused coverage
- [x] Validate desktop/mobile rendering, badge image/link, CTA form behavior, 16 focused checks and all 198 tests across 39 files, TypeScript, production build, live-webinar2 HTTP 200, and current logs with no new errors or first-party 5xx responses
- [x] Save and deliver the live-webinar2 footer-badge checkpoint

## Webinar Registration Conversion Thank-You Flow

- [x] Inspect existing thank-you routes, current Meta tracking patterns, webinar form capabilities, and GoHighLevel post-submission redirect constraints
- [x] Create a distinct public webinar-registration thank-you route with a clear confirmation message and a single guarded Meta conversion event
- [x] Preserve all existing thank-you pages, payment workflows, intake forms, webinar content, CTA dialog, and the current SendMeAPro form itself
- [x] Verify the GoHighLevel form’s supported redirect configuration and document the exact post-submission destination without guessing cross-origin form events; no GoHighLevel connector is available for account-side configuration
- [x] Add focused regression coverage and validate the Meta event guard, route behavior, form preservation, desktop/mobile layout, 26 focused checks and all 202 tests across 40 files, TypeScript, production build, route health, and current logs with no new errors or first-party 5xx responses
- [x] Save and deliver the webinar conversion thank-you checkpoint with the exact GoHighLevel redirect configuration step

## Confirmed Webinar Date and Time

- [x] Locate the current September 23 and 7:00 PM ET references across both webinar landing pages, countdown targets, confirmation route, tests, and documentation
- [x] Update the confirmed live webinar details to Wednesday, September 16 at 7:00 PM ET consistently across the visitor-facing webinar and confirmation experiences
- [x] Preserve webinar registration, the SendMeAPro form, trusted confirmation redirect behavior, Meta conversion event, payment/intake flows, and unrelated page content
- [x] Update focused regression coverage and validate the date/time, countdown target, route rendering, 25 focused checks and all 202 tests across 40 files, TypeScript, production build, responsive layouts, and current logs with no new errors or first-party 5xx responses
- [x] Save and deliver the confirmed webinar-date update checkpoint

## Live Webinar 2 Visible-Video Autoplay

- [x] Inspect current video autoplay, sound, intersection-observer, and focused regression behavior on `/live-webinar2`
- [x] Make the webinar video start reliably when it becomes visible using browser-compatible muted autoplay, with an accessible sound-on control and retained native controls
- [x] Preserve view-based pause behavior, inline mobile playback safeguards, fallback controls, event details, registration, tracking, and all unrelated page behavior
- [x] Update focused regression coverage and validate autoplay/sound behavior, desktop/mobile rendering, 19 focused checks and all 202 tests across 40 files, TypeScript, production build, route health, and current logs with no new errors or first-party 5xx responses
- [x] Save and deliver the visible-video autoplay improvement checkpoint

## Live Webinar 2 Audible Autoplay Priority

- [x] Inspect the current muted-autoplay strategy, sound fallback, and focused playback regression coverage on `/live-webinar2`
- [x] Attempt visible-video playback with sound enabled first while retaining a clear, accessible fallback when a browser blocks audible autoplay
- [x] Preserve inline playback, native controls, video visibility pause/resume behavior, event details, registration, tracking, and unrelated page behavior
- [x] Update focused regression coverage and validate audible-autoplay fallback behavior, desktop/mobile rendering, 19 focused checks and all 202 tests across 40 files, TypeScript, production build, route health, and current logs with no new errors or first-party 5xx responses
- [x] Save and deliver the audible-autoplay priority checkpoint

## Live Webinar 2 Subtitle Track

- [x] Inspect the current video source, player markup, caption-asset support, and focused regression coverage before adding subtitles
- [x] Create an accurate English WebVTT subtitle track from the webinar video audio and store it using the approved durable asset workflow
- [x] Add the caption track to `/live-webinar2` with native caption controls while preserving autoplay, sound fallback, inline playback, registration, tracking, and all unrelated page behavior
- [x] Update focused regression coverage and validate 12 focused webinar checks and all 202 tests across 40 files, loaded default English captions with 12 timed cues, desktop/mobile rendering, TypeScript, production build, route health, and current logs with no new errors or first-party 5xx responses
- [x] Save and deliver the live-webinar2 subtitle enhancement checkpoint

## Live Webinar 2 Public Subtitle Verification

- [x] Inspect the published `/live-webinar2` player for its deployed caption track, active cues, native control state, and release availability; confirmed 12 active English cues on the live domain, with the native captions control too easy to miss
- [x] Correct the public caption visibility issue with a branded timed overlay and CC control without altering video playback, registration, tracking, or other webinar behavior
- [x] Validate the live subtitle experience, CC On / CC Off toggle, video playback safeguards, 12 focused webinar checks and all 202 tests across 40 files, TypeScript, production build, route health, and current logs with no new errors or first-party 5xx responses
- [x] Save the public subtitle visibility correction and report the verification result
- [x] Add a clearly visible timed caption overlay and a visitor-controlled captions toggle because the native track is loaded on the live page but its browser control is easy to miss

## Webinar Confirmation Physician-Focused Actions

- [x] Inspect the webinar confirmation action area, homepage physician-information destination, and focused regression coverage before updating the actions; use the homepage root because its doctor information is part of the initial visitor journey rather than an isolated anchor section
- [x] Replace the webinar-return action with a primary Read More About Dr. Jumana Al-Deek homepage link and a clear secondary `(888) 362-7011` call option, avoiding any implication of an immediate appointment
- [x] Preserve the webinar confirmation message, date/time, Zoom reminder, Meta conversion guard, registration redirect, and all unrelated behavior; update focused coverage
- [x] Validate homepage and telephone action destinations, desktop/mobile layout, 3 focused checks and all 202 tests across 40 files, TypeScript, production build, route health, and current logs with no new errors or first-party 5xx responses
- [x] Save and deliver the physician-focused webinar confirmation action checkpoint

## Webinar Confirmation Single Action Refinement

- [x] Inspect the current confirmation-page actions and focused regression coverage before simplifying the layout
- [x] Remove the separate Call Us button, retain Read More About Dr. Jumana Al-Deek as the sole action button, and place Questions? Call us at (888) 362-7011 beneath it
- [x] Preserve confirmation message, event details, Zoom reminder, Meta conversion tracking, registration redirect, and all unrelated behavior; update focused coverage
- [x] Validate the responsive single-action layout, homepage and telephone destinations, 3 focused checks and all 202 tests across 40 files, TypeScript, production build, route health, and current logs with no new errors or first-party 5xx responses
- [x] Save and deliver the webinar confirmation single-action checkpoint

## Live Webinar 3 Exact Duplicate

- [x] Inspect the current `/live-webinar2` page, route registration, shared dependencies, and focused regression coverage before duplicating it
- [x] Create an isolated `LiveWebinar3` page that exactly matches the current `/live-webinar2` design, event details, video, captions, registration form, conversion behavior, and footer treatment
- [x] Register `/live-webinar3` without modifying the existing `/live-webinar`, `/live-webinar2`, payment, intake, or confirmation routes; add focused route-isolation coverage and confirm its primary CTA opens the shared form without submitting a lead
- [x] Validate matching desktop/mobile presentation, video/caption controls, primary registration action, 14 focused checks and all 204 tests across 41 files, TypeScript, production build, all webinar routes returning HTTP 200, and current logs with no new errors or first-party 5xx responses
- [x] Save and deliver the live-webinar3 duplicate-page checkpoint

## Live Webinar 3 A/B Variation 1

- [x] Inspect the current `/live-webinar3` top-page hierarchy, existing video markup, and focused coverage before applying the approved variation
- [x] Change only the `/live-webinar3` top banner text to Free Webinar and place the existing video directly beneath the event date/time ticker
- [x] Preserve all `/live-webinar2` content and behavior, plus the `/live-webinar3` video autoplay, captions, form, tracking, event details, checklist, featured logos, disclosure, and footer treatment
- [x] Update focused coverage and validate the revised hierarchy, desktop/mobile rendering, video/form behavior, 14 focused checks and all 204 tests across 41 files, TypeScript, production build, webinar routes, and current logs with no new errors or first-party 5xx responses
- [x] Save and deliver the live-webinar3 A/B variation checkpoint

## Live Webinar 3 A/B Variation 2: Short Form

- [x] Inspect the current `/live-webinar3` section order, CTA placement, featured footer, disclosure, LegitScript badge, and focused coverage before shortening the page
- [x] Remove only the approved symptom copy, physician authority block, and What You’ll Learn section from `/live-webinar3`
- [x] Retain the Free Webinar banner, date/time ticker, video, one clear Reserve My Free Spot CTA, Featured In footer, educational disclaimer, and LegitScript badge
- [x] Preserve `/live-webinar2` and all video, captions, form, tracking, event, confirmation, payment, intake, and unrelated page behavior
- [x] Update focused coverage and validate the short-form hierarchy, desktop/mobile rendering, registration action, 14 focused checks and all 204 tests across 41 files, TypeScript, production build, webinar routes, and current logs with no new errors or first-party 5xx responses
- [x] Save and deliver the short-form live-webinar3 A/B variation checkpoint

## Live Webinar 3 Unobstructed Captions

- [x] Inspect the current `/live-webinar3` active-caption overlay, video-control placement, and focused subtitle coverage
- [x] Move active subtitle text into a compact caption bar below the video while retaining the existing CC control and timed subtitle track
- [x] Preserve the unobstructed video frame, autoplay/sound fallback, reservation CTA, Featured In footer, disclaimer, badge, and all `/live-webinar2` behavior
- [x] Update focused coverage and validate active caption readability below the video, unobstructed footage, CC control visibility toggle, desktop/mobile layout, 14 focused checks and all 204 tests across 41 files, TypeScript, production build, webinar routes, and current logs with no new errors or first-party 5xx responses
- [x] Save the live-webinar3 caption-placement improvement checkpoint before beginning the next approved webinar variation

## Live Webinar 3 Companion Confirmation Flow

- [x] Inspect the existing webinar confirmation page, live-webinar3 form completion listener, current routes, removed webinar content, and focused regression coverage
- [x] Change only the `/live-webinar3` banner label to Free Live Zoom Webinar
- [x] Create `/live-webinar3-confirmed` as an isolated duplicate of the current webinar confirmation page with the fuller educational information removed from `/live-webinar3`
- [x] Update the live-webinar3 local trusted form-completion fallback to the new companion destination while preserving the existing webinar-two confirmation flow and conversion safeguards
- [x] Document the exact separate GoHighLevel form and redirect configuration required to send the live-webinar3 campaign to its companion confirmation page without altering the original campaign
- [x] Validate route isolation, page hierarchy, confirmation content, Meta tracking guard, form behavior, 11 focused checks and all 207 tests across 42 files, TypeScript, production build, desktop/mobile layouts, routes, and current logs with no new browser-console errors or first-party 5xx responses
- [x] Save and deliver the live-webinar3 companion confirmation-flow checkpoint

## Live Webinar Custom CC Control Removal

- [x] Inspect the current custom CC button, caption presentation, and focused video regression coverage across the live webinar pages
- [x] Remove the visible custom CC On/Off button while retaining automatic subtitle availability and unobstructed video presentation
- [x] Preserve autoplay/sound behavior, native video controls, caption timing, registration, event details, footer, and unrelated page behavior
- [x] Update focused coverage and validate automatic captions, unobstructed desktop/mobile video layout, 14 focused checks and all 207 tests across 42 files, TypeScript, production build, route health, and current logs with no new first-party 5xx responses
- [x] Save and deliver the cleaner video-control update checkpoint

## Live Webinar 3 Registration Destination Verification

- [x] Inspect the live-webinar3 dialog destination prop, trusted completion listener, companion confirmation route, current form ID, and GoHighLevel redirect boundary
- [x] Confirm no website-side live-webinar3 confirmation destination mismatch exists: the campaign already supplies `/live-webinar3-confirmed` to the trusted completion listener while the original flow retains its default route
- [x] Validate the registration form opens, trusted completion destination targets `/live-webinar3-confirmed`, both routes return HTTP 200, 8 focused checks and all 207 tests across 42 files pass, TypeScript and production build pass, and current logs show no new first-party 5xx responses
- [x] Record the verified destination and provide the exact remaining GoHighLevel redirect configuration step: duplicate the current Webinar Form, set only the duplicate’s On Submit → Open URL to `https://www.medmethoddirect.com/live-webinar3-confirmed`, publish it, and provide its new form ID for the page-three iframe

## Live Webinar 3 Provider Redirect Override Fix

- [x] Inspect the proven provider-side redirect to `/webinar-registration-confirmed`, the page-three launch context, existing confirmation guards, and focused coverage
- [x] Record a page-three registration handoff before opening the shared form and redirect only that marked completion from `/webinar-registration-confirmed` to `/live-webinar3-confirmed`
- [x] Preserve original webinar registrations, original confirmation behavior, conversion tracking isolation, form behavior, and all unrelated flows
- [x] Update focused coverage and validate both campaign paths, live redirect behavior, conversion guards, simulated provider redirect handoff, unmarked original confirmation behavior, 12 focused checks and all 208 tests across 42 files, TypeScript, production build, route health, and current logs with no new first-party 5xx responses
- [x] Save and deliver the corrected live-webinar3 redirect-flow checkpoint

## Live Webinar 2 Unobstructed Captions

- [x] Inspect the current `/live-webinar2` custom CC pill, active subtitle overlay, video controls, and focused regression coverage
- [x] Remove the visible live-webinar2 CC On/Off pill and move active subtitle text into a compact caption bar below the video
- [x] Preserve autoplay/sound behavior, native controls, caption timing, registration, event details, Featured In, footer, and all `/live-webinar3` behavior
- [x] Update focused coverage and validate active captions below the video, absent CC pill, unobstructed footage, registration form opening, desktop/mobile layout, 22 focused checks and all 208 tests across 42 files, TypeScript, production build, webinar routes, and current logs with no new first-party 5xx responses
- [x] Save and deliver the live-webinar2 unobstructed caption treatment checkpoint

## Webinar Video Meta Ad Copy

- [x] Analyze the attached webinar video for its message, audience hooks, visual tone, and compliant copy constraints
- [x] Draft compelling Meta ad copy variations with primary text, headline, description, and clear registration CTA
- [x] Recommend the strongest test-ready version and concise A/B options for the live webinar destinations

## Webinar Click-to-Unmute Overlay

- [x] Inspect the current muted-autoplay, sound fallback, caption placement, and focused video coverage on `/live-webinar2` and `/live-webinar3`
- [x] Add a matching visible click-to-unmute overlay to both webinar videos while they are muted and playing automatically
- [x] On visitor activation, restart the selected video from 00:00, enable sound, begin playback, and remove the overlay while retaining captions below the frame and native controls
- [x] Preserve registration, conversion, event, page-specific content, and all unrelated behavior; update focused regression coverage
- [x] Validate muted autoplay, click-to-unmute restart, sound playback, below-video subtitles, desktop/mobile overlay layout, 15 focused webinar checks and all 209 tests across 42 files, TypeScript, production build, both webinar routes returning HTTP 200, and zero relevant post-change runtime errors
- [x] Save and deliver the webinar audio-activation overlay checkpoint

## Live Webinar 3 Reply-YES Confirmation Panel

- [x] Inspect the current `/live-webinar3-confirmed` hierarchy and focused conversion-page coverage before updating its messaging
- [x] Replace the current post-registration status message with the approved reply-YES confirmation instruction in the panel below the event details
- [x] Preserve the event date/time, live-webinar3 conversion guard, doctor-information action, support line, and all unrelated webinar-two and payment behavior
- [x] Validate messaging hierarchy, desktop/mobile layout, conversion guard, 3 focused checks and all 209 tests across 42 files, TypeScript, production build, route health, and zero relevant post-change runtime errors
- [x] Save and deliver the live-webinar3 reply-YES confirmation-page checkpoint

## Original Webinar Reply-YES Confirmation Panel

- [x] Inspect the current `/webinar-registration-confirmed` hierarchy and focused tracking coverage before updating its messaging
- [x] Replace the original post-registration status and reminder with the approved reply-YES confirmation instruction below the event details
- [x] Preserve original webinar conversion tracking, event details, physician-information action, support line, the page-three confirmation flow, and all unrelated behavior
- [x] Validate messaging, tracking isolation, action destinations, desktop/mobile layout, 7 focused confirmation checks and all 209 tests across 42 files, TypeScript, production build, route health, and zero relevant post-change runtime errors
- [x] Save and deliver the original webinar reply-YES confirmation-page checkpoint

## Homepage Dual Appointment Actions

- [x] Inspect the homepage primary CTA area, current physician appointment behavior, reusable dialog components, and focused coverage
- [x] Add a clear 45-minute Dr. Al-Deek appointment pill and a separate free 15-minute care-team discovery-call pill on the homepage
- [x] Present the supplied SendMeAPro care-team calendar on its existing accessible public booking page with clear program-information/non-medical-advice context
- [x] Preserve existing physician appointment/payment/intake behavior, homepage content, webinar flows, and unrelated site behavior
- [x] Update focused coverage and validate distinct booking paths, provider calendar rendering after initialization, desktop/mobile layout, 2 focused checks and all 211 tests across 43 files, TypeScript, production build, homepage and care-team route HTTP 200 responses, and current logs with no new first-party 5xx responses
- [x] Save and deliver the homepage dual-action checkpoint

## Homepage lower discovery-call action — 2026-09-09

- [x] Inspect the lower homepage “Have questions? Call Now” action, route, and focused coverage
- [x] Replace it with the approved “Questions About Our Program? · Book a Free 15-Minute Call” action routed to `/care-team-booking`
- [x] Preserve the physician booking action and validate responsive layout, lower CTA destination, 3 focused checks and all 212 tests across 43 files, TypeScript, production build, homepage and care-team booking HTTP 200 responses, and current logs with no new first-party errors
- [x] Save and deliver the lower discovery-call action checkpoint

## Homepage lower mobile booking-bar readability fix — 2026-09-09

- [x] Inspect the lower mobile booking-bar layout, fixed-width behavior, text wrapping, and focused coverage
- [x] Stack the physician and discovery-call actions vertically on mobile and use compact, fully readable discovery-call copy
- [x] Preserve both booking destinations and validate stacked mobile layout, desktop breakpoints, 4 focused checks and all 213 tests across 43 files, TypeScript, production build, homepage and care-team booking HTTP 200 responses, and current logs with no new first-party errors
- [x] Save and deliver the mobile booking-bar readability checkpoint

## Homepage restored mobile booking pills — 2026-09-09

- [x] Inspect the current stacked mobile booking bar and focused coverage before restoring the prior pill layout
- [x] Restore the side-by-side rounded mobile booking pills and simplify the discovery action to Book Free 15-Minute Discovery Call
- [x] Preserve both booking destinations and validate compact side-by-side mobile labels, focused/full tests with 213 passing across 43 files, TypeScript, production build, homepage and care-team booking HTTP 200 responses, and current logs with no new first-party errors
- [x] Save and deliver the restored mobile pill-design checkpoint

## Homepage mobile booking-pill wording — 2026-09-09

- [x] Inspect the current lower mobile booking-pill labels and focused coverage before updating the approved copy
- [x] Update the physician pill to Ready to Book? · $50 Deposit Today and the discovery pill to Need More Info? · Free 15-Min Call
- [x] Preserve both booking destinations and validate compact label readability, 4 focused checks and all 213 tests across 43 files, TypeScript, production build, homepage and care-team booking HTTP 200 responses, and current logs with no new first-party errors
- [x] Save and deliver the updated mobile booking-pill wording checkpoint

## Homepage physician CTA abbreviation — 2026-09-09

- [x] Inspect the current physician booking label and focused coverage
- [x] Replace “Appointment” with the approved “Appt.” abbreviation without changing the booking destination
- [x] Validate compact label rendering, 4 focused checks and all 213 tests across 43 files, TypeScript, production build, homepage HTTP 200 response, and current logs with no new first-party errors
- [x] Save and deliver the physician CTA abbreviation checkpoint

## Homepage unified physician booking card — 2026-09-10

- [x] Inspect the current physician booking button, separate price panel, and focused coverage before merging the visual treatment
- [x] Merge the physician action into one fully clickable booking card with Book 45-Min Appt. with Dr. Al-Deek, $199 First Visit, and $50 Deposit Today
- [x] Preserve the physician booking destination, discovery-call action, full-pricing link, and all unrelated homepage behavior; update focused coverage
- [x] Validate desktop/mobile readability, booking behavior, 4 focused checks and all 213 tests across 43 files, TypeScript, production build, homepage HTTP 200 response, and current logs with no new first-party errors
- [x] Save and deliver the unified physician booking-card checkpoint

## Homepage Refined Booking Choices — 2026-09-10

- [x] Inspect the current physician and discovery booking CTA structure, destinations, responsive behavior, and focused coverage
- [x] Add concise self-selection labels above the two booking paths and smaller supporting lines inside each pill
- [x] Use balanced pill heights, clear $199 first-visit and $50 deposit explanation beneath the physician path, and concise non-medical discovery-call guidance beneath the care-team path
- [x] Preserve the existing physician appointment, care-team calendar, pricing-details, payment, intake, webinar, and unrelated site behavior
- [x] Update focused coverage and validate responsive hierarchy, booking destinations, pricing clarity, full tests, TypeScript, production build, route health, and logs
- [x] Save and deliver the refined homepage booking-choice checkpoint

## Homepage Compact Booking-Choice Polish — 2026-09-10

- [x] Inspect the current saved booking-choice spacing, typography, and interaction styling before the compact polish pass
- [x] Strengthen the two self-selection labels and tighten their relationship to the booking pills
- [x] Reduce both pill heights and internal spacing while preserving two readable text lines and equal visual weight
- [x] Refine shadows, explanatory-copy rhythm, and pricing-details spacing without changing approved copy or destinations
- [x] Validate desktop and mobile presentation, focused coverage, full tests, TypeScript, production build, routes, and logs
- [x] Save and deliver the compact booking-choice polish checkpoint

## Mobile Sticky Booking-Control Alignment — 2026-09-10

- [x] Inspect the current sticky physician and care-team controls, text, destinations, and focused coverage
- [x] Keep the physician sticky control as the compact filled primary action with its existing $50-deposit cue
- [x] Restyle the care-team sticky control as a compact secondary action while preserving its free 15-minute information-call cue and calendar route
- [x] Validate responsive presentation, booking destinations, focused coverage, full tests, TypeScript, production build, routes, and logs
- [x] Save and deliver the aligned sticky booking-control checkpoint

## Compact Medication Disclosure Band — 2026-09-10

- [x] Inspect the current compounded-medication and testosterone disclosure markup, approved text, and focused coverage
- [x] Combine the two oversized disclosure cards into one compact always-visible disclosure band with clear internal separation
- [x] Preserve every approved disclosure statement verbatim while reducing padding, typography scale, border weight, and empty vertical space
- [x] Validate disclosure content, desktop/mobile presentation, focused coverage, full tests, TypeScript, production build, routes, and logs
- [x] Save and deliver the compact medication-disclosure checkpoint

## Webinar Confirmation Meta Pixel Events — 2026-09-10

- [x] Inspect the existing event handling and coverage for `/webinar-registration-confirmed` and `/live-webinar3-confirmed`
- [x] Add one supplied Meta Pixel PageView and one Lead event on each confirmation-page load
- [x] Preserve existing confirmation content, confirmation flows, redirects, Meta tracking, and unrelated behavior
- [x] Validate event safeguards, page routes, focused coverage, full tests, TypeScript, production build, and logs
- [x] Save and deliver the webinar confirmation-event checkpoint

## Live Webinar Schedule Update — 2026-09-10

- [x] Inspect date, time, countdown, and registration details across `/live-webinar2`, `/live-webinar3`, `/webinar-registration-confirmed`, and `/live-webinar3-confirmed`
- [x] Update visible event details and countdown configuration to Wednesday, September 23 at 7:30 PM EST on both landing pages and both confirmation pages
- [x] Preserve the existing webinar forms, confirmation routing, Meta Pixel events, and all unrelated content and behavior
- [x] Validate date consistency, countdown behavior, registration routes, focused coverage, full tests, TypeScript, production build, and logs
- [x] Save and deliver the webinar schedule-update checkpoint

## Header Call Now CTA — 2026-09-10

- [x] Inspect the current header phone link, responsive layout, and focused coverage
- [x] Add the approved “Call Now:” label before `(888) 362-7011` while retaining the existing tap-to-call destination
- [x] Preserve the header logo, Patient Login control, responsive spacing, and all unrelated navigation behavior
- [x] Validate desktop/mobile header presentation, phone-link destination, focused coverage, full tests, TypeScript, production build, routes, and logs
- [x] Save and deliver the header Call Now CTA checkpoint

## Header Stacked Call Now CTA — 2026-09-10

- [x] Inspect the current centered header phone call-to-action and its responsive coverage
- [x] Stack and center `CALL NOW` above a larger `(888) 362-7011` within the existing tap-to-call link
- [x] Preserve the homepage header logo, Patient Login control, focus treatment, and all navigation behavior
- [x] Validate desktop/mobile header balance, phone-link destination, focused coverage, full tests, TypeScript, production build, routes, and logs
- [x] Save and deliver the stacked header Call Now CTA checkpoint

## Care-Team Discovery-Call Confirmation — 2026-09-10

- [x] Inspect the care-team booking page, existing confirmation-page patterns, route registration, and conversion-event safeguards
- [x] Create and register `/care-team-booking-confirmed` with free discovery-call confirmation copy and a clear general-information-only, non-medical disclaimer
- [x] Add guarded conversion tracking appropriate to a completed free discovery-call booking without mentioning deposits, payments, or physician visits
- [x] Preserve the existing care-team calendar URL, discovery-call route, webinar confirmation pages, and all unrelated booking behavior
- [x] Validate responsive presentation, tracking safeguards, route health, focused coverage, full tests, TypeScript, production build, and logs
- [x] Save and deliver the care-team discovery-call confirmation checkpoint and GoHighLevel redirect URL

## Thank-You Page Meta Pixel Investigation — 2026-09-10

- [x] Inspect `/thank-you`, the global Meta Pixel installation, route behavior, and existing tracking regression coverage
- [x] Add a guarded page-level Meta `Lead` event alongside the existing appointment completion event so Facebook ad optimization and Test Events can recognize the conversion explicitly
- [x] Preserve existing webinar, discovery-call, payment, and all unrelated Meta Pixel event behavior
- [x] Validate pixel loading and event safeguards, route health, focused coverage, full tests, TypeScript, production build, and logs
- [x] Save and deliver the thank-you page Meta Pixel tracking investigation checkpoint

## Webinar Confirmation Page Meta Pixel Verification — 2026-09-10

- [x] Inspect the published `/webinar-registration-confirmed` and `/live-webinar3-confirmed` pages, their Meta Pixel event code, and focused conversion coverage
- [x] Confirm that no code correction is required: both published pages queue the configured Pixel initialization plus page-level `PageView`, `Lead`, and `CompleteRegistration` events
- [x] Validate the live event queue and rendered routes; the session guard intentionally prevents repeat Lead submissions from the same browser session
- [x] Deliver the verification outcome without changing the published event implementation

## Webinar Meta Event Delivery Repair — 2026-09-10

- [x] Inspect the live Lead-event delivery path for both webinar confirmation pages after Meta Test Events confirmed the published PageView event is received
- [x] Dispatch the approved webinar Lead event during initial page parsing, before React mounts or session-level conversion safeguards can suppress the page-specific event
- [x] Validate the repaired event path, routes, focused coverage, full tests, TypeScript, production build, and current logs
- [x] Save and deliver the verified repair with precise Meta Test Events retest steps

## Webinar Meta Schedule Event — 2026-09-10

- [x] Inspect the current initial-load Meta event bootstrap and coverage for `/webinar-registration-confirmed` and `/live-webinar3-confirmed`
- [x] Replace the webinar-specific standard Meta `Lead` event with the requested `Schedule` event on exactly those two confirmation routes
- [x] Preserve the global PageView event, guarded CompleteRegistration and dataLayer signals, confirmation content, routing, and all unrelated tracking
- [x] Validate event targeting, routes, focused coverage, full tests, TypeScript, production build, and current logs
- [x] Save and deliver the Meta Schedule-event checkpoint and Test Events retest steps

## Webinar Meta Pixel Deduplication — 2026-09-10

- [x] Confirm that the duplicate arises from both direct site code and Google Tag Manager installing Pixel ID `1589326469554181` and dispatching its events
- [x] Remove the redundant direct site Pixel bootstrap while preserving the authoritative Google Tag Manager PageView and Schedule events plus existing guarded completion signals
- [x] Validate one authoritative Google Tag Manager Pixel bootstrap with one route-specific Schedule dispatch per page, route health, focused coverage, full tests, TypeScript, production build, and current logs
- [x] Save and deliver the webinar Meta Pixel deduplication checkpoint and retest steps

## Webinar Meta Schedule Delivery Repair — 2026-09-10

- [x] Inspect the published Schedule-event runtime on `/webinar-registration-confirmed` and `/live-webinar3-confirmed`; the PageView Pixel can initialize after the former two-second Schedule retry window expires
- [x] Replace the short header retry with a single-fire route-level dispatcher that waits up to 60 seconds for the existing GTM-managed Pixel while preserving PageView, completion tracking, confirmation content, routes, and unrelated conversion paths
- [x] Validate delayed Pixel readiness and exactly one Schedule dispatch on both confirmation routes, route health, focused coverage, 221 tests, TypeScript, production build, and current logs
- [x] Save and deliver the Schedule-event repair checkpoint with exact Meta Test Events retest steps

## Webinar Meta CompleteRegistration Event — 2026-09-10

- [x] Inspect the current Schedule and CompleteRegistration dispatch paths on `/webinar-registration-confirmed` and `/live-webinar3-confirmed`
- [x] Replace Schedule with one durable Meta `CompleteRegistration` event on exactly those two confirmation routes and remove the former duplicate page-level completion call
- [x] Preserve the working GTM-managed PageView, single Pixel installation, dataLayer completion signals, confirmation content, routes, and unrelated conversion tracking
- [x] Validate delayed Pixel readiness, exactly one CompleteRegistration dispatch per route, route health, focused coverage, 222 tests, TypeScript, production build, and current logs
- [x] Save and deliver the CompleteRegistration checkpoint with precise Meta Test Events retest steps

## Webinar CompleteRegistration Per-Load Delivery — 2026-09-10

- [x] Inspect the current session-level CompleteRegistration guard and confirm how it can suppress same-session retests
- [x] Replace session-level suppression with per-page-load deduplication on `/webinar-registration-confirmed` and `/live-webinar3-confirmed`
- [x] Preserve one CompleteRegistration per load, the working PageView, single Pixel installation, confirmation content, routes, and unrelated tracking
- [x] Validate first-load and repeat-load behavior, focused coverage, 222 tests, TypeScript, production build, route health, and current logs
- [x] Save and deliver the per-load CompleteRegistration checkpoint with a short Meta Test Events retest procedure

## Explicit Original Webinar CompleteRegistration — 2026-09-10

- [x] Inspect the current `/webinar-registration-confirmed` CompleteRegistration path and duplicate safeguards
- [x] Add an explicit `fbq('track', 'CompleteRegistration')` event to `/webinar-registration-confirmed` and remove its competing helper dispatch
- [x] Leave `/live-webinar3-confirmed`, the GTM-managed PageView, page content, routes, and unrelated tracking unchanged
- [x] Validate one requested event path, focused coverage, 222 tests, TypeScript, production build, route health, and current logs
- [x] Save and deliver the explicit CompleteRegistration checkpoint

## Meta Pixel Full Removal and Verification — 2026-09-10

- [x] Inventory every direct Meta/Facebook Pixel initialization and event call, plus Pixel delivery through Google Tag Manager
- [x] Remove all site-owned Meta Pixel code, event dispatches, helpers, and the GTM bootstrap that currently injects the Pixel; do not add replacement code
- [x] Remove or revise obsolete Pixel tests while preserving page content, routes, forms, payments, and non-tracking behavior
- [x] Verify client source, production build, and rendered pages contain no Meta Pixel library, Pixel ID, `fbq`, Facebook tracking image, Meta conversion event code, or GTM bootstrap
- [x] Run focused coverage, 221 tests, TypeScript, production build, six representative route checks, and current-log checks
- [x] Save a removal-only checkpoint and pause for user verification before installing any new Meta code

## Full Meta Pixel Replacement — 2026-09-10

- [x] Confirm the removal-only baseline contains no Meta Pixel code, event dispatches, helper code, or Google Tag Manager bootstrap
- [x] Install the supplied Pixel ID `1589326469554181` base code once in the global document head for every page, with its noscript fallback
- [x] Install one supplied `Lead` event only on `/webinar-registration-confirmed` and `/live-webinar3-confirmed`
- [x] Prevent duplicate Meta initialization or event firing without restoring Google Tag Manager, while preserving analytics, dataLayer, page content, and routes
- [x] Validate one base initialization, one global PageView, two route-specific Lead statements, zero GTM references, zero other Meta events, browser queues, focused coverage, 221 tests, TypeScript, production build, route health, and current logs
- [x] Save and deliver the full Meta Pixel replacement checkpoint with concise live retest instructions

## Webinar Confirmation Pixel Exclusion — 2026-09-10

- [x] Inspect the global Meta Pixel bootstrap and both webinar confirmation Lead implementations
- [x] Keep the direct Meta Pixel active elsewhere but prevent it from loading on `/webinar-registration-confirmed` and `/live-webinar3-confirmed`
- [x] Remove both confirmation-page Lead event scripts and the global noscript fallback that cannot honor route exclusions
- [x] Preserve confirmation content, routes, registration handoff, dataLayer signals, and unrelated site behavior
- [x] Validate one homepage Pixel init and PageView, complete Pixel absence on both confirmation routes, focused coverage, 221 tests, TypeScript, production build, route health, and current logs
- [x] Save and deliver the route-specific Pixel exclusion checkpoint

## Standalone Webinar Confirmation Pixels — 2026-09-10

- [x] Inspect the current shared HTML and route-aware Pixel state after the interrupted exclusion update
- [x] Install the supplied standalone Meta Pixel block with Pixel ID `1589326469554181`, `PageView`, and `Lead` on `/webinar-registration-confirmed`
- [x] Install the same standalone Meta Pixel block with `PageView` and `Lead` on `/live-webinar3-confirmed`
- [x] Prevent duplicate initialization or events while preserving confirmation content, routes, registration handoff, and non-Facebook dataLayer signals
- [x] Validate exactly one init, one PageView, and one Lead per confirmation page, zero Pixel runtime on ordinary pages, focused coverage, 224 tests, TypeScript, production build, route health, and current logs
- [x] Save and deliver the standalone confirmation-page Pixel checkpoint

## Published Webinar Lead Delivery Repair — 2026-09-10

- [x] Inspect the published original confirmation route; the Meta library request returned zero bytes, `fbq.callMethod` never initialized, the queue remained unconsumed, and no Facebook collection request was sent
- [x] Add a guarded direct Lead collection fallback after three seconds when no outbound Lead request is observed, without duplicating Pixel initialization or PageView
- [x] Preserve both confirmation routes, content, registration handoff, dataLayer signals, and ordinary-page Pixel scope
- [x] Validate one direct Lead collection fallback request on both routes when the Meta library does not consume its queue, focused coverage, 226 tests, TypeScript, production build, route health, and current logs
- [x] Save and deliver the published Lead repair checkpoint with concise Meta Test Events retest steps

## Strong Webinar Confirmation Pixel Exclusion — 2026-09-10

- [x] Superseded after the user approved a standalone Pixel on both webinar confirmation routes instead of excluding them
- [x] Remove the Meta Pixel base code entirely from the shared HTML shell
- [x] Superseded by the approved runtime installation on confirmation routes only; ordinary pages now have no Pixel
- [x] Preserve confirmation content, routes, registration handoff, dataLayer signals, and unrelated behavior
- [x] Validate shared HTML, confirmation-page runtime, ordinary-page absence, focused coverage, full tests, TypeScript, build, route health, and logs under the approved replacement scope
- [x] Deliver through the standalone confirmation-page Pixel checkpoint below

## Published Webinar Lead Delivery Repair — 2026-09-10

- [x] Inspect the published original confirmation route; the Meta library request returned zero bytes, `fbq.callMethod` never initialized, the queue remained unconsumed, and no Facebook collection request was sent
- [x] Add a guarded direct Lead collection fallback after three seconds when no outbound Lead request is observed, without duplicating Pixel initialization or PageView
- [x] Preserve both confirmation routes, content, registration handoff, dataLayer signals, and ordinary-page Pixel scope
- [x] Validate one direct Lead collection fallback request on both routes when the Meta library does not consume its queue, focused coverage, 226 tests, TypeScript, production build, route health, and current logs
- [x] Save and deliver the published Lead repair checkpoint with concise Meta Test Events retest steps

## Care-Team Confirmation Schedule Pixel — 2026-09-10

- [x] Inspect the current route-aware Meta Pixel configuration and `/care-team-booking-confirmed` tracking coverage
- [x] Install Pixel ID `1589326469554181` on `/care-team-booking-confirmed` with exactly one `PageView` and one `Schedule` event
- [x] Prevent duplicate initialization or events while preserving existing webinar Lead tracking, confirmation content, route behavior, and dataLayer signals
- [x] Validate one care-team init, one PageView, one Schedule, no Lead, preserved webinar Lead scope, focused coverage, 226 tests, TypeScript, production build, route health, and current logs
- [x] Save and deliver the care-team Schedule Pixel checkpoint with concise Meta Test Events steps

## Appointment Thank-You CompleteRegistration Pixel — 2026-09-10

- [x] Inspect the route-aware Meta Pixel configuration and `/thank-you` tracking coverage
- [x] Install Pixel ID `1589326469554181` on `/thank-you` with exactly one `PageView` and one `CompleteRegistration` event
- [x] Prevent duplicate initialization or events while preserving care-team Schedule tracking, webinar Lead tracking, page content, route behavior, and dataLayer signals
- [x] Validate one appointment init, one PageView, one CompleteRegistration, no Lead or Schedule, preserved care-team Schedule and webinar Lead scope, focused coverage, 226 tests, TypeScript, production build, route health, and current logs
- [x] Save and deliver the appointment CompleteRegistration Pixel checkpoint with concise Meta Test Events steps

## Live Website Outage Recovery — 2026-09-10

- [x] Pause all further Meta Pixel work until the live website is restored and verified
- [x] Inspect the live homepage response, production deployment logs, and browser console; the screenshot coincided with a clean production rollout restart and no persistent application exception was found
- [x] Confirm no rollback or code recovery is required because the live site recovered after the rollout and no current production errors remain
- [x] Validate five consecutive live homepage HTTP 200 responses, four critical live routes, a clean live desktop render and console, and a successful 390px mobile render
- [x] Save and deliver the stable recovery checkpoint with the confirmed transient rollout status

## Published Appointment CompleteRegistration Delivery Repair — 2026-09-10

- [x] Inspect the published `/thank-you` Pixel library state, queue handoff, and outbound CompleteRegistration request; both the Meta library and collection response were zero-byte in the sandbox browser
- [x] Pause correction work at the user’s request while prioritizing live-site stability; no additional Pixel code change was made
- [x] Preserve appointment content, payment flow, route behavior, dataLayer signals, care-team Schedule, and webinar Lead tracking
- [x] Confirm the existing published site and critical routes are healthy before any future CompleteRegistration troubleshooting resumes
- [x] Defer the CompleteRegistration repair checkpoint until the user explicitly resumes Pixel work

## Direct Live Client Error Fix — 2026-09-10

- [x] Restore the current feature-complete project version; do not use the older rollback or remove recent Pixel and confirmation-page work
- [x] Identify the stale-asset or client-runtime failure path that triggers the global unexpected-error boundary
- [x] Compare the current deployment with stable checkpoint `8083601e` to identify which later change introduced the failure and document whether direct repair or rollback is safer
- [x] Add targeted one-time recovery for failed dynamic imports or stale deployment assets without altering current features
- [x] Preserve all homepage, booking, payment, webinar, confirmation-page, and Meta Pixel work
- [x] Validate recovery behavior, desktop/mobile rendering, critical routes, 234 tests, TypeScript, production build, and current logs
- [x] Save and deliver the direct-fix checkpoint with concise publish and refresh instructions

## Browser-Specific Production 404 Investigation — 2026-09-10

- [x] Inspect the supplied screenshot and confirm the failing browser received a host-level 404 before React loaded
- [x] Audit `medmethoddirect.com`, `www.medmethoddirect.com`, and the Manus deployment domain across cache-busted requests, redirects, protocols, user agents, IPv4 edges, and repeated requests
- [x] Correlate the 7:34 PM screenshot with production server restarts at 7:34:06–7:34:07 PM and identify a transient deployment-edge routing window rather than browser data, DNS, React, Pixel, or application configuration
- [x] Preserve the direct client-error recovery and all homepage, booking, payment, webinar, confirmation-page, and Pixel work
- [x] Make no project-code correction because current routing and application evidence show none is necessary
- [x] Validate 12 repeated successful responses on each public hostname, both active apex IPv4 edges, Safari and Chrome user agents, root/www redirects, a fresh live browser render, and provide exact refresh remediation

## Care-Team Booking Confirmation Redirect — 2026-09-10

- [x] Confirm the homepage free 15-minute call action continues to open `/care-team-booking`
- [x] Inspect the embedded care-team calendar’s successful-booking signals and current redirect behavior
- [x] Prepare the trusted parent URL handoff for the provider’s successful-booking redirect signal while preserving dynamic parameters
- [x] Preserve the configured completed-booking redirect from `/care-team-booking` to `/care-team-booking-confirmed`; end-to-end live booking verification is explicitly paused with the calendar-data feature at the user’s request
- [x] Prepare the website-side confirmation handoff and document the exact HighLevel redirect template supplied by the user
- [x] Preserve the physician booking, webinar registration, payment, homepage, and unrelated tracking flows
- [x] Validate the dedicated confirmation page’s Schedule conversion event, focused/full tests, TypeScript, build, and responsive routes
- [x] Save the care-team redirect checkpoint with the exact required calendar-provider setting; live successful-booking verification remains separately pending above

## Care-Team Dynamic Add to Calendar — 2026-09-10

- [x] Read the GoHighLevel redirect parameters `contact_id`, `start`, `timezone`, and `location` on `/care-team-booking-confirmed`
- [x] Derive the event end time as 15 minutes after the validated booking start time
- [x] Add a small branded Add to Calendar dropdown with Google Calendar, Outlook/Office 365, and Apple Calendar options
- [x] Generate Google UTC dates, Outlook ISO 8601 start/end values, and a standards-compliant downloadable `.ics` event
- [x] Keep contact ID out of calendar links/files and avoid exposing patient or medical information
- [x] Show the calendar action only when valid dynamic booking details are present and provide a graceful fallback otherwise
- [x] Preserve the existing booking redirect behavior, timing, confirmation content, Schedule Pixel, and dataLayer event
- [x] Add focused regression tests and run the full 243-test suite, TypeScript, production build, route health, desktop/mobile rendering, dropdown interaction, and `.ics` download validation
- [x] Save and prepare delivery of the verified dynamic Add to Calendar checkpoint (`3ebb9452`)

## Care-Team Booking Webhook Calendar Data — 2026-09-11

- [x] Define the GoHighLevel webhook URL, authenticated payload contract, and contact-ID-only confirmation redirect
- [x] Add durable seven-day booking-calendar storage keyed by a one-way keyed contact-ID hash with no patient names, phone numbers, email addresses, or medical information
- [x] Add authenticated, idempotent webhook ingestion for `contact_id`, `start`, `timezone`, and `location`
- [x] Add a minimal no-store public lookup that returns appointment calendar data only for an exact contact ID and never returns the identifier itself
- [x] Handle webhook-before-redirect and redirect-before-webhook timing safely with bounded 45-second confirmation-page retries
- [x] Update Add to Calendar to use webhook lookup data while preserving direct query-field fallback for compatibility
- [x] Preserve the existing GoHighLevel success redirect timing, care-team Schedule Pixel, dataLayer event, and all unrelated booking/payment/webinar flows
- [x] Add and apply the non-destructive schema migration plus focused tests for authentication, validation, idempotency, lookup privacy, retry behavior, calendar links, and ICS output
- [x] Run 250 tests across 52 files, TypeScript, production build, authenticated/unauthenticated endpoint smoke checks, six critical route checks, and responsive confirmation-page validation
- [x] Save and prepare delivery of webhook checkpoint `73211484` with exact GoHighLevel URL, authentication header, payload, redirect template, and live test steps

## Care-Team Confirmation Native Calendar Layout — 2026-09-11

- [x] Replace the compact calendar dropdown with a branded details block showing `15 min`, the full start/end range and date, meeting link, and timezone from resolved webhook data
- [x] Add three stacked full-width actions labeled Google Calendar, Outlook Calendar, and iCloud Calendar with clear calendar/provider icons
- [x] Preserve Google and Outlook external calendar creation plus the existing standards-compliant Apple `.ics` download behavior
- [x] Keep the webhook pending/timeout state, contact-ID lookup, direct-query fallback, redirect timing, Schedule Pixel, dataLayer event, and all other confirmation-page content unchanged
- [x] Add focused layout/content regression coverage and validate calendar values, links, download, accessibility, TypeScript, 250 tests across 52 files, production build, six critical routes, and desktop/mobile rendering
- [x] Save and prepare delivery of refined care-team calendar-layout checkpoint `04ef42c0` while retaining the pending real-booking verification

## GoHighLevel Webhook Envelope Compatibility — 2026-09-11

- [x] Inspect the current invalid-payload path and production request evidence without recording or exposing raw contact data
- [x] Add an authenticated sanitized diagnostic that reports only JSON field paths and value types for invalid payloads
- [x] Accept `contact_id`, `start`, `timezone`, and `location` from GoHighLevel `customData` objects, key-value arrays, `data` wrappers, and standard contact/appointment envelopes while retaining flat top-level compatibility
- [x] Keep unknown standard GoHighLevel contact fields ignored and prevent names, phone numbers, email addresses, or other values from logs and responses
- [x] Add focused tests for flat, nested object, nested array, standard envelopes, malformed, unauthorized, sanitized-diagnostic, privacy, and idempotent storage behavior
- [x] Run 254 tests across 52 files, TypeScript, production build, authenticated sanitized-diagnostic endpoint checks, and six critical route health validations
- [x] Save and deliver compatibility checkpoint `a8c4f1e1`; confirm the published live GoHighLevel retry returned HTTP 200 `{"ok":true}` and production logged successful calendar-detail storage without contact data

## GoHighLevel Appointment Start-Time Compatibility — 2026-09-11

- [x] Add a temporary authenticated `invalid_calendar_data` diagnostic that returns only the rejected `start` string and its type
- [x] Keep contact ID, name, email, phone, location, and the remaining request body out of diagnostics and logs
- [x] Temporarily return the rejected `timezone` string and its type in the same authenticated date-only diagnostic
- [x] Capture the exact GoHighLevel start output as `Monday, September 14, 2026 11:15 AM`
- [x] Publish the temporary diagnostic and capture GoHighLevel outputs: weekday-prefixed start strings such as `Monday, September 14, 2026 10:30 AM` and timezone abbreviations such as `EDT`
- [x] Add deterministic fixed-offset support for `EST` (-05:00), `EDT` (-04:00), `CST` (-06:00), `CDT` (-05:00), `MST` (-07:00), `MDT` (-06:00), `PST` (-08:00), and `PDT` (-07:00)
- [x] Extend the shared server/client date parser for the confirmed weekday-prefixed GoHighLevel start format while retaining existing ISO, named-month, abbreviated-month, numeric, and IANA-zone support
- [x] Remove both temporary raw start and timezone diagnostic echoes after the confirmed formats are covered
- [x] Add focused format, privacy, webhook-storage, lookup, redirect, calendar-link, and ICS regression coverage, including all eight supported US timezone abbreviations
- [x] Run 257 tests across 52 files, TypeScript, production build, six critical route checks, and desktop/mobile confirmation rendering with the confirmed GHL start and `EDT` values
- [x] Save final parser checkpoint `443e3692`; live calendar-display verification was superseded when the user paused and removed the feature before production use

## Pause Care-Team Add to Calendar — 2026-09-11

- [x] Restore `/care-team-booking-confirmed` to its original pre-calendar presentation with no appointment details, provider buttons, polling state, or processing messages
- [x] Preserve `/care-team-booking` to `/care-team-booking-confirmed` redirect behavior, confirmation copy, Schedule Pixel, and dataLayer event
- [x] Detach the paused client calendar lookup from the confirmation page so no unfinished appointment-data handling is exposed to real bookers; retain the authenticated dormant backend for a future approved resumption
- [x] Preserve all homepage, physician booking, payment, webinar, email, and unrelated tracking behavior
- [x] Update regression coverage and validate the original desktop/mobile confirmation page, absence of calendar messaging, 258 tests across 52 files, TypeScript, production build, six critical routes, and clean post-restoration runtime logs
- [x] Save and prepare delivery of the targeted pre-calendar restoration checkpoint with clear publish instructions

## Paid-Booking Exit Care-Team Fallback — 2026-09-11

- [x] Inspect the active homepage 45-minute payment modal’s exit confirmation and existing care-team CTA design
- [x] Add a compact `NEED MORE INFO?` section below the existing exit choices on the homepage flow only
- [x] Add `BOOK A FREE 15-MINUTE CALL` with `with our Care Team` and the general-information-only supporting copy
- [x] Add a secondary text link, `Prefer to talk now? Call (888) 362-7011`, beneath the booking CTA without introducing another large competing button
- [x] Navigate the fallback CTA directly to `/care-team-booking` while preserving Continue Where I Left Off and Not Today behavior
- [x] Make the phone option a direct `tel:+18883627011` link and keep the three engagement paths visually distinct and uncluttered
- [x] Preserve the paid booking, payment, referral, email, webinar, Pixel, landing-page modal, and unrelated homepage flows
- [x] Add regression coverage and validate the active modal visually, direct care-team navigation, 261 tests across 53 files, TypeScript, production build, six critical routes, and current runtime logs
- [x] Save and prepare delivery of the verified exit-modal fallback checkpoint with clear publish instructions

## Mobile Intake Modal Visibility & Notification Overlap — 2026-09-11

- [x] Inspect the active homepage intake modal and social-proof notification positioning at mobile Safari dimensions
- [x] Move the homepage intake modal into an upper-centered mobile position while retaining readable form content
- [x] Reserve protected bottom space so the purple Next button remains visible above mobile browser chrome
- [x] Ensure social-proof notifications cannot cover the active intake-form action area
- [x] Add an unobtrusive dismiss control for the social-proof notification as a secondary fallback
- [x] Preserve the intake questions, step progress, payment, exit fallback, care-team booking, and desktop behavior
- [x] Add regression coverage and validate mobile/desktop modal layout, booking flow, 264 tests across 54 files, TypeScript, build, six critical routes, and clean post-repair runtime logs
- [x] Save and prepare delivery of the verified mobile intake usability checkpoint with publish instructions

## Webinar Featured In Logo Additions — 2026-09-11

- [x] Inspect the existing Featured In rotating logo implementation on `/live-webinar2` and `/live-webinar3`
- [x] Prepare the supplied This Is Menopause and Woman’s World logo assets for the web asset store
- [x] Add both logos with matching scale, spacing, and rotation behavior on both webinar landing pages
- [x] Add or update regression coverage for the two additional Featured In brands
- [x] Validate desktop and mobile banner legibility, rotation, 265 tests across 54 files, TypeScript, production build, web-asset redirects, and both webinar routes
- [x] Save and prepare delivery of the verified Featured In update with publish instructions

## Homepage Featured In Banner — 2026-09-13

- [x] Inspect the active homepage hero layout around the doctor image and booking CTA choices
- [x] Reuse the eight approved publication assets and existing accessible marquee behavior
- [x] Add a compact rotating Featured In banner below the doctor image and above the paid/free booking choices
- [x] Preserve mobile CTA visibility, notification safety, booking modal, payment, referral, and care-team flows
- [x] Add regression coverage and validate desktop/mobile hierarchy, marquee motion, 268 tests across 55 files, TypeScript, production build, and homepage route
- [x] Save and prepare delivery of the verified homepage Featured In banner with publish instructions

## Homepage Featured In Marquee Continuity Repair — 2026-09-13

- [x] Reproduce and identify the initial logo pop or jump when the homepage Featured In rotation first loads
- [x] Correct image readiness or marquee track geometry without changing the banner’s design, logos, or accessibility
- [x] Validate first-cycle and sustained-loop continuity on desktop and mobile, 268 tests across 55 files, TypeScript, production build, homepage route, and clean current runtime logs
- [x] Save and prepare delivery of the verified marquee continuity repair with publish instructions

## Webinar Featured In Marquee Continuity Repair — 2026-09-13

- [x] Inspect the `/live-webinar2` and `/live-webinar3` Featured In marquee implementations and tests
- [x] Add the homepage-proven asset-readiness gate to both webinar marquees without changing banner design or content
- [x] Validate first-load and sustained marquee continuity, webinar page layouts, 268 tests across 55 files, TypeScript, production build, both routes, and clean current runtime logs
- [x] Save and prepare delivery of the synchronized webinar marquee repair with publish instructions

## Payment-Step Referral Placement — 2026-09-13

- [x] Inspect the active homepage payment step, card fields, referral application state, pricing copy, and tests
- [x] Move the optional referral control directly below card details for both Stripe and PayPal without changing payment or referral validation logic
- [x] Show clear adjusted deposit and remaining-balance feedback only after a valid referral code is applied
- [x] Validate source-level card-to-referral order, referral application, existing booking/payment paths, 268 tests across 55 files, TypeScript, production build, homepage route, and clean current client logs
- [x] Save and prepare delivery of the verified payment-step referral placement with publish instructions

## Evergreen Free Masterclass Landing Page — 2026-09-14

- [x] Inspect reusable Live Webinar 3, Featured In marquee, placeholder video, physician booking, care-team booking, transparent pricing, and calendar embed implementations
- [x] Create and register the evergreen `/free-masterclass` route without modifying the live webinar routes
- [x] Use the existing saved webinar video as a clearly replaceable placeholder with immediate, ungated playback
- [x] Add a compact rotating Featured In strip near the top and remove all live-event, countdown, RSVP, Zoom, and date-specific language
- [x] Add a concise post-video paid physician booking CTA and secondary free 15-minute care-team CTA using existing destinations
- [x] Add a compact accessible See Full Pricing Details accordion with the approved transparent initial-consultation and follow-up information
- [x] Embed the existing free care-team calendar lower on the page with a general-information-only disclaimer
- [x] Preserve physician intake/payment, care-team confirmation redirect, pricing/referral behavior, webinars, tracking, and unrelated routes
- [x] Add regression coverage and validate the video, CTA destinations, pricing accordion, calendar embed, mobile/desktop layout, 271 tests across 56 files, TypeScript, production build, and critical routes
- [x] Save and prepare delivery of the verified evergreen masterclass checkpoint with clear placeholder-video and publish instructions

## Streamline Free Masterclass Care-Team Section — 2026-09-14

- [x] Inspect the lower embedded care-team calendar section and its masterclass regression coverage
- [x] Remove the lower calendar heading, general-information disclaimer, and GoHighLevel embed from `/free-masterclass`
- [x] Remove only now-unused calendar handoff code and imports while retaining the compact free care-team booking CTA
- [x] Preserve the masterclass video, Featured In strip, physician intake CTA, pricing accordion, footer, and all unrelated booking flows
- [x] Validate the streamlined desktop/mobile page, retained care-team booking destination, 271 tests across 56 files, TypeScript, production build, and masterclass route
- [x] Save and prepare delivery of the verified streamlined masterclass checkpoint with publish instructions

## Facebook Domain Verification Meta Tag — 2026-09-14

- [x] Inspect the shared document head and existing verification metadata
- [x] Add the supplied `facebook-domain-verification` meta tag without changing other head or tracking code
- [x] Add regression coverage for the exact supplied verification tag
- [x] Validate source, focused regression test, TypeScript, production build output, and homepage route
- [x] Save and prepare delivery of the publishable verification-tag checkpoint

## Homepage Outcome-Focused Appointment Copy — 2026-09-15

- [x] Inspect the active homepage appointment description and focused regression coverage
- [x] Replace the opening description with the approved outcome-focused wording about helping visitors feel more like themselves again
- [x] Preserve the appointment length, physician attribution, CTA labels, pricing, booking paths, and surrounding layout
- [x] Add focused regression coverage for the approved outcome-focused copy
- [x] Validate the updated copy, focused regression test, TypeScript, production build, and homepage route
- [x] Save and prepare delivery of the homepage copy checkpoint with publish instructions

## Free Masterclass Symptom-First Introduction — 2026-09-15

- [x] Inspect the existing approved symptom-first landing-page treatment, masterclass introduction, shared headshot, and focused regression coverage
- [x] Replace the masterclass pre-video introduction with the approved `For Women 35+` symptom-first hierarchy and physician authority card
- [x] Retain clear on-demand masterclass context immediately near the video without reintroducing live-event language
- [x] Preserve the existing preview video, Featured In strip, physician booking CTA, care-team CTA, pricing accordion, footer, routes, and tracking
- [x] Add focused regression coverage for the approved symptom-first introduction
- [x] Validate desktop/mobile hierarchy, video visibility, booking behavior, 273 tests across 58 files, TypeScript, production build, and masterclass/home/care-team route health
- [x] Save and prepare delivery of the refined masterclass-introduction checkpoint with publish instructions

## Free Masterclass Header and Featured In Hierarchy — 2026-09-15

- [x] Inspect the current masterclass header, Featured In strip, physician authority-card order, footer, and focused regression coverage
- [x] Remove the top logo and call-now header without changing its homepage or other-route usage
- [x] Place the rotating purple Featured In strip directly above Dr. Al-Deek’s authority card in the symptom-first introduction
- [x] Add the MedMethod Direct logo and accessible Call Now number to the masterclass footer
- [x] Preserve the symptom-first opening, on-demand video, booking actions, pricing accordion, marquee motion, routes, and tracking
- [x] Add focused regression coverage for the requested visual ordering and retained footer contact access
- [x] Validate desktop/mobile hierarchy, logo and phone accessibility, video and booking visibility, 274 tests across 58 files, TypeScript, production build, and masterclass/home route health
- [x] Save and prepare delivery of the reorganized masterclass hierarchy checkpoint with publish instructions

## Free Masterclass Top Context Banner — 2026-09-15

- [x] Inspect the current masterclass introduction and focused regression coverage for the top-banner insertion point
- [x] Add the compact rounded pink-to-purple `Free 45-Minute On-Demand Masterclass` banner above the symptom hook
- [x] Add the supporting `Because You Deserve to Know.` subtitle without introducing live-webinar language
- [x] Preserve the symptom-first hierarchy, Featured In strip, authority card, video, booking paths, pricing accordion, footer, routes, and tracking
- [x] Add focused regression coverage for the approved banner and subtitle
- [x] Validate desktop/mobile first-screen hierarchy, video visibility, booking preservation, 274 tests across 58 files, TypeScript, production build, and masterclass route health
- [x] Save and prepare delivery of the on-demand masterclass banner checkpoint with publish instructions

## Live Facebook Domain Verification Detection — 2026-09-15

- [x] Inspect the published apex, www, and Manus deployment-domain HTML for the exact `facebook-domain-verification` meta tag
- [x] Compare the live HTML with `client/index.html` and the latest published checkpoint state
- [x] Identify that Facebook receives crawler-specific Express HTML, which lacked the verification tag even though the React document head includes it
- [x] Add the same exact verification tag to crawler-specific HTML without changing social preview, Pixel, or conversion code
- [x] Add regression coverage that protects the verification tag in Facebook’s crawler response
- [x] Validate the exact tag in local regular and Facebook-crawler HTML, focused tests, 274 full tests, TypeScript, production build, and home route health without changing Meta Pixel events or conversion tracking
- [x] Publish the crawler-response correction and recheck the exact tag in Facebook-user-agent production HTML across the canonical apex and www domains
- [x] Save and prepare delivery of the crawler-response correction checkpoint with clear Facebook retry guidance

## Homepage Patient-Volume Credibility Line — 2026-09-15

- [x] Confirm the published Facebook crawler response now includes the exact verification tag after deployment on both apex and www canonical requests
- [x] Inspect the active homepage hero and focused regression coverage for a compact credibility-line insertion point
- [x] Add `10,000+ Patients Seen` immediately above the paid and free booking choices with restrained supporting text
- [x] Preserve the doctor image, Featured In strip, booking CTAs, payment flow, care-team flow, notification behavior, and responsive layout
- [x] Add focused regression coverage for patient-proof copy and placement before booking actions
- [x] Validate live Facebook tag on apex and www crawler responses, homepage desktop/mobile hierarchy, booking visibility, 275 tests across 58 files, TypeScript, production build, and route health
- [x] Save and prepare delivery of the verified homepage credibility update with Facebook retry guidance and publish instructions

## Homepage Patient-Volume Proof Simplification — 2026-09-15

- [x] Inspect the current homepage patient-volume badge and focused test coverage
- [x] Replace the icon, border, capsule, and supporting subtext with one centered proof line: `Dr. Al-Deek has seen 10,000+ patients.`
- [x] Preserve Featured In, booking actions, payment flow, care-team flow, and responsive spacing
- [x] Validate mobile and desktop clarity, booking visibility, 275 tests across 58 files, TypeScript, production build, and homepage route
- [x] Save and prepare delivery of the verified simplified patient-volume proof with publish instructions

## Landing-Page Patient-Volume Proof — 2026-09-15

- [x] Inspect `/live-webinar2`, `/live-webinar3`, and `/free-masterclass` for compact proof-line placement and focused coverage
- [x] Add the exact single line `Dr. Al-Deek has seen 10,000+ patients.` to all three pages with no icon, badge, card, or supporting subtext
- [x] Preserve page-specific on-demand/live context, video access, Featured In, booking actions, pricing, calendar, tracking, and responsive layouts
- [x] Add focused regression coverage for copy and proof placement before the primary CTA on all three pages
- [x] Validate desktop/mobile clarity, video and booking visibility, 275 tests across 58 files, TypeScript, production build, all three routes, and current runtime logs
- [x] Save and prepare delivery of the verified three-page proof update with publish instructions

## Google Tag Manager Container Installation — 2026-09-17

- [x] Inspect the shared visitor-facing document template and confirm no existing Google Tag Manager container is installed
- [x] Add the supplied `GTM-KMBG6HSR` bootstrap script directly after the required document character-set declaration, ahead of existing third-party scripts
- [x] Add the supplied `GTM-KMBG6HSR` noscript iframe immediately after the opening visitor-facing body tag
- [x] Add focused regression coverage for the unique container ID and required head/body placements
- [x] Run focused and full validation, build, route checks, and save a publishable checkpoint

## Landing-Page Patient-Volume Proof Update — 2026-09-17

- [x] Update the exact proof line to `Dr. Al-Deek has seen 50,000+ patients.` on `/live-webinar2`, `/live-webinar3`, and `/free-masterclass`
- [x] Preserve the homepage proof line and all layouts, CTA placement, video, booking, payment, calendar, and tracking behavior
- [x] Update focused regression coverage for all three requested landing pages
- [x] Run focused and full validation, route checks, and production build; then save a publishable checkpoint
- [x] Confirm in the preview browser that all three requested landing pages render one visible `Dr. Al-Deek has seen 50,000+ patients.` line before their primary next-step action

## Homepage Patient-Volume Proof Update — 2026-09-17

- [x] Update the homepage proof line to `Dr. Al-Deek has seen 50,000+ patients.`
- [x] Preserve the existing simple one-line styling and placement immediately before the booking choices
- [x] Update focused homepage proof regression coverage
- [x] Run focused and full validation, homepage route and visual checks, and production build; then save a publishable checkpoint
- [x] Pass focused coverage, 277 full tests, TypeScript, production build, and HTTP 200 checks confirming exactly one `50,000+` proof line on the homepage and all three landing pages
- [x] Confirm in the preview browser that the homepage renders the updated proof line clearly above the unchanged paid and free booking choices

## Webinar Autoplay Overlay Reliability — 2026-09-18

- [x] Confirm that `/live-webinar2` and `/live-webinar3` currently autoplay muted and restart from 0:00 with sound after clicking the large overlay
- [x] Identify the smaller purple play control as the generic fallback displayed when autoplay is blocked by a browser or privacy setting
- [x] Initialize both videos muted in the rendered HTML and playback logic to maximize browser-approved autoplay reliability
- [x] Replace the generic smaller fallback with the same prominent sound-start overlay, preserving a consistent next step if autoplay is blocked
- [x] Preserve the click action that restarts the video from the beginning and enables sound
- [x] Validate focused and full tests, type checks, production build, browser autoplay and restart behavior, then save a publishable checkpoint

## Webinar Inline Playback Lock — 2026-09-18

- [x] Confirm native video controls can provide a browser path into a full-screen player despite existing inline attributes
- [x] Keep both webinar videos frame-only by removing native controls and disabling direct video pointer interaction
- [x] Reinforce inline playback before the user-triggered sound restart and immediately exit a legacy WebKit fullscreen transition if one occurs
- [x] Preserve the large purple sound-start panel and its restart-from-0:00-with-sound behavior
- [x] Add regression coverage that prohibits native controls and preserves inline playback safeguards
- [x] Run focused and full validation, browser interaction checks, and production build; then save a publishable checkpoint

## Webinar Lead Ad Attribution — 2026-09-18

- [x] Confirm the webinar registration form is a GoHighLevel iframe, so DOM-based External Tracking cannot inspect its submitted fields
- [x] Forward paid-ad UTM fields and click identifiers from the webinar landing URL into the hosted GoHighLevel form URL on both live webinar pages
- [x] Label each submission with a separate GoHighLevel Source value for `/live-webinar2` or `/live-webinar3`, without replacing the ad attribution fields
- [x] Add focused source-level regression coverage and an operating guide with the exact Meta Ads Manager tracking template
- [x] Validate the website, verify forwarded iframe URLs in the browser, save a checkpoint, and provide the one required GoHighLevel Source-field step

## External Blog Destination — 2026-09-20

- [x] Set `https://drjumanaaldeek.com/blog` as the single canonical destination for site-owned Blog calls to action
- [x] Route the prior `/blog` index and individual `/blog/:slug` article URLs to the external blog so older internal links remain functional
- [x] Update the shared homepage and secondary footers, legacy navigation, and blog-section calls to action to point directly to the new destination
- [x] Add regression coverage for the direct links and legacy route redirect
- [x] Run focused and full validation, HTTP redirect checks, save a checkpoint, and confirm publishing status

## Homepage Booking Flow Revision — 2026-09-21

- [x] Put the free 15-minute care-team call in the primary/first booking position on the desktop hero and mobile sticky action row; move the 45-minute physician visit to the secondary position without changing either action’s copy, subtext, destination, or calendar behavior.
- [x] Route only the homepage physician action directly to the secure $50 checkout step, retaining the complete reusable intake flow for all other entry points. The checkout-first path safely collects the minimal existing payment-record identity details before secure card fields initialize.
- [x] Add the approved checkout sentence directly above payment fields: `Make your $50 deposit now to lock in your appointment.`
- [x] Replace the care-team confirmation’s former `Your Free Call Is Confirmed.` headline with the existing scheduled-call sentence, promoted into the same bold serif headline treatment; preserve the confirmation icon, label, expectations box, disclaimer, CTA, tracking, and absence of paused calendar UI.
- [x] Validate with focused coverage (29 tests), full suite (289 tests across 63 files), TypeScript, production build, HTTP 200 route checks for homepage, care-team, confirmation, webinar, and masterclass routes, desktop interaction checks, and 375 px mobile screenshots.

## Homepage Two-Step Physician Booking — 2026-09-21

- [x] Replace the homepage-only checkout-first physician action with a two-step path while retaining the complete reusable nine-step intake flow for all other entry points.
- [x] Add Step 1 of 2 with only Name, Email address, and Phone number; validate all three values before payment initialization so the payment forms always receive the required patient identity data.
- [x] Add Step 2 of 2 to the existing $50 secure deposit screen, retain the exact approved deposit sentence above the payment fields, and provide Back navigation that preserves entered contact details.
- [x] Match both new progress labels to the existing uppercase step-indicator treatment: `STEP 1 OF 2` and `STEP 2 OF 2`.
- [x] Preserve homepage layout, desktop/mobile booking-action order, payment/referral flow, calendar behavior, webhooks, tracking, and all non-homepage intake paths.
- [x] Validate focused coverage (28 tests), full suite (291 tests across 63 files), TypeScript, production build, route HTTP 200 checks, desktop contact-to-payment browser flow, back navigation, and 375 px mobile homepage review without initiating a real payment.

## Payment Screen Clarity Refinement — 2026-09-21

- [x] Replace repetitive deposit language with a concise scheduling-focused payment headline: `Reserve Your Appointment & Choose Your Time`.
- [x] State clearly that the $50 deposit is paid today and that the next screen presents Dr. Al-Deek’s calendar to choose the preferred date and time.
- [x] Retain the total first-visit price, remaining-balance timing, and 24-hour full-refund policy while removing duplicate deposit/hold-your-spot language.
- [x] Preserve the two-step booking flow, payment fields, Stripe/PayPal behavior, referral logic, calendar transition, payment webhooks, tracking, and all existing page styling.
- [x] Validate focused coverage (21 tests), full suite (291 tests across 63 files), TypeScript, production build, critical route HTTP 200 checks, and desktop/mobile visual review without submitting a payment.

## Care-Team Confirmation Copy Refinement — 2026-09-21

- [x] Shorten the confirmation headline to `Your Free 15-Minute Call Is Scheduled.` while retaining the existing serif font, size, weight, and responsive two-line treatment.
- [x] Add a clear text-message confirmation reminder directly below the headline: `Please reply to the text message you'll receive to confirm your spot.`
- [x] Add a plain-text calendar reminder beside the existing appointment-detail reminder: `Don't forget to add this appointment to your calendar.`
- [x] Preserve the icon, discovery-call label, expectations card, general-information-only disclaimer, CTA, Schedule tracking, redirect destination, and the explicitly paused/absent Add-to-Calendar UI.
- [x] Validate focused coverage (4 tests), full suite (291 tests across 63 files), TypeScript, production build, critical route HTTP 200 checks, and desktop/375 px mobile visual review.

## Appointment Thank-You Calendar Reload Repair — 2026-09-23

- [x] Change the completed $50 deposit handoff to a full document navigation to `/thank-you` after the established GHL payment webhook, matching the reliable state reached by a manual refresh.
- [x] Prioritize the existing Dr. Al-Deek GHL calendar iframe with eager loading so calendar initialization begins immediately on the thank-you page.
- [x] Preserve the payment confirmation content, existing GHL calendar URL, payment/referral behavior, scheduled-charge behavior, tracking, and all unrelated booking flows.
- [x] Add regression coverage for the fresh payment handoff and eager appointment-calendar embed; validate focused tests, 293 full tests across 63 files, TypeScript, production build, critical route HTTP 200 checks, and mobile/desktop thank-you review.

## Tracking Payload Cleanup — 2026-09-24

- [x] Audit source-owned GTM, dataLayer, and Meta confirmation tracking, plus the published GTM container runtime; no condition-specific `content_name` or `content_category` values were present in the published container.
- [x] Standardize both webinar Lead dataLayer payloads to the neutral metadata `content_name: "Webinar Registration"` and `content_category: "Lead"`, while preserving their existing event names, confirmation routes, visible content, and Meta standard Lead event.
- [x] Keep direct Meta confirmation calls parameter-free and preserve all URL paths, booking/payment flows, GTM installation, and public page copy.
- [x] Validate focused tracking tests, 296 full tests across 64 files, TypeScript, production build, critical route HTTP 200 checks, and a production-source scan showing no condition-specific tracking payload values.

## Full On-Demand Masterclass Recording — 2026-09-27

- [x] Upload the supplied 65-minute H.264/AAC masterclass recording and a frame from the session as its web poster to secure project storage.
- [x] Update only `/free-masterclass`; the homepage, `/live-webinar2`, and `/live-webinar3` remain unchanged.
- [x] Replace the temporary preview source and preview label with the full recording, accurately label the page as an on-demand masterclass, and state that it includes the recorded live Q&A with Dr. Al-Deek.
- [x] Add accessible, visible playback-speed choices—0.75x, 1x, 1.25x, and 1.5x—while retaining native video controls and inline playback.
- [x] Validate focused coverage, 297 full tests across 64 files, TypeScript, production build, storage asset availability, desktop/mobile visual review, live player metadata, speed switching to 1.5x, and HTTP 200 checks for the masterclass plus unaffected critical routes.

## Masterclass Static Video Placeholder — 2026-09-27

- [x] Remove the full recording player and all playback-speed controls from `/free-masterclass` while keeping its dedicated URL and the rest of its page structure intact.
- [x] Retain a static visual frame from the supplied recording as the placeholder, with clear non-interactive `Masterclass Recording Coming Soon` language and accurate recorded-Q&A context.
- [x] Preserve the homepage, webinar landing pages, booking paths, pricing, payment flows, care-team flows, tracking, Featured In section, and page design.
- [x] Validate focused coverage, 297 full tests across 64 files, TypeScript, production build, route HTTP 200 checks, and desktop/mobile visual review.

## Video-First Masterclass Variant — 2026-09-27

- [x] Create a separate, concise `/masterclass` page without changing the original `/free-masterclass` page.
- [x] Place only the on-demand label, concise video promise, and full-width static recording placeholder above the fold; move booking choices, pricing, and Featured In below it.
- [x] Preserve the established physician intake action, care-team booking link, pricing, legal framing, and patient-volume proof; suppress the floating social-proof notification so the video area remains distraction-free.
- [x] Validate focused coverage, 299 full tests across 65 files, TypeScript, production build, HTTP 200 checks for the alternate/original masterclass and critical routes, and desktop/mobile visual review.

## Video-First Masterclass Featured In Refinement — 2026-09-27

- [x] Replace the alternate `/masterclass` page’s plain gray logo grid with the established purple gradient Featured In marquee.
- [x] Restore the full eight approved white publication marks and the asset-readiness gate before continuous rotation begins.
- [x] Preserve the video-first page hierarchy, original `/free-masterclass` page, booking/payment/tracking flows, and all unrelated routes.
- [x] Validate focused coverage, 299 full tests across 65 files, TypeScript, production build, critical route HTTP 200 checks, desktop/mobile review, and verified marquee readiness/movement.

## Video-First Masterclass Perimenopause Messaging — 2026-09-27

- [x] Add `Perimenopause` to the main `/masterclass` video-first headline so women 35+ can immediately recognize the page as relevant before menopause begins.
- [x] Add perimenopause to the page’s search description while retaining the minimal video-first hierarchy, booking paths, original `/free-masterclass` page, and all unrelated flows.
- [x] Validate focused coverage, 299 full tests across 65 files, TypeScript, production build, critical route HTTP 200 checks, and desktop/mobile visual review.

## Video-First Masterclass Streamlined Booking — 2026-09-27

- [x] Update only the `/masterclass` physician appointment action to bypass the reusable long intake.
- [x] Reuse the proven two-step payment entry: Name, Email, and Phone (required by payment processing), followed by the existing secure $50 deposit screen and calendar handoff.
- [x] Preserve the complete intake for all other entry points, plus the care-team action, payment providers, referral rules, tracking, original `/free-masterclass` page, and unrelated routes.
- [x] Validate focused coverage, 299 full tests across 65 files, TypeScript, production build, critical route HTTP 200 checks, and browser walkthrough through contact details and initialized secure payment fields.

## Video-First Masterclass Complete Pricing — 2026-09-27

- [x] Keep the `/masterclass` page video-first by placing all additional pricing information inside the existing collapsed `See Full Pricing Details` accordion.
- [x] Add the $199 first visit, $50 deposit/$149 remaining split, $150 pay-as-you-go follow-up, and $50/month ongoing-care option with included services.
- [x] Add estimated monthly weight-loss medication and hormone-therapy ranges plus shipping/local-pharmacy fulfillment information.
- [x] Preserve compliance by using neutral FDA-approved medication labels rather than prescription brand names and include the required compounded-medication and testosterone disclosures.
- [x] Preserve the streamlined masterclass booking flow, rotating Featured In strip, original `/free-masterclass`, payment/referral/tracking behavior, and unrelated routes.
- [x] Validate focused and compliance coverage, 300 full tests across 65 files, TypeScript, production build, critical route HTTP 200 checks, and collapsed/expanded desktop plus mobile page review.

## Asynchronous Care Landing Page — 2026-09-27

- [x] Adapt the supplied standalone `LandingPage.html` into the existing React/Vite application without changing existing public pages or flows
- [x] Register the isolated `/asynchronous` route and suppress unrelated social-proof popups on that route
- [x] Preserve the supplied physician-led landing-page hierarchy, care paths, pricing, process, sample chat, FAQ, and responsive visual system
- [x] Rebuild the supplied assessment as an 11-screen client-side prototype with path-specific hormone, weight, and combined-care questions
- [x] Keep the prototype non-submitting: no payment, network request, database write, or persistence; display explicit prototype notices and prevent collection of real medical/payment information
- [x] Upload and use the supplied logo and physician portrait through project storage
- [x] Add compliant compounded-medication disclosures and neutral FDA-approved medication labels while preserving the intended prototype pricing flow
- [x] Validate 305 tests across 66 files, TypeScript, production build, HTTP 200 on `/asynchronous` and five critical routes, desktop/mobile full-page screenshots, and the full 11-screen assessment through its completion state

## Asynchronous Prototype Review Refinements — 2026-09-27

- [x] Clarify that the $49 occurs once at the checkout step; remove the second-charge impression from the results-step button
- [x] Show member ($50) and non-member ($150) follow-up video-visit prices side by side
- [x] Put medical weight care first in both the page cards and assessment choices to match the weight-led headline
- [x] Add verified trust signals: Board-Certified DO, licensed in 12 states, and LegitScript certification
- [x] Replace the vaginal cream vial illustration with a tube illustration
- [x] Move keyboard focus into each dialog, trap focus while open, close with Escape, and restore focus to the opening control
- [x] Confirm the React implementation already uses stored image assets and contains no embedded `data:image` payloads or MyAlloy links
- [x] Keep placeholder pharmacy-rate labels and compounded-treatment copy visibly marked for pharmacy/legal approval before launch
- [x] Validate 309 tests across 66 files, TypeScript, production build, critical route HTTP checks, desktop/mobile visual review, and browser focus entry/restoration

## Masterclass YouTube Recording — 2026-09-28

- [x] Replace the `/masterclass` coming-soon placeholder with the supplied YouTube recording `n-jYhuCP5Vg`
- [x] Use YouTube’s privacy-enhanced embed, keep playback in the existing responsive frame, and retain native fullscreen, captions, quality, and playback-speed controls
- [x] Preserve the concise page hierarchy, booking actions, pricing accordion, rotating Featured In strip, and original `/free-masterclass` page
- [x] Delete the supplied 1.08 GB MOV and the 1.08 GB local web conversion, freeing 2.01 GiB; retain only the small poster still used by `/free-masterclass`
- [x] Remove every site reference to the obsolete uploaded video object so it is no longer loaded or served by the website
- [x] Validate the public YouTube metadata and embed endpoint, 309 tests across 66 files, TypeScript, production build, five critical route checks, and desktop/mobile player rendering

## Masterclass Video-First Headline — 2026-09-28

- [x] Replace the `/masterclass` headline with `Finally. A Doctor Who Understands Menopause & Weight Loss.`
- [x] Add the approved supporting line connecting perimenopause, hormones, metabolism, medical weight loss, and real questions from women 35+
- [x] Preserve the Free On-Demand Masterclass banner, YouTube player, booking actions, pricing, Featured In strip, and all unrelated routes and flows
- [x] Validate focused coverage, 309 full tests across 66 files, TypeScript, production build, `/masterclass` HTTP 200, and desktop/mobile visual review

## Masterclass Social Share Preview — 2026-09-28

- [x] Create a dedicated 1200×630 branded social image with the Free On-Demand Masterclass label, menopause/metabolism/weight-loss headline, Dr. Al-Deek portrait, and Watch Free play treatment
- [x] Upload the share image to project storage and confirm public PNG delivery at exactly 1200×630
- [x] Add page-specific title, description, canonical URL, Open Graph, and Twitter Card metadata to `/masterclass`
- [x] Add the same route-specific metadata to the crawler middleware so Facebook, Messenger, iMessage, WhatsApp, LinkedIn, X, Slack, and other preview crawlers no longer receive homepage metadata
- [x] Preserve the Facebook domain-verification tag and all visible page content, paths, booking flows, tracking, and unrelated route metadata
- [x] Validate 312 tests across 66 files, TypeScript, production build, crawler HTML, public image delivery, and critical route HTTP checks

## Masterclass Social Preview Deduplication — 2026-09-28

- [x] Confirm the duplicate was caused by Apple/iMessage-style clients receiving the homepage Open Graph image in the initial SPA HTML and then seeing the masterclass image added during React hydration
- [x] Keep one masterclass social image in the initial `/masterclass` HTML for both crawler and normal browser user agents
- [x] Remove client-side Open Graph/Twitter image insertion from the masterclass React page so hydration cannot create a second preview image
- [x] Limit the full-HTML metadata replacement to `/masterclass`; preserve the homepage and all unrelated route metadata
- [x] Verify raw homepage HTML still has its original image while raw and hydrated `/masterclass` HTML each have exactly one `og:title`, `og:image`, `og:url`, and `twitter:image`
- [x] Validate 313 tests across 66 files, TypeScript, production build, Facebook verification coverage, and critical route HTTP checks

## Webinar 2 October 28 Schedule — 2026-09-30

- [x] Set `/live-webinar2` to Wednesday, October 28, 2026 at 7:30 PM Eastern Daylight Time (`2026-10-28T19:30:00-04:00`), including the visible date and countdown target.
- [x] Update its companion `/webinar-registration-confirmed` page to Wednesday, October 28 at 7:30 PM EDT.
- [x] Leave `/live-webinar3`, `/live-webinar3-confirmed`, form routing, playback, tracking, and other pages unchanged.
- [x] Verify 23 focused tests, 313 total tests, TypeScript, production build, HTTP 200 on the two affected routes and their companion variants, and mobile/desktop preview layouts.
- [x] Document the external handoff: the GoHighLevel registration form, reminder workflows, and webinar meeting still need an October 28 at 7:30 PM EDT update by their owner. The HighLevel connector is currently disabled; no provider-side changes were made or implied.

## Webinar 2 Compact Brand Mark — 2026-09-30

- [x] Add the existing approved MedMethod Direct logo centered directly above the gradient webinar banner on `/live-webinar2`, without creating a full navigation header or changing booking actions.
- [x] Keep the logo small and the spacing compact on mobile and desktop, preserving the event date, countdown, video, and registration form.
- [x] Update source regression coverage and validate 16 focused tests, 313 full tests across 66 files, TypeScript, production build, four route checks, and mobile/desktop preview layouts.

## Masterclass Video Replacement — 2026-09-30

- [x] Replace the YouTube ID on `/masterclass` with the user-provided `UNYMLkd61z8` only; keep the privacy-enhanced in-page player and its speed, caption, and quality controls.
- [x] Verify YouTube oEmbed identifies the replacement as Dr. Jumana Al-Deek's “Menopause, Metabolism & Medical Weight Loss: A New Approach to Health After 35+”.
- [x] Confirm the rendered masterclass contains exactly one iframe with the new ID and none with the retired ID; mobile layout remains intact.
- [x] Validate 35 focused tests, 313 full tests across 66 files, TypeScript, production build, and HTTP 200 on the masterclass and adjacent critical routes.

## Masterclass Full-Width Banner — 2026-09-30

- [x] Replace the compact rounded Free On-Demand Masterclass pill with a full-width pink-to-purple row at the top of `/masterclass`, matching the user-approved reference direction.
- [x] Keep the same white banner wording, hero headline, subtext, new YouTube recording, booking actions, pricing and all other pages unchanged.
- [x] Review desktop and 375px mobile layout; keep the video prominent on the first mobile screen.
- [x] Validate 5 focused tests, 313 full tests, TypeScript, production build and four critical routes.

## Masterclass Patient Booking Call to Action — 2026-09-30

- [x] Replace the soft booking-section headline with the owner-approved “Want to Become a Patient?” and add the 45-minute Dr. Al-Deek visit explanation.
- [x] Add the explicitly owner-confirmed “100% virtual care · Available in 17 states” line on `/masterclass` only, without implying a guaranteed treatment outcome.
- [x] Preserve the original physician deposit and free care-team CTAs, pricing, player, social proof, and tracking.
- [x] Narrowly scope compliance regression coverage to this explicit page exception; the shared navigation and locations still say 12 states and have not been changed here.
- [x] Verify 17 focused tests, 314 full tests, TypeScript, production build, HTTP 200 on four critical routes, and desktop/mobile booking-section layout.
- [x] Document the separate follow-up: obtain the approved list of 17 covered states (and whether DC is counted separately) before reconciling older sitewide 12-state claims and intake eligibility rules; this page-copy task does not change those systems.

## Masterclass Booking Copy Simplification — 2026-09-30

- [x] Remove the specific supporting sentence beginning “Start with a 45-minute visit” from the `/masterclass` patient-booking section.
- [x] Retain “Want to Become a Patient?”, 100% virtual/17-state wording, patient proof, both booking options, payment/referral paths, and all other page content.
- [x] Validate 5 focused tests, 314 full tests, TypeScript, production build, four critical route checks, and mobile visual spacing.

## Masterclass Watch-First Hook — 2026-09-30

- [x] Replace the doctor-first hero headline with a visible two-line video-first hook: “Watch the 45-minute masterclass” followed by “Weight Loss, GLP-1s & Hormones—Finally Explained.”
- [x] Explain that the full recording also contains a recorded live Q&A; the last transcript timestamp is about 57 minutes, so 45 minutes is a rounded learning hook rather than an exact full-player runtime.
- [x] Add a restrained “Press play to watch free” cue immediately above the existing YouTube embed; leave its video ID, native controls, booking CTAs, pricing, tracking, and unrelated pages unchanged.
- [x] Validate 47 focused tests, 314 full tests, TypeScript, production build, four route HTTP checks, and mobile/desktop visuals with the player visible in the first screen.

## Masterclass Under-Video Copy Cleanup — 2026-09-30

- [x] Remove the YouTube player-settings instruction and the separate “Educational content only” paragraph directly beneath the `/masterclass` video.
- [x] Keep the Dr. Al-Deek presenter line, the footer medical-evaluation qualifier, the video/player, physician and care-team booking actions, pricing, and unrelated routes intact.
- [x] Validate 17 focused tests, 314 full tests, TypeScript, production build, four route 200 checks, and mobile layout.

## Masterclass Lean Hero and Authority Line — 2026-09-30

- [x] Remove the redundant “Watch the 45-minute masterclass” line beneath the existing Free On-Demand Masterclass banner; make “Weight Loss, GLP-1s & Hormones—Finally Explained.” the sole, larger main headline.
- [x] Remove Dr. Al-Deek’s repeated name from the hero support text while retaining the recorded live Q&A context.
- [x] Consolidate physician identification and credentials under the player: Dr. Jumana Al-Deek, DO, board-certified family physician focused on perimenopause, menopause, metabolic health and medical weight loss. Avoid suggesting separate specialty board certification.
- [x] Keep the exact patient proof and physician booking-button attribution intact for clarity; leave the video, payment, care-team, pricing, tracking and other pages unchanged.
- [x] Validate 17 focused tests, 314 full tests, TypeScript, production build, four route 200 checks, and desktop/mobile first-screen player visibility.

## Masterclass Booking Eyebrow Removal — 2026-09-30

- [x] Remove “Ready when you are” above “Want to Become a Patient?” on `/masterclass` and the now-unused heading top margin.
- [x] Preserve the heading, proof, virtual-care line, both booking actions, pricing and the rest of the page.
- [x] Validate 5 focused tests, 314 full tests, TypeScript, production build, four routes and mobile layout.

## Masterclass Watch-First Content Order — 2026-09-30

- [x] Make the main headline fit three lines on 375px and 320px screens and replace the support paragraph with the approved physician/proof line; remove “Press play to watch free.”
- [x] Keep the existing YouTube player immediately below the hero; it is entirely visible in the initial 375×812 and 320×700 viewports without scrolling.
- [x] Copy the `/live-webinar2` What You’ll Learn headings, seven-item checklist, order, and section markup/style unchanged; replace its registration action with a separate “Watch the Free Masterclass” button that scrolls to the player and respects reduced-motion preference.
- [x] Move the existing Dr. Al-Deek bio beneath the learning action, then put the existing rotating Featured In strip immediately beneath the bio and above the booking section.
- [x] Add the requested bridge line above “Want to Become a Patient?” while retaining the physician and care-team buttons, price disclosure, virtual/17-state copy, patient proof, pricing details and footer.
- [x] Verify real browser watch-button scroll from below the list to the player (top at 0, URL unchanged), mobile and desktop visual review, 315 tests across 66 files, TypeScript, production build, and HTTP 200 on five critical routes.
- [x] Note that the copied webinar checklist intentionally retains its exact “LIVE Q&A” wording on this on-demand recording, per the explicit verbatim-copy request.

## Clean Masterclass Video Poster — 2026-09-30

- [x] Replace the initial YouTube iframe thumbnail with the current video’s uploaded poster and one large brand-colored, keyboard-accessible play button.
- [x] Load the same privacy-enhanced YouTube embed only after clicking play, with autoplay permitted; preserve native playback speed, captions, quality, and full-screen controls once playing.
- [x] Keep video inside the original responsive frame; verify the URL remains `/masterclass`, the poster disappears, and the iframe uses `UNYMLkd61z8` after click.
- [x] Adjust poster positioning so its title is not cropped on mobile; review 375px preview and desktop rendering.
- [x] Validate 315 tests across 66 files, TypeScript, production build, five routes returning HTTP 200, and public poster delivery at HTTP 200.

## Masterclass Patient-Proof Color — 2026-09-30

- [x] Restore the existing brand-purple `#7a1e7e` and bold emphasis to “50,000+ patients” in the concise hero proof line on `/masterclass`.
- [x] Keep all other proof-line words, mobile layout, poster and video behavior, learning section, booking flow and other pages unchanged.
- [x] Verify mobile visual treatment, 315 tests across 66 files, TypeScript, production build, and `/masterclass` HTTP 200.

## Masterclass Mobile Inline YouTube Playback — 2026-09-30

- [x] Preserve YouTube's `playsinline=1` setting and keep the click-to-load video inside the existing responsive frame.
- [x] On touch/mobile activations, pass `fs=0` to hide YouTube's fullscreen control, remove iframe fullscreen permission and omit picture-in-picture; keep those options on desktop.
- [x] Verify a simulated mobile activation retains the `/masterclass` URL and loads the iframe inside its existing frame with `fs=0`, no `allowfullscreen`, and no picture-in-picture; desktop activation retains `fs=1` and fullscreen permission.
- [x] Validate 315 tests across 66 files, TypeScript, production build, and five critical routes at HTTP 200.
- [x] Document the limitation: on iPhone, an external app's embedded browser can force the native fullscreen controller when its own WKWebView does not allow inline media playback; site code cannot override that host-app setting. Check on the actual affected browser after publish.

## Masterclass Learning Label Size — 2026-09-30

- [x] Increase only the `/masterclass` “What You’ll Learn” label one responsive type step (12→14px mobile, 14→16px larger screens); keep the copied webinar checklist content, order and remaining styling intact.
- [x] Verify 18 focused tests, 315 full tests, TypeScript, production build, four HTTP 200 routes, and a full 375px mobile layout review.

## Masterclass Native YouTube Player Restoration — 2026-09-30

- [x] Remove the site-owned poster and purple play overlay that caused a second YouTube tap; render the current `UNYMLkd61z8` privacy-enhanced YouTube embed immediately on `/masterclass`.
- [x] Keep the video in the same responsive frame and preserve inline/mobile fullscreen preferences (`playsinline=1`, `fs=0` on touch/narrow screens); leave booking, pricing, copy, tracking and other pages unchanged.
- [x] Verify that the first visible play control belongs to YouTube, and one click enters YouTube playback/loading without a second site-owned button; native title/channel/watch controls are expected to reappear.
- [x] Review 375px mobile initial screen and validate 315 tests across 66 files, TypeScript, production build and five critical route HTTP 200 checks.

## Live-Webinar Centered Brand Logo — 2026-10-01

- [x] Reuse the exact homepage MedMethod Direct logo asset, centered above the existing Live on Zoom / RSVP banner on `/live-webinar` only.
- [x] Keep its footprint compact (`h-8` mobile, `h-9` larger screens) without adding a navigation bar or changing the video, webinar copy, registration, or other routes.
- [x] Validate 20 focused tests, 316 full tests across 66 files, TypeScript, production build, four critical route HTTP 200 checks, and first-screen mobile/desktop previews.

## Live-Webinar Tagline-Free Logo — 2026-10-01

- [x] Match the homepage treatment by clipping the same approved centered MedMethod Direct logo asset to hide only the “Feel Like Yourself Again” tagline below the wordmark on `/live-webinar`.
- [x] Preserve the logo position and webinar layout, video, CTA, form, tracking and other routes.
- [x] Verify the wordmark alone on mobile and desktop, 8 focused tests, 316 full tests, TypeScript, production build and four route HTTP 200 checks.

## Live-Webinar Logo Size Refinement — 2026-10-01

- [x] Increase the centered MedMethod Direct wordmark one size step (`h-9` mobile; `h-10` desktop), preserving the homepage-style tagline clip.
- [x] Review first-screen mobile and desktop proportions and retain the banner, headline, video and registration hierarchy.
- [x] Validate 8 focused tests, 316 full tests, TypeScript, production build and four critical routes at HTTP 200.

## Supplements Standalone Store Preview — 2026-10-01
- [x] Import the supplied coded store as `/supplements` on the existing MedMethod Direct project, preserving its visual design, six-product catalog, hash navigation, filters, cart, and demo checkout rather than recreating them as React components.
- [x] Move 11 unique embedded images to project storage; the standalone HTML now references `/manus-storage/` assets instead of base64 images. Retain the supplied pink-to-purple styling and responsive layout.
- [x] Serve the standalone document at `/supplements` and `/supplements/` in development and production; preserve existing SPA, booking, payment, webinar, pixel, and GTM flows. Allow crawlers to read the page's own metadata, including Facebook verification.
- [x] Keep the page `noindex,follow` with explicit sample-product/pricing, draft-policy, and demo-only disclaimers. There is no real order, payment/card field, shipping, or API submission; demo cart is local browser storage.
- [x] Align one research heading phrase with the existing sitewide compliance guard (`featured reference products` rather than `brand-name products`), with no design or interaction change.
- [x] Validate 320 tests across 67 files, TypeScript, production build, desktop/mobile (1280px/375px) visual and interaction QA, all six product images, no horizontal overflow, no browser JS errors or `/api/` requests from demo checkout, and development/production route HTTP 200 plus crawler metadata.
- [x] Store preview published after owner review; a real sales launch would separately require confirmed products and image rights, supplier inventory, shipping/tax rules, approved claims and final policies, and payment/fulfillment integration. Do not connect this demo to existing medical payment or booking flows.

## Supplements Preview Dropdown Alias — 2026-10-02
- [x] Register `/supplements` alongside the existing React routes solely for preview route discovery; redirect any in-app navigation to the original standalone document. Do not rebuild the supplied store or change its payment/demo behavior.
- [x] Add a regression check for the route alias and direct Express serving.
- [x] Validate 321 tests across 67 files, TypeScript and production build; browser navigation from the SPA opens the original store document, route HTTP 200 remains intact, and the supplied HTML/server route are unchanged from the published checkpoint.

## Masterclass Presenter Photo — 2026-10-02
- [x] Place the user-supplied family photo directly below the unchanged Dr. Al-Deek presenter line on `/masterclass`, before the existing Featured In strip; preserve video-first order, copy, booking, tracking, pricing and other pages.
- [x] Optimize a centered 1100×1100 WebP crop (158 KB, no EXIF), keep the original upload untouched, and serve the photo from `/manus-storage/` rather than storing media in the repo.
- [x] Confirm faces and full family remain visible at 375px and 1280px; verify no overflow, asset HTTP 200, 322 tests across 67 files, TypeScript, build, and critical route responses.

## Masterclass Q&A Replay Copy — 2026-10-02
- [x] Change only the final `/masterclass` learning item to “LIVE Q&A Replay with Dr. Jumana Al-Deek” and “Watch people like you get answers from a menopause & medical weight loss specialist.” Keep `/live-webinar2` wording unchanged.
- [x] Confirm mobile and desktop text wrapping with no overflow, focused and full Vitest suites, TypeScript, production build, and masterclass HTTP 200.

## Homepage Hero Photo Reliability — 2026-10-03
- [x] Confirm homepage responds HTTP 200. Reproduce the live portrait successfully in current mobile Chromium; visitor’s screenshot shows a genuine broken-image state, but the intermittent cause cannot be proven from one browser session.
- [x] Replace the shared hero portrait’s 2 MB PNG (delivered as `application/octet-stream`) with the exact same full-frame photo optimized to a 94 KB WebP delivered as `image/webp`. Prioritize loading for mobile and desktop; preserve layout, copy, tracking, booking and payment flows.
- [x] Confirm image decoding and mobile/desktop screenshots with no overflow, new asset HTTP 200 with image MIME, 323 tests across 67 files, TypeScript, production build, and critical route HTTP 200 checks.
- [ ] Publish the checkpoint to put this reliability fix on the live site; the previous PNG remains in the live page until publication.

## Weight-Loss & Menopause Imported React Page — 2026-10-12
- [x] Inspect ZIP HANDOFF/README and exact checksums, site framework/router/header/footer/styles; obtain owner approval for this existing-project integration, shared shell differences, Explore navigation and noindex prototype treatment.
- [x] Add `/weight-loss-menopause` as a lazy-loaded real React component, not a new project, standalone redirect or iframe. Preserve supplied markup, copy, section order, seven GLP-1/five HRT cards, prices/supplies, six testimonials, phone animation, estimator, app tabs, FAQ and sticky CTA behavior.
- [x] Upload five exact transparent HRT PNGs and all 28 unique embedded images to this project's asset storage; preserve bytes/composition and keep media outside the repo. New page uses only new project paths. HRT media remain centered contain on #F4F0E9.
- [x] Scope imported CSS/reset/variables/reduced-motion/keyframes to page content. Scope DOM queries and clean up timers, listeners, observers and animation frames on unmount. Preserve hero text-line centering and responsive alignment/tap targets.
- [x] Use shared header with local anchors and Muse intake CTA, omit page-specific state banner. Restore original ZIP footer on this page only per subsequent owner confirmation; keep original purple styling, MMD Weight Loss wordmark, four section anchors, disclosures and copyright. Shared footer on other pages and Explore link remain unchanged.
- [x] Add neutral title/description/canonical/social metadata and noindex,follow in React and direct/crawler metadata; omit sitemap pending finalized content and launch approval.
- [x] Browser tests pass at 320, 375, 768, 1024, 1440px: image decode, no horizontal overflow, hero centering, default GLP-1, HRT hides entire estimator, restoration/slider, five app tabs, FAQ, sticky rules and SPA navigation away/back. Screenshots reviewed.
- [x] Focused 37 tests, TypeScript and build passed. Full suite: 328 passing, 2 failing, 68 files/330 tests. Initial configuration failures cleared on rerun; no configuration changes were made.
- [ ] Resolve prior sitewide compliance policy conflict before claiming complete validation: supplied Wegovy/Zepbound, Sexual Health and meal/workout-plan text is expressly prohibited by existing tests. Supplied compounded disclosure also lacks the site's exact required wording. No guard weakened or supplied wording removed; owner decision needed.
- [ ] Public publishing is NOT authorized. Save draft checkpoint and give Preview for review; Git connection unchanged.
- [x] Final focused validation: 44 tests across import/crawler/masterclass suites; TypeScript/build passed. Fresh production server (unused port 3197) serves the correct route title/canonical/noindex and existing routes return 200. Verified all five HRT storage responses match original ZIP bytes exactly. Verified masterclass computed typography unchanged after visiting the new page and that prototype noindex is removed on navigation away.

## Weight-Loss & Menopause Original Footer Restoration — 2026-10-12
- [x] Obtain explicit confirmation and restore ZIP footer on this page only. Main section markup and current header unchanged byte-for-byte; no shared component, stylesheet, payment or intake edits.
- [x] Compare rendered footer text and four link destinations exactly with ZIP; check purple styling, no overflow, 44px link targets, sticky CTA absence near footer, treatment toggle and navigation to homepage at 375/768/1440px. Visual review passed.
- [x] Validate 48 focused tests, TypeScript, production build and Preview HTTP 200. Full suite remains 328 pass/2 known compliance failures; no new regressions and no compliance guards changed.
- [x] Save as a new unpublished checkpoint; do not publish this footer update automatically.

## Weight-Loss & Menopause Start Your Visit Intake URL — 2026-10-12
- [x] With explicit owner confirmation, update every Start Your Visit CTA on `/weight-loss-menopause` only—header, hero, estimator, pricing, privacy and mobile sticky—to `https://intake.medmethoddirect.com/`.
- [x] Verify 7 rendered mobile-menu/page links and 6 desktop/page links target the approved URL, with no remaining Muse destination on this page; `/masterclass` did not receive the new URL.
- [x] Validate 37 focused tests, TypeScript and production build. Full suite remains 328 pass/2 previously documented compliance conflicts, no new failures; save as unpublished checkpoint.


## Weight-Loss Intake Static Prototype Import — 2026-10-13
- [x] Import the supplied `MMD-Weight-Loss-Intake-Website.zip` into this existing MedMethod Direct project without touching `/` or replacing React pages.
- [x] Preserve the two original documents as page-isolated static routes: `/weight-loss-intake` (original `index.html`) and `/intake/` (original `intake/index.html`). The supplied layout, header/footer, interactions, responsive CSS, inline SVG icons, and page-specific scripts remain in the standalone documents rather than the React/global stylesheet.
- [x] Extract all 31 unique embedded images (3.91 MB total) without transforming their pixels, upload them to this project’s storage, and replace every inline `data:image` reference. Source documents now contain zero base64 image URLs (88 KB landing document and 323 KB intake document).
- [x] Keep all four supplied support files at their matching static paths: `/weight-loss-intake/ui-polish.css`, `/weight-loss-intake/ui-polish.js`, `/intake/ui-polish.css`, and `/intake/ui-polish.js`; preserve an updated route-local `manus-routes.json` for the two approved paths.
- [x] Change all five supplied landing-page `Start your visit` links to `/intake/`; do not change existing homepage, booking, payment, care-team, checkout, or patient workflows.
- [x] Mark both prototype pages `noindex,follow`, give them their direct canonical URLs, and pass social crawlers through to the standalone documents so generic homepage metadata cannot replace it. Add redirect-only App aliases strictly for WebDev Preview route discovery—those aliases full-navigate to the original documents, not a rebuilt React page.
- [x] Validate: 35 focused tests; TypeScript; production build; development and fresh-production HTTP 200 for both routes plus four polish files; crawler metadata; phone (375px), tablet (768px), desktop (1440px) browser QA; image decode; mobile menu/app tabs; landing-to-intake navigation; local initial intake progression without entering/submitting personal data; no PayPal/Stripe/API integration request; and navigation back to the existing homepage with no imported-style leakage.
- [ ] Full suite status remains 328 passing/2 failing across 70 test files. Both failures are the same pre-existing `legitScriptCompliance` failures at the saved baseline from the earlier `/weight-loss-menopause` import. The new supplied static package intentionally preserves additional phrases incompatible with that guard (brand names, `meal plan`, and `brand-name` wording). It remains noindex/prototype-only; a separately approved compliance/content review is required before public launch. No supplied wording or compliance guard was changed in this import.


## Intake Consent Checkbox Repair — 2026-10-13
- [x] Reproduce the live `/intake/?prefill=demo` failure: both final consent checkboxes were rendered disabled whenever the currently open disclosure state did not include both `Possible side effects` and `Serious risks`; the disabled Continue button in the reported screenshot was therefore expected from the defective condition.
- [x] With owner approval, update only the imported `/intake/` document: record the two default-open required disclosures as read, retain that read state if the user collapses them, and keep both final checkbox controls usable.
- [x] Make the two final choices mutually exclusive: selecting consent clears decline and enables Continue; selecting decline clears consent, displays the existing cannot-continue explanation, and keeps Continue disabled. Do not submit, store, transmit, activate, or alter PayPal/Keragon/API behavior.
- [x] Add regression coverage and validate 6 focused tests, TypeScript, production build, fresh-production static serving/noindex, and non-submitting desktop/mobile browser QA. Browser QA confirms collapsed disclosures do not disable controls, consent/decline choices are exclusive, consent enables Continue, decline blocks it, and no integration request occurs.
- [x] Full suite remains 334 passing/2 failing across 69 files—the same previously documented compliance guard failures from the earlier imported weight-loss prototypes; no new test failure introduced.
- [x] Save this approved repair as an unpublished checkpoint; no live publication is authorized.

## Intake Keragon Delivery + $49 PayPal Payment — 2026-10-13
- [x] With explicit owner approval, turn `/intake/` from a static UX-only payment screen into an approved secure flow: deliver the completed intake to Keragon **before** a $49.00 one-time PayPal card order is created; do not store intake submissions on this server.
- [x] Add an admin-only **Intake Delivery** tab at `/admin/settings` with a write-only `KERAGON_WEBHOOK_URL` field. It requires a public HTTPS URL, encrypts the saved value using AES-256-GCM, never returns plaintext to the browser, and supports replacement/removal. Database migration `0012_early_sway.sql` created and applied the `intake_delivery_settings` table.
- [x] Add server-only PayPal endpoints that read the existing enabled PayPal provider plus active sandbox/live mode and credentials from Admin Settings. Browser card fields receive only a PayPal client token; an HMAC-signed, 30-minute approval token binds capture to the server-created order. No card number, expiry, CVV, PayPal secret, or Keragon URL is exposed to the page.
- [x] Guard the sequence: absent/failed/timed-out Keragon delivery prevents order creation and explicitly states that the card has not been charged. A successful delivery followed by declined/abandoned payment leaves the unpaid intake with Keragon, as approved. The form copy now explains this pre-payment delivery order accurately.
- [x] Keep a safe non-charging fallback if inline PayPal card fields are unavailable; it offers retry instead of the prior incomplete hosted-checkout path that could not preserve signed capture authorization.
- [x] Validation: migration applied successfully; 12 focused tests plus static-JS parsing and TypeScript passed; mobile synthetic QA reached the payment screen with fake/demo data and initiated only client-token loading (no order/capture); direct order guard returned the missing-`KERAGON_WEBHOOK_URL` error without charging; fresh production build served `/intake/`, `/weight-loss-intake`, `/masterclass`, and `/` with HTTP 200 and retained the payment guard.
- [ ] Before a real submission can proceed, an authorized admin must enter the exact Keragon endpoint in **Admin Settings → Intake Delivery**. Do not add the URL to source code or browser config. Current `noindex,follow` status remains unchanged.
- [ ] Full suite: 339 passing / 2 failing across 70 files. Both failures are the pre-existing, separately documented `legitScriptCompliance` conflicts from imported weight-loss content; the new payment setting introduced no additional full-suite failure. No compliance guard was weakened.
- [x] Save as unpublished checkpoint `085f9d12` only; public publishing remains unapproved.

## Intake Immediate Final Consent Choices — 2026-10-13
- [x] With explicit owner approval, remove only the `/intake/` final-step prerequisite that required opening “Possible side effects” and “Serious risks” before either checkbox could be selected.
- [x] Keep all disclosure accordions unchanged and available to read. Keep mutually exclusive choices: consent enables Continue; decline clears consent, shows the existing cannot-continue notice, and leaves Continue disabled.
- [x] Validate 7 focused tests, TypeScript, static-JavaScript parsing, mobile and desktop browser flows, production build, and fresh-production HTTP 200 smoke checks. On both viewports, controls are enabled before disclosures are opened.
- [x] Full suite remains 339 passing / 2 known imported-content compliance failures; no new failures. Save an unpublished checkpoint only; do not publish automatically.

## Intake PayPal Card-Field Initialization — 2026-10-13
- [x] With explicit owner approval, fix `/intake/` Sandbox card fields that displayed `clientToken must be a valid JSON Web Token`.
- [x] Root cause: the PayPal identity endpoint supplied an opaque value while the loaded Web SDK v6 `createInstance` requires a JWT when using `clientToken`.
- [x] Keep Admin Settings as the source of truth for enabled provider, mode and saved credentials. The browser now receives only the selected public `client_id` and invokes Web SDK v6 with `clientId`; the selected Client Secret remains server-only for order creation and capture.
- [x] Verify the Sandbox endpoint returns only `client_id` and `environment` with no secret; browser QA rendered all four PayPal-hosted secure fields, no initialization errors, and issued no order/capture POST. Focused tests (11), TypeScript, production build, and fresh production route/config smoke tests passed.
- [x] Full suite remains 339 passing / 2 separately documented imported-content compliance failures; no new failure. Save an unpublished checkpoint only; do not publish automatically.

## Intake Payment POST Origin Diagnostic — 2026-10-13
- [x] With explicit owner approval, add a non-delivering `POST /api/paypal/orders/preflight` diagnostic. It does not read settings, contact Keragon, create an order, capture payment, or return request contents; it only returns byte count and configured maximum.
- [x] Add a JSON parser error boundary immediately after the 50 MB parsers. Malformed JSON now returns structured HTTP 400, oversized bodies return HTTP 413, and unrelated errors continue through Express.
- [x] Diagnosis: a clearly synthetic tiny live order POST returned a Cloudflare origin 502 in about 2.5 seconds—before any Sandbox order was created—while the local preview reached the expected Keragon configuration guard. This points to the production origin/proxy POST path, not the entered test card or PayPal SDK credentials.
- [x] Validate 12 focused tests, TypeScript, production build, local and fresh-production synthetic preflight (HTTP 200), plus malformed JSON (HTTP 400). Full suite remains 340 passing / 2 separately documented imported-content compliance failures; no new failure. Save as an unpublished checkpoint only.

## Intake Specific Checkout Error Response — 2026-10-13
- [x] With explicit owner approval, change only caught safe application failures on `/api/paypal/orders` from HTTP 502 to HTTP 422. Production proxies now preserve the JSON error rather than replacing it with a generic Cloudflare gateway page.
- [x] No Keragon payload, credentials, order/capture sequence, payment amount, or card-field handling changed. A synthetic local request returned HTTP 422 with the exact missing-`KERAGON_WEBHOOK_URL` configuration message and no order/delivery/card data.
- [x] Validate 13 focused tests, TypeScript and production build. Full suite remains 341 passing / 2 separately documented imported-content compliance failures; no new failure. Save as an unpublished checkpoint only.

## Intake Keragon App-Secret Delivery Source — 2026-10-13
- [x] With explicit owner approval, use the verified project `KERAGON_WEBHOOK_URL` secret as the primary pre-payment delivery destination; retain the encrypted Admin Settings Intake Delivery URL only as a server-side fallback.
- [x] Keep both values server-only. Neither destination is embedded in the static intake, returned from an API, logged, or exposed in browser output.
- [x] Run one clearly marked synthetic Sandbox validation: Keragon accepted the test payload and PayPal prepared an order; no capture occurred and no charge was made.
- [x] Validate 13 focused tests, TypeScript, production build, and fresh-production client-config/preflight checks. Full suite remains 341 passing / 2 separately documented imported-content compliance failures; no new failure. Save as an unpublished checkpoint only.

## Shared Treatment Catalog + Price Update — 2026-10-14
- [x] Create `shared/treatmentCatalog.json` as the single source of truth for the owner-approved GLP-1 and HRT medication names, displayed prices, supply terms, current product images, and the intake’s first `I'm not sure — I would like a recommendation` choice.
- [x] Add a generated browser-safe catalog (`client/public/treatment-catalog.js`) and generation step run automatically before development and production builds. `/weight-loss-intake` and `/intake/` now render their GLP-1 cards from that catalog at runtime; `/weight-loss-menopause` imports the same JSON directly and renders both its GLP-1 and HRT medication cards from it. No duplicate medication price list remains on these three page paths.
- [x] Update GLP-1 everywhere it appears in those flows: Compounded Semaglutide `$129` + `1-month supply`; Compounded Tirzepatide `$149` + `1-month supply`; Compounded Liraglutide `$115` + `1-month supply`; Wegovy® – Direct from NovoCare® `$349/month`; Wegovy Pill® – Direct from NovoCare® `$199/month`; Zepbound® KwikPen – Direct from LillyDirect® `$299/month`; Foundayo® Pill – Direct from LillyDirect® `$149/month`.
- [x] Update the `/weight-loss-menopause` HRT list everywhere it appears: Estradiol Tablets `$29` + `1-month supply`; Estradiol Patch `$99` + `1-month supply`; Micronized Progesterone Pill `$69` + `3-month supply`; Vaginal Estrogen Cream `$79` + `2-month supply`; PT-141 Injection `$179` + `1-month supply`; Vaginal Estrogen Cream + PT-141 `$258` + `1-month supply`; Estriol Face Cream `$119` + `1-month supply`; Eye Cream `$89` + `1-month supply`; GHK-Cu + Biopeptides Cream `$109` + `1-month supply`; Advanced Cell Repair Serum `$119` + `1-month supply`; Emerald Cream `$99` + `1-month supply`; Low-Dose Minoxidil Pill `$84` + `3-month supply`.
- [x] Remove Estradiol Gel (Divigel) and the Spironolactone + Biotin + Minoxidil Combination Pill from rendered cards, selection/review data, and page-visible source content. The unused imported estradiol-gel storage asset is intentionally retained only as non-rendered source-media provenance; it is not shipped into any medication card.
- [x] Format compounded and HRT medications with their price followed by the supply on its own line; brand-name GLP-1 items show only `$___/month`. No changed card uses the phrase `per month`.
- [x] Validate: 18 focused regression tests across catalog, static intake, and menopause page coverage; TypeScript; production build; fresh production HTTP 200 for `/weight-loss-intake`, `/intake/`, `/weight-loss-menopause`, `/treatment-catalog.js`, and `/`; desktop (1440px), tablet (768px), and phone (375px) browser QA with seven GLP-1 landing cards, seven GLP-1 menopause cards, twelve HRT cards after switching panels, and seven main-intake selection cards. All current product images decoded with no browser errors/resource failures, no horizontal overflow, and no form submission/payment/delivery activity during QA.
- [ ] Full suite status: 346 passing / 1 failing across 71 files. The only failure is the previously documented `legitScriptCompliance` guard reacting to the owner-approved imported prototype medication brand content; the shared-catalog change introduced no additional failing test. The guard was not weakened.
- [x] Saved as unpublished checkpoint `a4ed0bb9`; no public deployment was requested or performed.

## Intake Apple Pay Option — 2026-10-14
- [x] Add an Apple Pay option to `/intake/` checkout only, beside the existing PayPal-hosted card fields. No other route, form, booking flow, or payment page receives the Apple Pay component.
- [x] Use PayPal Web SDK v6’s `applepay-payments` component and a native Apple Pay session. The option is rendered only when all three conditions succeed: secure context, the visitor’s Apple device/browser reports Apple Pay availability, and the selected PayPal account reports `applepay` eligibility. Unsupported browsers retain the card-only experience without an empty Apple Pay placeholder.
- [x] Use the existing secure $49 order/capture boundary for Apple Pay. Before Apple Pay authorization, the approved intake is sent to Keragon through the existing server-only destination; the new delivery payload records only `payment.method: "apple_pay"` (or `"card"`), never a card number, CVV, Apple Pay token, or wallet details. The server does not write form answers or payment method data to its database.
- [x] Preserve the selected Admin Settings PayPal environment and browser-safe public Client ID. Apple Pay validates the merchant through PayPal, submits its encrypted native token through PayPal’s `confirmOrder`, then uses the existing signed approval token and server-side capture endpoint. No PayPal secret or Apple merchant credential is exposed to the static page.
- [x] Validate: 15 focused tests; TypeScript; production build; production direct-route smoke checks (`/intake/`, `/weight-loss-intake`, `/`, `/masterclass` all HTTP 200); static-bundle parsing; and mobile browser QA. A deterministic no-charge browser test confirmed the Apple Pay control is hidden for an unsupported browser, visible/enabled for a simulated eligible Apple device after checkout acknowledgement, starts the native sheet, completes merchant validation, and creates **zero** `/api/paypal/orders*` requests during the test.
- [x] Full suite: 347 passing / 1 failing across 71 files. The sole failure is the previously documented `legitScriptCompliance` assertion against the owner-approved imported brand medication prototype content; this update introduced no additional failure.
- [ ] Before Apple Pay can appear to real customers and complete real payments, enable Apple Pay for the active PayPal account and register `medmethoddirect.com` in PayPal’s Apple Pay/domain configuration. The live check confirms `/.well-known/apple-developer-merchantid-domain-association` currently returns the normal website HTML, not Apple’s required merchant-domain association file. That Apple-provided verification file has not been added because it must come from the approved PayPal/Apple configuration flow.
- [ ] Save as an unpublished checkpoint only; do not publish.

## Intake Demo Checkout Always Uses Sandbox — 2026-10-15
- [x] With explicit owner approval, force only `/intake/?prefill=demo` through the saved **Sandbox** PayPal Client ID, SDK endpoint, order creation, capture, and pre-payment Keragon payload—even when Admin Settings has Live selected.
- [x] Keep normal `/intake/` controlled exclusively by the protected Admin Settings mode. The server, not a browser-only condition, makes the mode decision for both client configuration and orders. A demo request therefore cannot initiate a Live order or capture.
- [x] Preserve test labeling: demo delivery is `is_test: true`, the issued approval token is Sandbox-bound, and the existing demo banner/confirmation behavior remains unchanged. No real or synthetic capture was submitted during validation.
- [x] Validate: 16 focused tests, TypeScript, static-bundle parsing, production build, and no-charge browser QA. With Admin Settings currently Live, normal configuration returned `environment: live`, while demo configuration returned `environment: sandbox`; actual demo browser progression rendered four Sandbox-hosted card frames, loaded only `www.sandbox.paypal.com` SDK resources, made no Live SDK request, and made zero payment POSTs.
- [x] Full suite: 348 passing / 1 failing across 71 files. The sole failure is the documented pre-existing `legitScriptCompliance` assertion against owner-approved imported prototype medication brand content; this update introduced no additional failure.
- [x] Saved as unpublished checkpoint `87ac0dfb`; not published.

## Intake Confirmation Next Steps — 2026-10-15
- [x] Add a temporary page-local `What happens next` panel to the paid `/intake/` confirmation state, positioned after the existing $49 safety-net notice and immediately above the unchanged `Start over` button.
- [x] Use the approved interim onboarding copy: `1. Check your inbox and spam folder`; `2. Open the link in the email`; `3. Create your account and set your password`. The final copy can be replaced later without changing payment, Keragon delivery, confirmation, or account behavior.
- [x] Match the supplied visual reference with three numbered mint/lime circles, a connecting vertical line, strong readable copy, responsive wrapping, and page-scoped styles. The panel is semantic (`section`, labelled heading, ordered list) and does not affect any other site route.
- [x] Validate: 9 focused static-intake tests, TypeScript, production build, static-bundle parsing, and phone (375px) plus desktop (1440px) confirmation-screen browser QA through the existing non-payment success-state rendering. All three steps render above Start over with no horizontal overflow. No data delivery, payment order, capture, or external request was triggered by visual QA.
- [x] Full suite: 349 passing / 1 failing across 71 files. The only failure remains the documented `legitScriptCompliance` assertion against owner-approved imported brand medication prototype content; this confirmation-only update introduced no additional failure.
- [x] Saved as unpublished checkpoint `d8c43e13`; not published.

## Apple Pay Live Domain Verification File — 2026-10-15
- [x] Stage the exact user-provided Apple/PayPal association file as `client/public/.well-known/apple-developer-merchantid-domain-association` without modifying its signed contents (9,094 bytes; SHA-256 `cdb19c18ab558f50994fb98413eaad9d495b552a2fdf07505e4fb4f5777e4969`).
- [x] Add an explicit Express `GET /.well-known/apple-developer-merchantid-domain-association` route before crawler/static fallback. It returns the supplied file as `text/plain`, `Cache-Control: no-store`, rather than an HTML page; this is necessary because standard Express static handling ignores dot-directories.
- [x] Validate the exact route in development and a freshly built production server: HTTP 200, `Content-Type: text/plain; charset=utf-8`, 9,094 bytes, and exact byte-for-byte SHA-256 match to the supplied file. The production build contains `dist/public/.well-known/apple-developer-merchantid-domain-association`.
- [x] Validate 10 focused tests, TypeScript, and production build. Full suite: 351 passing / 1 failing across 72 files; the only failure remains the documented pre-existing `legitScriptCompliance` assertion against owner-approved imported prototype medication brand content.
- [x] Saved as unpublished checkpoint `90efd559`; not published. Publication remains required before `https://medmethoddirect.com/.well-known/apple-developer-merchantid-domain-association` can change from the current website fallback response and PayPal can register the Live domain.

## Intake Confirmation Portal-Onboarding Copy — 2026-10-15
- [x] Replace only the temporary three-step paid-confirmation wording on `/intake/`, preserving the existing numbered timeline, position above `Start over`, and all payment, Keragon, account, and delivery behavior.
- [x] Use the approved copy exactly: **Check your email** — `for our welcome message and Patient Portal link.`; **Create your account** — `by setting your username and password, then log in.`; **Go to Forms & Questionnaires in the portal** — `Sign and complete the remaining required forms.`
- [x] Keep each title visually distinct from its supporting line while preserving responsive wrapping, the dark-theme color treatment, numbered markers, and no horizontal overflow.
- [x] Validate: 9 focused tests, TypeScript, production build, static-bundle parsing, and non-payment success-state browser QA at 375px and 1440px. All three approved instructions render before `Start over` at both widths.
- [x] Full suite: 351 passing / 1 failing across 72 files. The sole failure remains the documented `legitScriptCompliance` assertion against owner-approved imported prototype medication brand content; this copy-only update introduced no additional failure.
- [x] Saved as unpublished checkpoint `0f144e7a`; not published.

## Intake Apple Pay Black Button Across Themes — 2026-10-15
- [x] Keep `/intake/` Apple Pay visibility eligibility-only, as approved: unsupported devices or unavailable PayPal Apple Pay methods do not receive a misleading payment control.
- [x] Make the eligible native `Buy with Pay` control explicitly solid black in both light and dark checkout themes, with the native `buy` type, black style, full available width, a 52px touch target, and pill radius. The card form, $49 amount, eligibility gate, merchant validation, Keragon delivery, and payment capture behavior remain unchanged.
- [x] Correct light-theme divider/status colors separately from the black native button; restore the existing light-on-dark treatment under the dark theme media query.
- [x] Validate: 18 focused static-intake/payment tests, TypeScript, production build, and a no-charge mocked Apple Pay browser check. In both 390px light and dark contexts, an eligible control is visible at 52px height with `background: rgb(0, 0, 0)`, native `buttonstyle="black"`, and `type="buy"`. No order/capture/delivery request was made.
- [x] Full suite: 352 passing / 1 failing across 72 files. The only failure remains the documented `legitScriptCompliance` assertion against owner-approved imported prototype medication brand content; this styling-only change introduced no additional failure.
- [x] Saved as unpublished checkpoint `6e1b6227`; not published.

## Intake Native Apple Pay White Label Repair — 2026-10-15
- [x] Fix the root cause of the light-theme black rectangle: Safari exposes `ApplePaySession` natively before the Apple JavaScript SDK has registered the `apple-pay-button` custom element. The prior loader incorrectly treated the native session as proof that the visible button element was ready.
- [x] Load/verify the Apple JavaScript SDK until `customElements.get('apple-pay-button')` confirms the native component is registered. The eligible button now uses Apple’s actual `buttonstyle="black"`, `type="buy"`, localized native control, which supplies the required white `Buy with Pay` label.
- [x] Apply Apple-supported JavaScript button sizing properties plus the Safari CSS fallback: `-webkit-appearance: -apple-pay-button`, `-apple-pay-button-type: buy`, `-apple-pay-button-style: black`, full width, 52px height, and the existing pill radius. Eligibility-only visibility, the $49 amount, card flow, merchant validation, Keragon delivery, and capture boundary are unchanged.
- [x] Validate: 18 focused static-intake/payment tests, TypeScript, production build, static parsing, a no-charge merchant-validation click path, and eligible light/dark checkout QA. Both theme contexts now verify a visible 52px black native button with `buttonstyle="black"` and `type="buy"`; no payment order or capture was created.
- [x] Full suite: 352 passing / 1 failing across 72 files. The lone failure remains the documented `legitScriptCompliance` assertion against owner-approved imported prototype medication brand content; this native-button repair introduced no additional failure.
- [x] Saved as unpublished checkpoint `ce7363a3`; not published.

## Weight-Loss Intake LegitScript Footer Seal — 2026-10-15
- [x] Add the user-supplied LegitScript verification link and certified seal only to the lower-right of the `/weight-loss-intake` static landing-page footer, beside the existing copyright/prototype line. No shared footer, `/intake/`, `/weight-loss-menopause`, homepage, checkout, or payment flow was changed.
- [x] Preserve the supplied checker URL, image source, accessible title/alt text, and 73×79 desktop display size. The new-tab link includes `noopener noreferrer`; the page-scoped responsive footer layout reduces the seal proportionally to 61px wide on narrow phones to prevent clipping.
- [x] Validate: 11 focused route/footer tests, TypeScript, production build, fresh production `/weight-loss-intake` smoke test (HTTP 200 with seal present), and desktop/mobile browser review. The external seal image returned HTTP 200 `image/png`; it is right-aligned beside the copyright copy and fully visible in both responsive layouts.
- [x] Full suite: 353 passing / 1 failing across 72 files. The lone failure remains the previously documented `legitScriptCompliance` assertion against owner-approved imported prototype medication brand content; this footer-only update introduced no additional failure.
- [x] Saved as unpublished checkpoint `f4f53d80`; not published.

## Weight-Loss & Menopause LegitScript Footer Seal — 2026-10-15
- [x] Add the supplied LegitScript Certified seal only to the lower-right of the original purple footer on `/weight-loss-menopause`, alongside its existing copyright/prototype copy. The shared footer, `/weight-loss-intake`, `/intake/`, homepage, pricing, checkout, and payment behavior remain unchanged.
- [x] Preserve the checker URL, external seal source, accessible title/alt text, 73×79 desktop dimensions, and safe new-tab attributes. Page-scoped CSS scales the image to 61px wide on narrow phones without clipping or altering other page styles.
- [x] Validate: 18 focused tests, TypeScript, production build, external seal response (HTTP 200 `image/png`), desktop/mobile preview review, and fresh production-browser rendering at 1440px and 375px. The rendered checker link and loaded dimensions are correct in both layouts.
- [x] Full suite: 353 passing / 1 failing across 72 files. The lone failure remains the previously documented `legitScriptCompliance` assertion against owner-approved imported prototype medication brand content; this footer-only update introduced no additional failure.
- [x] Saved as unpublished checkpoint `32144c0f`; not published.

## Landing-Page Footer Legal Menus — 2026-10-15
- [x] Copy the homepage footer’s Patient Login, Terms, Privacy, HIPAA Notice, Subscription & Refunds, Shipping, and Accessibility links to the end of the original footers on `/weight-loss-intake` and `/weight-loss-menopause` only.
- [x] Reuse the exact homepage destinations, retain the external Patient Login link’s safe new-tab attributes, preserve both page-specific LegitScript seals and their existing footer copy, and use page-scoped responsive styling so all links remain readable and usable on phones.
- [x] Validate: 19 focused tests passed; TypeScript passed; production build passed; direct production routes `/weight-loss-intake`, `/weight-loss-menopause`, `/`, and `/masterclass` all returned HTTP 200; four desktop/mobile browser checks confirmed all seven destinations, correct row order after the seal/copyright area, no horizontal overflow, and readable wrapping.
- [x] Full suite: 354 passing / 1 failing across 72 files. The sole failure remains the pre-existing `legitScriptCompliance` assertion against owner-approved imported prototype medication brand content; this footer-navigation update introduced no additional failure.
- [x] Saved as unpublished checkpoint `54a8ae6a`; not published.

## Intake Confirmation Step 2 Portal Wording — 2026-10-15
- [x] Update only Step 2 on the completed `/intake/` confirmation timeline: title remains `Create your account`; supporting text is now `Set your username and password, then log in to the patient portal.`
- [x] Preserve Steps 1 and 3, the surrounding completion content, the $49 safety-net copy, payment/Keragon behavior, timeline layout, and the `Start over` action.
- [x] Validate: 12 focused static-intake tests, TypeScript, production build, and non-payment confirmation-screen browser QA. The new Step 2 copy is visible above `Start over` with no horizontal overflow at 343px mobile and 760px desktop widths.
- [x] Full suite: 354 passing / 1 failing across 72 files. The only failure remains the documented `legitScriptCompliance` assertion against owner-approved imported prototype medication brand content; this text-only update introduced no additional failure.
- [x] Saved as an unpublished checkpoint; not published.

## Intake Dedicated Thank-You Route — 2026-10-16
- [x] Create the page-isolated, noindex confirmation document at `/intake/thank-you/`. It recreates the approved completed-intake content: `You’re in`, the 24-hour review note, Dr. Al-Deek messaging block, $49 safety net, all three current Patient Portal next steps, and `Start over` to `/intake/`.
- [x] Give the document its own title (`Intake Complete | MedMethod Direct`), canonical `https://medmethoddirect.com/intake/thank-you`, responsive light/dark styling, Demo/Sandbox banner only for an explicit `?prefill=demo` URL, and no intake answer, payment detail, submission ID, patient identifier, Keragon URL, API call, or tracking pixel.
- [x] Add standalone route/build/crawler/preview support: Vite outputs `dist/public/intake/thank-you/index.html`; Express serves both `/intake/thank-you` and `/intake/thank-you/`; social crawlers receive the document’s own noindex/canonical/title rather than generic SPA metadata; the preview route list has a redirect-only alias without rendering React overlays.
- [x] Redirect from the existing card and Apple Pay `onPaid` callback only after the server capture helper returns a completed result. The mocked no-charge Sandbox capture QA made one intercepted create-order and one intercepted capture response, then navigated to `/intake/thank-you/?prefill=demo`; no real PayPal or Keragon request was permitted. The legacy hosted-return `paypal=success` branch also full-navigates to the generic thank-you document, which remains non-sensitive and does not by itself assert payment verification.
- [x] Validate: 43 focused route/crawler/static-intake tests; TypeScript; production build; fresh production document and crawler checks; development HTTP 200 checks for `/`, `/intake/`, `/intake/thank-you/`, `/weight-loss-intake`, `/weight-loss-menopause`, and `/masterclass`; direct mobile (375px) and desktop (1440px) browser QA with image decode/no overflow/no API calls; explicit demo-banner check; and mocked confirmed-capture redirect QA.
- [x] Full suite: 355 passing / 1 failing across 72 files. The only failure remains the documented pre-existing `legitScriptCompliance` assertion against owner-approved imported prototype medication brand content; this confirmation-route update introduced no additional failure.
- [x] Saved as an unpublished checkpoint; not published.

## Intake Thank-You Patient Portal Guidance — 2026-10-16
- [x] Update only the dedicated `/intake/thank-you/` page’s `What happens next` sequence: (1) Check your text messages and reply to Med Method Direct; (2) Check the welcome email, create the Patient Portal account, and log in; (3) Complete required forms through Forms & Questionnaires in the right-side Patient Portal menu.
- [x] Upload the user-supplied 1200×653 WebP Patient Portal screenshot (51 KB) to this project’s media storage and place it directly below Step 3. Keep the original pixels, use accurate non-identifying alt text, responsive width, and page-local styling.
- [x] Add the approved follow-up: `Once completed, Dr. Al-Deek will review your information and get in touch with you for the next steps.` Add the Care Team callout with an accessible telephone link to `888-362-7011`.
- [x] Preserve the thank-you title/canonical/noindex metadata, demo-only banner, payment-success redirect, safety-net, doctor block, Start over action, other site pages, and no-data/no-payment behavior. This page still makes no API, Keragon, PayPal, or tracking request.
- [x] Validate: 43 focused route/crawler/static-intake tests, TypeScript, production build, responsive browser QA at 375px mobile, 390px dark mobile, and 1440px desktop, visual review, storage image decode/delivery, fresh production route HTTP 200, and crawler metadata. No horizontal overflow or API requests occurred. Full suite: 355 passing / 1 pre-existing `legitScriptCompliance` failure; the page-only content update introduced no new failure.
- [x] Saved as an unpublished checkpoint; not published.

## Weight-Loss Landing Footer Phone Links — 2026-10-16
- [x] Add a clear `Call us: +1 888-362-7011` tap-to-call link (`tel:+18883627011`) to the original footer navigation area on `/weight-loss-intake` and `/weight-loss-menopause` only. The shared site footer and all unrelated routes remain unchanged.
- [x] Use page-scoped responsive treatments consistent with each imported footer: high-contrast bordered call pills, `44px` desktop and `48px` phone touch targets, keyboard focus visibility, and the phone number emphasized within the link. The controls appear under the local footer navigation on desktop and mobile, before disclosures/seals/legal links.
- [x] Validate: 20 focused footer tests, TypeScript, production build, clean `git diff --check`, and responsive browser QA at 1440px and 375px. Both page links are visible, have the correct `tel:` target and label, remain at least 44px tall, and introduce no horizontal overflow. Fresh production browser smoke checks at 390px confirm the same behavior.
- [x] Full suite: 355 passing / 1 failing across 72 files. The sole failure remains the documented pre-existing `legitScriptCompliance` assertion against owner-approved imported prototype medication brand content; this footer-only update introduced no additional failure.
- [x] Saved as an unpublished checkpoint; not published.

## Wegovy Pill Price Correction — 2026-10-16
- [x] Change only **Wegovy Pill® – Direct from NovoCare®** in the shared treatment catalog from `$199/month` to the approved **`$149/month`**. The Wegovy® injection remains `$349/month`; all other medication names, prices, supply lines, and payment fees are unchanged.
- [x] Keep all requested routes on the same single treatment source: `/weight-loss-intake` treatment card loads the generated browser catalog; `/weight-loss-menopause` GLP-1 card imports `shared/treatmentCatalog.json`; `/intake/` selection and plan-review cards load the same browser catalog. No duplicate Wegovy Pill price list exists in those page sources.
- [x] Update the main intake’s Keragon-bound data safely: the raw `answers.treatment_interest` preserves the selected label as `Wegovy Pill® – Direct from NovoCare® — $149/month`; server delivery sanitizes it into `intake_summary` and `intake_summary_html` as `Treatment interest: Wegovy Pill - Direct from NovoCare - $149/month`. No card data, capture, or real webhook delivery was used for validation.
- [x] Price appearance confirmation: (1) **`/weight-loss-intake` selection card** — `$149/month`; (2) **`/weight-loss-menopause` GLP-1 selection card** — `$149/month`; (3) **`/intake/` treatment-selection card** — `$149/month`; (4) **`/intake/` plan review card** — `$149/month`; (5) **`/intake/` pre-payment payload / Keragon `intake_summary`** — `$149/month`. The checkout charge remains the unrelated `$49.00` consultation fee and does not display a medication price.
- [x] Validate: 32 focused catalog/static-intake/menopause/payment tests; TypeScript; production build; a stale-price audit; desktop (1440px), tablet (768px), and mobile (375px) shared-catalog browser QA (7 landing GLP-1 cards, 7 menopause GLP-1 cards, 12 HRT cards, 7 intake cards); mocked no-charge intake review/checkout QA; and fresh production HTTP 200 for `/weight-loss-intake`, `/weight-loss-menopause`, `/intake/`, and `/treatment-catalog.js`. All active catalog consumers expose `$149/month` for Wegovy Pill.
- [x] Full suite: 356 passing / 1 failing across 72 files. The only failure remains the documented pre-existing `legitScriptCompliance` assertion against owner-approved imported prototype medication brand content; this price correction introduced no additional failure.
- [x] Saved as an unpublished checkpoint; not published.

## Weight-Loss & Menopause Program-Price Card — 2026-10-17
- [x] Keep the original `Medication pricing, upfront.` GLP-1/HRT toggle and catalog markup intact for later reuse, but hide the entire visitor-facing section with both semantic `hidden` state and scoped CSS. It remains in the source and shared-catalog interactions; it is absent from visible layout, accessibility focus, and product-card rendering.
- [x] Put the approved `One program price. No surprises.` card in the same page position. It includes the exact $49 today / $49 per month message, $49 summary, refund/cancel line, all three checklist items, medication-separate note, and a `Start your visit →` CTA that retains the existing `https://intake.medmethoddirect.com/` destination.
- [x] Change only the hero CTA label to `See your options →` and its supporting line to `A few quick questions`. All other existing `Start your visit` links remain unchanged; the new program card adds its requested CTA.
- [x] Update only the `How much does medication cost?` FAQ answer to: `Medication is priced separately, and your exact medication and price are confirmed during your assessment before you're charged.`
- [x] Validate: 8 focused menopause-page tests, TypeScript, production build, clean diff check, desktop (1440px) and phone (375px) browser QA, no horizontal overflow, visible card copy/CTA, exact FAQ text, and zero visible medication cards or old pricing heading. Fresh production HTTP 200 checks passed for `/`, `/weight-loss-menopause`, `/intake/`, and `/masterclass`; crawler metadata and the built React asset contain the correct route title/noindex and new page copy.
- [x] Full suite: 357 passing / 1 failing across 72 files. The only failure remains the documented pre-existing `legitScriptCompliance` assertion against owner-approved imported prototype medication brand content; this page-only update introduced no additional failure.
- [x] Saved as an unpublished checkpoint; not published.

## Weight-Loss & Menopause Mobile-First Pricing Card Refinement — 2026-10-17
- [x] Refine only the existing visitor-facing program-price section to match the approved mobile-first reference hierarchy: a centered headline/description above one unified card with the $49 amount, membership timing, refund/cancel note, divider, three-item checklist, medication note, and centered `Start your visit →` CTA.
- [x] Preserve the exact approved copy, $49 membership details, medication-separate disclosure, existing CTA destination (`https://intake.medmethoddirect.com/`), hidden-but-retained medication grid, hero CTA/FAQ updates, shared catalog, page header/footer, and all other page sections.
- [x] Use scoped responsive styles only. The section is centered within an 860px layout; the card is capped at 820px; phone layout uses a 347px-wide card on a 375px viewport, 24px radius, a full-width CTA, readable centered summary/note, and no horizontal overflow. The page’s existing sticky header/mobile CTA were hidden only during a clean visual capture and were not changed.
- [x] Validate: 8 focused menopause-page tests, TypeScript, production build, clean diff check, development browser QA at 375px and 1440px, and a fresh production browser session at 375px. Both builds show the correct heading, `$49`, divider, three checklist items, archived grid hidden, unchanged external CTA destination, and no horizontal overflow. Full suite: 357 passing / 1 failing across 72 files; the only failure remains the documented pre-existing `legitScriptCompliance` assertion against owner-approved imported prototype medication brand content.
- [x] Saved as an unpublished checkpoint; not published.

## Weight-Loss & Menopause CTA Label Consistency — 2026-10-17
- [x] Apply confirmed copy-only update to all remaining visit CTAs on `/weight-loss-menopause`: page-specific header (desktop/mobile), program card, estimator, lower pricing section, privacy section, and mobile sticky CTA now say `See your options →`. Update the sticky accessible label to match. Hero wording and `A few quick questions` remain unchanged.
- [x] Preserve every link destination, pricing/medication copy, archived grid, layouts, and other pages. Shared Navbar source/default remains unchanged; this page passes its existing `primaryLabel` override.
- [x] Validate 8 focused tests, TypeScript, build, and no-submission browser QA at 375/768/1440px: all intake CTA labels match, arrow/CTA fit, sticky appears normally, no page overflow or JS errors. A normalized baseline comparison confirms only the approved labels/arrow changed. Fresh production HTTP 200 on new page and four existing routes. Full suite: 357 pass/1 known pre-existing compliance failure, no new failures.

This update is for an unpublished checkpoint only. No public deployment is authorized.

## Weight-Loss & Menopause Warmer Pricing Card — 2026-10-17
- [x] Apply approved styling-only refinements: soft blush fading into white behind the summary, slightly smaller brand-purple $49, lighter border/gentler shadow, and modestly tighter divider/medication-note/button spacing. Preserve centered heading, pink checks, left-aligned benefits and gradient CTA.
- [x] Keep TSX markup, every price/word/link, hero, archived grid, payment/booking behavior and all other pages unchanged. All edits scoped to the existing program-price CSS block; regression coverage added.
- [x] Validate 9 focused tests, TypeScript/build, fresh production HTTP 200 on five routes, and browser checks at 320/375/768/1440px. Screenshots reviewed; no overflow or JS errors, price color/size confirmed, 52px CTA unchanged. Full suite: 358 pass/1 known prior compliance failure; no new failures.

Save this completed styling update as a checkpoint only. Do not publish automatically.

## Weight-Loss & Menopause Exact Pre-Card Restoration — 2026-10-18
- [x] Obtain explicit approval to restore the entire page exactly to 2fc9d1e4, immediately before the medication grid was archived and the new program card was added. Restore TSX, scoped CSS and matching page regression test directly from Git, byte-for-byte; do not mix later page edits into the old layout.
- [x] Confirm page dependencies, assets, interactions, shared Navbar and treatment catalog are unchanged since the approved source checkpoint. Original drug grid, GLP-1/HRT switch, original Start your visit labels/5-10 min hero and FAQ restored; newer program-price card/refinements removed from the current page. No other page, booking, payment, secret, tracking or Git-connection changes.
- [x] Verify 10 focused tests, TypeScript/build and five fresh production route HTTP 200 checks. Browser checks at 375/1440px pass for seven GLP-1 cards, twelve HRT cards, restored estimator switching, image decode, original CTA and no overflow/errors. Full suite 356 pass/1 known previous compliance failure, no new failures.

Save the restored page as a new checkpoint only. Public publishing is not authorized.

## Weight-Loss & Menopause Drug-Card Get Started Buttons — 2026-10-18
- [x] Owner confirmed buttons-only scope. Add one full-width “Get started” gradient CTA to the reusable medication card, producing buttons on all 7 GLP-1 and 12 HRT cards. Use the existing https://intake.medmethoddirect.com/ destination with no medication auto-selection.
- [x] Preserve all pre-existing TSX markup byte-for-byte, CSS rules, card order, prices/supplies, images, GLP-1/HRT toggle, estimator, other CTAs, other pages and payment/tracking behavior. Only add the card CTA and three scoped CSS lines plus regression coverage.
- [x] Validate 8 focused tests, TypeScript, production build, 5 fresh production route HTTP 200 checks, and all 19 buttons at 375/768/1440px. Confirm exact link destination via intercepted navigation (no intake submission), white text/gradient, 44px+ touch targets, unchanged prices/supplies/order, no overflow or browser JS errors; mobile/desktop visual review passed.
- [x] Full suite: 357 pass/1 previously documented LegitScript content-policy failure, with no new regressions. Save checkpoint only; publishing is not authorized.

## Weight-Loss & Menopause Four Pictured HRT Cards — 2026-10-18
- [x] Apply the explicitly approved page-only display filter for Estradiol Tablets, Estradiol Patch, Micronized Progesterone Pill, and Vaginal Estrogen Cream. Keep their existing images, order, prices/supplies, styling and Get started buttons; Divigel remains removed.
- [x] Preserve the 12-item shared HRT catalog and intake options, seven GLP-1 cards, estimator/toggle behavior, external intake destination with no medication auto-selection, CSS/interactions, other pages, payments/tracking and Git connection. Source comparison confirms only the HRT allowlist and render source changed.
- [x] Validate 9 focused tests, TypeScript, production build, five fresh production HTTP 200 routes, and development/production browser checks at 375/768/1440px: four HRT cards/images/buttons, no placeholders, unchanged prices, correct intercepted intake navigation with no submission, working estimator, no overflow or JS errors. Desktop/mobile screenshots reviewed. Full suite: 358 pass/1 documented pre-existing LegitScript imported-prototype content failure; no new regressions.

Save this completed correction as a checkpoint only. Public publishing is not authorized.

## Weight-Loss & Menopause Wegovy Injection Card Alignment — 2026-10-18
- [x] Apply approved Wegovy-injection-only spacing correction on `/weight-loss-menopause` for multi-column layouts (621px+): match the neighboring 196px image box and reserve the neighboring price-block height so Frequency/Form, disclaimer and Get started align. Keep the image contained without cropping and keep the existing button position.
- [x] Preserve mobile layout and every other card's geometry; TSX, images, $349/month injection price, absence of a supply line, wording, CTA styling/destination, shared catalog, four-card HRT subset and all other page/payment/tracking behavior remain unchanged. Only six scoped CSS lines and one regression test were added.
- [x] Validate 10 focused tests, TypeScript/build, five fresh production HTTP 200 routes, clean diff, and development/production browser QA at 375/768/1440px. Wegovy image/price/details/note/button align within 1px of neighboring cards at tablet/desktop; original CTA position and outer card height retained. Other GLP-1 cards and mobile Wegovy geometry match the measured baseline exactly, with no overflow or JS errors. Desktop/mobile screenshots reviewed. Full suite: 359 pass/1 documented pre-existing imported-prototype compliance failure; no new regressions.

Save this completed alignment fix as a checkpoint only. Do not publish.

## Masterclass Step 2 Payment Popup Sizing — 2026-10-19
- [x] Apply the explicitly approved sizing-only enlargement to Step 2 on `/masterclass`: up to 680px wide and min(94dvh, 960px), bounded by phone safe areas. Remove only this expanded step's upward mobile offset; retain the existing outer scroll body, close/back controls and responsive containment.
- [x] Preserve Step 1, the default 480px/720px modal limits, calendar limits, homepage/other landing-page popups, all page copy, payment amounts/providers/processing, hosted field components, patient-identity handling and booking redirects. Browser regression confirms homepage Step 2 remains 480px by 720px and masterclass Back restores Step 1's original width and contact details.
- [x] Validate 23 focused tests, TypeScript, production build, five fresh production HTTP 200 routes, and no-payment browser QA at 1440x1080, 1366x900, 768x1024, 375x812 and 320x568. Blank SDK fixtures and actual PayPal hosted inputs with all checkout-order mutations intercepted confirm four fields render without clipping, the full card block is visible on desktop/tablet, and phones use only the overall popup scroll as needed. Actual hosted desktop/mobile screenshots reviewed; no order/charge/capture/webhook submission and no JS errors. Full suite: 363 passing / 1 documented pre-existing imported-prototype compliance failure; no new regressions.

Save this completed fix as a checkpoint only. Public publishing is not authorized.

## Masterclass PageView Meta Pixel — 2026-10-19
- [x] Add the supplied Meta Pixel 1589326469554181 on `/masterclass` only, using the supplied bootstrap with PageView (no Lead, Schedule, registration, purchase, custom clinical labels or patient data). Mount tracking for direct/internal navigation with a per-document script marker, matching outbound-PageView guard, and existing-pixel initialization reuse.
- [x] Add the supplied 1x1 noscript PageView image to only this route's initial HTML through the existing metadata transformation; shared document, confirmation Pixel bootstrap, and social-crawler HTML are unchanged. Disable automatic navigation PageViews/form-button auto-configuration in the masterclass installation so it does not leak automatic events to unrelated SPA pages. The current public GTM-KMBG6HSR script has no matching Meta Pixel ID/bootstrap; no GTM account changes were made.
- [x] Preserve masterclass content/JSX/styles/images/YouTube UNYMLkd61z8, booking/payment components and all other route behavior. Source comparison confirms only tracking imports/effect added to page; payment components and shared confirmation bootstrap remain byte-identical. No form submission or payment attempted.
- [x] Validate 68 focused tests, TypeScript, final production build, eight HTTP route/query/trailing-slash responses and social-crawler metadata, and development/production browser QA at 375/768/1440px. Actual Meta SDK plus fetched official pixel configuration produces exactly one intercepted PageView with the correct ID, no conversion events, one library, no horizontal overflow or JS errors. Internal navigation/remount does not duplicate it; no-JavaScript fallback sends exactly one intercepted PageView; unrelated direct routes have no new installation. Test collection requests were intercepted, not sent to Meta. Full suite: 378 passing / 1 documented pre-existing imported-prototype compliance failure; no new failures.

Save as a checkpoint only. Public publishing is not authorized.

## Care-Team Booking Confirmation Meta Pixel — 2026-10-19
- [x] Apply the confirmed supplied PageView + Lead snippet only on `/care-team-booking-confirmed` using existing Pixel 1589326469554181. Keep the existing PageView once and replace this route's Schedule conversion with Lead, with no custom event parameters. Keep all other confirmation mappings and `/masterclass` tracking unchanged.
- [x] Prevent a duplicate Lead from the old three-second SDK/image fallback race on this page only; other pages' fallback behavior remains unchanged. Preserve the existing single-install marker, page content/JSX/styles, guarded dataLayer booking signal, routes, booking/payment components and Git connection.
- [x] Validate 32 focused tests, TypeScript, final build, five fresh production HTTP 200 routes, and actual Meta SDK development/production browser QA at 375/768/1440px with collection requests intercepted. Exactly one PageView and one Lead, no Schedule/other conversions, no added custom parameters, one library/script, no overflow or JS errors; repeated installer call does not duplicate events. Source comparisons verify confirmation page, shared HTML, masterclass and payment components unchanged. No form/payment submission or test events sent to Meta. Full suite: 380 passing / 1 documented pre-existing imported-prototype compliance failure; no new failures.

Save this tracking update as a checkpoint only. Do not publish.

## Care-Team Booking Page Meta Pixel — 2026-10-19
- [x] Add the owner-confirmed `fbq('track', 'PageView'); fbq('track', 'Lead');` only on `/care-team-booking`, using existing Pixel 1589326469554181. Dedicated route-guarded installer mounts on the booking page, prevents repeated script insertion and reuses already-loaded or queued pixel initialization. No timed image fallback, custom parameters, clinical labels, or patient data. Added automatic-navigation/form-tracking guards only in this new installer to keep the addition page-scoped.
- [x] Preserve all calendar embed and confirmation redirect behavior, page copy, header/footer, layout/styles, routes, and booking/payment components. Source comparison confirms the page differs solely by one import and one tracking effect. Existing confirmation bootstrap/mapping, confirmation page, masterclass installer/page, shared shell, crawler metadata and redirect helper remain byte-identical; no changes to GTM settings, secrets or Git configuration.
- [x] Validate 45 focused tests, TypeScript, production build and five fresh HTTP200 production routes. Development/production direct-page browser checks at375/768/1440px show one PageView and one Lead, no other events/custom data, one SDK/script, unchanged calendar URL, no overflow or JS errors. Corrected QA attribution to use the active browser route because Meta redacts the transmitted page URL to the origin. Development/production internal-navigation checks confirm the exact two calls once with loaded pixel/library reused, no reinit/remount duplicates or extra homepage events; Meta may deduplicate a repeated PageView within the same document and this is not bypassed. Existing confirmation events remain unchanged. All collection requests intercepted; no actual Meta test events, calendar form submissions or payments. Full suite:393 pass/1 documented pre-existing imported-prototype compliance failure; no new failures.

Checkpoint only; do not publish this change.

## Care-Team Confirmation Lead Session Guard & URL Privacy — 2026-10-19
- [x] Apply directly per owner instruction on `/care-team-booking-confirmed` only: replace the already-present unguarded Lead with the exact parameter-free `fbq('track', 'Lead')` after the unchanged existing PageView and base initialization. New `mmd_lead_fired` sessionStorage flag stores only string `true`; skips repeats/refreshes, requires existing fbq, and fails closed if flag storage is unavailable. No second base, PageView, image fallback, value/currency or personal/clinical/matching arguments. Existing other page event installations remain unchanged.
- [x] Add confirmation-only documented manual-only `autoConfig: false` before the existing init to suppress automatic page/form metadata. Do not add init matching data or change Meta account settings. No matching fields found in tested payloads; Meta's account-level Automatic Advanced Matching setting is separate and must remain disabled by the account owner. Standard Pixel network/browser/cookie identifiers still exist; this is not a zero-data or HIPAA-compliance claim.
- [x] Prevent query/referrer data reaching the Pixel on this route: a no-store/no-referrer 302 to the identical clean path when a query or incoming referrer exists, then serve normal HTML without a loop; route-only early response script strips query/hash before GTM/Meta; bootstrap repeats the clean URL defense and fails closed if it cannot sanitize. Shared HTML file/GTM installation remains byte-identical. Other routes' HTML, referrer/query handling, booking/payment components, visible confirmation content/styles and masterclass/booking tracking remain unchanged.
- [x] Validate96 focused tests, TypeScript and production build. Full suite415 passing/1 known pre-existing imported-prototype compliance failure; no new failures. Five production HTTP200 route checks verify the HTML privacy guard appears only on the target route. Real SDK preview/production browser checks cover375/768/1440px: firstload PageView+Lead, refresh PageView only, fresh-session Lead, delayed SDK queuing, no duplicate base/script, no custom/advanced-matching data, unavailableflag storage skipping Lead but retaining PageView, query/hash/sensitive incoming referrer cleanup with no synthetic private marker on any captured Meta request, empty document.referrer, no overflow/JS errors in normal sessions, and unchanged masterclass. All collection requests intercepted; no actual Meta test events, bookings, patient data or payments sent.

Checkpoint only; do not publish. Explain exact Lead code and Meta Pixel Helper verification, including that sessionStorage is per-tab session storage and account-level matching controls were not modified.

## Care-Team Confirmation Lead + Schedule — 2026-10-19
- [x] Owner explicitly approved `PageView + Lead + Schedule` on `/care-team-booking-confirmed` only, checkpoint only. Preserved existing base/PageView/shared bootstrap byte-for-byte and existing Lead IIFE verbatim. Appended only exact parameter-free `fbq('track', 'Schedule')` behind the same route/fbq/storage-safety checks, with independent boolean-only `mmd_schedule_fired` flag so existing `mmd_lead_fired=true` does not suppress the new Schedule. Each conversion call occurs once per tab session; refresh retains only the original PageView. No Purchase, CompleteRegistration, value/currency, personal/health/matching parameters, extra pixel/base, fallback or visible content/style changes on this page. Other page event installations/maps, shared shell/GTM, URL/referrer privacy defenses, calendar/payment behavior and Meta account settings untouched.
- [x]98 focused tests, TypeScript and production build passed. Full regression417 passed/1 documented pre-existing LegitScript imported/generated-content failure; no new failures. Real-browser preview and freshly built isolated production checks at375/768/1440px observed exact first-load fbq call order PageView→Lead→Schedule, refresh PageView only, existing Lead flag migration calling only PageView+Schedule, one base/script, only true session flag values, unchanged headline/layout/no overflow/JS errors, unchanged masterclass/no Schedule flag, and5 production HTTP200 routes. All external tracking and gateway delivery blocked, no actual Meta conversions or booking/payment submissions. Temporary production server stopped automatically.
- [x] Explicit delivery caveat: these tests prove website call configuration, NOT Meta acceptance. The prior live fresh-session audit retrieved Pixel1589326469554181's real remote config with `restrictedEventNames` including Lead and Schedule (also Purchase/CompleteRegistration), and confirmed SDK suppression. No Meta restriction was removed, disabled or bypassed; this addition cannot resolve the account-side block. Previous cached-configuration delivery QA did not establish acceptance under the live restrictions. Do not publish this new update.

## Care-Team Confirmation PageView + Lead Only — 2026-10-19
- [x] Owner explicitly confirmed removal of Schedule only on `/care-team-booking-confirmed`, checkpoint only. Removed the recently added Schedule IIFE and its flag handling; restored `careTeamConfirmationLead.ts` byte-for-byte to the original protected version from0454d3ff. Existing base/init/PageView/shared bootstrap, exact parameter-free Lead, once-per-tab-session `mmd_lead_fired=true`, fbq readiness/queueing and storage-denied fail-closed behavior unchanged. No new PageView/base or Purchase/CompleteRegistration; no matching/personal/health/value/currency arguments. Prior unused Schedule flag is harmlessly left to expire; it is never read or written by this confirmation code. All other pages/events, content/styles, clean-URL/referrer defenses, calendar/payment behavior, secrets, Meta settings and Git connection unchanged.
- [x]98 focused tests, TypeScript and production build passed. Full suite417 passed/1 previously documented unrelated LegitScript prohibited-brand content assertion. Preview and freshly built isolated production browser checks at375/768/1440 observed PageView→Lead only on first load and PageView only on refresh, no Schedule/Purchase or new Schedule flag, one base/library, retained existing flags, unchanged headline and masterclass/no confirmation Lead leakage, no overflow/JS errors, and5 production routes HTTP200. All external collection and gateway requests blocked, no actual test conversions/booking/payment submissions; temporary production server stopped automatically. These checks establish website calls, not Meta acceptance. The previously identified Meta-side Lead restriction is untouched and is not resolved by this removal. Approved checkpoint only, not published.

## Care-Team Confirmation Head Pixel + Guarded Lead — 2026-10-19
- [x] Owner supplied full Pixel1589326469554181 base/PageView/Lead/noscript code for `/care-team-booking-confirmed` only, then explicitly selected Keep Lead once per session instead of unconditional Lead. Added one authoritative guarded script to this route's initial server-rendered `<head>` after the existing early URL privacy guard. Retained exact previous `careTeamConfirmationLead.ts`, `mmd_lead_fired=true`, fbq readiness/queueing, blocked-storage fail-closed behavior and manual-only autoConfigfalse/no advanced matching. Existing client installer detects the same script ID and does not add a second copy; guarded source is shared for its existing internal-navigation fallback. Added supplied PageView-only noscript image in HTML-valid body location, not invalid head image markup; inactive when JS is enabled. No Schedule/Purchase or custom/personal/health/value/currency arguments. Shared shell/GTM, route map and all other route installations, visible copy/styles, clean-URL/referrer protections, calendar/payment/secrets/Git/Meta account settings unchanged. Scope approved for checkpoint only, not published.
- [x]107 focused tests, TypeScript and production build passed; full suite426 passed/1 known pre-existing unrelated LegitScript prohibited-content assertion. Preview and isolated production real-browser375/768/1440px checks verified initial response has one head script/init, early privacy precedes it, one library/no client duplication, PageView→Lead first-load calls and PageView only refresh, unchanged heading/layout/no overflow/errors and unchanged masterclass/no confirmation script/noscript/Lead. JavaScript-disabled browser attempted exactly one supplied PageView noscript request, no Lead/dl/custom data and empty referrer. Sensitive synthetic query/hash cleaned before head Pixel initialization. Five route HTML responses HTTP200 and fallback route scope checked. All collection/gateway requests intercepted/blocked, no actual Meta conversions/booking/payment data submitted; temporary production server stopped. These are implementation/call tests, NOT Meta acceptance: previously identified remote Lead restriction is neither disabled nor bypassed by this change.

## Care-Team Confirmation Lead on Every Load — 2026-10-19
- [x] Owner explicitly confirmed Lead on every load on `/care-team-booking-confirmed` only, save and publish. Replaced only `CARE_TEAM_CONFIRMATION_LEAD_CODE` with exact `fbq('track', 'Lead');`: no Lead sessionStorage/flag reads/writes, condition, IIFE, SDK type check or storage-denied suppression. Parent confirmation-only head initializer still defines the asynchronous fbq queue, calls PageView then immediately this unconditional Lead. Old flags left harmlessly untouched, never consulted. One head/base/library with existing client duplicate-ID guard; all URL/hash/query/referrer and manual-only matching safeguards remain. Other pages/events, visible copy/layout, noscript PageView, booking/payment, secrets, Git and Meta account settings unchanged. Four related test files updated only for this new approved behavior.
- [x]100 focused tests, TypeScript and build passed; full suite419 passed/1 previously documented unrelated LegitScript content assertion. Preview and freshly built isolated production375/768/1440px browser checks observed exact PageView→Lead first-load AND refresh calls, one base/library, no new session flag, old true flags and blocked Lead-flag storage do not suppress either event; unchanged no-JS PageView fallback, masterclass and clean-URL privacy, no overflow/errors, five route HTML200s. All Meta collection/gateway requests blocked, no actual test conversions/bookings/payments sent; isolated production server stopped. These checks prove website calls, not Meta acceptance; Meta-side restriction neither removed nor bypassed.
- Publication is explicitly approved for the resulting release checkpoint. Current session's full tool list confirms no direct publish/deploy action; publication must use the website panel Publish action or an existing auto-publish configuration. Do not claim live deployment solely from saving a checkpoint. Live HTML status will be checked after save and the exact remaining UI action reported if still necessary. Historical unrelated tracker items are not in scope.

## Masterclass Apple Pay Deposit Option — completed 2026-10-20

- [x] Added Apple Pay only to Step 2 of the `/masterclass` 45-minute-visit popup when PayPal is active and its selected Sandbox/Live configuration is ready.
- [x] Runtime-gated display by Apple device/wallet capability and PayPal merchant eligibility; black button/white text; no payment order until the visitor explicitly chooses Apple Pay or card.
- [x] Uses the exact $50 deposit and requires unchecked consent for saving Apple Pay through PayPal and charging the existing $149 balance on the appointment day. Later charges use `payment_source.apple_pay.vault_id` with PayPal’s recurring merchant-initiated source; card/legacy vaults remain `payment_source.card`.
- [x] Added source-safe pending/vaulted handling, PayPal webhook-signature verification for delayed vault tokens, stable remaining-balance idempotency, and masked Sandbox/Live Webhook ID fields in Admin Settings. The matching PayPal app must subscribe to `PAYMENT.CAPTURE.COMPLETED` and `VAULT.PAYMENT-TOKEN.CREATED`; the Apple Pay option remains unavailable until that active environment’s webhook ID is saved.
- [x] Applied additive database fields for vault source, consent/readiness, and environment webhook IDs. No existing payments, card checkout, Stripe behavior, `/intake`, other pages, or public deployment changed.
- [x] Validated: 27 focused tests passed; TypeScript and production build passed; preview and built-production browser simulations passed for eligible/ineligible devices with no real payment/order/submission; `/masterclass`, `/`, `/weight-loss-menopause`, and `/intake/` production route smoke tests returned 200. Full suite: 431 passed, with one documented pre-existing `legitScriptCompliance` failure.

## Intake Family Coupon — completed 2026-10-20

- [x] Added a **Coupon code** field and Apply control above the payment fields on `/intake/` only. Normal $49 PayPal card and eligible Apple Pay checkout remain unchanged until a coupon is successfully applied.
- [x] Added the server-only, case-insensitive, whitespace-trimmed unlimited code **`family`** through `MMD_INTAKE_FAMILY_COUPON_CODE` (with the approved `family` default). The browser contains neither the configuration name nor a hardcoded valid code; validation uses a constant-time server comparison and generic invalid-code feedback.
- [x] A valid code changes only this intake checkout to **Family discount applied — $49 waived**, updates the order summary to $0.00, hides card and Apple Pay controls, retains the final accuracy/submission consent, and provides the sole in-card action **Submit intake for clinical review**. The redundant sticky checkout footer is hidden only in this waived state to prevent mobile overlap.
- [x] The waived submit endpoint revalidates the code server-side, does not read PayPal settings, does not create/capture a PayPal order, does not collect card details, and sends the existing sanitized intake exactly once to the existing server-to-Keragon delivery boundary. The delivered payment metadata is `provider: none`, `method: coupon`, `mode: waived`, `amount: 0.00`, `status: waived`, and the user is redirected to the existing `/intake/thank-you/` confirmation route. No server-side intake database storage was added.
- [x] Validated: direct server validation accepts `family` and rejects an invalid code; 24 focused tests, TypeScript, syntax validation, and production build passed. Preview and rebuilt-production browser QA at 375px and 1440px exercised invalid code, family coupon, hidden card/Apple Pay fields, $0 summary, required final consent, and one intercepted waived submission to the existing thank-you route; no real intake, Keragon delivery, PayPal order, or payment was sent. `/intake/`, `/intake/thank-you/`, `/weight-loss-intake`, `/weight-loss-menopause`, `/masterclass`, and `/` returned production HTTP 200. Full suite: 433 passed, with the same one documented pre-existing `legitScriptCompliance` failure.

## Intake Thank-You Account Details Guidance — completed 2026-10-20

- [x] Updated only Step 3 on `/intake/thank-you/` to **Complete your Account Details & Required Forms** with the approved instructions: use **My Account Details** first, then **Forms & Questionnaires** to review, sign, and submit required forms.
- [x] Replaced the prior portal screenshot with the supplied highlighted-menu image, stored at the project storage path and given descriptive alt text covering both highlighted menu items.
- [x] No intake, payment, redirect, tracking, routing, or other thank-you-page content changed. Focused regression tests (14), TypeScript, and production build passed. Desktop and mobile browser QA plus rebuilt-production checks verified the exact copy, loaded image, no horizontal overflow, no browser errors, and HTTP 200 for the thank-you, intake, landing, masterclass, and home routes. Full suite: 433 passed, with the one documented pre-existing `legitScriptCompliance` failure.

## Weight-Loss Intake Social Preview — completed 2026-10-20

- [x] Replaced the social-sharing thumbnail only for `/weight-loss-intake` with the supplied original 1734×907 (1.91:1) image. The image is stored in project storage without crop, resize, or generated replacement.
- [x] Added that page’s direct canonical, Open Graph, and `summary_large_image` Twitter tags, including matching original dimensions and descriptive image alt text. No visible landing-page content, other route metadata, payment flow, or routing changed.
- [x] Verified the preview and rebuilt production responses for normal, Facebook-style, and Teams-style user agents: each receives the same route-only image tags. The storage redirect resolves to HTTP 200 `image/jpeg`; relevant production routes return 200. Focused social metadata tests (15), TypeScript, and build passed. Full suite: 434 passed, with the one documented pre-existing `legitScriptCompliance` failure.

## Weight-Loss Intake Typography Social Banner — completed 2026-10-20

- [x] Replaced only the `/weight-loss-intake` Open Graph and Twitter social-preview asset with the newly supplied `MMDWeightLossTypographyBanner.png` in project storage. The original 1734×907 (1.91:1) PNG remains uncropped and unmodified.
- [x] Preserved the route’s canonical URL, preview title/description, native image dimensions, image alt text, and `summary_large_image` card format. No visible landing-page content, other route metadata, intake/payment behavior, tracking, or routing changed.
- [x] Verified normal, Facebook-style, and Teams-style preview responses in both preview and rebuilt production; each exposes the new route-only image metadata. The storage redirect resolves to HTTP 200 `image/png`; relevant production routes return 200. Focused tests (15), TypeScript, and build passed. Full suite: 434 passed, with the one documented pre-existing `legitScriptCompliance` failure.

## Weight-Loss Intake App-Screen Social Preview — completed 2026-10-20

- [x] Replaced only the `/weight-loss-intake` Open Graph and Twitter social-preview asset with the newly supplied app-screen image in project storage. The original 1734×907 (1.91:1) JPEG remains uncropped and unmodified.
- [x] Preserved the route’s canonical URL, preview title/description, native image dimensions, image alt text, and `summary_large_image` card format. No visible landing-page content, other route metadata, intake/payment behavior, tracking, or routing changed.
- [x] Verified normal, Facebook-style, and Teams-style preview responses in preview and rebuilt production; each exposes the new route-only image metadata. The storage redirect resolves to HTTP 200 `image/jpeg`; relevant production routes return 200. Focused tests (15), TypeScript, and build passed. Full suite: 434 passed, with the one documented pre-existing `legitScriptCompliance` failure.

## Weight-Loss Intake Free Text-Doctor Model — completed 2026-10-20

- [x] Updated only `/weight-loss-intake` to the approved asynchronous, free first doctor-conversation model: “Text a weight-loss doctor for FREE,” GLP-1 answers, complete intake then text the doctor, and the page-wide CTA “Start My Free Doctor Visit.” The page says medication costs are separate and clinical appropriateness/prescriptions are decided by Dr. Al-Deek.
- [x] Removed visible $49/month, $49-today, paid-membership, refund-offer, paid video-visit, and free-bonus-app messaging from the landing page. Reframed medication options, the three-step process, supportive-tool copy, testimonials, FAQ, what-to-expect panel, footer description, navigation, and mobile sticky CTA. Retained clinical-safety language and the shared GLP-1 catalog/prices.
- [x] Deliberately left `/intake/`, its existing payment checkout, payment/server code, routes, and the current social-share image unchanged until the separately planned intake redesign. All five page CTAs still route to `/intake/`.
- [x] Validated 1440px/768px/375px browser layouts, CTA destinations, no horizontal overflow, mobile sticky CTA, no browser errors, focused tests (16), TypeScript, production build, and built-production route/copy boundary checks. Full suite: 435 passed; the sole failure remains the documented pre-existing `legitScriptCompliance` assertion.

## Weight-Loss Intake Personal Hero Wording — completed 2026-10-20

- [x] Updated only the `/weight-loss-intake` headline from “Text a weight-loss doctor for FREE.” to “Text your weight-loss doctor for FREE.” Preserved the layout, all CTA destinations, separate medication-cost language, intake/payment behavior, and every other page.
- [x] Updated matching regression assertions. Validated focused tests (16), TypeScript, production build, whitespace, and browser QA at 1440px, 768px, and 375px with no overflow, page errors, or intake submission.

## Weight-Loss Intake Hero Brand-Palette Preview — completed 2026-10-20

- [x] Applied the supplied MMD Weight Loss palette only to the `/weight-loss-intake` hero: Warm Cream `#FAF9F5`, Deep Navy `#06264A`, Ocean Ink `#063B47`, Signature Teal `#008C95`, Soft Mint `#EAF7F1`, and Slate `#59656F`. Kept current typography, hero wording, layout, phone mockup, CTA destinations, intake/payment behavior, and all non-hero sections unchanged.
- [x] Validated all six computed colors in-browser, 1440px/768px/375px hero layouts, CTA behavior, no overflow or browser errors, focused tests (17), TypeScript, and production build. Preview only; no publication.

## Weight-Loss Intake Alternate Hero Brand System — completed 2026-10-20

- [x] Replaced the previous hero-only color preview on `/weight-loss-intake` with the newly approved guideline: Deep Navy `#061A46`, Signature Teal `#008A96`, Warm Ivory `#FFFCF5`, Soft Lavender `#E9ECF8`, and White `#FFFFFF`.
- [x] Loaded Montserrat 900 and applied the approved hierarchy only inside the hero: 900 headline, 800 CTA/eyebrow, 600 supporting copy, and 400 note/disclosure. The lavender reply surface is confined to the hero phone mockup.
- [x] Preserved hero content, layout, images, CTA destinations, intake/payment behavior, social metadata, all non-hero sections, and all other pages. Validated exact computed colors/weights, desktop/tablet/mobile no-submission browser QA, 17 focused tests, TypeScript, and production build. Checkpoint only; not published.

## Weight-Loss Intake Full Brand-System Rollout — completed 2026-10-20

- [x] Extended the approved alternate MMD Weight Loss system across the remaining `/weight-loss-intake` landing page only: Warm Ivory `#FFFCF5`, Deep Navy `#061A46`, Signature Teal `#008A96`, Soft Lavender `#E9ECF8`, and White `#FFFFFF`.
- [x] Updated non-hero backgrounds, pricing/start panel, app workspace, testimonials, header/privacy/mobile sticky CTAs, visual accents, footer, document theme color, and page-local focus/hover treatments. The hero remains the approved final option; all sections, text, images, pricing/business-model messaging, anchors, app tabs, five intake CTA destinations, and intake/payment flow are unchanged.
- [x] Validated desktop/tablet/mobile (1440/768/375px) without submission: no horizontal overflow or page errors; exact computed ivory/navy/teal/lavender colors; five intake CTAs; functional app tabs; and visible teal mobile sticky CTA. Focused suite: 18 passed; TypeScript and production build passed; built-production route/browser smoke passed for `/weight-loss-intake`, `/intake/`, and `/`. Full suite remains 437 passed with one known, unrelated `legitScriptCompliance` imported-content failure. Checkpoint only; not published.

## Weight-Loss Intake Brand-Led Doctor Presentation — completed 2026-10-20

- [x] Apply the approved brand-led direction on `/weight-loss-intake` only: preserve “Text your weight-loss doctor for FREE,” add the licensed medical weight-loss doctor supporting line, use “your doctor” in illustrative chat/medication/How it works/start-panel/FAQ copy, and replace the personal portrait/biography with “A real doctor. Care built around you.” and a neutral icon-based care panel. Remove individual credentials, book/patient-count copy, same-doctor promises and the physician-specific 24-hour guarantee; retain treating-physician identity transparency.
- [x] Hide the six named physician testimonials pending approved brand-neutral reviews, preserving their original quotes and attributions byte-for-byte. Retain approved palette, five intake CTA labels/destinations, shared medication catalog/prices, app assets/tabs, estimator, chat animation script, metadata/social image, footer/legal links and all other pages. Intake, thank-you, payment, webhook, storage and tracking code remain unchanged; the separate paid intake has not been converted to the free offer.
- [x] Validate 21 focused tests, TypeScript/build, exact content/scope review, desktop/tablet/mobile at 1440/768/375/320px in development and production, six production HTTP 200 routes, neutral animated greeting, hidden reviews, seven medication cards, five CTAs, app/estimator/FAQ/menu/sticky interactions, no overflow/errors and no submissions. Desktop/mobile visual captures reviewed. Full regression: 440 passed / 1 documented pre-existing imported-content LegitScript compliance assertion. Checkpoint only; do not publish. Existing response-time, free-offer and secure-messaging operational claims remain subject to launch verification.

## Weight-Loss Intake Step 2 Text-Messaging Copy — completed 2026-10-20
- [x] Update only the How it works Step 2 heading to “Connect with your doctor by text” and paragraph to “Your welcome text arrives instantly. Ask questions through HIPAA-compliant messaging.” Preserve all styling, neighboring steps, content, links and functionality elsewhere.
- [x] Verify the landing document is byte-identical to checkpoint ebf30212 after reversing this exact heading/paragraph replacement. Update only its matching regression assertion. Passed 21 focused tests, TypeScript, production build, 1440/768/375/320px no-submission browser checks, and desktop/mobile visual review; no overflow or JavaScript errors. This is approved marketing copy only, not a change to message delivery or a new compliance certification. Save checkpoint only; do not publish.

## Weight-Loss Intake Hero Label Removal & Centering — completed 2026-10-20
- [x] Remove the entire hero-only “MMD Weight Loss” eyebrow and its teal dot. Explicitly center the remaining hero headline and paragraphs within the existing copy column; preserve the headline wording, typography, palette, CTA and phone/two-column layout. Header and care-panel branding remain intact.
- [x] Passed 22 focused tests, TypeScript and production build; responsive browser checks at 320/375/768/874/961/1440px confirm no label, centered text within 1px, five existing intake destinations, and no overflow/errors. Desktop/mobile captures reviewed. Exact reversal of the label removal and new CSS/comment is byte-identical to 835ab35a, confirming no other document changes; the initial inverse-check whitespace mismatch was resolved without source changes. Checkpoint only; do not publish.

## Weight-Loss Intake How It Works Placement — completed 2026-10-20
- [x] Move the existing How it works section directly below Featured In on `/weight-loss-intake`: Hero → Featured In → How it works → Medication options → Estimator → remaining sections. Preserve its markup, text, three cards and styling exactly; retain every other section's relative order.
- [x] Passed 23 focused tests, TypeScript/build and independent byte-for-byte scope verification: reversing the one-line section move restores the full document to 2c073799. Browser QA at 1440/768/375/320px confirms exact adjacency, functional How it works navigation anchor, three cards, five intake destinations, seven medication cards, no overflow/errors, and intact Featured In strip. Desktop/mobile section captures reviewed. No intake submissions or payment changes. Checkpoint only; do not publish.

## Weight-Loss Intake Featured In Straight Edge — completed 2026-10-20
- [x] Disable only `#how-it-works.wave-top::before` to restore the straight horizontal boundary beneath Featured In. Keep Hero → Featured In → How it works → Medication options → Estimator, all spacing, logos, palette, text/cards and every other wave unchanged.
- [x] Passed 24 focused tests, TypeScript/build and exact inverse verification: removing the new scoped CSS/comment restores the document byte-for-byte to e54450ce. Browser checks at 1440/768/375/320px confirm straight edge, retained other curves, unchanged section heights/padding, order, cards and no overflow/errors. Desktop/mobile boundary screenshots reviewed. No submissions, payment or other-page changes. Checkpoint only; do not publish.

## Weight-Loss Intake Mobile Visit CTA Polish — completed 2026-10-20
- [x] Apply the approved mobile-only (900px and below) polish to hero and sticky CTAs: matching 17px bold labels, balanced centered wrapping, centered 5–10 min helper, smaller independently positioned right arrows, consistent 18px corners/padding, and one full-width teal sticky button with transparent wrapper and the redundant Free to text side label hidden. Preserve all button markup, wording, destinations, visibility logic, section order, other content and desktop.
- [x] Passed 25 focused tests, TypeScript/build and exact inverse verification: removing only the mobile CSS block restores the full document to c879ada1 byte-for-byte. Browser QA at 320/375/390/430/768/900px confirms contained labels/arrows, independent text/helper centering within 1px, 88–93px buttons, safe wrapping, working sticky show/hide and unchanged destinations; 901/1440px computed button styles exactly match the baseline. No overflow/errors or submissions. Mobile hero/sticky/narrow-phone captures reviewed. Checkpoint only; do not publish.

## Weight-Loss Intake Compact Trust Section — completed 2026-10-20
- [x] Replace only the large #doctor presentation with the approved “A real doctor. Not a chatbot.” heading and concise licensed-doctor guidance/follow-up message. Keep the original physician-name-and-credentials disclosure verbatim as a small supporting note, reuse the neutral doctor SVG, and use the approved navy/teal/ivory/lavender palette in a compact responsive panel. Remove the repeated branding/review tiles and overlapping clinical-oversight/follow-up explanations from this section.
- [x] Preserve section position/order, hero, mobile CTA polish, straight Featured In edge, medication grid/estimator/app, original archived reviews, metadata, all five intake destinations, other pages and all payment/intake/tracking behavior. Exact in-memory reversal of this section and new scoped CSS restores the full document byte-for-byte to a59f18ef; the temporary independent patch-context issue was resolved without source changes.
- [x] Validate 26 focused tests, TypeScript/build and full suite (445 pass / 1 documented pre-existing imported-prototype LegitScript compliance failure). Responsive no-submission QA at 1440/768/375/320px confirms exact copy/disclosure, retained order/cards/destinations, no overflow/errors and substantially reduced section height: 258px vs 703px desktop and 398px vs 1377px at 375px. Desktop/mobile captures reviewed. Checkpoint only; do not publish.

## Weight-Loss Intake Five Mobile Audit Polish Fixes — completed 2026-10-21
- [x] Apply all five explicitly approved fixes on `/weight-loss-intake`: 13px readable mobile notes/specs/captions/disclosures with adequate app-caption and exercise-label space; slightly darker CTA-only teal #007E88 (white contrast 4.839:1) and navy hover without brightening filters; 14px estimator visit label with a 44px minimum tap height; include #expect in the fixed-header scroll offset; remove eight noncritical logo preloads and add lazy/async hints plus measured image dimensions to the 28 existing static images. Preserve the original seal's 73×79 display attributes (same intrinsic 292×316 ratio) and correct self-closing attribute placement.
- [x] Opt only this landing catalog mount into seven lazy/async medication images through an explicit data attribute; preserve its existing fixed image frames. Keep generator and generated script synchronized. Independent VM comparison proves the shared renderer's default markup and catalog JSON byte-identical to the baseline; other pages/intake do not opt in. No shared catalog names/prices, routes, intake/$49 checkout, payments, webhooks, tracking, section order, copy, image paths/alts, metadata or interaction scripts changed. Exact reversal of the HTML loading/dimension changes restores the baseline document apart from the approved preload removals. Mobile typography/tap sizing does not restyle desktop.
- [x] Validate 32 focused tests, TypeScript, production build, clean diff and independent scope review. Development and production browser QA at 320×720, 375×812, 390×844, 430×932, 812×375 landscape, 768×1024 and 1440×1000 confirms accessible default/hover CTA contrast, readable secondary copy, estimator target height, header-safe What to expect label, seven lazy medication images, all five app panels loaded with contained captions and exercise labels, five unchanged intake destinations, keyboard estimator/FAQ behavior, no overflow or JS errors. Automated mobile accessibility scan reports no violations for the selected WCAG rule tags. Mobile visuals reviewed; six production routes returned HTTP 200. No form/payment submissions; temporary production server stopped automatically. Full suite: 451 passed / 1 documented pre-existing imported-prototype LegitScript compliance assertion. These are browser-emulated checks, not physical-device certification.

Save the completed update as a checkpoint only. Do not publish; the separate paid intake remains deliberately unchanged.

## Intake Mobile Number Formatting — completed 2026-10-21
- [x] On `/intake/` only, format the existing Mobile number as it is entered or pasted: `(555) 555-5555`. Strip punctuation and letters, accept a pasted U.S. `+1`/leading `1`, and cap the display at ten digits. Retain the exact placeholder, telephone keyboard hint, existing validation, normalized phone-verification reset/acceptance checks, screen layout, intake submission, payment, tracking, and all other routes.
- [x] Added source-level coverage for progressive entry, common pasted U.S. formats, and one-field-only scope. Typed and pasted values were verified without a submission at 375px and 1440px in both the preview and fresh production build. Focused tests, TypeScript, and production build pass. Full suite: 454 passed / 1 documented pre-existing imported-prototype LegitScript compliance assertion. Checkpoint only; do not publish.

## Weight-Loss Intake Updated Hero Brand Guideline — completed 2026-10-21
- [x] Updated `/weight-loss-intake` hero only to the approved guideline: DM Serif Display for the main headline; DM Sans for hero body copy, CTA, and supporting text; Deep Teal `#003B3E`, Brand Teal `#008F83`, Navy `#06263B`, Warm Ivory `#F7F3EB`, Soft Mint `#E8F3EC`, and Sage `#91B7AB` across the hero, phone illustration, chat UI, status accents, and badge.
- [x] Preserved all hero wording, centered layout, phone animation, existing CTA label and `/intake/` destination, other landing sections, the standalone intake form, and all unrelated routes. Reviewed mobile/tablet/desktop visual fit at 375px, 768px, and 1440px: no horizontal overflow or browser errors.
- [x] Validated focused tests, TypeScript, production build, preview and fresh production browser checks, and production HTTP 200 routes for `/weight-loss-intake`, `/intake/`, `/weight-loss-menopause`, and `/`. Full suite: 454 passed / 1 documented pre-existing imported-prototype LegitScript compliance assertion. Checkpoint only; not published.

## Weight-Loss Intake Hero Headline Refinement — completed 2026-10-21
- [x] Updated only the `/weight-loss-intake` three-line hero headline to: “Text a / weight-loss doctor / now — for free.” The visual hierarchy, typography, colors, CTA label and `/intake/` destination are unchanged.
- [x] Added semantic spacing between display spans so assistive technology reads the headline as one natural sentence without affecting the visual treatment. The intake form and all other page copy/routes are unchanged.
- [x] Validated exact wording, three-line treatment, CTA destination, no overflow, and no browser errors at 375px, 768px, and 1440px in preview and production. Focused tests, TypeScript, production build, and direct production route checks passed. Checkpoint only; not published.

## Weight-Loss Intake White Phone Screen — completed 2026-10-21
- [x] Changed only the hero phone’s inner screen and chat header backgrounds to the existing white token (`#FFFFFF`). Kept the ivory hero, deep-teal frame/notch, mint doctor messages, teal patient messages, shadow, layout, wording, CTA destinations, animation, intake form and other routes unchanged. Exact inverse comparison confirms the runtime document differs by only those two CSS lines.
- [x] Verified computed colors, preserved animation, CTA destination, no horizontal overflow and no browser errors at 375px, 768px and 1440px; reviewed mobile and desktop screenshots. Focused tests: 27 passed; TypeScript and production build passed. Full suite: 455 passed / 1 documented pre-existing LegitScript compliance failure. Checkpoint only; not published.

## Weight-Loss Intake Flyer-Inspired Hero — completed 2026-10-21
- [x] Applied the approved hero-only hierarchy: large DM Serif Display “Text a weight-loss doctor now. For FREE!” headline with sage underline; two numbered steps (“Complete your medical intake form.” and “Instantly receive a text and connect with your doctor.”); prominent full-width existing intake CTA beneath the steps. Kept the 5–10 min helper and existing doctor-response timing/medication-cost note. Phone stays on the right on desktop and beneath the copy on phone/tablet.
- [x] Existing white-screen animated phone subtree, scripts, metadata, all other sections, intake form, payments, shared catalog and other routes are byte-identical to baseline. New CSS is hero-scoped. Verified actual ordering, fonts, underline, text fit, CTA href, animation, estimator/app/FAQ interactions and no overflow/JS errors at 320/375/430/768/1024/1440px; reviewed mobile/desktop captures. Focused tests: 33 passed; TypeScript/build passed; full suite 455 passed / 1 documented pre-existing compliance failure. Fresh production checked five HTTP 200 routes and 375/1440px hero rendering. Checkpoint only; not published.

## Weight-Loss Intake Mobile Hero Formatting — completed 2026-10-21
- [x] On `/weight-loss-intake` only, refined the approved flyer-inspired hero at mobile widths: a centered three-line headline at 361–620px (with the existing four-line narrow-phone fallback), first-line-aligned numbered-step circles, and a centered CTA label with its arrow in normal flow.
- [x] Kept the exact hero wording, sage underline, DM Serif Display/DM Sans system, CTA destination (`/intake/`), white animated phone, chat content/animation, desktop presentation, and all non-hero sections unchanged.
- [x] Made the mobile phone more compact and legible only: 600px white screen, 486px chat area, modestly larger chat type, and a correctly placed HIPAA badge; verified the full existing animated conversation remains visible.
- [x] Validated browser behavior at 320, 375, 390, 430, 768, and 1440px with no horizontal overflow or page errors, retained estimator/app interactions, focused regression coverage (34 tests), TypeScript, and production build. Full test suite remains 456 passing / 1 pre-existing imported-client compliance scan failure. Checkpoint only; not published.

## Weight-Loss Intake Three-Line Hero Headline — completed 2026-10-21
- [x] On `/weight-loss-intake` only, regrouped the existing headline into the reference’s intentional three-line hierarchy: “Text a weight-loss” / “doctor now.” / “For FREE!” The exact approved wording, colors, sage underline, steps, CTA, phone animation, and every non-hero section remain unchanged.
- [x] Applied a 37px narrow-phone treatment at 320px and retained the standard 42px mobile treatment above that width, so all tested devices preserve the three-line grouping without horizontal overflow. Verified the headline, CTA destination, and estimator at 320, 375, 430, 768, and 1440px with no page errors.
- [x] Focused tests: 34 passed; TypeScript and production build passed. Checkpoint only; not published.

## Weight-Loss Intake Step 1 Mobile Text Alignment — completed 2026-10-21
- [x] Center only Step 1’s text vertically beside the numbered circle at widths up to 620px. Preserve the circle position, row height/gap, Step 2, three-line headline, CTA, animated phone, desktop styling, all wording, intake and other routes. Only one mobile-scoped CSS rule and its matching regression assertion were added.
- [x] Browser baseline comparison at 320/375/390/430/620/768/1440px confirms text/circle centers within 0.44px and unchanged circle/row/Step 2/headline/button/phone geometry, with no overflow or JS errors. Mobile and desktop captures reviewed. Independent inverse comparison restores the landing document byte-for-byte to checkpoint 6ad493dc; 34 focused tests, TypeScript and production build passed. Checkpoint only; do not publish.

## Weight-Loss Intake Original Intake Links — completed 2026-10-21
- [x] Complete the explicitly approved earlier link-only change: all five `/weight-loss-intake` intake CTAs use `https://intake.medmethoddirect.com/`, without query parameters or prefill. `/weight-loss-menopause` remains unchanged and uses the same destination. The separate `?start=weight_care` entry request still requires the original project's editable source.
- [x] Preserve local `/intake/` files/APIs, other pages, content, CSS, scripts, images, prices, tracking, storage and admin behavior. Inverse href comparison reproduces the prior landing document byte-for-byte. Validate 44 focused tests and 375/768/1440px no-submission browser checks, including intercepted CTA navigation, seven medication cards, unchanged inline CSS and no local-intake links/overflow/errors. Checkpoint only; do not publish. Save separately before the next branding change.

## Weight-Loss Intake Latest Brand Guideline Rollout — completed 2026-10-21
- [x] Apply the approved latest guide to the remaining `/weight-loss-intake` landing sections only: DM Serif Display headings, DM Sans body/navigation/buttons, deep teal #003B3E, brand teal #008F83, navy #06263B, warm ivory #F7F3EB, mint #E8F3EC and sage #91B7AB. Update section surfaces, accents, cards, app tabs, footer and dark-teal CTA surfaces; retain accessible white-on-dark-teal text. Browser theme color matches warm ivory.
- [x] Preserve the approved hero CSS and computed headline/phone/CTA geometry, fonts and colors at all tested sizes. All markup, wording, medication prices/images, five original-intake hrefs, scripts, section order and sharing metadata remain byte-identical (except the browser theme color). Local intake/thank-you, menopause page, shared catalog, payment/webhook, tracking, admin and other routes remain untouched. Earlier original-intake links were checkpointed separately as 16607d28.
- [x] Validate 48 focused tests, TypeScript/build, independent scope review, six production HTTP 200 routes and development/production browser QA at 320/375/768/1440px: correct loaded fonts/palette, seven original medication images/cards, five links, estimator/app/FAQ/mobile-menu interactions, unchanged hero baseline, no overflow/errors/submissions. Mobile/desktop section screenshots reviewed. Full suite: 460 passed / 1 documented pre-existing imported-content LegitScript assertion; no new regressions. Checkpoint only; do not publish.

## Local Intake Spruce Verification and Paid Keragon Handoff — completed 2026-10-21
- [x] Restore all five `/weight-loss-intake` CTAs to local `/intake/`, with no other landing content/design/price changes. `/weight-loss-menopause`, its external intake destination, shared catalog, tracking, admin, database schema and thank-you pages remain unchanged.
- [x] Add Spruce request/resend/confirm/settings and existing-style required verification controls: hashed six-digit codes, 10-minute expiry, five wrong attempts, 60-second cooldown, IP limits, bounded temporary RAM state and phone-bound 30-minute opaque tokens. Production verified live/required; Development sandbox; credentials server-only. Add exact optional unchecked SMS consent, stable submission UUID/timestamp, and fix static-bundle identifier collisions/demo continuation validation.
- [x] Finalize `mmd_intake.paid_submitted` / schema `1.1` only after matching verified $49.00 USD PayPal capture, with server-owned phone attestation, exact consents, checkout_preview and verified payment fields. Name-only treatment_interest; display/summary prices retained. Preserve secret-first Keragon URL, encrypted existing fallback and JSON headers; deduplicate concurrent/retried completion in process and remove clinical/contact payload from RAM after delivery. No intake database/disk storage added. Keep family coupon a distinct $0 waived/no-capture event, with sandbox-only demo waiver bypass.
- [x] One authorized synthetic `is_test:true` Keragon POST accepted HTTP 204: submission `8207bf33-ab1c-4e61-a76f-3c722893169c`, sends 1, mocked PayPal/no order or charge, sandbox verifier/no SMS. Exact JSON and receipt stored outside repository; external integration tests are opt-in/skipped ordinarily. Do not resend the one-time test.
- [x] Validation: 77 focused tests pass; TypeScript/build pass; full suite 486 pass / 2 skip / 1 documented pre-existing LegitScript imported-content compliance failure. Five production routes HTTP 200; public verification settings live/required/no demo. Intercepted 375/768/1440px browser QA passes verification/wrong-code/reset, optional SMS wording, layout, stable-ID synthetic questionnaire/waiver and unchanged thank-you redirect with no external delivery. Independent scope proof: landing changes only five hrefs; protected pages/shared config untouched. Checkpoint only; not published. Downstream Keragon/Cerbo invitation email and welcome-SMS delivery remain unverified.

## Weight-Loss Intake Hero Step Hierarchy — completed 2026-10-21
- [x] Soften only the hero's Step 1 and Step 2 on `/weight-loss-intake`: desktop badges 48px to 36px; responsive badges 42px to 30px; soft-mint fill and dark-teal digits; smaller regular-weight step text with a 16px mobile minimum; tighter row/text gaps. Preserve existing Step 1 alignment, all wording, headline, CTA, phone and animation, five local intake links, metadata, prices, other sections/pages and intake/payment/webhook behavior.
- [x] Exactly six CSS-line replacements; independent scope review confirms all markup, non-step CSS and scripts are byte-identical to prior checkpoint 2ca5307b. Added four targeted regression tests. Passed 42 focused tests, TypeScript/build, built static-route check and intercepted baseline-versus-update QA at 320/375/430/768/1440px: badge sizes/colors, readable lighter copy, compact step block, unchanged headline/CTA/phone/How-it-works computed styles, no overflow/errors or submissions. Mobile/desktop visuals reviewed. Checkpoint only; not published.

## Masterclass Video Hook and Pulsing Arrow — completed 2026-10-22
- [x] On `/masterclass` only, use the approved headline “Why does weight loss feel so hard?”, exact viewer-benefit paragraph about weight loss/GLP-1s/hormones and informed long-term-health choices, and “Press play to understand your options.” Add a large in-flow magenta-to-purple downward arrow immediately above the video (80×88px mobile; 100×110px larger screens), with a slow 2.2-second opacity/translation pulse; disable animation for reduced motion. The decorative arrow is aria-hidden and pointer-disabled and never covers the player.
- [x] Preserve the exact existing YouTube ID/iframe attributes and fullscreen behavior, credentials, checklist, presenter image, booking/pricing/payment/modal, Meta pixel and all other routes including both weight-loss landings. Updated only the masterclass component, its scoped test and tracker. Passed 33 focused video/layout/payment/tracking tests, TypeScript/build, independent scope review and intercepted 320/375/768/1440px browser QA: exact wording, arrow centering/size/non-overlap, normal/reduced-motion behavior, retained watch-scroll action and player, no overflow or page errors. Phone/desktop visuals reviewed. No payments, submissions or publication; checkpoint for Preview only.

## Masterclass Simplified Weight/Hormone Hook — completed 2026-10-22
- [x] On `/masterclass` only, apply the approved single H1: “Weight won’t budge? Hormones feel off? What’s really going on?” Keep the exact existing physician/board-certification/50,000+ credibility line directly below it; remove the long introductory paragraph; replace the previous play prompt with “Watch Now—Get Answers.” Fit the three questions as three intentional lines and tighten only introduction spacing. Keep the existing pulsing arrow/SVG/animation and video iframe byte-identical. All other content, prices, booking, payments, Meta tracking and other pages remain unchanged.
- [x] Validation: 33 focused masterclass video/layout/payment/tracking tests, TypeScript/build and whitespace checks pass. Independent diff review confirms page-only scope. Intercepted 320/375/768/1440px browser QA verifies exact headline/credits/CTA, one H1, removal of the paragraph, three readable lines, unchanged arrow/player dimensions and watch-scroll action, normal/reduced-motion behavior, no overlap/overflow/page errors, and visible existing Play controls on phone/desktop. The video begins 150/128/117/81px higher respectively. Final phone/desktop visuals reviewed. No payments, submissions or publication; checkpoint only.

## Masterclass Top Specialty Credential — completed 2026-10-22
- [x] Update only the top `/masterclass` credential block to the two approved groups: “From Dr. Jumana Al-Deek, DO · Board-certified physician” and “Menopause, Hormone, Metabolism & Medical Weight-Loss Specialist · 50,000+ patients seen.” Keep the patient count emphasized. Fit only this block to 810px max width and 16px desktop type; preserve its mobile size and safe wrapping. Headline, watch CTA, arrow/CSS, iframe/video, metadata, all other content, booking/pricing/payments/tracking and other routes remain unchanged.
- [x] Validation: 34 focused masterclass tests, TypeScript/build and whitespace checks pass. Independent inverse replacement proves the entire component is otherwise byte-identical to 1780e7af. Intercepted 320/375/768/1440px browser QA confirms exact two-group title/credentials/count, readable type, safe mobile wrapping and two physical desktop lines, unchanged headline/CTA/arrow/video, reduced-motion behavior, visible existing video Play controls, no overlaps/overflow/page errors. Mobile/desktop visuals reviewed. No payments/submissions/publication; checkpoint only.

## Weight-Loss Intake GLP-1 Hero Headline — completed 2026-10-22
- [x] On `/weight-loss-intake` only, update the single hero H1 to the exact approved wording: “Text a weight-loss Doctor now to see if GLP-1s are right for you. For FREE!” Preserve the existing DM Serif Display font family, original main/middle/FREE sizes and colors, and sage FREE underline. Keep the additional qualifying phrase inside the same H1 with balanced responsive wrapping and keep GLP-1s unbroken. All other wording, styles, steps, phone animation, CTA destinations, prices, share metadata and pages remain unchanged.
- [x] Validation: 39 focused landing regressions across 4 suites, TypeScript/build and whitespace checks pass. Independent inverse removal of only the H1 update and two headline-specific CSS rules/comment restores the exact prior document byte-for-byte. Intercepted before/after browser QA at 320/375/430/768/1024/1440px confirms exact accessible headline, no clipping/overflow/errors, retained font/color/FREE styling and unchanged step/CTA/phone/screen/How-it-works/footer measurements and all five local `/intake/` links. Phone/desktop visuals reviewed. No payments, submissions or publication; checkpoint only.

## Weight-Loss Intake GLP-1s Teal Accent — completed 2026-10-22
- [x] On `/weight-loss-intake` only, color only “GLP-1s” in the hero qualification line with existing brand teal #008F83, including explicit text-fill for consistent rendering. The surrounding words remain navy and “For FREE!” keeps its existing styling. No text, font sizes/weights, spacing, backgrounds, geometry, steps, phone animation, CTAs, links, other pages or integrations changed.
- [x] Validation: 40 focused tests across 4 landing suites, TypeScript/build and whitespace checks pass. Inverse restoration of the single CSS rule reproduces the full prior landing document byte-for-byte. Intercepted before/after 320/375/768/1440px browser QA confirms teal text and text-fill only on GLP-1s, navy surrounding words, identical headline/layout/font/phone/step/button measurements and five local intake links, no overflow/errors/submissions. Final mobile/desktop visuals reviewed. Checkpoint only; not published.

## Free Ongoing Weight Care + Optional $39 Video Visit — 2026-10-22

- Implemented the owner-approved model on `/weight-loss-intake`, local `/intake/` and its existing confirmation flow: free initial assessment and ongoing asynchronous doctor follow-up; medication billed separately; no monthly care charge or 6-/12-month commitment. Preserved landing design, hero headline, five local intake CTAs and shared medication prices.
- Intake introduction is doctor-neutral, replaces the $49/month/refund offer with FREE text-based care, and includes unchecked optional Zoom-video interest at $39 per visit. Interest is not payment authorization. `Complete My Free Intake` delivers the completed verified/consented questionnaire before any optional purchase.
- Full clinical handoff: `mmd_intake.free_submitted`, schema 1.1, `payment.status=not_required`, amount `0.00`, server phone attestation, exact optional SMS metadata and name-only treatment interest. Temporary clinical/contact payload is removed after accepted relay. Purpose-bound signed expiring receipt stores only non-contact metadata. Signing preflight occurs before delivery. Dedupe/recovery is bounded to the process/TTL; no durable patient storage was added.
- Confirmation preserves portal screenshot/account instructions, uses SMS-consent-aware guidance, and offers separate optional $39 PayPal-hosted card/eligible black Apple Pay checkout using existing configured mode. Payment failure/cancellation never reverses free completion. Pending payment can retry the existing order confirmation without creating another order. Post-payment scheduling uses Care Team contact pending a real calendar link; no visit duration or calendar was invented.
- Verified capture sends only a minimal linked `mmd_intake.video_visit_paid` event, never the questionnaire again. Family coupon waives the video visit through separate `mmd_intake.video_visit_waived` with zero charge, not a capture claim. Amount, provider identity, order/capture and event retries are server validated.
- `/weight-loss-menopause`, `/masterclass`, homepage, shared catalog, phone-verification module, admin, tracking and DB schema remain unchanged. No real Keragon, PayPal or Spruce actions were performed for this change.
- Validation: responsive intercepted flows at 375/768/1440px, verification/SMS consent, stable retry, optional interest, free completion, safe receipt/refresh, hosted checkout, payment failure, waiver and anonymous confirmation passed. Eight production routes HTTP 200; live+required production verification/no demo bypass; production mobile flow passed. TypeScript/build and whitespace/scope checks passed. Full suite: 509 passed, 2 opt-in integrations skipped, 1 documented pre-existing LegitScript imported-content compliance failure.
- Before publication, the external Keragon workflow must route free submissions to onboarding independently of payment and handle minimal linked video paid/waived events separately to avoid duplicate patient/onboarding actions. External Keragon workflow was not modified; a real calendar link can be added later.
- Checkpoint only; not published.

## Local Intake Introductory Text-Care Phone Icon — 2026-10-22

- Replaced only the plus in the introductory FREE text-care card on `/intake/` with an inline miniature phone inspired by the owner reference: dark frame, white screen, teal/lavender conversation bubbles, no unreadable tiny chat text. Kept existing 80px pale circle, positioning, all text, prices, layout, optional-interest state and functionality unchanged. Later plan-card plus remains unchanged. No external asset, new dependency, network action or other route change.
- Exact inverse restores the complete intake HTML to checkpoint d229e177. Responsive intercepted baseline parity at 375/768/1440px: all non-icon DOM, circle/card dimensions, controls and placement identical; no overflow or JS errors. Mobile visual reviewed. 14 focused tests passed; TypeScript and production build passed; independent scope review and whitespace check passed.
- Checkpoint only; not published.

## Consolidated Intake Finish + Connection-First Confirmation — 2026-10-23
- Implemented the exact owner-approved scope only in local `/intake/` and its existing confirmation page. Removed mandatory answer-summary, plan-review and separate checkout screens from visible navigation; the existing clinical consent screen now also includes the explicit final accuracy/submission acknowledgement and `Submit My Free Intake`. Retained original clinical schema definitions for payload behavior; full medical questions, consent disclosures/decisions/timestamps, phone verification, SMS election and all server code remain unchanged.
- Required final consent, acknowledgement, contact validity and phone verification guard submission. Recovery from expired verification returns directly to the consolidated finish, preserving all answers, consents, acknowledgement and submission identity. Original risk sections and consent choices remain available without deleting medical information.
- Confirmation is concise and prioritizes `What happens next`, unchanged email/account and required-form instructions, exact existing portal screenshot and care-team help. Opted-in first instruction is `Check your text messages` / `Look for a text from MedMethod Direct. Open it and reply to start chatting with our Care Team or a doctor.` Existing receipt-driven opted-out portal guidance remains unchanged. No sent/delivered claim. Optional $39 video offer, recovery, coupon/checkout and completion blocks remain functional below guidance/screenshot; Start over is a quiet accessible text link.
- Verified byte-identical full clinical schema, consent component/information, payload and both summary builders versus b16f31e3; intercepted baseline-versus-new full submitted JSON matched exactly at 375/768/1440px. Every pre-consent questionnaire screen remains unchanged; three extra finishing screens removed. Stable retry, decline/ack guards, opted-in/opted-out copy, portal placement, hosted optional-video success/failure/waiver and refresh recovery passed with no external actions. Expired live-required phone re-verification recovery passed with exact clinical payload preservation. Desktop/mobile final layouts visually reviewed.
- 87 focused tests across 11 files passed; TypeScript/build passed. Full suite: 514 passing, 2 opt-in integrations skipped, one documented pre-existing LegitScript imported-content compliance failure. Six production routes HTTP 200; production verification live+required/no demo bypass; production mobile mocked flow passed. Independent scope review and git whitespace checks passed. Backend/Keragon, payment client, landing pages, medication prices, tracking/admin/database and other routes unchanged. No real SMS, patient handoff or charge performed. Temporary production server stopped.
- Checkpoint only; not published.

## Short Intake Introduction — 2026-10-23
- Applied the exact approved introduction-only copy: `Start your free intake`; `Connect with a doctor specializing in medical weight loss.`; FREE text-based doctor care with `Assessment and ongoing follow-up included. No monthly fee or commitment. Medication costs extra.`; `Prefer a video visit?` / `Optional Zoom visit — $39 per visit.` / `Interest only. No charge now.` Preserved the reference-style phone SVG, existing unchecked controlled interest checkbox and `Continue with intake` button. Removed the opening timeline, long treatment paragraph, repeated doctor/text/video explanations and duplicate Weight Care eyebrow. No style, medical-schema or downstream-flow changes.
- Exact inverse replacements restore client/intake/index.html byte-for-byte to checkpoint553c16bc. Medical questions, consent information/records, verification, submission/payload builders, pricing and all other pages (including confirmation), backend, Keragon/payment behavior unchanged. Relevant test wording updated and two new intro regressions added.
- Validated 375/768/1440px light/dark browser rendering, phone preservation, unchecked/toggle interest behavior, no overflow/errors and unchanged entire post-intro questionnaire. Full intercepted submitted JSON matches baseline exactly at all widths; retry, confirmation, optional hosted video-payment/failure/waiver and refresh behaviors retained. Intro content height at375px reduced from1167.31px to466.86px; existing viewport wrapper/CTA layout preserved. Mobile/desktop final visuals reviewed. No real submission, SMS, charge or external integration call.
-55 focused tests across7files, TypeScript and build passed. Full suite516pass/2opt-in integrations skipped/one unchanged pre-existing LegitScript imported-content compliance failure. Independent scope review and git diff whitespace/inverse checks passed. Checkpoint only; not published.

## Skip Redundant Weight-Care Information Screen — 2026-10-23
- Applied the exact approved single-screen skip: `w03a` / `A doctor’s visit, without the waiting room` is excluded from the local intake's visible navigation. Only the screen-ID predicate was added to `MmdIntakeFlowScreens`; the underlying definition, all medical/treatment questions, intro, verification/consents, payload/summary builders, confirmation and optional39video behavior remain unchanged. No backend/Keragon, pricing or other-page changes.
- Exact inverse replacement restores the full document to489ff18c. Regression confirms onlyw03a is excluded and unrelated information/question screens remain.26 focused tests across5files, TypeScript/build and whitespace/scope checks passed. Full suite517pass/2opt-in skipped/one documented unchanged pre-existing LegitScript imported-content failure.
- Intercepted375/768/1440px browser QA confirms the screen is skipped forward and Back, every other screen keeps its exact order, the opening card is unchanged and full submitted JSON matches baseline exactly. Stable retry/consent/SMS, confirmation, hosted optional video success/failure/waiver and refresh remain intact. No real handoff, SMS or charge. Independent review passed. Checkpoint only; not published.

## Optional Video Checkout Card-Field Height — 2026-10-23
- On /intake/thank-you/ only, cap all four PayPal-hosted card-field containers (name/number/expiry/CVV) at56px. Fit mounted SDK component roots and descendant frames to the inner container height so nested provider wrappers cannot expand the fields. Existing widths,padding,borders/colors,responsive columns,ApplePay50px styling,wording,39price,coupon and every JS/payment/submission behavior unchanged. Exact inverse three-rule replacement restores confirmation HTML byte-for-byte toce44291a; video-visit.js byte-identical. Related sizing regression added.
- Mocked Chromium QA reproduces baseline oversized nested fields then verifies all four56px containers at320/375/768/1440 in light/dark, with direct/nested/shadow-root component fixtures, inner-frame/input fit,keyboard focus,no concealed oversized mock content,no page overflow/errors and no order creation/submission/SMS/handoff. These are mocked hosted-fields layout checks, not a real payment or real provider validation/3DS test. Final mobile/desktop captures reviewed.
-64 focused tests across5files, TypeScript and production build passed. Full suite518passed/2opt-in skipped/one unchanged documented pre-existing LegitScript imported-content failure. Independent CSS-only scope and whitespace checks passed. Checkpoint only; do not publish.

## New Zoom Video Visit Thank-You Page — 2026-10-23
- Duplicate the local /thank-you2 template into isolated /thank-you-video (and trailing-slash alias), preserving its header/help, virtual badge, calendar card, three follow-up steps/account action, support phone CTA and footer. New offer is Zoom video visit — $39; remove every legacy hold price/duration from only the new copy. /thank-you2 and its shared follow-up component remain byte-identical; original /intake/thank-you/ HTML and checkout JS remain unchanged.
- Copy actual /intake/ palette and Montserrat typography, including the final active teal/white button gradients, 16px regular button text, pill radius, desktop 15px 28px and mobile 14px 20px padding. All new styles root-scoped. New hosted card-field wrappers stay at 56px.
- After successful free-intake acceptance, server returns redirect_url derived from the accepted/stored video_visit_interest: true -> /thank-you-video; false -> /intake/thank-you/. Client accepts only these exact relative destinations and stores the same six-field non-clinical receipt without redirect or patient details. No patient data/query-mode decision in page URLs. Existing clinical/consent/Spruce/Keragon contracts and medication pricing unchanged; inverse byte-equality proves only completion helpers and navigation changed inside intake.
- New standalone checkout adapter reuses existing receipt-gated, server-verified $39.00 USD PayPal card/eligible Apple Pay flow and separate family video waiver. Calendar stays locked until server-confirmed paid/waived status, never URL/local flags. Anonymous preview can inspect layout but cannot pay/book; refresh recovers without another intake or charge. Existing calendar URL reused without patient parameters. No real payments, external handoff, SMS or calendar bookings were performed in validation.
- Passed 93 focused tests; 31 new-page/price regressions after final CSS adjustments; TypeScript and latest production build. Full suite: 537 passed, 2 opt-in integrations skipped, only the unchanged documented pre-existing LegitScript imported-content assertion fails. Explicit tests reject $49.00, $39.99 and non-USD captures. At 375/768/1440, both full synthetic choices route correctly, clinical payloads match, retry IDs remain stable, active computed fonts/background/button styles match intake, fields fit/no overflow or page errors, mocked failures do not unlock booking, and refresh/waiver/query-forgery guards pass. Six production route/asset HTTP 200 checks and both-choice 375px production smoke passed; temporary server stopped. Checkpoint only; not published.

## Correct Video Page to Booking-Only Confirmation — 2026-10-23
- On /thank-you-video only, replace the upsell/payment surface with an exact source-based duplicate of local ThankYou2/WL2BookingFollowup layout: check icon/You're Booked!, exact requested $39 payment-confirmation subtitle, virtual badge, Zoom booking title and existing subtitle, immediate calendar, same three follow-up cards/account action/support/footer. Original JSX geometry/section order copied; only requested new copy and intake-derived styling differ. No new tracking. Delete the now-unreferenced new-page checkout adapter, all upsell/card/coupon/Apple Pay controls and calendar locks.
- Copy original calendar URL, iframe structure, sizing and loading settings exactly (accessible title renamed to Zoom). No added embed script; original has none beyond the unchanged site runtime. Select Oct28 on both actual embedded calendars read-only: both show the same 9 available UTC times including12:30PM/12:45PM/1:15PM. No slot selected or booking submitted. Side-by-side actual-page screenshot exported outside project, original left/corrected right.
- Preserve /intake/ document, current intake thank-you HTML/script, ThankYou2/shared original component, App/router, all server modules/payment/contract, catalog and every other page byte-identically. Server-selected destinations remain video interest -> /thank-you-video and free -> /intake/thank-you/, with no patient URL/query decision. Existing code is interest-based and returns NOT_REQUIRED before payment: this correction does NOT implement the user's assumed paid-before-redirect requirement because intake/server changes were explicitly forbidden. Clearly disclosed this remaining flow limitation to the user.
- Actual local intake styles are teal #0e7c7b/#075c5c, not magenta; copied actual colors/Montserrat/font/buttons, disclosed the conflict with requested non-teal styling. Computed button font16px400,gradient,color,pill radius andpadding match intake. Original visual logo/heading/link palette replaced only in new copy; all CSS root-scoped. Keep original five-percent virtual-badge tint readable.
-30 focused tests, TypeScript and latest build passed. Full suite536pass/2opt-in skipped/one unchanged documented pre-existing compliance failure. Six full mocked intake option flows at375/768/1440 pass forward/retry/refresh destinations, identical medical/consent payloads and zero new-page payment calls; current free thank-you unaffected. Real calendars render across widths; their initial nonblocking third-party storage warning is shared by both originals and is not application code. After selecting a visible date, both show identical live times. Checkpoint only; not published; no real payment, Keragon handoff, SMS or booking.

## Intake Thank-You Referral Field Copy — 2026-10-23
- On `/intake/thank-you/` only, label and placeholder now read exactly “Enter referral code”; removed the helper “A coupon can waive only the optional video visit. Your intake is already free.” Removed its unused aria-describedby reference to avoid a dangling accessibility link.
- Apply button, field identifiers, validation/waiver contracts, checkout JavaScript, CSS, $39 price/payment behavior, intake, other thank-you pages and all other pages unchanged. Independent inverse comparison confirms only the approved markup changes.
- Validated 64 focused regressions, TypeScript and production build; intercepted 375px dark/1440px light browser checks confirm exact copy, no helper, working Apply request and no overflow/errors. No real payment, waiver submission, webhook or SMS. Checkpoint only; no publication.

## Demo-Only Identity Verification Skip — 2026-10-23
- On local `/intake/` only, initialized `prefill=demo` sessions can continue beyond the identity/mobile step without sending or entering a code. Demo displays “Demo mode: mobile verification skipped on this step.” and hides that step’s verification controls; optional SMS and Terms remain unchanged.
- The helper requires a true demo flag and a single prefill parameter whose value is exactly demo; rejects missing/wrong/case-mismatched values and duplicate prefill parameters. Unrelated parameters do not activate demo. Retains contact validation, required phone digits and Terms acceptance. No verified-phone flag, token or expiry is fabricated.
- Normal identity verification, settings hooks, generic phone/token helpers, root and final-submission guards, payload builders and every server/payment/webhook file remain unchanged. This is only a step-continuation bypass: production live final submission still requires genuine verification as before; existing sandbox demo submission rules remain intact. Exact inverse comparison restores the entire intake document to its prior checkpoint.
- Validated 53 focused tests, TypeScript/build and intercepted development/production browser checks at 375/768/1440px: demo continuation/no verification code; normal required verification, wrong-code rejection, confirm and phone-change reset; unchanged final live guard, optional SMS, Terms and no overflow/errors. Five production routes HTTP 200. Full suite 550 passed / 2 opt-in tests skipped / 1 documented pre-existing LegitScript imported-content compliance failure; no new regressions. No real SMS, submission, Keragon, PayPal or charge. Temporary production server stopped.
- Checkpoint only; not published.

## All Intake Submissions → Existing Intake Thank-You — 2026-10-23
- Updated only the server-owned successful-submission destination helper: both free text-care and optional video-interest choices now return `/intake/thank-you/` (existing canonical route), never `/thank-you-video`. Ignores client/body/query redirect values; same-intake retries retain the same server result.
- Form and demo-step skip, clinical/consent payload, receipt fields/video-interest metadata, phone/security guards, Keragon relay, prices/PayPal/waiver behavior, and both thank-you pages remain unchanged. Production diff is only the helper comment and return; related test expectations and this tracker updated. Independent scope check passed.
- Validated 64 focused tests, TypeScript/build and six intercepted full-intake browser flows (free/video × 375/768/1440px): failed-delivery retry, canonical local destination without query/patient data, six-field receipt/refresh, identical clinical payload and no payment calls. Full suite 550 passed / 2 opt-in skipped / 1 documented pre-existing LegitScript imported-content compliance failure; no new regression. `git diff --check` passed. No real intake, Keragon, SMS, charge or booking.
- Checkpoint only; not published.

## Final-Step Demo Mobile Verification Skip — 2026-10-23
- Extended the owner-approved exact `?prefill=demo` skip from identity to the consolidated final screen/readiness/submit guard. Normal users still require a valid, unexpired, mode-matched phone token; required terms, medical consent and final accuracy acknowledgement remain intact.
- Explicit demo completion sends the existing clinical builder with `is_test:true` to `/api/intake/submit?prefill=demo`. Server bypass requires one exact scalar query value plus `demo_mode:true` and validated `draft.is_test:true`; duplicate/array/wrong query, forged flags alone and normal requests cannot bypass live verification. Server-owned demo attestation is `phone_verified:false` / `phone_verified_at:null`, not a fabricated verification. Existing advertised sandbox path remains compatible.
- Existing submission contract, patient/contact handling, signing, dedupe, normal PayPal/waiver gates, prices and `/intake/thank-you/` redirect remain unchanged; no thank-you/landing/other-page edits. Client diff reverses exactly to the prior document using four scoped replacements; related tests added/updated. Independent read-only security review passed.
- Passed 79 focused tests, TypeScript/build; full suite 567 passed / 2 opt-in skipped / 1 documented pre-existing LegitScript compliance assertion. Browser checks passed at375/768/1440px for full demo completion, required checkbox enforcement, stable mocked retry/test-only receipt/local thank-you, and normal final verification recovery with wrong-code rejection. Production smoke passed five route loads, normal live+required settings and mocked demo/normal final flows; temporary server stopped. All SMS, submissions, PayPal and Keragon actions intercepted; no real lead, SMS, charge or booking.
- Checkpoint only; not published.

## Optional Video Visit Booking Redirect — 2026-10-23
- On `/intake/thank-you/` only, successful optional-video completion now replaces the current page with `/thank-you-video` after the server confirms either an exact PayPal `COMPLETED` capture or an exact referral `WAIVED` outcome. The path contains no patient, receipt, or payment data.
- Free intake, pending/failed payment, malformed status, and invalid-referral states remain on the existing intake thank-you page; server payment validation, the intake form, the original thank-you pages, and the booking page were not changed.
- Validated 54 focused tests; full suite 568 passed / 2 skipped with the single documented pre-existing LegitScript compliance failure; TypeScript/build passed. Intercepted development and production browser QA at 375px and 1440px verified confirmed paid/waived redirects and non-redirect free/invalid paths without real payments, waivers, bookings, or deliveries.

## Demo Thank-You Redirect Retention — 2026-10-23
- On local `/intake/` only, an exact `?prefill=demo` test submission now receives the server-owned completion URL `/intake/thank-you/?prefill=demo`; normal submissions continue to receive the clean `/intake/thank-you/` URL.
- The intake client accepts the demo query only when it used the exact approved demo submission path. All other returned URLs and normal submissions remain limited to the existing safe destinations.
- Validated 45 focused server/client regressions, TypeScript, production build, and mocked complete browser flows at 375px and 1440px (demo query retained; normal verified flow remains clean; retry stable; no SMS, payment, waiver, webhook, or other external action). Full suite: 569 passed, 2 skipped, plus the single documented pre-existing `legitScriptCompliance` imported-content scan failure.
- Checkpoint only; not published.

## Demo Thank-You Sandbox Override — 2026-10-23
- On `/intake/thank-you/` only, the single exact URL query `?prefill=demo` now requests PayPal Sandbox credentials and the Sandbox SDK for the optional $39 video checkout, even if Admin Settings currently selects Live.
- The clean thank-you URL, malformed/duplicate demo parameters, and normal receipts continue to use the selected Admin Settings environment. Server order creation requires both the exact query and an eligible synthetic demo receipt before it can create a Sandbox order.
- Validated 56 focused payment/demo/client regressions, TypeScript, production build, intercepted browser checks in development and built production (Sandbox only for exact demo; Live only for normal), and no payment, order, referral, SMS, webhook, or external provider action was performed. Full suite: 570 passed, 2 skipped, plus the single documented pre-existing `legitScriptCompliance` imported-content scan failure.
- Checkpoint only; not published.

## Video Booking Redirect Cache Refresh — 2026-10-23
- The public `/intake/video-visit.js` asset was cached by browsers for up to four hours at its fixed URL, which could leave a completed $39 checkout on the legacy “Video visit paid — $39” fallback instead of using the current server-confirmed redirect.
- `/intake/thank-you/` now loads the same verified checkout script through a versioned, non-patient-data URL (`?v=video-booking-redirect-20261023`), forcing the current script to load immediately. A completed $39 payment or confirmed referral waiver then redirects to `/thank-you-video`; pending, failed, and invalid outcomes remain on the page.
- Validated 61 focused checkout/payment/static tests, TypeScript, build, and intercepted development plus built-production browser flows for both paid and waived confirmation redirects. No additional charge, payment attempt, referral application, webhook, SMS, or other provider request occurred. Full suite: 570 passed, 2 skipped, with the one documented pre-existing `legitScriptCompliance` imported-content scan failure.
- Checkpoint only; not published.

## PayPal Capture-Response Compatibility — 2026-10-23
- Preserved strict signed-order verification before capture: matching order ID, submission binding/custom ID, exact description, and exactly $39.00 USD remain required.
- PayPal capture responses may omit echoed purchase-unit metadata after that order check. The server now accepts that documented representation only when the completed order, exactly one capture ID, and exactly $39.00 USD remain verified; any supplied mismatch is rejected.
- Added regressions for accepted omitted purchase-unit echoes and rejected mismatched approved-order binding. Passed 44 focused payment/client tests, TypeScript, and build. Full suite: 572 passed, 2 skipped, with the one documented pre-existing `legitScriptCompliance` imported-content scan failure.
- No new payment, retry, refund, webhook, SMS, or provider call was made. Checkpoint only; not published.

## Weight-Loss Intake Hero Step Removal — 2026-10-23
- Removed only the redundant two-item hero step list and its numbered markers from `/weight-loss-intake`.
- Preserved the approved headline, CTA, five local `/intake/` links, free-care note, phone illustration, hero palette, and all other pages; tightened the former list gap so the CTA follows the headline cleanly.
- Passed focused hero/static regressions, TypeScript, production build, and no-submission browser QA at 375px, 768px, and 1440px. Full suite: 572 passed, 2 skipped, with the one documented unrelated `legitScriptCompliance` imported-content scan failure.
- Checkpoint only; not published.

## Weight-Loss Intake Hero Headline Order — 2026-10-23
- On `/weight-loss-intake` only, reordered the hero to: “Text a weight-loss” / “Doctor now For FREE!” / “to see if GLP-1s are right for you.”
- Kept the existing teal underlined `For FREE!` accent inline with the second line, retained the teal GLP-1s treatment, CTA, phone illustration, five local `/intake/` links, and all other routes.
- Applied only a compact 86% responsive treatment to the combined second line so it remains intact without overflow. Passed focused regressions, TypeScript, build, and no-submission browser QA at 375px, 768px, and 1440px. Full suite: 572 passed, 2 skipped, with the one documented unrelated `legitScriptCompliance` scan failure.
- Checkpoint only; not published.

## Compact How It Works — 2026-10-23
- On `/weight-loss-intake` only, simplified the existing How it works section to the three owner-approved titles: `Complete your intake (5-10min)`, `Text with your doctor`, and `Discuss your options with your doctor, based on your evaluation.` Removed the introductory paragraph, card explanations and bullets; retained numbered cards, existing brand palette/typography and horizontal/stacked connecting arrows.
- Added only `#how-it-works`-scoped compact CSS: 34px numbered circles beside readable 20px text, 16-/18px card padding, reduced heading/card/section spacing, three desktop columns and stacked mobile/tablet rows. Long evaluation-qualified Step 3 wraps naturally rather than shrinking or clipping.
- Exact inverse restores the full landing HTML byte-for-byte to the saved baseline outside the one section and its scoped CSS. Intake, both thank-you flows, menopause, masterclass, medication catalog/prices, payment/server contracts, tracking, shared styles, navigation and all five `/intake/` CTAs unchanged. Independent read-only scope review passed.
- Passed 50 focused landing regressions, TypeScript and production build. Full suite: 576 passed, 2 opt-in live integrations skipped, 1 documented pre-existing imported-client LegitScript compliance assertion failed; no new regressions. `git diff --check` passed.
- Real intercepted browser checks at 320/375/430/768/900/901/1024/1440px: exact concise copy, numbers beside text, arrows, preserved fonts/colors/hero/CTA destinations, no overflow/errors, functioning FAQ and header-safe navigation. Mobile section height reduced from 1057.3px to 413.5px at 375px; desktop from 552.0px to 246.2px at 1440px. Visual review completed.
- Built production smoke: six relevant routes HTTP 200 and 375/1440px responsive checks passed. Temporary server stopped. No real patient submission, charge, Spruce or Keragon request. Checkpoint only; not published.

## Weight-Loss Intake Medication Display Update — 2026-10-23
- Updated only the seven `/weight-loss-intake` medication cards with the owner-approved display prices and details: Compounded Semaglutide `$129/month — fixed price`, 2.5–12.5 mg vial, multidose vial injection; Compounded Tirzepatide `$149 to $299/month`, 10–60 mg vial, multidose vial injection; Compounded Liraglutide `$115`, 6mg/mL, 28-day supply, multidose vial injection; Wegovy® Pen — Direct from NovoCare® `$349/month — fixed price`, four single-dose prefilled pens, 0.25–2.4 mg per pen; Wegovy® Pill — Direct from NovoCare® `$149 to $299/month`, 1.5–25 mg; Zepbound® KwikPen — Direct from LillyDirect® `$299 to $449/month`, four prefilled pens, 2.5–15 mg per pen; Foundayo® Pill — Direct from LillyDirect® `$149 to $299/month`, 0.8–17.2 mg.
- Kept a single shared catalog source with an explicit `glp1.pageDisplays.weightLossIntake` presentation profile, activated only by the target landing mount's `data-catalog-display="weightLossIntake"`. All canonical GLP-1 options/names/prices/supply data, HRT entries, images/alt text and notes are unchanged. Default and lazy-only generated renderer markup remain byte-identical to the saved baseline; unknown display values fall back to the unchanged renderer.
- Added only three opted-in price/supply layout rules for natural readable wrapping. Existing fonts, colors, card order/images, hero, How it works, metadata, navigation and all five `/intake/` CTA links unchanged. `/intake/`, `/weight-loss-menopause`, all thank-you pages, masterclass, payments/phone verification/Keragon payloads, tracking and shared styles remain byte-identical. Exact inverse landing scope and canonical-catalog equality passed.
- Passed 53 focused tests, TypeScript and production build. Full suite: 580 passing, 2 opt-in integrations skipped, 1 documented pre-existing imported-client LegitScript compliance assertion failed; no new regressions. Added exact seven-item display tests and persistent SHA-256 default-render parity safeguards. `git diff --check` passed.
- Intercepted Chromium QA at 320/375/430/768/1024/1440px verified every name/price/detail, all seven loaded images, preserved styles/hero/CTAs, no text clipping, page overflow or runtime errors. Intake mounted with unchanged canonical medication/HRT data and no submission. Desktop and mobile screenshots reviewed, including explicit $115/6mg/mL/28-day Liraglutide verification. Built production six-route HTTP 200 checks and 375/1440px card/intake comparisons passed; temporary server stopped. No real patient handoff, SMS, payment or coupon action occurred.
- Checkpoint only; not published. This is intentionally a landing-page-only presentation update; intake and other pages keep their existing prices until separately approved.

## Intake Medication Pricing + Dose Note — 2026-10-23
- Updated only local `/intake/` medication presentation to reuse the seven already-approved `glp1.pageDisplays.weightLossIntake` entries. Matches landing names, prices, fixed-price labels, dose/strength ranges, forms and supplies, including Liraglutide $115 / 6mg/mL / 28-day supply. No duplicated price list was added.
- Added exactly “Price varies by dose.” beneath the ranges for Compounded Tirzepatide, Wegovy Pill, Zepbound KwikPen and Foundayo Pill only; no dose-price note on fixed-price Semaglutide/Wegovy Pen or Liraglutide. Choice and archived plan cards use the same display helper; text/HTML intake summaries include current price/details and applicable note.
- Server medication-name normalization uses the approved intake display name only, never a price in `answers.w.treatment_interest`. Delivery field names/event/schema, all other clinical answers, phone verification, optional SMS consent, submission/navigation/demo behavior, free care and optional $39 payment are unchanged.
- Complete intake CSS and medical questionnaire/consent definitions byte-identical. `/weight-loss-intake`, `/weight-loss-menopause`, all thank-you pages, PayPal code, shared canonical catalog and generated asset, HRT, global styles, admin, tracking and database files unchanged.
- Validated 113 existing focused tests plus 5 independent new medication regressions; TypeScript and production build passed. Full suite: 585 passed, 2 opt-in live tests skipped, 1 documented pre-existing LegitScript imported-content compliance failure. `git diff --check` passed. Intercepted Chromium 320/375/768/1440px checks passed: all seven prices/specs, exactly four notes, images/fonts/colors, no overflow/errors, identical non-presentation draft fields, required final acknowledgement and successful free demo submission/thank-you redirect. No real SMS, PayPal payment or Keragon handoff performed.
- Production smoke: eight protected/current routes HTTP 200 and built medication application code matches current source; temporary server stopped. Mobile range and Liraglutide screenshots reviewed. Checkpoint only; not published.

## Masterclass2 Independent Duplicate — 2026-10-23
- Added independent `/masterclass2` source copy, lazy route and its own canonical/social preview. Normalizing only component name and canonical gives the exact original source; `/masterclass` remains byte-identical. Preserved design, wording, images, YouTube recording, arrow, learning sections, prices and existing shared booking/payment features. No new navigation, tracking, payment, intake, calendar or database changes. Existing masterclass-only Meta Pixel scope remains unchanged.
- Extended the existing 17-state claim test only to the owner-approved exact duplicate and required source identity; all other routes remain excluded.
- Validated 39 focused tests, TypeScript/build, 320/375/768/1440px exact browser text/image/layout/font/color/video parity, pricing and watch controls, visible YouTube Play control, and mocked booking/card layout at five widths. No real lead, payment, order or webhook was sent. Production: six routes HTTP 200, own canonical/social metadata and crawler response passed; temporary server stopped. Full suite: 590 passed, 2 opt-in integration tests skipped, 1 documented pre-existing imported-content compliance assertion failing. `git diff --check` and original-source comparison passed.
- Saved as checkpoint only; no publication. Preview route: `/masterclass2`.

## Masterclass2 Full Physician Bio + Learning Section Removal — 2026-10-23
- On `/masterclass2` only, removed the entire What You’ll Learn/Because You Deserve to Know checklist and its unused data/icon. Tightened only its now-empty wrapper while retaining the exact Watch the Free Masterclass button.
- Replaced the prior brief presenter/family-photo block with an isolated local PhysicianProfile copied from the homepage: original portrait/storage path; exact credentials and specialty badges; complete Practice Focus and Philosophy; three expandable Clinical Background, Medical Training, Advanced Training & Approach panels; five training entries, pre-medicine background and original quote. Retained homepage Montserrat/Georgia typography, pink/purple colors and interaction; added local accessible accordion IDs/controls. Did not copy unrelated homepage hero/CTAs, coaches, or duplicate Featured In.
- Homepage/MedicalTeam and original masterclass are byte-identical; headline/video/arrow/Featured In/booking/pricing/modal/payment and other pages unchanged. Adapted stale duplicate regressions to exact inverse comparison excluding only the approved sections. State-availability guard remains restricted to masterclass and masterclass2, unchanged claim on both.
- Passed 41 focused tests, TypeScript and production build. Full suite: 596 passed, 2 opt-in integrations skipped, 1 documented pre-existing imported-content compliance assertion failing. Browser checks at 320/375/768/1440px: original protected-section HTML/computed-style parity (excluding editor-only data-loc markers), portrait loaded, all three accordion/keyboard toggles work without clipping, no overflow/errors, video play control and watch/pricing controls intact. Production six routes HTTP 200 and mobile profile flow passed; temporary server stopped. `git diff --check` and unchanged-file scope passed. No real payments, submissions or bookings.
- Checkpoint only; not published.

## Masterclass2 Portrait Removal Only — 2026-10-23
- Removed only the newly added doctor portrait, its image/aspect-ratio wrapper and unused PORTRAIT constant from the local PhysicianProfile. No replacement image or empty image-height spacer; family photo not restored. Existing text columns remain; mobile starts directly with the bio.
- Exact inverse source comparison proves all bio text, credentials, specialty badges, training/pre-medicine panels, quote, typography/colors and accordion logic are unchanged. Masterclass2 page, homepage/MedicalTeam, original masterclass and every other image/section/video/booking/payment are byte-identical. Updated only the two relevant portrait-related regressions and this tracker. Independent review passed.
- Passed 41 focused tests, TypeScript and production build. Full suite 596 passed, 2 opt-in integration tests skipped, 1 documented pre-existing imported-content compliance assertion failing. Browser 320/375/768/1440px checks: no profile image/aspect wrapper, unchanged protected-section DOM/styles, intact bio/three accordion and keyboard toggles, no clipping/overflow/runtime errors. Production six routes HTTP 200 and mobile flow passed; temporary server stopped. No submissions, bookings or payments.
- Checkpoint only; not published.

## Masterclass2 Featured In Below Video — 2026-10-23
- Moved only the existing FeaturedInStrip JSX instance from below the physician profile to immediately after the YouTube player section, before the watch CTA and bio. Component code, all eight logos, duplicate marquee items, asset paths, gradients, fonts, spacing and behavior unchanged; exactly one strip remains. No other sections changed.
- Inverse relocation produces Masterclass2.tsx byte-for-byte equal to c3e2eb43. Independent review confirms scope is page, two directly related source-order regressions and tracker only. Original masterclass, homepage, local PhysicianProfile, shared booking/payment/tracking and all other routes untouched.
- Passed 41 focused tests, TypeScript/build. Full suite 596 passed, 2 live integration tests skipped, 1 documented pre-existing imported-content compliance failure. Intercepted browser QA 320/375/768/1440px: player.nextElementSibling is banner, banner precedes watch CTA/bio, zero section-boundary gap, all logo images load, exact protected-section DOM/style parity, working bio/keyboard accordions/pricing/watch controls, no overflow/runtime errors. Six production routes HTTP 200 and mobile checks passed; temporary server stopped. No payments, bookings or submissions.
- Checkpoint only; not published.

## Masterclass2 Watch Pill Removal Only — 2026-10-23
- Removed only the Watch the Free Masterclass pill button below Featured In and its centered/padded wrapper on /masterclass2. The bio now follows the banner directly; no empty button spacer. Original masterclass retains its button. All video/arrow/cue/headline/banner/logos/bio/booking/pricing/payment markup and behavior unchanged. Unused scroll helper retained to avoid unrelated cleanup.
- Inverse source comparison proves the entire document unchanged apart from the approved wrapper deletion. Independent read-only review passed. Changed only page, two related source/order regressions and tracker.
- Passed 41 focused tests, TypeScript and build. Full suite: 596 passed, 2 integrations skipped, 1 documented pre-existing imported-content compliance failure. Intercepted responsive 320/375/768/1440px checks verify no pill/spacer, direct video→Featured In→bio adjacency, all logos loaded, preserved exact protected-section DOM/styles, accessible bio/pricing controls, loaded YouTube Play control, no overflow/runtime errors. Six production routes HTTP200 and mobile smoke passed; temporary server stopped. No payments, bookings or submissions.
- Checkpoint only; not published.

## Masterclass2 Visible Physician Bio Introduction — 2026-10-23
- Added the approved visible local heading “Meet Dr. Jumana Al-Deek, DO” and subtext “Her background, qualifications & approach to care.” directly above the full bio on /masterclass2. Reused existing Montserrat and pink/purple palette with compact responsive hierarchy; preserved aria-labelledby/heading ID.
- Replacing only the new header with the prior screen-reader heading restores the entire profile component byte-for-byte. Credentials, specialties, training, quote, narratives, accordion data/controls and portrait absence unchanged. Masterclass2 page/video/banner/booking, homepage, original masterclass, shared styles, pricing, payments and other routes untouched. Independent review passed.
- Passed 42 focused tests, TypeScript and build. Full suite: 597 passed, 2 opt-in integrations skipped, 1 documented pre-existing imported-content compliance failure. Intercepted 320/375/768/1440px browser checks: exact visible intro, accessible heading, fit/fonts/colors, working bio/pricing controls, preserved protected-section DOM/styles, no overflow/errors or submissions. Mobile/desktop screenshots reviewed. Six production routes HTTP200 and production mobile smoke passed; temporary server stopped.
- Checkpoint only; not published.

## Masterclass2 Work With Me + One-Time $39 Video Visit — 2026-10-23
- Replaced only `/masterclass2`'s old 45-minute/deposit CTA section and expandable pricing with the approved Work With Me introduction: “Thoughtful care. A plan built around you.” Two responsive cards offer the existing free 15-minute Care Team call and “Book Now — $39 per visit.” Added “About the cost of a copay—with a visit focused on you.” with explicit self-pay / insurance-copays-vary / medication-separate clarification. No visit duration or new-patient restriction was invented.
- Added isolated new checkout components and a dedicated tRPC router registered in the existing router. The new offer is one-time $39.00 USD only, using the existing protected active payment provider and sandbox/live settings. PayPal-hosted cards and eligibility-gated black Apple Pay are supported; Stripe uses its hosted Payment Element. No recurring billing, deposit, remaining balance, saved-payment mandate or shared product price was added or changed.
- Server owns product, amount, currency, signed checkout identity and mode. PayPal verifies exact requested order, approved state before capture, bound purchase unit and final independently retrieved order/capture identity/amount; capture retries use a stable provider request ID. Stripe verifies intent identity, succeeded status, received $39.00 USD and bound metadata. Wrong amount/identity/state is rejected without booking navigation. Existing payment ledger/schema is reused without migrations; no intake questionnaire or Keragon changes.
- Provider creation is idempotent, and server confirmation uses purpose-bound opaque signed tokens with stable production signing. Browser storage contains only opaque checkout/payment IDs, tokens and phase, not name/email/phone/card data. Storage failures are caught. Returning 3DS/approved payments auto-open the original-provider confirmation path; no active-provider switch, SDK reload or new purchase is used for recovery. Only server-confirmed success redirects to `/thank-you-video`; declined/unfinished/failed verification stays in checkout and retries the same payment.
- All original `/masterclass`, homepage/profile, biography on masterclass2, video/Featured In/banner/footer, shared consultation/payment components and routers, intake/thank-you flows, weight-loss pages, pricing catalog, database schema and tracking files remain unchanged. New UI and backend are page/product isolated.
- Validated 50 focused tests across seven suites; TypeScript and final build passed. Full suite: 620 passed, 2 opt-in live integration tests skipped, 1 unchanged documented imported-content LegitScript compliance scan failure. Browser QA passed at 320/375/768/1440px: approved copy/CTA order, removed old pricing, no overflow/runtime errors, compact modal, hosted-card mocked payment redirect and Escape. Additional mocked Apple Pay eligible/ineligible cases and PayPal/Stripe confirming/provider-approved recovery passed; failed confirmation never created another order/intent. Built production smoke: nine protected/current routes HTTP 200, mobile layout/payment redirect and all four same-provider recovery cases passed. No real charge, appointment, provider API call or Keragon handoff was performed.
- `git diff --check` and protected-file scope checks passed. Screenshot: `/home/ubuntu/masterclass2-work-with-me.png`. Checkpoint only; not published.

## Masterclass2 Mobile Sticky Booking Pill — 2026-10-23
- Added only on `/masterclass2`: mobile sticky rounded “Book Now — $39 per visit” button, fixed to the bottom while scrolling. Uses the page's existing magenta/purple palette and Montserrat, a 56px minimum target, visible focus ring, and safe-area-aware side/bottom offsets.
- Opens the existing $39 checkout; hides while checkout is open and returns on close. Keeps the button mounted and restores keyboard focus after the existing dialog's closing animation, without scrolling or modifying any shared checkout component. Only sticky-triggered checkout closes invoke this focus recovery.
- Reserves mobile-only bottom content clearance; hidden at >=768px, with no added desktop padding. All existing page wording, desktop layout, biography, video, banners, original `/masterclass`, prices, payment/receipt/provider code, intake and other pages are unchanged. Exact inverse comparison restores the whole page to pre-pill checkpoint `7b4cfd36`.
- Passed 48 focused tests, TypeScript and build. Full suite: 623 passed / 2 opt-in live integration tests skipped / 1 unchanged documented imported-content LegitScript compliance failure. Chromium 320/375/390/430/767/768/1024/1440px checks passed: fixed viewport position through scroll, contained target, footer clear, modal hide/restore, keyboard focus/Escape/close, no payment/submission calls or page errors, no pill on original masterclass. Mobile visual review completed. Built production six-route HTTP 200 smoke plus 375/768/1440px interaction checks passed; temporary server stopped.
- Scope review and `git diff --check` passed. Checkpoint only; not published.

## Masterclass2 Mobile Virtual-Visit Wording — 2026-10-23
- Changed only the mobile sticky button label from “Book Now — $39 per visit” to “Book a Virtual Visit — $39”. Preserved the existing “100% virtual care” statement, all other copy, $39 one-time pricing, design, safe-area positioning, modal/focus behavior and desktop visibility rules.
- Exact inverse comparison restores the entire page to `a549acfd`. Only the page's single text line, exact-label regression and this tracker changed; checkout, backend and other pages unchanged.
- Passed 48 focused tests, TypeScript/build, eight-width intercepted scroll/modal/focus/virtual-care-copy checks, mobile visual review, and production six-route HTTP 200 plus 375/768/1440px smoke checks. Full suite: 623 passing / 2 opt-in integrations skipped / 1 unchanged documented imported-content LegitScript compliance assertion failing. No real payment, booking or patient submission. `git diff --check` passed. Checkpoint only; not published.

## Masterclass2 Patient-Focused Main Headline — 2026-10-23
- On `/masterclass2` only, replaced the three-question main headline with “Thinking about becoming a patient?” and “Meet Dr. Jumana Al-Deek, DO.” Removed only the adjacent repeated credential paragraph. Kept original headline typography/colors/classes and natural responsive wrapping.
- Preserved “Watch Now—Get Answers.”, arrow/video/embed settings, Featured In, the entire full biography and its expandable sections, all booking CTAs and mobile pill, $39 checkout/payment behavior, metadata/tracking and every other page. Independent review proves exactly the two approved source transformations from `f16301b5` with all protected files byte-identical.
- Passed 49 focused regressions, TypeScript/build, six-width no-submission browser checks for exact copy/fit, biography controls and booking/modal behavior, loaded YouTube Play controls and mobile/desktop visual review, plus six production HTTP 200 routes and 375/768/1440px production checks. Browser-only control-label assumption was corrected to YouTube's actual “Play video” mobile label; website video code unchanged. Full suite: 624 passing, 2 live integration tests skipped, 1 unchanged documented imported-content LegitScript compliance assertion failing. No real payments, bookings or patient submissions. `git diff --check` passed. Checkpoint only; not published.

## Masterclass2 Homepage-Style Hero Header — 2026-10-24
- On `/masterclass2` only, replaced “Thinking about becoming a patient? Meet Dr. Jumana Al-Deek, DO.” with the four-line homepage-style headline: “Menopause,” / “Hormones” / “& Weight Loss.” / “Done Right for You.” Added “100% Virtual” directly underneath. No repeated credential block restored.
- Copied the homepage's exact Montserrat typography, 900-weight/1.05 line-height headline, -0.02em spacing, responsive clamp, and 135deg #E8339E-to-#7A1E7E clipped-text gradient from HomeHrt3/MedicalTeam. Copied its 800-weight #111111 virtual subheading, responsive clamp and -0.01em spacing. Preserved this page's centered layout, hero surfaces and spacing outside the replaced heading block.
- Preserved video/arrow/Watch Now cue, Featured In, full biography/accordions, $39 booking buttons/mobile pill, payment/storage/server behavior, routing/SEO/tracking and all other pages including homepage and original masterclass. Independent review confirms replacing only the new H1 and removing only the new virtual paragraph restores the exact prior page from d8dac759.
- Passed 49 existing focused regressions and 3 new exact-copy/style tests, TypeScript/build, six-width development and 375/768/1440px production browser tests, exact computed homepage font/gradient/subheading parity, four unwrapped lines, no clipping/overlap/overflow or first-party runtime errors, retained video Play controls and bio/booking behavior. Six production routes HTTP 200; mobile/desktop visual review completed. Full suite: 627 passing, 2 live integrations skipped, 1 unchanged documented imported-content LegitScript assertion failing. Tight homepage line-height's normal glyph metrics were accounted for in browser-only assertions; no extra website edits made. No real bookings, payments or patient submissions. `git diff --check` and protected-file scope checks passed.
- Checkpoint only; not published.

## Masterclass2 Original Family Photo Restoration — 2026-10-24
- On `/masterclass2` only, restored the original `/manus-storage/jumana-family-masterclass_238b56a3.webp` family photo directly below Featured In and above the existing doctor biography. Reused original alt text and dimensions; moderate centered 340px mobile / 390px desktop maximum width, natural height and object-contain preserve the full image. No caption or new portrait.
- Removing only the 13-line image block restores the page byte-for-byte to the prior saved checkpoint. Existing headline, YouTube/arrow, banner, full biography/accordions, Work With Me, mobile booking pill and checkout remain unchanged. Original `/masterclass`, homepage, intake, pricing, payment/backend and all other pages are untouched. Adapted only related photo/placement/asset tests.
- Validated 35 focused regressions, TypeScript and production build. Full suite: 630 passed, 2 opt-in integrations skipped, 1 documented pre-existing imported-content LegitScript compliance failure; no new regressions. Responsive actual image load and preserved full aspect ratio passed at 320/375/430/768/1024/1440px, with no overflow or page errors. Bio accordions, video controls and unchanged booking modal checked with external actions blocked. Mobile/desktop screenshots visually reviewed.
- Production smoke: six routes HTTP 200; restored photo and preserved controls passed at 375/768/1440px. Temporary server stopped by the finite runner. Independent scope review and git diff --check passed. No booking, payment or patient submission performed. Checkpoint only; not published.

## Masterclass2 Compact Stacked Booking Pills — 2026-10-24
- On `/masterclass2` only, replaced the large Work With Me offer cards, repetitive headings and paragraphs with two compact full-width stacked pills under a simple Work With Me heading. Preserved the existing 100% virtual care / 17-state availability line.
- Outlined first CTA: Book a Free 15-Minute Call; helper: Care Team · General information, not medical advice. Gradient second CTA: Book a Virtual Visit — $39; helper: About the cost of a copay—with care focused on you. Clear small disclosure: Self-pay—we don’t accept insurance. Copays vary by plan. Medication priced separately.
- Original free-call destination and paid-modal handler remain unchanged, as do sticky mobile booking, header, video, Featured In, original family photo, full bio/accordions, footer, all payment/server code, homepage, original masterclass, intake and other routes. Reversing only the booking-section replacement reconstructs the prior page byte-for-byte. Independent review passed.
- Validated 36 focused tests, TypeScript and production build; six-width intercepted browser layout and existing navigation/modal/sticky checks passed (320/375/430/768/1024/1440px), no overflow or first-party runtime errors. Six production routes HTTP 200; production 375/768/1440px checks passed. Full suite: 631 passed / 2 opt-in integration tests skipped / 1 documented pre-existing imported-content LegitScript compliance failure. No new regressions, real orders, charges, bookings or submissions. Mobile/desktop screenshots reviewed; git diff --check clean.
- Checkpoint only; not published.

## Masterclass2 Connection-Option Clarity — 2026-10-24
- On `/masterclass2` only, renamed the section to “Choose How to Connect”; retained the free-call pill and Care Team/general-information helper; changed only the section’s paid pill to “Book a Video Visit — $39” and its helper to “With Dr. Al-Deek · About the cost of a copay.”
- Grouped each helper closer to its button (6px), tightened stacked gaps (16px), and made the unchanged self-pay/insurance/medication disclosure darker using the existing #5a4452 color. Preserved equal pill dimensions, outlined/gradient styling, free-call destination, paid modal action and mobile sticky wording.
- Independent review proves the page is byte-identical outside the booking section. No checkout/backend, intake, homepage, original masterclass, biography, family photo, video, banner, footer or other route changes.
- Validated 37 focused tests, TypeScript/build, six responsive widths (320/375/430/768/1024/1440) and three production widths. Both booking actions passed intercepted browser checks; six production routes HTTP 200. Mobile/desktop screenshots reviewed. Full suite: 632 passed, 2 opt-in integration tests skipped, 1 documented pre-existing imported-content compliance failure; no new regressions. Clean git diff whitespace. No real payment, booking or submission.
- Checkpoint only; not published.

## Masterclass2 Supporting Text Readability — 2026-10-24
- On `/masterclass2` only, increased the four supporting paragraphs in Choose How to Connect (availability, free-call helper, video-visit helper, self-pay disclosure) to 15px, medium weight 500, 24px line height and existing darker charcoal #5a4452.
- All wording, heading, buttons, pill dimensions/styles, spacing, booking actions and sticky button remain unchanged; no other section, checkout, backend, intake or page changes. Independent exact inverse comparison restores the full source to the previous checkpoint by reversing only four paragraph class strings.
- Validated 38 focused tests, TypeScript/build, six responsive widths and three production widths: all four text styles computed correctly with no overflow; both booking actions and sticky behavior preserved. Six production routes HTTP 200; mobile/desktop screenshots reviewed. Full suite: 633 passed, 2 opt-in integrations skipped, 1 documented pre-existing imported-content compliance failure, no new regressions. Clean diff whitespace; no real booking, payment or submission.
- Checkpoint only; not published.

## Masterclass2 Book My Visit CTA — 2026-10-24
- On `/masterclass2` only, changed the main paid booking button and mobile sticky pill to `Book My Visit — $39`. Changed the main paid helper to `Meet with Dr. Al-Deek by video · About the cost of a copay.`
- Preserved free-call copy/action, insurance disclosure, all styles/typography/spacing, existing $39 checkout, mobile behavior, biography/video and all other pages. Independent reversal of exactly three literal text replacements restores the previous page byte-for-byte.
- Validated 32 focused tests, TypeScript/build, six responsive widths and three production widths with no overflow/errors and unchanged free-call navigation, paid-modal opening and sticky behavior. Six production routes HTTP 200; mobile/desktop visuals reviewed. Full suite 633 passing, 2 opt-in integrations skipped, 1 documented pre-existing imported-content compliance assertion failing; no new failures. No real booking, payment or submission.
- Checkpoint only; not published.

## Masterclass2 Disclosure-Line Removal — 2026-10-24
- Removed only the requested `Self-pay—we don’t accept insurance. Copays vary by plan. Medication priced separately.` paragraph from `/masterclass2`. Preserved the copay comparison, both booking pills, mobile sticky pill, all styling/handlers, $39 payment behavior and every other page.
- Independent byte-level inverse confirms reinserting the sole deleted paragraph restores the complete previous page. Related section tests now guard absence of this paragraph and the unchanged three remaining readable supporting paragraphs.
- Validated 32 focused tests, TypeScript/build, six responsive widths and three built-production widths with unchanged free-call/paid-modal actions; six production routes HTTP 200. Mobile screenshot reviewed; no overflow/errors or external submissions/payments. Full suite: 633 passing, 2 opt-in integrations skipped, 1 documented pre-existing imported-content compliance failure; no new regressions. Whitespace/protected-file checks passed.
- Checkpoint only; not published.

## Masterclass2 Only $39 Booking CTA — 2026-10-24
- On `/masterclass2` only, changed both the main paid booking button and mobile sticky pill to `Book My Video Visit — Only $39!`.
- Exactly two literal label replacements; independent inverse restores the entire previous page byte-for-byte. All supporting copy, copay comparison, styles, spacing, booking handlers, $39-per-visit charge, free-call action and other pages unchanged.
- Validated 32 focused tests, TypeScript/build, six responsive widths and three built-production widths with exact labels fully contained in both pills, unchanged free-call navigation/modal opening and sticky behavior; six production routes HTTP 200. Mobile visual reviewed. Full suite: 633 passing, 2 opt-in integrations skipped, 1 documented pre-existing imported-content compliance failure; no new failures. Whitespace/protected-file checks passed. No actual payment, booking or submission.
- Checkpoint only; not published.

## Masterclass2 Hero Hierarchy Refinement — 2026-10-24
- On `/masterclass2` only, preserved the exact four-line homepage-style headline, Montserrat and pink/purple gradient while refining scale and line-height. Changed the single `100% Virtual` line into a small outlined pill. Made the unchanged `Watch Now—Get Answers.` prompt smaller with one decorative standard play icon and tighter cue spacing.
- Original background, pulsing/reduced-motion arrow, full YouTube iframe, Featured In, family photo, biography, main/sticky booking labels/actions, actual $39 charge, checkout/backend and every other page unchanged. Independent read-only diff/normalization review passed. Updated only hero/approved-comparison tests.
- Validated 37 focused regressions, TypeScript/build, six responsive widths and three production widths: exact four lines without clipping/overlap, original homepage font/gradient, small badge, decorative play cue, loaded YouTube Play controls, preserved bio accordion/modal/sticky behavior. Six built-production routes HTTP 200; mobile/desktop visuals reviewed. Full suite: 635 passing, 2 opt-in integrations skipped, 1 documented pre-existing imported-content compliance failure; no new regressions. Whitespace/protected-file checks passed. No payment, booking or submission.
- Checkpoint only; not published.

## Masterclass2 Hero Refinement Revert — 2026-10-24
- Per explicit approval, reverted only the latest hero refinement on `/masterclass2`: previous headline size/line-height, large `100% Virtual` text and bold `Watch Now—Get Answers.` cue without the play icon; previous cue gaps restored.
- Page and three hero-related regression files now match checkpoint 5395a2dd byte-for-byte. Both `Book My Video Visit — Only $39!` booking labels remain. Original background, arrow animation, video, family photo, biography, all booking/payment handlers, $39 charge, other pages and backend unchanged. Prior tracker history retained; this is not a whole-project rollback.
- Validated 35 focused tests, TypeScript/build, six responsive widths and three built-production widths, loaded video controls and original homepage style parity; six production routes HTTP 200. Mobile visual and independent exact-source review passed. Full suite: 633 passing, 2 opt-in integrations skipped, 1 documented pre-existing imported-content compliance failure; no new failures. Whitespace/protected-file checks passed. No payment, booking or submission.
- Checkpoint only; not published.

## Masterclass2 Orlando Family Recognition Badge — 2026-10-24
- Added only one compact linked badge beneath `Meet Dr. Jumana Al-Deek, DO` in the local masterclass2 biography: `Recognized as a 2026 Top Physician` / `Orlando Family Magazine`. Existing introduction, biography data, credentials, accordions, page hero/video/photo, both Only $39 booking buttons and actual checkout unchanged. No homepage, original masterclass, intake, backend, routing or global-style changes.
- Official source verified Dr. Jumana Al-Deek under Family Medicine: https://www.orlandofamilymagazine.com/current-issue/2026-top-physicians/. Linked directly with safe new-tab attributes and accessible new-tab text. Reused the profile's Montserrat and soft pink/purple palette; no numerical ranking, #1 claim, endorsement claim or fabricated official logo.
- Independent exact-source check: removing the sole added anchor restores the profile byte-for-byte to baseline 52fb73f4. Updated only its related regression test. Validated 36 focused tests, TypeScript/build, six responsive widths and three production widths: badge fit/placement, source URL, keyboard access and original hero/video/bio/booking/sticky behavior; six production routes HTTP 200. Mobile/desktop screenshots reviewed, protected-file/whitespace checks passed. Full suite: 634 passing, 2 opt-in integrations skipped, 1 documented pre-existing imported-content compliance failure; no new failures. No payment, booking or submission.
- Checkpoint only; not published.

## Masterclass2 Balanced Headline Layout — 2026-10-24
- On `/masterclass2` only, retained exact headline wording in three centered lines: `Menopause, Hormones` / `& Weight Loss.` / `Done Right for You.`. Grouped the topics into two lines and made the promise 0.8em with an 8px/12px mobile/desktop gap. Responsive topic sizing is `clamp(1.375rem, 7vw, 3.5rem)`, measured to fit narrow phones. Original Montserrat, weight, relative line-height/tracking and pink-purple gradient retained; no forced nowrap.
- Everything outside the single h1 is byte-identical to 824dc8db: 100% Virtual and its typography, watch prompt/arrow/video, recognition badge, biography, family photo, both Only $39 buttons, booking and payment logic. Updated only the associated homepage-headline regression. Other pages, shared components, backend, intake, prices and routing untouched.
- Independent scope review and inverse source equality passed. Validated 37 focused tests, TypeScript/build, six responsive widths (320/375/430/768/1024/1440) and three built-production widths: all three lines fit and are centered, promise is smaller with exact gap, font/gradient/virtual subheading unchanged, badge/bio/booking/sticky work with no browser errors or submissions. Six production routes HTTP 200; mobile/desktop visuals reviewed. Full suite: 635 passing, 2 opt-in integration tests skipped, 1 unchanged documented imported-content compliance failure; no new regressions. `git diff --check` and protected-file scope checks passed.
- Checkpoint only; not published. No bookings, payments or patient submissions.

## Masterclass2 Paid-First Booking Pills — 2026-10-24
- Swapped only the two complete booking blocks on `/masterclass2`: Book My Video Visit — Only $39! first, Book a Free 15-Minute Call second. Each supporting line moved with its button. Wording, colors, styles, spacing, actions, mobile sticky CTA and the rest of the page remain unchanged.
- Independent read-only review proves each block byte-identical to baseline 65b3b2a6 and inverse swap restores the entire document. Updated only the order-specific test title/assertion. All protected pages, shared components, backend and payment logic unchanged.
- Passed 30 focused tests, TypeScript/build, six responsive widths (320/375/430/768/1024/1440), three built-production widths and six production HTTP 200 routes. Paid-first order, equal pill sizes, helper attachment/readability, free-call navigation, existing checkout opening and sticky controls passed with no overflow/errors/submissions/payments. Mobile/desktop visuals reviewed. Full suite: 635 pass / 2 opt-in skipped / 1 unchanged documented imported-content compliance failure. Whitespace and scope checks passed.
- Checkpoint only; not published.

## Weight-Loss & Menopause V2 Duplicate — 2026-10-24
- Duplicated `/weight-loss-menopause` as independent `/weight-loss-menopauseV2` with isolated component, CSS selectors/keyframes and root-scoped interactions. Preserved exact design, wording, prices, images, shared catalog rendering (seven GLP-1 and four pictured HRT cards), header/footer, interactions and external intake destination `https://intake.medmethoddirect.com/`. Original page, shared catalog, intake/payment workflows and other pages unchanged.
- Registered exact user-cased and trailing-slash routes, matched social-proof suppression, and copied route metadata with the V2 canonical URL and `noindex,follow`. V2 remains outside the sitemap. Added six inverse-parity, routing, namespace, catalog/link and metadata regressions.
- Validation: 16 original/V2 targeted tests passed; TypeScript and build passed. Responsive text, image, link and computed-style parity passed at 320/375/768/1440px, including medication toggles, estimator, app tabs, FAQ, sticky CTA, SPA navigation and intercepted intake navigation. Mobile/desktop screenshots reviewed; six built-production routes HTTP 200 and production parity passed at 375/1440px. Scope and whitespace checks passed. Full suite: 641 passed, 2 opt-in integrations skipped, 1 documented pre-existing LegitScript imported-content scan failure in `client/index.html`, left unchanged and out of scope.
- No real patient submissions, SMS, payments or external provider actions. Checkpoint only; not published.

## Menopause V2 Preview Entry Cleanup — 2026-10-24
- Removed only the redundant `/weight-loss-menopauseV2/` Route declaration so the preview lists one original page and one V2 page. All original/V2 page, style, interaction, pricing, link and metadata files remain unchanged. The existing router still accepts a trailing slash without a separate declaration.
- Updated the regression to require exactly one V2 Route entry. Passed all 16 original/V2 tests, TypeScript, whitespace and protected-file scope checks. Safely intercepted browser checks confirmed original, V2 and trailing-slash V2 each render exactly one correct page.
- Checkpoint only; not published.

## Menopause V2 Hero Copy — 2026-10-24
- On `/weight-loss-menopauseV2` only, changed the hero headline to `Text a Doctor NOW — For FREE!` and the supporting pill to `Explore your options for Weight Loss, GLP-1s, Menopause & Hormone Therapy.` Topic names remain bold and `For FREE!` reuses the existing pink/purple headline emphasis. Existing Montserrat, CSS, responsive wrapping, design, pricing, intake links and all other content unchanged; original `/weight-loss-menopause` untouched.
- Updated exact-copy and inverse-source regressions, preserving whole-page parity outside the two approved hero lines. Passed 17 original/V2 tests, TypeScript and whitespace/protected-file checks. Safely intercepted browser checks passed at 320/375/768/1440px for exact text, bold topics, existing font/gradient, unchanged pricing and no clipping/overflow/overlap; original headline confirmed unchanged.
- Checkpoint only; not published. No patient submissions, messages, payment or provider actions.

## Menopause V2 Hero Breathing Room — 2026-10-24
- On V2 only, removed the entire hero membership-price/refund/billing block. Converted the supporting pill to clean 17–20px paragraph text without its border or dot, retaining exact wording and bold purple topic names. Balanced the existing headline sizing and added 26–32px headline-to-description and 32–36px description-to-button gaps, with extra mobile top padding. Original fonts/colors, CTA wording/link, animated phone, other pricing and sections, original page and payment/intake workflows untouched.
- Extended inverse-source tests to reverse only the approved hero changes and appended hero-scoped CSS. Passed 18 original/V2 regressions, TypeScript and whitespace/protected-file checks. Safely intercepted browser checks at 320/375/768/1440px verified exact copy, readable typography, measured gaps, no hero price/pill, no clipping/overflow, existing intake link and other pricing, and unchanged original hero.
- Checkpoint only; not published. No patient submissions, messages, payment or provider actions.

## Menopause V2 Specialist Headline — 2026-10-24
- Changed only the V2 hero wording to `Text a Weight Loss & Hormone Specialist NOW — For FREE!` and `Explore your options for GLP-1s, Menopause & Hormone Therapy.` Current refined design, fonts/colors, spacing, natural wrapping, bold topic styling, removed hero pricing block, phone, CTA links and all other content retained. Original page, CSS, interactions, routing and backend unchanged.
- Updated exact-copy regression expectations. All 18 original/V2 tests, TypeScript and whitespace/protected-file checks passed. Safely intercepted responsive checks at 320/375/768/1440px passed for exact wording, wrapping without clipping/overflow, original spacing/font/gradient and intake link.
- Checkpoint only; not published. No patient submissions, messages, payment or provider actions.

## Menopause V2 Bodoni Moda Trial — 2026-10-24
- Applied Bodoni Moda at the existing 700 weight only to the V2 hero headline, with optical sizing enabled. Loaded the verified Google Fonts stylesheet through the V2 page head only. Supporting text, buttons, phone and all other sections remain in their existing Montserrat fonts. Wording, colors/gradient, sizes and spacing retained; original page and all other files/workflows untouched.
- Passed 19 original/V2 regressions, TypeScript and whitespace/protected-file checks. Safely intercepted browser checks at 320/375/768/1440px confirmed the actual Bodoni Moda font loads (not a fallback), headline fits without clipping/overflow, existing gaps/gradient, and unchanged supporting/button/phone typography. Original remains Montserrat and the V2 font link is removed when leaving the page.
- Verified source: `https://fonts.googleapis.com/css2?family=Bodoni+Moda:opsz,wght@6..96,700&display=swap`. Checkpoint only; not published. No patient submissions, messages, payments or provider actions.

## Menopause V2 Playfair Display Replacement — 2026-10-24
- Replaced Bodoni Moda with Playfair Display at the existing 700 weight only on the V2 hero headline. Changed only the V2-owned font link and h1 font-family rule, plus corresponding regressions. Exact wording, colors/gradient, sizes and spacing retained. Supporting text, buttons, phone and other sections remain in their existing Montserrat fonts; original page, shared font assets and all other pages/workflows untouched. No Bodoni link or font rule remains in V2.
- Passed 19 original/V2 regressions, TypeScript and whitespace/protected-file checks. Browser checks at 320/375/768/1440px confirmed actual Playfair Display loading, no clipping/overflow, existing gaps/gradient/intake link, and unchanged supporting/button/phone fonts. Original remains Montserrat and V2-owned font link is removed when leaving the page. Existing shared Playfair assets serving unrelated pages were preserved.
- Verified source: `https://fonts.googleapis.com/css2?family=Playfair+Display:wght@700&display=swap`. Checkpoint only; not published. No patient submissions, messages or payments.

## Menopause V2 Reference Font Only — 2026-10-24
- Per the user's latest clarification, use only the reference page's DM Serif Display headline font at its natural regular 400 weight. Restored the original V2 design before applying the font-only change; no reference palette/layout/phone/button redesign retained. Black headline, pink/purple gradient, original background, spacing, sizes, phone content/appearance, links and all other sections unchanged. Supporting text, buttons and phone retain Montserrat. Original/reference pages untouched.
- Changed only the page-owned font link and V2 h1 font family/weight, with corresponding regressions. Exact inverse comparison against checkpoint dd0aaab2 proves all remaining page/CSS bytes are identical. Passed 19 original/V2 tests, TypeScript and scope/whitespace checks. Provider-blocked browser checks at 320/375/768/1440px confirmed actual DM Serif Display loading, original black/pink/purple colors/background/button gradient, preserved spacing and other fonts, no clipping/overflow, and original route unchanged.
- Checkpoint only; not published. No patient submissions, messages, payments or provider actions.

## Menopause V2 Concise Doctor Hero — 2026-10-24
- Applied the approved two-line headline “Text a Doctor now” / “For FREE!” and supporting line “to explore GLP-1s, menopause & hormone therapy.” Enlarged the existing DM Serif Display headline and used a smaller regular serif supporting line, preserving the original black/pink/purple colors, background, CTA, phone, wording/prices elsewhere, links and all other sections/pages. Only two hero markup lines and appended hero-scoped typography rules changed.
- Independent regression update passed 20 original/V2 tests. TypeScript, build, whitespace and protected-file checks passed. Exact inverse comparison against b5dd9ba5 restores the whole page; CSS prefix remains byte-identical and the append contains typography only. Safely intercepted browser checks at 320/375/430/768/1024/1440px confirmed exactly two larger headline lines, smaller serif supporting text, actual font load, preserved palette/button/phone/intake link, and no clipping, overlap or overflow. Mobile/desktop screenshots reviewed.
- Checkpoint only; not published. No patient submissions, messages, payments or provider actions.

## Menopause V2 Supporting-Line Readability — 2026-10-24
- Refined only “to explore GLP-1s, menopause & hormone therapy.” using medium-weight Montserrat, slightly larger responsive sizes and 1.5 line-height. Intro uses existing black and treatment names existing deep purple. Wording, DM Serif Display headline, buttons, phone, all page markup/images/prices/links/interactions, original/reference pages and every other section remain unchanged.
- Appended five supporting-text-only CSS lines plus related regression/tracker changes. CSS prefix is byte-identical to checkpoint 23648d0b; page TSX and protected files unchanged. Independent regressions: 21 original/V2 tests passed. TypeScript/build, scope and whitespace checks passed. Provider-blocked browser checks at 320/375/430/768/1024/1440px confirmed medium Montserrat, larger size/line spacing, black/purple contrast 17.95:1 and 8.62:1, unchanged headline/button/phone computed styles, preserved intake link, and no clipping/overlap/overflow. Mobile/desktop visuals reviewed.
- Checkpoint only; not published. No patient submissions, messages, payments or provider actions.

## Menopause V2 Compact How It Works — 2026-10-24
- Simplified only V2's How it works into the exact three approved steps: “Complete your intake (5–10 min)”, “Text with your doctor”, and “Discuss your options with your doctor, based on your evaluation.” Removed explanatory paragraphs/list. Compact numbered cards use the hero's DM Serif Display for headings, Montserrat numbers, existing black/pink-purple palette, downward arrows in a mobile stack and rightward arrows across three desktop columns. Tighter padding/spacing and phone-safe text sizing; no teal recoloring.
- Whole-page inverse comparison restores checkpoint 7461a773 after replacing only the section; original CSS prefix remains byte-identical with appended #how-it-works-only rules. Hero/supporting line, other sections, prices/images/intake links, interactions, original/reference pages and backend untouched. Independent and final focused regression checks passed 23 original/V2 tests; TypeScript, final build, whitespace and protected-file checks passed. Provider-blocked browser QA at 320/375/430/768/1024/1440px passed exact copy/three cards, no extra text, serif/palette/arrows/layout, unclipped content and unchanged styles across all other sections. Existing medication toggle behavior retained. Mobile/desktop section screenshots reviewed.
- Checkpoint only; not published. No patient submissions, messages, payments or provider actions.

## Menopause V2 How It Works Placement — 2026-10-24
- Moved the exact unchanged How it works block directly below Featured In on V2 only. Order is now Hero → Featured In → How it works → medication pricing → estimator → remaining sections. No duplicate block. All copy, styles, prices, images, links, interactions and other pages unchanged; CSS untouched.
- Inverse move restores the entire page byte-for-byte to checkpoint 9c29f266. Updated only order/parity regressions and tracker. Passed 24 original/V2 tests, TypeScript/build, whitespace and protected-file checks. Provider-blocked browser checks at 320/375/768/1440px confirmed direct sibling adjacency, one section, preserved copy/serif/responsive cards/intake link, and no overlap/overflow.
- Checkpoint only; not published. No patient submissions, messages, payments or provider actions.

## Menopause V2 GLP-1 Medication Display Update — 2026-10-24
- Updated only the seven V2 GLP-1 cards to the approved exact names, prices and dose/supply details. Reused the already-approved shared read-only display entries without modifying the shared catalog: Semaglutide $129/month fixed; Tirzepatide $149 to $299/month; Liraglutide $115 with 28-day supply (no /month); Wegovy Pen $349/month fixed; Wegovy Pill $149 to $299/month; Zepbound KwikPen $299 to $449/month; Foundayo Pill $149 to $299/month. Displayed vial ranges, multidose formulation, pill strengths and pen quantities/doses exactly as approved. HRT retains its original data/rendering. Existing images, clinical notes, card CSS, external intake links, membership prices, other sections and original/intake/reference pages unchanged.
- Only V2 card display typing/renderer plus corresponding regressions/tracker changed. Exact inverse restores the whole V2 source to checkpoint 1c42f1f2; shared catalog, CSS, interactions and protected files unchanged. Independent original/V2 regressions passed 25 tests; TypeScript/build, whitespace and scope checks passed. Provider-blocked browser QA at 320/375/430/768/1024/1440px verified all seven exact names/prices/supplies/specs, existing images/notes/links, GLP-1/HRT toggles, and unchanged HRT DOM excluding development-only source-location annotations; no clipping or overflow. Desktop cards visually reviewed.
- Automatically saved as a checkpoint only; not published. No patient submissions, messages, payments or provider actions.

## Menopause V2 Same-Price-at-Every-Dose Labels — 2026-10-24
- Replaced “fixed price” only on V2’s two fixed-price GLP-1 cards: Compounded Semaglutide now “$129/month — same price at every dose”; Wegovy Pen now “$349/month — same price at every dose.” All numerical prices, dose-based ranges, Liraglutide’s $115 / 28-day supply, dose details, HRT, styles, images, notes, intake links, other sections and pages remain unchanged. Shared catalog untouched; display-only wording replacement occurs inside V2’s GLP-1 branch.
- Exact inverse of the single price-expression line restores the entire page to checkpoint c3c3073b. Only that source line, related regressions and tracker changed. Passed 26 original/V2 tests, TypeScript/build, whitespace and protected-file checks. Provider-blocked browser QA at 320/375/430/768/1024/1440px confirmed both new labels and every unchanged card detail, original images/notes/HRT DOM/links, working toggles and no clipping/overflow.
- Automatically saved as a checkpoint only; not published. No patient submissions, messages, payments or provider actions.

## Menopause V2 Uploaded Hero Design — 2026-10-24
- Applied the user-uploaded `medmethod_hero.html` design only to the V2 hero: exact “Text a Weight Loss & Hormone Doctor now. For FREE!” headline, Playfair Display headline / DM Sans supporting text, white/navy/pink-purple design, underlined FREE, updated CTA proportions and spacing, exact “Explore your options for GLP-1s, menopause & hormone therapy.” supporting text and retained by-text/no-video note. Kept original phone frame/notch, doctor photo and HIPAA badge, with a smaller 310px phone / 580px screen and 18px message text. Replaced the lengthy conversation with the two exact uploaded patient/doctor messages; illustrative label and reduced-motion-safe sequencing retained. Composer is decorative, not a functional messaging control. Original secure-intake CTA remains `https://intake.medmethoddirect.com/`, not the attachment’s landing-page backlink.
- Full hero inverse plus removal of the new page-owned font link restores the complete page to checkpoint 14aeda50. Previous CSS retained, with only hero-scoped rules appended; unchanged DM Serif link retained for How it works. Interactions, navigation, Featured In → How it works placement, GLP-1 labels/pricing/HRT/catalog, every other section/page and backend untouched. Independent strict original/V2 regressions passed 26 tests; TypeScript/build, whitespace and protected-file scope checks passed. Provider-blocked browser QA at 320/375/430/768/1024/1440px verified exact copy/fonts, smaller original phone/photo/badge, complete 18px message fit above composer, correct CTA, no text clipping/overflow, and computed-style parity across all non-hero sections. Normal animation and reduced-motion checks passed; desktop/mobile screenshots visually reviewed.
- Automatically saved as a checkpoint only; not published. No patient submissions, messages, payments or provider actions.

## Menopause V2 Simple Headline Ampersand — 2026-10-24
- Changed only the headline “&” from ornate Playfair Display to the existing DM Sans font using one symbol-only span and CSS rule. A zero-height inline line box prevents the alternate font metrics from enlarging the headline; the visible glyph keeps the original font size, color, weight and letter spacing. All other headline wording/fonts, hero styling/layout, phone, links, pricing, sections/pages and interactions unchanged. No new font asset or global stylesheet change.
- Exact inverse of the ampersand wrapper and its one CSS rule restores the page/styles byte-for-byte to checkpoint 0e26c98f. Passed 27 original/V2 tests, TypeScript, final build, whitespace and protected-file checks. Provider-blocked browser checks at 320/375/768/1440px confirmed DM Sans only on the symbol, Playfair for the rest, unchanged visible glyph size/color/weight/tracking and exact headline bounds, no overflow/clipping, and unchanged secure-intake link.
- Automatically saved as a checkpoint only; not published. No patient submissions, messages, payments or provider actions.

## Menopause V2 Uploaded Ampersand Shape — 2026-10-24
- Replaced only the V2 headline ampersand’s visual shape with the exact user-uploaded `IMG_8814.PNG` glyph. Original upload untouched; white background/margins removed into a 101×117px transparent PNG stored outside the project and uploaded via webdev storage as `/manus-storage/menopause-v2-reference-ampersand_40428d79.png`. Applied as a contained, nonrepeating inline CSS mask so the glyph inherits the existing headline color. Kept the accessible ampersand text and all TSX unchanged; symbol-only sizing/baseline/overflow rules keep the headline’s original dimensions. No generated replacement shape or guessed font.
- Only the existing symbol CSS rule, corresponding regression and tracker changed; original page, all other V2 typography/layout, phone/messages, pricing/catalog, sections, links, interactions and backend untouched. Passed 27 original/V2 tests, TypeScript/final build, whitespace and protected-file checks. Provider-blocked browser checks at 320/375/768/1440px verified real 101×117 asset loading, existing headline color and exact bounds, unchanged accessible wording, no clipping/overflow, and original intake URL. Mobile/desktop previews visually confirmed the reference shape.
- Automatically saved as a checkpoint only; not published. No patient submissions, messages, payments or provider actions.

## Menopause V2 Featured In Straight Bottom Edge — 2026-10-24
- Removed only the curved overlay at the Featured In → How it works boundary by hiding `#how-it-works.wave-top::before` inside V2’s isolated CSS scope. Banner itself, colors, logo images/animation, section spacing, content/order, uploaded ampersand/hero, cards/prices, interactions and other pages unchanged. All TSX and original/global CSS untouched.
- Removing the one-line override restores the whole stylesheet byte-for-byte to checkpoint 93822eea. Passed 28 original/V2 tests, TypeScript/build, whitespace and protected-file checks. Provider-blocked browser checks at 320/375/768/1440px confirmed the hidden wave/straight edge, exact unchanged banner dimensions/colors/padding/animation/logo sources, unchanged How it works geometry/direct adjacency and no overflow. Original menopause page’s curve remains unchanged. Mobile/desktop previews checked.
- Automatically saved as a checkpoint only; not published. No patient submissions, messages, payments or provider actions.

## Menopause V2 Free Doctor Evaluation and Text Care — 2026-10-24
- Replaced all old $49/month membership/first-month payment copy on V2 with free doctor evaluation and care by text; medication remains priced separately. Updated medication-section intro, main pricing heading/body/accessible label, FREE price block, mobile sticky FREE text-care label and aria label. Updated medication-cost/app FAQ and Patient perspectives label; replaced the old $49 refund FAQ with a free-care FAQ retaining clinician-appropriate prescribing. Removed the obsolete $30 video add-on without adding a new video offer. Existing free app bonus/testimonials, clinical safety language, medication names/prices/doses/images/notes, hero/ampersand, colors/styles, straight Featured In edge, section order, links and other pages unchanged. No intake/checkout/backend changes.
- Eleven exact copy replacements reverse to the complete prior V2 source at checkpoint 6b9a64f3. CSS, V2 interactions, shared catalog, original pages, routing/metadata and backend untouched. Independent strict original/V2 regression checks passed 30 tests, including reverse-copy normalization, free-care FAQs/pricing/sticky label/ARIA and absence of old fee/payment/refund/$30 wording. TypeScript/build, whitespace and protected-file checks passed. Provider-blocked responsive checks at 320/375/430/768/1024/1440px confirmed free-care messaging, every unchanged seven GLP-1 and four HRT price, medication toggles/FAQ, sticky CTA and original external-intake destination, no clipping/overflow. Mobile/desktop pricing and mobile medication/sticky screenshots visually reviewed.
- Automatically saved as a checkpoint only; not published. No patient submissions, messages, payments or provider actions.

## Menopause V2 Homepage-Style Doctor Biography — 2026-10-25
- Replaced only V2's doctor section with an independent homepage-style physician profile component. Reused the actual homepage portrait and existing content: Meet Dr. Jumana Al-Deek, DO, MS; three credential pills and six specialty/focus pills; 50,000+ patients seen proof and free direct-text-care line; five existing education/training entries, NASM pre-medicine background, physician quote, expanded Practice Focus/Philosophy, and three native accessible clinical/training details. White two-column desktop card with soft rose education panel; mobile stacks the intro/uncropped portrait/bio and training panel. No new credentials, state-count claims, coach section, extra Featured In or booking/paid offer. Existing homepage/shared component remains untouched.
- Added only the isolated V2 bio component import/invocation and #doctor-scoped CSS after a new marker. Full page inverse returns source to checkpoint 2a9b60a4; old CSS prefix remains byte-identical. Hero/ampersand/phone, straight banner edge, section order, free-care pricing, medication catalog/cards/prices, links/interactions, homepage/original/other pages and backend untouched. Independent and final targeted original/V2 regression suites passed 35 tests, including homepage fact/content parity, complete inverse normalization, portrait/native accordion and CSS isolation contracts. Final TypeScript/build, whitespace and protected-file checks passed.
- Provider-blocked QA at 320/375/430/768/1024/1440px passed real homepage portrait loading without cropping, one visible portrait, exact credentials/focus/training counts, three mouse/Enter/Space-operable details, single plus/minus icons, balanced headings and no overflow. Six-width free-care/medication QA also passed all unchanged seven GLP-1/four HRT prices, toggles/FAQ/sticky/intake link. Desktop and mobile intro/training previews reviewed.
- Automatically saved as a checkpoint only; not published. No patient submissions, messages, payments or provider actions.

## Menopause V2 Complete Homepage Credential Badges — 2026-10-25
- Added only the three missing homepage credential-row badges: Metabolism, Mom of Four and Licensed in 12 states. User explicitly confirmed that 12 states is current. V2 now matches all six homepage badges in the same order: Board-Certified DO, Menopause Specialist, Metabolism, Author, Mom of Four, Licensed in 12 states. No other bio content, focus areas, education, portrait, design/CSS, hero, prices, links, page sections, homepage/original pages or backend changes.
- The single credential-array line reverses to the complete prior bio component at checkpoint f776c9b6. Updated only corresponding exact homepage-list and confirmed-license assertions plus tracker. Passed 35 original/V2 targeted tests, TypeScript/build, whitespace and implementation-file scope checks. Provider-blocked QA at 320/375/430/768/1024/1440px confirmed the exact six badges, clean wrapping/no overflow and unchanged focus/training/details/free-care messaging. Mobile/desktop badge previews checked.
- Automatically saved as a checkpoint only; not published. No patient submissions, messages, payments or provider actions.

## Menopause V2 Optional $39 Zoom Visit — 2026-10-25
- Added only the approved optional offer beneath FREE text-care pricing: “Prefer face-to-face care? Add a virtual Zoom visit — only $39 per visit.” Reused the existing video-addon styling without CSS changes. Added one native FAQ, “Can I add a virtual Zoom visit?”, clarifying it is optional and $39 per visit, doctor evaluation/text care remain free, and medication is priced separately. No new CTA or checkout/intake/payment changes; all medication prices, current bio/credential badges, hero/phone, design, existing links and other pages remain unchanged.
- Removing the two added HTML fragments restores the complete page to checkpoint 9e23bba5. Updated strict source normalization and added optional-offer/FAQ/per-visit/no-checkout regressions. Passed 36 original/V2 targeted tests, TypeScript/build, whitespace and implementation-file scope checks. Provider-blocked QA at 320/375/430/768/1024/1440px verified exact offer wording, FREE care and medication separation, native FAQ click/keyboard behavior, unchanged intake destination and credential badges, no clipping/overflow. Mobile/desktop pricing previews reviewed.
- Automatically saved as a checkpoint only; not published. No patient submissions, messages, payments or provider actions.

## Masterclass2 Physician Heading MS Credential — 2026-10-25
- Changed only the masterclass2 physician introduction heading to the exact approved “Meet Dr. Jumana Al-Deek, DO,MS”. One text line in its isolated PhysicianProfile component; all styling, other biography/credentials/recognition, page content, booking buttons and $39 checkout, V2, homepage/original pages and backend remain unchanged.
- Reversing the heading text restores the complete component byte-for-byte to checkpoint 393aabb2. Updated only the exact-heading assertion and tracker. Passed all 30 masterclass2 tests across six suites, TypeScript/build, whitespace and protected-file scope checks. Provider-blocked browser checks at 320/375/768/1440px confirmed exact visible text, original 26px/32px font sizes/weight/purple color, one heading, preserved recognition and no clipping/overflow. Browser interception permits local app library imports while blocking external provider/API actions; no server or source infrastructure changes were needed.
- Automatically saved as a checkpoint only; not published. No patient submissions, messages, bookings, charges or provider actions.

## Masterclass2 Free Doctor Visit — Text Only Option — 2026-10-25
- Added only the confirmed middle option in Choose How to Connect: “Free Doctor Visit — Text Only”, linking directly to https://intake.medmethoddirect.com/. Helper: “Complete your intake (5–10 min), then instantly connect with your doctor through text messaging.” Disclosure: “Ongoing care by text. No video visit. Medication priced separately.” Messaging access after intake is distinct from immediate physician response. Equal-width soft-pink/purple-text pill sits between the existing $39 video visit and free 15-minute Care Team call. Both existing blocks/actions, mobile video-booking pill and all other content remain unchanged. No form, chat, checkout/payment behavior, tracking or patient-prefill URL added.
- Removing the one new block restores the complete page byte-for-byte to checkpoint b2158ffa. Only page insertion, corresponding booking regressions and tracker changed. Independent six-suite masterclass2 tests passed 32 tests; TypeScript/build, whitespace and protected-file scope checks passed. Provider-blocked browser QA at 320/375/430/768/1024/1440px verified exact three-option order/copy, equal pill widths, soft-pink/purple colors, disclosures, no clipping/overflow, original video/sticky labels and MS heading, plus keyboard navigation to the exact intake URL intercepted without loading or submitting a real intake. Mobile/desktop booking previews reviewed. Original/homepage/V2 pages, doctor profile, all prices, checkout/intake/backend and global CSS untouched.
- Automatically saved as a checkpoint only; not published. No patient submissions, messages, bookings, charges or provider actions.

## Masterclass2 Reference-Style Connection Rows — 2026-10-25
- Redesigned only Choose How to Connect to follow the approved reference: stronger heading and existing virtual/17-state subtitle; three full-width, rounded, fully clickable rows with decorative video/message/phone icons, right arrows and helper text inside each control. Paid gradient row: “Book My Video Visit” / “Only $39”; soft-pink row: “Free Doctor Visit — Text Only” / “Complete your intake (5–10 min), then start messaging with your doctor.”; outlined white row: “Free 15-Minute Discovery Call” / “Talk with our care team, ask questions, and find the best option for you.” Compact shared disclosures below: “Ongoing text care included. Medication priced separately.” and “Care Team call: general information, not medical advice.” Native button/links retain the exact original checkout, intake and Care Team actions; mobile sticky paid-video button unchanged.
- Only the booking-section markup and standard Lucide icon import changed in implementation. Reversing both restores the entire page byte-for-byte to checkpoint 7b5eb414. Updated section contracts and the strict duplicate's approved icon-import normalization only. Passed 31 tests in all six masterclass2 suites, final TypeScript, build, whitespace and protected-file checks. Provider-blocked QA at 320/375/430/768/1024/1440px passed exact row order/copy/disclosures, equal widths, decorative hidden icons, native controls without nesting, internal helper layout, readable wrapping/no clipping or overflow, keyboard focus and safely intercepted intake/Care Team destinations. Mobile/desktop previews reviewed. Doctor profile/MS heading, video/bio/family image, all prices, mobile controls, original/homepage/V2 pages, global CSS and checkout/intake/backend untouched.
- Automatically saved as a checkpoint only; not published. No patient submissions, messages, bookings, charges or provider actions.

## Masterclass2 Three-Option Mobile Connection Bar — 2026-10-25
- Replaced only the single mobile sticky paid pill with a compact white floating bar: equal-width Video Visit / $39 (gradient), Text Your Doctor / Free (soft pink), and Care Team Call / Free · 15 min (white). Each has its matching decorative icon, two-line label, native accessible control and at least 68px touch height. Paid opens the same $39 checkout; text and Care Team retain the exact intake and /care-team-booking destinations. Whole bar hides while checkout is open and restores afterward with the existing paid-button keyboard focus recovery. Side/bottom safe-area expressions retained; mobile-only content padding increased from 88px to 112px. Desktop and the main three-option section remain unchanged.
- Exact replacement of the old pill and padding restores the entire page to checkpoint 77c55b95. Related mobile tests, strict duplicate normalization and the obsolete Work With Me sticky-label assertion updated only; required accessible paid-price label is excluded from visible-price counting. All six masterclass2 suites passed 33 tests, TypeScript/build and whitespace/scope checks passed. Provider-blocked browser QA at 320/375/430/767/768/1024/1440px verified equal control widths/unclipped two-line labels, fixed scroll behavior, safe spacing, mobile-only visibility, checkout opening/hide/close/focus recovery and safely intercepted text/Care Team navigation; short 375×568 viewport confirmed the page footer clears the bar. Final mobile previews reviewed. Other page content, MS bio, video/family image, prices, original/homepage/V2 pages, global CSS and checkout/intake/backend untouched.
- Automatically saved as a checkpoint only; not published. No patient submissions, messages, bookings, charges or provider actions.

## Masterclass2 Reference-Matched Mobile Bar and Clinic Dialer — 2026-10-25
- Matched the supplied reference’s mobile-bar order and exact visible labels: left Text Visit / Free; center Video Visit / $39; right Call Now / For more info. White purple-outlined outer buttons, white lightly outlined container, smaller reference-style rounded corners, sampled pink/purple center gradient, larger decorative icons and bold first-line labels. Retained three equal-width 68px touch controls, safe-area positioning, 112px mobile content clearance, desktop hiding and checkout hide/restore with paid-button focus recovery. User explicitly approved Call Now opening the clinic dialer; this mobile anchor now uses tel:+18883627011 instead of Care Team booking. The main Care Team discovery-call row still links to /care-team-booking, and the existing intake/checkout actions remain unchanged.
- Replacing only the nav block with baseline restores the entire page byte-for-byte to checkpoint 72e5b6e0. Updated only mobile-bar regressions and tracker. All six masterclass2 suites passed 33 tests; final TypeScript/build and whitespace/scope checks passed. Provider-blocked browser QA at 320/375/430/767/768/1024/1440px verified exact order/copy, equal outlined white buttons/center gradient, single-line label fit, fixed scrolling, native accessible controls, checkout opening/hide/close/focus recovery and safely intercepted intake/tel actions. The tel click was prevented before OS dialing; no real call placed. Short 375×568 viewport footer-clearance passed; final bar and wider-phone previews reviewed. All other page content, main rows, prices, bio, original/homepage/V2 pages, global CSS and checkout/intake/backend unchanged.
- Automatically saved as a checkpoint only; not published. No patient submissions, messages, bookings, charges, real calls or provider actions.

## Masterclass2 Mobile Bar Clearer Labels and Subtle Elevation — 2026-10-25
- Updated only the mobile bar’s labels to Text a Doctor / Free, Video Visit / $39 per visit, and Call Now / Clinic info. Text/video accessible names match the new wording; phone accessible name and clinic number unchanged. Added one soft outer shadow (0 6px 20px rgba(61,22,64,0.12)), without shadows on individual controls. Preserved all icon/style/color/order/geometry/safe-area/mobile-only behavior, intake/checkout/tel actions and checkout hiding/focus recovery. No main connection-section or other-page changes.
- Exact six-line inverse restores the entire page to checkpoint 969195a9. Only page, two relevant regression files and tracker changed. All 33 tests across six masterclass2 suites, TypeScript/build and whitespace/scope checks passed. Provider-blocked browser checks at 320/375/430/767/768/1024/1440px verified all labels fit, equal controls, exact visible shadow, unchanged colors/borders/gradient, fixed scrolling, checkout opening/hide/close/focus return and safely intercepted intake/tel clicks. Short 375×568 footer-clearance passed; 375px bar and 430px full-screen previews visually reviewed. All prices, other content/pages/global styles and checkout/intake/backend unchanged.
- Automatically saved as a checkpoint only; not published. No patient submissions, messages, bookings, charges, real calls or provider actions.

## Masterclass2 Mobile Left Label Restored to Text Visit — 2026-10-25
- Changed only the mobile left label from Text a Doctor to Text Visit and aligned its accessible name to Text visit — free. Free remains beneath it. Kept Video Visit / $39 per visit, Call Now / Clinic info, subtle outer shadow, every style/icon/layout/action, links, checkout hide/focus behavior, all other sections/pages and backend unchanged.
- Exact two-line inverse restores the page byte-for-byte to checkpoint 04572a54. Only page, exact mobile regression and tracker changed. All 33 tests across six masterclass2 suites, TypeScript and whitespace/scope checks passed. Provider-blocked browser checks at 320/375/430/768/1440px verified exact labels, retained shadow and links, clean label fit, touch height, mobile/desktop visibility and no horizontal overflow. No real calls, payments, messages, bookings or submissions.
- Automatically saved as a checkpoint only; not published.

## Weight-Loss & Menopause V2 Matching Three-Option Mobile Bar — 2026-10-25
- Replaced only V2’s old single mobile sticky CTA with an isolated copy of the finalized masterclass2 bar: Text Visit / Free links to https://intake.medmethoddirect.com/; Video Visit / $39 per visit opens the existing unchanged $39 checkout; Call Now / Clinic info uses tel:+18883627011. Exact icons, labels, outlines, gradient, subtle outer shadow, equal 68px controls and safe-area spacing copied. Explicit Montserrat/base-color inheritance matches the reference. Mounted outside legacy content styling, visible while scrolling on mobile only, hidden during checkout and restored on close with video-button focus recovery. Added 112px mobile-only footer clearance. Rest of page, desktop and legacy interactions unchanged; old sticky queries safely no-op.
- Exact page inverse and CSS-prefix comparison confirm only import/mount/old-sticky removal and appended mobile clearance changed. Masterclass2, original menopause page, doctor bio, shared catalog/prices/assets, intake and checkout/backend source untouched. All 73 tests across nine original/V2/masterclass2 suites, TypeScript/build and whitespace/scope checks passed. Provider-blocked seven-width QA (320/375/430/767/768/1024/1440px) verified exact rendered reference style/font/control parity, touch/label fit, fixed scrolling, desktop hiding, original seven GLP-1/four HRT prices, checkout open/hide/close/focus recovery, unchanged medication toggles/estimator and footer clearance. Short 375×568 viewport and original route leakage checks passed. Final 375px bar/430px full-screen visuals reviewed.
- Automatically saved as a checkpoint only; not published. Intake navigation and clinic dialer clicks intercepted; no real calls, submissions, charges, messages, bookings or provider actions.

## Menopause V2 Hero Text/Video Option Note — 2026-10-25
- Changed only the line beneath the V2 hero button to the exact approved “100% by text message or add a video visit for only $39.” Kept the same element, classes, styling and placement. All other wording, prices, buttons, phone, mobile bar, links, other pages and payment/intake behavior unchanged.
- Exact one-line inverse restores the full page to checkpoint 08a68eac. Updated the corresponding exact-text assertion and the price-mention count for this approved additional hero mention. All 73 relevant tests across nine original/V2/masterclass2 suites, TypeScript/build and whitespace/scope checks passed. Provider-blocked browser checks at 320/375/768/1440px verified exact visible wording, unchanged font/size/weight/color/line-height/spacing/width/alignment, same placement after the hero button, no clipping/overflow and unchanged intake/bar behavior. CSS and all other implementation files untouched.
- Automatically saved as a checkpoint only; not published. No real calls, patient submissions, messages, bookings, charges or provider actions.

## Menopause V2 Hero Note Removal — 2026-10-25
- Removed only the entire hero paragraph “100% by text message or add a video visit for only $39.” to reduce clutter beneath the hero button. Headline, supporting copy, button, original phone, mobile bar, all other content, pricing, styling, links and payment/intake behavior remain unchanged. Optional $39 video visit still appears in the existing pricing offer, FAQ and mobile bar.
- Single-line deletion exactly matches checkpoint 8f5edc68 with that paragraph removed. Updated only the absence assertion and price-mention count for the retained offer/FAQ. All 73 relevant tests across nine original/V2/masterclass2 suites, TypeScript/build and whitespace/scope checks passed. Provider-blocked browser checks at 320/375/768/1440px confirmed no hero note, hero button as the last copy element, intact phone/chat messages/intake destination/video offer/mobile bar and no horizontal overflow. CSS and all other implementation files untouched.
- Automatically saved as a checkpoint only; not published. No real calls, patient submissions, messages, bookings, charges or provider actions.

## Menopause V2 Hero Button Intake Helper — 2026-10-25
- Updated only the hero button’s smaller line from “5–10 min” to the exact reference wording “Complete intake · 5–10 min”. Kept “Start your visit →”, all button styling/sizing/placement, the external intake destination, removed-note state, phone, mobile bar, other content/prices and payment behavior unchanged.
- Exact helper-text inverse restores the full page byte-for-byte to checkpoint 73a9c633. Only the page text, corresponding exact regression and tracker changed. All 73 relevant tests across nine original/V2/masterclass2 suites, TypeScript/build and whitespace/scope checks passed. Provider-blocked browser checks at 320/375/768/1440px confirmed both exact text lines, unchanged button size/font/gradient/color/radius/padding/gap, clean text fit, unchanged intake destination/mobile bar and no clipping/overflow. CSS and all other implementation files untouched.
- Automatically saved as a checkpoint only; not published. No real calls, patient submissions, messages, bookings, charges or provider actions.

## Menopause V2 Scroll-Triggered Mobile Bar Visibility — 2026-10-25
- Changed only the isolated V2 bar’s visibility: hidden on initial hero; appears after the hero Start your visit button’s bottom passes above the real sticky-header bottom; hides again when scrolling upward to that button. Short/landscape screens with the hero CTA below the viewport do not show the bar prematurely. Retained exact bar markup, labels, icons, colors, sizes, shadow, safe-area placement, three destinations/actions, desktop hiding, permanent footer clearance and checkout hide/restore. No animation or layout change added. Frame-coalesced passive scroll plus resize/orientation/pageshow/media/visual-viewport updates and CTA/header ResizeObserver handle layout changes with full cleanup. Existing 250ms prevent-scroll paid-button focus restoration now checks rendered client rectangles, avoiding focus on a hidden bar after rotating/resizing during checkout.
- Exact JSX comparison confirms the approved display condition is the only rendered markup difference from checkpoint d48acf72. Only the bar component, corresponding regression guards and tracker changed; V2 page/CSS/legacy interactions, masterclass2/reference/original pages, all copy/prices/links, shared catalog and checkout/backend unchanged. All 74 relevant tests across nine suites, TypeScript/build and whitespace/scope checks passed. Provider-blocked QA at 320×568, 375×667, 375×844, 390×844, 430×932, 667×375, 767×844 and 768×1024 verified initial/small-scroll hiding, both sides of the precise threshold, return-to-top hiding, no layout shift/overflow, original control fit and touch sizing, intercepted intake/tel actions, footer clearance and checkout open/hide/close/focus recovery. Pageshow and breakpoint resize checks passed, including no hidden focus target when checkout closes on desktop. Final initial-hero and scrolling-bio mobile previews reviewed.
- Automatically saved as a checkpoint only; not published. No real calls, patient submissions, messages, bookings, charges or provider actions.

## Menopause V2 Mobile Header Without Tagline — 2026-10-25
- Removed the painted “Feel Like Yourself Again” tagline from V2’s mobile header only, using a precisely measured bottom clip of the existing logo image. Preserved the original image, colors and 48px image scale/native width; centered the MedMethod Direct wordmark and kept the hamburger at its unchanged right-side position. Page-scoped max-width:767px CSS only: no shared Navbar, image asset or V2 page markup modifications. Header height, hero geometry, menu interaction and scroll-triggered floating-bar behavior unchanged. Desktop/tablet >=768px and other pages retain their full original header/tagline.
- All prior V2 CSS is byte-identical to checkpoint 1b172dc3; only the approved scoped header block appended. Updated the two existing stylesheet-boundary/header regressions and tracker. All 75 relevant tests across nine original/V2/masterclass2 suites, TypeScript/build and whitespace/scope checks passed. Provider-blocked browser QA compared rendered styles/geometry with the new CSS temporarily disabled at 320/375/430/767/768/1024/1440px for V2, original menopause and actual homepage: exact mobile logo size/centering and unclipped wordmark, unchanged header/hero/menu geometry, keyboard menu open/close, preserved bar hiding/scrolling, no overflow, and identical desktop/reference headers. Mobile 320/375px screenshots reviewed. Logo pixel bands were measured from a read-only asset copy outside the project; no asset generation or original-image alteration.
- Automatically saved as a checkpoint only; not published. No real calls, patient submissions, messages, bookings, charges or provider actions.

## Menopause V2 First-Free Visit and Fitness-App Removal — 2026-10-25
- Landing-page-only stage approved. Removed the full Fitness & Nutrition app section, header/footer app links, FREE BONUS pricing banner, app FAQ, app-related support cards and the two app-only testimonials. Retained four original non-app testimonials without rewriting quotations, all doctor credentials/education/history/portrait and the complete medication renderer/prices. Removed the V2-only outdated Subscription & Refunds navigation link rather than implying a required subscription; shared policy unchanged.
- Updated hero to “First visit FREE!” and “Start your free visit”; How it works now explains intake, doctor assessment by text and seven days of follow-up support. Pricing, doctor-bio line, medication introduction and FAQs distinguish the first free assessment from unlimited free care: seven days of messaging support for that visit’s care plan; new concerns/additional treatments require a separate visit. No start-time promise added before that operational detail is confirmed. Medication remains separate; no membership or long-term commitment. Mobile bar retains its design/actions/scroll gate, with only Free → First free and matching accessible label changed. Current functioning $39 video offer is retained with seven-day support; proposed $47 video and $19.99 paid-text offers/checkout implementation deferred because user requested this page only.
- Scoped layout additions balance three clinical support cards and four retained testimonials with mobile single-column layouts; all earlier CSS unchanged. Exact inverse restores the complete page, one bio line and two mobile-label edits to checkpoint 6745f1b7. Independent strict original/V2/reference parity plus new app-removal/visit-scope tests passed: 34 focused tests and all 77 relevant tests across nine suites. Final TypeScript/build, whitespace and complete changed-file scope checks passed. Provider-blocked QA at 320/375/430/767/768/1440px verified exact first-free/CTA/FAQ wording, app absence, seven-day boundaries, preserved seven GLP-1 prices/four HRT cards and toggles, intact intake destination, hidden-in-hero/visible-on-scroll bar, balanced grids and no clipping/overflow. Mobile hero/pricing and desktop clinical-card previews reviewed.
- Intake forms, all payment/checkout/server code, masterclass2, homepage/original menopause page, shared catalog and legacy interactions remain untouched. Automatically saved as a checkpoint only; not published. No real calls, patient submissions, messages, bookings, charges or provider actions.

## Masterclass2 First-Free Visit and Seven-Day Follow-Up Wording — 2026-10-25
- Applied only the confirmed wording: “Free First Doctor Visit — Text Only”; helper “Complete your intake (5–10 min), then connect with your doctor by text.” Added “Includes seven days of follow-up messaging.” beneath the unchanged Only $39 video price using the existing helper typography. Replaced unlimited-sounding ongoing-care disclosure with: “Every doctor visit includes seven days of follow-up messaging about your care plan. New concerns or additional treatments require a separate visit. Medication priced separately.” Care Team disclaimer unchanged. Mobile bar remains Text Visit / First free, Video Visit / $39 per visit, Call Now / Clinic info, with matching first-free accessible label. No $47/$19.99 offers or payment changes.
- Reversing exactly six copy edits restores the complete page byte-for-byte to checkpoint e741dc8e. Only that page, corresponding connection/mobile regressions, obsolete V2 reference-label normalization and tracker changed. V2 production files, biography/MS heading, hero/video, colors/classes/design, all links, native actions, Care Team option, safe areas, checkout/intake/backend and shared catalog unchanged. All 77 relevant tests across nine suites, TypeScript/build and whitespace/scope checks passed. Provider-blocked browser QA at 320/375/430/767/768/1440px verified exact wording, three equal-width rows, unclipped text, native destinations, first-free bar label/mobile-only visibility, preserved $39 checkout open/hide/close and paid-button focus recovery. Final mobile/desktop connection previews reviewed. New wording naturally increases text height only; no styling or spacing classes changed.
- Automatically saved as a checkpoint only; not published. No real calls, patient submissions, messages, bookings, charges or provider actions.

## Masterclass2-Only $47.99 Video Visit and Verified Checkout — 2026-10-25
- Updated masterclass2's main price, mobile price/accessibility label, checkout summary, one-time terms, PayPal/Card/Apple Pay totals and Stripe pay labels to $47.99 per visit. Existing styles, free-first text option, seven-day support, Care Team action, biography and page layout remain unchanged. Dedicated cloned client path and server router use immutable 4799 cents / 47.99 USD rather than a browser-selected amount; provider IDs, purpose, idempotency namespace, signed payment bindings and exact ledger/amount/currency verification are isolated from the original $39 path. No recurring billing, customer/vault/future-use setup or schema/settings change added.
- Original $39 checkout clients/server/tests and every V2 production file remain byte-identical. New opaque pending-storage key prevents cross-price recovery; an already-started original $39 payment on masterclass2 delegates to its unchanged original checkout instead of creating or repricing a payment. Original /thank-you-video and its $39 receipt remain unchanged. New /thank-you-video-4799 is a noindex confirmation copy with the correct $47.99 wording and the exact same calendar, styling and follow-up steps; registered once, not added to sitemap. New successful server-confirmed payments allowlist this route; old payments keep the old route. Intake/payment settings/legacy subscription flows and shared catalog untouched.
- Independent mocked server and client regressions passed 113 tests across 12 relevant suites, including original $39 and new $47.99 creation/capture/verification, non-USD and $39/$47/$47.98/underpayment rejection, forged/cross-route binding rejection before provider actions, idempotent retries, no recapture, separate provider UUID namespaces/storage, Apple Pay amount, 3DS return and legacy delegation. TypeScript/build, whitespace and protected-file checks passed. Provider-blocked browser checks at 320/375/430/767/768/1440px confirmed masterclass2's exact $47.99 price/modal terms, text fit and checkout hide/close/keyboard focus recovery. V2 still opens its $39.00 checkout; both confirmation pages show their exact amounts and unchanged booking iframe. No real payment, call, booking or patient submission occurred.
- Checkpoint only; not published. Price becomes live only if this checkpoint is explicitly published later.

## Thank-You-Video Intake Receipt and $39 Payment Gate — 2026-10-26
- Added page-only signed-intake receipt validation via the unchanged /api/intake/video/status endpoint before rendering any checkout or booking iframe. Missing, forged, expired and server-unavailable receipts never expose the calendar; absent/invalid receipts show the exact approved free-intake message and /intake/ button. Network/unknown status fails closed with retry and do-not-pay-again guidance. Only receipt-bound paid COMPLETED capture or WAIVED amount 0.00 results unlock the unchanged calendar and next steps. Paid/waived visits skip checkout entirely and refresh does not ask for another payment. Waived confirmation accurately says waiver rather than claiming a paid capture.
- Added an isolated React-owned adapter of the existing $39 intake PayPal hosted card fields, conditional Apple Pay, referral validation/submission, original pending-order recovery, exact demo environment gate and server-verified capture contracts. Root-scoped DOM controls and disposal aborts prevent writes/callbacks after unmount. No intake/thank-you, intake questionnaire, router, provider settings, payment API/server amount, webhook, shared checkout, other page or route was modified. Existing teal CSS retained byte-for-byte with payment-panel-only styles appended.
- Passed 105 focused tests across ten suites, TypeScript, production build, whitespace and protected-file scope checks. Full suite: 701 passed / 2 opt-in integrations skipped / 1 unchanged documented pre-existing imported-content LegitScript compliance failure. Provider-blocked browser QA verified completed checked/unchecked intake submissions, $39 card payment gate, eligible mocked Apple Pay amount, valid submitted waiver vs invalid code, failed capture remaining locked, pending-order recovery without creation, prior payment/no second charge, refresh, no-receipt and invalid-receipt blocking, and responsive 320/375/768/1440px fit with 56px hosted-field containers. Screenshots reviewed and archived outside the project under /home/ubuntu/thank-you-video-qa. All intake/payment/calendar provider responses in QA were synthetic; no patient submissions, messages, bookings, real charges or provider operations occurred.
- Scope caveat recorded: the current saved local intake server redirects both interest choices to /intake/thank-you/; that existing redirect was deliberately preserved. The checked-submission QA carries that successful receipt to /thank-you-video explicitly to validate the requested destination; it does not claim the current intake redirect changes automatically. As requested, this page now requires the intake receipt rather than treating unrelated masterclass/legacy payment metadata as an intake entitlement. Receipt expiry and process-local recovery limits are unchanged.
- Checkpoint only; not published.

## Thank-You-Video and Intake C/D Wording Only — 2026-10-26
- Applied the attachment's exact before-payment, secured-after-payment/waiver, scheduling, and What Happens Next wording on /thank-you-video. Preparation steps now use calendar/person/video icons with the exact Zoom-link, Patient Portal invite and Zoom-visit instructions; removed only Create Account button. Existing phone button, exploration link, receipt/pay/waiver gates, native calendar, teal styles and all checkout controls/callbacks unchanged. Same secured wording after payment or valid waiver; no unsupported claim that the time is already booked.
- Intake display branches depend only on the existing answers.videoVisitInterest===true. Selected video shows the approved $39 pricing, plan line, submit summary, submit/pending labels and Review & submission progress label; unselected keeps its original free literals exactly. Eight reversible display fragments restore the entire intake HTML to checkpoint fe1c06d5; submission, phone verification, payload, data/state handling, clinical consents, payment and redirect code untouched. The current intake already skips pricing/review screens: that flow is deliberately unchanged. Screenshots for those templates were rendered from intercepted test responses, explicitly labelled DEMO TEMPLATE PREVIEW; actual submit screenshots and held/released synthetic submissions cover both checkbox choices.
- Strict C/D, original receipt/payment/waiver, routing and client regressions passed; obsolete exact-copy assertions updated without weakening clinical/verification/navigation guards. Final full suite: 703 passed / 2 opt-in integrations skipped / 1 unchanged documented imported-content LegitScript failure. TypeScript/build, exact intake/payment-panel inverses, whitespace and full allowed-file/protected-file scope checks passed. CSS, receipt/checkout adapters, intake thank-you, App/router/backend, shared catalog/schema, $47.99 receipt, masterclass2 and V2 production files unchanged.
- Provider-blocked browser QA captured before-payment, after-payment and after-waiver confirmation; all six ticked/unticked pricing/review/actual-submit screenshots; checked exact pending labels, selected -> unselected -> selected template rerenders, no calendar before payment, unchanged iframe after completion, no repeat order on reload, and no checkout after a valid waiver. Nine screenshots plus notes are verified in /home/ubuntu/wording-c-d-qa/wording-update-screenshots.zip. No real payment, patient submission, booking, email, text, call or provider operation occurred.
- Checkpoint only; not published.

## Menopause V2 Pricing Offer Card Redesign — 2026-10-26
- Redesigned only the pricing section as one white rounded offer card on the existing soft-pink background, with a clearer heading, prominent FREE first-visit price, and three scannable benefits preserving the existing assessment/care-plan/seven-day support statement. A distinct soft-pink optional Zoom panel clearly shows only $39 per visit and its seven-day follow-up. The existing intake CTA and all follow-up/new-concern, medication-separate and no-membership/long-term-commitment wording remain intact. Two-column desktop layout stacks on mobile; no new payment action or pricing change.
- Replacing the section with its saved original restores the entire V2 page byte-for-byte to checkpoint d109f16b. Every preceding CSS rule is byte-identical; appended rules are scoped exclusively under .wlm-v2-content #pricing. Independent tests preserve original-source normalization and all established medication/clinical/FAQ/reference guards, with one new card/scope regression. Original/V2 targeted tests passed 40/40, TypeScript/build and whitespace checks passed. Provider-blocked QA at 320/375/430/768/1024/1440px verified text fit, white card, one intake destination, correct one/two-column layout, exact FREE/$39/support notes and unchanged non-pricing computed styles. Mobile/desktop section previews reviewed. All other production files, masterclass2/$47.99 path, intake, checkout, shared catalog, mobile bar, hero and doctor profile untouched.
- Checkpoint only; not published. No real patient submissions, payments, bookings, calls, messages or external provider actions.

## Masterclass2 Mobile Video Visit Intake Link — 2026-10-26
- Changed only the Video Visit control in the three-option mobile bar to a native same-tab link to https://intake.medmethoddirect.com/?video=1. Retained exact Video Visit / $47.99 per visit text, aria-label, icon, all class/style tokens and bar visibility/spacing. Text Visit and Call Now remain byte-identical. Removed only this control’s former checkout-click/dialog semantics and matched its ref type to the anchor; existing page state/recovery and main paid-row checkout remain untouched.
- Exact inverse of this native control conversion plus its ref type restores the whole page to checkpoint 3a6ef984. TypeScript/build and whitespace passed. Provider-blocked browser checks at 320/375/430/768/1440px verified exact three labels/prices/destinations, native keyboard navigation intercepted at the exact ?video=1 URL, responsive fit, desktop-hidden bar and unchanged main booking-button type. No actual intake, payment, call, message or patient submission occurred. All other production files and other pages remain unchanged.
- Checkpoint only; not published.
- Final independent regressions: 46 tests passed across eight masterclass2/V2-bar/$47.99 client suites. Native anchor versus former button computed font/color/gradient/radius/padding/dimensions/decoration comparison passed unchanged at 375px. Updated only exact native-link/ref expectations and explicit masterclass2-to-V2 action parity exception; V2’s $39 modal action remains intact.

## Masterclass2 Main Video Visit Intake Link — 2026-10-26
- Changed only the main Book My Video Visit connection row (desktop and mobile) from a checkout-trigger button to a native same-tab link to https://intake.medmethoddirect.com/?video=1, matching the previously approved floating bar. Preserved exact Book My Video Visit / Only $47.99 / Includes seven days of follow-up messaging. copy, all icons/classes/style tokens and neighboring text/care-team destinations. Existing checkout/recovery infrastructure, three-option mobile bar, other pages and payment code remain untouched.
- Replacing only this native-link row with its preceding version restores the whole page byte-for-byte to checkpoint67991662. 46 tests passed across eight related suites; TypeScript/build/whitespace passed. Provider-blocked browser checks at320/375/768/1440px confirmed exact href, retained text/price and adjacent links, identical computed button-versus-link parent/child font/color/gradient/radius/padding/shadow/dimensions/decoration, no overflow and intercepted native Enter navigation to the exact ?video=1 URL. Only page, exact main-row regression and tracker changed. No real intake, payment, call, message or patient submission.
- Checkpoint only; not published.

## V2 Combined Pricing Design Draft — Price Alignment — 2026-10-26
- Combined process/pricing design remains directly below the hero; latest refinement only balances the FREE, $29 and $97 price amounts on one right edge. Each amount is centered with its treatment label. The smaller “each” sits directly beneath $29 without shifting its numeric baseline. Uniform row padding and minimum heights retain even spacing; all prices, text, buttons, colors and other sections remain unchanged from this design draft.
- Focused V2/bar tests: 35 passed; TypeScript passed. Provider-blocked browser checks at 320/375/430/767/768/1440px passed exact values, column/label alignment, even row spacing, no collisions and no qualifier/divider overlap or overflow. Mobile pricing-card preview reviewed. Earlier combined-design tests: 107 passed and build passed. Only V2 page, V2 CSS, corresponding integration tests and this tracker are in the draft diff.
- DESIGN DRAFT ONLY — NOT PUBLISH-READY: displayed video price is $97, but the existing V2 video action still opens its unchanged $39 checkout pending the user's scope answer. No $29 checkout activated. All six new payment drafts are parked outside the project at /home/ubuntu/medmethod-direct-drafts/v2-checkout97; App, router registration, existing payments/intake and other pages match baseline. Save this draft for design review/restoration only; do not publish or describe the $97 payment flow as complete until resolved.
- Not published. No real charges, submissions, calls, bookings, messages or provider actions.

## V2 $97 Checkout Activated — 2026-10-26
- Explicitly resolves the prior design-draft warning: V2's mobile bar now shows Video Visit / $97 per visit, with matching accessible label and isolated $97.00 checkout. Combined pricing design, medication prices, Text Visit/Call Now actions, styling, scroll gate and safe areas unchanged.
- Dedicated server route uses immutable 9700 cents / 97.00 USD for PayPal, hosted cards/eligible Apple Pay and Stripe, with exact provider/ledger/currency checks, signed source/provider/payment bindings and isolated idempotency/storage. Old $39 and $47.99 paths and intake remain byte-identical; stored legacy $39 payments resume unchanged instead of being repriced or charged again. No schema, settings, customer/vault, recurring or future-charge change.
- New noindex /thank-you-video-97 is registered once, excluded from sitemap/notifications. Calendar loads only with an opaque receipt and server-paid ledger response for exactly 97.00. Direct/malformed, unpaid and wrong-price access remain blocked. Existing confirmation pages unchanged.
- Independent mocked regressions: 159 passed across 15 relevant suites. Full suite: 733 passed, 2 opt-in skipped, 1 documented pre-existing LegitScript imported-content failure. TypeScript/build and whitespace/protected-file checks passed. Provider-blocked browser QA at 320/375/430/767/768/1440px verified label/checkout/one-time price fit, visibility and hide/close/focus recovery, unchanged destinations, legacy $39 recovery, masterclass2's unchanged $47.99 price/link and paid-only calendar entitlement. Final mobile bar/checkout previews reviewed.
- Checkpoint only; not published. No real charges, provider calls, calls, bookings, messages or submissions. $29 paid-text checkout is not activated by this change.

## V2 Thin Section Dividers — 2026-10-26
- Added restrained straight 1px pink–purple–pink gradient lines with transparent ends at the How-it-works, medication pricing, doctor, support, testimonials and FAQ boundaries. Lines match the existing 1180px content maximum and 40px desktop / 28px mobile gutters; conflicting curved pseudo-elements are reset only on these V2 targets. No new bands, shadows, spacing or content changes.
- Original V2 CSS is byte-preserved before the appended block. All markup, other pages, prices, mobile bar, intake, checkout and backend remain unchanged. Updated only the existing combined-CSS slice boundary and added a pinned-baseline divider guard.
- 48 focused original/V2 tests, TypeScript, production build and whitespace checks passed. Provider-blocked browser QA at 320/375/768/1440px verified all six content-aligned 1px lines, straight/no-mask/no-shadow treatment, unchanged section geometry/padding/backgrounds, prices and intake CTA, usable FAQ and no overflow. Settled mobile/desktop screenshots reviewed outside the repository.
- Checkpoint only; not published. No real charges, submissions, calls, messages, bookings or provider actions.

## V2 Hero Supporting Copy — 2026-10-26
- Replaced only the hero supporting paragraph with bold “GLP-1s, menopause & hormone therapy.” followed by “Done right for you. 100% virtual”. Preserved existing paragraph/emphasis classes and all CSS, headlines, buttons, dividers, prices, mobile bar, checkout, intake and other pages.
- Exact inverse restores the whole V2 page to checkpoint 9b081b83; CSS remains byte-identical. Updated only the exact hero-copy regressions and the divider guard’s narrow approved-copy normalization. Independent 49 focused tests passed; TypeScript/build/whitespace passed. Provider-blocked checks at 320/375/768/1440px verified exact wording, preserved fonts/colors/spacing, fit without clipping/overflow, unchanged intake CTA and intact divider. Mobile/desktop visuals reviewed outside project.
- Checkpoint only; not published. No real submissions, charges, calls, messages, bookings or provider actions.

## V2 Hero Supporting Line Bold — 2026-10-26
- Made only “Done right for you. 100% virtual” bold using the existing b font-weight rule. Exact wording, inherited black color, size, font, spacing, first supporting line, headline, CTA, phone, dividers, prices, mobile bar, intake, payments and all other pages remain unchanged. No CSS modification.
- Exact bold-wrapper inverse restores the complete V2 page to checkpoint 01fc6439, with byte-identical CSS. Updated only the exact formatting/history tests and divider guard’s precise approved-paragraph normalization. Independent 49 focused tests passed; TypeScript/build/whitespace passed. Provider-blocked browser checks at 320/375/768/1440px confirmed weight 700 versus prior 400, unchanged font/size/color/spacing and first line, same intake CTA, no clipping/overflow. Mobile/desktop screenshots reviewed outside project.
- Checkpoint only; not published. No real charges, patient submissions, calls, messages, bookings or provider actions.

## V2 First Text Visit Follow-up Note — 2026-10-26
- Added exactly “Includes 7 days of follow-up messaging.” directly under “First text visit” as smaller 15px muted helper text. FREE remains beside the main label, matching the supplied reference; other rows and all prices, seven-day benefit panel, hero, dividers, mobile bar, checkout, intake and other pages remain unchanged.
- Single-row inverse restores the entire V2 page to ac46db89. All existing CSS is byte-preserved before the appended helper marker, with exactly two V2 How-it-works pricing rules: helper typography and first-row top alignment. Strict historic/regression pins normalize only this exact approved row and isolate the CSS append.
- 50 focused original/V2/divider/mobile-bar tests passed; TypeScript/build/whitespace passed. Provider-blocked 320/375/768/1440px browser QA verified exact helper wording/placement, smaller muted typography, FREE alignment, preserved neighboring $29/$97 row styles and no clipping/collision/overflow. Mobile/desktop pricing-card screenshots reviewed outside project.
- Checkpoint only; not published. No real charges, patient submissions, calls, messages, bookings or provider actions.

## Masterclass2 Process and Visit Pricing — 2026-10-26
- Added the approved screenshot’s complete process/pricing section immediately below the full PhysicianProfile and before the unchanged Choose How to Connect section. Includes Your doctor. One text away., three intake/text/plan steps, FREE first text visit plus exact follow-up helper, $29 each additional text visits, $97 video visit, seven-day benefit, medication/scope/no-membership notes and native Start Your Free Text Visit intake link. Desktop two-column layout stacks on mobile, with isolated white/pink/lavender styling and pink-to-purple CTA.
- Existing main Video Visit label now Only $97; existing mobile visible/accessible price now $97 per visit. Both video anchors retain exactly https://intake.medmethoddirect.com/?video=1; adjacent Text/Call actions and all other page code unchanged. Existing $47.99/$39 pending payment recovery and checkout contracts deliberately retained unchanged; no intake/payment-processing changes were authorized or made. V2 and other pages unchanged.
- Exact inverse removes only the new component import/mount and reverses three label strings to restore entire Masterclass2 page to f7c2c7e7. Strict new guards verify one placement, exact clinical/pricing copy, native CTA, unique IDs, scoped PostCSS selectors/responsiveness and byte-identical protected V2/profile/backend/intake/payment source. Main 115 tests across 14 suites passed; independent expanded related run 130 tests passed. TypeScript/build/whitespace passed. Provider-blocked 320/375/768/1024/1440px browser QA verified section placement/copy/amount alignment/stacking, no clipping/overflow, unchanged existing-section computed styling and mobile bar, exact $97 labels and intercepted native keyboard destinations. Mobile/desktop visuals reviewed outside project; no uploaded reference reopened.
- Checkpoint only; not published. No real charges, patient submissions, calls, messages, bookings or provider actions.

## Masterclass2 Credential Badge — 2026-10-26
- Changed only the first credential pill from “Board-Certified DO” to the confirmed “Board-Certified Family Physician” in the isolated Masterclass2 PhysicianProfile. All classes, colors, fonts, padding, other credentials, bio, prices, links, layout code, intake and payment behavior unchanged; homepage/original/V2 untouched.
- Exact single-literal inverse restores the full profile to checkpoint 75d55770. Updated only two strict regression guards to normalize that exact approved literal, retaining complete-profile equality and all protected-source/history pins. All 39 tests across seven Masterclass2 suites, TypeScript/build/whitespace passed. Provider-blocked 320/375/768/1440px browser checks confirmed exact label once, original computed badge styling, clean wrapping/no clipping or overflow, retained five other pills and $97 video label. Mobile/desktop views reviewed outside project.
- Checkpoint only; not published. No real charges, patient submissions, calls, messages, bookings or provider actions.

## Masterclass2 Short Credential Badge — 2026-10-26
- Shortened only the first credential pill to the confirmed “Family Physician”, replacing “Board-Certified Family Physician”. Retained all existing classes, font, colors, border, padding, five other pills, biography, prices, links, payment/intake behavior and other pages.
- Exact single-literal inverse restores the complete profile to e4960372. Two affected regressions retain immediate/historical full-profile equality and all other protected-source guards. All 39 tests across seven Masterclass2 suites, TypeScript/build/whitespace passed. Provider-blocked 320/375/768/1440px browser QA confirmed the exact shorter badge once, narrower width, identical styling, retained neighboring pills and no clipping/overflow.
- Automatically saved checkpoint only; not published. No real charges, submissions, calls, messages, bookings or provider actions.

## V2 Family Physician Credential Badge — 2026-10-26
- Replaced only the first V2 credential pill “Board-Certified DO” with confirmed “Family Physician”. All classes, styling, portrait, five neighboring credentials, clinical intro/full bio, prices, dividers, links, mobile bar and checkout/intake behavior unchanged. Masterclass2/homepage/original pages untouched.
- Exact single-literal inverse restores the complete V2 biography to d587bc75. Updated only three affected regression guards, retaining exact new-label assertions, full-biography equality, normalized homepage credential parity and historical protected-source pins. All 89 tests across eleven original/V2/Masterclass2 suites, TypeScript/build/whitespace passed. Provider-blocked 320/375/768/1440px browser checks verified exact shorter badge once, narrower width, identical computed styling, retained other pills/clinical intro/FREE-$29-$97 prices and no clipping/overflow.
- Automatically saved checkpoint only; not published. No real charges, submissions, calls, messages, bookings or provider actions.

## Weight-loss Intake Landing Visit-Pricing Copy — 2026-10-27
- Updated /weight-loss-intake only to the approved first text visit FREE with 7 days of follow-up messaging, additional text visits $29 each, video visits $97, and medication extra. Updated exact hero/pricing/FAQ wording and other text terminology; removed stale language also from description metadata and the already-hidden archived review (only deleted its word “ongoing”; no new testimonial claims).
- No design, CSS, scripts, buttons, links, medication cards/catalog/prices, intake, checkout/payment, routing or other production pages changed. Exact baseline-forward comparison to 83a2d916 allows only the 12 ordered copy replacements. Source and full rendered DOM have zero case-insensitive matches for $39, ongoing, per visit and secure text.
- All 56 tests across eight landing-page suites, TypeScript/build/whitespace passed. Provider-blocked baseline comparison at 320/375/768/1440px verified exact new hero/heading/expanded FAQ copy, identical control markup/computed styling, seven identical rendered medication cards, unchanged text styles and no clipping/overflow.
- Saved checkpoint only; not published. No real charges, submissions, bookings, calls, messages or provider actions.

## Intake Single-Screen Introduction and $97 Video Model — 2026-10-27
- Replaced the start and Weight Care overview with one teal introduction: exact approved journey, FREE first text visit, 7 days of follow-up, $29 additional text visits, $97 video, medication extra, unchecked optional video selection, conditional CTA, helper and fine print. Scoped CTA stacking and spacing only to the new introduction; retained existing teal colors/fonts, clinical questions, phone/consent/submission payloads and medication prices/catalog.
- Updated intake, intake thank-you and thank-you-video copy/client/Apple Pay totals plus server verification to immutable 97.00 USD. Normal checked submissions route to /thank-you-video; unchecked route to /intake/thank-you/ and can still add a video visit later. Explicit approved sandbox demo routing remains isolated. Signed delivered receipt and verified paid/waived gate remain required before calendar, including refresh/no-repeat-payment recovery.
- Historical v2 payment approvals can reconcile an already-completed original payment only; never create/capture a retired-price order, silently reprice, or duplicate payment. Retained the named 39.00 historical constant and strict recovery code/tests, not current checkout copy. Source search across all six current intake frontend files: zero matches for all seven requested retired terms. Project-wide search still finds required legacy tests/history/unrelated offers; clinical uses of ongoing vomiting/ongoing medication use are unchanged.
- Full suite: 750 passed, 2 opt-in skipped, 1 unchanged pre-existing LegitScript imported-content failure. TypeScript, production build and whitespace passed. Provider-blocked 320/375/768/1440px browser QA covered exact copy/default/conditional labels, CTA/helper/fine-print order, both synthetic routing paths, $97 payment/calendar gates, failed capture, direct access, waiver, Apple Pay and no repeat payment. Four mobile/desktop checked/unchecked screenshots saved outside repository at /home/ubuntu/intake97-screenshots/.
- Unrelated landing pages, V2/Masterclass2, shared catalog, App/router registrations, existing other-priced checkout routes and thank-you-video teal stylesheet are byte-identical to 7080fa2c. Saved checkpoint only; not published. No real submissions, charges, webhook deliveries, bookings, calls or provider actions.

## Masterclass Route Swap with Approved Tracking/Bank-Return Exceptions — 2026-10-28
- Swapped only App route component assignments: /masterclass now loads existing Masterclass2; /masterclass2 now loads existing MasterclassVideoFirst. Neither page copied or renamed. Updated only each page's canonical and explicit og:url. Titles/descriptions and all visible content, design, styles, videos, profiles, forms, prices, buttons and destinations—including intake.medmethoddirect.com and ?video=1—are unchanged.
- Completed read-only hard-coded-reference audit and obtained explicit approval before edits. Approved narrow exceptions move the original page's Pixel installer/deduplication and server noscript target to /masterclass2, retaining Pixel ID/event code, and move retained Masterclass2 Stripe bank returns to /masterclass. Shared legacy Stripe return changes only when invoked on /masterclass (including trailing slash); other consumers keep their exact legacy fallback. Existing server route metadata already matches public paths and remains unchanged apart from the noscript condition.
- Preserved established /masterclass and /masterclass2 payment attribution/source contracts, storage/API identities, amounts, Apple Pay eligibility checks, GHL payload source, all thank-you/receipt gates and redirects, shared GTM/other tracking code, V2/intake/all other page sources, and both routes' existing social-proof suppression. Exact baseline bd30bdec inverse guards enforce the entire seven-file production delta and protected-file parity; no global replacement.
- All 117 focused tests across 13 suites passed; full suite 757 passed, 2 skipped, only the previously documented unrelated LegitScript imported-content assertion failed. TypeScript, production build, whitespace and exact 14-file checkpoint scope passed.
- Safe mobile/desktop browser comparisons at 375/1440px proved exact pre/post swapped page DOM, rendered styles, video URL, link destinations, title/description, correct React/server canonical+OG, relocated Pixel/noscript, unchanged GTM, and no overflow. Verified intercepted external video-intake navigation and original consultation form on the new paths. Eight mocked legacy/$47.99 recovery cases across PayPal/Stripe and confirming/provider-approved phases preserved same-provider verification, failed-confirmation safety, no new checkout and original receipt destinations. Evaluated actual bank-return expressions including unaffected non-Masterclass fallback. Screenshots reviewed and saved outside project in /home/ubuntu/masterclass-route-swap-screenshots/; embedded video preview rendered without playback.
- Saved checkpoint only; not published. No real charges, patient submissions, webhook deliveries, bookings, calls or conversion/tracking events were sent by QA. No DNS/domain changes.

## V2 Final-Document FAQ and Footer — 2026-10-27
- Replaced only /weight-loss-menopauseV2 FAQ with all 44 owner-supplied questions and answers verbatim from WeightLoss^0MenopauseFAQ–Final2.docx, preserving exact wording/punctuation/document order in categories Cost/Visits/Weight loss/Menopause/Both/Safety (9/7/11/7/3/7). Independent Word XML extraction fixture verifies every production question/answer plus closing/footer exactly; no rewritten or added questions.
- Cost initially selected, first three questions visible per category, Show all [count] questions/Show fewer reveal-hide remaining items; all 44 remain mounted in category panels. Native details defaults open Cost's free-first/monthly-cost questions and Visits' video-appointment question. Accessible single-row horizontally scrolling chips with keyboard navigation, six exact category CTAs, exact requested left-column subhead and desktop CTA bounded to the question column, and final Still have questions block with exact document text/large CTA/small tap-to-call link. All new CTAs use existing external intake URL.
- Replaced only specified prototype footer disclosures/copyright with exact New footer, including Arizona, Colorado, District of Columbia, Florida, Georgia, Illinois, Maryland, Michigan, North Carolina, Pennsylvania, Texas, Virginia and © 2026 MedMethod Direct. All rights reserved. Existing footer wordmark, navigation, phone, legal links/seal and style remain unchanged. Existing entire V2 CSS byte-identical; new controls use #faq-scoped CSS and current colors/fonts/button/accordion treatment. Every other page/section, hero, biography, medication prices/catalog, privacy band, mobile bar, payment/intake/router/tracking remains untouched.
- Provider-blocked 320/375/768/1440px browser QA confirmed all 44 DOM questions/answers equal the exact source, counts/order/defaults, all six show-all/fewer controls, native question toggles, keyboard chips, one visible category, sideways mobile row, desktop bounded CTA, exact closing/footer, intercepted intake destination, and no overflow/runtime errors. Pre/post snapshots prove identical non-FAQ section DOM/styles, header, and retained footer controls. Requested mobile/desktop chips, Cost three/two-open, expanded Weight loss eleven, and footer screenshots verified outside repository at /home/ubuntu/v2-final-faq-screenshots/. Screenshot-only header/bar overlays hidden temporarily for unobstructed captures, restored afterward; production behavior unchanged.
- Focused 64 tests/6 suites passed; final FAQ/masterclass parity 11 tests/2 suites passed. Full suite 762 passed, 2 opt-in skipped, only the known unrelated pre-existing LegitScript imported-content assertion failed. TypeScript, production build, exact 11-file scope, fixture validation and whitespace passed. Baseline7ed813a6 inverse enforces FAQ/import/footer-only page delta. Saved checkpoint only; not published. No real submissions, charges, bookings, calls, webhooks or tracking/conversion events.

## V2 Mobile FAQ Chip Grid — 2026-10-27
- Confirmed mobile-only update: at widths <=767px, FAQ chips now occupy a three-column/two-row grid in unchanged document order: Cost / Visits / Weight loss, then Menopause / Both / Safety. Equal-width 44px-high pills, centered full labels, no sideways scrolling or fade. Retained all preceding CSS bytes, colors/fonts/borders/radii, purple selected state and current static/sticky behavior; >=768px original desktop/tablet row unchanged. Only appended #faq-scoped media-query layout rules; FAQ component/data/44 exact questions/defaults/CTA/footer/page and all other production sources untouched.
- Provider-blocked browser checks at320/375/430/767/768/900/1440 verified six full labels, exact requested two rows, equal cell dimensions, no clipping/horizontal overflow, original styles and desktop computed geometry, unchanged DOM/non-chip text styles, category selection/purple fill, keyboard navigation and Cost3shown/2open. Mobile375 screenshot reviewed outside project at /home/ubuntu/v2-faq-mobile-grid-screenshots/mobile-grid-375.png; capture-only header/bar visibility temporarily hidden and restored; keyboard focus blurred for natural tap-state appearance.
- New narrow regression guards exact94e43fdc stylesheet prefix, append/scope, ordered immutable category labels/default Cost, and allotherproduction parity.49 focused tests/5 suites, TypeScript/build/whitespace and exact3-file scope passed. Automatically saved checkpoint only; not published. No real submissions, payments, calls, bookings, webhooks or conversion events.

## Masterclass Final FAQ Copy — 2026-10-27
- Added only a new FAQ directly above the existing footer on /masterclass (Masterclass2 component after approved route swap), with all44 exact V2 questions/answers in6categories9/7/11/7/3/7. Reuses unchanged read-only V2 FAQ data/left-subhead/closing text; no duplication or rewriting. Native accordions, first3visible/category, Cost default with cost0/2open and Visits0open, Show all [count]/Show fewer, six category CTAs, sticky desktop leftCTA, and final Still have questions block/largeCTA/small (888)362-7011 tap-to-call link. Every FAQ Start link matches main Start Your Free Text Visit URL https://intake.medmethoddirect.com/.
- Masterclass-only component/CSS match existing Montserrat/pink-purple palette. Chips one row >=768px, equal3columns/2rows<=767px. Dark #463b46 answers at17px. Bounded chip pinning below actual fixed/sticky header and desktopCTA pinning avoid existing article overflow clipping without altering article/layout. Show fewer scrolls back to category title below chips/header, including reduced-motion handling. Existing V2 files remain byte-identical40e49baf; no V2 updates attempted. Masterclass page inverse removes exactly one import and one FAQ mount to restore full baseline; hero/video/profile/process/booking/footer/mobilebar/payments/links/metadata/tracking and all otherpages untouched.
- Provider-blocked browser QA320/375/768/1024/1440 verified44exactQ&A/categorycounts/order/defaults, allshowall/fewer/title-scroll, exactexistingintakehref/closingphone, dark17pxreadability, mobilefull-labelgrid/desktoprow, stickychips/desktopCTA and64pxsimulatedheaderclearance, keyboard/nativecontrols, nooverflow/runtimeerrors, and identical pre/post entireexistingmainDOM+sectionstyles withnewFAQremoved. Six requested chips/Cost/Stillhavequestions mobile375 anddesktop1440screenshots reviewed/verified outsideproject /home/ubuntu/masterclass-final-faq-screenshots/. Capture-only mobilebarvisibility temporarilyhidden/restored.
- Independent focused31tests/5suites passed; fullsuite only the known pre-existing unrelated LegitScript content assertion failed, with no newFAQ/parity failures. TypeScript/build/whitespace and exact9-file scope passed. Newtests pin allV2productionfiles, exactcopyfixture, requestedbehavior/scopedstyles, and routing/payment sources; historicalguards normalize only approvedFAQimport/mount. Automatically saved checkpoint only; not published. No realsubmissions/payments/calls/bookings/webhooks or conversionevents.

## Masterclass LegitScript Footer Seal — 2026-10-27
- Added only the existing hosted LegitScript certified seal beneath the unchanged /masterclass footer text. Reused /manus-storage/legitscript-certified-seal-51795425_51edddb5.png and existing verification URL/title/alt, with target=_blank and rel=noopener noreferrer. Centered badge with61px mobile/73px sm+object-contain sizing, native73x79dimensions, eager/async loading and purple keyboard focus outline. No new assets, CSS, imports, claims, or other footer/page edits.
- Exact uniquely marked19-line insertion inverse restores Masterclass2.tsx to ea6bf90f. Entire FAQ/44questions/component/CSS, allV2sources, otherMasterclasssections/links/colors/fonts/footertext/logo/phone, mobilebar, routing/metadata/tracking/intake/payment code and allotherpages unchanged. Historical regression guards normalize only this specific badge block, preserving original assets and other protections.
- Provider-blocked320/375/768/1440 browser QA confirmed real hosted image loaded, centered clear fit/no clipping or overflow, intact verification href/title/alt/target/rel, keyboard focus, and exact pre/post originalmainDOMandcomputedstyleparity withsealremoved. Mobile/desktopfooter screenshots reviewed in/tmp only; capture-onlymobilebarvisibility restored.35focusedtests/6suites, TypeScript/build/whitespace and exact8-filescope passed. Fullsuite retains only the documented pre-existing unrelated prohibited-content LegitScript assertion. Saved checkpoint only; notpublished. No real submissions, payments, bookings, calls, webhooks or conversionevents.

## Masterclass Small FAQ, Mobile and Footer Fixes — 2026-10-27
- Applied only the four directly approved /masterclass fixes: show-all/fewer button is rendered only for categories with more than3questions (Both stillshowsall3andcategoryCTA); mobile<=767px main bottompadding increased112->144px+safe-area; footer adds the exact2unchangedV2disclaimerparagraphs covering compounded medication notFDAapproved/clinicalappropriateness/risks and adults18+/12states/emergency911; stickyVideoVisitprice/accessiblename now$97withoutpervisit. Preserved existingtwo-linebarlayout, icons/style/intake?video=1link, othercontrols andprices.
- Footer reuses read-only V2_FAQ_FOOTER_PARAGRAPHS, retaining existing footer logo/phone/disclaimer/LegitScriptseal. FAQ change is an exact2-lineconditionalwrapper around unchangedbutton; all44questions/answers/categories/defaults/show-fewer-scroll/CTAs/style/stickybehavior unchanged. V2data/allV2productionfiles and MasterclassFAQCSS byte-identical15da38f3. Only Masterclass2.tsx/FinalFaq.tsx productionfileschanged; strictapprovedinverseguardsrestorefullbaseline. No intake/payments/routing/tracking/meta/otherpages changed.
- Provider-blocked320/375/430/767/768/1440QA confirmed exact44Q&Afixture, noBothshowall/allotherfivecategoryexpansionandshowfewertitlescroll, exactdisclaimertext, unchangedotherDOM/styles/links, mobile144pxpadding/footerabout50pxabovebaratpageend, closingblockclearance, simulated24pxsafearea, desktopunchangedpadding/barhidden, nooverflow/runtimeerrors. MobileBoth/footeranddesktopfooter screenshotsreviewedin/tmp only. TypeScript/build/whitespace and74focusedtests/12suitespassed; fullsuite retains onlyknownunrelatedpre-existingLegitScriptprohibited-contentfailure. Exactcheckpointscopevalidated. Saved checkpoint only; notpublished. No realsubmissions/charges/bookings/calls/webhooks/conversionevents.

## V2 Hero Headline — Homepage Font Match — 2026-10-27
- Applied the explicitly confirmed font-only change to /weight-loss-menopauseV2: the main hero headline now uses Montserrat at weight 900, matching the actual homepage hero h1. Added only a six-line terminal CSS block scoped to .wlm-v2-content .hero[data-medmethod-scope] h1. Every preceding stylesheet byte remains identical to c8783393. Existing headline markup/wording, font sizes, line heights, letter spacing, colors/gradient, underline, custom masked ampersand, spacing rules, phone, buttons and links unchanged. Natural text widths/wrapping follow the new font; no sizing or layout rules adjusted.
- Read-only homepage/global-font source checks confirm Montserrat 900 is already loaded and the homepage uses the same family/weight. Provider-blocked browser comparisons at 320/375/430/768/1024/1440 confirmed exact homepage font match, unchanged headline text/markup/non-font styles and non-headline typography, no clipping or overflow. Mobile/desktop hero screenshots reviewed outside the repository in /tmp; final mobile capture starts at page top to avoid the fixed header overlay. No source-header changes.
- Only V2 CSS is changed in production. Homepage, V2 JSX/content, all FAQ/data, other pages, shared fonts/styles, intake, checkout, prices, routing and tracking are unchanged. New font-only regression pins the exact baseline prefix/append and scope; historical guards normalize only that precise CSS append. 71 focused tests across 9 suites, TypeScript, production build and whitespace passed; full suite retains only the known unrelated pre-existing LegitScript prohibited-content assertion. Exact checkpoint file scope verified. Automatically saved checkpoint only; not published. No real submissions, payments, bookings, calls, webhooks or conversion events.

## V2 Desktop Hero — Restrained Headline Sizing — 2026-10-27
- Applied the explicitly confirmed desktop-only hero refinement on /weight-loss-menopauseV2. Appended only a seven-line @media(min-width:1025px) block setting the scoped h1 font-size to clamp(36px,3vw,50px). The existing 1.22em First visit FREE line scales with it. Entire preceding stylesheet remains byte-identical to120cf596; all<=1024px mobile/tablet styles are untouched. No changes to Montserrat900 family/weight, wording/markup, colors/gradient, line-height/letter-spacing rules, underline, custom ampersand, phone, CTA/links, padding or grid/alignment rules.
- Provider-blocked QA at320/375/430/768/900/1024 confirmed exact baseline DOM/computed styles/geometry. At1025/1280/1366/1440/1536/1920/2560, the main headline fits two lines and First visit FREE stays on one line; headline size remains36–50px and text/phone columns are vertically centered within1px. Other hero styles, phone, button, supporting text and downstream sections unchanged; the hero’s natural content height can shrink with the smaller headline. No overflow or runtime errors.1440/1920desktop screenshots reviewed outside repository in/tmp.
- Only V2 CSS is changed in production. New desktop-only regression pins the exact baseline prefix/one-property terminal append; prior font test and historical guards preserve their checks while normalizing only this precise sizing append.39focusedtests/8suites, TypeScript/build/whitespace and exact checkpoint scope passed. Full suite:790tests passed,2opt-in skipped, only the known unrelated pre-existing LegitScript prohibited-content failure. V2 FAQ, other pages, intake/payment/prices/routing/tracking remain unchanged. Automatically saved checkpoint only; not published. No real submissions, charges, bookings, calls, webhooks or conversion events.

## V2 UI Audit — Three Approved Priority Fixes — 2026-10-27
- Applied only the three priority fixes explicitly approved after the read-only UI audit. Appended a901–1024px V2-only hero rule using the existing restrained clamp(36px,3vw,50px), so the two-column hero is36px on both sides of1024/1025px without changing<=900px or>=1025px typography. Appended only .doctor-bio-book color#7A1E7E, improving the existing book-title strong from3.89:1 to9.07:1 contrast. Appended aV2 FAQ answer-only font-size:17px rule; existing answer color and1.6leading retained. Entire baseline62bec055prefix of both CSSfiles remains byte-identical.
- All44FAQ questions/answers, chips/defaults/expansion/links/leftCTA/closingblock and every page markup, medication price, image, button, intake/payment/checkout/routing/tracking file remain unchanged. Did not apply lower-priority fine-print, Featured In, small-control or footer polish suggestions. Only two production CSSfiles changed; new exact-prefix/scope regression and eight historical guards normalize only the precise appends on their correct paths.
- Provider-blocked responsive QA passed at320/375/430/768/900/901/960/1024/1025/1280/1440/1920. All44answers were individually rendered and measured at17px with exactcopy/link parity; snapshot comparisons confirmed non-target styles unchanged. No overflow/runtime errors. Axe reported zero violations in the tested rule set at375/1440; this is not full accessibility certification. Fresh-page screenshots confirmed preserved14px mobile FAQ gutters, readable answers/defaults and dark-purple book highlight;901/1024hero reviewed. No real provider, payment, booking, intake, call, webhook or conversion action occurred.
- Final44tests across9affected suites, TypeScript, production build and whitespace checks passed. Full suite retains only the documented unrelated pre-existing LegitScript prohibited-content failure. Exact12-file checkpoint scope verified; screenshots/scripts remain outside repo. Saved checkpoint only; not published.

## Masterclass + V2 FAQ — Consistent First Three Answers Open — 2026-10-28
- Applied the expressly authorized FAQ-behavior-only change on /masterclass and /weight-loss-menopauseV2. Both components derive all18 default-open IDs from the first3items in each of6categories. Mouse/keyboard category selection and active-chip reselection reset that category to three shown/open answers, with later questions hidden/collapsed. Native manual open/close remains available; Show all/Show fewer resets only later-question state, so newly revealed questions are collapsed and first-three manual choices are retained while browsing. Both already had three questions; its redundant Show all is now suppressed on V2 as well as Masterclass. Existing Masterclass show-fewer scroll/sticky-header/chip/CTA logic unchanged.
- All44exact questions/answers, category order/labels, fonts/colors/CSS/layout, CTA text/URLs, phone link, footer, other page sections/routes and all intake/payment/medication/tracking code remain unchanged. Only the two isolated FAQ component TSXfiles changed in production. New strict baseline9c65e262 inverse/scope/behavior test and eight historical guards cover only the precise approved component edits.
- Provider-blocked browser QA passed both routes at320/375/768/1440, with identical category/default/reset states across the two pages: all6first-three-open defaults, initially hidden extras, collapsed extras after every reveal, manual toggles, switch-away/back and active-chip reset, keyboard arrows/Home/End, reload and Both button absence.44word-for-wordQ&A per page confirmed; no overflow/runtime errors. FAQ controls centered above the unchanged sticky bar for native tap checks; no provider calls, charges, submissions, bookings, webhooks or conversion actions. Captured6categories at375/1440 onV2 outside the repo; desktop category screenshots reviewed, all12image files complete.
- Focused36tests/7suites, TypeScript and production build/whitespace passed. Fullsuite800passed/2opt-in skipped and only the known unrelated pre-existing LegitScript prohibited-content failure. Exact12-file checkpoint scope verified. Save checkpoint only; do not publish.

## V2 Credential Pill — Menopause Certified (MSCP) — 2026-10-28
- Added the explicitly approved "Menopause Certified (MSCP)" credential immediately after "Family Physician" on /weight-loss-menopauseV2 only. Existing six pills remain intact and in order. Reused the current pill markup and styling; no certificate photograph, extra biography/training copy, heading change or asset was added. Removing the single new credential literal restores the entire biography exactly to46eba676.
- Only production change: one CREDENTIALS-array line in WeightLossMenopauseV2DoctorBio.tsx. All CSS/colors/fonts, other V2 content,44FAQ questions and latest behavior, Masterclass/homepage/original pages, prices/buttons/links, routes/intake/payment/tracking remain unchanged. New exact-order/single-literal-inverse/whole-project-production-scope guard plus path-specific historical test normalizations preserve earlier approvals.
-192relevant tests across28suites, TypeScript, production build and whitespace passed. Provider-blocked browser checks at320/375/430/768/1440 confirmed exact seven-pill order, same font/color/padding/border/radius, fully readable label without clipping/overflow, retained headings/intro/FREE-$29-$97 rates and44FAQ items. Mobile/desktop badge screenshots reviewed outside the repo; no real provider, intake, payment, booking, call, webhook or conversion actions.
- Final intended file scope verified: one production biography file,13regression files and tracker. Automatically save checkpoint only; do not publish.

## Masterclass Credential Pill — Menopause Certified (MSCP) — 2026-10-28
- Added only the explicitly approved "Menopause Certified (MSCP)" pill immediately after "Family Physician" in the /masterclass physician credentials. Retained every former pill and its order, existing pink-purple badge classes/styles, heading, biography, training and all other Masterclass sections. One inserted CREDENTIAL_PILLS-array line in the isolated PhysicianProfile.tsx is the only production diff; removing that exact line restores the entire profile toad683186.
- /weight-loss-menopauseV2 remains byte-identical, including its existing MSCP badge,44FAQ questions and latest behavior. Masterclass44FAQ wording/defaults/sticky controls, prices/buttons/intake and?video=1URLs, footer, payment/routing/tracking and all other pages/styles are unchanged. Exact seven-pill/order/line-inverse/other-production scope test plus narrow path-specific historical guard updates preserve all prior approved changes.
-195relevant tests across29suites, TypeScript, production build and whitespace passed. Provider-blocked320/375/430/768/1440browser QA confirmed full readable label, correct second position, unchanged former pill styling, no clipping/overflow/runtime errors, exact retained heading/intro,44FAQ items withCostfirst3open, text/video intake URLs. Mobile/desktop badge screenshots outside project reviewed. No real provider, intake, payment, booking, call, webhook or conversion action.
- Intended production/test/tracker scope verified. Automatically save checkpoint only; do not publish.

## Main Homepage Credential Pill — Menopause Certified (MSCP) — 2026-10-28
- Added the explicitly approved "Menopause Certified (MSCP)" pill immediately after the existing "Board-Certified DO" pill on the main homepage only. All previous labels and current pink-purple pill styling remain intact. Used a default-false showMscpCredential prop in the shared home1/MedicalTeam component, enabled only by HomeHrt3; the shared /lp/hrt3 consumer retains its original six credentials. No content was copied or shared defaults modified.
- Exact inverse of the homepage flag plus four small component fragments restores both full source files toede96ffe. All homepage copy, heading, photo, bio/training, styles, price/payment/booking actions, metadata and other sections remain unchanged. LpHrt3, V2 including its MSCP badge/44FAQ behavior, Masterclass including its MSCP badge/44FAQ behavior and all other production files remain byte-identical.
-228relevant tests across38suites, TypeScript, production build and whitespace passed. New default-six/opt-in-second-pill/root-only/exact-two-file-inverse/other-production-scope regression plus nine precise historical guards preserve prior approvals. Provider-blocked root and /lp/hrt3 QA at320/375/430/768/1440 confirmed homepage7pills/newsecond/style parity/readable fit, sharedconsumer6pills/noMSCP, retained homepage CTAs and no clipping/overflow/runtime errors. Main mobile/desktop badge screenshots reviewed outside repo. No real provider, intake, payment, booking, call, webhook or conversion action.
- Exact production/test/tracker checkpoint scope verified. Automatically save checkpoint only; do not publish.

## V2 Doctor Heading — MSCP Credential — 2026-10-29
- Changed only the approved V2 doctor h2 to "Meet Dr. Jumana Al-Deek, DO, MS, MSCP". Preserved the heading element/id, font, size, weight, colors and spacing. Exact one-H2 inverse restores the full biography source to de623f2d; existing portrait alts, seven credential pills, education, biography and all other page/FAQ/pricing/payment/route/tracking content remain untouched. Homepage, Masterclass and all other production files are unchanged.
- 229 relevant tests across 38 suites, TypeScript, production build and whitespace passed. Exact heading/count/one-H2 inverse/all-production parity/unchanged-alt regression and narrow historical guard updates preserve prior approved changes. Provider-blocked 320/375/430/768/1440 browser checks confirmed full heading, unchanged typography, readable fit, seven original pills, intro, portrait alts, FREE/$29/$97 prices and all 44 FAQ items, with no clipping, overflow or runtime errors. Mobile/desktop heading screenshots outside project reviewed. No provider calls, charges, patient submissions, bookings, phone calls or conversion actions.
- Exact one-production-file, 16-test-file and tracker scope verified. Save checkpoint only; do not publish.

## V2 Section Reorganization — 2026-10-29
- Applied only the approved V2 section order: hero; combined How it works/visit pricing; Featured In; doctor biography; assessment/care-plan support; testimonials; medication pricing; weight-loss estimator; FAQ including Still have questions; privacy; footer. Moved the existing adjacent medication/estimator block intact below testimonials and immediately before FAQ. Hero/process/pricing and Featured In remain at the top; all sections retained once. Exact reverse move restores the entire page to d3b42db5.
- No copy, design, CSS, images, credential/title, treatment or visit prices, medication catalog, buttons, links, metadata, interactions, FAQ/44 questions/latest defaults, footer/disclosures, checkout/intake/tracking or other pages changed. Original byte-identical blocks and per-section DOM/style comparisons preserve every previous approval.
- 242 relevant tests across 40 suites, TypeScript, production build and whitespace passed. New exact-order/mount-once/combined-pricing adjacency/intact medication+estimator/reverse-move/other-source tests plus narrow counted historical reverse-move guards passed. Provider-blocked before/after 320/375/768/1440 browser QA confirmed exact per-section markup and computed styling, link multiset, header/footer/metadata parity, no section overlap or overflow; GLP-1/HRT panels and estimator hide/restore, slider calculation, all 44 FAQ questions/three-open defaults/show-all collapsed extras/Both control hiding and unchanged scroll-triggered $97 mobile bar passed. Mobile doctor/desktop medication-transition screenshots reviewed outside project. No real provider, payment, intake, booking, call, webhook or conversion action.
- Exact one-production-page, 17-test-file and tracker scope verified. Automatically save checkpoint only; do not publish.

## Homepage Credential — Family Physician — 2026-10-29
- Replaced only the main homepage's Board-Certified DO credential pill with Family Physician, retaining the same seven-pill order/count, Menopause Certified (MSCP), all other credentials and existing pink/Montserrat styling. Added a default-preserving firstCredentialLabel prop to the shared doctor component and supplied Family Physician only from HomeHrt3. LP HRT3 still renders its original six credentials with Board-Certified DO and no MSCP. Default badge constant, clinical board-certification biography, all other text/images/layout/prices/links/FAQ/payment/intake/tracking and other pages are unchanged. Exact four-component-fragment and one-homepage-line inverse restores bee1e546.
- 240 focused tests across 41 suites, TypeScript, production build and whitespace passed. New homepage-only/default-label/ordered credentials/render/styles/bio/inverse/production-scope regression and narrow counted historical guard updates passed. Provider-blocked 320/375/430/768/1440 browser checks on both homepage and LP HRT3 confirmed exact labels/counts, unchanged pill font/color/background/border/radius/padding, full fit/no overflow/runtime errors and unchanged biography/hero/actions. Mobile and desktop badge screenshots outside project reviewed. No real provider, submission, payment, booking, phone or conversion action.
- Exact two-production-file, 13-test-file and tracker scope verified. Save checkpoint only; do not publish.

## Weight Care intake — six-month labs, shipping and private scale uploads — 2026-10-30
- Updated only the website Weight Care intake: lab question/helper/review/summary now use six months; Yes reveals optional PDF/JPG/PNG/HEIC labs (five files, 10 MB each, filenames/Remove). Added required autofill-enabled street/optional unit/city/identity-locked state/five-digit ZIP, followed by optional scale screen and then existing notes/consent. Uses the supplied hosted Example image; private preview/Remove/Retake/Retry, immediate Skip, 10 MB input and server JPEG compression strictly under 2 MB. Continue is guarded while uploading and recovers after replacement failures. Demo address is synthetic; uploads empty.
- Added owner-scoped, origin-protected, quota/rate-limited private upload endpoints and server-owned resolution into exact Keragon lab_results/provided/numbered URLs/scale fields plus patient address. AES-GCM encrypted file content/metadata outside public paths, HttpOnly owner cookie, unguessable separate 24-hour download capabilities, no-store, expiry/fail-closed access, startup/access/periodic deletion. No upload bytes or download links persisted in browser storage; address/upload/previews and visible final shipping/upload review suppressed from Hotjar. Address and authoritative upload count/status included in plain/HTML summaries. Submission serialization, receipt/phone/consent/payment/redirect safeguards retained; no real clinical handoff/provider calls.
- Deployment caveat: present file backend is single-runtime temporary disk, not configured production retention infrastructure. Before publishing, configure a persistent private volume (single replica) or suitable private shared storage with lifecycle deletion; multi-replica operation requires cross-process coordination, and physical deletion while stopped needs infrastructure enforcement. Expired access always fails closed. Checkpoint is unpublished and is not a claim of production storage readiness.
- Added sharp/heic-convert; real synthetic local endpoint checks passed PDF/PNG/HEIC conversion, file/count/owner limits, invalid content/access, expiry/deletion and <2 MB output. Actual browser flow at 375/1440 passed six-month lab optionality, required/locked address/ZIP, private scale preview, exact new step order, visible final review, synthetic intercepted payload and no browser persistence. Additional 320/375/1440 checks passed no-upload continuation, immediate Skip and replacement DELETE-before-POST/failed-removal retry recovery. All patient/phone/analytics/payments/booking/Keragon operations blocked or mocked; local test download links verified then revoked.
- 60 focused tests passed; final full suite 844 passed/2 opt-in skipped/one unchanged pre-existing LegitScript imported/prototype-content failure. TypeScript/build/whitespace passed. Existing teal inline styles/fonts, medication catalog/prices, thank-you/payment clients, homepage/Masterclass/V2 and other page sources byte-identical to 4722100c. Requested mobile/desktop lab/address/photo screenshots, complete 45-potential-screen order with conditional follow-ups, synthetic finalized payload and deployment note saved outside repository. Save checkpoint only; do not publish.

## Weight Care intake — Sign your forms UI only — 2026-10-30
- Added Sign your forms immediately before the existing final Finish your intake screen, replacing its duplicate GLP-1 consent display/helper with five closed-by-default tap-open documents. Exact current GLP-1 copy, complete General/Telehealth/NPP source text (without source print/test details), and six-section supplied medication/lab/shipping/refund policy; exact five acknowledgements and requested NPP placeholders. Identity terms label now includes Terms of Service and Privacy Policy only, preserving their links.
- Prefilled editable name, optional empty relation, read-only current Eastern date with midnight/DST-aware refresh, electronic-signing acknowledgement and large white/dark-ink manual signature pad. Always blank in normal/demo and on re-entry; painted white on mount/resize/rotate/Clear including dark mode. User-drawn ink survives resize; only deliberate strokes establish readiness. All acknowledgements, e-sign agreement, nonempty name and ink required; Clear/unticking/edits reset readiness. Name/relation/pad and signing section Hotjar-suppressed. UI state only: no signed PDF, storage, signature serialization, new submission fields or Keragon payload changes; only the existing GLP-1 consent/timestamp are set as before.
- Existing medication/prices, questions, teal inline styles/fonts, uploads/retention, backend, phone/SMS, payment/receipt/redirect and other page source remain unchanged. Prior checkpoint private-upload production-storage readiness caveat still applies; this task did not change storage configuration. Guarded exact index-replacement reconstruction and nine-file checkpoint scope passed.
- 64 focused tests, TypeScript/build/whitespace and production signing-asset presence passed. Final full suite: 853 passed, 2 opt-in skipped, one unchanged documented imported/prototype LegitScript compliance failure. Provider-blocked normal/demo browser checks at 375/1440 plus 320px dark/orientation checks verified exact full copy, closed defaults, blank white pad/date, required checks/name/manual ink, Clear/back/resize, existing answer retention and intercepted unchanged payload; no real submissions, messages, charges, bookings or provider actions. Four requested synthetic mobile/desktop empty/signed screenshots and complete 46-potential-screen order saved outside repository. Checkpoint only; not published.

## Weight Care intake — Server signed PDFs and Keragon delivery — 2026-10-30
- Generate all five PDFs on free-intake submission from exact immutable shared copies of the approved GLP-1, General, Telehealth, full Privacy Notice, and six-section medication/lab/shipping/refund policy. Exact required filename prefixes with safe surname/Eastern date; separated MedMethod Direct/title, wrapping, full text, final canonical acknowledgment, name/DOB/optional relation/Eastern signing time, cropped dark signature directly above line and submission record kept together. Demo light band on every page; strict <2 MiB PDF limit.
- Unchanged signing screen markup/visible copy/styles; added only callback/ref and transient PNG transport outside the unchanged clinical builder and browser receipt. Mandatory five checks, electronic consent, timestamp/PNG/visible-ink validation; no browser persistence or raw signature in Keragon. Server sets GLP-1 consent/version/time from the signing event and adds the five exact URL keys and signed_forms descriptors to the original intake delivery.
- AES-256-GCM private PDF/manifest store, 43-character random capability tokens with hashed storage names, 0700/0600 modes, trusted origins, attachment/application-pdf/no-store/noindex/nosniff/no-referrer responses, absolute 24h link expiry and startup/access/periodic physical cleanup. Stable manifests and minimal receipts survive process restart on the same private volume. Atomic delivery claims, same-submission idempotency header and fail-closed uncertain-delivery handling avoid automatic duplicate webhook posts. Normal test classification needs a server-signed short-lived submission-bound token and never bypasses existing phone verification.
- Production readiness requirement: configure an absolute durable private volume via INTAKE_SIGNED_FORMS_DIR (or INTAKE_PRIVATE_UPLOAD_DIR) and external retention/deletion lifecycle for cleanup during runtime downtime. New production PDF preparation fails closed until volume configuration exists; no infrastructure, secrets, deployment or publishing changes made. Existing NPP effective-date/contact placeholders retained exactly. Prior private-upload readiness prerequisite still applies.
- Actual authorized synthetic demo and normal-test submissions each received Keragon HTTP204 with is_test:true and opted-out SMS; normal flow used existing sandbox phone verification without an SMS. All10 public preview capability links downloaded HTTP200 valid PDF with correct privacy headers before relay. Exact every-paragraph/list verification and final-block visual review passed; all PDFs 4.7–16.2KB. Same-body retry and fresh-process recovery sent zero additional webhook posts. No real patient data, charges, bookings or live SMS used. Review PDFs/payloads/reports/bundle saved outside repository; capability tokens not logged.
- 18 PDF/store/signing-input focused tests plus 50 signing/payment and 136 updated intake/historical-guard tests passed. TypeScript/build/whitespace passed; full suite retains only the pre-existing LegitScript medication-term/imported-content failure (baseline counts unchanged). Exact form data/CSS, all intake inline style blocks, medication/payload contract, existing uploads and payment clients, other pages untouched. Checkpoint only; not published.

## Intake and video thank-you — Next steps copy only — 2026-10-30
- On /intake/thank-you/ retained exactly three steps: approved text-message paragraph, unchanged email/account step, approved upload/update Patient Portal step. Removed only the obsolete portal screenshot figure; preserved closing follow-up, Need help/phone, video offer/buttons/links, CSS and all scripts including existing SMS opt-out copy behavior.
- On /thank-you-video replaced only Step2 description with the exact approved upload/update wording. Same title/icon/Step1/Step3, teal palette/fonts/layout, payment/receipt gates, calendar, help/links and every other source byte unchanged by exact baseline reconstruction. No intake, signing/PDF, upload/storage, payment/client/server, medication, routing or other-page implementation changes.
- Provider-blocked old/new browser comparisons at320/375/768/1440 passed exact copy, computed-style/links/buttons/offer/closing parity and no overflow; direct/unpaid video gates stay closed, paid follow-up mocked only. Existing SMS opt-out override verified unchanged. Four mobile/desktop step-region screenshots reviewed and saved outside repository. No real submissions, charges, messages, calls, bookings or provider actions.
- 49 focused copy/page/client tests,94 affected guards and17 final guard tests passed; TypeScript/build/whitespace passed. Full suite retains documented LegitScript failure and unrelated signing-transport assertion failure in intakeVideoInterestWording.test.ts; that test and intake source byte-identical to baseline6b49f2e2. Exact21-file checkpoint scope includes two production files, narrow copy/previous-scope test updates and tracker only. Checkpoint only; not published.

## Weight Care intake — Sign your forms usability and alignment — 2026-10-30
- On /intake/ signing screen only, all5 document acknowledgments and electronic agreement start checked for live/demo and remain individually reversible. Accessible header buttons open the full exact form text, including the privacy notice, while each checkbox stays directly under its header and outside the toggle area whether open or closed. No canonical form text changed.
- One aligned760px maximum column for heading/subtitle/Documents/fields/full-width white pad/Continue; fields stack at all widths, Clear sits below/right, text/tap targets enlarged. Editable name retains intake prefill (Demo Patient in demo), relation starts empty, date stays read-only/current Eastern. Pad always starts blank; only real pointer movement marks it signed, Clear and re-entry restore blank state. No auto-signature.
- Invalid Continue remains physically/keyboard actionable only to show short contextual role=alert feedback, highlight/focus the missing checkbox/name/pad, and never advance. All checks+name+manual signature make Continue ready and advance to unchanged Finish your intake. Other screens retain original native disabled/submission guards. In-memory signing transport remains unchanged; each server PDF already records its checked exact acknowledgment, manual signature/time/electronic record, verified by PDF tests. Canonical data, PDF/signing validation/storage/Keragon/idempotency/payment code and all other pages unchanged.
- Synthetic-only provider-blocked browser checks passed normal/demo at320/375/768/1440, all exact form paragraphs, closed/open checkbox visibility/order, full-column geometry/no overflow, invalid feedback, reversible checks, Clear/re-sign and Continue-to-next with intercepted final envelopes. Additional high-DPI touch/dark-mode white-pad/keyboard/name feedback/Back re-entry tests passed. Four requested on-load/completed mobile/desktop screenshots reviewed outside repository. No real submissions/messages/charges/bookings/provider actions.
- 34 focused tests across6 files plus TypeScript/build/whitespace passed. Full suite882passed/2skipped and the same2 documented pre-existing failures (intakeVideoInterestWording signing-transport assertion and LegitScript imported-content assertion). Exact8-fragment+scoped-style inverse restores intake HTML to60274dd3. Final6-file scope:3 signing frontend files, new usability test, one superseded intro-stage assertion and tracker. Production private-storage prerequisites from prior signed-PDF checkpoint remain unchanged. Checkpoint only; not published.

## Weight Care intake — encrypted database storage and non-blocking file failures — 2026-10-30
- Replaced the default signed-PDF and lab/scale filesystem stores with lazy encrypted persistence in the existing DATABASE_URL; no new volume, bucket, secret or private-folder configuration required. Existing JWT_SECRET protects AES-256-GCM chunks, encrypted filenames/metadata/capabilities and HMAC-addressed lookup keys. Explicit filesystem factories remain only for isolated legacy tests. No form wording, signing-screen design, colors/fonts, medication prices, payment/provider settings or unrelated pages changed.
- Added/generated/applied only three private-blob/chunk/lease tables. Native TiDB Serverless TTL is enabled for 24 hours on all three; provider controls its current15-minute cleanup cadence. Application authorization rejects tokens at their exact24-hour deadline; cleanup also removes expired headers/chunks. No in-process timer or new external cron needed for default DB storage. Random43-character capability URLs remain no-store/noindex. Do not delete merely on Keragon204: acknowledgment does not confirm attachment consumption. This supersedes the earlier persistent-private-volume prerequisite.
- Attachment preparation/lookup/storage failures now log stage-only safe internal errors and deliver a valid intake with unavailable file URL fields empty. Signing/identity validation and real replay/claim conflicts remain enforced. Submit failures always show the approved friendly phone/help message; lab/scale errors explain that patients can continue/upload later. Never expose technical storage/provider error text. Existing normal confirmation and redirects retained; healthy DB delivery uses durable cross-instance one-way claims/stable links and retry recovery.
- Final authorized normal synthetic is_test:true intake with5 signed PDFs,1 valid synthetic lab PDF and1 scale JPEG was accepted201; Keragon accepted204. Two isolated test deliveries were made while refining the final test packet; same-request retries created0 duplicates. All7 final HTTPS links returned200 with valid file signatures/content types,43-char tokens,no-store/noindex; all6 packet PDFs parsed and each was under2MB. Separate real-DB expiry probes returned404 for all7 files after test-only deadlines moved into the past; cleanup removed all probe header/chunk rows while delivered links stayed valid. Verified ciphertext has no plaintext file headers/identity markers. Native TTL ON verified; no claim that24 wall-clock hours elapsed.
- Mobile375/desktop1440 provider-blocked browser tests passed manual signing/unchanged confirmation flow, friendly masking of injected technical submit errors, optional lab/scale storage-failure Continue/Skip and retry availability. New DB/encryption/replay/outage regression tests passed; exact full suite906passed/2skipped with only the same2 documented pre-existing intakeVideoInterestWording historical source and LegitScript imported-content failures. TypeScript/build/whitespace passed. Final19-file scope includes additive schema/migration snapshots, private stores, submission resilience, friendly client messages, related tests and tracker. Synthetic payload,7-file packet and verification report are outside repository. Checkpoint only; not published.

## Weight Care intake — scale example, wrapping and stacked actions — 2026-10-30
- On the scale-photo screen only, reused the previously supplied complete feet-and-scale example; optimized without cropping to447x352 JPEG,26,389bytes (<200KB). Browser src is the permanent same-origin /assets/scale-example.jpg with the exact existing alt text. Served through an intake-scoped public-example route backed by a fixed public CDN object, not an expiring signed URL or /manus-storage browser path. Media remains outside the repository rather than copied into client/public/assets, in accordance with platform asset handling. Public example is separate from private patient uploads.
- Existing teal colors/fonts and every word retained. Scale-only main class and appended selectors contain heading/instructions within the normal intake column, remove intrinsic-width overflow, stretch the Example card/image with rounded corners, make Take or upload a photo a full-width primary action and place an underlined Skip for now below. Upload/preview/Remove/Retake/retry/Skip callbacks, private storage/expiry/signing/payload/payment and other screens/pages unchanged. Global server bootstrap restored byte-for-byte; existing intake route wrapper only gains the example import/registration.
- Provider-blocked browser tests passed320/375/768/1440: exact text/alt, fully decoded447px image, no overflow/clipping, identical column left edges, full-width image/card/action, button-before-Skip order, upload-preview/Remove and immediate Skip-to-notes. Mobile375/desktop1440 screenshots reviewed and delivered outside repository. Preview and independently built production image route GET/HEAD returned200 image/jpeg with exact26,389byte original match; route cache/safe-failure/retry tests passed. No patient submissions, charges, messages or bookings.
- Live custom-domain /assets/scale-example.jpg was checked and currently returns200 text/html (SPA fallback), NOT a photo. Cannot claim live availability until this checkpoint is published; no deployment or live asset change performed. Permanent route is packaged for production, not preview-only. This limitation is stated in the handoff.
- Focused screen/asset-route/upload/signing/storage regressions passed; full exact suite899passed/2skipped with15 pre-existing baseline guard/compliance failures. An isolated821bc51d worktree independently reproduced every remaining failure name; no new failures. Updated only two superseded exact path/stage assertions. TypeScript/build/whitespace passed; full4-fragment intake inverse, original CSS prefix and exact2-line intake-wrapper inverse verified. Final9-file checkpoint scope:4 production files,4 relevant tests and tracker. Checkpoint only; not published.

## Weight Care intake — resilient medication and scale image loading — 2026-10-30
- Read-only live/preview diagnosis: fresh Chromium and HTTP requests loaded all seven medication images plus the prior scale image; live /intake/ still contains the older821bc51d storage-based scale source, whereas preview has the latest scale layout. Do not claim a consistently reproduced live failure or deployed repair. Existing live /assets/scale-example.jpg still returns SPA HTML rather than an image.
- Found first3 canonical medication .png assets are actually JPEG bytes mislabeled image/png. Created permanent public copies of the same7 original illustrations (no re-encoding; SHA-256 byte equality verified), with correct JPEG hosting for those3. Added an intake-only exact7-key public illustration allowlist at /api/intake/assets/:file, safe byte-detected JPEG/PNG Content-Type, nosniff, one-day byte caching and bounded upstream timeout; unknown keys404, failure503/no-store with retry. This public route cannot expose private uploads or arbitrary storage keys.
- Medication loader now uses production-routed API images, then permanent public CDN fallback, then a fresh versioned legacy redirect if needed; retries no longer hide the image after the first error and reset when the option image changes. Scale uses /api/intake/assets/scale-example.jpg plus permanent public JPEG fallback; previous /assets path retained as alias. Exactly2 HTML substitutions inverse to e3aba40f. All wording, original image pixels/alt text, prices/catalog, CSS/layout, buttons/links, upload/privacy/24h deletion, signed PDFs, payload/submission/payment and other pages remain unchanged; existing private-upload wrapper/bootstrap untouched.
- Real local GETs verified all8 API images return200 with exact original bytes and correct media types. Provider-blocked375/1440 browser tests passed all8 decoded images, no overflow, unchanged Skip-to-notes, with legacy storage deliberately403. Forced API503 still loaded all8 via public fallback with0 legacy requests; forced API+public-CDN failures verified7 medication legacy retries. Mobile/desktop evidence screenshots saved outside repository; desktop medications and mobile scale reviewed. No clinical submissions, messages, charges or bookings.
- Independent20focused image/scale tests passed, including JPEG bytes despite .png filename/upstream image/png, allowlist, headers, HEAD/cache, bad/oversized upstream retry and exact HTML inverse. Full suite907passed/2skipped/15 unchanged baseline failures; exact failure names match prior scale-screen baseline with0 new failures. TypeScript/build/whitespace and exact protected-source checks passed. Final7-file scope:3 production files,3 related tests and tracker; no media stored in repository. Checkpoint only—not published. Live site remains older until explicit publish authorization.

## Intake thank-you — exact Step 1 wording — 2026-10-30
- On /intake/thank-you/ only, retained the already-correct static Step 1 heading and paragraph and changed only the two applySmsCopy display literals that replaced them for an SMS-opt-out receipt. Both preference states now show the exact approved heading “Check your text messages” and paragraph “You should have received a text from MedMethod Direct, or you'll receive one shortly. Please reply to our message so we can stay connected!” The patient's SMS preference and all delivery logic remain unchanged. Bumped only this page's script cache version to intake-video-97-20261030-step1 so cached older wording is not reused.
- All other DOM, steps, colors/fonts/CSS, buttons/links, help/video offer, receipt/payment, intake/storage/images and other pages preserved. Complete two-file inverse passed. Provider-blocked browser checks at320/375/768/1440 passed both SMS states with exact copy, unchanged other DOM/styles/links/buttons and receipt JSON, no overflow or external actions. Independent49focused tests across4files passed plus JavaScript syntax, TypeScript, build and whitespace. Final7-file scope:2 production files,4 related regression files and tracker. Checkpoint only; not published.

## Main homepage — MSCP hero trust row — 2026-10-31
- Added the supplied 2026 Menopause Society badge only on the main homepage, immediately below the50,000+patients proof and before the existing booking options. Exact adjacent wording: “Certified menopause expertise.” / “Dr. Al-Deek is a Menopause Society Certified Practitioner.” Original lavender artwork preserved without cropping/recoloring;256x256 WebP11,132bytes hosted outside repository,72px mobile/80px desktop with reserved square dimensions and readable real text. Native storage source plus once-only permanent public CDN fallback verified after forced503.
- Shared MedicalTeam gains default-off optional image props; only HomeHrt3 opts in. Existing MSCP/Family Physician credential pills, all other hero/page text, photos, palette/fonts, prices, CTA wording/links/order/actions, intake/payment/storage/tracking and other pages remain unchanged. Complete two-file inverse to59e7c056 passed. Shared /lp/hrt3 has no badge row and retains its original credentials.
- Provider-blocked browser checks at320/375/430/768/1024/1440/1920 passed exact placement/copy/alt, decoded image,72/80px square fit, aligned CTA column, no overflow/runtime errors and retained booking/credential details on both homepage/shared landing page. Settled375/1440 screenshots reviewed outside repository. No calls, bookings, submissions, messages, payments or provider actions. Final12new/scope tests passed; full suite919passed/2skipped/15 unchanged baseline failures, exact failing names matched verified previous baseline with0new failures. TypeScript/build/whitespace passed.
- Final10-file checkpoint scope:2production sources,7precisely related regression files and tracker. No asset committed into public/src or global stylesheet/server/routing changes. Checkpoint only; not published.

## Masterclass — MSCP booking trust row — 2026-10-31
- On /masterclass only, inserted one22-line JSX trust row under the unchanged Choose How to Connect heading/availability line and above the three booking options. Same original lavender2026badge, hosted256px WebP11,132bytes,72px mobile/80px desktop with reserved dimensions, lazy/async loading and tested once-only permanent public CDN fallback. Exact wording: “Certified menopause expertise.” / “Dr. Al-Deek is a Menopause Society Certified Practitioner.” Row matches existing Montserrat/purple palette and640px booking column.
- All existing content, video, family photo, doctor bio/MSCP pill, pricing/process, FAQ/footer, mobile bar, button prices/labels/order/URLs, intake/payment/tracking, homepage/V2/original masterclass and every other production source remain unchanged. Full one-block inverse to8c97c7c2 passed. No shared component, global CSS, backend/routing or asset changes.
- Provider-blocked320/375/430/768/1024/1440/1920 checks passed exact copy/alt, decoded256px badge,72/80px fit, header-before-row-before-options, column alignment, no overflow/runtime errors, unchanged main/mobile97amounts and intake/video/care-team destinations; forced storage503 loaded fallback, original/masterclass2 has no new badge.375/1440 screenshots reviewed outside repository. No submissions, calls, messages, bookings, charges or provider actions.
- Final17focused badge/scope tests passed; full suite924passed/2skipped/15 unchanged baseline failures, exact failure names match prior checkpoint with0new failures. TypeScript/build/whitespace passed. Final13-file scope:1production page,11precisely related regression files and tracker. Checkpoint only; not published.

## Weight Care intake — contact-only GHL completion webhook — 2026-11-02
- Added server-only GHL_INTAKE_WEBHOOK_URL through the secure secret card; reachability checked without exposing its URL. Existing Keragon delivery function, destination selection, payload, headers and timeout remain byte-identical. Exact reversible integration adds only the post-Keragon-success notification/recovered-success hook and isolated queue registration. No frontend, page, form, design, medication, payment, upload/signature or redirect changes; dedicated inverse guards verify scope.
- Closed 15-field contact/status-only allowlist with +1/10-digit phone normalization, server-derived test/video classification and optional four UTM values (empty when unavailable). Never sends health answers, DOB/address, medications, labs, photo/document links, signatures or tokens. Durable independent database outbox uses HMAC event keys, AES-256-GCM payload encryption, database-clock atomic worker leases/owner fencing and globally persisted attempt reservations. Initial POST plus at most3background retries,3second HTTP timeout, no redirect following, stable Idempotency-Key, stop on2xx; no patient await or error propagation. Sent/failed ciphertext erased immediately,30day non-contact deduplication tombstone. No private URL/provider body/error detail logged. Default queue disabled in Vitest to prevent accidental live test POSTs.
- Generated/reviewed/applied additive0017migration: one outbox table/two indexes only; existing schemas unchanged. Finite startup and new-event recovery implemented; authenticated /api/scheduled/ghl-intake-webhooks prepared. No schedule created or activated, since checkpoint must be deployed before production Heartbeat setup. After deployment enable minute recovery Heartbeat for interrupted/idle instances. External lost-ack exactly-once processing requires receiver honor stable idempotency key; database failures before enqueue are safely logged but cannot be recovered from a nonexistent row. These limits are documented in external delivery notes.
- Authorized signed synthetic is_test:true submission: patient201normal confirmation, Keragon204, then GHL200; one POST each, zero new POSTs on identical intake replay and explicit queue flush. Exact15-field JSON/verification saved outside repository. Real database shows sent/attempts1/ciphertextNULL; no real patient data, SMS opt-in or payment action. Preview200after restart. Browser bundle247files scanned with0secret matches.109focused payload/queue/intake/scope tests, TypeScript/build/whitespace passed. Final full suite962passed/3skipped/15exact unchanged baseline failures,0new failures; three historical snapshot guards narrowly allow only separately verified GHL backend files.
- Final16-file checkpoint scope:4backend sources,4additive schema/migration artifacts,7targeted regression files and tracker. Secure environment file and synthetic delivery artifacts excluded. Checkpoint only; not published.

## GHL intake webhook — configuration-only URL rotation — 2026-11-02
- Replaced only the server-side GHL_INTAKE_WEBHOOK_URL using secure secret input; no endpoint value in source, logs, tracker or browser output. Keragon, JWT and database secret fingerprints unchanged. No application source, UI, intake, payment or payload behavior changed.
- Existing secret validation passed with OPTIONS204 and no event POST. Restarted preview; /intake/ returned200. One authorized signed synthetic is_test:true intake returned201, Keragon204, then new GHL200; exactly one POST to each provider and zero duplicate POSTs after identical submission replay/queue flush. Synthetic evidence remains outside the repository.
- All38 focused payload/integration/queue tests, TypeScript, production build and whitespace checks passed. All711 tracked files and247 browser build files scanned with zero matches for the new private endpoint. Production sources byte-identical to6b722116; tracker-only repository change.
- Save checkpoint only; do not publish. No recovery schedule created or activated; existing deployment-only scheduling limitation remains unchanged.

## Weight Care intake — late patient info and doctor introduction — 2026-11-04
- Authorized /intake/ only: visible entry now treatment interest → measurements, retaining every other health question's existing relative order. Moved labs after final health question. Exact tail: w37 → labs → shipping → optional scale → anything else → Sign your forms → How it works → Patient info → Ready to submit → existing Submit action. All46 potential screens/conditional behavior retained; legacy hidden review/checkout definitions remain intact. Complete question/option/catalog metadata byte-identical to87fcd00d.
- Shipping uses the same existing15-state list and shared answers.state, editable before patient info and prepopulated there. Existing required address/ZIP/autofill/Hotjar suppression retained; one state continues into all patient/address/summary payload fields. Late identity and video checkbox no longer clear health answers, consent/signature readiness or uploads; clinical branch cleanup uses actual visible order. Demo starts at the correct first screen, progress is monotonic, exact demo-only SMS bypass and live attestation/number-change invalidation retained. Added ?video=1 initialization in normal/demo without changing $97 classification, server routing or payment behavior.
- Existing How it works colors/Montserrat/pricing/Steps2–3 retained. Added existing doctor photograph and exact requested Dr. Jumana Al-Deek, DO/review-and-text statement, with existing website credentials Family Physician · Menopause Society Certified Practitioner (MSCP) rather than literal placeholder. Exact approved subtitle and Step1 copy applied; compact responsive teal card only. Final screen heading now Ready to submit. Signing still requires manually entered signer name and drawn ink, no generated signature or invented identity.
- Exact15-fragment wholeHTML inverse and protected builder hash passed. Only production file changed is client/intake/index.html; no backend, canonical forms, medications/prices, private files/PDFs, Keragon/GHL, payments, routes, tracking, thank-you pages, other pages, configuration or dependencies changed. Four current expectation tests and five historical guards narrowly normalized; two new regressions and exact reversible test fixture added.73focused tests passed before final guard integration; final fullsuite977passed/3skipped/15exact unchanged baseline failure names,0new failures. TypeScript/build/inline-JS syntax/whitespace passed; preview /intake/200.
- Provider-blocked full normal375 free/1440video, demo320video and dark768video flows passed order, editable/preserved state, blank/manual signing, late checkbox, contact/phone verification mocked only, ready/97 wording, retained health/address/consent in intercepted envelope, stable retry and correct existing redirects. No real submissions/SMS/charges/bookings/webhooks. Changed late screens have no horizontal overflow. Existing unmodified w33 at320 remains371px wide; independently reproduced exact baseline/current geometry and deliberately left out of scope. Requested mobile/desktop How it works screenshots and complete46-screen order reference reviewed outside repository. Checkpoint only; not published.

## Weight Care intake — final patient-info submission wording — 2026-11-04
- Authorized /intake/ only: exact Almost there: sign to connect with Dr. Al-Deek heading, requested consent-permission subtitle and Sign & continue button. All five canonical forms/acknowledgments, signing UI/data/CSS/name/relation/Eastern date/blank manual pad and existing validation feedback unchanged. Only synthetic signing-screen presentation copy changes.
- Removed separate w39 from visible navigation only; retained its canonical metadata and clinical consent validator. Patient info is now the sole final screen, with exact Last step: where should Dr. Al-Deek text you? heading/subtitle. Existing first/last/DOB/state/email/mobile/verification/optional SMS/terms fields and linked Terms of Service/Privacy Policy unchanged except removal of final punctuation to match wording. Moved same checkoutAck acknowledgement above Submit with exact requested confirmation. Exact free/video Submit & … buttons and after-submit/$97 next-page notes; no shipping-review/price-card duplicate on this final screen. Final-only footer flows below every field instead of overlapping content; same teal/Montserrat/column/field layout retained elsewhere.
- Fresh missing-only list uses unchanged E/ie/ae/email/phone/verification predicates plus required terms, final confirmation and actual signed-envelope readiness; completed/optional SMS fields never listed. Existing valid-DOB/18+ rules, phone-token expiry/live-required/exact initialized-demo skip, duplicate-submit/upload locks, final signing payload guard and transport/receipt/routing unchanged. Explicit existing clinical consent validation and downstream consent/check/time cleanup preserved after hiding w39; return targets now visible w02, never dead hidden screen. Health answers, shipping/state, uploads and manual signature retained through late input/video toggle.
- Only production file changed is client/intake/index.html; canonical question/option/medication/state metadata and be/se/ie/submission transport byte-identical to c7a19865. All backend/PDF/private storage/Keragon/GHL/payment/thank-you/other page/config/dependency sources unchanged. Original15 exact inverse fragments unchanged, current26 approved fragments appended; complete41-fragment inverse restores87fcd00d and current-only inverse restores c7a19865. Existing expectation guards adjusted narrowly;16new regressions. Final fullsuite993passed/3skipped/15exact unchanged baseline failures,0new. TypeScript/build/whitespace/inline syntax and preview200 passed.
- Provider-blocked375/1440 free+video,320demo and768dark complete flows passed exact wording, missing-only list updates, invalid DOB blocking, optional SMS, terms and final-ack gating, verified-phone requirement/expiry blocking, canonical retained state/health/consent/envelope, stable synthetic retry and existing free/video redirects. Final Submit region geometrically follows all fields and new screens fit at tested widths; previously documented unchanged320w33 clinical overflow retained out of scope. Six requested mobile/desktop sign/free/video screenshots reviewed outside repo using synthetic contact data and normal verified states. No real intake/SMS/charge/booking/webhook/provider actions. Checkpoint only; not published.

## Weight Care intake — recommendation cost note and disabled-button guidance — 2026-11-04
- Authorized /intake/ only: exact Dr. Al-Deek medication-cost confirmation text appears under the existing I'm not sure / I would like a recommendation option only while selected. Existing option text/value, all medication cards/images/details/prices and every question/answer option retained unchanged; no shared catalog or business/payment logic edit.
- New small public continue-guidance.js renders one short status above the existing action whenever native-disabled or signing aria-disabled, using unchanged validation rules. Lists only outstanding applicable fields, or a short choose-an-answer instruction; upload/submission locks say please wait rather than inventing missing inputs. Teal outline highlights the precise field/choice group/conditional follow-up and adds/restores scoped ARIA description/invalid status. Messages/highlights clear immediately when ready, or as individual requirements are completed. Feedback stays in document flow while shown to avoid covering fields; the existing layout and enabled-button behavior remain unchanged.
- Covers all visible input types, conditional group fields/string-required pancreatitis details, recognized shipping state/five-digit ZIP, row-specific medication/allergy name+detail, sex/exercise follow-ups, original final missingDetails/optional SMS exclusions, signing name/document/e-sign/manual ink requirements and asynchronous wait states. Optional lab fields/files, scale photo, relation/date/extra fields are never newly required. Signing UI exposes only four requirement-status data attributes (Booleans and canonical missing document IDs), not patient name/answers/signature; original local readiness/validation/signing/canvas logic untouched. Preserve original native-disabled versus clickable signing aria-disabled feedback behavior, numeric zero-inch semantics, phone/live/demo/expiry, duplicate-submit/upload locks and all answer cleanup/routing/payload functions.
- Exact6 HTML fragments and one4-attribute signing inverse; original41 fixture entries unchanged, total47 inverse restores87fcd00d. Current-only inverse restores16e39af2; whole signing source parity verified. New script frozen by reviewed SHA256 regression. Only three production paths: intakeHTML, existing signingUI status attrs, new guidance script. No backend, canonical form data, medication catalog/questions/options/prices, storage/PDF/Keragon/GHL/payment/receipt/thank-you/other-page/config/dependency edits. Six historical scope tests narrowly normalized for these exact source exceptions;84new guidance regressions passed. Final fullsuite1085passed/3skipped/15exact unchanged baseline failure names,0new; TypeScript/build/JS syntax/whitespace passed.
- Provider-blocked all45 visible screens at320/375/768dark/1440 passed fresh disabled messages, exact highlights and cleanup, dynamic follow-ups, optional exclusions and blank/manual signature completion. Six full normal free/video375/1440/demo320/dark768 flows passed original verification mocked only, answer/state/signature retention, stable intercepted retry and existing redirects. Known baseline320w33 health-screen overflow retained out of scope. Requested treatment-selected and two disabled-action examples reviewed on mobile/desktop outside repo; treatment viewport screenshots avoid full-page sticky capture artifacts. No real intake/SMS/charges/bookings/webhooks/provider actions. Checkpoint only; not published.

## Weight Care intake — shipping label copy — 2026-11-04
- Authorized shipping-screen-only wording: heading already Your shipping address, note already exactly This is where medication may ship, so please make sure it's accurate., and State already selectable before patient info from the unchanged15-state list. Changed only the visible Apt/suite/unit label to Apt, suite, unit (optional). Street address/City/State/ZIP code, required marks, optional apartment input, autofill, Hotjar suppression, shared canonical state and ZIP validation retained unchanged. No visible earlier-screen references. Hidden legacy metadata/CSS deliberately untouched because they neither render copy nor lock the current state field.
- Exact one-label inverse restores the entire intakeHTML byte-for-byte to b69c2aa2; no CSS/layout/fields/handlers/validation/questions/options/prices/medications/payment/routing/provider/other-page/config change. Original47 fixture entries preserved, one exact label fragment appended. Five new regressions, one old label expectation and one strict fixture-count assertion updated narrowly. TypeScript/build/inline syntax/whitespace passed; fullsuite1090passed/3skipped/15exact unchanged baseline failure names,0new. Provider-blocked320/375/1440 browser checks passed exact five labels/note/heading, editable same state list, state carry-forward into patient info, valid-address Continue and no overflow. Mobile/desktop screenshots outside repo reviewed. No real submissions/SMS/charges/bookings/webhooks. Checkpoint only; not published.

## Weight Care intake — How it works details CTA and public doctor portrait — 2026-11-04
- Authorized w01 How it works only: both video-checkbox states now Continue to my details; under-button line exactly Just one more step. Heading/subtitle/all3steps/doctor text/pricing/video checkbox/fine print/other-screen buttons and controls remain unchanged. Same current homepage portrait reused, exact1122x1402 WebP96,124bytes copied to non-expiring public CDN storage outside repository, never generated or replaced with another doctor.
- Intro image uses fixed same-origin /assets/dr-jumana-al-deek-portrait.webp and once-only permanent public CDN fallback, no browser manus-storage or temporary signed URL. Added isolated image-only source-allowlisted WebP route (magic/MIME/size checks,8s timeout,cached public GET/HEAD,nosniff,safe503/retry/reset), registered with exactly2 additive lines at existing public-image registration point. No clinical/payment/private-upload/bootstrap logic changed. Per project media restrictions, do not add binary media to public-folder; equivalent public /assets path is served by fixed route backed by permanent public source. No arbitrary URL/key or patient files exposed.
- Rounded12px square: read-only layout observer sizes the desktop image column to doctor-text height, bounds it for available width, and disconnects on exit; <=480px keeps existing68px mobile column and68x68square so text/layout is not forced into an unusable column. This necessary mobile exception is disclosed. Other card/background/type/padding/margins/section layout untouched. Exact7 HTML fragments appended to unchanged prior48; current-only inverse restores0648c6e3 and complete historical inverse remains valid. Exact2 registration inverse restores whole prior scale/public-image source; new approval packet and image handler frozen by SHA256 guards. Canonical metadata, validators, answer handlers, video/phone/signature/submit/storage/payment/provider/routing/other pages unchanged.
- 13parent behavior/route tests and109owned focused scope assertions passed. Final fullsuite1148passed/3skipped/15exact unchanged baseline failures,0new; TypeScript/build/inline syntax/whitespace passed. Provider-blocked baseline/current320/375/768dark/1440 browser comparisons confirmed protected intro markup identical, both exactlabels, decodedimage/roundedsquare, desktoptext-height fit/mobilecap, validdetailsnavigation and retainedvideo/$97wording, once-only publicfallback and nooverflow/errors. Four mobile/desktop free/video screenshots reviewed outside repo. Independent image-only handler extracted from actual production bundle returned GET/HEAD200image/webp with exact original bytes/nosniff/public cache; no patient server/services started.
- LIVE LIMIT: fresh https://www.medmethoddirect.com/assets/dr-jumana-al-deek-portrait.webp still returns200text/html SPAfallback, not an image. New route is verified in preview AND production bundle but cannot appear on the deployed domain without publication. Do not claim live availability. No publishing performed, no real patient submissions/SMS/charges/bookings/webhooks. Checkpoint only; not published.

## Intake thank-you — congratulations copy and timeline — 2026-11-04
- Authorized /intake/thank-you/ only: exact Congratulations, your intake is complete! heading; approved Dr. Al-Deek review/text subtitle, Step1 text-or-call/reply paragraph and closing Dr./Care Team next-steps line. Step1 heading and complete Step2/3 markup unchanged. Exact Dr. Al-Deek $97 Zoom offer and optional/includes7days reassurance; existing Add a Video Visit — $97 button kept byte-identical. All visible and conditional phone labels now (888) 362-7011 with unchanged tel:+18883627011 destinations. Bottom Start over replaced by Back to MedMethod Direct with exact https://www.medmethoddirect.com; separate header/anonymous intake links unchanged.
- Preserve teal colors/fonts/icons/circles/gaps/row alignment/layout. Pure-CSS connector-only fix accounts for centered42px circles in variable-height text rows: outgoing line starts at calc(50% + 21px), spans remaining row plus16pxgap, incoming line on each nonfirst row ends at calc(50% - 21px). First/last ends clean; line runs between, not through, numbered circles. No alignment or size change and no new JS geometry/interaction logic.
- Only2 production files changed: thank-youHTML (10 exact fragments/11occurrences) and video-visit.js (only2 display literals: CARE_PHONE and SMS-opt-out Step1 body); loader version bumped to prevent stale copy. Exact frozen approval-packet inverse restores both complete files to76d1479d; earlier fixtures unchanged. Receipt/parser/phone preference/payment/coupon/PayPal/Apple Pay/recovery/redirect/anonymous gating implementations byte-identical, legacy showComplete phone template not reconnected. No intake/questions/medications/prices/backend/storage/provider/otherpage/config changes. Ten historical tests normalized narrowly, one strict scope helper and12new parent regressions.216affected focused assertions passed; final fullsuite1220passed/3skipped/15exact unchanged baseline(file,name) failures,0new. TypeScript/build/JS syntax/whitespace passed.
- Provider-blocked320/375/768dark/1440, bothSMS states, confirmed exact requested copy; protected Step2/3/icons/buttons and computed colors/fonts/spacing/layout identical; circle42x42/line2px centers and every incoming/outgoing endpoint within0.05px verified; receipt unchanged/nooverflow/errors. Optional checkout still opens with a locally mocked unavailable-provider response and free confirmation remains; direct access without receipt stays gated. Mobile375/desktop1440 screenshots reviewed outside repo. No real submissions/messages/calls/payments/bookings/webhooks/provider actions. Checkpoint only; not published.

## Intake thank-you — text-only Step 1 — 2026-11-04
- Confirmed removal of only "(or call)" from the static and SMS-opt-out Step1 body. Exact sentence: You should receive a text from MedMethod Direct shortly. Please reply to our message so we can stay connected! Only necessary loader cache key additionally refreshed. Whole-file inverse of these three fragments restores both production files to7e5675fb; no other text/styles/icons/timeline/Steps2–3/phone/prices/buttons/links/receipt/payment/provider/other-page changes.
- Existing frozen inverse fixture extended by exactly3fragments; prior entries unchanged. Current wording/cache expectations updated; strict negative-count tests target visible tokens through the appended inverse chain. Fullsuite1220passed/3skipped/15exact same baseline failures,0new; TypeScript/build/JS syntax/whitespace passed. Eight provider-blocked320/375/768dark/1440/bothSMS browser checks verified exact text, unchanged protected DOM/styles/steps/buttons/receipt/timeline endpoints/nooverflow/errors and original checkout/direct-access gating. No real submission/message/call/payment/provider actions. Checkpoint only; not published.

## Weight Care intake — medically approved shipping wording — 2026-11-04
- Confirmed screenshot wording only: displayed heading exactly If you’re medically approved, where would you like your meds shipped?; existing teal note exactly Only used if Dr. Al-Deek prescribes medication for you. Nothing ships — and nothing is charged — until you’ve approved your plan first. Field label Apt, suite, unit removes only the optional word; apartment remains optional and the other four labels/required indicators stay unchanged. Added Choose your state here. We’ll use it on your identity form. below fields using existing full-width helper styling.
- Only production file changed is client/intake/index.html: four display-only fragments. Shipping question wrapper overrides displayed heading only, leaving canonical question/option metadata and summaries untouched. All CSS/colors/fonts/layout/inputs/values/state-list/editability/autofill/ZIP-validation/Hotjar/answer-handlers/screen order/medications/prices/signing/uploads/phone verification/payment/submission/providers/thank-you/other pages unchanged. Exact four-fragment whole-source inverse restores1476a622. Previous55 inverse fixture entries unchanged; exactly4 appended and frozen; original intro/photo packet unchanged. Seven existing regression files narrowly updated, five new strict wording/field/source tests;200affected focused assertions passed. Fullsuite1260passed/3skipped/15exact unchanged baseline failures,0new; TypeScript/build/whitespace passed.
- Provider-blocked320/375/768dark/1440 browser checks passed exact heading/note/labels/helper, original15-state list enabled, optional apartment accepted, shared selected state carried into final patient info, original Continue readiness, nooverflow/runtime errors/provider posts. Mobile/desktop screenshots reviewed outside repository; complete heading/note/helper fit with existing teal styling. No real intake/SMS/calls/charges/bookings/webhooks/provider actions. Checkpoint only; not published.

## Weight Care intake — signing connection heading/subtitle — 2026-11-04
- Confirmed reference wording only: heading Almost there — then you can text with Dr. Al-Deek; subtitle Telehealth law requires your consent before a doctor can discuss treatment with you. Signing gives Dr. Al-Deek permission to review your assessment and text with you — then your free visit starts. No other displayed copy changes.
- Exactly two strings in client/intake/index.html; complete two-string inverse restores0c5f2ca4 byte-for-byte. All CSS/teal colors/fonts/layout/question metadata/forms/acknowledgments/prechecked checkbox behavior/manual blank signature/name/relation/Eastern date/Sign & continue/validation/answer handlers/fields/order/state/medications/prices/phone/upload/PDF/payment/submission/providers/thank-you/other pages/config unchanged. Previous59 exact inverse entries retained,2 frozen entries appended; historic shipping4 and original photo packet unchanged. Seven existing tests narrowly updated, five new strict copy/source tests.91focused assertions passed; fullsuite1260passed/3skipped/15exact unchanged baseline file/name failures,0new. TypeScript/build/whitespace passed.
- Provider-blocked320demo/375normal/768dark/1440normal checks passed exact text/complete fit,6prechecked but untickable checkboxes, blank manual-only pad, read-only date, invalid attempt staying on signing screen, manual name+ink enabling original Sign & continue and advancing to same How it works screen. Nooverflow/runtime errors/provider posts. Mobile/desktop screenshots reviewed outside repository. No real patient submission/SMS/calls/charges/bookings/webhooks/provider actions. Checkpoint only; not published.

## Weight Care intake — two GLP-1 screens — 2026-11-05
- Authorized /intake/ only: Your GLP-1 history at originalw16 anchor contains w16 → conditionalw17/w32 → w18 → conditionalw19/w20/w21/w22. Your GLP-1 preferences at originalw34 anchor containsw34/w35/w36/w37. All12 canonical question records, wording/options/help/required flags/IDs/section metadata remain byte-identical. OriginalQe/Me/Ne/N controls and per-questionse validators reused; w34 remains array andw36none remains scalar. Note: w32 was originally unconditional in canonicalmetadata; user explicitly requested it as a past-use-Yes follow-up, so presentation follows that requested condition without modifying canonical provider schema or visibility map. Hidden branches clear only their answer keys; same-group siblings are protected from legacy per-screen cleanup, while later groups/consent still follow existing downstream invalidation.
- Removed only separate member navigation steps, not canonical saved question definitions. Additive group validation and field-key enumeration make real Continue guard check every required visible original question. Missing-only Almost there - please answer: list links/focuses exact question; native disabled Continue stays disabled, group-only hit area scrolls/focuses first missing question on tap. Teal single-column spacing/large native tap targets and full-width normal-flow footer; original outside-group DOM/CSS retained. Newly revealed mobile follow-ups gently scroll, honoring reduced motion; ordinary group navigation does not count as a follow-up reveal. Hotjar suppression scoped to grouped answers.
- Actual counts verified against original443868b1 browser: maximum45→35, minimum35→30, fresh unanswered36→31; canonicalmetadata49records unchanged. Same fixed synthetic answers/submission IDs/timestamps produce deep-equal fullbe payload, originalreviewj rows/order, texthe andHTMLge summaries. No group IDs/nested field names introduced; Keragon/Cerbo-facing keys remainw16-w22,w32,w34-w37. Existing medication/prices/shipping/uploads/phone verification/manual signing/How it works/video97/checkout/submission/thank-you/backend/provider/config/dependency behavior unchanged.
- Only2 production paths: intakeHTML and new small publicglp1-screens.js. Frozen13-fragment exact wholeHTML inverse restores443868b1; newasset hash frozen, all previous61-fragment/history/photo/thank-you fixtures unchanged.15existing regression files strictly normalized through exact new inverse,2new group/scope test files. Finalfullsuite1356passed/3skipped/15exactunchanged baselinefile/name failures,0new; TypeScript/build/JSsyntax/whitespace passed. Negative historical source-count tests still reject edits at the exact earliest applicable frozen wrapper or original-fragment stage.
- Provider-blocked375/1440/320/768dark checked exact question order/labels, sequential live answering, sibling retention, parentYes→No hidden clear, required gating, disabled-Continue tap and missing-link focus, native help/multi-select, nooverflow/errors/posts. Normal-motion375 separately verified smooth reveal calls. Complete375free and1440video flows preserved all GLP1 answers through shipping/manual signing/late details, mocked-only SMS, stable intercepted replay and original redirects. Four requested mobile screenshots reviewed outside repo: historyhidden/shown; preferenceshelpclosed/open (preferences has no conditional follow-ups). No real clinical submission/SMS/call/charge/booking/webhook/provider action. Checkpoint only; not published.

## Weight Care intake — labeled personal progress bar — 2026-11-05
- Authorized /intake/ presentation only: replaces old unlabeled track with a6px teal bar directly below header.15px high-contrast Getting started / Health history / Your goals / Final steps labels; from75percent visual Almost there · [percent]%, last2personal screens Last step!;14px exact first-question About 5-10 minutes and75+ About 1 minute left. LateHow it works is not welcome and retains progress/Last step. Genuine welcome and inline confirmation hide the bar; thank-you pages untouched. Final100means final patient-info screen reached, not submitted.
- New standalone component consumes only screen/screen-list/history/completion flag. Counts current actual30–35screen personal navigation path, not canonical49definitions or GLPchild questions. Session-only occurrence ledger holds unrounded earned progress steady while the current screen’s answers change; on Continue allocates remaining progress over the latest visible personal path, preventing dynamic-condition backward jumps/stalls. Back restores exact prior-screen percent. Original de helper, MmdIntakeFlowScreens, all question/option/validation/answer/GLP/cleanup/navigation/phone/signing/upload/medication/pricing/payment/provider/payload/receipt logic byte-identical. No progress data or answers persisted; no new patient/provider calls.
- Screen-reader named role=progressbar with0/100/numeric-now/useful phase+percent value text and polite visible label. Left-origin transform animation240ms, disabled for reduced motion; dark palette retained. Exactly4 frozen HTML presentation hooks plus new publicprogress.js, complete inverse restoresbcd801c8. All7previousfixtures andGLP13/61/history/photo/thankyou packets unchanged;10existing historical tests normalized latest-first,2new progress/scope regressions.15new direct assertions include actual32conditional branch combinations, same-screen freeze, strict forward movement, exact Back, optional screen counting, last2/time/ARIA/welcome, and full original function/metadata parity. Fullsuite1455passed/3skipped/15exactunchanged baseline failure(file,name)keys/0new; TypeScript/build/JSsyntax/whitespace passed.
- Provider-blocked375/1440/320/768dark traversals passed every screen’s increasing percent, labels/hints/header placement/14px+text/ARIA, Back and conditional skip without answer-time progress drop. Complete375free/1440video flows preserved answers/state/manual signature/mockSMS/stable intercepted replay/existing redirects. Separate genuine35screen projection captured exact80percent and confirmed inline receipt hides progress. Requested mobile start/halfway/80/last screenshots reviewed outside repo. No real intake/SMS/calls/charges/bookings/webhooks/provider action. Checkpoint only; not published.

## Weight Care intake — shipping Skip for now — 2026-11-05
- Confirmed shipping-screen-only outlined Skip for now beside existing Continue, using the current teal/light/dark palette, rounded styling and48px+tap targets. Shipping-scoped layout override keeps both buttons together even with missing-only guidance; existing heading/note/fields/labels/required indicators/state list/autofill/Hotjar/normal Continue validation remain unchanged. Skip works with empty or partial address, respects submission/upload busy guards and moves to the same optional scale screen.
- Private memory-only _shippingSkipped flag preserves entered values, chosen state, clinical answers, notes and upload references. Skip invalidates signing readiness and only consent/decline/time keys; no clinical history/notes erased. Back alone retains deliberate deferral, editing shipping fields or successful normal Continue removes the flag. Selecting required State on late Patient info retains deferral. Final identity/DOB/state/email/phone/verification/terms/clinical acknowledgment/manual signing remain mandatory and unchanged.
- Skipped payload blanks exactly patient.address_line1/address_line2/city/zip, retaining patient.state/state_name and every existing key; exports only strict Boolean answers.w.wAddressSkipped:true, never the private flag or partial retained shipping input. Review/text/HTML summaries say Skipped for now, not a misleading state-only/partial address. Normal client payload/summary remains identical. Server keeps original complete-address schema/limits/defaults and adds an all-empty-address alternative plus explicit Boolean gate: true accepts only all4empty address fields; absent/false retains original full-address validation; nonboolean or contradictory skipped+address rejects. No provider transport, payment, file storage or other-page change.
- Only2 production files: intakeHTML10exact fragments and intakeSubmissionContract4exact fragments; frozen14-fragment full inverse restores5fcf1b75. All8prior fixtures/progress/GLP/signing assets unchanged.14existing test files strictly normalized,2new skip/scope tests;27new behavior assertions and39focused shipping assertions passed. Clean broaderfocus796pass/1skip; fullsuite1560pass/3skip/15exact unchanged baseline(file,name)failures,0new/0removed and no original status changes. TypeScript/build/inline syntax/whitespace/preview200 passed.
- Provider-blocked320/375/768dark/1440 verified empty Skip, signing invalidation, notes/state retention, Back/edit reset, normal complete-address Continue and fit. Full375free/1440video verified State required when skipped empty, same15state list, original manual signing/mock-only SMS/video97/redirects, stable intercepted retry; actual server validateIntakeDraft applied in memory to both captured envelopes. Mobile/desktop button screenshots reviewed outside repo. No real patient submissions/SMS/calls/charges/bookings/webhooks/provider actions. Checkpoint only; not published.

## Weight Care intake — truthful final-screen progress label — 2026-11-05
- Corrected the earlier last-two-screen label rule: How it works now uses the existing Almost there · [percent]% encouragement; Last step! appears only on the final Patient info screen. Screen-reader last-step announcement follows the same corrected rule. Existing percent calculation, conditional counting, Back restoration, timing hints, colors/fonts/layout/animation and all questions/fields/state/shipping Skip/signing/phone/payment/submission/provider behavior unchanged.
- Exactly one comparison in public progress.js plus its script-cache query in intakeHTML. Frozen two-fragment whole-file inverse restores24838ad1; all nine prior fixture files retained byte-identically.25existing test files normalized narrowly,2new scope/behavior tests.9new focused assertions and259broader focused assertions passed. Fullsuite1686passed/3skipped/15exact unchanged baseline(file,name)failures,0new/0removed; original status/multiplicity retained after one intentional test-title rename. TypeScript/build/script syntax/whitespace passed.
- Provider-blocked375/1440 dark-mode baseline/after comparisons verified How it works Almost there ·97%, final Patient info Last step!/100%, correct screen-reader announcement, unchanged computed teal styles and numeric progress, exact Back restoration and same Continue to my details action. Screenshots reviewed outside repository. No real patient/SMS/call/payment/booking/webhook/provider actions. Checkpoint only; not published.

## Hormone Symptom Quiz — exact supplied standalone HTML — 2026-11-05
- Added /hormone-symptom-quiz and its trailing-slash equivalent using the supplied80,314byte HTML unchanged, SHA256db2679e2347857f1e282234f6324a12b4536a409ff4c65d83884a475ba7af845. Original Lora/Karla fonts, light/dark colors, every style/word/question/option/conditional/score/report/contact-validation/download/retake/CTA destination preserved. Raw public HTML is copied verbatim to the build, avoiding runtime/debug/React/tracking injection. Explicit GET/HEAD-compatible sendFile runs before crawler/Vite fallback; added matching standalone route-list redirect and quiz-only notification suppression. No links added elsewhere, no nav/footer/global styles/meta/intake/payment/provider/API/database/secrets/configuration change.
- Only2existingproduction files: App.tsx3exactadditions and server bootstrap1exact8lineblock;1newpublicHTML. Four-fragment frozen whole-file inverse restores48d614b7; all10prior fixtures byte-identical. Original Vite config, every existing page and source outside the exact integration hooks unchanged.30existing tests narrowly normalized with frozen asset hash checks;2new test files and1new frozen fixture.12newfocused assertions/315broaderfocused passed. Fullsuite1883passed3skipped15exactunchangedbaseline(file,name)failures0new0removed; every original assertion status/multiplicity retained. TypeScript/build/whitespace and original script syntax passed.
- Provider-blocked320/375light,768dark,1440 verified byte-exact original HTML, identical intro computed text/fonts/colors/geometry, no overflow/errors, multi-select exclusivity, automatic advancement, Back, conditional follow-up shown/hidden, contact missing-only validation, all5domains/5drivers, report download and reset. Production-bundle isolated handler development/production GET/HEAD/trailing slash/query/bot checks returned exact original bytes; unrelated paths fall through unchanged. Homepage/intake/Masterclass/V2 health200 retained. Reviewed mobile/desktop screenshots outside repo. No real submissions/contact transfers/calls/payments/bookings/provider actions. As explicitly confirmed, supplied implementation is local browser memory only, not Cerbo/GHL delivery or server persistence; original privacy claims/booking homepage destination retained, not independently certified or rewritten. Checkpoint only; not published.

## Hormone Symptom Quiz — query-only demo prefill — 2026-11-05
- Exact user-confirmed query ?prefill=demo activates sample answers for every question (including conditional unusual-symptom follow-up) and shows original Continue button on both single/multi questions. Demo answers remain editable; selections and keyboard shortcuts do not auto-advance, Back preserves edits; Continue advances one screen only. Multi/conditional validation retained when demo selections are cleared/changed. Retake resets and restores sample answers only. All contact fields remain blank; no automatic contact submission/report/API/provider handoff. Earlier typo ?prfill=demo and all other values leave normal mode untouched.
- One production file only:4exactJavaScript edits inside public quizHTML; complete inverse restoresa827f914. All styles/markup/fonts/colors/wording/questionbank/scoring/report/booking/download/contact form and every other site file/route unchanged. Source/build HTML byte-identical. Added2scope/behavior tests and1frozenfixture; only2existingquiztests narrowly normalized, original frozen hashes/11priorfixtures/baselines preserved.11newfocused assertions pass; full2032passed3skipped15exactunchangedbaseline(file,name)failures0new0removed; every original assertion status/multiplicity preserved. TypeScript/build/whitespace pass.
- Provider-blocked320/375light768dark1440 demo flow walks all32actualquestions using Continue only, validates edits/Back/keyboard/conditional removal/reveal/required follow-up, blank contact gate and retake reseeding. Same4width original-mode before/after computed-style/full-flow parity verified unchanged empty defaults, single-tap automatic progression, conditional screens, validation, report, download and reset. No overflow/runtime errors/real contact transfers/SMS/calls/payments/bookings/webhooks/provider actions. Checkpoint only; not published.

## Hormone Symptom Quiz — discovery call destination only — 2026-11-05
- Changed only report's Book my discovery call href to https://medmethoddirect.com/care-team-booking. Same button text/style, target=_blank/rel=noopener and all remaining quizHTML bytes unchanged; exact one-anchor inverse restores23e7d9b7. No change to quiz/questions/scoring/report text/CTA copy/download wording/demo-prefill/contact form/other site pages or routes. No answers/contact/score/query parameters appended to booking link.
- Oneproductionline1href;2existingtests4added1removedlines narrowly normalized plus1newexactscope/linktest andtracker, all12priorfixtures unchanged.3newfocusedpass; full2179passed3skipped15exactunchangedbaseline(file,name)failures0new0removed/originalstatusmultiplicityretained. TypeScript/build/source-builtHTMLbyteparity/whitespacepassed.
- Provider-blocked375/1440dark normal/demo report verified exact renderedhref, identical reportHTML after one-href inverse and unchanged computed button fonts/colors/dimensions/newtab. Click opened exact new destination in intercepted popup with no quizdata; actual external booking request not sent. No realpatient/contact transfers/SMS/calls/payments/bookings/webhooks/provideractions. Checkpoint only; not published.

## Hormone Symptom Quiz — instant score intro wording only — 2026-11-05
- Exact intro line now: 30 questions · about 5 minutes · instant score. Detailed report. Replaced only a few quick details at the end with instant score; same intro-meta paragraph/styles. One-phrase fullHTML inverse restores8992dce2; allCSS/fonts/colors/layout/markup/questions/options/quiz logic/report/contact gate/demo-prefill/discovery-call link/download and every other site file unchanged.
- Oneproductionline, oneexistingtest2addedlines for strict inverse, one new3assertion scope test andtracker. All12previousfixtures/hashes unchanged.3newfocusedpass; full2329passed3skipped15exactunchangedbaseline(file,name)failures0new0removed/everyoriginalstatusmultiplicityretained. TypeScript/build/source-builtHTMLparity/whitespacepassed.
- Provider-blocked320/375light768dark1440 verified exact visible intro wording, identical computed typography/colors/spacing and remaining introDOM after onephrase inverse, nooverflow/errors, unchanged normal/demo start and Continue behavior. No patient/contact transfers/SMS/calls/charges/bookings/webhooks/provideractions. Checkpoint only; not published.

## Hormone Symptom Quiz — capitalized intro and consistent separators — 2026-11-05
- Exact user-confirmed visible line: 30 questions · About 5 minutes · Instant score · Detailed report. Only one intro-meta text replacement: sentence-case phrases, middle-dot separators, no ending period. FullHTML inverse restores999e236d; allstyles/fonts/colors/layout/markup/questions/answers/normaldemo flow/scoring/report/contact gate/discovery-call booking/download/otherpages unchanged.
- Oneproductionline; onepriorinstant-scoretest strictly inverse-normalized with original tokens/baseline and negative error-stage checks retained; one new3assertion scope test andtracker. All12previousfixtures/hashbaselines unchanged.3focusednewtests passed; full2482passed3skipped15exactunchangedbaseline failures0new0removed/originalstatusmultiplicityretained. TypeScript/build/source-builtHTMLparity/whitespacepassed.
- Provider-blocked320/375light768dark1440 preview verified exactcapitalization/separators, unchangedcomputedtypography/colors/spacing/restofintroDOM aftersingleline inverse, nooverflow/errors andunchanged normal/demostart/Continue. No realpatient/contact transfers/SMS/calls/charges/bookings/webhooks/provideractions. Update checkpoint saved automatically; not published.

## V2 hero — right-for-you question headline only — 2026-11-05
- Exact confirmed headline on /weight-loss-menopauseV2: Is medical weight loss or hormone therapy right for you? / Find out free. Same H1/two hero-headline-line spans and emphasized hero-free/em closing line; only headline content replaced, old ampersand/forced line break removed with obsolete wording. Existing Montserrat/900 sizing, black main text, pink-purple emphasis/underline, every CSS byte, hero support copy/phone/CTA labels/prices/links and all other sections/pages/intake/quiz/providers unchanged. Exact one-H1 inverse restores entire page toeb2ccf4b.
- Oneproductionline, one new3assertion exactscope test,36existinghistoricaltestfiles narrowly normalized through the strict one-H1 inverse, tracker only. All12priorfixtures/hashbaselines/negativeguards retained; test-edit reversal integrity passed.3newfocusedpassed; full2647passed3skipped15samebaselinefailures, original2482pass3skip15fail fullfile/name/statusmultiplicity and failure summaries identical,0new0removed;13rawstacklocations differ only from testimports. TypeScript/build/whitespace passed.
- Provider-blocked before/after320/375/430/768/1024/1440/1920 verified exactcopy, unchangedcomputedfont/size/weight/colors/spacing and all remainingheroDOM/links/sectionorder/visitprices, nooverflow/clipping/overlap/errors. Auto-centered closingline inline margins naturally follow its shorter text; CSS and verticalmargins unchanged. Mobile/desktop screenshots reviewed outsideproject. No realpatient/contact transfers/submissions/SMS/calls/payments/bookings/webhooks/provideractions. Save automatically as checkpoint only; not published.

## V2 hero — free assessment button wording only — 2026-11-05
- Exact confirmed hero button: Start your free assessment → / Takes 5–10 min. No payment phrase or separator added. Only the existing hero-cta-label and hero-cta-timing text changed in the same anchor/spans; href remains https://intake.medmethoddirect.com/. Headline, supporting copy, phone, header and every other button/section/page unchanged. All CSS/fonts/gradient/colors/padding/radius/tap behavior preserved; native responsive text wrapping accommodates the longer label without any style change. Full single-CTA inverse restoresfc90ab2a.
- Fourfilesonly: oneproductionCTAline, one new3assertion exactscope guard, two-line import/strictCTAinverse in the prior H1 guard, tracker. Previousfixtures/hashes/baselines/negativeguards retained.3newfocused plus9combinedfocused passed; full2815passed3skipped15exactunchangedbaselinefailures, everyoriginal2647pass3skip15fail identity/status/multiplicity and completefailurestacks identical,0new0removed. TypeScript/build/whitespace passed.
- Provider-blocked320/375/430/768/1024/1440/1920 verified exacttext/link, complete text/arrow fit, unchanged computed typography/colors/spacing/restheroDOM/headline/otherlinks/sectionorder/prices, nooverflow/clipping/errors. Mobile/desktop screenshots reviewed outsideproject. No realpatient/contact transfers/submissions/SMS/calls/payments/bookings/webhooks/provideractions. Save automatically as checkpoint only; not published.

## V2 hero — lighter button padding and shadow only — 2026-11-05
- User confirmed vertical-padding/shadow adjustment only. Appended one tightly scoped hero-actions .btn CSS block: padding-top/bottom12px (was18px), min-height80px instead of the prior110px/86px floors so reduced padding is effective; normal shadow0 7px16px rgba(181,34,132,.10), hover0 10px22px rgba(181,34,132,.14). Horizontalpadding/fullwidth/fonts/text/gradient/colors/radius/gap/arrow/focus/transform/transition/link untouched. Entire TSX, previousCSSprefix, all other sections/buttons/pages/providers byte-identical; exactterminalblock inverse restores8c161014. No membership or pricing changes in this checkpoint.
- New3assertion exactstyleguard plus narrowly inverse-normalized historical read/scope assertions; priorfixtures/hashes/baselines/negativeguards retained.3newfocused passed; full2986passed3skipped15samebaselinefailures; comparatorpassed exactoriginal2815pass3skip15failidentity/status/multiplicity/fullfailuremessages retained,0new0removed. TypeScript/build/whitespace passed.
- Provider-blocked before/after320/375/430/768/1024/1440/1920 verified shorterphysicalbutton at every width, samewidth/computedfonts/colors/restDOM/headline/alllinks/otherbuttons, exactnewpadding/normal+hovershadows, retainedkeyboardfocus/tapheight/fulltext+arrowfit, nooverflow/clipping/errors. Originalshadowtransition allowedtofinish beforecomparison. Mobile/desktop screenshots reviewed outsideproject. No realpatient/contact transfers/submissions/SMS/calls/payments/bookings/webhooks/provideractions. Saveautomatically as checkpointonly; notpublished.

## V2 pricing — optional $300 annual membership — 2026-11-05
- Confirmed ONLY How it works/pricing offer. Existing left-side Your doctor/One text away/5–10minute intro and all3steps retained exactly. Right pricing retains existing lavender/Montserrat/pink-purple card design: Start free. Then choose how you keep going.; firsttextvisitFREE with doctor assessment review+7daysfollowup. PayAsYouGo $29text/refill visits,7daysmessaging/$97video/nomembershiprequired. Optional MedMethodMembership $300/year, one annualupfrontpayment, unlimitedtext visits, allrefillvisitsincluded/no pervisitfee, $49membervideo ratherthan$97, doseadjustment/sideeffectquestionsincluded, weightloss/hormones/menopauseoneplan. Explicitmedicationcostextra; freeassessmentCTAretainsoriginalintakehref; planchoiceafterfreevisit/nomembershiprequiredpayg. ConflictingblanketNoMembershiplinequalifiedoptional; clinicalfollowupfineprintqualifiedpayg.
- Display/content only: NOmembershippayment, entitlement/planselector/checkout or $49 discount implementation added; currentFAQ, $97video intake/payment flow, shared medication prices, hero/currentrefinedCTA, header/mobilebar, metadata, sectionorder, doctorsbio and allothersections/pages/server/config unchanged. Only2productionpaths: one entire pricing-offer block inV2TSX plus one appended Howitworks-scoped CSS block with responsive2column optioncards/stackedmobile. Frozen2fragmentpacket inverse restoresefd9c628 wholeTSX/CSS; oldCSSprefix/allpriorfixturesunchanged. No newassets/dependencies/providers.
- 7newfocused exactcontent/annualterms/CTA/scope/negativeguard assertions passed.35historicaltestfiles narrowly inverse-normalized latestfirst with hash/negativeguards/linecounts/baselines retained; full3399passed3skipped15exactunchangedbaselinefailures. Original2986pass3skip15fail identity/status/multiplicity and fullfailuretext/stacks identical,0new0removed;413additional imported registrations of7newdistinctchecks. TypeScript/build/whitespacepassed.
- Providerblocked320/375/430/768/1024/1440/1920 verified allterms,2planlabels, annualupfront/extra-medication clarity, fit/nohorizontaloverflow, originalfont/palette, unchangednonpricingDOM/computedstyles/steps/hero/FAQ/medicationcatalog/links/sectionorder. ExistingintakeCTA navigation intercepted exactdestination; keyboardfocus/min44pxtap passed; no signup/billingcontrols or providercalls. Desktop/mobile fullsection captures reviewed outsideproject; fixed/stickychrome hidden only transiently for unobstructed QA capture, no sourcebehaviorchange. No realpatients/contacttransfers/SMS/calls/submissions/charges/bookings/webhooks. Automatically savecheckpointonly; NOTPUBLISHED.

## V2 pricing — compact card and membership benefits dropdown — 2026-11-05
- Confirmed minimalist replacement of only the large pricing-option cards. Restored original single lavender/Montserrat compact card, Simple pricing heading and four visible rows: First text visit FREE/includes7daysfollowup; Additional text visits29each/payasyougo; Videovisit97/Members49; Optionalmembership300/year/oneannualupfrontpayment. Native details/summary See membership benefits CLOSEDbydefault reveals4confirmed items: unlimitedtext visits, allrefillsincluded/nopervisitfee, doseadjustment/sideeffectquestions, weightloss/hormones/menopauseoneplan. Onechevron/no inheritedFAQplusminus; touch48px/keyboardnative/focus/reducedmotion retained. Medicationextra visible; originalfreeassessmentCTA/intakelink/planchoiceafterfreevisit/qualifiedpaygscope unchanged.
- Only2productionfiles: exact priceoffer replacement and oldmembership-onlyCSS-tail replacement with17linecompactdisclosureblock. Complete frozen2fragment inverse restoresd4df92f1; oldCSSprefix/everyoldfixtureunchanged. No hero/steps/fonts/colors/FAQ/medicationcatalog/prices/otherpages/intake/checkout/payments/server/config/provider changes. No membership billing or49checkout implementation.35oldtestfiles latestfirst inverse-normalized with oldtitles/counts/hashes/negatives retained; tracked-only signing guard additionally recognizes exact priorapprovedmembershipfixture only through its existing frozeninverse (oldfixtureSHA8b2e… unchanged), no broadskip.6newdistinctparentchecks passed; final3759pass3skip15exactknownbaselinefails;original3399pass3skip15fail file/fullname/status/multiplicity/fullfailuremessagesstacks identical0new0removed;360newimportregistrations. TypeScript/build/whitespacepassed.
- Providerblocked320/375/430/768/1024/1440/1920: defaultclosed/benefitshidden;all4prices/annualupfront/member49alwaysvisible;exactoutsidepricingDOM/styles/hero/steps/FAQ/meds/links;smallerheightthanoldcards/sameoriginalcardgradientfont;nooverflow;Enter/Space/touchopenclose/onechevron/focus44px+/sameCTAintercepted. Closed/open375/1440capturesreviewedoutsideproject;chrome suppressed only for QA images, notsource. No realpatient/contacttransfer/submission/SMS/call/charge/booking/webhook/provideractions. Automaticallycheckpointonly; NOTPUBLISHED.

## V2 doctor bio — existing homepage MSCP badge — 2026-11-05
- Confirmed V2 only: added one homepage MSCP badge row immediately below existing credential pills and above Focus Areas, with exact Certified menopause expertise. / Dr. Al-Deek is a Menopause Society Certified Practitioner. Same existing lavender2026WebP and permanent public fallback;72pxmobile/80pxdesktop/object-contain/reserved size/lazyasync/once-onlyfallback. ExistingMontserrat/purplegraypalette; margin20px, no new claims/CTA or image edits.
- ONLYproductionchange:26lineaddition in WeightLossMenopauseV2DoctorBio.tsx. Full exact-row inverse restores334ce2ea. Existingheading/portrait/alts/pills/training/story/accordion/intro/proof/section styles and everyotherpage/hero/pricing/FAQ/medicationcatalog/intake/checkout/server/config/oldfixture unchanged.39existinghistoricaltests narrowly latest-firstinverse-normalized, sixnewexactcopy/placement/scope/asset/tamperchecks. Full4125pass3skip15exactknownbaselinefailures;original3759pass3skip15fail file/fullName/status/multiplicity/fullfailedstacks identical0new0removed;366newimportregistrations. TypeScript/build/whitespacepassed.
- Providerblocked320/375/430/768/1024/1440/1920 verifiedexactrow/copy/placement,decoded72/80pximage, nooverflow/clippedtext, entireoutside-rowDOM/styles/linksunchanged. Forcedprimary503verifiedsamepermanentpublicfallbackloads once.375/1440bio screenshotsreviewedoutsideproject. No realpatient/contacttransfer/SMS/call/submission/payment/booking/webhook/provideractions. Automaticcheckpointonly;NOTPUBLISHED.

## V2 How it works — four simple process steps — 2026-11-05
- Confirmed replacement of only the existing3-step list with4steps in the same numbered timeline: Take the free assessment / Text with your doctor / Start your treatment / Keep going your way. Exact approved descriptions, FREE notes on first2, Medication priced separately, Membership $300/year; quick quiz link to existing/hormone-symptom-quiz. Retained existingheading/lead/Montserrat/pink-purplecircle-and-connector styling. Newnote typography14px/purple700; no largecards or newCSS.
- ONLYproductionchange: oneOLblock in WeightLossMenopauseV2.tsx; complete exactinverse restores697a8fc7. Compactpricingcard/defaultclosedmembershipdropdown/prices/CTA/currenthero/MSCPbio/FAQ/medicationcatalog/intake/checkout/otherpages/server/config/oldfixtures unchanged. No membershipbilling or49checkoutimplementation. Two existing historical tests normalize this exact block latest-first;6new exactcontent/conditionalprescribing/quizlink/scope/tamperchecks. Full4497pass3skip15sameknownfailures;original4125pass3skip15fail194historicalfiles fullName/status/multiplicity/fullfailuremessagesstacks exact0new0removed;372newimportregistrations. TypeScript/build/whitespacepassed.
- Providerblocked320/375/430/768/1024/1440/1920 verified exact4steps/descriptions/notes/ordering, samefontstyles and entireoutside-timelineDOM/styles/links/pricing/badge, nooverflow/clipping, originalEnter/Spacepricingdropdown, quizlinkkeyboardfocus and interceptedexactdestination. Existingquizendpoint200. Mobile/desktop screenshotsreviewedoutsideproject. No realpatient/contacttransfer/submission/SMS/call/payment/booking/webhook/provideraction. Automaticcheckpointonly;NOTPUBLISHED.

## V2 process/pricing — two confirmed removals — 2026-11-05
- Removed only Step1’s Or start with our quick quiz. sentence/link; description exactly A 5–10 minute intake about your health and goals. Removed only visible Simple pricing heading from lavender card. Replaced its now-dangling aria-labelledby with nonvisual aria-label Visit pricing; no added visible wording or spacing/style edits. Fourstep titles/descriptions/notes, FREE lines, card/rates/membership dropdown/CTA and all other page content unchanged.
- Onlyproductionpath WeightLossMenopauseV2.tsx; exact2fragment full inverse restoresb86933b5. One historical fourstep test normalizes only these frozen replacements latest-first;4newdirect scope/wording/naming/tamper checks. Full4749pass3skip15sameknownfailures;original4497pass3skip15fail195historicalfiles fullName/status/multiplicity/fullfailuremessagesstacks exact0new0removed;252newimportregistrations. Oldfixtures/styles/bio/quizpage/FAQ/intake/payments/server/config unchanged. TypeScript/build/whitespacepassed.
- Providerblocked320/375/768/1440 verified both removals/exactshortdescription/noquizlink, wholeoutsidechangeDOM/styles/pricerows/badge/links parity, originalnativeEnter/Spacedisclosure, nooverflow/clipping/errors/providerposts. Mobile/desktop screenshotsreviewedoutsideproject. No realpatient/contacttransfer/submission/SMS/call/payment/booking/webhook/provideractions. Automaticcheckpointonly;NOTPUBLISHED.

## V2 mobile bar — single two-line free assessment CTA — 2026-11-05
- Confirmed V2-only mobile bar now one full-width native intake link: Start my free assessment → / Takes 5–10 min. Replaces only TextVisit/VideoVisit/CallNow controls; same hero intake URL, original active pink/purple gradient, Montserrat, rounded white/border shell/max440px/shadow/safearea positioning.68pxmin tap/16–18pxbold label/14pxtiming/visiblefocus/press/reducedmotion retained. Arrowdecorative. No new video/payment/phone CTA in this bar; other controls unchanged.
- Onlyproductionfile WeightLossMenopauseV2MobileBar.tsx: remove unusedLucideimport andexactnavreplacement. Everyvisibility/resume/ref/focususeEffect andVideoVisitCheckout mount byte-identical; pendingpaymentrecovery still supported. Starts hidden until heroCTA passes actualheader;desktophidden/same112pxclearance. Frozen2fragment fullcomponentinverse restoresdead8b7b;mainV2TSX/CSS/bio/Masterclass/quiz/intake/checkout/oldfixtures/config untouched.28oldtests latest-firstinverse/full-fileequalitygate-normalized;5newdistinctchecks. Full5074pass3skip15exactknownbaselinefails;original4749pass3skip15fail file/fullName/status/multiplicity/fullfailedstacks exact0new0removed;325newimportregistrations. TypeScript/build/whitespacepassed.
- Providerblocked320/375/430/700/768/1440:singlelink/twoexactlines, sameheroURL, scrollingreveals/returntop hides,desktophidden,68px+tap/14pxtiming/colors/focus/nooverflow/clippedtext,originalfooterlegalclearance. Resize375→900→375hide/restore; keyboardEnter exactintakedestination intercepted. OtherDOMparity excludes onlyheader’s preexisting scrollstate class changes; mainpage/sourcefullparity guarded.375/430screenshotsreviewedoutsideproject. No realpatient/contacttransfer/submission/SMS/call/payment/booking/webhook/provideractions. Automaticcheckpointonly;NOTPUBLISHED.

## V2 membership — exact screenshot benefits restored — 2026-11-05
- Restored within the existing closed-by-default See membership benefits dropdown only: Best value for ongoing care / Best if you're on treatment and refilling. Five exact approved benefits: Unlimited text visits with your doctor; All refill visits included, no per-visit fees; Video visits just $49 with $97 struck through; Dose adjustments and side-effect questions, any time; Weight loss, hormones and menopause, all in one plan. Existing classes/summary/chevron/native interaction reused; no CSS edits. Visible FREE/$29/$97/Members$49/$300-year/annual-upfront-payment rows, medication note, CTA, qualifications and all other sections unchanged.
- ONE production path WeightLossMenopauseV2.tsx, one exact dropdown block inverse restoresc9cebdfe. New six-check frozen-wording/source/tamper test; three prior tests exact latest-first inverse-read/full-file equality-normalized, original titles/assertions/frozen constants/counts unchanged. All CSS/mobileCTA/bio/FAQ/Masterclass/quiz/intake/checkout/catalog/config/oldfixtures byte-identical. Full5470pass3skip15exactknownfails;original5074pass3skip15fail all5092historical file/fullName/status/multiplicity/fullfailuremessages+stacks identical0new0removed;396newpassingimportregistrations. TypeScript/build/whitespace passed.
- Providerblocked320/375/430/768/1024/1440/1920: exact five ordered benefits/header/subtitle, $49plus$97visualstrikethrough, nativecloseddefault/Enter/Space/click/focus, existing16pxMontserrat/highcontrast/touchsizes, no overflow/clipping/errors/providerposts. Settled baseline comparison restored olddropdown only in browser, excluded previewdata-loc on summary; closedcardheight/outsideDOM/computedstyles/pricerows/steps/CTA all identical. Mobile/desktop normal-state screenshots reviewed outsideproject. No realpatient/contact transfers/submissions/SMS/calls/payments/bookings/webhooks/provideractions. Automaticcheckpointonly;NOTPUBLISHED.

## V2 testimonials — five exact user-provided replacements — 2026-11-05
- Confirmed replacement of four old testimonial cards with five from pasted_content.txt, in exact order: Salma47, Michelle52, Huda45, Hufsa58, Jennifer49. All five headlines and complete testimonial paragraphs preserved word-for-word, including punctuation/quotes/contractions/timeframes; paragraph breaks retained with native line breaks and headline emphasis. Every card retains the existing five-star visible/accessibility rating, white/purple styling, typography, border/shadow/padding/footer and original two-column desktop/single-column mobile grid. No added claims, photos, links or controls.
- ONLYproductionpath WeightLossMenopauseV2.tsx, one testimonial-grid inverse restores26c0888b. Six new direct exact-copy/paragraph/stars/scope/tamper tests. Two existing historical guards exact latest-first inverse/read/full-file equality-normalized; old titles/assertions/counts/frozen constants and old fixtures unchanged. Full5872pass3skip15exactknownfails;original5470pass3skip15fail all5488historical file/fullName/status/multiplicity/fullfailedmessages+stacks identical0new0removed;402newpassingimportregistrations. TypeScript/build/whitespace passed. All CSS/prices/membership bold formatting/mobileCTA/bio/FAQ/Masterclass/quiz/intake/checkout/catalog/server/config unchanged.
- Providerblocked320/375/430/768/1024/1440/1920 verified all five exact names/ages/headlines/body paragraphs and five-stars, unchanged outside-grid DOM/computed typography/card/grid/color styles, correct column counts/no overlap/overflow/clipped text/errors/provider posts. Mobile first/longest cards and full desktop grid reviewed outsideproject. No realpatient/contacttransfer/submissions/SMS/calls/payments/bookings/webhooks/provideractions. Automaticcheckpointonly;NOTPUBLISHED.

## V2 testimonials — expandable stories and tighter vertical spacing — 2026-11-05
- Confirmed5independent compact cards retain stars/headline/completefirstparagraph/name+age. Read full story/downarrow reveals exact remaining paragraphs; Show less/uparrow collapses. Native details/summary closedbydefault, keyboardEnter/Space and arrowtap; contextualscreenreadername and exactexpandedstate viaARIA-onlyonToggle, no application/patient state. All headlines/paragraphs/quotes/order/starlabels retained wordforword once.
- Further confirmed whitespace cleanup: cardverticalpadding20/18px(horizontal26unchanged), starsgap10px, heading/previewgap10px replacing blankline, storytop8px, blockquote/footergap8px. Fonts/fontsize/colors/border/shadow/grid/copy unchanged;44pxarrowtap maintained. Independently sized cards avoid neighboring cards stretching when one opens. Only2productionpaths: testimonialgrid replacement and appended #testimonials-onlyCSS. Complete frozen2fragment inverse restores78c20f95; everyoldstyleline/fixture/othersection/source unchanged. No membership-bold change or other pending proposal applied.
- Sixnew direct exactcopy/source/ARIA/style/tamperchecks; sixhistorical tests narrowly exactinverse/full-fileequality/idempotence-normalized. Full6280pass3skip15exactknownfails;original5872pass3skip15fail file/fullname/status/multiplicity/fullfailuremessagesstacks exact0new0removed;408newimportregistrations. Raw test file reads avoid old filesystem shims without changing assertions. TypeScript/build/whitespacepassed.
- Providerblocked320/375/430/768/1024/1440/1920 verified everycardclosed/exactpreview/stars/name, fullparagraphs, arrow/Enter/Space openclose,44pxtap/context/expandedARIA, unchangedfonts/colors/outsideDOM/styles/pricerows/otherdisclosures/gridcolumns, exacttightgapvalues, stable neighboringcardheight/nooverflow/clipping/errors/providerposts. Collapsedmobile/expandeddesktopreviewedoutsideproject. No realpatient/contacttransfer/submission/SMS/call/payment/booking/webhook/provideraction. Automaticcheckpointonly;NOTPUBLISHED.

## V2 — remove pictured care-plan section — 2026-11-05
- Confirmed removal ONLY the complete More than a prescription / A doctor’s assessment. A clear care plan. section and its three cards: Physician-led decisions, Your care plan explained, Seven days of follow-up. Doctor bio now flows directly into testimonials. No replacement copy, styling, spacer or navigation changes.
- Only runtime-source change is one section deletion in WeightLossMenopauseV2.tsx. Frozen one-insertion inverse restores3d1eacbb byte-for-byte. CSS/bio/MSCP/hero/foursteps/compactpricing/exactmembershipbenefits/testimonials/FAQ/medications/CTA/intake/checkout/server/otherpages and all prior fixtures unchanged. New test-only JSON/helper registers no imported tests;4strict parent tests.23existing historical tests narrowly normalize the deletion or recognize only the hash-verified new test fixtures; old assertion names/equality/status/multiplicity retained. Full6284pass3skip15samebaselinefails; all6298original instances/fullfailedmessagesstacks identical; only4newpassing registrations. TypeScript/build/whitespacepassed.
- Providerblocked320/375/768/1440 verified absence, doctor→testimonials adjacency, unchanged surviving DOM/computed styles, five testimonial arrow/Enter/Space toggles and native membership dropdown, retained badge, nooverflow/clipping/errors/providerposts. Desktop post-removal section screenshot reviewed outsideproject. No realpatient/contacttransfer/submission/SMS/call/payment/booking/webhook/provideractions. Checkpointonly;NOTPUBLISHED.

## V2 footer — regular clinic logo — 2026-11-05
- Confirmed replacement ONLY MMD Weight Loss footer label with existing MedMethod Direct logo. Same transparent navbar image, white treatment for contrast on unchanged purple background, centered above original description,240px/max100%/reserved1536x321ratio/lazyasync/accurate alt. No new image upload or branding artwork; all footer descriptions/disclosures/navigation/phone/legal/LegitScript and everyothersection/page/source/style unchanged.
- Onlyproductionfile WeightLossMenopauseV2.tsx, exactonefragment full inverse restorescf73e20f. Plain frozen test helper registers no imported tests; fourdirecttests.31historic test files narrowly normalize this exact fragment or SHA-pin new/alreadyapprovedcarefixtures; alloldfixtures unchanged, oldfullfileequalities/names preserved. Full6288pass3skip15samebaselinefails; original6284pass3skip15fail registration/status/multiplicity/fullfailuremessagesstacks identical0new0removed; exactly4newpassing registrations. TypeScript/build/whitespacepassed.
- Providerblocked320/375/768/1440 verified logo decode/1536nativewidth/240display/centering<1px/nooverflow, exactpurplebackground, noMMDWeightLosslabel, originalfooterDOMtext/links unchanged after exactreplacement reconstruction. Mobile/desktop footer screenshotsreviewedoutsideproject. No realpatient/contacttransfer/submission/SMS/call/payment/booking/webhook/provideractions. Checkpointonly;NOTPUBLISHED.

## V2 testimonials — clearer Read more buttons and tighter cards — 2026-11-05
- Confirmed testimonial-only refinement: all five controls now Read more / Read less, with a clearly visible purple 2px outline, 10px corners and unchanged 44px minimum target. Card vertical padding14px, stars/title gaps6px, story/footer gaps4px. Complete opening paragraphs, all remaining story text, headlines, names/ages, five stars, fonts/font sizes, palette, card border/shadow and grid remain unchanged. No text truncation or unrelated content edits.
- Exactly two production files: ten label replacements in V2TSX and the existing testimonial-only CSS tail. Frozen three-fragment inverse restores2ca10e9b. Plain test helper registers no tests; 32 historic tests add only exact helper-SHA exceptions or latest-first inverses; old frozen packets/assertion titles/counts unchanged. Four direct tests passed; full6292passed/3skipped/15exact unchanged historical failures, all original registration/status/multiplicity/full failure messages and stacks preserved, exactly4newpassing registrations. TypeScript/build/whitespace passed.
- Provider-blocked320/375/430/768/1024/1440/1920 confirmed shorter card heights, exact full text, outlined controls, Enter/Space/arrow open-close, accurate expanded state, nooverflow and unchanged outside DOM/typography. Clean collapsed/expanded mobile/desktop captures reviewed outside project; sticky chrome hidden transiently for QA captures only. No patient/contact transfer/submission/SMS/calls/payments/bookings/webhooks or provider actions. Checkpoint only; not published.

## V2 testimonials — organic underlined text action — 2026-11-05
- [x] Confirmed V2-only removal of all five disclosure boxes/arrows: bold purple, subtly underlined, text-sized Read more / Read less actions retain 44px targets, visible keyboard focus, native toggles, exact full testimonial wording and compact 14px card spacing. Only two production files changed; strict inverse restores6372b9f4. Four direct tests, seven-width provider-blocked mobile/desktop checks, TypeScript/build/whitespace passed; full6296passed/3skipped/15identical known historical failures, no new regressions. Existing fixtures/assertions preserved; no patient/provider actions. Checkpoint only; not published.

## V2 testimonials — name and age first — 2026-11-05
- [x] Confirmed V2-only move of all five exact names/ages to the top left with the existing five purple stars on the right in one compact row; removed the bottom attributions. Exact full stories/headlines, rating labels, fonts/colors, 14px card padding and underlined Read more/Read less native behavior unchanged. Only two production files changed; full inverse restores946928b8. Four new direct tests, seven-width provider-blocked layout/content/typography/disclosure checks, reviewed mobile/desktop screenshots and TypeScript/build/whitespace passed. Full6300passed/3skipped/15identical known historical failures, no new regressions; old tests/fixtures preserved. No patient/provider actions. Checkpoint only; not published.

## Hormone Symptom Quiz — treatment-first report CTA — 2026-11-05
- [x] Confirmed final-report section only: exact approved treatment-first eyebrow, heading and two paragraphs; Connect with Dr. Al-Deek—Free links to https://intake.medmethoddirect.com/; optional Book a free discovery call keeps https://medmethoddirect.com/care-team-booking. Removed old discovery-call copy/three benefit boxes; preserved credential line, download/reset, all CSS/light-dark styling/questions/scoring/demo/report logic. One production HTML block inverse restores4bd780d8; built HTML matches source. Four direct tests, seven-width provider-blocked light/dark checks, full demo walks, identical downloads, restart/normal gate validation and TypeScript/build/whitespace passed. Full6304passed/3skipped/15identical known historical failures; no new regressions, old fixtures/tests preserved. No real patient/provider actions. Checkpoint only; not published.

## Hormone Symptom Quiz — highlighted next-step panel — 2026-11-06
- [x] Confirmed final-report section only: soft blush background using current theme colors, slim 4px plum top accent, 48px separation above the panel, bold exact 7 days of follow-up messaging phrase, and subtle divider above grouped download/reset controls. All wording/fonts/links/main button/light-dark support/questions/scoring/demo/download/reset unchanged; three-fragment whole-HTML inverse restores e83671c7 and built copy matches source. Four direct tests, seven-width provider-blocked layout/copy/style/flow checks, reviewed mobile-light/desktop-dark screenshots and TypeScript/build/whitespace passed. Full6308passed/3skipped/15identical historical failures; no new regressions, old tests/fixtures preserved. No real patient/provider actions. Checkpoint only; not published.

## Hormone Symptom Quiz — phone placeholder formatting — 2026-11-06
- [x] Confirmed final gatePhone field only: typed, pasted and autofilled US numbers display (555) 555-5555; optional leading +1 handled, caret/selection/native Backspace/Delete/composition retained, and longer unsupported values never silently truncated. Initial/gate-show/input/change/blur/focus/pageshow/submit fallbacks added; existing name/email/minimum-10-digit validation and captured-phone payload compatibility retained. All CSS/markup/fields/colors/fonts/layout/questions/scoring/demo/report/download/reset unchanged; three-fragment whole-HTML inverse restores33d80aac and built copy matches source. Four direct tests, seven-width provider-blocked input/clipboard/autofill/editing/flow/style checks, reviewed mobile-light/desktop-dark screenshots and TypeScript/build/whitespace passed. Full6312passed/3skipped/15identical historical failures, no new regressions; original tests/22fixtures preserved. No real patient/provider actions. Checkpoint only; not published.

## Hormone Symptom Quiz — secure completion webhooks and private report PDF — 2026-11-09
- [x] Completion-only tRPC transport fires after validated contact submission and immediate report rendering; no changes to questions, wording, scoring, report, phone formatting or design. Server UUID and permanent AES-GCM encrypted quiz records; atomic completion deduplication and durable per-provider delivery claims. Keragon receives exact full shown answers/score/private PDF; GHL receives contact fields only. Both quiz webhook URLs remain server-side secrets.
- [x] Reused encrypted intake database blob storage for signed random private PDF links, exact24-hour access expiry, no-store/noindex headers and expired-blob cleanup. Approved retries: once per failed provider, eligible after30seconds and recovered by a durable one-minute worker;45-second crash lease prevents early retry. Callback prepared only; no schedule activated before publication.
- [x] Added admin-only Quiz Webhooks tab and Send test quiz webhooks action. Dummy sends returned Keragon204/GHL200. One explicitly approved corrected Keragon-only sample reused the same quiz ID with a public-preview private PDF URL and returned204; GHL not resent. Test PDF200/3pages; exact expiry/deletion verified on a separate synthetic blob. No live quiz submitted or real patient/payment/intake/provider actions.
- [x] Seven-width provider-blocked unchanged-flow/design/report/download checks and admin access/duplicate-action checks passed.16new regressions; full6328pass/5skip/15exact pre-existing failures, zero new failures and unchanged historical registrations/stacks/byte-reversal. TypeScript/build/source-dist equality/whitespace passed.8tracked production paths invert exactly to6fdc2970;12new production/migration/meta paths fixed-SHA guarded;43historical tests strictly normalized with unchanged names/counts/packets/line counts.
- [x] Checkpoint only — not published. Existing intake webhooks, payments and other page content unchanged; worker activation still requires publication and project schedule setup.

## Hormone Symptom Quiz — GHL quiz_answers text block — 2026-11-09
- [x] Latest request supersedes the unfinished expanded-field draft: add only quiz_answers to the original seven GHL fields. Exactly30 core questions in unchanged order/text, numbered1–30; actual Balance Index/band and submitted UTC dateMM/DD/YYYY; answer on next line and blank line between questions, using literal<br> only. Multi-select labels comma-separated; missing answers No answer. No PDF link or other new fields.
- [x] Existing GHL connection/secrets/contact fields and Keragon payload unchanged. Same completion-only server transport, encrypted persistence, nonblocking report, once-only delivery and one retry no earlier than30seconds; all quiz/client/design/scoring/PDF/storage/schedule code unchanged. Two-fragment whole-service inverse restores520dd6a1.
- [x] One authorized dummy GHL sample for this final format returnedHTTP200 with all30 answers; no Keragon call, live quiz submission, new schedule or publication. Exact transmitted quiz_answers and readable copy saved outside repo.
- [x] Ten new strict tests and18combined focused checks passed; full6336pass/17pre-existing failures/5skip, exact prior statuses/multiplicity/failure stacks unchanged.39historical tests/80strict reversible normalizations, old names/counts/lines and all24prior fixtures retained. TypeScript/build/source-dist/whitespace and secret-boundary checks passed. Checkpoint only — not published.

## Hormone Symptom Quiz — production proxy-origin submission fix — 2026-11-09
- [x] One expressly authorized live dummy contact submission reproducedHTTP400/Quiz completion could not be recorded/no quiz ID while the report opened; client retry blocked, no successful new record/webhook send. Earlier direct webhook200 was not end-to-end acceptance proof.
- [x] Approved fix only: quiz private-report origin now resolves exact allowlisted HTTPS browser Origin before reverse-proxy internal Host, with strict known forwarded Host/referrer fallbacks; malformed/foreign/credentialed/array/HTTP/noncanonical explicit Origin still rejected. Existing known direct Host/default443 and matched development localhost retained. Both completion/admin test routes pass headers. Two source files invert exactly to c11b5b4e; no broader host wildcard or secret changes.
- [x] Quiz questions/wording/design/scoring/client/transport/GHL8-field quiz_answers/Keragon payload/record encryption/store/PDF/dedup/retry/schedules unchanged. Full browser-to-actual-router production proxy simulation returned200, one encrypted in-memory record, real generated private PDF, two mocked once-only deliveries and immediate report; zero real DB writes or extra live webhook/quiz submissions.
- [x] Ten new regressions passed; isolated full6346pass/17exactpre-existing failures/5skip with unchanged old names/statuses/multiplicity/failure stacks.39historical files/80strict reversible edits, all old lines/assertion counts and25prior fixtures unchanged. TypeScript/build/source-dist/whitespace and exact scope checks passed.
- [x] Checkpoint only — not published. Published-site post-fix acceptance/delivery remains unverified until this checkpoint is published and a separately authorized live test is run. Existing unrelated tracker items are outside this fix.

## Hormone Symptom Quiz — privacy guardrails and capture exclusion — 2026-11-10
- [x] Approved quiz-only initial data-hj-suppress/data-cs-mask on body/main, questions/choices, contact form/inputs, report and hidden submission data. No tracker reinstall, unmasking, identify, user properties or analytics events; Site ID/site-wide code and all quiz scripts/styles/questions/scoring/routing/webhooks unchanged.
- [x] Approved fallback: quiz-only CSP response and early meta exclude remote capture for all sessions including demo/test; no-referrer prevents referrer leakage. Same policy on existing static HTML alias; Manus preview framing allowed, same-origin framing blocked. Other pages unchanged. Masked answer clicks can still expose health selections; no active quiz tracker found and QA recording dashboard unavailable. No recorded-masking or compliance claim.
- [x] Dummy-only QA320–1920: exact DOM/styles/scoring/report/download parity, inherited dynamic masks, immediate report and mocked completion. Tested existing tracker-like actor: Hotjar/Contentsquare fetch/XHR/beacon/WebSocket/script/image/frame denied before network on normal/slash/static/demo/test/query variants. No real patient submissions, database writes, webhooks or tracking sends.
- [x] Nine new tests passed; isolated full6355pass/17exactpre-existing failures/5skip, all original names/statuses/multiplicity/failure stacks unchanged.42historical tests strictly reversible;26prior fixtures unchanged. TypeScript/build/source-dist/whitespace/exact inverse passed. Checkpoint only — not published.

## Hormone Symptom Quiz — repeated results CTAs and mobile pill — 2026-11-10
- [x] Approved placement-only update: repeat existing Connect with Dr. Al-Deek—Free intake action and Book a free discovery call care-team action directly below Balance Index; add one results-only mobile Start your free text visit pill. Existing URLs/new-tab behavior, closing section, offers, report/question/scoring text, backend/integrations and privacy safeguards unchanged.
- [x] New controls use current palette/fonts, keyboard focus and accessible tap targets; pill stays fixed while reading at700px and below, with60px minimum height/safe-area positioning/104px bottom clearance. Hidden on intro/questions/contact/restart and desktop; new top CTA has high-contrast dark-mode text. One production HTML path/three exact additions invert fully to f6c73283.
- [x] Dummy/provider-blocked QA320375430700768102414401920 passed placement, visibility/resize, keyboard/intercepted URLs, contrast, clearance and exact old DOM/styles/scoring/closing/download parity. Seven new tests passed; isolated full6361pass/18exactpre-existing failures/5skip with unchanged old result names/statuses/multiplicity/failure stacks.43historical tests strictly reversible;27oldfixtures unchanged. TypeScript/build/source-dist/whitespace passed. Checkpoint only — not published.

## Hormone Symptom Quiz — remove Dear friend letter only — 2026-11-10
- [x] Approved removal of only the six-line introductory letter markup, including greeting, personalized recap and goal paragraph. Results now start with Balance Index and existing CTAs. All shared variables retained for remaining drivers/download; all CSS, questions/scoring, remaining report, pill, links, routing, integrations and privacy safeguards unchanged. One-fragment whole-page inverse restores83445913.
- [x] Dummy/provider-blocked QA320375430700768102414401920 passed score-first/no-letter, exact remaining DOM/styles/answers/scoring/closing/download, CTA keyboard/destinations, mobile pill visibility/scroll/resize/clearance and privacy checks. Mobile/desktop screenshots reviewed outside repo. Seven new tests passed; full6367pass/19exactpre-existing failures/5skip, onlysevennewpasses with unchanged old status/name/multiplicity/fullfailurestacks.44historical tests strictly reversible;28oldfixtures unchanged. TypeScript/build/source-dist/whitespace passed.
- [x] Checkpoint only — not published. No real patient, database, provider, booking, payment, webhook or tracking submissions.

## Hormone Symptom Quiz — compact physician introduction and free text visit — 2026-11-10
- [x] Approved results-only introduction between Balance Index and existing CTA: reuse same-origin website physician portrait, exact Dr. Jumana Al-Deek DO heading, Family Physician/ Menopause Society Certified Practitioner credentials and thoughtful personalized-care paragraph. Show first text visit FREE/7 days follow-up, Start my free text visit, and exact medical-intake/no-appointment note. Both original destinations, smaller discovery link and mobile pill unchanged.
- [x] One HTML production file/two exact fragments invert to14761df7; existing colors/fonts, all remaining report/questions/scoring/download, routing, backend/webhooks/storage/retry, image handler and11paired masks/CSP/referrer policy unchanged. Eight-width dummy/provider-blocked QA320–1920 passed decoded76pxphoto, exactcopy/order, >=4.5contrast, existingfocus/links/pill/clearance and exact remaining DOM/styles/scores/download. Mobile/desktop screenshots reviewed outside repo.
- [x] Seven direct tests passed; full6374pass/19exactpre-existing failures/5skip, onlysevennewpasses, all prior registration/status/multiplicity/fullfailurestacks exact.45historical tests193strictreversible pairs;29oldfixtures unchanged. TypeScript/build/source-dist/whitespace passed. Checkpoint only — not published. Optional desktop sticky strip awaits separate confirmation and is NOT added; no real patient/provider/database/webhook/tracking submissions.

## Hormone Symptom Quiz — mobile top strip plus existing bottom pill — 2026-11-10
- [x] Confirmed Keep both controls: added slim fixed mobile results-only top strip with existing40pxdoctor photo, Dr. Al-Deek, First text visit FREE and Start my free text visit using unchanged intake URL. Original bottom pill/full doctor introduction/report/closing remain exact. Desktop has neither floating control; prior desktop-only proposal superseded.
- [x] New initial markup inherits existing paired masks; no new JavaScript/events/requests/tracker. New scoped CSS reserves100px+safe-top report padding, gated88px/92px scroll padding for focus/headings, opaque palette-matched73px strip and48px target. Eight-width dummy/provider-blocked QA320–1920 plus375pxshort-viewports passed bothfixedcontrols/order/scroll/resize/restart/invalidgate/focus/nativeURLs, decodedphoto, >=4.5contrast and nooverflow/coveredheadings ordownload. All outside DOM/styles (except approved mobile top padding), answers/scoring/nativeDownload/closing/backend/privacy byteexact. Screenshots reviewed outside repo.
- [x] One production HTML path/two exact additive fragments invert toef389788; bottom pillCSS/markup andallJS unchanged. Seven new tests passed; full6380pass/20exactpre-existing failures/5skip versus6373pass/20fail/5skip, onlysevennewpasses and exact originalidentity/status/multiplicity/fullfailurestacks.46historical tests197strictreversible pairs/30oldfixtures unchanged. TypeScript/build/source-dist/whitespace passed. Checkpoint only — not published; no real patient/provider/database/webhook/tracking/booking/payment actions.

## Hormone Symptom Quiz — explicit online text-visit wording — 2026-11-10
- [x] Approved results offer sentence above Start my free text visit now exactly: 100% online, by text. Includes 7 days of follow-up messaging. Existing strong Your first text visit is FREE heading retained. One production HTML line/single fragment wholly inverse-restores9a26b88a; all CSS, both sticky controls, doctor introduction, destinations, remaining report, questions/scoring/routing/backend/integrations/privacy and native TXT download unchanged.
- [x] Eight-width dummy/provider-blocked QA320–1920 passed exact copy/placement/natural wrap, unchanged controls/focus/clearance, all remaining DOM/computedstyles/data/score/closing and byte-identical native download. Mobile/desktop screenshots reviewed outside repo. Three direct tests passed; full6382pass/21exactpre-existing failures/5skip versus6379pass/21fail/5skip; full originalfile/name/status/multiplicity/failuremessages-and-stacks exactly retained without normalization, onlythree newpasses.47historical tests201strictreversible pairs/31oldfixtures unchanged; project+explicit test TypeScript/build/source-dist/whitespace passed.
- [x] Checkpoint only — not published. No real patient/provider/database/webhook/tracking/booking/payment actions; unrelated backlog untouched.

## Hormone Symptom Quiz — masked-recording readiness review — 2026-11-11
- [x] Reviewed existing Site6736717 public legacy/Contentsquare hybrid tracker. Text/DOM masks do not establish protection against option-position analytics clicks, pointer/touch coordinates or conditional-branch inference. Under the approved fallback, quiz capture remains blocked; no loader, CSP, quiz, integrations, other pages or account settings changed. No dummy recording was created or inspected; no successful masking/compliance claim. Tracker activation remains unresolved. Review-only checkpoint; not published and no patient/provider submissions or custom tracking events.

## Hormone Symptom Quiz — isolated recording prototype — 2026-11-11
- [x] Prepared additive loopback-only, separate-origin shell/quiz prototype; no existing application or quiz source changed. Entire quiz/report/contact/answers remain in the unrecorded child; only strict fixed progress labels cross a source+origin-validated bridge. Conditional IDs/option counts/answers/contacts/tokens are not forwarded. Existing design/scoring/download/links and both mobile controls retained. Capture hard-disabled, no tracker installed, production startup refused; clinical forwarding disabled by default and QA uses a separate local mock only.
- [x] Dummy-only eight-width320–1920/browser SOP, parent mouse/touch/input isolation, neutral messages, exact report DOM/styles/score/native download, existing portrait, keyboard/normal flow, retries/reset guard and native noopener destination checks passed. Eighteen direct runtime tests passed; full6399pass/22unchanged pre-existing failures/5skip, original registrations/status/multiplicity/full failure stacks byte-exact. Forty-six historical tests narrowly hash/inverse-normalized; all32 old fixtures and original production unchanged. TypeScript/build/whitespace/source-to-build and inverse/tamper audits passed.
- [x] Checkpoint only — not published. Local preparation is not live activation or compliance proof; actual SDK outgoing-payload and dummy-recording verification remain required. No real patient/provider/database/webhook or tracking submissions; ordinary quiz and capture exclusion unchanged.

## Hormone Symptom Quiz — instant sample results in Preview — 2026-11-11
- [x] Approved `/hormone-symptom-quiz?preview=results` shortcut: development-only server response renders existing demo answers/results immediately, bypasses questions/contact entry and omits the clinical transport. No quiz record, lead, Keragon/GHL send or Hotjar tracking; stays transport-free after restart. Exact production gating ignores shortcut in published mode; normal/raw quiz HTML, design/scoring/controls/download, clinical integrations, privacy exclusion and isolation prototype unchanged.
- [x] Eight-width dummy/provider-blocked browser QA passed immediate results, empty submission state, zero preview requests/tracking, exact normal-demo report DOM/styles/model/answers/native download and original mobile controls. Local production-mode query ignored; public Manus Preview link HTTP200 verified. Seven new runtime tests passed; full6406pass/22exactunchanged pre-existing failures/5skip, all original identity/status/multiplicity/fullfailurestacks retained. Strict source/test inverses, TypeScript/build/raw-source equality/whitespace passed. Checkpoint only — not published.

## Additional public marketing Meta Pixel — safeguarded PageView only — 2026-11-11
- [x] User approved SDK-free PageView-only variant for1651526243430714: rendered public-page head script plus valid body noscript image; explicit128-page allowlist including94cities. Only id/PageView/clean canonical dl (plus noscript for fallback); no query/hash/HTTPreferrer, matching data, automatic events or second global fbq initialization. Legacy1589326469554181/GTM/shared raw template unchanged; clinical/quiz/intake/admin/private/payment/confirmation/booking/unknown and demo/test query routes excluded.
- [x] Four exact additive middleware fragments ensure gated root/index handling in dev+production; new server helper only. No routing/design/content/clinical/backend/quiz/privacy changes. Actual browser16JS+4noJS cases passed canonical request/referrer/duplicates/SPA private transition/legacy queue/native fallback checks, zero JS errors; every real Meta/provider request intercepted. Nine new runtime tests passed; full6415pass/22exactpre-existing failures/5skip versus6406pass/22fail/5skip, old identity/status/multiplicity/fullfailurestacks exact.49historical tests201strictreversible pairs/34oldfixtures unchanged; TypeScript/build/source-dist/whitespace/inverses passed.
- [x] Checkpoint only — not published. No live Meta delivery or Events Manager confirmation claimed; no real patient/provider/database/webhook/tracking submissions. Prior Hotjar activation task remains separate and unchanged.

## Remove old website Meta Pixel — 2026-11-12
- [x] Removed active1589326469554181 startup mounts from shared app, both masterclass components and care-team booking, plus server confirmation/script/noscript injection and masterclass noscript fallback. Five archival helpers remain unchanged and unreachable from app/server entry graphs; deployable assets contain zero old ID/fbevents.js/connect.facebook.net matches. New1651526243430714 PageView-only helper/wiring and all privacy gates remain byte-identical.
- [x] Only six production files changed; exact positioned inverses restore9e888608. Design/content/links/routing/forms/calendar/video/quiz/intake/integrations unchanged. Twelve before/after browser routes plus four no-JavaScript cases passed old-Pixel/SDK absence, unchanged new-Pixel requests, metadata/body/links/embeds/overflow/error parity; only development annotations and existing illustrative-chat animation timing normalized. All real Meta/provider traffic intercepted; published GTM check found no old Pixel.
- [x] Eight new direct tests passed; full6423pass/22pre-existing failures/5skip versus6415pass/22fail/5skip, exact existing test status/identity/multiplicity preserved apart from two intentional legacy-tracking title replacements.20of22failurestacks exact; two old inventory-test diagnostics changed and remain documented in external audit.57historical test files/279strictreversible line pairs/18narrow runtime/title assertions; old fixtures unchanged. TypeScript/build/whitespace/source inverses passed. Checkpoint only — not published; unrelated backlog untouched.

## Meta Lead conversions — verified confirmation milestones — 2026-11-12
- [x] Prepared new1651526243430714 one-use Lead tracking for accepted local intake, standalone live paid confirmations and exact post-success care-team calendar callback. Preserved public128-path SDK-free PageView/noscript base. Neutral opaque /meta-confirmation document runs autoConfigfalse/initwithoutuserdata/parameter-freeLead; SDK never enters clinical parent screens. First-party destination-bound flags consumed before dispatch; direct/refresh/wrong/expired/demo/test/admin/upgrade/waiver and unverified-payment contexts excluded. No application route/design/question/scoring/webhook payload changes.
- [x] Retired all dormant legacy runtime Pixel code. No oldID in runnable client/server/shared or deployable build; historical regression fixtures/tests and Git history retain only archival evidence. Actual interceptedSDK network screenshot shows Lead/newID, rootdocumentURL, emptyreferrer/noReferer, noPHI/custom/advancedmatching fields; normal SDK/browser/pseudonymousmetadata remain. No compliance or PixelHelper opaque-frame recognition claim.
- [x]217newdirecttests passed. Final test-only compatibility rerun58files:3767pass/12exactpre-existing failures,0new;53historicalfiles baselineidentity/status/multiplicity exact. Priorfull6598pass/58fail/5skip preserved;36historicalreader failures corrected, no secondfullsuite claimed.29productiondelta+4additive-source+5retirement-suite pins unchanged;126historical edits exactreversible/36frozenfixtures unchanged. TypeScript/build/browserdirect-refresh-exclusion checks/source-inverse/tamper QA passed.
- [ ] Webinar registration confirmations remain fail-closed: /webinar-registration-confirmed and/live-webinar3-confirmed require a trusted persisted-success provider bridge. Existing navigation remains unchanged; attempts or pre-submit CTA flags never authorize Lead.
- [ ] MMD account1543543534185985/newdataset verified. One diagnostic Meta-only replay of captured dummySDKLead with accountTestEvents marker returned200; Lead receipt NOT confirmed. Meta also requests domain confirmation for medmethoddirect.com; accountsettings unchanged. Marker only inexternalQA, no realintake/booking/payment/SMS/Keragon/GHL submission. Checkpoint only — not published; unrelated backlog untouched.

## Physician 45-minute booking — Schedule instead of Lead — 2026-11-12
- [x] Existing /thank-you hosts the physician45-minute calendar after payment; provider redirect is empty. Added exact-origin/source/calendar/msgsndr-booking-complete proof only on this host, transient provider fingerprint validation without persistence or forwarding, dedicated one-use UUID/TTL receipt and repeat/remount/refresh guard. Lead arming/consumption explicitly denied there; direct visits/payment/page loads cannot Schedule. Eligible query/hash cleared with preserved history.state before Meta; demo/test/admin remain suppressed. Parameter-free Schedule in existing neutral opaque SDK frame, autoConfigfalse/initwithoutuserdata; newPixel only. Other8confirmation Lead/payment/intake-upgrade rules and page design/routing/clinical integrations unchanged.
- [x] Dummy actualSDK request checks passed Schedule1Lead0/repeat-refresh0, generic dl/emptyreferrer/no custom, personal, health or provider fields; genuine DevTools screenshot reviewed. Eight otherconfirmation gates passed. MMD account/newdataset verified; one Meta-only diagnosticSchedule returned200, but final TestEvents list still shows no Schedule receipt. No real booking/payment/patient/webhook/SMS submission or Meta account setting change.
- [x]94newcases and six direct suites311tests passed. Final TypeScript/build/source-copy/whitespace/frozen hashes passed;127existingtests byte-reconstructed/133unauthorizedmutations rejected/37oldfixtures unchanged. Three existingproductionpaths plusone newbookinghelper, newpureinverse andnew94test suite; historical executable-read compatibility only. Affected historical suite hit25-minute bound; dependent fullafter neverstarted, so full-suite parity is NOT claimed. Runnable/deployable oldPixel ID absent. Checkpoint only — not published; unrelated backlog untouched.

## Exact Feeling Stuck quiz import — 2026-11-15
- [x] Added `/feeling-stuck` as a standalone exact copy of the supplied HTML (SHA-256 `639b0049c35255e2689581b0ce246b586432165343afee17f639419f691aab3c`); slash and public HTML aliases serve the same document. Kept every style, question, result, embedded image, price, claim, placeholder video and homepage CTA unchanged. Only direct server routing, frontend redirect and new-route overlay exclusion added; no tracking, storage, submission or integration changes.
- [x] Nine focused tests passed, including all 729 answer combinations and real GET/HEAD responses from the actual route block in development and production. Source/build/public-preview bytes match the attachment; exact removal of the 20 routing-only additions restores both existing source files to `685c6ef3`. TypeScript and build passed; ordinary browser flows, all four verdict bands, Back/Retake, 21 decoded images and six responsive widths (320–1440px) passed.
- [x] Validation limits documented: existing selected historical baseline had 131 passing/34 failing tests; broader after-suite hit its 180-second bound, so full-suite parity is not claimed. Historical tests/fixtures and unrelated backlog were not modified. Confirmed inherited rapid-double-click question skipping, un-restored selection styling on Back, weighted-verdict versus strict yes-count distinction and homepage CTA/video-placeholder behavior; left unchanged per exact-import approval. Checkpoint only; do not publish.

## Premium Weight Care intake presentation — 2026-11-17
- [x] Added the approved $29 welcome before the existing treatment screen and redesigned every `/intake/` screen plus `/intake/thank-you/`: original green tokens, self-hosted licensed Fraunces/Inter, compact glass panels, desktop sticky doctor portrait, mobile doctor rows/avatars, italic heading accents without changing question words, compact selections/medication cards/inputs/buttons, segmented percentage-only progress and reduced-motion support.
- [x] Removed patient-facing free-visit/intake wording from the active flow and confirmation/recovery messages. $29 is DISPLAY ONLY as explicitly selected by the user: no text-visit charge, payment API/amount/flow change or new checkout. The existing no-payment submission contract and optional $97 video flow are unchanged. Paid text-visit checkout and consistency review must happen separately before publishing; refund processing was not implemented in this styling step.
- [x] 89 focused presentation/intake regressions passed; TypeScript and build passed. Dummy-only QA at 390×844 and 1440×900 traversed the same 34 existing screens after the new welcome, with exact headings/options/input IDs/types/progress/mask counts, no overflow or browser errors; signing, native Help/Back and mocked-receipt thank-you rendering passed. No real submissions, SMS, payments, bookings, webhooks or tracker sends. Exact positional inverses preserve prior touched source; 14 safety-critical backend/router/consent/progress/guard modules stayed byte-identical. Historical tests and fixtures were not altered; no full-suite claim.
- [x] All seven requested mobile/desktop screenshot sets saved outside the repository. Original doctor image and medication prices retained; no Hotjar installation/configuration/event changes. Save checkpoint only; do not publish.
## Weight Care intake usability — 2026-11-17
- [x] Retained green design; added viewport-aware sticky actions, keyboard clearance, tap-triggered field errors/tappable summaries/focus/reduced-motion-safe shake/aria-live; required-empty actions remain tappable with busy operations protected. Lists accept any filled row/box and compact blanks; optional narrative Skip/Continue wording and all seven masked multi-select counters work. Back/earlier edits preserve answers while existing conditional clearing remains.
- [x] Approved opt-in local progress with fixed 24-hour expiry, excluding structured contact/shipping, verification/consent/submission tokens, files/references and signatures; clear on opt-out/success. Active pages expire drafts, closed browsers reject/delete them on reopening. No answers in URLs/events. Removed lab-upload UI only; clinical lab prompts and scale upload/Skip retained. Full state names and explicit unsupported message added; existing 15-state mapper kept by user choice and pre-fills final identity. No None options invented, clinical duplicates removed, price/payment/backend/webhook/tracker installation/configuration changes.
- [x] 51 focused tests, TypeScript/build and 70 real-rendered required-field/consent checks passed, including all seven multiselects/eight signing requirements/save-resume-expiry/sensitive exclusions/state prefill/verification feedback. 390×844/1280×720/1440×900 layout and simulated iOS in-app keyboard/focus passed; real physical/in-app browser and live Hotjar recording/funnel receipt remain unverified; no full-suite parity claim. One dummy submission intercepted locally, no live submissions/SMS/payments/provider webhooks/tracker sends. 49 clinical definitions/34-screen demo flow/15-state mapping unchanged; 25 exact inline inverse edits restore 107c7349, all other existing production files unchanged. Table, pricing/duplicate audit and screenshots outside repo. Checkpoint only; do not publish.
## Weight Care typed signing and final contact — 2026-11-17
- [x] Five full canonical documents in compact reader rows; one default-checked all-documents/e-sign agreement; optional relation disclosure; three self-hosted cursive styles, font-failure fallback, retained style on name edits, fit-safe long-name previews, matched high-resolution transparent PNG and typed-name/style/method/time audit in every PDF/private manifest. All five acknowledgments/e-sign retain one signing timestamp. Four static sign_error reasons only; masking/privacy gates retained. No MD credential targets existed in canonical/client documents or active HTML: zero substitutions; no unrelated legal-copy changes.
- [x] Final contact starts with doctor/heading, no progress or OTP UI; required matching US-phone format, required initially-unchecked exact SMS consent/Details/version/time, combined default-checked agreements with both audit times, full Telehealth reader and exact $29 reminder. User explicitly kept $29 DISPLAY ONLY/no new checkout/charge; optional $97 video/payment connections/retries/dedup/private expiry retained. Default desktop controls clear sticky action at 1440×900; 46px inputs/12px gaps, mobile sticky action preserved.
- [x] 131 focused tests, TypeScript/build, both requested screenshot sets, real font-failure fallback, name/style/long-name matching, checkbox/error/disclosure tests passed. One locally intercepted dummy submit and its exact draft/signature passed actual server validators: matching signing/consent times, no phone token, NOT_REQUIRED/0.00 payment. Five PDFs generated only in memory; one DEMO Test Quiz PDF saved/reviewed. No real DB/storage/provider/SMS/payment/booking/webhook/tracker action; no live Hotjar/physical-device receipt claim. 39 inline inverse edits restore 7d6df50a; other pages/prices/questions/global verification APIs/GHL delivery untouched. Historical fixtures/source assertions not rewritten; no full-suite parity claim. Existing legal pricing/privacy placeholders flagged externally. Ten screenshots/PDF/report outside repo. Checkpoint only; do not publish.
## Weight Care thank-you and tracking — 2026-11-17
- [x] Requested review/support copy, italic-accent headline, ONE next-step, masked phone/edit/Save and compact Yes/No → single $97 video step. User superseded membership: no $349/member option/event. Query shortcut caches before generic `/confirmation` scrub; same HTML alias, no-referrer/noindex, one-arrow CTA, existing PayPal/booking/prices unchanged. Other page source preserved.
- [x] Acceptance-only minimal contact snapshot uses existing encrypted private DB/24h retention and original 30min signed receipt. Same-origin/header guard, revision/request UUID, bounded rate/replay/lease protections and durable separate phone-correction outbox to existing Keragon/GHL URLs; original intake events untouched. Browser shows Updated only after both provider acknowledgments/durable commit, not queued/failed/no-op. No migration/volume/secret/schedule added; historical unavailable snapshots fail closed. GHL/Cerbo workflows must recognize the new correction event and stable identity; live downstream updates unverified.
- [x] 161 focused tests/TypeScript/build passed; 390×844 and 1440×900 requested screenshots, strict phone/pending/one-POST/double-click/Yes-No-Back/shortcut/zero-Hotjar-forwarding QA and unchanged dummy intake submit passed. Four inline intake/three checkout edits exactly invert to 2481103a; historical tests/fixtures retained. No real patient/storage/provider/SMS/payment/booking/tracking test send. Full historical-suite parity not claimed; obsolete frozen-source assertions were not repaired.
- [ ] Tracking activation remains blocked, explicitly reported: per-submission hashed parameter-free Lead gate/neutral sandbox ready, but actual Meta remote config restricts Lead AND Schedule; real SDK suppresses both. One intercepted SDK-generated Lead was proved only with LOCAL MOCK CONFIG, all measurement requests blocked, not Events Manager receipt. Hotjar root Site6736717 verified via current GTM/static source, but standalone intake lacks loader and current continuous capture does not establish answer-click exclusion. Existing masks retained, 35 ordinal screen/TY hooks prepared with explicit forwarding OFF; no tracker installed/account settings changed. External screenshots/network proof/report saved. Checkpoint only; do not publish.
## Video choice after intake submission — 2026-11-17
- [x] Removed the late overview's $97 price row, video checkbox and helper; final contact always says Submit & start my text visit and Watch for a text. Intake URL/demo initialization and opt-in restored drafts no longer preselect video. Copied answers normalize video interest before serialization; top-level request/receipt flag is false; only normal text thank-you redirects are accepted. Existing receipt-storage fallback and demo exclusions retained.
- [x] Existing thank-you Yes/No/$97 selection, checkout/booking/server APIs, all other prices/questions/consents/privacy/tracking helpers remained byte-identical. Eight new focused regressions plus existing UI/Meta/payment/SMS suites: 91 passed/0 failed. TypeScript/build passed; 390×844/1440×900 demo and normal dummy browser runs with old ?video=1/injected stale selection each submitted once to an intercepted endpoint, reached normal thank-you and showed $97 only after Yes. Eleven exact inline inverse edits reconstruct 77834d8a. External reviewed screenshots saved.
- [x] Broader run recorded 96 pass/24 failures, all in unchanged legacy intakePaidFinalization fixtures (no client-source reads); no historic tests changed or full-suite parity claim. Previously documented Meta/Hotjar activation blockers remain unchanged. No real clinical/SMS/provider/payment/booking/storage/tracking actions. Checkpoint only; do not publish.

## Weight Care $29 last-step payment — 2026-11-18
- [x] Existing final fields/consents/price box preserved; PayPal/eligible card hosted buttons replace separate Submit. Exact payment heading/fine print/error; validation before create; unchanged answers on cancel/decline; strict paid receipt shows requested thank-you line. Sandbox default is independent of shared PayPal settings; reused configured credentials, no live-mode/account change. Server price always29.00USD/exact description; pending full intake encrypted in existing DB before order, committed claims/request IDs/order binding before capture, paid-only existing Keragon finalizer with capture/refund task note + existing GHL acceptance notification. Legacy unpaid HTTP handoff blocked402; optional $97 video preserved; no refund automation.
- [x] Generated/reviewed/applied additive0019 migration for encrypted pending/disabled worker tables only. Durable contact-only unpaid projection at>30minutes, one-time fragment resume/clean URL/rotated capability, ordinary restore repeatable; seven-day unpaid redaction, paid-delivery recovery, uncertainty reconciliation safeguards. Exact authenticated stored worker task UID, max2records/callback; NO worker created/enabled before deployment. No test DB rows, real clinical/GHL/SMS submission or charge. One provider-only real Sandbox OAuth200/order201 CREATED smoke test, no capture/patient data.
- [x] 84 new focused tests pass; TypeScript/build pass; actual dummy draft server validators + mocked Sandbox service capture29.00 log/single capture/replay + contact-only reminder/single-use resume proof. Six requested390x844/1440x900 screenshots from controlled MOCK SDK/server flow: validation/cancel/decline/answers/double-tap/paid TY passed. Eleven inline/nine existing-server recorded source edits invert to c0c914b8; no historical tests/fixtures/unrelated pages changed; full historical suite not rerun/parity not claimed. External screenshots/log/go-live report delivered.
- [ ] BEFORE live: actual buyer-approved Sandbox capture/guest-card eligibility and receipt email still unverified; configure live pair + TEXT_INTAKE_PAYMENT_MODE=live, deploy checkpoint, bind/activate one-minute worker, verify receiver idempotency/payment-field/task-note/unpaid-branch mappings and operational recovery/cleanup. Existing Meta vendor Lead/Schedule restriction and Hotjar blockers unchanged; Lead code now paid-only, but no actual Events Manager receipt/recording claim. Existing legal pricing language retained; review before launch. CHECKPOINT ONLY; NOT PUBLISHED.

## Remove late How it works; payment stays last — 2026-11-18
- [x] Approved /intake/ only: remove find("w01"), from the active MmdIntakeFlowScreens tail, retain w01 exclusion so it cannot move to the front. Signing now goes directly to final identity/payment, Back returns to signing; separate welcome unchanged. Only one production fragment changed, exact inverse restores3a39384e; all questions/consents/styles/payment code/backend/thank-you97offer/resume/privacy/events unchanged.
- [x] Six new flow/source/progress regressions plus70existing payment service/store/UI tests:76passed0failed; TypeScript/build pass. Dummy-only390x8441440x900 browser QA confirms no overview, direct signing->details/PayPal+card, Back->signing, required validation, no separate Submit, cancel/decline retain answers, one order/double-tap and simulated paid thank-you; final progress visibility preserved. Full historical suite not rerun, frozen old-flow source expectations left untouched. No live charge/patient/SMS/webhook/tracking send, database/config changes, schedule activation or publication. Existing Sandbox/live acceptance and Meta/Hotjar blockers remain as previously documented. Checkpoint only.

## Weight Care intake contrast-only update — 2026-11-18
- [x] Last-loaded intake-only contrast.css: opaque F5F8F7 form surface retaining glass edge/shadow/glow, white controls/options,113A3Aink/8A9895placeholder/13px500labels, green2pxfocus+3pxring, white/selectedE8F4F3cards, filled green/white checks,20pxkeyboard-accessible checkboxes/forced-colors fallback. Revealed only existing DOB Month/Day/Year labels; existing layout/control sizes, questions/flow/signatures/prices/payment/webhooks/tracking/privacy and all other pages/source unchanged. Input validation red remains a52c35, including while focused.
- [x] Explicit 3:1 requirement takes precedence over incompatible pale supplied boundaries: B9C7C4=1.634 and C5D1CE=1.468 versus panel; used758E89=3.283panel/3.508white/3.118selected-tint, hover6B827D and greenfocus/selected>=4.457against adjacent surface. 622 rendered control/indicator checks across33active demo screens at390x8441440x900, no overflow; all5requested before/after screen categories/20viewport screenshots +fullcontact/sign views, nativefocus/redvalidation/multiselect/Spacecheckbox/DOBvisibility/typedstyle/privacy checks passed. Eight new plus70payment tests78passed0failed; TypeScript/build/CSScopy/one-linkwholeHTMLinverse passed. No fullhistorical-suite rerun/overallWCAG claim; old frozen-source tests untouched. No realpatient/payment/provider/SMS/webhook/tracking/testDB operation. Checkpoint only; not published.
## Embedded card checkout; follow saved mode — 2026-11-19
- [x] Last-step $29 checkout now uses PayPal-hosted Number/Expiry/CVV fields with labels and one green Pay $29 button; no wallet/fake fallback or raw card values handled by the app. Required-detail taps invoke existing guidance, invalid cards create no order, concurrent submits share one promise, and hosted fields stay interactive during authentication. Existing capture/status/dedupe/recovery, prices, questions, consent, privacy, $97 video and other pages unchanged. Obsolete Sandbox-only demo wording removed; Live demo guard runs before card submission.
- [x] Saved paypal_settings.mode authoritative over separate env override; selected-mode complete credential pairs only; invalid saved mode/lookup failures fail closed. No setting, secret, mode or database write. Read-only config found Live; real current Live CardFields eligibility true and three actual hosted inputs rendered at390x8441440x900, empty validation false, demo Pay stopped before any order/capture/submission. No card details entered or real charge.
- [x] 86 focused UI/service/store tests and TypeScript/build passed. Mocked Sandbox browser tests: details/card validation, decline/retained answers/status recovery/double-tap one order/strict paid confirmation.13 UI inverse changes plus one banner edit reconstruct4d2f720b; service outside config and prior CSS prefix byte-identical. Recently added payment tests adapted for the approved presentation/mode only; unrelated historic tests/fixtures untouched. Full historical suite not rerun; no actual authorized/captured transaction or compliance claim. Internal QA/proofs outside repo. Checkpoint only; do not publish.
## Inline card layout and cache refinement — 2026-11-19
- [x] Added provider-hosted Cardholder name above full-width Card number; retained Expiration/Security row and green design, exact Pay $29 securely → CTA, no wallet/native card inputs. All four fields finish rendering before Pay enables. Versioned only checkout CSS/API/JS refs with20261119-inline-card-v2 to request new assets instead of previously cached buttons; no publication.
- [x] Seven exact JS inverse fragments plus three asset refs reconstruct3ec72dbc. CSS/services/mode/settings/price29/optional97/privacy/SDKnamespace/all payment callbacks and other pages unchanged. Updated recent card UI mock tests and added16strict inverse/cache tests;106focused tests passed, TypeScript/build/source-dist/threeversionedHTTP200byte checks passed. Actual blank PayPal-hosted four fields at390x8441440x900, reviewed mobile/desktop images, Live demo guard and zero orders/captures/submissions confirmed. Mock Sandbox invalid-details/cards/decline/answer retention/recovery/double-tap/paid confirmation passed. No real card entries/charges/clinical/provider/SMS/storage/setting changes; full historical suite not rerun. External QA images retained. Checkpoint only; do not publish.

## Payment readiness and existing-key reuse — 2026-11-19
- [x] Reproduced missing dedicated payment key/shorter existing JWT causing pre-order storage failure falsely presented as card decline. Latest user direction supersedes secure-input request: no new secret required. Reuse established private-intake application-key derivation with existing >=16-character application policy and payment domain separation for16–31-character JWT; old >=32 JWT/payment override derivation preserved byte-for-byte. Explicit payment overrides still require32 and weak values fail closed; existing private-blob key output unchanged. AES-256-GCM, random IV/AAD, keyed identifiers, durable records/leases/charge dedupe/retention retained. Derivation does not increase entropy; no overall security/compliance claim or login/PayPal setting/secret changes.
- [x] Synchronous no-SQL readiness gates hosted checkout and fresh creates; safe configuration/mode/confirmation errors replace misleading card-decline copy for non-card failures. Fresh config before native card submission, each create including cached reuse, and capture; stale modes/client IDs stop without SDK reload/automatic charge/retry. Exact safe errors survive late SDK failures; unknown error contents never rendered. Four-field markup/CSS and all other intake/payment/clinical/provider/tracking/thank-you code unchanged; three checkout asset versions updated to readiness-v3 only.
- [x] 199 focused readiness/key-reuse/legacy private-blob/service/store/UI/scope tests and TypeScript/build passed. Eight390x844/1440x900 dummy-browser scenarios: unready noSDK, stale mode no submit/order/capture, preserved details/correct backend error, verified mocked capture once despite double-tap. Actual server-loaded existing-key hash/readiness passed without DB operations; public local config configured true29.00USD and currentlySandbox, no secret keys exposed. Earlier read-only Live observation differs from later enabledSandbox; task performed no mode write. Fifteen UI inverse edits/three HTML refs reconstruct71497ac6; full historical suite not rerun, older frozen snapshot tests untouched. No real DB test writes, cards entered, charges, clinical/provider/SMS/webhook/tracking submits, new secret or publication. Checkpoint only; do not publish.

## Force Sandbox for explicit intake demo — 2026-11-19
- [x] Exact `?prefill=demo` pins Sandbox config/hosted SDK regardless of saved Live/Sandbox mode; normal sessions still use the saved setting. Server validation stores demo_mode:true/is_test:true and persisted record-level Sandbox binding; create/OAuth/capture/status/worker recovery never switch a forced demo to Live, even after input redaction or setting changes. Missing Sandbox credentials fail closed, never fall back to Live. Secret values remain server-only; no setting/secret/database migration or write.
- [x] Demo payment capability uses a separate session key, ignores normal/Live incoming capabilities, and all fresh checks request the Sandbox override. Existing four-field markup/CSS/29.00USD pricing/crypto/clinical handoff/video/thank-you/tracking preserved; only three checkout asset versions changed to demo-sandbox-v4. Ordinary fingerprint and stale-mode protections retained. Sandbox success remains test-only with no clinical webhooks/SMS/Lead. Eight client/two transport/three HTML changes invert exactly to dfefb9d4.
- [x] 259 focused tests/TypeScript/build passed, including37 new server/23 new UI/5 scope cases. Eight mocked browser scenarios at390x8441440x900 passed mode flips, missing credentials, separate capabilities, normal Live and single mocked capture. Real server public config currently normal Live/demo Sandbox, both ready29.00USD; real Sandbox SDK/four blank hosted fields passed both viewports (one top-level loader; provider frames also load SDK internally). No real cards entered, orders/captures/payment/DB/clinical/provider/webhook/SMS/tracking test submissions. Existing integration suite13pass/1legacy source-offset snapshot failure, confirmed present atdfefb9d4; old fixture/assertions untouched; no full-suite parity claim. Internal screenshots/proofs external. Checkpoint only; do not publish.

## Confirmation green text — 2026-11-19
- [x] Fixed legacy dark-preference mint-on-white checkout helper text and five visible labels (four card/referral) with solid113A3A/fullopacity; ordinary panel text links0E7C7B. No filter/layout/font/background/wording/button/disabled/error/hosted-field/payment/privacy/route change. Only thank-you.css suffix plus one versioned stylesheet URL in the shared confirmation/legacy thank-you document; existing intake page untouched. Dark-green/white12.425:1 and teal/white5.015:1 versus oldmint1.340:1.
- [x] Six new color/scope regressions plus existing UI/service:77passed0failed; TypeScript/build/CSS copies passed. Four before/after390x8441440x900 light/dark runs: exact text/font/geometry/hidden/error/disabled-button parity, no overflow, solid checkout colors/teal links. Dummy local receipt/blank mock hosted fields only; no payment/provider/SMS/DB/tracking submissions. Broader103pass6legacyMeta-gate expectation failures in unchanged tracking source were documented, not repaired; no full-suite parity claim. Independent selector review completed. Internal screenshot QA external. Checkpoint only; do not publish.

## Exact Tirzepatide landing prototype — 2026-11-19
- [x] Added /Tirzepatide-LP and trailing-slash/static aliases; supplied 4,815,645-byte HTML retained verbatim in client/public/tirzepatide-lp.html (SHA256 853c9a56da1b66e72a108f5470e05cdeb85f3ae816807ef392887ce3d3afc32e). Only additive server standalone handler and React redirect/overlay exclusions; no other page, content, styles, payment, tracking, intake, database, webhook or account-setting modifications. Original fonts, embedded images, placeholder links, copy, pricing and two-phase prototype behavior retained.
- [x] Eight new exact-import/syntax/isolation/ordered-screen/plan/build/dev-prod GET-HEAD route/source-inverse tests passed; TypeScript/build/attachment-public-dist and actual HTTP byte equality/whitespace checks passed. Dummy-only 390x844 and 1440x900 browser runs verified images, plan selection/carryover, all CTA entrypoints, male skips and flagged female follow-ups, BMI/projection, Back, validation, mock checkout/card formatting, Phase2, consents/signature, confirmation, reload reset, empty browser storage, zero provider/tracking/submission requests and no horizontal overflow. Screenshots reviewed outside repo. Original mock card fields/payment-received/file-complete messages remain nonfunctional simulations; no real cards, charges, stored records or clinical submissions. Read-only independent review notes inherited prototype limitations left unchanged per approval. Broader historical suite reported 134 failed/115 passed/4 skipped files and 1302 failed/4400 passed/5 skipped tests; no all-suite pass or baseline-parity claim and no historical-test repairs. Checkpoint only; do not publish.
## Masterclass V3 — copied short variant, 2026-11-19
- [x] Created /masterclass3 by copying actual MasterclassVideoFirst.tsx from /masterclass2, then applying 17 recorded edits only: exact symptom hero, API-enabled UNYMLkd61z8 video, immediate two-link booking section, verified five-statement pricing, repeated bottom CTAs, new metadata and required footer service-area line. Original typography/classes, learn list, bio/photo, Featured In logos, footer and non-price disclosures inherited; no intake/quiz/free-text/$97 offer or payment modal on V3. Original /masterclass and /masterclass2 files and route assignments byte-identical; only App import/route/overlay exclusion added. All other production code, global styles, analytics loaders, payment/clinical integrations and settings unchanged.
- [x] 52 new focused tests passed (8 copy/page/scope + 44 video/controller/API-loader); TypeScript and production build passed. Dummy browser QA at 390x844 and 1440x900 verified exact copy/order/pricing, loaded images, no overflow, both CTAs repeated, six fixed Google/Hotjar events once, no Meta calls and cleanup. Real YouTube API attaches to correct ID and reads duration 3445s; real playback start did not verify under restricted QA network, so milestone/complete evidence is controlled callbacks, not live dashboard receipt or real full watch. No patient/submission/booking/payment/provider actions or analytics delivery. No full historical-suite parity claim.
- [ ] Publishing pending: session has no deployment tool; checkpoint requires WebDev UI/auto-publish to go live. Requested /book-a-visit href currently reaches project 404; preserved as instructed, deferred clarification unanswered, no out-of-scope booking route added. Intended production path https://medmethoddirect.com/masterclass3, not yet verified live. External QA notes/images in /home/ubuntu/masterclass3-qa.
## V3 booking actions — match the existing short source
- [x] /masterclass3 only: both physician CTAs now open the unchanged LpConsultationModal2 with the exact original open/onClose, landingPage="/masterclass" and startAtPayment props. Initial step is contact details, then the existing $50-deposit checkout for a $199 visit. Both guessed /book-a-visit hrefs removed; no new route or flow. Both discovery links already matched the source /care-team-booking same-tab action and remain untouched. All V3 wording, styling, pricing and tracking, original masterclass pages, routing, shared modal and payment components unchanged.
- [x] 58 focused page/action/video tests passed; TypeScript/build passed. Browser checks at 390x844 and 1440x900 confirmed identical source and V3 modal entry DOM, both physician controls, keyboard opening, close/reopen reset, and both same-tab discovery links. Remote analytics/calendars blocked; zero mutation requests and no submissions, payments or bookings. No full historical-suite claim. Checkpoint only; not published.

## V3 — one booking pair with pricing directly below
- [x] /masterclass3 only: removed bottom duplicate booking section and moved the existing unchanged pricing wrapper directly after the top booking section. One discovery anchor, one physician-modal button and one See Full Pricing Details dropdown remain. Pricing component/copy/styles and top booking markup/actions byte-identical; all other V3 content/video/tracking, original /masterclass and /masterclass2, router and shared modal/payment modules unchanged. Two exact reversible source deltas recorded; prior copy/wiring provenance preserved.
- [x] 64 focused single-layout, copy, original-action and video tests passed; TypeScript/build/whitespace passed. Dummy browser QA at 390x844 and 1440x900 verified unique counts, adjacent dropdown placement, default collapsed state, keyboard expansion/collapse, all five unchanged pricing statements, no overflow, exact source-modal entry and close/reopen, and same-tab discovery navigation. Reviewed mobile/desktop screenshots. Remote analytics/calendars blocked; no mutations, payments, bookings or submissions. No full historical-suite claim. Checkpoint only; not published.

## V3 learning label — reference the video above
- [x] /masterclass3 only: change the single pink label from What You’ll Learn to What You Will Learn in the Above Video. Whole-source inverse restores a522634c exactly; no class, heading, checklist, pricing, action, video, tracking, route or other page changes. Pink pill remains in the same style and naturally wraps to two lines on mobile.
- [x] 68 focused label/layout/copy/action/video tests passed; TypeScript/build/whitespace passed. Before/after browser QA at 390x844 and 1440x900 confirms exact text, unchanged computed label styling and learning-section DOM after the single text normalization, seven topics, unchanged heading, one booking pair and one dropdown, no overflow or mutation requests. Screenshots reviewed; remote analytics/video frames blocked. Three prior tests receive only a one-line label inverse at their read boundary; original assertions/registrations and copy fixture intact. No full-suite claim. Checkpoint only; not published.

## V3 full physician story — expandable before footer
- [x] Added a V3-local literal copy of /masterclass's PhysicianProfile after Featured In, immediately before the existing footer. Exact collapsed toggle: Meet your doctor — Dr. Jumana Al-Deek's full story. Full training/pre-medicine/quote/recognition/name, all focus pills and five complete biography sections retained without rewriting; one outer accordion exposes all paragraphs. Only credential pill becomes Menopause Society Certified Practitioner and Licensed in 12 states pill is omitted; DO/Family Physician/board-certified story and existing V3 17-state copy retained.
- [x] Two buttons only at the end inside expansion: same-tab /care-team-booking and callback to the one existing source-prop consultation modal. Top pair/pricing/short introduction/learning/video/logos/footer stay in place and byte-identical; no removed surface pair restored. Exactly one import and one mount invert V3 to829de1b5. Original masterclass/masterclass2/source profile/routing/global CSS/modal/payment/tracker/copy fixture unchanged. Four prior tests have strict reversible read adapters only, assertions/registrations intact.
- [x] Eight new plus prior V3 suites76passed0failed; TypeScript/build/whitespace passed. Browser390x8441440x900320x740: collapsed on load, Enter/Space expand-collapse, full content/no clipping/overflow, expansion-only actions, exact original modal and same-tab intercepted discovery action, existing-section DOM/fonts/colors/widths unchanged. Screenshots reviewed outside repo. No real booking/payment/patient/provider/tracking action; full historical suite not rerun/parity not claimed. Checkpoint only; no publishing.

## V3 membership benefits — existing pricing card only
- [x] Added exactly three paragraphs beneath unchanged $150 pay-as-you-go/$50-month follow-up wording: direct secure messaging with Dr. Al-Deek, medication/dosing management, prescription refills and lab review; additional member video visits $50 each, charged separately; cancel anytime with30days' notice. Existing card/dropdown colors/fonts/style, all previous pricing/disclosures/actions/full bio and both original masterclass pages unchanged. Entire V3 source reconstructs4c09752b by removing the literal insertion.
- [x] Five new plus all prior V3 suites81passed0failed; TypeScript/build/whitespace passed. Two prior test read boundaries strictly reverse only this addition; every old assertion retained. Browser390x8441440x900320x740 exact copy/card placement/collapsed-by-default/EnterSpacetoggle/no clipping/overflow and original surface actions passed, screenshots reviewed. New text contrast10.375:1; cancellation4.806:1. Independent read-only scope review passed; all unrelated tracked files byte-identical. No real booking/payment/patient/provider/tracking action. Full historical suite not rerun/parity not claimed. Checkpoint only; do not publish.

## V3 hero cleanup — four approved changes only
- [x] Removed only Watch Now—Get Answers. text above the embed; combined stacked credits into exact Dr. Jumana Al-Deek, DO · Board-certified family physician · 50,000+ patients seen; reduced only mobile headline clamp to1.125rem/4.8vw/1.25rem; removed decorative radial-pattern layer. Banner/headline/subheadline copy, hero surface/font/padding, desktop headline classes, arrow/animation/video and every later section unchanged. Four exact reversible blocks reconstruct61b4cd49; all unrelated tracked files byte-identical.
- [x] Six new plus prior V3 suites87passed0failed; TypeScript/build/whitespace passed. Only a strict test-read inverse was added to the previous adapter; all prior assertions/tests retained. Before/after browser320/375/390/430/1440: headline3lines at375390430,4atnarrow320, desktop metrics identical; natural credential wrapping, no circular pattern/overflow, exact outside-hero DOM/font/color/width parity after excluding only deleted watch text and development data-loc line annotations. Screenshots reviewed externally; no real booking/payment/patient/provider/tracking operation. Full historical suite not rerun/parity not claimed. Checkpoint only; no publishing.

## V3 patient-count emphasis — original purple/weight only
- [x] Wrapped only 50,000+ patients in the source's exact font-black text-[#7a1e7e] inline span. Same Montserrat/font size, no new line breaks; seen and all other credential text remain normal600/6e5364. Entire page reconstructs046e809d by removing just this span; no other production file/page/action/content changed.
- [x] Three new plus all prior V3 tests90passed0failed; TypeScript/build passed. Strict test-read inverses preserve every old assertion, including older original emphasis. Browser3203753904301440 confirmed122/30/126 color,900weight, inherited13.12px mobile/16px desktop, parent600 unchanged, exact credential text, original headline wrapping and outside-hero DOM/font/color/width parity/nooverflow. Mobile screenshot reviewed; no real video/provider/tracking/booking/payment action. Full historical suite not rerun/parity not claimed. Checkpoint only; no publishing.

## V3 hero — remove banner, deep magenta, free-video sentence
- [x] Removed the complete FREE ON-DEMAND MASTERCLASS gradient banner so the article opens with the symptom headline. Changed only h1 color to9D1768:7.620:1white/7.328:1existingFFF9FB. Subheadline exact final sentence now Watch the free video now. Exact headline/mobile clamp/desktop sizes, hero surface/spacing, original purple900patient span, arrow/video/all below content and every other page/source remain unchanged. Three strict reversible edits reconstructbdcce637.
- [x] Five new plus all prior V3 tests95passed0failed; TypeScript/build/whitespace passed. Only two historical source-read boundaries inverse the separate edits; all prior assertions retained. Frozen before/after browser3203753904301440: article startshero/no banner, exact copy/color, all otherheadline font/size/width/line metrics identical,3lines375390430, original patient style and outside-hero DOM/font/color/width parity/nooverflow. Screenshots reviewed and independent read-only production-scope review passed. No real provider/booking/payment/patient/tracking action. Full historical suite not rerun/parity not claimed. Checkpoint only; no publishing.

## V3 physician credentials — ABOM and MSCP only
- [x] Added one V3-local pair of compact official badge cards after the existing Presented by introduction and before the unchanged family photograph. Exact labels: Board-certified in Obesity Medicine (ABOM); Menopause Society Certified Practitioner (MSCP). Equal desktop cards stack on mobile; official images remain uncropped, undistorted and unrecolored. Added one distinct American Board of Obesity Medicine / Board Certification in Obesity Medicine (ABOM Diplomate) timeline entry; retained separate Obesity Medicine Association training. Hero and all other sections/pages unchanged. Exact import/mount/timeline inverses reconstruct03fae9af; three narrow test-read adapters preserve every previous assertion.
- [x] All101focused V3 tests, TypeScript, production build and whitespace pass. Actual browser390x8441440x900320x740 verifies both badges loaded at900x232/256x256, exact placement/labels, responsive cards, no overflow, initially collapsed full bio, distinct ABOM/OMA entries and keyboard re-collapse. Both storage URLs independently returnHTTP200image/webp; originals intentionally outside repository. Mobile/desktop credential and training screenshots reviewed outside repo. Independent read-only review confirms production scope; its repository-asset concern is resolved by runtime storage checks. QA blocked analytics/video/provider/submission actions; no bookings, payments, clinical/webhook/tracking sends or settings changes. Individual certification is user-reported, not independently verified. Full historical suite not rerun/no full-suite parity claim. Checkpoint only; not published.

## Homepage-only ABOM and MSCP credential treatment
- [x] Root homepage explicitly opts into two compact unboxed credential blocks in the existing trust slot, after50,000+patient proof and before unchanged booking actions. MSCP first / ABOM second, exact labels Menopause Society Certified Practitioner (MSCP) and Board-certified in Obesity Medicine (ABOM); desktop side-by-side/mobile stacked with Montserrat/purple styling and untouched official badge colors/proportions. Replaces the previous single MSCP row, retaining its existing one-time fallback. Adds distinct American Board of Obesity Medicine / Board Certification in Obesity Medicine (ABOM Diplomate) timeline entry while preserving OMA training. Shared MedicalTeam flag defaultsfalse; only homepage opts in. Seven exact production fragments reconstruct39e1a5ab; all other page sources remain byte-identical. Two narrow V3 historical-reader adapters retain every existing assertion.
- [x]137focused tests pass, including10new exact-inverse/labels/order/officialasset/responsive/no-action/ABOMvsOMA/scope cases, shared-component default/MSCP/secondary-action rendering byte-identical to39e1a5ab, existing homepage booking/payment checks, and all101V3 regressions. TypeScript/build/whitespace pass. Before-after actual browser390x8441440x900320x740: exact patient-proof-to-CTA placement, two successfully loaded official images, unboxed responsive layout, separate ABOM/OMA entries, no overflow/errors/mutation attempts, and unchanged protected header/headline/patient proof/booking/later-page DOM/font/color/width. Screenshots reviewed outside repo; independent read-only scope review passed. No patient/provider/booking/payment/clinical/webhook/tracking sends or settings changes during QA. Pre-edit legacy home-pattern run already had215passed88failed historical checks; those old fixtures/tests were not repaired, no broad/full-suite pass or parity claim. Individual certification remains user-reported. Checkpoint only; not published.

## Homepage and V3 full-bio credential pills only
- [x] Added Board-certified in Obesity Medicine (ABOM) as the third credential pill after MSCP in the homepage About Your Physician section and V3 expanded full bio. Homepage existing Licensed in12states pill becomes Licensed in20states only under its existing homepage opt-in; added Licensed in20states to V3 full-bio pills. Original shared default12state pill retained for all other component users. Exact pill text uses normal user-approved spacing. No badge, training-list, hero, booking, state-list or other availability wording changes; no other production pages changed. One exact homepage selector inverse plus two V3 literal-line inverses reconstructb7c5642b; two narrow historical test-reader adaptations preserve old assertions and fail-closed unrelated-change inventory checks.
- [x]133focused tests pass0fail, including8newpill/source-inverse/scope/non-home-rendering/ABOM-vs-OMA/tamper cases, recent homepage credential/booking/payment checks and all101V3regressions. TypeScript/build/whitespace pass. Before-after actual browser home+V3 at390x8441440x900320x740 verifies both exact pills once, ABOM third, no12state pill in these groups, unchanged pill fonts/colors/borders/radii/weight, no clipping/overflow, unchanged other bio DOM after only exact approved pill normalization and expected accordion measured-height exclusion. V3 initially collapsed, keyboard expansion/re-collapse retained. Four final mobile/desktop screenshots reviewed outside repo; independent read-only production scope pass. QA blocked tracking/video/provider/patient actions; no submissions/bookings/payments/clinical/webhook sends/settings changes. License count and certification user-reported; no independent verification or changed licensed-state lists. Full historical suite not rerun/no full-suite claim. Checkpoint only; not published.

## Tirzepatide trailing-slash route cleanup — 2026-11-25
- [x] Approved removal of only the redundant React `/Tirzepatide-LP/` Route; canonical `/Tirzepatide-LP` unchanged. Exact server regex redirects GET/HEAD slash URL with 301, retaining raw query parameters and avoiding Express non-strict redirect loops. Static HTML alias and overlay exclusions preserved.
- [x] Original HTML SHA-256/size and built document unchanged; exact production-source inverses restore a000cbae. All 13 new development/production redirect/scope tests pass; actual preview GET/HEAD, one-hop follow, query preservation and unchanged body verified. TypeScript/build pass. Existing import tests: 7 pass, one historical reconstruction-to-79f2ffbf failure confirmed before this task and left intact; baseline missing-dist failures resolved by build. No full-suite pass claimed.
- [x] Checkpoint only; not published. No DNS/account/tag/payment/intake/content changes or external submissions.

## Tirzepatide preview dropdown follow-up — 2026-11-25

- [x] Respond to the user’s fresh screenshot showing both paths after checkpoint f664a2ba; do not treat the prior route deletion as verified dropdown removal.
- [x] Replace only the remaining App.tsx slash-form URL literal with an equivalent single-trailing-slash normalization for the same two overlay exclusions. No route, page content, style, destination, redirect, or unrelated exclusion change.
- [x] Add a focused equivalence and whole-file inverse regression against f664a2ba; narrowly adapt the two existing route fixtures without removing their assertions.
- [x] Verify 14 canonical redirect tests, TypeScript, production build, and absence of the quoted slash-form page literal from App.tsx and shipped client JavaScript. Original standalone HTML bytes and approved exact 301 redirect remain unchanged.
- Preview dropdown discovery/cache mechanism remains unconfirmed. Available tools expose no page-list editor; a refreshed site screenshot does not prove removal from the user’s Manus dropdown. Save checkpoint only, refresh preview services, and clearly report this verification limit. No publishing.

## Tirzepatide LP Keragon integration preparation — 2026-11-27

- [x] Read the user’s supplied integration requirements; preserve page design, copy, questions, and current flow during audit. No production code has been changed.
- [x] Request KERAGON_TIRZ_LP_WEBHOOK_URL through secure project input. The repeated input was unchanged. Never store the URL in source or logs.
- [x] Add an explicit opt-in non-submitting Vitest endpoint validation. Actual OPTIONS and HEAD requests returned HTTP 403; validation does not pass. No event POST, order, payment, patient submission, PDF upload, webhook delivery, or worker activation has occurred.
- [x] Identify the blocking mismatch: current standalone HTML has ordinary mock card inputs, a prototype disclosure, in-memory state, and a 900 ms simulated processing transition with no payment-processor call. Existing PayPal code elsewhere is scoped to different flows and cannot be reused as a Tirzepatide paid signal without a dedicated integration.
- [x] Identify missing shipping total: the standalone page displays $149 Monthly and $299 3-Month plus shipping, but defines no shipping charge. Medication rows collect name and dose, not separate directions; address line 2 is not separate. Do not invent uncollected data.
- [ ] Resolve processor/shipping choice and obtain a passing supported endpoint validation before implementing the paid/completed event integration.
- [ ] Implement and test the authorized dedicated order persistence, verified payment hooks, private PDFs, two event outbox, retries, admin actions, and contact-only 24-hour reminder/resume mechanism after blockers are resolved. Save checkpoint only; do not publish or activate a new production worker before deployment.

Official trigger setup source: https://help.keragon.com/hc/en-us/articles/26592306434578-Using-the-HTTP-Webhook-Trigger — Keragon trigger activated by publishing its Keragon workflow, samples viewed in Runs/Outputs. This does not authorize website publication. HTTP 403 cause for this particular URL remains unestablished; unsupported non-POST methods are a possibility, not a verified diagnosis.

## Tirzepatide same-processor checkout preparation — 2026-11-27
- [x] First inspect actual published /masterclass3 checkout without advancing beyond blank contact entry: public config HTTP 200, PayPal, Live; published bundle confirms inline PayPal Advanced Card Payments / Card Fields. No live order, capture, card input or booking. Both existing saved Sandbox and Live credential pairs present; no new processor/account/credentials or global-mode change.
- [x] Prepare dormant dedicated PayPal service: server prices 14900/29900 cents; shipping required with no default; exact capture/order/currency/total binding; stable idempotency IDs; immutable snapshots; capabilities; GET reconciliation; sanitized receipts/errors; live non-test paid-event preparation only. Production encrypted store is NOT implemented; Sandbox/test captures do not queue patient events.
- [x] Prepare dormant same-SDK NumberField/ExpiryField/CVVField bridge: secure containers, synchronous busy locks, exact decline text, parent/server verification before success, no card-value reads, trackers, logs or browser storage. No SDK loader, page/button wiring or API registration.
- [x] Prepare strict Phase 1 validation, E.164 phone, computed BMI, exact-question readable summary and paid mapper rejecting test/Sandbox/declined or mismatched-total references. Uncollected apartment/unit information remains empty, never invented.
- [x] 164 focused mocked tests pass: 25 model, 112 payment, 27 Card Fields. Existing opt-in non-POST Keragon validator skipped on default run; earlier 403 unresolved and no delivery validation claimed. Whole-project TypeScript and production build pass. Original/built HTML SHA256 unchanged: 853c9a56da1b66e72a108f5470e05cdeb85f3ae816807ef392887ce3d3afc32e.
- [x] Existing tracked app/pages/HTML/routes/clinical flows/payment flows/tracker code/schema/global settings untouched. Only six new dormant source/test files, report and this append-only log. Checkpoint only; no publishing or new worker activation.
- [ ] Obtain shipping amount/rule: flat fee, plan/state rate table or existing carrier-rate service. No zero or invented fee; unit-test fees are fixtures only.
- [ ] Implement encrypted durable order adapter/API; wire secure fields and authoritative capture; handle definitive-decline new-attempt recovery without replaying uncertain captures. Run actual merchant Sandbox field/decline/success tests and provide screenshots plus captured-total evidence. Current tests are MOCKS, not actual Sandbox captures.
- [ ] Complete original Keragon/Cerbo work: Phase 2, four private 24-hour signed PDFs, durable two-event delivery/retries, admin test/resend, and contact-only GHL 24-hour reminder/one-time resume. No Keragon/GHL samples or PDF uploads; no expiry acceptance claim. This preparation checkpoint is NOT a working payment/webhook funnel.

## Tirzepatide LP integration — 2026-11-27 UTC; CHECKPOINT ONLY

- [x] Reused existing PayPal Advanced Card Payments/Card Fields and saved Live/Sandbox credentials; read-only published /masterclass3 mode Live. No Live order/card/capture/booking or global mode/account/secret change.
- [x] Isolated inline hosted fields/tRPC checkout, frozen server medication+shipping totals, strict capture/UUID binding, stable IDs and encrypted cross-process durable records. Exact decline/safe retry/medical completion/restore/resume. No application raw-card reads/storage/logs/webhooks/trackers.
- [x] Exact17-state ACTIVE-only routing/fees and editable shipment/vial defaults/admin timestamp; pharmacy-free patientquotes, bothplan shipping+total formulas and exactunserved block. Other intake state list unchanged. Only2newtables; reviewed/applied0020new-table migration.
- [x] Live-only paid/medical events, full medical/consent/signature validation, private encrypted PDFs/HMAC exactly24h/no-store/no-referrer. Durable outbox10s timeout+3retries60/120/240s/preparation-failure recovery/four-attempt safe status+UUID terminal logging/admin failed+queue-only Resend; detached network/PDF work and successful-event dedupe.
- [x] Protected Settings→Tirzepatide LP routing/order/failed/test controls. Admin sample request durable exactly-once attempted POST/event/no real payment/visibly NO REAL PAYMENT PDFs. Contact-only GHL24h reminder/tag/random one-use generic /resume fragment/hashlookup/24hexpiry prepared; no health/PDF/signature fields.
- [x] Actual18/18 Sandbox state×bothplan create/GETtotal/customID tests passed; eachrepeat sameID/zeroextracreates. California BOTHplans zero provider requests/orderrecords. Dummyrecords preserved.
- [x] Actual official Sandbox INSTRUMENT_DECLINED header in localhost-only QA harness:422/exactdecline/stayscheckout/noReceipt/addresspreserved/retryenabled, then201 capture174.00USD/shipping25.00. UUIDe28821e0-9958-4b5e-a418-093f96f5bb26/order0B507549UG829591X/capture5VF6734403065451D. Harness stopped; no productionflag/account change.
- [x] Ordinary preview Sandboxcapture174.00/shipping25.00 without harness/RPCinterception:UUID211db97a-f57b-4924-b762-24f6d1953c90/order76U017412E613190E/capture3VH487043B961370N; fullPhase2+3consents+typedsignature→v-confirm. Actualdurableread confirmscompletedmedicalsaved/noSandboxpatientoutbox/deliveries. FailedpreliminaryAPIwait/invalidsyntheticexpiry notcounted; normalmaskedfieldkeystrokesresolvedQAentry.
- [x] Authorized adminpair ONCE:UUID311b50cc-56bc-4a8c-8787-a1f0cc53ec77, Keragon204/204,4PDF200/applicationPDF/privateheaders/visibleADMIN SAMPLE-NO REAL PAYMENT. Separate valid-signature expireddummy404;activefourlinks untouched,expireNov28~18:00UTC. FullJSON/PDF/mappinghandoff deliveredoutsideproject; nofreshresend.
- [x] Final582focusedtests/12files, wholeTypeScript, productionbuild and whitespace passed. No fullhistoricalsuite claim. Actual390x844 fields/decline/payment/medicalcomplete/summary/plans/unserved screenshots reviewed/nooverflow; finalsummarypriceclip corrected. Initialwholefunneldata-hj-suppress/no newMeta/Hotjar; actualdummyrequestdomains preview/PayPal/telemetry/fonts only. Neutral lp_state_unserved hook prepared for existingwindow.hj non-demo; noactiveLPHotjar/eventreceipt/QArecording/privacycertification claimed.
- [x] Finished processor/integration report saved in docs; exactdummyJSON/PDF/Cerbo mappinghandoff outsideproject.204meansacceptedPOST,notconfirmedCerbo patient/task/document creation. Documentedactionnames used; new-fileuploadaccountcheck stated.
- [ ] Post-publication ONLY: one-minute managedHeartbeat /api/scheduled/tirzepatide-lp, persisttaskUID/enable dedicatedconfig. NO croncreated/activated; automaticretry/reminder execution OFF untilactivation. OwnerKeragon dedupe/map/testclinicaltasks+4uploads/correctchart; GHL contact/tag/resume workflow. No actual24h GHLdelivery/Cerbo-side creation claim.
- [ ] Confirm provisionalquarter1shipment/3vials if fulfillmentdiffers beforepublication.

No publication. Otherpages/designs/questions/paymentsettings/webhooks/globaltrackers/credentialpairs unchanged; isolatedLP infra/newtables/buildhook/admin tab only.

## 2026-11-27 — Private Tirzepatide simulated demo (checkpoint only)
- [x] User selected fast walkthrough with prefilled simulated checkout; no actual PayPal Sandbox capture required. Preserved normal patient payment configuration and secure Card Fields.
- [x] Added server-signed random 90-day secret capability, admin-only Generate/Open/Copy controls, strict page/RPC validation and expiry, private header transport, early query removal, single-use closure handoff and demo-only provider/tracker CSP. No new secret/account/table/config or schedule.
- [x] Complete Demo Patient prefill, two medications, conditional dummy details, three consents and typed signature; auto-open first question; persistent DEMO DATA — SANDBOX banners; noneditable dummy card with explicit simulated/no-charge notes. All 14 embedded media assets preserved byte-identical. Normal design/questions/flow unchanged.
- [x] Isolated encrypted durable simulation records, test/sandbox/demo flags, stable/idempotent state, separate simulation completion and explicit unverified receipt/null capture. Zero provider attempts; no verified payment/outbox/deliveries/PDFs; never worker-due. Real capture/status/retry/restore/resume paths reject synthetic records; secret demo cannot resume real records.
- [x] Actual Chromium390x844 and1440x900 completed all28applicable screens without typing; banner every screen/landing; GAmonthly174(25shipping), MImonthly179(30), VAquarter389(90), CAunserved blocked; selected screenshots reviewed; no overflow/page/console errors.
- [x] Actual unmocked browser request inspection: preview+Google fonts only; no PayPal/Keragon/GHL/Spruce/Meta/Hotjar/Contentsquare; no card values in API bodies; no token in subsequent URLs/referrers/DOM/storage/logs; static would-send diagnostics. No frames/tracker calls. Read-only checks of both final QA records confirmcompletedmedicals/2meds/3consents/dummysignature andzero provider/outbox/delivery/PDF/worker eligibility.
- [x] Actualinvalid/blank/duplicate/unsignedlegacy/correctlysignedexpired linksHTTP403; anonymous issuanceHTTP403; normalpageHTTP200/originalheaders/closedfunnel/emptyfields/nobanner.
- [x] Final861focusedtests/18files, wholeTypeScript, productionbuild/generatedtransport/sourcebuiltHTMLmatch andwhitespace passed. No fullhistoricalsuite claim. Ownerlink issuedprivately outsideproject;90dayexpiry2027-02-25T20:12:59.211Z; usage/safety/QA documented in docs/tirzepatide-demo-walkthrough.md.
- [ ] Ownerpublication required before live-domain demo works; do not publish in this task. Historical workeractivation/clinicalmapping/provisionalquartercount items remain unchanged and pending.
No real payment, booking, live patient submission, external clinical/tracking message, fresh Keragon sample, schedule activation, or publication. Other pages/paymentcredentials/globalmode/webhooks/globaltrackers unchanged.

- Open `?prefill=demo` demo mode added (checkpoint only, not published): page gate, open header marker limited to simulation procedures, rate limit, tests and docs updated.

- Tirzepatide LP transport script URL versioned (?v=f47de704) so browsers that cached the pre-open-demo script for up to 90 days fetch the new one.

- Demo `&keragon=1` option added (signed-token links only): sends fixed dummy TEST- events to Keragon; actual run returned 204/204. Checkpoint only.

## 2026-11-30 — Tirzepatide LP privacy preparation (checkpoint only)
- [x] Owner-confirmed Hotjar site6736717; capture and forwarding hard OFF until owner masking confirmation. No duplicate loader/dashboard access/activation.
- [x] Initial and generated legacy Hotjar + Contentsquare masks: whole funnel/screens/answer groups/plan-card and radio parents/checkbox rows/inputs+labels/summaries+totals/shipping/medical/consents/signature/echoes; masked secure PayPal parents; no own card inputs/iframe-recording/unmask exceptions.
- [x] 40 fixed LOCAL event names only; immutable OFF helper; no tracker/network/storage/data-layer/identify calls. Fixed payment callbacks cover secure-frame Enter without changing payment verification/retry/busy behavior; uncertain is not definitive failure; successful completion once.
- [x] Early one-shot demo/resume capture and URL scrubbing. Route-scoped normal-document tracker-blocking CSP retains app/fonts/PayPal; stricter demo CSP unchanged. Other pages/shared GTM/global payment mode/clinical payloads unchanged.
- [x] All971focusedtests/20files,wholeTypeScript,productionbuild/whitespace passed;static copy/design parity except masks/new-script whitespace;exactCSS/all14media;generated/builtfilesmatch.
- [x] Actual390x844open/1440x900signed dummy flows complete28applicable screens;148maskednodes;Back/validation/plan/unserved/payment/submission sequence;zero provider/clinical/ad/trackerrequests ortrackerAPIcalls. Simulation only,noKeragon-sendoption/noactualpayment.
- [x] NormalemptyfieldsexistingLivePayPalSDK initialized3visiblecrossoriginsecurefields+3hiddenblankhelperframes;zeroorder/capture/trackerrequests;nocarddataentered/modeunchanged. PreviewCSPblocksoneevalattempt,noapp errors;policy notweakened.
- [x] Usage/eventmap/localsequence/vendorreferences/limitations in docs/tirzepatide-lp-privacy.md;openpreview ?prefill=demo handoff. No maskedrecording claimed:capture/forwardingOFF;ordinarydemoexcludedfromfuturecapture;recordeddummyQA requiresseparate explicitauthorization.
- [ ] Owner review/confirmation and separate activation pending. No publication;existingworker/mapping/businesspendingitemsunchanged.

## 2026-11-30 — Controlled Tirzepatide Hotjar dummy QA (checkpoint only)
- [x] Explicit owner exception only: seven-day domain-separated HMAC hjtest capability bound to the exact signed demo; private POST headers, one-shot query/hash scrub, <=30-minute document deadline, no public issuer/new secret, invalid/open/duplicate/resume/Keragon conflicts fail closed.
- [x] Normal visitors and ordinary open/signed/admin demos remain OFF. QA permits only dummy simulated info/quote/checkout/completion; provider/admin operations denied, dummy identity/medical guards, optional Keragon test send disabled. No PayPal, Keragon, GHL, Spruce or Meta send/charge.
- [x] Separate QA recorder requires server authorization + dummy-ready + exact dummy identity + masked root + clean URL; one existing site6736717 loader. Free text/contact/date/measurements/signature readonly before capture; fixed choices remain interactive; compact QA notice/teal End control. End/reload/expiry returns fresh ordinary demo OFF.
- [x] 40 fixed neutral names + qa_masking_test only, no event properties. Existing local helper unchanged OFF. Migrated vendor automatic replay-link identify blocked even on API replacement. Legacy/migrated queue readiness prevents startup tag loss; no second Contentsquare tag/global dashboard setting.
- [x] Actual390x844 simulated28-screen flow:11 tracker requests, scripts/settings200, pageview/events204, initialrecording/resource200; gzip/base64/plainJSON inspection finds qa_masking_test once, whole funnel root has no children/content, no tested dummyidentity/contact/DOB/address/medication/signature/capability/replay-link attribute. Requests also carry publicmarkup/cleanURL/device/vendor-session/interactionmetadata, not events-only. No dashboard replay review or clinical privacy approval claimed.
- [x] Actual normal/open/signed documents zero tracker/providerrequests;6 invalid/conflicting QA combinations403; End returns hj undefined/OFF. Eval remains blocked, no app errors. ExactCSS/all14media preserved. Focusedtests/TypeScript/build/whitespace and source/bundle parity checked before save.
- [x] Usage, event map, request findings and owner-review limitations updated in docs/tirzepatide-lp-privacy.md. Private capability/link kept outside repository, expires2026-12-07T19:18:21.317Z. Other pages/sharedGTM/globalpaymentmode/clinicalflow/pendingworkers unchanged.
- [ ] Owner opens private preview link and reviews qa_masking_test in current Contentsquare/Hotjar Recordings; real-visitor recording remains OFF until a separate explicit decision. CHECKPOINT ONLY; DO NOT PUBLISH.

## 2026-11-30 — Tirzepatide Contentsquare migration confirmation (checkpoint only)
- [x] Owner-confirmed existing Hotjar site6736717 → Contentsquare tagdc18ea178ab55/project1125048/MedMethod Direct Replays. Current official masking docs confirm data-cs-mask; migration FAQ confirms inherited data-hj-suppress. Actual release15.285.0 recognizes both selectors; whole-funnel payload retains both and has no children/content. Replay descendant interactions are suppressed, but heatmap/Zoning analytics metadata can remain; no clinical privacy approval claim.
- [x] Read-only audit found no uncovered sensitive subtree or duplicate loader; all sensitive controls and answer containers have direct/inherited dual masks; dynamically generated medication/detail controls masked before insertion. No tag/mask/config redesign, new provider or dashboard setting.
- [x] Repeat runtime exposed an intermittent missing initial QA marker despite activated hj.q. Scoped fix queues documented afterPageView readiness callback before the same loader, ignores its entire context and requires callback plus migrated queue activation. Legacy readiness retained; no native page-event send or duplicate events, identify/property guard unchanged. Recorder cache key546dbcd4 only other production edit.
- [x] Actual post-fix390x84428-screen dummy walkthrough:12 tracker requests only static.hotjar.com/content.hotjar.io; original loader and migrated bootstrap once; all collection POSTs project1125048;34 applicable neutral names once each, qa_masking_test first, final signature/submitted/nextsteps included. Custom objects name/type/timestamp only. Gzip/base64-gzip/plain JSON inspected; tested dummy values/capabilities/replay-link user attribute absent. Initial recording200 and pageview/observed event204; final beacons inspected, not every exit response awaited. No PayPal/Keragon/GHL/Spruce/Meta/clinical/marketing sends or charge.
- [x] Post-fix normal/open/signed recordingOFF and6invalid/conflicting QA403 rechecked. End returns fresh ordinary demo hj undefined/OFF. Eval stays blocked, no app errors.1088focusedtests23files/TypeScript/build/whitespace pass. Source-built parity; exact HTML inverse except8-character QA cache key, CSS/all14images unchanged. Five scoped paths only including guide/test/append-onlytodo; secrets outside repo, otherpages/clinical/payment/globalGTM/pendingworkers unchanged.
- [ ] Owner uses existing private preview link, filters qa_masking_test in Contentsquare → MedMethod Direct → Replays and reviews actual replay masking/interactions. Dashboard visibility and clinical masking approval not claimed; no real-visitor activation. CHECKPOINT ONLY; DO NOT PUBLISH.

## 2026-11-30 — Approved /masterclass4-only copy (checkpoint only)
- [x] Duplicate actual current Masterclass3 code, not a rebuild. Exact inverse of 17 scoped deltas reconstructs source. V3/original pages, full bio/credentials, modal, CSS/HTML and original video tracker unchanged by protected hashes. App adds only V4 lazy import/route/source-equivalent overlay exclusion; correct V4 canonical/og URL.
- [x] Host the supplied original MP4 in existing project-managed storage: /manus-storage/public/dr-al-deek-hero_f3d8fec2.mp4. Exact upload/download byte match; 51.4s, 720×720 H.264/AAC, 2,152,761 bytes. Original outside repository; video/mp4 byte ranges verified. Same hero text/frame/arrow, object-contain prevents cropping; autoplay/muted/playsinline/controls on, no loop. No Muse hotlink or repository media.
- [x] First filled CTA exact BOOK YOUR FREE DISCOVERY CALL and https://medmethoddirect.com/care-team-booking. $199 secondary outlined CTA, exact subtext, existing contact-first modal, all inherited buttons and entire pricing source/render unchanged.
- [x] Six exact hormone-therapy checklist items/paragraph, WHY WOMEN START HORMONE THERAPY / Feel Like Yourself Again., same checklist styling. V4-only mobile fixed bottom discovery CTA with safe-area/footer clearance, desktop hidden. Non-autoplay standard UNYMLkd61z8 section after existing full bio and immediately before footer; no FAQ or existing-section move.
- [x] V4-only pageview-lifetime HTML5 helper sends exact static event/title/percent dataLayer objects: start0, progress25/50/75, complete100 once each, replay deduped. Actual played-range union avoids seek-only/overlap inflation; no new tags/providers/identifiers/tag configuration.
- [x] All 47 new tests plus 44 unchanged V3 video tests pass (91); whole TypeScript/build/whitespace, copy/App inverses, protected hashes and compiled asset checks pass. Actual 390×844/1440×900/320×740: autoplay/controls/muted/inline/no loop, hero/frame parity, six benefits, original pricing/bio/modal, inherited assets loaded, full YouTube, mobile footer clearance/no overflow, desktop bar hidden/no errors. Actual full playback sends all five exact markers once; replay/unmute after real gesture work without duplicate markers. QA blocks provider/tracker hosts and non-read requests; no contact/booking/payment/provider submission. Historical hero-suite run 102pass/3fail only old App equality assertions (previous Tirzepatide cleanup plus V4 addition); tests left untouched, no full-history-suite claim.
- [x] CHECKPOINT ONLY — do not publish. User handles review/publication separately. Unrelated todos, other pages, real-visitor Tirzepatide recording OFF, payment mode/secrets/integrations/workers unchanged. Browser/user policy can still prevent autoplay; controls remain available.

## 2026-11-30 — Approved /masterclass4 landscape hero source swap (checkpoint only)
- [x] Download supplied landscape MP4 unchanged and host in project-managed storage: /manus-storage/public/dr-al-deek-hero-wide_a37482b2.mp4. H.264 1280×720 30fps/AAC, 51.466667s, 3,952,504B; hosted bytes exactly match downloaded original SHA256609e7a1c94ec1b1ee7952a7b6a64add54f5124fd4bef27efd18992b23a75f133. No Muse hotlink/repository media. Old original left intact.
- [x] One production line only: HERO_VIDEO_URL in Masterclass4.tsx. Exact URL inverse reconstructs full d898dd8f page bytes; native element/frame/autoplay/muted/playsinline/controls/no-loop/object-contain and all handlers unchanged. Entire V4 tracker, App, V3, shared bio/modal/other production files unchanged. Existing fixture/media expectation updated and added exact V4/fixture inverse plus tracker/App parity test; no weakened assertions.
- [x] 92 focused tests pass (22 page+26 unchanged V4 tracker+44 unchanged V3 tracker); whole TypeScript/production build/whitespace/compiled media reference pass. Actual 390×844/1440×900/320×740 confirms 1280×720 playback, original hero/frame parity, unchanged benefits/pricing/bio/modal/full-masterclass/sticky/footer/no-overflow/no page errors. Reviewed mobile/desktop hero screenshots. Real full played range0–51.466667 emits unchanged title and exact 0/25/50/75/100 events once; replay adds none. Source tracker unchanged byte-for-byte. No bookings/payment/contact/provider submissions; responsive QA blocks provider/tracker hosts/nonread requests.
- [x] CHECKPOINT ONLY — no publishing. All other page content/style/behavior and unrelated historical todos remain unchanged.

## 2026-11-30 — Approved /masterclass4 brand gradient and native looping (checkpoint only)
- [x] From saved landscape checkpoint ea37efab, edit V4 page only plus new V4-local loop adapter; shared bio, /masterclass3, App, global styles/HTML, modal and existing trackers stay byte-identical. Exactly seven reversible page deltas reconstruct entire baseline; no original copy or class strings changed. Historical V4 assertions preserved through strict exact inverse, not loosened.
- [x] Exact left-to-right #E2388E → #7A1E7E background-clipped text on hero headline, Feel Like Yourself Again. and Watch the Full Masterclass. Same gradient/white text on booking, expanded-bio and mobile discovery controls and all six check badges. Secondary visit outlines/text and narrow eyebrow labels Deep Purple; price/body paragraph colors unchanged. One continuous #FDF2F8 → white vertical wash behind headline and video with no geometry changes. New CSS entirely V4-descendant scoped; shared bio unedited. Readable fallback/forced-color text retained.
- [x] Retain exact landscape managed MP4 from ea37efab, autoplay/muted/inline/controls/object-contain and hero frame; enable native loop. MDN documents looping suppresses ended, so V4-local timeupdate/seeked bridge delegates genuine full played-range end-to-start completion to unchanged tracker.onEnded; no seek-only false completion or repeat events. No new analytics payload, tag, provider or configuration. Tracker file/event names/title/thresholds/dedupe unchanged.
- [x] All126focusedtests/5files pass:22frozenV4page+8brand+26loopadapter+26unchangedV4tracker+44unchangedV3tracker. Whole TypeScript/production build/whitespace pass. No full historical-suite pass claim; unrelated historical todos untouched.
- [x] Actual before/after390×844/1440×900/320×740: every original selected heading/paragraph/button/link/video/section/badge copy/class/href/font/padding/border-width/geometry record identical in collapsed, pricing-open and bio-open states. Computed exact gradient text/buttons/checks, visit outlines, eyebrows and continuous wash pass. Both visit buttons still open same modal without submission; pricing, collapsed bio, nonautoplay full YouTube, footer clearance/mobile-only sticky and V3 colors unchanged. No overflow/page errors. Mobile/desktop screenshots reviewed outside repository.
- [x] Actual natural1x native playback at390×844 and1440×900 each completes two full loops without seeking, simulated events or ended events. Exact five original dataLayer event/title/percent objects0/25/50/75/100 fire once total, including completion after first native wrap; playback continues after second wrap. QA blocks provider/tracker hosts and nonread requests; no patient/contact/booking/payment/provider submission.
- [x] Published read-only baseline still served old square asset; owner expressly approved retaining newer landscape checkpoint. CHECKPOINT ONLY — NO PUBLISHING. Other pages, integrations, secrets, payment mode, workers and Tirzepatide real-visitor recording OFF remain unchanged.

## 2026-11-30 — /masterclass3-only 50/50 landing-page split (checkpoint only)
- [x] Sole production change Masterclass3.tsx: small lazy-module IIFE runs before V3 content renders, exact /masterclass3 path guard. split=off bypasses before any cookie read/write/random draw/redirect, including existing B cookie. Otherwise read exact mc_split; valid A stays, valid B uses location.replace to /masterclass4. Missing/invalid cookie receives Math.random()<0.5 A/B, root Path=/, Max-Age 30 days, SameSite=Lax and Secure on HTTPS. Existing assignment is not renewed or rerandomized. Cookie/browser API restrictions fail safely to the existing page.
- [x] Redirect concatenates raw window.location.search without URL parsing/reserialization, retaining parameter order, fbclid/UTM values, duplicates, blank values, plus signs and percent-encoding case exactly. Fragment also retained. Tiny guards suppress V3 content and its optional YouTube API initialization while B navigation is pending, avoiding content flash. No copy/classes/design/layout/pricing/modal/tracker/actions changed for stay/bypass visitors.
- [x] Three exact addition-only inverses reconstruct the complete 74e2d90c V3 source. V4 page/loop adapter/tracker, other pages, shared bio/modal, App, global CSS/HTML and existing production files byte-identical. Compiled mc_split logic appears only in the V3 lazy chunk, never the V4 chunk. No new analytics event, tag/config, integration, secret, worker, payment or booking change.
- [x] New strict test-only inverse helper/fixture and three reader-seam adaptations preserve original V3/V4 frozen assertions and protected hashes; no fixture hash replacement, broad source stripping, old assertion removal or App-history repair. Exactly8scopedpaths including append-onlytodo; one production path only.
- [x] 162 focused tests across6files pass, including36split/scope/inverse tests plus existing V4 page/brand/loop and unchanged V3/V4 tracker tests. Whole-project TypeScript, production build and whitespace checks pass. Additional legacy V3 run47pass/10fail, all frozen historical App equalities referencing prior V4 addition/Tirzepatide route cleanup; actual App remains byte-identical to74e2d90c. Left those old assertions unchanged; no full historical-suite pass claim.
- [x] Actual Chromium390×844 and1440×900:20cases total across fresh A/B, existing A/B, bypass with none/A/B, and direct V4 with none/A/B. Exact raw attribution+fragment preserved, first-party30-day/root cookies verified, stored/bypass cookie objects unchanged, assignments sticky on refresh/revisit, B content never mounted before redirect, back returns prior page rather than trapping, direct V4 never writes cookie or redirects. Provider/tracker hosts and nonread requests blocked; no contact/booking/payment/provider submission. QA evidence outside repository.
- [x] CHECKPOINT ONLY — NO PUBLISHING. All unrelated historical todos and Tirzepatide real-visitor recording OFF unchanged.

## 2026-11-30 — /masterclass4-only exact hero subhead copy change (checkpoint only)
- [x] Sole production delta is one text line in Masterclass4.tsx: replaced original estrogen/free-video subhead with exactly "Is hormone therapy right for you?". Same paragraph attributes/classes/position, no styling/typography/color/layout-code/behavior changes. Exact one-line inverse reconstructs the entire 88109cbd V4 source. V3 including its original subhead and split script, all other pages, App, global styles/HTML, media/tracker/loop/modal/bio helpers unchanged.
- [x] Six new strict current-copy/scope/inverse tests plus narrow exact-line test-only inverse and three historical-reader/scope seam adaptations preserve all original assertions/hashfixtures. 168 focused tests across7files pass; whole TypeScript passes. Browser390×844 and1440×900 verifies exact new V4 text, identical computed font/size/weight/line-height/spacing/color/class/subhead x/y/width, unchanged video source/contain/autoplay/mute/inline/controls/loop; V3 bypass retains exact old text. No overflow/page errors. Shorter text naturally reflows without CSS/layout edits. Provider/tracker/nonread requests blocked, no submission/booking/payment.
- [x] CHECKPOINT ONLY — NO PUBLISHING. Unrelated historical todos, integrations/settings/secrets/workers and Tirzepatide real-visitor recording OFF unchanged.


## 2026-11-30 — /care-team-booking-confirmed-only optimization (checkpoint only)
- [x] Sole production change: client/src/pages/CareTeamBookingConfirmed.tsx. Page-local left-to-right #E2388E→#7A1E7E headline/masterclass headings and white-text primary buttons; Deep Purple eyebrows/accents; soft #FDF2F8→white top wash. Original headline, What to expect paragraph/disclaimer, appointment-confirmation guidance, read-more text/href and phone text/tel preserved. Exact approved reply-1 highlighted box replaces the prior plain reminder. Existing guarded dataLayer effect and Helmet metadata remain byte-identical.
- [x] Investigated existing provider handoff: verified completion navigates to bare /care-team-booking-confirmed; fingerprint/calendarId only, no consumed or persisted appointment date/time. Existing query/referrer redirects and early query/hash privacy scrub unchanged. No provider/booking/privacy changes or invented appointment date/time.
- [x] Honest manual calendar fallback: initially blank native datetime-local input copied from visitor confirmation; explicit device time-zone label. Validate local components and refuse invalid/nonexistent/ambiguous DST times rather than guess. Google opens a safely isolated Calendar TEMPLATE draft with title MedMethod Direct Discovery Call and entered start/end UTC stamps, exactly 15 minutes. Apple generates/downloads CRLF private .ics containing VERSION/PRODID/UID/DTSTAMP/DTSTART/DTEND/SUMMARY; visitor opens/reviews/adds it. No automatic event save, new app API, PHI/contact/booking identifier, or persistent datetime storage. Both data-hj-suppress and data-cs-mask on the initial input/label/error parent and input; no new analytics calls or live replay masking claim.
- [x] Exact BEFORE YOUR CALL eyebrow, Watch Dr. Al-Deek's Masterclass heading and requested explanatory sentence; same UNYMLkd61z8 youtube-nocookie responsive embed as V4, no autoplay/API tracking. Required order retained through read-more CTA, phone and minimal page-local copyright footer.
- [x] 14 new current-page/scope/calendar/UTC/DST tests plus narrow old h1/reminder assertion updates. Frozen fixtures/helpers and unrelated tests untouched. Final 160 focused tests across 11 files pass, including unchanged detached legacy-calendar, provider verification, redirect/privacy, Lead bootstrap/retirement and care-team pixel tests. Whole-project TypeScript, production build and whitespace pass. Additional metaScheduleBooking run has 93 passes and one pre-existing frozen client/public/meta-lead.js SHA mismatch; that asset is byte-identical to 3a1a4d23. No full historical-suite pass claim or unrelated fixture repairs.
- [x] Actual Chromium 390×844 (America/New_York), 1440×900 (UTC), 320×740 (Asia/Kolkata) checks pass: exact copy/links/order/computed gradients/white buttons/clean URL, initially blank input, both blank-button validation/focus, native-segment keyboard navigation/focus rings, correct Google draft target and actual .ics download with entered time-zone conversion and 15-minute duration. Three downloaded dummy files inspected; Google target intercepted only, no external event saved. YouTube poster/player inspected without playing/autoplay. No overflow/page errors; screenshots reviewed. Provider/tracker hosts and nonread requests blocked; no bookings, charges, contact/provider submissions or messages. QA files outside repository.
- [x] Complete tracked-production byte comparison confirms all other pages, App/global CSS/HTML, V3/V4 code/media/tracking, care-team booking/provider/privacy, integrations/settings/secrets/workers unchanged. Exactly four scoped repository files: one production page, two tests, append-only todo. All unrelated historical todos and Tirzepatide real-visitor recording OFF remain unchanged. CHECKPOINT ONLY — DO NOT PUBLISH.

## 2026-11-30 — Care Team automatic appointment calendar handoff (checkpoint only)
- [x] From 8f57272b, exactly two production pages: CareTeamBooking.tsx completion handoff only, entire JSX byte-identical; CareTeamBookingConfirmed.tsx calendar logic/conditional instruction only, all noncalendar markup/styles/Helmet/original tracking effect unchanged. V3/V4, other pages, shared helpers/global HTML/CSS, integrations/settings/secrets/workers untouched.
- [x] Current public HighLevel config is 15-minute Care Team, RedirectURL to https://medmethoddirect.com/care-team-booking-confirmed; existing iframe redirect=false suppresses provider top navigation after completion, so existing parent listener owns bare-path redirect. Current source posts five-part set-sticky-contacts/_ud appointment payload before fingerprint/calendarId-only msgsndr-booking-complete. No guessed redirect merge fields or HighLevel setting changes.
- [x] Extract validated start/end only from exact origin/frame; bind transient in-memory fingerprint to unchanged verified calendar completion within two minutes, reject clock rollback/dedupe. Sticky alone never redirects/arms Lead. Only version/start/end/expiresAt stored in ten-minute sessionStorage handoff; no contact/fingerprint in NEW storage or query. Storage failure retains redirect. Supports proven English browser-local 12h/24h and explicit-offset ISO; invalid/unknown/ambiguous/nonexistent local times retain manual fallback.
- [x] Confirmation pure validated initial read then mount cleanup avoids StrictMode destructive-initializer issue. Prefills existing field in displayed device zone; uses exact UTC instants/actual end until manual edit. Missing end plus15minutes; edits restore original manual parser/15minute duration. Google draft/actual ICS generic title unchanged; original blank/manual wording/validation/focus/masks retained if no valid handoff. No new API/tracking/booking identifiers.
- [x] Final 189 focused tests/13files pass, including24new handler/parser/storage/calendar cases and5strict scope/inverse tests. Narrow historical reader seams preserve original assertions/hashes; exact reversible baseline fixture rejects unlisted edits. Whole TypeScript/production build/whitespace pass; no full historical-suite pass claim or unrelated Schedule frozen-asset repair.
- [x] Actual Chromium four automatic dummy exact-origin/frame-message cases at390x844 NewYork/1440x900 UTC/320x740 Kolkata/390x844 explicit-offset repeated DST: real parent handler→bare navigation→local prefill→intercepted Google draft/actual ICS, actual20minute end and missing-end+15; wrong-frame/calendar ignored, sticky alone no storage/navigation, one-use removal, manual correction/refresh fallback/nooverflow/errors pass. Existing three manual viewport cases rerun unchanged/pass; screenshots reviewed outside repository. No calendar event externally saved.
- [x] Provider source contract inspected, but live backend appointment fields remain UNPROVEN. Normal real-widget dummy UI stops before appointment API in all-writes-blocked QA; QA-only downloaded callback exposure also fails to initialize, no provider completion/handoff. These are NOT actual-provider success or live-failure proofs. A separately authorized real test booking is required to verify live response inclusion and selected times. App mocked-message tests are explicitly separate. No real booking/contact write/SMS/email/payment/provider config/integration change occurred.
- [x] Eight scoped repository paths total: two production pages, three modified/new calendar tests, historical redirect test, strict test-only fixture, append-onlytodo. Existing todo prefix and all25unrelated unchecked items preserved. Finished report/QA outside repository. CHECKPOINT ONLY — DO NOT PUBLISH.


## Approved follow-up — move the V3 split to the first inline head script (checkpoint only)

- [x] Based on checkpoint 79eda93e. Only production changes: client/index.html receives one synchronous inline head script immediately after UTF-8 metadata, before existing GTM/affiliate tags and the app bundle; Masterclass3.tsx loses exactly the old module splitter and its two obsolete dependent guards. Every other V3 byte and all of Masterclass4.tsx remain unchanged.
- [x] Sole split decision guards the exact /masterclass3 path and split=off before cookies/randomness. Existing a stays; existing b redirects without rewriting. Missing/invalid assignments use Math.random() < 0.5 and the exact root-path 2592000-second SameSite=Lax cookie, adding Secure on HTTPS. Cookie read/write catches are separate; failed or silently ignored writes cannot prevent a B redirect. location.replace remains outside every catch and concatenates the original search/hash without reserialization.
- [x] Updated regression suite executes the actual inline head script rather than the removed fixture. 43 split cases plus 126 unchanged page/brand/video/loop cases: 169 focused tests across six files pass. Exact head-insertion/V3-deletion inverse, path/hash guards, sole client decision, frozen V3/V4 parity, invalid/valid cookies, boundary draws, bypass/duplicate/encoded parameters, raw query/hash, cookie exceptions/ignored writes, uncaught redirect errors and preserved todo prefix are covered. Historical assertions/hashes remain frozen through a narrow test-only inverse.
- [x] Whole-project TypeScript, production build, whitespace and compiled-HTML checks pass. Built HTML retains the exact script as its first script; no app JavaScript chunk contains mc_split. Dev transformations retain the parser-blocking classic head script; local dev response has no CSP blocking it. No other production paths, trackers/tags, settings, secrets, workers, copy, design, pricing or booking/calendar behavior changed.
- [x] Separate historical V4-subhead check: five tests pass, including relocation-only preservation after its exact inverse. One pre-existing frozen all-project scope assertion still flags the earlier CareTeamBooking/CareTeamBookingConfirmed/calendar test fixture changes already present at 79eda93e; not repaired or presented as a full-suite pass.
- [x] Scope remains document-load splitting as explicitly requested; no additional SPA-navigation splitter was introduced. Real Facebook/Instagram app traffic after owner publication requires the owner's final verification; browser-engine/user-agent simulations are not represented as actual paid-session evidence. No publication authorized or performed. All pre-existing unrelated unchecked tasks preserved.

- [x] Actual Chromium desktop, Chromium Android/Facebook-style and WebKit iPhone/Instagram-style QA: 72 cases across dev and compiled HTML pass. Each profile tests fresh/stored/invalid A/B, bypass, throwing/ignored cookie writes, both cookie APIs throwing, direct V4, exact encoded/duplicate query/hash, correct cookie and replace-back behavior; no V3 DOM flash for B or page errors. All 36 compiled cases block every app script yet the head decision still works. External/provider/tracker and all nonread requests blocked; no bookings, payments or messages. Browser evidence stays outside the repository.


## Approved Franchise Top Picks homepage transfer — /replace-9to5 (2026-12-01)

- [x] Read the transfer README; preserve existing checkpoint dd233cb2 pages, integrations and unrelated unpublished work.
- [x] Copy the actual supplied homepage HTML as an isolated standalone document; exact reversible adaptations prove original inline CSS, content, responsive structure, sections, two forms, countdown, preview video and links unchanged.
- [x] Migrate all 15 original media files to target-owned managed storage; source/downloaded sizes and SHA-256 match, including the exact video. Root-absolute unique URLs support both bare/trailing-slash paths without source storage dependencies or repository media.
- [x] Preserve the source-owned questionnaire and original Zoom success destination; use only the distinct /api/franchise-top-picks/register and truthful /replace-9to5 source, with no existing API collision or false source path.
- [x] Implement fixed source GHL location upsert + exact SMS consent note + additive Master Class 9 To 5 tag using only server-side FTP_GHL_PRIVATE_INTEGRATION_TOKEN; no client token, medical-webhook reuse, DND replacement, tag removal, automatic retries or live CRM tests.
- [x] Missing target credential fails honestly with HTTP 503 and visible setup-needed error; retain entries and prevent false success/Zoom. Document secure setup still required; no live operational-registration claim.
- [x] Preserve every pre-existing tracked file except exact additive App/runtime route hooks and this append-only audit. Existing V3/V4, booking/calendar handoff, intake, CSS, tags, integrations, settings, credentials and worker logic remain unchanged.
- [x] Pass 162 new feature/mock tests; 259 focused tests across six files including unchanged regressions; whole-project TypeScript; production build; exact source/compiled HTML parity; whitespace and protected-scope checks. Browser evidence is recorded separately in this task.
- [x] Inspect available publishing metadata without changing it: publishing.auto_publish remains unavailable/unverified, not OFF. Request owner verification before checkpoint push; no publication or unapproved publishing-setting change.

- [x] Final 42/42 browser cases pass (21 Chromium, 21 WebKit): original-package copy/CSS/geometry parity at 390x844, 1440x900 and 320x740 for dev+compiled and both path variants; both forms on load, exact media/countdown/links, real missing-secret 503 retains entries/no false success, mocked failure/success/busy guard/truthful source, embedded Preview Zoom popup/questionnaire/reset. Public preview route+503 checks pass; no live provider leads, messages, source changes or publication. Temporary QA servers stopped; normal preview retained.


## Approved separate MMD menopause webinar — /menopause-webinar (2026-12-01)

- [x] Copy the actual /replace-9to5 template into a NEW /menopause-webinar route; preserve template section order, editorial typography, split hero, responsive ordering, preview-registration card, two native forms, benefit cards, next steps, presenter area and mobile sticky CTA. Do not replace /masterclass2 or edit /replace-9to5.
- [x] Adapt only the new page to MMD pink/deep-purple branding, verified Dr. Al-Deek portrait/credentials, menopause education, thoughtful individualized care and long-term health. Reuse existing managed media; extract and upload a real 1280x720 preview frame. All14 managed asset downloads verified. Keep honest on-demand messaging; no invented live date/countdown/scarcity, diagnostic score, guaranteed result or unimplemented bonus guide.
- [x] Preserve registration-first flow to the existing full YouTube masterclass UNYMLkd61z8, with two native contact forms, optional exact SMS disclosure, actual source/UUID, shared busy guard, retained inputs on error, success-only navigation, embedded popup fallback and reset. Care Team links use existing /care-team-booking. Both masking attributes cover full contact regions; no new trackers/browser storage/cookies or patient/clinical data fields.
- [x] Add only isolated POST /api/menopause-webinar/register and native document routing, mounted before global parsers with exact additive App/runtime hooks. Dedicated server-only MMD_MENOPAUSE_WEBINAR_WEBHOOK_URL has no franchise/intake/quiz/payment fallback. Missing config honestly returns503/no success/no video navigation. BoundedJSON/UTF8, normalization, field allowlist, same-origin/rate limits, publicHTTPS configuration/DNS guard,15sdeadline/no redirects/no retries/no PII logs and bounded in-process dedupe covered. Webhook2xx acknowledges acceptance only, not downstreamCRM completion; secure connection setup remains required.
- [x] Final461 focused tests across7files pass (203newregistration,21newpage/routing/scope/contrast plus unchangedFTP/auth/V3/V4video/loop regressions). WholeTypeScript, productionbuild, whitespace and exact source/compiledHTML parity pass. Primarypink-fill darktext contrast4.666:1. No fullhistoricalsuite claim.
- [x] Final26 integrated browser cases pass (13Chromium/13WebKit):320x740,390x844,1440x900,bare/slash; actual managedassets/preview, initialforms, masks, links, stickycontrol; both actual missing-config503s retaininput; mocked negative/malformed/failure/success, busyguard/truthfulsource/SMS/UUID, embeddedpopup+reset. Eight supplemental frontend viewport cases also pass. Screenshots reviewed; live acknowledgments/video destinations mocked or intercepted, no real provider/CRM/lead/email/SMS/booking/payment actions.
- [x] Preserve all inherited unpublished work and all unrelated checklist entries; only existing file changes are additive App/runtime routing and this append-only audit. /masterclass2, /masterclass3, /masterclass4, booking, intake, shared styles/tags/integrations and original FTP files remain unchanged.
- [x] Release hold remains: publishing.auto_publish unavailable/unverified, prior owner-verification question unanswered. No new checkpoint, push or publication; HEAD dd233cb2 is still the prior V3-splitter checkpoint. Owner must verify Auto-publish OFF before approved checkpoint save; separately configure dedicated MMD webinar webhook securely for real registrations.

## Approved mobile audit — /menopause-webinar only (2026-12-01)
- [x] Audit the complete mobile flow and apply page-local responsive typography, section/card spacing, safely wrapping buttons, 14px optional consent/20px checkbox, balanced presenter card, and readable keyboard-scrollable educational table with a phone-only swipe hint. Retain all existing copy, section order, template, forms, links, masks, video and backend behavior.
- [x] Keep the floating registration link, but hide it while either registration area is visible or a contact input has focus; respond to resize/focus/visual-viewport changes and add safe-area clearance. Exact registration/success/reset code unchanged; no provider, booking, payment, messaging or tracking changes.
- [x] Pass14before/14after Chromium+WebKit viewport cases (320/375/390/430/720/768/1440),14fully provider-mocked registration cases and6keyboard-table/reduced-viewport interactions. No overflow/JS errors; exact desktop/tablet all-element geometry unchanged at768/1440. Screenshots reviewed;369focused tests, TypeScript, build, whitespace and source/compiledHTML parity pass. Strict three-delta HTML inverse protects all other page bytes. No full historical-suite or physical-device keyboard-certification claim.
- [x] Preserve all other pages/integrations/unpublished work and prior checklist entries. Update the existing webinar guide; no new media. Auto-publish/checkpoint hold and missing dedicated MMD webinar webhook setup remain unchanged. No checkpoint/push/publication.

## Approved /live-webinar2 preview reuse — /menopause-webinar only (2026-12-01)
- [x] After explicit approval, reuse exact source project-owned event video/poster and12English caption cues; muted inline autoplay at60% visibility, offscreen pause, source-equivalent return-to-view muted playback, no native controls/no loop, and accessible tap-to-restart-with-sound/manual fallback. Keep existing hero frame, design/copy/mobile pass and both registration forms/full-masterclass gate; remove only the conflicting old play/registration-lock treatment and preview click-to-focus behavior.
- [x] Verify390focused tests across4files, whole TypeScript, productionbuild, whitespace and exact source/compiledHTML parity. Eight actual Chromium/WebKit preview cases at320/390/430/1440 and14fully provider-mocked registration cases pass. Actual managed media range206 and cached-byte equality verified; source captions compared exactly, screenshots reviewed. Five-delta full-HTML inverse; form markup/mobile CSS/sticky controller unchanged. No full historical-suite or physical-device autoplay guarantee claimed.
- [x] Preserve /live-webinar2, /masterclass2, every other page/server/integration and existing media; no uploads/deletions, live leads/messages/bookings/payments/trackers/secrets changes. Existing guide updated. Auto-publish verification/checkpoint hold and dedicated webinar webhook setup remain required. No checkpoint/push/publication.

## Approved sound-first autoplay — /menopause-webinar only (2026-12-01)
- [x] After explicit approval, try unmuted autoplay at volume1; if the browser rejects it, automatically retry muted and retain the existing tap-to-restart-with-sound control. Preserve the60% visibility gate/offscreen pause; re-entry tries sound without seeking. Guard against stale rejected attempts after offscreen/new visible/click actions. All markup, styling, media, captions, forms, registration code and other pages remain unchanged.
- [x] Pass401focused tests (28page/30controller/203MMDbackend/140FTPbackend), TypeScript, productionbuild, exact source/compiledHTML parity and whitespace. Ten real browser playback cases pass: native Chromium audio-permitted and audio-blocked policies plus default WebKit across mobile/desktop; actual NotAllowedError→muted playback, click/keyboard audio restart, captions and offscreen/re-entry behavior verified. Fourteen provider-mocked registration cases pass; no real leads or external messages. Strict single-controller inverse preserves all earlier frozen page hashes. Guide updated; device/browser audio cannot be guaranteed. Existing Auto-publish/checkpoint hold and dedicated-webhook setup unchanged; no checkpoint/push/publication.

## Approved thumbnail and clean opening — /menopause-webinar only (2026-12-01)
- [x] After explicit approval, create a clean16:9 pink-purple Free Menopause Webinar cover with the original existing portrait, not an AI-redrawn/cropped/stretched face. Upload a single optimized1600x900/70242BWebP to project-managed storage; hosted-byte equality verified. Use it as poster and non-interactive opening cover; show original moving footage from6.5s after the verified6.4667s first-speaker cut while all original audio/captions play. No MP4 edit/re-encode/seek/skip. Restore cover on rewind/restart and keep the same sound control compact at bottom only during the cover.
- [x] Pass421focused tests (29page/49controller/203MMDbackend/140FTPbackend), TypeScript, build, whitespace and source/compiledHTML parity. Ten real Chromium/WebKit cover/audio cases and14provider-mocked registration cases pass at mobile/desktop sizes; actual natural timed reveal, audible-permitted/blocked fallback, restart, captions, no overflow/errors/provider posts; screenshots reviewed. Five-delta full-document inverse preserves all older frozen baselines. Forms/mobile CSS/sticky/registration code, source page and all other page/backend/integration/media files unchanged. Guide updated; no real leads/messages/bookings/payments, checkpoint/push/publication. Auto-publish verification hold and dedicated webhook setup remain required.

## Approved actual-video-frame thumbnail — /menopause-webinar only (2026-12-01)
- [x] Replace the rejected designed portrait cover with an actual Dr. Al-Deek speaking frame from the unchanged source event video at8.0s. Crop only the speaking region x0/y168/720x405 from the720square frame; noAI artwork/separate portrait/retouch/text/upscale/video or audio edits. Upload720x405/26402BWebP to managed storage and verify hosted-byte equality. Change exactly two production URLs: poster and opening-cover image; all styling, sound-first autoplay/muted fallback, audio, captions,6.5s reveal, sound control, forms and registration logic remain byte-identical.
- [x] Pass422focused tests (30page/49controller/203MMDbackend/140FTPbackend), TypeScript, productionbuild, whitespace and exact source/compiledHTML parity. Ten real Chromium/WebKit playback cases and14provider-mocked registration cases pass; actual natural reveal, restricted/allowed audio, restart, captions, offscreen/re-entry behavior, no overflow/errors, screenshots reviewed. Correct only the external QA harness to use a truly offscreen final-form target and await restarted native seek/playback progression before its separate pause check; no production behavior changes. Strict two-URL full-document inverse preserves immediate4ea49b26 baseline and all prior frozen hashes.
- [x] Final immediate-baseline scope: four modified files (pageHTML, strict page test, guide, append-onlytodo), no new repository files; all other pages/backend/tests/fixtures/integrations unchanged. No live leads/messages/bookings/payments/tracker activation, checkpoint/push/publication. Auto-publish verification hold remains; HEADdd233cb2 and dedicated secure MMD webinar webhook setup requirement unchanged.

## Approved centered Play/Pause — /menopause-webinar only (2026-12-01)
- [x] Add the explicitly approved center64x64 native Play/Pause button with matching visible icon/action label, accessible name and keyboard focus; tap/Enter/Space pause or resume at the same position/audio setting. Respect manual pause through offscreen/re-entry; guard stale autoplay rejection/native play events and leave a usable retry after blocked manual resume. Ended replay returns0; explicit existing sound-start still restarts0/unmutes. Keep the sound card compact below the center control without overlap. No browser storage/cookies or media/caption/form/registration-gate changes.
- [x] Pass440focused tests (31page/66controller/203MMDbackend/140FTPbackend), final whole-projectTypeScript, productionbuild, source/compiledHTML parity and whitespace. Preserve all original49controller/30page tests and frozen hashes via7strict reversible control-only deltas. Twenty actual Chromium/WebKit cases pass (10existingpreview+10centercontrols at320/390/430/1440, audibleallowed/blocked), plus14provider-mocked registrations. Visible Play/Pause icon agreement, centered64px target, paused position/audio retained across scrolling, keyboard resume, natural6.5s reveal, nooverflow/errors; mobile/desktop screenshots reviewed.
- [x] Immediate-baseline scope: only webinarHTML,2tests,newcontrolfixture,guide and append-onlytodo. All other pages/sourcevideo/poster/backend/integrations/tracking unchanged. No live leads/messages/bookings/payments/tracker activation, checkpoint/push/publication. Auto-publish verification hold, HEADdd233cb2 and dedicated secure MMD webinar webhook setup requirement unchanged.


## Approved muted-autoplay setup — /menopause-webinar only (2026-12-01)
- [x] Owner explicitly approved matching /live-webinar2 muted autoplay / click-to-restart-with-sound on /menopause-webinar only, keeping centered Play/Pause after sound starts. Center the purple invitation; avoid overlapping controls.
- [x] Remove6.5s still hold: actual-frame poster covers only before first playing. Preserve original video/audio, opening cutaways,12caption cues,16:9frame,inline/no-native-controls/no-loop. No media upload/replacement/deletion.
- [x] Sound gesture restarts0/unmutes/volume1. Separate sound-setup state keeps control available through muted/paused/ended events; failed sound restores retry. Pause keeps position/audio and persists across scroll, re-entry preserves enabled sound, replay0/Enter/Space work. No cookies/storage/newtracking.
- [x] Twelve exact unique inverses restore344305a314120f0ad012e649dd510ed0b02165c738afa69f067ea420f4c81bdf; all prior frozen fixtures/hashes retained. Original66controller test bodies/assertions byte-identical;50new current-controller cases execute actual current script.
- [x] Final491focused tests/5files pass (32page,66historicalcontroller,50currentcontroller,203MMDbackend,140FTPbackend), whole-project TypeScript/build/whitespace/source-dist parity pass. Ten actual managed-stream Chromium/WebKit cases320/390/430/1440 pass plus14provider-mocked registration cases; screenshots reviewed. Real post-sound visibility issue fixed and regression-covered before final pass.
- [x] Final scope5modified (HTML,2existingtests,guide,todo),2new (strictfixture,currenttests); all other baseline files byte-identical including /live-webinar2,/masterclass2,forms/backends/media/integrations. No live leads/messages/bookings/payments/tracker activation.
- [x] No checkpoint or publication; existing Auto-publish-unverified hold and dedicated registration-webhook setup requirement remain. HEADdd233cb2 unchanged. Evidence:/home/ubuntu/menopause-muted-setup-qa/.

## Approved deletion — imported /replace-9to5 page (2026-12-01)
- [x] Owner explicitly confirmed deletion of both bare/slash URLs and disabling only the imported page's dedicated registration endpoint. No additional deletion confirmation required.
- [x] Remove client/public/replace-9to5/index.html and only the FTP React redirect component, two aliases and overlay exclusion. Retain outside-repository rollback evidence; no managed media deletion.
- [x] Replace imported runtime registration with narrow all-method HTTP410 guards for /replace-9to5, its slash/index.html aliases, and /api/franchise-top-picks/register including trailing slash. No redirects, application/tracker loading, body parsing or provider-handler import. Historical registration implementation/tests retained unmounted; compiled server has no FTP credential/location integration.
- [x] Keep /menopause-webinar current HTML SHA256 c8d08460ed69c576be7a583291fbe6d58a8384aeaf122cb8c24e4a99c17c39e5 exactly; all other pages, forms, tracking, integrations, shared media and earlier unpublished work preserved. Original frozen preservation hashes unchanged; exact 3-App/2-core/1-retired-module inverse seam records this later approved deletion explicitly.
- [x] Replace obsolete active-import tests with90 retirement/isolation cases; all582 focused tests across6files pass, including33 MMD page,66 historical/50 current controller,203 MMD registration and140 historical FTP registration tests. Whole-project TypeScript, production build, source/compiled webinar equality and whitespace checks pass.27 compiled isolated-router/static-fallback HTTP checks plus actual dev responses confirm410 retirement and unchanged200 neighboring pages; no provider writes or global-worker startup in the test harness. No full historical-suite claim.
- [x] Mark transfer guide historical and prohibit activation of retired registration. No changes to the dedicated MMD webhook configuration or existing clinical/payment/tracking integrations; no live leads, emails, bookings, charges or new worker activation.
- [x] No platform checkpoint or publication: publishing.auto_publish still cannot be verified OFF; preserve existing release hold. HEAD remains dd233cb24f65a22240d89f3d74c036c8328ed9bf. Evidence and complete immediate pre-removal snapshot: /home/ubuntu/replace9to5-removal-qa/.

## Approved canonical URL cleanup — /menopause-webinar (2026-12-01)
- [x] Owner confirmed keeping /menopause-webinar, removing its trailing-slash duplicate route entry and permanently redirecting /menopause-webinar/ to the bare URL. No publishing.
- [x] Exactly two production deltas: remove only the slash React Route line; change only the existing server redirect condition. Preserve raw query string, existing index aliases, overlay exclusion, registration and all other routes. Actual page HTML/video/autoplay/sound/controls/media remain byte-identical; previous /replace-9to5 retirement preserved.
- [x] Forty new isolated HTTP/source cases cover GET/HEAD, exact308 Location, no/encoded/repeated/blank queries, one-hop canonical200/reload, neighboring paths and frozen page bytes. Final623 focused tests/7files, whole TypeScript/build/source-dist parity/whitespace pass;6 actual dev alias redirects follow once to unchanged HTML. No full historical-suite claim.
- [x] Keep all original frozen hashes/fixtures: exact one-delta inverse for each production file precedes the older FTP-removal preservation seam. Existing HTTP assertions updated only for the newly approved redirect; registration/controller test files unchanged. No real leads, provider writes, messages, bookings, payments or new worker activation.
- [x] Preserve prior unpublished work and append-only todo prefix. No platform checkpoint or publication while publishing.auto_publish remains unverified OFF; HEAD stays dd233cb24f65a22240d89f3d74c036c8328ed9bf. Dedicated webinar webhook setup remains pending. Evidence and rollback snapshot: /home/ubuntu/menopause-slash-cleanup-qa/.

## Approved mobile logo cleanup — /menopause-webinar only (2026-12-01)
- [x] Owner approved centering the existing complete logo/tagline on mobile, retaining current size and tightening header/badge spacing. Desktop and all other page content/behavior unchanged; no publishing.
- [x] Exactly2 CSS rule changes within max-width720: header justify-content:center and vertical padding10→8px; hero top padding22→16px. Keep42px logo/source URL/natural ratio/full tagline and every other production byte; no asset operations.
- [x] New strict helper reverses only these2 unique mobile-scoped rules to full preceding HTML hashc8d08460ed69c576be7a583291fbe6d58a8384aeaf122cb8c24e4a99c17c39e5.10 current-source CSS/scope/mutation tests added; only3 historical reader/hash seams updated. Original historical assertions/fixtures retained;50 actual current-controller tests and registration code/tests untouched. Current HTML hashfdb5c94004e550d6f9869967e1fe32c58f7c12cc0da90c36f0049d7b9213e64f.
- [x] Final633 focused tests/8files and whole TypeScript/build/source-dist parity pass.12 before/after Chromium/WebKit viewport comparisons320/390/430/720/721/1440 pass: centered unchanged-size mobile logo,4px shorter header/6px tighter gap, exact desktop/tablet geometry and text, no overflow/page errors. Mobile+desktop screenshots reviewed. Layout QA blocks media downloads/writes; no new real-stream playback claim or full historical-suite claim.
- [x] Preserve canonical route/redirect, prior imported-page retirement, all other pages/media/tracking/integrations and unpublished work. No real leads/provider writes/messages/bookings/payments/new worker activation. Append-only todo prefix preserved.
- [x] No platform checkpoint or publishing while publishing.auto_publish remains unverified OFF. HEADdd233cb24f65a22240d89f3d74c036c8328ed9bf unchanged; dedicated webinar webhook setup remains pending. QA/rollback: /home/ubuntu/menopause-mobile-logo-qa/.

## Controlled Tirzepatide Hotjar startup-race repair (2026-12-03)
- [x] Owner authorized narrow readiness-race fix and dummy end-to-end capture verification; real visitors remain OFF, checkpoint only/no publication.
- [x] Only two production paths: recorder JS adds bounded100ms polling/10s initial readiness deadline, safe waiting for URL scrub/exact dummy prefill/ready notification/missing DOM, hard mask/tracker/expiry refusal, no duplicate timer/restart; status recording only after existing SDK/pageview ready. Standalone HTML changes only recorder cachekey546dbcd4→5c1b71cb. Server/capability/masks/payment/clinical integration/other page code untouched.
- [x] Actual old-code browser reproduction with delayed prefill stays refused/no tracker. New Chromium390×844 normal and1440×900 delayed URL+prefill both complete28applicable dummy screens, actual private authorization/RPC/simulation and original vendor loader, no mocked SDK/API responses. Both reach recording, singleHotjar6736717loader200, migrateddc18ea178ab55loader200, project1125048pageview/events204/initialrecording200/resourceexist200. Each12trackerrequests/34decoded fixed event objects, qa_masking_test once first, finalsubmission/nextsteps included; nestedvendorReflectapply instrumentationdoublecounts, transmittedeventpayload dedupeverified. No props/identify/capabilities/dummyvalues in inspected analytics/replay; maskedfunnel dimensionedroot/nochildren. EndfreshdemoOFF, normal/open/signedOFF/sixconflicts403; no PayPal/Keragon/GHL/Spruce/Meta/clinical sends/charges/bookings, no pageerrors/overflow. Existingvendor evalblocked/CSPunchanged.
- [x] Current public migratedtag hostnames[""] wildcard accepts preview hostname, confirmed by actual preview recording/pageview/event2xx. No live-domain test/config change/publication needed; dashboard replay availability/visualmasking approval remain forowner.
- [x] 1733focusedtests/31files pass(1100Tirzepatide+633webinar/removal), recorder98cases; wholeTypeScript/build/whitespace/source-distparity pass. ExactHTMLinverse recovers70beb902f97365389bf22243f4acd9c462e06dda7f8d2a3ed4def1bfc213fdcd. Priorfrozenprototype/canonical13failures left untouched/nofull-site-suiteclaim. QA/baseline/rollback/privatefreshlink: /home/ubuntu/tirz-race-qa/.
- [x] Preserve all previousunpublished work and append-onlytodo prefix. FreshQAexpires2026-12-09T18:56:20UTC/30minperdocument; neverstorecapabilitiesinrepo. No platformcheckpoint/push/publication while publishing.auto_publish unverifiedOFF; deferredownerconfirmationpending. HEADdd233cb24f65a22240d89f3d74c036c8328ed9bf unchanged. No dashboard/settings/secrets/workers/otherpage changes.

## Controlled Hotjar clock-skew repair (2026-12-03)
- [x] Owner directs apply/save without further confirmation; no publication. Two production deltas only: recorder accepts serverexpiry up to clientnow+30min+5min tolerance, caps effective deadline=min(serverexpiry,clientauthorizationreceipt+30min); HTML recorder cachekey5c1b71cb→7902a36e. All other gates/server/capability/trackers/payment/integrations/pages unchanged.
- [x] Add seven timestamp/timer cases:1/37/48ms/2min/5minskew accepted with exact30min cap, startupdelaydoesnotrenew,shorterexpiryretained; >35min rejected.105recordercases;1740focusedtests31files pass incl unchanged633webinar/removal. TypeScript/build/whitespace/source-distparity pass. Exact immediateHTMLinverse recoversb410b52f066367ab19df8f5f62454d3f8c5d84996eee115a52213d30057a852d; earlierhistoricalinverse preserved. No full historical-site-suite claim.
- [x] Two fresh actual Chromium contexts mobile390clock2minbehind/desktop1440normal each complete28dummy screens, reach recording, original6736717loaderonce200, project1125048recording200/pageviewevents204;12trackerrequests/34decoded fixed events/qa_masking_testonce each; inspectedrequests no tested dummyvalues/capabilities/properties; EndfreshdemoOFF. Normal/open/signedOFF/sixconflicts403. No real charge/provider/clinical/marketing send or booking/dashboard/domain/settings change. FreshprivateQAexpires2026-12-09T19:18:01UTC,30clientminutes maximum; capability neverstoredinrepo. Evidence:/home/ubuntu/tirz-clock-skew-qa/.
- [x] Preserve earlierapprovedunpublishedwork and append-onlyaudit. Save local-only Gitrestorepoint without hooks/push/deploy; actualSHA delivered/QAoutsideproject. NOT a managedWebDevcheckpoint: platformsaveheld because publishing.auto_publish remainsunverified. No publication, no falseOFFclaim, no furtherconfirmationrequest.

## Homepage 45-minute visit PayPal Sandbox override (2026-12-09)

- [x] On `/?prefill=demo` only, use the existing PayPal Sandbox credentials for inline card fields and server-side order/capture even when the ordinary checkout is Live. Capture the flag before URL privacy handling; do not change global payment settings or any other page.
- [x] Keep the $50 deposit / $199 visit and existing contact/card layout. Missing Sandbox credentials must show an error, never use Live credentials. Bind capture to the stored order and Sandbox mode.
- [x] Demo payments must not arm conversions, send patient emails/GHL messages, save a future-charge method, schedule remaining charges, or hand off to a real booking calendar. Show a demo-only confirmed Sandbox result; normal booking behavior stays unchanged.
- [x] Validate with provider/database-mocked tests and existing TypeScript/build checks only. No actual payment, booking, webhook, patient message, secret change, tracking activation, or worker registration. Save a checkpoint; do not publish; auto-publish stays OFF.

Validation: 173 focused tests in 6 files, whole TypeScript, production build and whitespace check pass. Read-only config HTTP 200: normal PayPal Live; homepage demo PayPal Sandbox; saved client IDs present in both modes. Managed Preview HTTP 200 includes early demo capture. No actual payment, booking, provider authorization, messages, database test writes, secrets/settings/worker changes or publication. Existing frozen homeDualBookingActions suite rejects the already-unchanged MedicalTeam source; left untouched, no full-suite pass claim.

## Homepage Sandbox payment calendar redirect (2026-12-09)

- [x] After verified homepage Sandbox payment, use the existing full-document redirect to `/thank-you?prefill=demo`; ordinary payment still redirects to `/thank-you`. Keep demo payment webhooks, email, vaulting and future-charge restrictions unchanged.
- [x] Keep the existing physician calendar, page content and layout unchanged. The owner explicitly accepts that submitting this calendar creates a real appointment and can trigger confirmation messages. Do not submit a payment or booking during this task.
- [x] Capture the confirmation page's demo flag once before its effects; skip page-local booking/conversion signals and the physician Schedule listener for demo, including later URL cleanup. Normal visits keep their existing behavior.
- [x] Validate with source/hook/provider/database-mocked tests, TypeScript, build and read-only HTTP checks. Save a checkpoint with auto-publish OFF; do not publish or change provider settings, secrets, tracking configuration or workers.

Validation: 202 focused tests in 8 files, whole TypeScript, production build and whitespace check pass. The existing Schedule suite separately has 93 passing tests and its unchanged pre-existing `meta-lead.js` frozen-hash failure; no full-suite pass claimed or unrelated fixture repaired. Managed Preview homepage demo and both thank-you destinations return HTTP 200; demo documents retain server Meta ineligibility. Exact full-file SHA/UTF-16 inverses reconstruct all three changed production files at `086bf775`, preserving earlier historical assertions and rejecting unrelated mutations. All thank-you JSX, calendar attributes, copy and styles are byte-identical. Independent read-only review found no concrete issues. No actual payment, booking, provider authentication, messages, database test writes, secrets/settings/worker changes, recorder activation or publication. Auto-publish verified OFF at config revision 4. The owner-approved Live calendar handoff supersedes only the earlier modal-only success stop.

## NetValve hosted-field initialization diagnostics (2026-12-10)

- [x] Add server-only, initializer-only diagnostics using fixed failure categories, HTTP status and timing. Never log keys, headers, tokens, SDK URLs, raw gateway responses/errors, card data or patient information.
- [x] Preserve all response bodies, payment processing, security checks, Sandbox mode, pricing, layout, the four-second provider deadline and no-replay protections. Do not change secrets, settings, integrations, workers or recording gates.
- [x] Cover initialization success, configuration errors, HTTP rejection, network/deadline failure, invalid response and privacy/logger-failure behavior with provider-mocked tests; run relevant regressions, TypeScript and build.
- [ ] Save a new checkpoint and publish it as explicitly approved. Verify the published hosted-fields initialization with no card, order, Sale, capture, clinical submission or message. Report the actual production result, including any remaining failure.

Pre-release evidence: 469 mocked tests in seven files, whole-project TypeScript, production build and whitespace checks pass. New 27-case diagnostics suite verifies fixed safe schema, original success/error results, HTTP400/401/403/429/500/503, network vs actual deadline, stalled body/configuration, oversized/invalid JSON/guard failures, logger exceptions, late resolution/rejection and exactly one record. Independent read-only review found no concrete defects. Sale/reconciliation/amount/clinical service tail and six protected routing/payment/client/landing-page files remain byte-identical to 6642d2cc. Four scoped repository paths only: server adapter, new recorder, new tests, append-only checklist. Automatic publication verified OFF at config revision 4; owner explicitly authorized this one diagnostic checkpoint publication. Dedicated shipped POST initializer path reproduced the existing generic HTTP400 before release. Published runtime outcome is necessarily pending at this pre-release checkpoint; check the post-publication handoff rather than treating this diagnostic deployment as a confirmed fix. No card/order/Sale/capture/clinical submission/message or recording activation performed.

## Tirzepatide doctor and two-review presentation (2026-12-12)

- [x] Existing `/Tirzepatide-LP` only: remove medical-director headshot and biography; exact approved eyebrow, headline and complete title; Dr. Al-Deek, DO everywhere, including retained separate hero portrait alt and dormant note heading. No Jumana remains.
- [x] Two clearly labeled text credential badges stay side by side at mobile/desktop. Existing brand styling; no broken badge image, external artwork dependency, fake official logo, provider script or CSP change.
- [x] Remove Maryam only from the single reviews JSON. Diane/Cassie records, photos, result figures, design and exact disclaimer unchanged. Center two desktop cards at prior card width; retain mobile stack and future third-review support with a count-specific class.
- [x] Six production files only, with changed local asset versions. All inline scripts/styles, other sections, right How It Works column, prices, quiz, checkout/payment, Phase 2, consents/signature, clinical payloads, tracking/masks and real-visitor recording OFF preserved.
- [x] Strict six-file full-hash/UTF-16 inverses and fourteen current tests; narrow historical readers retain original assertions/hashes. Four-photo endpoint tests and removed Maryam-key 404 checks use current JSON; shared server handler unchanged.
- [x] 388 focused tests in nine suites, whole TypeScript, build and whitespace pass. Six source/compiled asset pairs and served asset parity verified; served HTML contains only its unchanged server-injected paid-Meta ineligibility flag. No whole historical-suite pass claim.
- [x] Read-only Chromium 375×844 and 1440×900: exact doctor copy, zero doctor images, both badges visible, four original 4:5 photos decoded, centered/stacked cards, exact disclaimer, mask-first descendants, no overflow/errors. All six quiz CTA entry/Back actions and two/three-card remounts pass. Four screenshots captured and visually reviewed outside repository.
- [x] Independent read-only review found no material issues. All 1,098 other pre-existing tracked files were byte-identical before this append-only audit. Auto-publish verified OFF at configuration revision 4. Prepare checkpoint only; owner controls subsequent publication. No provider transaction, order, clinical submission, booking, lead, webhook, SMS/email, recording activation or publication.

Implementation and validation are complete; save the approved checkpoint without publishing. Earlier diagnostic publication authority is not reused.

## Tirzepatide hero doctor-card removal (2026-12-12)

- [x] Remove the complete hero doctor headshot/name/role card shown in the owner's screenshot on existing `/Tirzepatide-LP`. Sole production edit is one exact HTML block deletion from checkpoint 44eacbc2; all other source bytes, inline scripts/styles and asset versions remain identical.
- [x] Preserve medication image, hero copy, benefits, What's Included accordion, pricing, CTAs, new doctor credential card, Diane/Cassie reviews, disclaimer, quiz, checkout/payment, clinical flows, tracking/masks and real-visitor recording OFF. Natural vertical reflow only; no CSS, route, server, integration, secret, setting or worker changes.
- [x] Reconcile requirements/architecture; add full-hash single-block inverse and four removal/scope tests. Layer only the exact approved removal into prior historical fixture readers and update the current hero-image assertion, retaining prior frozen expectations.
- [x] 175 focused tests across seven suites, whole TypeScript, production build and whitespace pass. Verify mobile/desktop hero appearance and original accordion/CTA entry/Back behavior with write/provider/tracker requests blocked; no payment, order, clinical submission, booking, lead, webhook, message or recording activation.

Checkpoint only, no publication. Automatic publishing verified OFF at configuration revision 4. Earlier checkpoint content remains preserved except the now explicitly removed hero doctor card.

## Same-project redesign workspace setup (2026-12-16)

- [x] Prepare `client/src/redesign/` with tracked `pages/`, `components/`, `styles/` and `standalone/` source folders plus concise draft and promotion guidance. No page has been selected, copied, redesigned or swapped; no preview route or gallery has been implemented.
- [x] Create project-root `archive/` outside public/static roots, reserved for superseded page source after owner approval. No current page or shared dependency has been moved.
- [x] Reconcile requirements and architecture: page-local styles, unchanged shared backend/integrations, individually approved replacements retaining their public URLs, safe dummy/sandbox/provider-mocked design QA, and owner-controlled publication. Folder separation is not database or provider isolation.
- [x] Confirm all existing application source, routes, global styles, payment/clinical flows, database code, integrations, tracking and real-visitor recording safeguards remain byte-identical. Only project documentation and tracked empty-folder placeholders are changed.
- [x] TypeScript, production build and whitespace checks pass. Read-only local homepage and `/Tirzepatide-LP` requests return HTTP 200. No browser/provider activity, payment, order, patient submission, booking, lead, webhook, message, database mutation, configuration change or recording activation.

Save the approved folder-only setup as a checkpoint without publishing. Automatic publishing verified OFF at configuration revision 4; existing unpublished work and previous todo history preserved. Publishing and actual page replacement remain separate owner-approved actions.

## Uploaded redesign website import (2026-12-16)

- [x] Import all 101 regular files and four directories from the owner's `medmethod-website.zip`, including 22 HTML pages, into `client/src/redesign/standalone/website/`. Every original file is byte-identical to the ZIP; `client/src/redesign/import-manifest.json` records archive/file digests. Existing current pages/assets and archive contents are not moved or overwritten.
- [x] Add isolated, development-only `/redesign/` serving through `server/redesignPreview.ts`, with exactly two additive lines in the existing server entry. Root maps to uploaded index, other pages/assets keep their namespace, known extensionless aliases retain raw queries, unknown/traversal paths return 404, and non-read methods return 405. Production returns 404 without reading source drafts. Existing route implementations, application/global styles, public navigation/sitemaps, payment/clinical/database/integration/privacy code remain unchanged.
- [x] Add preview-only base URL and capture-phase safeguards at response time, not to uploaded source. No shared SPA/analytics/recording layer; no-store/no-referrer/noindex headers, CSP blocks connections/frames/workers/form actions, draft submissions and external/live-site links blocked before prototype handlers. Google Fonts allowed only for supplied typography. The six source forms are unconnected prototypes and medication CTAs have an unfinished assessment destination; no checkout, patient submission or backend functionality is claimed.
- [x] Exclude standalone uploaded markup from automatic Tailwind discovery using a local `.gitignore`; deliberately force-stage the package for checkpointing. Entire existing compiled frontend asset-name/hash map verified identical to the pre-import build, and no redesign package appears in public output. No dependency, build or runtime configuration changes.
- [x] Focused persistent tests cover every imported file hash, all page/asset HTTP responses, exact server-entry inverse, style isolation, read-only guards, query redirects, traversal/unknown paths, unchanged unrelated routes and production denial. Whole-project TypeScript, production build and authored-file whitespace checks pass. Original supplied-file whitespace is intentionally preserved.
- [x] Running Preview read-only checks verify all 101 supplied files and existing homepage, Tirzepatide, V3/V4 and care-team booking pages return HTTP 200. No browser/third-party execution, payment/order/clinical submission, booking, lead, webhook, SMS/email, database mutation, recording activation or publication performed. Independent static ZIP review confirms safe paths, complete local assets and no apparent embedded credentials.

Checkpoint only; do not publish. Automatic publishing remains OFF. The imported pages can be reviewed in unpublished Preview under `/redesign/`; the public domain's `/redesign/` path is not activated. Current live pages and existing unpublished work remain preserved. Actual page promotion, backend integration and public review access require separate owner-approved work.

## Extensionless redesign review URLs (2026-12-16)

- [x] Serve known draft pages directly at `/redesign/<page-name>` without `.html`; homepage remains `/redesign/`. Old HTML addresses, index variants and trailing-slash page variants redirect inward with the raw query string preserved. The supplied pricing draft keeps its existing services-section redirect within `/redesign/`.
- [x] Rewrite only known local page anchors at response time to clean addresses, preserving query/hash suffixes. Uploaded page sources, scripts, comments, metadata, external destinations and assets remain byte-identical. Remove the previous root base injection so native fragment links stay on their current clean page with its query and relative assets still resolve within `/redesign/`.
- [x] Existing preview-only protections stay unchanged: no shared trackers/SPA, noindex/no-store/no-referrer, read-only methods, blocked connections/submissions/external navigation, traversal rejection and production 404. No current page, server entry, global style, integration, database, payment/clinical flow, setting or original imported source is edited.
- [x] Persistent tests cover direct clean serving, every HTML redirect, exact response/source preservation, rewritten navigation, query/hash retention, unchanged scripts/assets, native same-page anchors, pricing behavior and existing safety gates. TypeScript, production build and whitespace checks pass; current compiled frontend map remains identical. Read-only running Preview checks verify all 22 clean page addresses, every HTML redirect and all original asset hashes, plus current homepage/Tirzepatide/V3/V4 responses.

Save checkpoint only without publishing; automatic publishing remains OFF. Clean addresses are available in unpublished Preview, not activated on medmethoddirect.com. No browser/provider transaction, clinical/contact submission, booking, lead, webhook, message, database mutation or recording activation is performed.

## Hormone draft booking buttons (2026-12-16)

- [x] On `/redesign/hormone-therapy` only, wire all three “Book your visit · $50 deposit” links to the unchanged current-homepage `LpConsultationModal2`, with the same contact-details → $50 deposit flow, `landingPage="/"`, `startAtPayment`, normal enabled provider/mode and optional referral behavior. No new checkout, processor, credentials or Sandbox override.
- [x] Reuse that component inside a development-only `/redesign/_deposit` iframe and minimal React/tRPC/query entry. Current app CSS and existing homepage fonts stay inside the child. The initial child avoids App/template/tag loading; existing confirmation pages retain their original behavior after an actual completed workflow. Keep the original exit confirmation and trusted-window/origin close, restore scrolling/focus, prevent duplicate overlays, and preserve only existing care-call/confirmation handoffs.
- [x] Wire both repeated free-call buttons and the booking-section free-call link to exactly `/care-team-booking`. Response-time approved attributes and guard exception are hormone-only. Its parent still blocks connections/prototype submissions; other drafts keep their unchanged guards/CSP. Production denies both the parent and child namespace before source reads.
- [x] Preserve all 101 uploaded source/asset hashes, original target CSS/scripts/text and every existing homepage/shared payment/application/current-page/configuration source. All 235 compiled frontend asset names and SHA-256 hashes remain identical to the pre-import baseline. No global stylesheet, dependency, runtime, database, provider, tracking, recording or live-page changes.
- [x] 308 targeted tests pass (274 existing preview cases plus 34 new real-response/guard/component-reuse/overlay-state cases). Whole-project TypeScript, production build and whitespace checks pass. Exact hormone response inverse reconstructs the prior preview; unrelated draft responses are identical.
- [x] Actual Chromium 390×844 and 1440×900 QA passes all three deposit open/close/reopen instances, duplicate prevention, original exit confirmation, focus/scroll restoration, all three free-call destinations, no child overflow and no page errors. Initial hero/button geometry, typography and colors exactly match the original response. All API requests are mocked before opening; care-team destinations are intercepted without loading the widget. No API/provider write is attempted, no contact data is submitted, and no payment, order, booking, webhook, message or recording activation is performed. Live payment/capture and actual calendar booking are intentionally not tested.
- [x] Managed Preview read-only HTTP checks verify the wired hormone response and isolated child with no-store/no-referrer/noindex headers. Requirements, architecture and workspace README reconcile only these approved exceptions with all other draft safeguards.

Save checkpoint only; do not publish. Fresh project configuration confirms automatic publishing remains OFF. Current public pages are untouched; these changes remain available only in unpublished Preview until separately approved promotion/publication.

## Menopause draft: reuse existing booking actions (2026-12-16)

- [x] Extend the existing response-time booking allowlist to `/redesign/menopause`, matching only its own `menopause_book`, `menopause_call` and `menopause_form_call` hooks. All three deposit links open the exact same existing homepage popup through the already-created `/redesign/_deposit` child; all three free-call links navigate to `/care-team-booking`. No second checkout, payment configuration change or form copy.
- [x] Extend only the existing overlay controller's pathname guard and this page's frame/marked-call exceptions. Preserve hormone-therapy behavior, original uploaded sources/assets, both draft designs, all other draft protections and current live pages. Prototype contact forms remain blocked; production still denies the entire review namespace.
- [x] 315 targeted tests pass: 274 source/preview cases and 41 shared/hormone/menopause booking cases. New cases verify all six menopause anchors, complete response inverse, correct page-specific hooks, exact marked-call gate, popup open/close/reopen/origin validation, existing care-call handoff and production denial. Whole-project TypeScript, production build and whitespace checks pass.
- [x] Actual Chromium 390×844 and 1440×900 checks pass all three deposit buttons' opening/closing/reopening, existing exit confirmation, duplicate prevention, scroll/focus restoration and all three free-call destinations. Original hero/button geometry, typography and colors match the unchanged reference; no child overflow or page errors. The previous hormone page passes the same two-viewport regression. All API traffic is mocked and booking destinations intercepted before interactions; no provider/API write is attempted and no payment, contact submission, booking, webhook, message or recording activation occurs.
- [x] Requirements, architecture and workspace instructions describe only the two owner-approved draft pages sharing the unchanged existing component, payment settings and backend. Automatic publishing remains OFF; checkpoint only, no publication. Actual payments and bookings are intentionally not tested.


## Admin Payments — cancel future remaining-balance charge (checkpoint only)

- [x] Owner-approved per-payment “Cancel scheduled payment” control in the existing Admin Payments table for positive deposit-paid/failed balances, including PayPal date-only/no-UID records. Inline confirmation shows the actual $149/$99/etc. remaining amount; deposit, appointment and completed payments are not refunded/cancelled/reversed.
- [x] Admin-only provider-neutral cancellation and explicit future-date rescheduling endpoints. Durable exact `cancelled-by-admin-` marker in the existing varchar(65), no schema migration. Cancellation persists before provider cleanup; verified repeats are idempotent. Pending/uncertain cleanup shows “Future charges blocked — cancellation needs review”, with no false success or rescheduling. Ordinary Schedule/Charge Now controls remain hidden on all admin-cancelled markers.
- [x] Shared fresh-state/CAS guards across Stripe/PayPal collection, hourly sweep, legacy scheduled callback, public scheduling, GHL booking scheduling, manual Charge Now and bulk retries. Legacy writes cannot reactivate cancelled/claimed records; stale due-date selections cannot charge a future reschedule. Stripe only cancels the non-deposit scheduled intent using the stored mode and reuses an existing balance intent for collection; PayPal stored mode/vault/source remain authoritative. Persisted balance/referral metadata and payment-email integration retained.
- [x] Explicit rescheduling preserves cancellation throughout provider preparation and restores only its own marker on failure; newer cancellation wins. GHL now uses the existing hourly sweep rather than creating a redundant per-payment cron. Existing legacy cron registrations are not deleted; guarded callbacks cannot charge cancelled records.
- [x] Final 485 tests across 13 focused suites pass, including 61 cancellation/race/provider tests, 7 mocked persistence/SQL tests, 15 UI policy/render tests, existing PayPal/auth/referral/webhook/email tests and all 315 redesign regressions. Whole-project TypeScript, production build and whitespace pass. No full historical-suite pass is claimed.
- [x] Actual Chromium 1440×900 and 390×844 with synthetic authentication/payment records and fully intercepted tRPC mutations pass confirm/dismiss (no write), one cancellation write, pending disabled buttons, persistent refresh, hidden charge controls, failed/unscheduled eligibility, fully-paid/pending exclusion, actual $99 confirmation, no false success on conflict, blocked pending-cleanup display, recheck, empty/past-date validation and deliberate future-date rescheduling. Zero page errors or unexpected provider/API mutations. QA script, screenshots and logs remain outside the repository.
- [x] Uploaded redesign files, current public pages/assets, app routing, schema, credentials/settings, tracking and real-visitor recording-OFF state preserved. No actual patient payment/cancellation, provider order, sweep/retry, booking, contact write, webhook or message was performed during QA. Requirements/architecture updated; all previous todo bytes and unrelated unchecked items preserved.
- [x] Operational limit disclosed: a request already sent to Stripe/PayPal can finish before cancellation reaches it. Such conflicts/unknown outcomes block further attempts and require provider reconciliation; no reconciliation dashboard or automatic claim expiry is introduced. Database CAS tested with mocked SQL adapter, not live concurrent DB/provider integration. Auto-publish verified OFF; checkpoint only, no publication.


## 2026-12-16 — Approved isolated redesign green/teal theme (checkpoint only)

- [x] Preserve the owner's latest decision: colors only; every current CTA destination remains unchanged. No new weight-loss/medication assessment, deposit, booking or thank-you connection.
- [x] Inventory all 22 `/redesign/` pages: 1,493 clickable controls, including navigation/footer and existing local UI controls. Complete inventory and actual screenshots remain outside the repository in `/home/ubuntu/redesign-theme-review/`.
- [x] Add an exact, versioned, 30-minute origin-theme marker with explicit downstream route allowlist. Normal live/masterclass/admin/unknown routes clear only the new marker; direct live flows retain their original pink colors. No patient/payment/booking data, URL changes, network calls or tracking added by the theme bridge.
- [x] Apply scoped color-only CSS and bounded pre-paint inline color mapping to existing connected popup/payment/booking/confirmation/thank-you shells. Preserve alpha, original gradient direction/stops, white endpoints, transparent loader segment, geometry, typography, animation and all original functionality.
- [x] Reuse supported conditional Stripe/PayPal appearance color options only. Preserve processor selection, amounts, capture/verification, callbacks, payment readiness, all providers, tracking, webhooks and database behavior.
- [x] Use a new color-only copy of the actual care-team booking wordmark for redesign visitors. Original image remains untouched; dimensions, alpha, all non-magenta pixels and original crop/position are preserved.
- [x] Core theme/injection/CTA suites: 467/467 tests pass across four files. Existing-flow scoped gate: 572 pass, four explicitly excluded pre-existing historical scope/provider-source assertions, 11 passing files. Original assertions and frozen hashes retained through strict exact recorded inverses; no full historical-suite pass claim.
- [x] Whole-project TypeScript, production build, whitespace checks and compiled/source theme-asset byte parity pass.
- [x] Actual Chromium at 390×844 and 1440×900: all 22 drafts green; real hormone/menopause deposit controls open existing contact/payment UI; mocked payment callback reaches existing `/thank-you`; free-call destination remains `/care-team-booking`; existing weight-loss drawer and medication links preserved; query/hash unchanged; direct live pink/reset verified; no page errors.
- [x] Additional actual browser edges at both widths pass: exit panel and hover, exact-origin/frame mocked booking-complete message through the real handler to `/care-team-booking-confirmed`, original confirmation gradient/stops, real payment-verification ring with opaque top and alpha-0.2 body, error screen green, V3 popup pink. Storage failure leaves explicit redesign routes green and shared downstream default pink.
- [x] White-on-enabled-primary-button contrast: 12.39:1 against #003B3E, 14.63:1 against #002E31 (WCAG AA). Bright #008F83 is an accent, not the white-text primary-button fill. Settled actual popup buttons verified white.
- [x] Exact 12-file production integration inverse reconstructs baseline 057423e9b0ab2760ca61f034e609661cff6fa653. All 101 uploaded redesign originals remain byte-identical. All other tracked production files, including Admin Payments cancellation and PayPal router, remain unchanged.
- [x] Independent read-only audit found a static file-serving header difference, now corrected and independently rechecked. `/weight-loss-intake` retains its exact original `sendFile` handler; only two theme asset lines added to the existing standalone head. Actual HTTP 200, original Accept-Ranges/Cache-Control/Last-Modified, 64-byte Range 206 and conditional 304 pass. Actual desktop/mobile direct/default versus redesign-origin flag checks pass without errors or provider calls.
- [x] Preserve the original 788,549-byte todo prefix and every unrelated unchecked item; append this audit only. Requirements and architecture reconciled with expanded scope and existing/unfinished flows.
- [x] Provider SDK/RPC/payment/booking/tracker activity fully mocked or blocked for this QA; no new real or Sandbox provider transaction, appointment, patient/contact/database write, webhook delivery, SMS/email, calendar save, secret/settings change or scheduled-worker activation. Real-visitor recording stays OFF.
- [x] Cross-origin calendar, portal, bank and wallet interiors remain vendor-controlled and are not recolored or reconfigured. Screenshots identify blocked calendar interiors and mocked success states honestly.
- [x] Checkpoint-only approval; auto-publish verified OFF through current project configuration. No publication requested or performed.


## Owner-approved public `/redesign/` namespace release — December 16, 2026

- [x] Latest owner “make it” authorizes enabling all 22 existing redesign pages on the public domain and one publication. Automatic publishing verified OFF (configuration revision 4). Real-visitor recording remains OFF; no existing live page replacement, live navigation/sitemap activation, new CTA wiring or provider settings changes.
- [x] Production registers the same guarded redesign handler against `dist/redesign/standalone/website`; Preview retains its existing source root. The unchanged bridge and existing deposit entry resolve from the matching packaged components directory. Explicit disabled registration still rejects without reading source files.
- [x] Build compiles the existing deposit HTML/TSX rather than introducing a new checkout. Removes only the exact development refresh preamble and newly build-injected Manus runtime from the isolated child; keeps other HTML entries/runtime injection unchanged. Staging verifies and copies all 101 original files by manifest size/SHA256, keeps compiled child/bridge outside the public static root and leaves all referenced JS/CSS assets available.
- [x] Preserved noindex/nofollow/noarchive, no-store/no-referrer, CSP, read-only draft guards, existing clean redirects/query preservation and pricing-to-services redirect. Hormone/menopause retain exactly three approved deposit and three care-call anchors each. Weight-loss/medication assessment destinations remain unchanged and unconnected.
- [x] Five focused suites: 690 tests pass, including 223 actual production-package tests for all 101 original files, all 22 clean pages, all 79 non-HTML assets, compiled child assets with byte equality/non-HTML MIME, existing root parity, strict four-file production integration inverses, guards and traversal rejection.
- [x] Twelve scoped regression suites: 795 tests pass; four previously recorded historical cases explicitly excluded by the existing negative filter. Original assertions/hashes preserved with an exact current public-delta fixture layered before the earlier theme inverse; no full historical-suite pass claim.
- [x] Whole-project TypeScript, production build and whitespace checks pass. Actual compiled-package Chromium checks at 390×844 and 1440×900 pass: all 22 pages green, hormone/menopause contact/payment/booking UI, mocked payment thank-you handoff, existing weight-loss interactions, query/hash preservation and live pink reset; no page errors. All APIs/providers/trackers intercepted before load. Isolated Express route/static server only; no full app startup, database writes, workers, real payments, bookings, patient messages or webhook replay. Evidence outside repository: `/home/ubuntu/redesign-public-review/` and `/home/ubuntu/redesign-public-*.log`.
- [x] Scope audit against 92cc515: all 101 uploaded originals and all pre-existing frontend/provider/tracking/payment/booking/DB code unchanged. Four existing production integration files only (core, redesign handler, Vite config, package build command), two new build scripts, exact fixture/test seams and reconciled requirements/architecture. Existing todo prefix and unchecked items preserved.
- [ ] Record the authorized release checkpoint, publish once and verify the public URLs. This audit is pre-publication; do not interpret passing local/compiled checks as a publication receipt.


## Approved Reserve section button replacement — checkpoint only, December 16, 2026

- [x] Owner explicitly approved checkpoint-only implementation on `/redesign/hormone-therapy` and `/redesign/menopause`; no publication. Automatic publishing freshly verified OFF at configuration revision 4.
- [x] Replace only the right-hand `#book` prototype form card (including its hidden prototype success block) with the exact two existing hero anchors: filled Book your visit · $50 deposit and outlined Free 15-min call: (888) 362-7011. Existing classes/labels and green/teal styles retained; section-local stacked layout only. Heading, explanatory copy, benefit list, support links and every other section unchanged.
- [x] Response-time helper scoped to the two exact uploaded page filenames before existing CTA rewiring. All 101 uploaded originals unchanged. Both new links reuse the existing deposit overlay and exact `/care-team-booking` destination; no new checkout, provider/mode or calendar. Four approved deposit/four care-call anchors per page, including retained left support call. Original inline form script remains unchanged and safely exits when form is absent.
- [x] 725 tests across six affected suites PASS, including 35 new exact-card/outside-byte/script/style/other-page/idempotence/decoy/strict-inverse tests. Actual packaged routes/101 originals/22 pages/79 assets/guards/bridge/payment theme regression tests remain passing. Only truthful four-link count and approved replacement baseline adaptations; frozen earlier integration fixture JSON unchanged and exact new two-line inverse layered before existing public/theme inverses. No full historical-suite claim.
- [x] Whole-project TypeScript, production build and whitespace checks PASS. Actual isolated compiled-site Chromium checks on both pages at 390×844 and 1440×900 PASS: no form fields, exact two hero buttons, existing green deposit contact popup opens, care-call reaches existing calendar shell, no overflow/page errors or failed local assets. All API/provider/calendar/tracker traffic mocked or blocked before load; no payment/order/capture, contact submission, real booking, DB write, webhook/message or worker startup.
- [x] Scope from published 5ff2d415: existing response handler gains only new helper import/call; new helper plus strict fixture/tests, narrow existing test-reader/count adaptations and reconciled requirements/architecture. All unrelated pre-existing production files, shared modal/provider/tracking/DB code, source assets and build settings byte-identical. Existing todo prefix and unchecked items preserved. QA screenshots/results outside repo at `/home/ubuntu/redesign-reserve-review/`. Save the approved checkpoint without publishing.


## Approved redesign homepage Supplements shop link — checkpoint only

- [x] Owner approved changing only the Supplements service card Learn more destination on `/redesign/` to exactly `https://us.fullscript.com/s/jal-deek/shop`. Native same-tab navigation retained. No publication; automatic publishing verified OFF, configuration revision 4.
- [x] Response-time helper targets only index.html and the existing service_card/supplements anchor, preserving uploaded source bytes, all text/style/images, the other five service cards and four menu/footer Supplements anchors. Only the marked card and exact URL bypass the homepage click guard; altered paths, query/hash additions, other external links and all prototype submissions remain blocked. Other pages and existing hormone/menopause Reserve buttons unchanged.
- [x] 763 tests across seven affected suites PASS, including 38 new exact-destination/scope/markup/guard-negative/strict-inverse tests. Existing source-preservation assertions retained via an exact two-fragment integration inverse layered before the prior Reserve/public/theme inverses; earlier frozen fixture JSON unchanged. Whole-project TypeScript, production build and whitespace PASS. No full historical-suite claim.
- [x] Actual isolated compiled-route Chromium checks at 390×844 and 1440×900 PASS: clicking the card's Learn more span navigates to the exact shop URL in the same tab, no guard dialog/page error, unrelated external link still blocked, other Supplements anchors unchanged. Fullscript navigation intercepted before external load; no external shop interaction, API/provider/DB/booking/payment/webhook/message or tracking activity. Original 101 uploaded files and unrelated production files remain byte-identical. QA-only logs/results outside repository at `/home/ubuntu/redesign-supplements-review/`.
- [x] Preserve entire previous todo prefix, all earlier unchecked items and existing unpublished work; save this update as a checkpoint only, do not publish.

## Approved Supplements shop URL correction — checkpoint only (2026-12-17)

- [x] Replace the `/redesign/` homepage Supplements card destination with `https://us.fullscript.com/s/medmethoddirect/shop`. The sole production change is the shared URL constant, which also updates the existing exact marked-link guard exception.
- [x] Update current requirements and architecture in place; retain previous audit entries unchanged. Add explicit regression coverage rejecting the former `https://us.fullscript.com/s/jal-deek/shop` destination.
- [x] All 764 focused tests in seven redesign suites pass, including 39 Supplements tests. Whole-project TypeScript, the current isolated route bundle and whitespace checks pass.
- [x] Actual Chromium clicks at 390×844 and 1440×900 reach the exact new URL in the same tab. The shop request is intercepted before external access; the other external-link guard still blocks navigation, four original menu/footer Supplements anchors remain unchanged, and no page errors occur.
- [x] Exact single-constant inverse and changed-file audit confirm all uploaded originals, other production files, existing Reserve buttons, design, provider/payment behavior and safeguards remain unchanged. Earlier todo content and outstanding items are preserved.
- [x] Verify `publishing.auto_publish:false` in current configuration revision 4. This approval is checkpoint-only; do not publish or interact with the actual Fullscript shop.


## Approved five-drug shared redesign intake — checkpoint only (2026-12-17)

- [x] Apply the owner's attached instructions directly, without another confirmation. Connect only the five named compounded-drug drafts to one `/redesign/intake` copied from the actual green LP. The existing handler gains exactly one import and one registration line; source uploads, live pink pages, `/Tirzepatide-LP`, `/my-intake`, other prototype destinations, existing Reserve/deposit/free-call behavior and Supplements link remain unchanged.
- [x] Define five products and all eleven exact price/plan/size variants in a draft catalog. Preserve source `1-month`/`3-month` parameters with explicit normalization, validate metadata and quotes, preselect the requested option, scrub URLs, and wire every matching CTA including header Get Started links through a supplemental config response. Invalid/duplicate/unsupported metadata disables checkout.
- [x] Retain the original clinical sequence, auto-advance/Back behavior and dual masking. Q9 remains the state question with drug-specific wording. Medication history, pre-approval, summaries, form/schedule and prices follow the selection. Put selected medication/form/schedule/price directly below the mobile pre-approval heading. Keep the gastroparesis first sentence only. Use patient-entered goal illustration rather than reattributing tirzepatide efficacy to other products. Keep oral-contraception interaction wording limited to tirzepatide injection.
- [x] Copy all five actual pink clinical document bodies byte-for-byte: GLP-1 Weight Care Consent, General Consent to Treatment, Telehealth Consent, Notice of Privacy Practices and Medication Policy. Preserve the three LP consent fields and typed signature, add manual five-document electronic-signature/contact agreements and optional unencrypted-SMS consent. Never auto-check. Default weight-only; exact pink personal-breast-cancer acknowledgement appears only for explicit hormone care plus that history, never weight-only. Real Terms/Privacy/Shipping draft links open new tabs without losing progress.
- [x] Apply semaglutide injection science at response time with the same cards, three specified primary trial facts, exact references and disclaimer. All three PubMed links open in a new tab through an exact marked-link allowance. Semaglutide-drops injection-vs-drops distinction and original source bytes remain unchanged; no negative drug comparison added.
- [x] Retain Corepay/NetValve secure Sandbox fields and durable single-Sale/native inquiry/exact-amount verification in a separate draft clone. No credentials/provider settings/live price changes. Actual isolated table/key namespace avoids the live order store; no DDL or shared DB writes executed. Normal provider actions are blocked in development and require preprovisioned `redesign_glp1_orders` in production. Missing setup fails safely; no normal checkout success claim. No Live activation or fulfillment setup is performed.
- [x] Build and browser-log both existing Keragon event field shapes with new product/care/consent context, delivery OFF. Existing receipt lacks fulfillment data, so those keys stay null; generated-document fields stay null. Explicit demo uses fixed fake identity, no provider/DB writes and `payment_verified:false`. No Keragon, GHL, Spruce, SMS, Meta, Hotjar or Contentsquare sends, recording activation, real intake/order/charge or worker startup.
- [x] All 1,037 tests across twelve affected suites PASS, including new real-route, catalog/context, exact pink-copy, strict medical/consent, mock secure-payment and log-only payload tests. Earlier frozen assertions/hashes retained through exact approved inverses; no broad stripping or full historical-suite claim. Whole-project TypeScript, production build and whitespace checks PASS. Every existing compiled public asset remains byte-identical to the clean baseline.
- [x] Actual isolated compiled Chromium QA at 390×844 and 1440×900 captures Q9 and pre-approval for all five drugs (twenty screenshots). All eleven variants/quotes, full fake quiz→mock checkout→Phase2→manual consents→signature→next steps, conditional hormone acknowledgement, Back/history clearing, policy new-tab progress, every source-page CTA and fresh non-demo no-hook/no-demo-text checks PASS with no page errors. External traffic and all provider/DB/clinical actions are blocked before handlers. Review evidence is outside the repository under `/home/ubuntu/redesign-intake-review/`.
- [x] Preserve the entire previous todo prefix and all unrelated unchecked items. Reconcile requirements/architecture in place. Verify automatic publishing remains OFF before the checkpoint push. Owner controls publication; do not publish.
- [ ] Before enabling normal draft Sandbox checkout, provision only the isolated order table using the documented existing storage contract and review product fulfillment eligibility. This task performs no migration or transaction.
- [ ] Before publication, owner/clinical team must review the verbatim pink documents' existing blank NPP effective-date/privacy-officer fields and optional $97 video wording against the intended program. Do not invent legal/administrative replacements.

- [x] Final independent review identified a real medication-switch branch bug: clearing the earlier drug-specific history could leave checkout with a missing required answer. Corrected the copied intake only: a drug change made after that question returns to it, clears prior detail text and cancels stale transitions; the medication-choice handler does not auto-skip the redirected question. Same-drug plan/size changes retain history. Added twelve permanent execution cases, covering state/choice/contact/plan/checkout switches, earlier-screen changes, same-drug plan changes and payment-busy denial.
- [x] Final corrected gate supersedes the earlier count: all **1,049 tests in twelve affected suites PASS**. Whole-project TypeScript, production build, whitespace and the byte-identical existing compiled-public-asset map PASS. No full historical-suite or provider-transaction claim.

## 2026-12-18 — Approved 45-minute thank-you intake preparation (checkpoint only)

- [x] Update only existing `/thank-you` production component: exact three owner-approved preparation titles/descriptions. Replace Step 1 direct portal registration with same-tab `https://intake.medmethoddirect.com/my-intake` and exact “Start my intake →” label. Reuse that literal link in a prominent top-of-page full-width mobile action; no name, email, patient data, query or hash interpolation. Leave other thank-you/booking pages and external intake application unchanged.
- [x] Preserve confirmation/deposit copy, amount-neutral remaining-balance note, both phone actions, original GHL calendar source/attributes/eager loading and position, metadata, normal/session/module conversion guards, physician-booking listener, demo suppression and redesign-origin green/teal behavior. No payment, scheduling, integration, recording or secret changes.
- [x] Add execution-based exact-copy/link/privacy/calendar/phone/normal+demo tracking tests and a strict eleven-fragment, full-SHA, UTF-16-offset inverse reconstructing the entire saved page. Apply the inverse only at historical theme/homepage-demo source-reader seams; original expectations, fixtures and hashes remain frozen. New + existing balance + theme gate: 49 tests across three suites PASS. Whole-project TypeScript and production build PASS. Compiled ThankYou chunk has exact new copy/link and preserved payment/tracking strings; all 101 staged uploaded originals remain byte-identical.
- [x] Actual Chromium public-preview QA PASS at 320×740, 375×812, 390×844 and 1440×900, plus green-theme 390×844 and 1440×900: both exact same-tab links, keyboard activation intercepted before external intake loading, primary button fully above fold, all three exact steps, unchanged balance/phones/calendar, no overflow or page errors. Provider/calendar/tracker/API and non-read requests blocked before load; calendar uses an explicit screenshot-only placeholder. Screenshots and JSON evidence are outside the repository in `/home/ubuntu/thank-you-intake-qa/`. No actual appointment or intake submission was performed.
- [x] Independent read-only review found no concrete implementation bug. Broad six-suite baseline and current both have 140 passing tests, the same three pre-existing failing tests and two suite-load errors from historical frozen PayPal/Meta source scopes; zero newly failing names. Do not claim a whole historical-suite pass or repair unrelated production behavior.
- [x] Preserve previous todo prefix and all unrelated unchecked entries; reconcile requirements/architecture. Fresh canonical main matches the starting checkpoint. Automatic publication confirmed OFF; save only the approved narrow checkpoint without publication. No real booking, payment, patient submission, messages, webhook, external intake account creation, tracker delivery or worker execution.
- [x] Final unobscured desktop/mobile screenshots visually reviewed. Capture the same existing application locally to omit the injected Manus preview overlay; no production styling or page changes for screenshots. The six public-preview browser results are preserved separately; six matching local capture cases also PASS. All 101 originals and staged build copies match the import manifest.

## 2026-12-18 — Approved booking-first thank-you gate (checkpoint only)

- [x] Change only the existing `/thank-you` production page. Exact new deposit subtitle; two-step progress with booking current, intake grey/locked and “Unlocks after booking”; top “Book my call ↓” scroll action; unchanged virtual badge; calendar gains STEP 1. Before genuine completion, there are zero intake anchors anywhere and the sole Step 2 intake button is disabled without an href. Keep the three exact preparation descriptions/headings; number those cards 2–4 after calendar Step 1 without changing their three-card preparation heading.
- [x] Reuse the byte-identical `isPhysicianBookingComplete` detector in a separate page-local UI listener guarded to the same normalized route. Preserve exact origin, iframe window, calendar ID, completion envelope and nonblank fingerprint validation. Keep the existing tracking installer and both original homepage-demo/deposit conversion effects byte-identical. Payment `booking_complete`, provider redirects, malformed/wrong-window/wrong-origin messages and transient Schedule receipts cannot unlock intake. Successful analytics is not required for a verified booking to unlock UI.
- [x] Persist only a boolean UI session flag after verified completion, with isolated normal/demo keys. Ordinary sessions may read the existing genuine Schedule completion marker, but never write/remove pixel completion or receipt keys. Store no fingerprint, appointment, patient or contact data. Storage failure still unlocks the mounted page but honestly cannot restore after refresh. Fresh completion updates progress to Booked/current intake, replaces the top action, scrolls to Step 2, focuses its exact same-tab intake link and highlights it for 2.5 seconds; duplicate/restored completion does not refocus or restart the highlight. New scroll actions use instant behavior for reduced motion despite the unchanged global smooth-scroll CSS.
- [x] Add 49 permanent stateful execution cases exercising the actual shipped page and detector/listener, including gating, invalid messages, analytics unavailable/false/true, persistence, denied storage, demo isolation, exact private links, focus/highlight, cleanup and source scope. Preserve all 26 earlier intake-update assertions through a strict nineteen-fragment full-SHA/UTF-16 latest-first inverse and two narrow historical-reader adaptations. Focused 98 tests in four suites PASS. Whole-project TypeScript, production build, whitespace and compiled booking-first chunk checks PASS. Broad baseline has 166 passing tests, three failing tests and two suite-load errors; current has 215 passing tests with the same three failed names and two load errors. No whole historical-suite pass or unrelated frozen-fixture repair is claimed.
- [x] Final actual Chromium QA against the same existing application PASS: 320×740, 375×812, 390×844 and 1440×900 pink; 390×844 and 1440×900 green; additional 390×844 normal-motion flow. Verify zero pre-booking links, exact-origin identified child-window mocked completion, actual wrong-origin/wrong-window and malformed-message rejection, calendar scroll, automatic Step 2 scroll/focus/highlight, duplicate suppression, refresh restoration, same-tab intercepted intake destination, unchanged balance/phones/copy/calendar/colors, no overflow or page errors. External provider/tracker/API/non-read traffic is blocked before load. Calendar mock explicitly states no appointment is created. Requested desktop/mobile before/after and focused/locked intake screenshots are outside the repository in `/home/ubuntu/thank-you-booking-gate-qa/`; clean localhost captures omit platform preview overlays without changing production styling.
- [x] Independent read-only detector and final implementation reviews found no confirmed bugs or scope breaches. All 101 uploaded originals and compiled copies match the saved import manifest. All other pre-existing tracked files remain byte-identical; preserve the complete previous todo byte prefix and unrelated unchecked entries. Reconcile requirements/architecture, verify canonical main matches the starting checkpoint, confirm automatic publishing OFF at configuration revision 4, and save only this narrow checkpoint. No publication, real booking/payment/patient submission, intake account creation, provider setting/secret/integration change, webhook/message, tracker delivery, real-visitor recording activation or worker execution.

## 2026-12-18 — Always-visible physician-calendar intake notice (checkpoint only)

- [x] Follow the owner's simplified request instead of the proposed conditional acknowledgement feature. Add only one static notice directly before the unchanged 45-minute booking iframe on `/thank-you`, with the exact text: “Booking for today? Please complete your intake before your appointment. If it isn't finished by then, we'll need to reschedule you.” Always visible, no checkbox, date detection, extra gate, GHL recording or new credential dependency.
- [x] Calm pale-green surface, subtle green border and dark-green Montserrat 14px relaxed text; measured contrast 7.57:1. Every existing production byte outside the ten-line notice insertion remains unchanged. Preserve all booking/intake state, session memory, scroll/focus/highlight, links, calendar settings, payment/tracking rules, pink/green flow styling and other pages.
- [x] Eight new strict copy/style/full-SHA single-insertion preservation tests and two actual-page before/after normal/demo execution cases. Extend only the historical inverse chain and source-pin seam; original historical assertions and fixture hashes remain unchanged. All 220 focused tests across five suites, whole-project TypeScript, production build and whitespace checks PASS. Compiled ThankYou chunk contains the exact notice. All 101 imported originals and compiled copies match their manifest.
- [x] Provider-blocked Chromium checks PASS at 320×740, 375×812, 390×844 and 1440×900 in ordinary pink flow, plus 390×844 and 1440×900 in green flow. Notice is readable, directly before the iframe, unchanged before/after mocked completion; no checkbox, overflow or page errors. Existing intake lock/unlock/focus remain intact. Desktop/mobile notice screenshots visually reviewed; QA artifacts are outside the repository in `/home/ubuntu/thank-you-notice-qa/`. No real booking, payment, patient submission, webhook/message or tracker delivery.
- [x] Preserve the entire previous todo byte prefix and all unrelated files. Canonical main matches the baseline. Automatic publishing verified OFF at revision 4; save only this approved checkpoint, without publication. No existing credential, provider configuration, integration, recording or worker changes.

## 2026-12-18 — Repair premature intake unlock from stale session flags (checkpoint only)

- [x] Reproduce the actual source-level failure in provider-blocked Chromium: a fresh visit has zero intake anchors, but either old UI completion or old Schedule completion boolean creates two clickable intake links without any current booking event; isolated demo flag has the same problem. Published asset inspection also found those old restore paths. Do not claim access to the owner's actual browser storage or that these observations prove their exact browser cause.
- [x] Repair only `/thank-you` gate logic. Remove all legacy UI/Schedule session flags from intake authorization; leave analytics markers untouched. Verified exact-origin/current-calendar completion alone creates a four-field anonymous UI record in the current `history.state` entry, preserving router fields and URLs. Same genuinely booked entry survives refresh/back; a new navigation starts locked despite all stale flags. Invalid/cross-mode/unavailable history fails closed, while a verified in-memory transition still unlocks if persistence is unavailable. Keep normal/demo isolation and fresh-only scroll/focus/highlight. No date/checkbox/GHL recording feature is added.
- [x] Entire JSX, note, copy, styling, links, calendar settings, deposit tracking effects, strict detector and all other production files remain byte-identical. Add 42 current-page execution/scope regression cases and a strict four-fragment/full-SHA inverse; two narrow historical readers and the latest-first notice inverse preserve all prior frozen assertions/fixtures. All 262 focused tests in six suites, TypeScript, production build and whitespace checks PASS. Compiled gate has no legacy restoration keys and retains the exact notice. All 101 imported originals and compiled copies match their manifest.
- [x] Six actual Chromium cases PASS: 375/390/1440 ordinary pink, 390/1440 green and 390 homepage demo, all with stale flags preloaded. Disabled native intake action has no href and clicking cannot navigate; zero intake anchors before verified completion. Negative messages do not unlock. Exact-origin provider mock creates two same-tab links and focuses/highlights Step 2. Same-entry refresh/back remains unlocked without new highlight; navigating away and entering a new thank-you visit relocks. Router state, URLs, note and analytics marker remain unchanged; no overflow or page errors. Screenshots visually reviewed; QA-only opaque-frame initializer error corrected without production changes. No real booking, payment, patient submission, provider/API/tracker write, webhook/message, recording activation or worker activity.
- [x] Preserve previous todo byte prefix and every unrelated file. Canonical main matches the starting checkpoint; automatic publishing remains OFF at revision 4. Save this repair as a checkpoint only; do not publish. The owner must publish this newer checkpoint for the public site to receive the repair.


## Redesign compounded intake validation and durable payment recovery — checkpoint only

- [x] Apply only to the isolated `/redesign/intake` compounded flow. Preserve all live pink pages, live green `/Tirzepatide-LP`, `/my-intake`, the completed thank-you booking gate, existing integrations/unpublished work and all 101 uploaded originals.
- [x] Add optional one-tap email-domain suggestions, email review/Edit on plan and checkout, and exact inherited-schema email validation. Malformed prior email at checkout has its own masked error and Edit action, never card-error blame.
- [x] Add masked inline errors, aria associations and first-invalid focus on every collected question/field, numeric ranges, required groups/details, shipping/address/DOB, medication rows, all copied consents/signature/hormone-history conditions and optional-text limits. Exact adult and treatment/shipping-state checks on client/server; long state notice is full-width directly under its shipping row.
- [x] Save all collected Phase 1 answers in the isolated encrypted order before Sale. Durably allow one Sale attempt per immutable order; lock ambiguous results, preserve authoritative decline retry lineage, and independently verify exact order/site/native ID/currency/amount/shipping.
- [x] Persist only opaque checkout UUID plus 256-bit recovery capability/version in browser storage before create; hash capability in encrypted server metadata, never clinical payload. Restore ready/declined/paid/completed/pending states without fresh checkout or replay. Bound full recovery fetch/body to 60 seconds; unavailable recovery retains identity and support/status-check next step.
- [x] Use documented NetValve clientOrderId and bounded GET /orders exact lookup for a lost Sale acknowledgement, followed by independent inquiry/linked-order verification. Public schema documents no idempotency key or guaranteed replay prevention; no provider-idempotency guarantee claimed. Empty/duplicate/truncated/mismatched/unavailable results stay locked, never replayed.
- [x] Lock Pay synchronously with Processing..., ignore extra taps, display exact authoritative-decline/uncertain/HSA-FSA messages, and hide raw processor details. Keep secure hosted card fields and existing Sandbox mode.
- [x] Isolate readable adapter/validator source and reproducible scoped build; shared live adapters remain byte-identical. Final 373 tests / 8 focused Vitest suites and 30 actual Chromium frontend tests PASS. Six mobile screenshots plus actual HTML/wrapper/adapter mocked success, decline, lost-response reload, pending refresh and fresh/cold-ready quote-race checks PASS with one create/capture and no external requests/runtime errors. Production build, fresh nonincremental compatible TypeScript, syntax, whitespace and source/build parity PASS; default TypeScript retains two pre-existing TS2802 errors in untouched live adapter.
- [x] Audit absent brand intake: original four brand cards/drawer links are assessment placeholders, not a form/API; no brand intake exists in current nondependency source/reachable history. Preserve its original $49 post-prescription promise; do not route it into compounded charging or restore superseded save-card code.
- [ ] Brand-intake changes remain blocked until the actual brand intake URL/file/task/checkpoint is supplied. No brand screens or null upload-payload implementation is fabricated.
- [ ] Full-intake-before-charge is partial: all collected Phase 1 answers are saved before Sale; existing Phase 2 medical/consent/signature questions remain after payment and are saved when completed. No sequence rewrite or claim that future answers were saved before collection.
- [x] Keragon sending, GHL health-data delivery, real-visitor recording and publication remain OFF. QA uses detached FakeStore/mocked SDK/API only; no production database write, real/Sandbox provider transaction, clinical submission, booking, SMS/webhook or worker execution. Auto-publish verified OFF at configuration revision 4; save this change only as an unpublished checkpoint.


## 2026-12-22 — Redesign post-payment medical-file continuity (checkpoint only)

- [x] Extend only the isolated five-drug compounded `/redesign/intake` flow after the approved payment-recovery checkpoint. Show the exact Step 2 of 3 medical-file heading and Pay / Medical file / Done stages. Preserve the live pink pages, live green `/Tirzepatide-LP`, `/my-intake`, original drafts, all integrations and completed thank-you booking gate. Brand intake remains absent and unchanged.
- [x] Supersede completion-only medical persistence with per-answer partial server autosaves, immediate screen saves, serialized optimistic versions, visible Saving / Saved / Unable to save status and Retry. Allow incomplete/blank answers without inferring consent; final strict medical validation stays unchanged. Recovery/session/resume never create or capture payment. Offline or conflicting saves block final completion rather than displaying false success.
- [x] Add a random 32-byte, 43-character seven-day resume capability for the verified original order; encrypted raw token plus indexed hash, no patient data in URL, no expiry extension, and revocation/draft cleanup after completion. Restore Phase 1 context, saved medical draft and medical screen. Consume and scrub the query before recording code, with a separate opaque sessionStorage resume pointer for clean-URL refresh; leave the existing localStorage payment pointer untouched.
- [x] Keep strictly bounded, allowlisted Phase 1/medical answers and screen in sessionStorage only, separated by mode/order. Restore refresh and app switching. A same-order unsaved draft with a different server version now preserves both snapshots and pauses saves/completion until the patient chooses Use this tab's answers or Use saved answers. Clear PHI inputs, memory, session answers and the separate resume pointer on explicit close/finish or successful completion; epoch guards reject late repopulation. Do not clear on temporary app switching/pagehide.
- [x] Persist only encrypted contact-event logs: mmd_redesign.medical_file_incomplete after >= one hour from verified payment, and mmd_redesign.medical_file_complete on completion. Exact keys are event, first_name, last_name, email, phone, tag, resume_url, remove_tags, is_test; no health/order/drug/payment fields. Incomplete tag is medical-file-incomplete; complete tag medical-file-complete removes the incomplete tag. Deduplicate each event and suppress incomplete work after completion. No GHL sender, texts, emails or Keragon delivery is enabled.
- [x] Implement the inactive managed POST /api/scheduled/redesign-medical-reminders callback: verify HS256 platform JWT/project/expiry/cron identity, resolve GetUserInfoWithJwt, then compare its exact taskUid with an enabled encrypted scheduler registry row in the existing table. Ignore callback-body identities. Supply inert binding/native CLI build artifacts, production/trusted-host/explicit-enable gates, five-minute managed UTC cron 0 */5 * * * *, max five eligible records and numeric-only output. No schedule registration, binding execution, database write, DDL or worker activation occurred. Owner publication and later setup are required; polling/downtime/backlog can delay the one-hour check.
- [x] Add the requested doctor-decline full-refund draft sentence at checkout/order terms, consents and confirmation, retaining literal [REFUND TIMING] plus the explicit draft processing disclaimer. Existing subscription policy says nonrefundable; the program-specific draft offers a doctor-decline refund but provides no timing or automatic-processing implementation. Original policies remain byte-identical; no refund automation is invented.
- [x] Final 663 tests / 13 isolated Vitest files and all 53 actual-script frontend tests PASS. Fresh nonincremental TypeScript with existing compatible downlevelIteration flag, production build, syntax, whitespace and source/staging parity PASS; default TypeScript retains the two known pre-existing TS2802 errors in untouched live code. Integrated actual HTML/wrapper/adapter mocked mobile checks PASS for one create/capture, answer saves, same-screen refresh/app switching, other-device resume and clean-URL refresh, strict UI completion/session cleanup, offline retry and explicit close. Three final 375x844 screenshots reviewed; no page errors or external requests. Native rollout-comment mismatch was corrected without weakening any existing test.
- [x] Verify all 101 imported sources and staged copies against their manifest, protected live files and shared original adapter/bundle unchanged, no missing baseline files, and entire previous todo byte prefix preserved. Automatic publishing freshly verified OFF at configuration revision 4. Save only this approved scoped checkpoint; no publication, real payment/provider transaction, patient/clinical submission, booking, contact/message/webhook, recorder activation, secret/configuration change or normal application restart.


## 2026-12-23 — Normal Tirzepatide checkout Live/Sandbox secrets (checkpoint only)

- [x] Owner completed secure input for TIRZ_LP_NETVALVE_LIVE_API_KEY, TIRZ_LP_NETVALVE_LIVE_CLIENT_ID, TIRZ_LP_NETVALVE_LIVE_SITE_ID and TIRZ_LP_NETVALVE_MODE. Configuration revision 5 confirms all four entries configured; original Sandbox key/client revisions 3 and Site revision 2 remain unchanged. No credential values printed, copied into code or included in browser output.
- [x] Normal /Tirzepatide-LP lazily selects exactly sandbox or live from the server secret. Only absent defaults to Sandbox; invalid selector or incomplete selected triplet fails closed, with no cross-environment credential fallback. Shared fixed environment map uses official Production REST https://api.netvalve.com and publicly corroborated Production Token Fields https://tokenfield.netvalve.com; strict SDK versioned URL, allowed query keys, session UUID and real SRI remain enforced.
- [x] Keep secure inline hosted fields and immutable medication-plus-shipping quote. Preserve saved mode/Site/Client hash and one durable Sale claim. Cross-mode or merchant mismatch fails before Sale/mutation; test/demo Live orders cannot charge. Existing verified original orders recover without current credentials/network; old-mode uncertainty uses only saved-mode credentials for read-only inquiry/linked-order verification, never payment replay.
- [x] Normal browser config, fields, order and receipt must agree on mode/test flags; malicious hosts/SRI, preloaded/duplicate SDK sessions, late callbacks, duplicate taps, quote changes and uncertain results remain safely blocked. Read-only selected-mode display avoids false Sandbox/no-charge copy in Live. Exactly two HTML payment-note fragments change; every original style/clinical screen stays intact. Open prefill=demo remains simulated/provider-free.
- [x] Preserve exact shared Sandbox CSP export for redesign. Pin one existing redesignGlp1Payment.ts config/field helper import to its fixed-Sandbox gateway; every other byte of that file, separate redesign gateway/browser, medical continuity/reminders and thank-you booking gate remains unchanged. Existing verified-Live delivery/paid-Meta gates and payloads are preserved, not executed or extended. Recording remains OFF.
- [x] 1,259 tests across 20 targeted Vitest files PASS, including actual adapter mocks, normal router, mode/privacy, demo, exact scope and redesign payment/recovery/medical/scheduler regressions. Fresh compatible TypeScript (noEmit, incremental false, downlevelIteration) PASS; production build and whitespace PASS. Repeated normal bundle generation byte-identical; source/dist HTML and bundle exact parity. Full historical-suite pass not claimed.
- [x] Strict full-file/offset inverse reconstructs all eight existing production files to starting checkpoint 98e15eac; historical hashes/assertions retained behind the exact approved layer. Scope checks preserve all 101 uploaded originals and every unrelated prior tracked file. Prior todo prefix remains exact. Historical privacy harness receives its existing theme dependency; old startup scope reference uses current 98e15eac to retain already approved redesign startup code.
- [x] Read-only local HTTP200 normal public config returns provider netvalve, mode live; normal document allows only its exact Live hosted-field origin. Demo document HTTP200 has no provider CSP host and frame-src none. Served normal bundle matches source. No SDK initialization, provider transaction, payment, database write, clinical/contact/message/webhook or worker action was performed; existing managed watcher behavior was not manually changed.
- [x] Independent read-only final review found no likely blocker. Actual Live SDK session URL/SRI, merchant API authorization/routing and a real Live transaction remain UNVERIFIED. Parent CSP does not control vendor iframe telemetry; vendor review remains separate. Owner-selected Live secret is not reset; publishing this code will allow real checkout through Live. Later stored secret/mode changes require published runtime restart/redeployment.
- [x] Auto-publish freshly verified OFF at revision 5. Canonical main remains 98e15eac before the scoped commit; preserve both previous checkpoints 98e15eac and 669b6487. Save only this approved change and sync the connected existing GitHub mirror; do not publish.


## 2026-12-23 — Redesign checkout follows the shared NetValve mode (checkpoint only)

- [x] Owner authorized /redesign/intake to follow the same selected Sandbox/Live mode as /Tirzepatide-LP. Source inspection and a read-only published public config request confirmed redesign previously used NetValve but was independently fixed to Sandbox (HTTP 200, provider netvalve, mode sandbox). This supersedes only that fixed-Sandbox exception; no publication or real payment is authorized.
- [x] Redesign now reuses the exact existing strict secret configuration and hosted-field initializer, plus shared fixed environment origins. TIRZ_LP_NETVALVE_MODE selects sandbox or live and its matching existing triplet; absent defaults Sandbox, invalid/incomplete fails closed. No credentials inspected or changed. Preserve separate redesign catalog/encrypted order namespace, native transaction/amount/site/client proof and one durable Sale claim. Live rejects synthetic/test/demo inputs.
- [x] Capture requires the current selected mode and immutable merchant binding before mutation or provider work. Status reconciles only with the saved order's mode and matching merchant, never replays a Sale; cached verified orders need no config/network. Paid original-mode medical session/autosave/resume/completion continues after a selector change, without another payment. Existing encrypted storage, medical validation, seven-day resume and inactive schedule/heartbeat remain unchanged.
- [x] Actual redesign adapter validates config/fields/order/receipt/SDK mode and test-bit agreement, exact single allowed SDK origin/version/query/SRI, immutable quotes, identity and capability, synchronous locks, duplicate/late callbacks and existing SDK/RPC deadlines. Original-mode verified recovery is independent of current mode; unpaid cross-mode recovery stays blocked. Independent review found and fixed uncertain-to-authoritative same-mode decline recovery, allowing only a subsequent explicit authenticated retry lineage, never automatic payment replay. Four new tests reproduced the issue before the fix and pass afterward.
- [x] Mode-aware document CSP permits only the selected secure hosted-field origin. Any prefill selector, including malformed/duplicate attempts, remains provider-free with frame-src none. Only three payment-note/status fragment groups change in standalone HTML; all original styles and clinical screen markup are preserved. Read-only optional mode getter, checkout disclosure and disabled local payment logs derive truthful actual mode/test flags. Demo remains mocked; Live never claims no real charge.
- [x] Keep provider-backed redesign payments disabled in managed development before config/storage/provider actions. Preserve disabled Keragon/clinical dispatch, no onVerified/outbox/sender, no health answers to GHL and no new Meta/recording behavior. Medical reminder events remain logged only with their prior is_test contract; no schedule registration, worker execution or message sending occurred.
- [x] Final affected gate: 1,823 tests PASS across 31 passing files, one existing credential test/file skipped. Includes 104 new backend mode tests, 117 browser mode tests, 23 UI/privacy tests, 16 exact scope checks, previous normal mode/NetValve/diagnostic/router/demo/paid-Meta behavior and redesign payment/recovery/medical/scheduler/heartbeat/payload suites. Separate frozen paid-Meta scope suite retains eight historical failures; an exact detached 66ebf281 baseline reproduces the same eight identities and seven passes. No full historical-suite pass claimed or unrelated frozen hash changed.
- [x] Final fresh compatible TypeScript (noEmit, incremental false, downlevelIteration), production build, wrapper/bundle syntax and whitespace PASS. Repeated redesign bundle generation is byte-identical; source and staged standalone HTML/wrapper/bundle match. Build stages all 101 originals and only builds inert medical runners, without executing them. Normal live checkout HTML/gateway/adapter/bundle, shared environments/privacy, medical/schedule/heartbeat source and every unrelated baseline file remain byte-identical.
- [x] Exact seven-production-file UTF-8 offset/hash inverse reconstructs baseline 66ebf281; four narrowly affected existing test seams are recorded exactly. Previous normal-mode inverse/scope layering retains original hashes/assertions and rejects unknown edits. Requirements and architecture coherently use the shared selector while preserving all clinical/delivery/namespace safeguards. Entire prior task ledger byte prefix remains unchanged.
- [x] Read-only preview document HTTP 200 permits exact Live hosted-field origin only, reflecting the existing owner-selected Live setting; demo HTTP 200 permits no provider. Actual Live initializeSession SDK metadata/SRI, merchant credential authorization/routing and a Live transaction remain UNVERIFIED; the existing redesign order table remains a production provisioning prerequisite, not tested by writing shared data. Parent CSP cannot control vendor iframe telemetry; vendor privacy review remains separate. Owner publication is required for this redesign update, and later secret/mode changes require published runtime restart/redeployment.
- [x] Automatic publishing freshly verified OFF at configuration revision 5. Canonical origin/main fetched and still 66ebf281 before this approved scoped commit. Save a checkpoint and synchronize only the connected existing GitHub mirror. No publication, provider initialization/transaction, payment, shared-database write, patient/clinical/contact submission, booking, webhook, SMS/email, recorder activation, secret/config change or manual runtime/schedule activation occurred; existing managed watcher behavior was not altered.


## 2026-12-23 — Admin Payments: verified PayPal decline and manual balance retry (checkpoint only)

- [x] Owner requested single-record manual retry of a declined consultation balance. Prior SELECT/PayPal GET-only investigation proved the matched $50 deposit completed while the $149 native balance capture was DECLINED despite outer order COMPLETED; the legacy record was incorrectly fully_paid. No production patient correction or assistant-executed charge is authorized as QA.
- [x] Require exact stored order/payment custom_id/USD amount, one native capture and independent successful capture GET before balance completion or balance_paid email. Missing/mismatched/pending/refunded/unknown evidence stays blocked; native GET failure never falls back to embedded evidence. Successful balances return/log the native capture ID, not the enclosing order ID. Preserve consultation/referral amounts, deposit checkout, Stripe, Apple Pay source and unrelated WL2 paths.
- [x] Add protected read-only paypal.verifyBalance and separately amount-confirmed paypal.retryDeclinedBalance. Verification does not write or email. Legacy false fully_paid/cancelled-by-charge records can retry only after native balance decline and successful deposit proof; owner cancellation and active collection/scheduling claims remain blocked. A retry atomically transitions to failed with a durable unique claim, rechecks the prior capture after claim, validates the current record before each financial request, uses the saved card/Apple Pay source and original mode, and persists the new order before capture or uncertain outcome.
- [x] Manual retries use fresh per-attempt create/capture idempotency identities; ordinary collection retains its original stable ID and refuses any already-linked balance order. Duplicate clicks/CAS losers cannot send a second charge. Already auto-captured CAPTURE-intent orders never receive another capture POST. Verified new declines release into failed/unpaid for another explicit verification/retry; timeouts/missing IDs/pending/mismatches retain blocked claims and never auto-replay. In-flight owner cancellation blocks later capture and is preserved when a native payment already completed. Original attempt remains in PayPal history and its ID is referenced in the new order description; existing storage keeps the current order, without schema migration or fabricated local transaction history.
- [x] Existing Admin Payments linked-order rows now show recorded/unverified rather than falsely proven paid until explicit Verify PayPal balance. Verified deposit, actual outstanding balance, decline/payment status and UTC provider-attempt/verification timestamps are displayed. Only verified eligible declines show Retry declined balance with the exact amount; confirmation explicitly states Live saved-card charge NOW or Sandbox test. Synchronous busy/stale-evidence guards prevent duplicate confirmation replay. Success refreshes and verifies before showing paid; uncertain replies revoke retry authority and require reconciliation. Existing scheduled PayPal Charge Now now dispatches PayPal instead of Stripe; unrelated controls remain unchanged.
- [x] Final 304 tests PASS across 12 files, including 87 actual proof/collector/auth/provider-mock regressions, actual component hook/render behavior, existing cancellation/Stripe/Apple Pay/deposit/WL2/email checks, and strict current/previous normal/redesign scope checks. Narrow old fixtures gain realistic native PayPal evidence; one email-source assertion follows the freshest persisted amount. No historical frozen assertions/hashes are weakened, and no full historical-suite pass is claimed.
- [x] Ten actual Chromium component interaction cases PASS at 375px and 1440px using fake data and wholly mocked tRPC boundaries: no RPC on mount, declined $149/$50 deposit display, exact Live confirmation, repeated clicks produce one mocked mutation, verified paid prevents retry, and paid/pending/unknown/cancelled results never offer charge. All network blocked except the synthetic document; no provider/server/payment/message request. Initial harness stale timestamp was correctly rejected, then corrected; screenshots reviewed outside repository. This is not a live financial acceptance test.
- [x] Final compatible whole-project TypeScript (noEmit, incremental false, downlevelIteration), production build and whitespace PASS. Exact UTF-8 offset/SHA inverse reconstructs all nine modified prior paths to 7a096db5; prior scope layering keeps original checks. All 101 uploaded originals, unrelated pages, normal/redesign checkout HTML, DB/schema, shared cancellation operations/state, sweep, webhook, medical workers, provider secrets/settings, tracking and recording gates remain byte-identical. Entire previous 841272-byte ledger prefix remains exact.
- [x] Auto-publish freshly verified OFF at revision 5; canonical main fetched and still 7a096db529848592c735cb485e3718d000811653. Save only this approved checkpoint and synchronize the existing connected GitHub mirror. No publication, production DB/DDL/patient repair, real or Sandbox provider transaction, email/SMS/webhook/clinical/contact send, recorder activation, credential change or manual runtime/sweep/schedule activation occurred. Owner must publish, then explicitly verify and confirm a manual charge in Admin Payments; this change itself does not recharge the patient.


## 2026-12-24 — Homepage 45-minute deposit: PayPal Apple Pay (checkpoint only)

- [x] Owner explicitly approved “Yes—enable Apple Pay, checkpoint only”. Extend the existing homepage contact-first 45-minute visit $50 deposit popup using its existing PayPal components and selected account/mode. Preserve inline card-first checkout, the masterclass wallet-first path, free 15-minute call, CTA copy, calendar/thank-you/intake behavior, completed manual balance retry and cancellation safeguards. Demo and redesign-origin flows do not gain Apple Pay.
- [x] Offer the wallet only after matching-environment vault-webhook configuration and device/merchant SDK eligibility. Bound the reused Apple SDK loader to five seconds. The native sheet charges exactly $50; explicit saved-method consent discloses $149 remaining, or $99 remaining with server-validated homepage LECTURE50. Consent resets immediately when the code/amount changes. Actual allowed source, applied code and disclosed balance are passed to the server; standard and referral totals remain $199 and $149 respectively.
- [x] Apple Pay create validates the exact allowed source, strict selected Sandbox/Live mode, matching vault-webhook ID, referral resolver and disclosed balance before provider/record writes. Store the original mode, source, Apple Pay wallet source and consent. Capture uses stable request identity, exact stored order/payment/amount/source/mode and independent native PayPal order/capture GET proof for USD $50 before deposit_paid, success, tracking or email. False/declined/pending/mismatched/unverified outcomes never claim success; fresh immutable-snapshot/CAS checks preserve cancellation and omitted vault/customer/consent fields. Existing native balance proof and collector remain byte-identical.
- [x] Delayed vault-token webhook retains signature verification and now binds the verified original environment to exactly one paid, noncancelled, pending-vault Apple Pay homepage/masterclass record. Fresh single-match predicates and one affected-row update protect against cross-mode, ambiguous or stale events. Capture-forwarding/GHL branch remains unchanged. No new schema, secret, route, provider account or scheduled worker is introduced.
- [x] Independent review identified cross-method/remount and mutable-referral races before checkpointing. Fixed them with a synchronous modal-owned checkout lock plus standalone form fallback: same-tick duplicate submits and method switches are blocked; Back, close, backdrop and resetting exit paths stay blocked during in-flight or unresolved outcomes. Card SDK errors only release before approval/capture; successful and uncertain authorization stay locked until handoff/reconciliation. Safe native cancellation/merchant failure before authorization releases the lock and permits original card fallback. Freeze referral input/apply/effects and late callbacks from session start, block checkout during pending redemption, and keep card referral record ID separate from the wallet ID so Apple Pay’s server-priced record is not redeemed again.
- [x] Serve the existing 9,094-byte domain-association file as application/octet-stream at its unchanged HTTPS path; exact bytes remain unchanged. Two actual loopback Express GET/HEAD tests verify binary content type, body, length and no redirect. Read-only published bare/www URLs each returned HTTP 200 with bytes matching PayPal’s official Live file, but still text/plain before publication; hosting alone does not prove merchant registration.
- [x] Final 490 tests PASS across 18 focused files: 46 actual-TSX/hook client cases including 12 explicit cross-method/remount/referral races, 94 mocked router cases, 53 mocked vault cases, actual domain responses, native proof/collector, demo/WL2/referral/cancellation/persistence and layered current/three previous scope checks. Compatible whole-project TypeScript (noEmit, incremental false, downlevelIteration), production build and whitespace PASS. A separately attempted frozen historical masterclass collector fails collection at its already-broken baseline Meta Lead source-reader boundary; detached 0286f1c8 source checks reproduce it. No unrelated fixture repair or full historical-suite pass is claimed.
- [x] Sixteen actual React Chromium interaction cases PASS at 375px and 1440px with all SDK/tRPC/database/tracking boundaries mocked and every external request blocked: standard/referral success, strict false capture, uncertainty, unsupported device, missing webhook, masterclass and demo exclusion. These minimal harness screenshots are not a full-site visual audit or live Apple Pay financial acceptance test. No actual wallet charge was made.
- [x] Exact UTF-8 offset/full-SHA inverse records all 13 existing-file changes against 0286f1c831133a2cfcd09e26eb3f247e57211f91. Historical scope assertions/hashes remain intact behind the exact new inverse layer. All 101 uploaded originals and every unrelated prior tracked file remain byte-identical, including normal/redesign intake HTML, admin retry implementation, native balance proof/collector, DB/schema, cancellation/schedule/worker source and association bytes. Entire previous ledger byte prefix is preserved. Seven new scoped test/helper/fixture files accompany the approved changes.
- [x] Automatic publishing freshly verified OFF at configuration revision 5; canonical main fetched and unchanged at 0286f1c831133a2cfcd09e26eb3f247e57211f91 before this scoped checkpoint. Save and synchronize only the existing connected GitHub mirror; do not publish. No real/Sandbox provider transaction, managed database write/patient repair, clinical/contact submission, booking, webhook/SMS/email send, recording activation, merchant/secret/config change or manual runtime/sweep/schedule activation occurred.
- [x] Live operation remains UNVERIFIED and setup-dependent: enable/onboard Apple Pay in the existing PayPal Live app; register medmethoddirect.com and www.medmethoddirect.com under that app’s Apple Pay domains; configure PAYMENT.CAPTURE.COMPLETED and VAULT.PAYMENT-TOKEN.CREATED at https://medmethoddirect.com/api/webhooks/paypal-payment and save the matching existing Live Webhook ID in admin settings. Read-only public readiness currently reports applePayVaultWebhookConfigured=false, so the wallet remains hidden until configured. Owner must publish this checkpoint; an eligible device/merchant and separately authorized live acceptance test are still required.


## 2026-12-25 — Apple Pay on all shared consultation entry pages (checkpoint only)

- [x] Owner explicitly approved “Yes—enable Apple Pay on all six, checkpoint only”. Extend the completed homepage/masterclass wallet to /free-masterclass, /lp/hrt2, /lp/hrt3, /lp/WL, /redesign/hormone-therapy and /redesign/menopause, making all ten existing shared consultation entry pages eligible. This supersedes only the earlier redesign-origin wallet exclusion. No separate checkout, other redesign page, CTA, free call, calendar, thank-you or intake change.
- [x] One exact shared allowlist governs modal availability, payment-form source typing, wallet SDK eligibility, server create/capture and delayed vault matching. Keep existing /masterclass source for masterclass2/3/4 and existing / source for both redesign overlays; ordinary new pages retain their exact source IDs. New pages remain card-first, original masterclass remains wallet-first, demo remains card-only, and missing webhook/merchant/device eligibility retains card fallback.
- [x] Preserve $50 deposit, standard $149 appointment-day balance, existing server-validated referral pricing and exact saved-method consent, independent native $50 capture proof, stable capture idempotency, cancellation/fresh-state/CAS guards and shared cross-method/referral lock. Newly supported sources require stored Apple Pay consent and wallet source; original legacy masterclass compatibility is unchanged. Delayed vault remains original-mode signature-verified, customer-bound, exactly-one-record, pending Apple Pay only and cancellation protected. Capture forwarding and existing financial/clinical integrations are unchanged.
- [x] Add only allow="payment" to the existing same-origin redesign deposit iframe, as required by official PayPal Apple Pay iframe documentation. Parent paths, child endpoint, masks, referrer policy and navigation handoff are unchanged. Existing green/teal theme JS/CSS and card hosted-field appearance remain byte-identical; native Apple Pay buttons retain neutral black/white treatment.
- [x] Final 689 tests PASS across 19 focused files, including 133 actual-TSX/hook cases (all original races retained), 142 mocked order/native capture tests, 77 delayed-vault tests, exact ten-entry source/iframe/full-project scope, domain response, financial/referral/demo/WL2/cancellation and all four existing layered preservation suites. Strict full-file/UTF-8-offset inverses reconstruct current extension to 3adf603a and prior homepage scope to 0286f1c8; unknown edits still fail. All 101 uploaded originals and every unrelated tracked file, existing pages, theme, database/schema, cancellation/collector/worker, medication checkouts and domain-association bytes are unchanged. Prior ledger byte prefix remains exact. No full historical-suite pass claimed.
- [x] Eighty-two actual React Chromium cases PASS at 375px and 1440px, with SDK/tRPC/database/tracking wholly mocked and every external request blocked: standard success, false/uncertain capture, unsupported merchant/device, missing webhook, demo exclusion and duplicate callback guards. Both redesign cases use the actual unchanged parent bridge plus new payment permission, actual same-origin child frame and green theme; error text stays green and Apple Pay button stays neutral black. Minimal component harnesses, not a full-site visual audit or live wallet financial acceptance test. Initial QA wait corrected for React's asynchronous card fallback, with no production fix needed.
- [x] Compatible whole-project TypeScript and production build pass; all 101 original redesign assets and compiled child are staged. Independent read-only review found no blockers. Existing managed Preview remains running; only read-only local HTTP requests are used for route/asset checks, with no browser provider initialization or patient action. Automatic publishing freshly verified OFF at configuration revision 5. Canonical main fetched and unchanged at 3adf603a2590949be2ebd3d1cb6255d79f208460 before this approved scoped save; synchronize only the existing connected GitHub mirror.
- [x] No publication, actual Sandbox/Live charge, provider transaction, managed database write, booking, clinical/contact/message/webhook send, recording activation, merchant/secret/config change or manual runtime/schedule/worker execution. The owner already saved both webhook IDs and reports domains configured; that does not prove successful signatures/delivery/onboarding or a real-wallet payment. Owner-controlled publication is required for this new six-page extension; actual device/merchant eligibility and a separately authorized real-wallet acceptance test remain unverified.
- [x] Additional unchanged redesign overlay/public-runtime suites: 263 assertions pass, including all 41 existing deposit bridge checks and compiled child/asset serving. One frozen startup full-file hash check remains failed because server/_core/index.ts contains already approved pre-extension changes; that file is byte-identical to starting checkpoint 3adf603a. No unrelated fixture or startup code is changed, and no full historical-suite pass is claimed. Read-only Preview confirms both parent pages inline the exact updated payment-enabled bridge; all six entries and existing child return HTTP 200. Association GET is HTTP 200, application/octet-stream, exact unchanged 9,094 bytes. Initial direct-asset lookup was corrected to the actual inline response, not a production edit.
