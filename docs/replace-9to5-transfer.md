# Franchise Top Picks homepage transfer

## Current status — removed by owner approval

The owner approved deleting this imported page. Its public HTML and React route aliases have been removed. `/replace-9to5`, `/replace-9to5/`, `/replace-9to5/index.html` and `/replace-9to5/index.html/` now return **HTTP 410 Gone**, without a redirect or loading the application or trackers. The dedicated `/api/franchise-top-picks/register` endpoint, including its trailing-slash alias, also returns **410** for every method before body parsing. It does not import, register or call the old provider handler, even if a credential is later configured. Cached forms cannot register a contact through the retired endpoint.

`/menopause-webinar`, every other page, shared media and all pre-existing unpublished work are preserved. The latest approved webinar HTML is byte-identical. Managed media was not deleted. The old registration implementation and its offline tests remain unmounted historical code, not an active integration. The source/import manifests remain provenance records; the removed public document is not bundled or deployed. Do not add a credential or activate the historical connection described below.

The remaining sections describe the **original import**, not current availability or instructions to reconnect it. This deletion is unpublished; it will not affect the public domain until the owner releases it. The existing rule to verify `publishing.auto_publish` is OFF before a platform checkpoint remains in force.

## Scope and provenance

This addition imports the exact supplied current Franchise Top Picks homepage into the existing MedMethod Direct project at `/replace-9to5`. Both `/replace-9to5` and `/replace-9to5/` serve the same isolated HTML document; the physical `/replace-9to5/index.html` alias redirects to the bare route while retaining the raw query string. Existing routes and integrations are not repointed or reused.

The original ZIP's homepage SHA-256 is `77e6d6ee6642ab414eef6665f0d20aec39268a084437d7f9c812a5e47ee702c5`. `server/fixtures/replace-9to5-import.json` records every narrow adaptation. Reversing those adaptations reconstructs the supplied HTML byte for byte. Its inline CSS, original copy, complete sections, images, preview poster, two registration forms, countdown and responsive layout are not redesigned or rewritten.

Allowed adaptations are target-owned media URLs; questionnaire ownership; the distinct registration endpoint; namespaced local-storage keys to prevent destination collisions; and a static, honest registration-setup error. The source's Zoom URL and success-only navigation behavior remain unchanged. The page runs outside the React shell, global MedMethod CSS, analytics and overlays; existing tracking on pre-existing pages remains unchanged.

## Original media in target-owned storage

All 15 original image/video files were uploaded through this target project's managed storage and read back through the target proxy. Every downloaded file matched its original size and SHA-256. No media file was placed in the repository or source asset directories. The imported document references root-absolute unique managed URLs, so assets work with and without the trailing slash.

The exact video is now `/manus-storage/public/muhsin_video_01491d95.mp4` (5,373,911 bytes), SHA-256 `37b6ee9b84c791156ffd75cdd226c814cb5d55e4330af917c9ad6c45fa930840`. It is not the source project's `/manus-storage/muhsin_video_3352719a.mp4`. The original muted/autoplay/loop/playsinline attributes and poster are retained.

Questionnaire links use the source-owned `https://webinar.franchisetoppicks.com/intake/`, never this project's medical `/intake/`. Existing footer/social/anchor links are unchanged. Confirmed successful registration alone unlocks the original Zoom destination, `https://zoom.us/clips/share/nFLgAE2hTcW1isvDbkWajw`; failures do not claim success or navigate there.

## Registration connection: secure setup still required

**Registration is not live-operational in this target: the dedicated credential is absent.** No source-project token was included in the ZIP, copied from another integration, or exposed to the browser. The target's existing medical GHL webhook secrets are not substitutes and remain untouched.

To connect this page, add **`FTP_GHL_PRIVATE_INTEGRATION_TOKEN`** in this existing website project's **server-side Secrets / environment settings**, using the Franchise Top Picks GoHighLevel private integration token authorized for location **`hVvYB9XL0LAVA6EJHyx5`**. The token needs permission to upsert contacts, add contact notes and add contact tags in that location. Obtain it from the source integration owner through secure secret entry; do not put it in chat, source code, the client, a `VITE_` variable, logs or the ZIP. Restart/redeploy the server through the normal owner-controlled release flow after configuration, without changing any existing destination credentials. The endpoint reads this one dedicated environment variable lazily; location is fixed to the approved source location, not an arbitrary client parameter.

The separate target endpoint is **`POST /api/franchise-top-picks/register`**. It does not overwrite `/api/register`, call the original site's endpoint, or falsify the source path. The imported forms submit their actual `location.pathname`; the server permits only `/replace-9to5` with normalized trailing slash. It normalizes phone numbers to E.164 and validates the same required fields and optional SMS choice.

When configured, the endpoint uses the source reference's GHL API base and request version and performs these steps in order:

1. Upsert in the approved location, retaining the actual page source and whether the SMS box was checked. Do not change DND or send replacement tags in the contact write.
2. Add a contact note with submission UUID, received UTC time, actual page, submitted E.164 phone, checked/unchecked state, the exact displayed disclosure, and the source warning that an unchecked box is not an opt-in and does not change prior consent/opt-out status.
3. Add **`Master Class 9 To 5`** through the additive tag endpoint, without removing existing tags.

Only a confirmed contact ID, confirmed note ID and confirmed returned tag produce `{ "ok": true }`. No automatic provider retries are introduced. A failed or ambiguous provider response returns failure, not success. Optional SMS consent remains optional and does not rewrite existing consent or DND. No server logging contains personal information, provider bodies or credentials.

With the credential missing, a valid form receives **HTTP 503** with `{ "ok": false }`; the page visibly explains that the owner must connect the registration service, retains the visitor's entries, re-enables the form and does not open Zoom. It never silently routes the data to a medical integration. Missing configuration was tested without any provider requests.

The endpoint is registered before the existing global body parsers to enforce its own 8,192-byte raw request limit. Existing Stripe/PayPal webhook ordering is preserved. POST/JSON, UTF-8/JSON validation, same-origin browser checks, 15-second per-provider timeouts and bounded in-memory rate limiting are covered by offline tests. A valid token's live authorization has **not** been verified; no live contact, email or automation was generated.

## Validation and release status

The two new suites contain 162 passing tests: 140 mocked registration cases and 22 page/source/routing/scope cases. Together with unchanged video tracking, loop and authentication tests, 259 tests across six files pass. Whole-project TypeScript, the production build, whitespace checks and exact source/compiled FTP HTML equality pass. No full historical-suite pass is claimed.

All 42 browser checks pass: 21 in Chromium and 21 in WebKit. The comparisons use the supplied original package as the reference, not a modified or live source project. Both dev and compiled documents match original visible copy, full inline CSS and measured element geometry at 390×844, 1440×900 and 320×740, with and without the trailing slash. Both forms remain visible on load even when the old registration marker exists. Countdown, video settings/dimensions, all original images and intended links are retained, without horizontal overflow or page errors. Screenshots were reviewed at mobile and desktop sizes.

Browser checks also cover client validation, both forms' actual missing-token 503 response, retained values, no false success or Zoom navigation, mocked failed/malformed/successful registration responses, the busy guard, truthful source path, and the embedded-preview popup/Zoom fallback, questionnaire links and reset. Success responses and Zoom destinations are mocked; real unconfigured forms fail with 503 and do not contact GHL. Public preview GETs on both route variants and a missing-token dummy registration also pass. All 15 target asset downloads match original hashes. Every one of the 1,018 other pre-existing tracked files remains byte-identical; only the exact additive SPA/runtime hook seams and append-only todo audit change existing files. There is no live CRM verification claim.

Before any platform checkpoint push, verify the actual **`publishing.auto_publish`** setting is OFF. The available local project metadata has no publishing field, the status tool omits it, and the browser settings session requires sign-in. **Unavailable/unverified is not OFF.** A user verification question is pending; do not invent a false setting, alter configuration, push, or publish while it is unresolved. Final checkpoint identity and complete browser results must be reported in the task response once verified. This transfer does not authorize publication, changes to the source project, live test leads, processing historical submissions, email or scheduled job activation.
