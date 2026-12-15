# MedMethod Direct architecture

The existing React 19 / Vite / TypeScript website and Express / tRPC functional routes remain unchanged. The standalone `/Tirzepatide-LP` document is `client/public/tirzepatide-lp.html`, served by the current server with its existing privacy and route handling. The separate redesign review namespace does not replace or alter these pages.

## Doctor and patient reviews presentation

Keep the existing `#medical-director` card inside the How It Works layout. Its page-local typography and two text credential badges use the existing teal, cream, mint, white and serif/sans typography in `client/public/assets/tirzepatide-lp-trust.css`; no global styles or external badge scripts are introduced. The separate hero provider chip is removed as one exact HTML block; retain all other hero markup and styles, with natural vertical reflow only.

The `#lpPatientReviews` section uses the existing public JSON review array, same-origin bootstrap, generic masked DOM renderer and scoped CSS in `client/public/assets/tirzepatide-lp-patient-reviews-*`. Retain the existing image delivery route and the Diane/Cassie managed public photograph keys. A count-specific CSS class allows the two current cards to center at their existing desktop width while preserving the generic three-card layout when a third real review is configured later. Mobile retains the existing single column. Public JSON and changed style/renderer hooks receive content-versioned URLs.

The payment, questionnaire, clinical submission, tracking, masking, storage and integration implementation is outside this presentation change. Tests use local/provider-mocked data; screenshots block external trackers and non-read operations. Save via the existing canonical Manus Git checkpoint workflow, with automatic publishing off and no publication call.

## Redesign workspace and page promotion

Use `client/src/redesign/pages/` for React draft pages, `components/` for draft-only UI, `styles/` for namespaced or CSS-module styles, and `standalone/` for HTML drafts such as Tirzepatide. These directories are source storage, not new public routes; no imports, global styles, route registrations or server handlers are added during folder setup. Do not put draft HTML in `client/public/`, which is automatically copied into the production output.

The project-root `archive/` stores previous approved page versions only after replacement. It is outside the existing Vite public directory, application source imports and server static root. Leave shared components, payment/submission modules, assets and integrations in place. Existing Git checkpoints remain the complete versioned rollback record.

The owner's uploaded `medmethod-website.zip` is stored byte-for-byte under `client/src/redesign/standalone/website/`; `import-manifest.json` records the ZIP digest and each imported file's size/hash. `server/redesignPreview.ts` owns only `/redesign` and `/redesign/*`, registered before existing application handlers. Development serves the uploaded home page, other HTML documents and assets directly, adding a base URL and review guard at response time. It does not alter uploaded files, import their CSS into React, or invoke the shared tracking/SPA layer. Known extensionless page names redirect to their `.html` draft while retaining the query string; unknown paths and traversal attempts return 404. Non-read methods return 405.

`client/src/redesign/standalone/.gitignore` excludes `website/` from automatic Tailwind source discovery. The imported files are deliberately force-staged for versioning, not omitted from the checkpoint. This prevents the uploaded markup from generating extra global utilities; the entire existing compiled frontend asset map is verified identical to the pre-import build.

Draft responses use no-store/no-referrer/noindex headers and a preview-specific CSP blocking connections, frames, workers and form actions. A capture-phase guard blocks form submissions and external/live-site links before supplied page handlers run; local menus, accordions and page links remain available. Production returns 404 for the redesign namespace without reading draft files. The uploaded robots/sitemap files remain inside the isolated source package, not the live public roots. No build/configuration, provider, database or current page changes are made.

For a later approved replacement, save a baseline checkpoint, archive only the superseded page, promote the replacement or update the route import while retaining the public URL, check relative imports/assets and functional parity, then save an unpublished checkpoint. Current functional modules and privacy/payment behavior remain shared rather than being replaced by the static package's prototype forms. This import creates no live page swaps, integration connections, database changes or publication.
