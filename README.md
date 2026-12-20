# Workflow AI website

Static HTML/CSS/JavaScript, hosted on GitHub Pages at `dailyworkflows.ai`. No build step, third-party frontend dependencies, tracking scripts, or browser credentials.

## Preview

Run `node tools/preview.mjs` with Node 22 or newer, then open `http://127.0.0.1:4173`. Use `PORT` to select another local port.

## Pages

- `/` — parent company, designed to grow into multiple industries.
- `/automotive.html` — automotive industry entry.
- `/marketplace-autopilot.html` — product capabilities, the current app preview, and appointment/pricing contact links.
- `/appointment.html` — dealership name, phone, and email callback request form.
- `/download.html` — current welcome-email installer handoff.
- `/setup.html` — Windows activation, Facebook connection, and scheduled operation.
- `/terms.html` and `/privacy.html` — service and privacy information for the connected product.

The website follows the user's Vistaprint pamphlet: a black cover and navigation, readable white content, blue accents, Inter body text, and Montserrat headings. `assets/pamphlet.css` applies this direction across the product, appointment, download, setup, and legal pages. Keep public contact email-only; the printed pamphlet's phone numbers are not website contact links. The design uses simple sections and no continuous animation. The app preview uses the pamphlet's 0.9.19 Overview image with clearly labeled example dealership data. Fonts are hosted locally with their accompanying Open Font Licenses.

The installed app's palette remains a separate reference: its desktop entrypoint loads `ui/desktop/styles.css`, with canvas/surface/raised values `#000000` / `#080808` / `#101010`, brand `#00A8FF`, hover `#2CB8FF`, and highlight `#64C6FF`. The older `ui/theme/night-shift.css` is not the desktop color source.

## Commerce and release handoff

Public contact is email-only at support@dailyworkflows.ai. The Appointments & pricing section also links to the callback request form, which collects the customer's phone number for follow-up. The public list price is $1,200 per month for Marketplace Autopilot. Lead Pilot is an optional $400 per month, for $1,600 combined. The website omits the owner’s phone number, private sales terms, tier selectors and online purchase links. Existing Stripe subscriptions and backend license rules are managed separately.

Current purchase confirmation promises an access code and installer instructions by email within one business day. Customer provisioning and installer delivery continue through the existing welcome-email process. New visitors see list prices and contact Workflow AI for subscription setup. Existing customers retain the welcome-email installer and support paths.

The public Supabase release feed was inspected on December 11, 2026 and still advertised legacy version 0.7.2. It is deliberately not used as the Marketplace Autopilot installer.

After a release owner verifies a compatible Windows setup executable, set `installerUrl` and `version` in `assets/download-config.json`. The page accepts HTTPS executable links on the configured official Supabase host or the owner's GitHub releases, with version 0.9.13 or later; otherwise it keeps the email/support path. Set only a release URL that has actually been approved and tested. No secret keys belong in this file.

Before production publication, reconcile the approved customer installer, onboarding readiness and delivery, Stripe's older listing-preparation product description, and the factual terms/privacy updates. The existing separate website PR #3 contains an older optional-pilot proposal; this draft reflects the newer full workflow and should be reconciled with that PR rather than blindly merged together.

## Appointment requests

The form posts to the separate Supabase `website-appointment` function. Requests are saved in `public.website_appointment_requests`. New requests send two separate Resend emails: a support notification to `support@dailyworkflows.ai` and a customer acknowledgment to the submitted email address. Customer replies go to `support@dailyworkflows.ai`. The acknowledgment confirms receipt of an unbooked request; Workflow AI still contacts the customer to agree on a time and discuss pricing. A confirmed saved request is accepted even if either email is unavailable; that delivery stays pending.

Resend sending is configured for the verified `dailyworkflows.ai` domain with a domain-restricted, sending-only key stored server-side as `WFA_SUPPORT_RESEND_API_KEY`. A live support notification was marked Delivered to `support@dailyworkflows.ai` by Resend on December 15, 2026. Support delivery is tracked with `notification_sent_at` and `notification_id`; customer delivery is tracked independently with `confirmation_required`, `confirmation_sent_at`, and `confirmation_id`. Existing rows do not receive retroactive customer acknowledgments.

View saved requests and pending deliveries in the project's Table Editor under `website_appointment_requests`. Replay a pending request with its original request UUID and exact original contact details, including email case; the function skips each email already marked sent. Separate Resend idempotency keys protect each delivery for 24 hours. Before retrying an older request with a missing receipt, check the Resend log for an accepted delivery to avoid duplicate email. There is no automatic worker that retries pending emails.

The table has RLS enabled, no anonymous/authenticated access, and a service-only intake RPC that checks global, network, and email rate limits. Request content is validated, website origins are restricted, and raw IP addresses are not stored. The public configuration contains only the endpoint and legacy anon JWT required by the function gateway; service and email keys remain server-side.

Apply the checked-in migration before deploying `supabase/functions/website-appointment/index.ts` with JWT verification enabled. The function uses `WFA_SUPPORT_RESEND_API_KEY` (or `RESEND_API_KEY`), the existing `ALERT_EMAIL_FROM` sender or `Workflow AI <alerts@dailyworkflows.ai>`, and the server-provided Supabase credentials. It does not modify licensing functions or existing customer records.

Run `node --test tests/appointment-frontend.test.mjs supabase/functions/website-appointment/handler.test.mjs` for transport, validation, delivery, and retry checks. Use clearly labeled example data for any live submission verification.

## Validation

Validation covers all eight pages, local assets and anchor targets, desktop/mobile layouts, contact links, mobile navigation, form success/failure states, and the existing customer download handoff. Confirm consistent monthly pricing, visible optional status and no billing toggles or Stripe purchase links. Run JavaScript syntax and `git diff --check` before publishing. Appointment submissions write only to the dedicated request table.
