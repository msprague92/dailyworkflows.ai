# Workflow AI website

Static HTML/CSS/JavaScript, hosted on GitHub Pages at `dailyworkflows.ai`. No build step, third-party frontend dependencies, tracking scripts, or browser credentials.

## Preview

Run `node tools/preview.mjs` with Node 22 or newer, then open `http://127.0.0.1:4173`. Use `PORT` to select another local port.

## Pages

- `/` — parent company, designed to grow into multiple industries.
- `/automotive.html` — automotive industry entry.
- `/marketplace-autopilot.html` — product, walkthrough, plans, and all six existing Stripe links.
- `/download.html` — current welcome-email installer handoff.
- `/setup.html` — Windows activation, Facebook connection, and scheduled operation.
- `/terms.html` and `/privacy.html` — draft factual updates for the connected product; review alongside the product before production publication.

`assets/redesign.css` uses the current Apex desktop’s black/electric-blue palette and existing local fonts/canonical vector wordmark. Palette source: the installed desktop entrypoint loads `ui/desktop/styles.css`, whose canvas/surface/raised values are `#000000` / `#080808` / `#101010`, with brand `#00A8FF`, hover `#2CB8FF`, and highlight `#64C6FF`. The older `ui/theme/night-shift.css` is not the desktop color source. Motion respects reduced-motion preferences and has a pause control. The sample product interface and walkthrough are illustrative, not live dealer data.

## Commerce and release handoff

The existing monthly prices are $1,200 / $1,600 / $2,400 per location, for inventory caps of 50 / 150 / 500. Yearly totals are $12,000 / $16,000 / $24,000. Preserve the six Stripe payment-link IDs and verify checkout when changing a plan.

Current purchase confirmation promises an access code and installer instructions by email within one business day. This draft does not add automatic provisioning, send customer email, or change Stripe configuration. Checkout still points to the currently published legal pages until the website update is deployed.

The public Supabase release feed was inspected on December 11, 2026 and still advertised legacy version 0.7.2. It is deliberately not used as the Marketplace Autopilot installer.

After a release owner verifies a compatible Windows setup executable, set `installerUrl` and `version` in `assets/download-config.json`. The page accepts HTTPS executable links on the configured official Supabase host or the owner's GitHub releases, with version 0.9.13 or later; otherwise it keeps the email/support path. Set only a release URL that has actually been approved and tested. No secret keys belong in this file.

Before production publication, reconcile the approved customer installer, onboarding readiness and delivery, Stripe's older listing-preparation product description, and the factual terms/privacy updates. The existing separate website PR #3 contains an older optional-pilot proposal; this draft reflects the newer full workflow and should be reconciled with that PR rather than blindly merged together.

## Validation performed

All seven pages were checked in desktop and mobile browser viewports. Monthly/yearly amounts and checkout destinations, plan-count boundaries, mobile navigation, and mouse/keyboard walkthrough controls were exercised. Local pages, assets, and anchor targets were checked, and JavaScript syntax plus `git diff --check` passed. No checkout was completed and no backend state was changed.
