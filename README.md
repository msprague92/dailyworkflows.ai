# Workflow AI website

Static HTML/CSS/JavaScript, hosted on GitHub Pages at `dailyworkflows.ai`. No build step, third-party frontend dependencies, tracking scripts, or browser credentials.

## Preview

Run `node tools/preview.mjs` with Node 22 or newer, then open `http://127.0.0.1:4173`. Use `PORT` to select another local port.

## Pages

- `/` — parent company, designed to grow into multiple industries.
- `/automotive.html` — automotive industry entry.
- `/marketplace-autopilot.html` — product capabilities, the current app preview, and appointment/pricing contact links.
- `/download.html` — current welcome-email installer handoff.
- `/setup.html` — Windows activation, Facebook connection, and scheduled operation.
- `/terms.html` and `/privacy.html` — service and privacy information for the connected product.

`assets/redesign.css` uses the current Apex desktop’s black/electric-blue palette and existing local fonts/canonical vector wordmark. Palette source: the installed desktop entrypoint loads `ui/desktop/styles.css`, whose canvas/surface/raised values are `#000000` / `#080808` / `#101010`, with brand `#00A8FF`, hover `#2CB8FF`, and highlight `#64C6FF`. The older `ui/theme/night-shift.css` is not the desktop color source. The design uses restrained typography, simple sections, and no continuous animation. The site uses plain product descriptions. The app preview shows the current installed interface with clearly labeled example dealership data.

## Commerce and release handoff

Pricing is handled through direct contact at (843) 826-9662. The Appointments & pricing section also offers an email link to request an appointment. The website does not publish plan tiers, prices, inventory caps, billing toggles, or online purchase links. Existing Stripe subscriptions and backend license rules are managed separately.

Current purchase confirmation promises an access code and installer instructions by email within one business day. Customer provisioning and installer delivery continue through the existing welcome-email process. New visitors contact Workflow AI for pricing and subscription setup. Existing customers retain the welcome-email installer and support paths.

The public Supabase release feed was inspected on December 11, 2026 and still advertised legacy version 0.7.2. It is deliberately not used as the Marketplace Autopilot installer.

After a release owner verifies a compatible Windows setup executable, set `installerUrl` and `version` in `assets/download-config.json`. The page accepts HTTPS executable links on the configured official Supabase host or the owner's GitHub releases, with version 0.9.13 or later; otherwise it keeps the email/support path. Set only a release URL that has actually been approved and tested. No secret keys belong in this file.

Before production publication, reconcile the approved customer installer, onboarding readiness and delivery, Stripe's older listing-preparation product description, and the factual terms/privacy updates. The existing separate website PR #3 contains an older optional-pilot proposal; this draft reflects the newer full workflow and should be reconciled with that PR rather than blindly merged together.

## Validation performed

Validation covers all seven pages, local assets and anchor targets, desktop/mobile layouts, contact links, mobile navigation, and the existing customer download handoff. Confirm no plan cards, tier prices, billing toggles, or Stripe purchase links remain. Run JavaScript syntax and `git diff --check` before publishing. No backend state is changed by the website.
