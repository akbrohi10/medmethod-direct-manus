# MMD redesign workspace

The owner's `medmethod-website.zip` has been imported into `standalone/website/`. All 101 regular files, including 22 HTML pages, retain their original bytes and folder structure. `import-manifest.json` records the archive and file hashes. No current page has been replaced or moved into the archive.

| Folder | Contents |
| --- | --- |
| `pages/` | Future React page designs |
| `components/` | UI used only by redesign drafts |
| `styles/` | CSS modules or uniquely scoped styles for future React drafts |
| `standalone/website/` | Complete uploaded static website: HTML, images, fonts and scripts |

The standalone `.gitignore` excludes `website/` from automatic Tailwind discovery so uploaded classes cannot change current frontend styling. The supplied package is intentionally committed with `git add -f`; use the same explicit command when saving later package edits. The current compiled frontend was verified byte-identical after import.

## Review in unpublished Preview

Open `/redesign/` in this project's Preview to see the uploaded homepage. Follow the local navigation or open `/redesign/menopause`, `/redesign/weight-loss`, `/redesign/tirzepatide`, or any other supplied page name without `.html`. Clean addresses serve directly; old `.html` URLs and trailing-slash variants redirect inward while preserving queries. Local navigation is rewritten at response time, retaining query strings and anchors without editing uploaded source files. `/redesign/pricing` keeps the package's existing redirect to `/redesign/#services`.

`server/redesignPreview.ts` serves only this namespace in development, outside the existing React application and tracking layer. It adds clean local link destinations and review safeguards to responses without changing uploaded files. Native URL resolution keeps relative assets under `/redesign/` and same-page anchors on the current clean page, including its query string. Preview responses are no-store, no-referrer and noindex; network connections, prototype form actions, embedded frames and workers are blocked by default. Google Fonts is allowed for the supplied typography. Prototype submissions and external/live-site links show a preview notice rather than starting real activity, except for the explicitly approved hormone-therapy and menopause actions below.

This is an imported static design, not a working replacement for the current backend. Several medication CTAs point to an unfinished `#assessment` destination; the package does not include a working assessment, payment checkout or patient-submission system. The supplied contact forms normally display prototype success without an endpoint; the preview guard blocks them before that can mislead a reviewer. Do not enter real patient or contact data.

On `/redesign/hormone-therapy` and `/redesign/menopause` only, all three “Book your visit · $50 deposit” links on each page open the actual unchanged homepage form in the same styled, isolated overlay. It starts with the same name/email/phone step, then uses the existing $50 deposit checkout and enabled provider/mode. It is not a new checkout or automatic Sandbox override. The existing exit confirmation is retained; “Not Today” closes the overlay and returns focus. Each page's three free 15-minute call links go to `/care-team-booking`. All original uploaded files, both draft designs and current pages remain unchanged; the prototype “Request my visit” forms are still blocked.

Opening/closing the initial form is enough to review this wiring. Advancing to checkout can create real provider resources, and submitting or booking uses the existing backend/calendar. QA therefore intercepts all API traffic and booking destinations; no payment or booking is needed or authorized for validation. The initial isolated form does not load App/site trackers; the existing successful confirmation handoff retains its original pages and behavior.

Saving this checkpoint does not activate `https://medmethoddirect.com/redesign/`. Production returns 404 for the namespace and the imported sources are not copied into the public/static root. Public review access or replacing current pages requires a separate approved change and owner-controlled publication.

## Later page promotion

Keep future React styles out of the global stylesheet and leave shared UI, backend modules and integrations unchanged unless specifically approved. After the owner approves a replacement, save a baseline checkpoint, archive only the superseded page under the project-root `archive/`, then promote the approved design while retaining the original public URL. Check imports, asset paths, responsive layout and functional parity using safe test data. Save a checkpoint without publishing; publishing remains a separate owner-controlled action.
