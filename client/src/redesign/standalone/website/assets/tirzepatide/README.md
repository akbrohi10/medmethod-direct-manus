# Tirzepatide landing page export

This package contains only the existing MedMethod Direct `/Tirzepatide-LP` landing page: its design, visible copy, pricing cards, images, accordions, footer, and disclaimer. The medical quiz, checkout, Phase 2 forms, backend APIs, webhooks, payment credentials, and analytics/recording code are not included.

## Use it elsewhere

Upload `index.html` and the complete `assets/` folder together to any static website host. All images and fonts are local; no Manus storage or Google Fonts connection is required. For a single-file version, use the separate `Tirzepatide-Landing-Page.html` download, which embeds these assets.

Edit the landing-page text in `index.html`, colors/layout in `assets/styles.css`, and button destination in `assets/config.js`.

The main “Take the Quiz” / “See If You Qualify” / “Get Started” buttons currently link to `https://medmethoddirect.com/Tirzepatide-LP`. Change `ctaUrl` in `assets/config.js` to your new intake, form, or page. In the single-file HTML, search for `MMD_LANDING_CONFIG` to change the same setting. The original embedded medical/payment funnel was intentionally excluded; do not treat this download as a working checkout or patient-submission system.

Monthly/3-month card selection and all FAQ/step accordions work locally. Existing placeholder footer links remain as in the source; update them before republishing.

## Files

- `index.html`: editable landing-page HTML.
- `assets/styles.css`: original page styling, with local image references.
- `assets/fonts.css` and `assets/fonts/`: local fonts and SIL Open Font License notices.
- `assets/images/`: original image bytes extracted without cropping, recoloring, or regeneration.
- `assets/landing.js`: landing-only accordion, plan-selection, and CTA behavior.
- `assets/config.js`: configurable main-button destination.
- `asset-manifest.json`: asset sizes and SHA256 hashes.

This is an export only. The existing website was not edited, checkpointed, or published for this request. Review medical copy, pricing, brand/image rights, and destination links for the new use before republishing.
