# MedMethod Direct architecture

The existing React 19 / Vite / TypeScript website and Express / tRPC server remain unchanged. The standalone `/Tirzepatide-LP` document is `client/public/tirzepatide-lp.html`, served by the current server with its existing privacy and route handling. No new page or routing behavior is needed.

## Doctor and patient reviews presentation

Keep the existing `#medical-director` card inside the How It Works layout. Its page-local typography and two text credential badges use the existing teal, cream, mint, white and serif/sans typography in `client/public/assets/tirzepatide-lp-trust.css`; no global styles or external badge scripts are introduced. The separate hero provider chip is removed as one exact HTML block; retain all other hero markup and styles, with natural vertical reflow only.

The `#lpPatientReviews` section uses the existing public JSON review array, same-origin bootstrap, generic masked DOM renderer and scoped CSS in `client/public/assets/tirzepatide-lp-patient-reviews-*`. Retain the existing image delivery route and the Diane/Cassie managed public photograph keys. A count-specific CSS class allows the two current cards to center at their existing desktop width while preserving the generic three-card layout when a third real review is configured later. Mobile retains the existing single column. Public JSON and changed style/renderer hooks receive content-versioned URLs.

The payment, questionnaire, clinical submission, tracking, masking, storage and integration implementation is outside this presentation change. Tests use local/provider-mocked data; screenshots block external trackers and non-read operations. Save via the existing canonical Manus Git checkpoint workflow, with automatic publishing off and no publication call.

## Redesign workspace and page promotion

Use `client/src/redesign/pages/` for React draft pages, `components/` for draft-only UI, `styles/` for namespaced or CSS-module styles, and `standalone/` for HTML drafts such as Tirzepatide. These directories are source storage, not new public routes; no imports, global styles, route registrations or server handlers are added during folder setup. Do not put draft HTML in `client/public/`, which is automatically copied into the production output.

The project-root `archive/` stores previous approved page versions only after replacement. It is outside the existing Vite public directory, application source imports and server static root. Leave shared components, payment/submission modules, assets and integrations in place. Existing Git checkpoints remain the complete versioned rollback record.

When a draft exists, add its own development-only preview entry with isolated styles and safe test behavior. For a later approved replacement, save a baseline checkpoint, archive only the superseded page, promote the replacement or update the route import while retaining the public URL, check relative imports/assets and functional parity, then save an unpublished checkpoint. Standalone pages use the current server handler and privacy/payment behavior rather than being converted to a new funnel. Setup itself creates no drafts, preview pages, route swaps, database changes or publication.
