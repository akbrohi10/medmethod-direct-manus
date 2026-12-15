# MMD redesign workspace

This source folder holds new designs while the existing website remains unchanged. Workspace setup is complete; no pages have been redesigned or preview routes added yet.

| Folder | Contents |
| --- | --- |
| `pages/` | New React page designs |
| `components/` | UI used only by redesign drafts |
| `styles/` | CSS modules or styles scoped under a unique redesign root |
| `standalone/` | Standalone HTML drafts, including a future Tirzepatide redesign |

Start by selecting a page and copying its actual current implementation into the appropriate folder. Preserve approved copy, pricing, medical credentials, assets and existing functional actions unless the owner requests a change. Reuse payment, form and submission modules rather than copying backend logic.

Do not import draft styles into the global stylesheet or change shared UI used by current pages. Avoid bare global selectors, global resets and root token overrides in draft styles. Do not place draft HTML in `client/public/`, where it would become a production asset.

Add a development-only preview when a real draft is ready. Drafts must not appear in normal navigation, production route manifests or search sitemaps. Preview routes need their own tracking and submission safeguards; this folder does not provide backend isolation. The existing database and external accounts remain shared, so design QA uses dummy data and sandbox/provider-mocked actions without real submissions, payments, bookings or messages.

After owner approval, save a baseline checkpoint, archive the superseded page under the project-root `archive/`, and promote the approved design while keeping its original public URL. Check imports, asset paths, responsive layout and existing functional flows. Save a checkpoint only; publishing is a separate owner-controlled action.
