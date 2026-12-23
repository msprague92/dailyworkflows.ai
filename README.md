# Workflow AI website

Static HTML/CSS/JavaScript, hosted on GitHub Pages at `dailyworkflows.ai`. No build step, third-party frontend dependencies, tracking scripts, or browser credentials.

## Preview

Run `node tools/preview.mjs` with Node 22 or newer, then open `http://127.0.0.1:4173`. Use `PORT` to select another local port.

## Pages

- `/` — dealer overview, product preview, pricing and the free audit.
- `/automotive.html` — automotive industry entry.
- `/marketplace-autopilot.html` — product capabilities, the current app preview, and appointment/pricing contact links.
- `/free-audit.html` — request a free, read-only dealership audit using a public website URL, location, and email.
- `/appointment.html` — dealership name, phone, and email callback request form.
- `/download.html` — current welcome-email installer handoff.
- `/setup.html` — Windows activation, Facebook connection, and scheduled operation.
- `/terms.html` and `/privacy.html` — service and privacy information for the connected product.

The website follows the user's Vistaprint pamphlet: a black cover and navigation, readable white content, blue accents, Inter body text, and Montserrat headings. `assets/pamphlet.css` and `assets/dealer.css` apply this direction across the product, appointment, download, setup, and legal pages. Keep public contact email-only; the printed pamphlet's phone numbers are not website contact links. The design uses simple sections and no continuous animation. The app preview uses the 0.9.22 dealer interface with fictional Summit Auto records. All four tour views open as ordinary image links without JavaScript. The dealer cover and its 1200 × 630 sharing card use the Workflow AI ring and blue dot. Keep the artwork in assets/img/workflow-orbit.svg self-contained and free of photography. Never substitute private account screenshots, real VINs or buyer information for these public samples. Fonts are hosted locally with their accompanying Open Font Licenses.

The installed app's palette remains a separate reference: its desktop entrypoint loads `ui/desktop/styles.css`, with canvas/surface/raised values `#000000` / `#080808` / `#101010`, brand `#00A8FF`, hover `#2CB8FF`, and highlight `#64C6FF`. The older `ui/theme/night-shift.css` is not the desktop color source.

## Commerce and release handoff

Public contact is email-only at support@dailyworkflows.ai. The Appointments & pricing section also links to the callback request form, which collects the customer's phone number for follow-up. One Workflow AI offering includes Marketplace Autopilot and Lead Pilot for one dealership location: the standard price is $1,200 per month. Prepaid annual pricing is available by custom quote; no fixed annual amount or savings promise is published. There are no separate Lead Pilot fees or inventory-size pricing tiers. The website omits the owner’s phone number, private sales terms, tier selectors and online purchase links. Subscription setup is sales-assisted; Stripe subscriptions and backend license rules are managed separately.

Subscribers should contact support if their welcome email has not arrived within one business day of payment. Customer provisioning and installer delivery continue through the existing welcome-email process. New visitors see list prices and contact Workflow AI for subscription setup. Existing customers retain the welcome-email installer and support paths.

The public Supabase release feed was inspected on December 11, 2026 and still advertised legacy version 0.7.2. It is deliberately not used as the Marketplace Autopilot installer.

After a release owner verifies a compatible Windows setup executable, set `installerUrl` and `version` in `assets/download-config.json`. The page accepts HTTPS executable links on the configured official Supabase host or the owner's GitHub releases, with version 0.9.13 or later; otherwise it keeps the email/support path. Set only a release URL that has actually been approved and tested. No secret keys belong in this file.

Release follow-up includes the approved customer installer, onboarding readiness and delivery, Stripe's older listing-preparation product description, and factual terms/privacy alignment. The separate website PR #3 contains an older posting-pilot proposal; reconcile it with the current full workflow before merging.

## Dealer website acceptance

Run `node --test tests/*.test.mjs supabase/functions/*/*.test.mjs` with Node 22 or newer. Check the product tour and full-size links on desktop and mobile. Confirm the QR destination still opens the audit form. Use mocked requests for both forms, including a saved request with an email pending (HTTP 202). Check pending support and dealer notices on the existing private intake records before retrying any delivery.

The website takes sales inquiries. It does not provision a dealer, enable billing or activate a PC. Verify the approved customer installer, welcome email and activation path separately. Each location needs a supported inventory source, its own sign-in and a verified CRM destination before relying on the workflow.

## Free dealership audits

Keep `https://dailyworkflows.ai/free-audit.html` stable: it is the dedicated destination for the pamphlet's printed QR code.

The free audit request collects a public dealership website URL, dealership location (such as city and state), and email. Requests are stored separately in the private `public.website_free_audit_requests` table, with rate limits and hashed network metadata rather than raw IP addresses. Resend sends a support notification and a fixed customer receipt using the existing transactional email providers.

The team contacts the dealership by email to arrange a read-only review. Submitting the form does not run an automated scan, grant Facebook access, publish listings, or create a subscription. No purchase, account login, phone number, or account credentials are required to request the audit. The initial review covers public inventory details, prices, photos, and consistency. Any Marketplace comparison requires separately arranged permission and supported platform access. Do not promise results or newly proposed product features.

Apply the free-audit migration before deploying `supabase/functions/website-free-audit/index.ts` with JWT verification enabled. It reuses the existing server-side email settings. HTTP 200 confirms both provider receipts were saved; HTTP 202 confirms the request was saved with mail still pending. Each email has an independent receipt and stable provider key. Replay pending deliveries with the original UUID and unchanged details; check the provider log before retrying a missing receipt after its 24-hour deduplication window. There is no automatic retry worker or automatic audit job. A clearly labeled synthetic website audit test sent only to the owner's support inbox verified intake, both receipts, and replay protection on December 21, 2026; it is not a customer request.

## Appointment requests

The form posts to the separate Supabase `website-appointment` function. Requests are saved in `public.website_appointment_requests`. New requests send two separate Resend emails: a support notification to `support@dailyworkflows.ai` and a customer acknowledgment to the submitted email address. Customer replies go to `support@dailyworkflows.ai`. The acknowledgment confirms receipt of an unbooked request; Workflow AI still contacts the customer to agree on a time and discuss pricing. A confirmed saved request is accepted even if either email is unavailable; that delivery stays pending.

Resend sending is configured for the verified `dailyworkflows.ai` domain with a domain-restricted, sending-only key stored server-side as `WFA_SUPPORT_RESEND_API_KEY`. A live support notification was marked Delivered to `support@dailyworkflows.ai` by Resend on December 15, 2026. Support delivery is tracked with `notification_sent_at` and `notification_id`; customer delivery is tracked independently with `confirmation_required`, `confirmation_sent_at`, and `confirmation_id`. Existing rows do not receive retroactive customer acknowledgments.

View saved requests and pending deliveries in the project's Table Editor under `website_appointment_requests`. Replay a pending request with its original request UUID and exact original contact details, including email case; the function skips each email already marked sent. Separate Resend idempotency keys protect each delivery for 24 hours. Before retrying an older request with a missing receipt, check the Resend log for an accepted delivery to avoid duplicate email. There is no automatic worker that retries pending emails.

The table has RLS enabled, no anonymous/authenticated access, and a service-only intake RPC that checks global, network, and email rate limits. Request content is validated, website origins are restricted, and raw IP addresses are not stored. The public configuration contains only the endpoint and legacy anon JWT required by the function gateway; service and email keys remain server-side.

Apply the checked-in migration before deploying `supabase/functions/website-appointment/index.ts` with JWT verification enabled. The function uses `WFA_SUPPORT_RESEND_API_KEY` (or `RESEND_API_KEY`), the existing `ALERT_EMAIL_FROM` sender or `Workflow AI <alerts@dailyworkflows.ai>`, and the server-provided Supabase credentials. It does not modify licensing functions or existing customer records.

Run `node --test tests/appointment-frontend.test.mjs supabase/functions/website-appointment/handler.test.mjs` for transport, validation, delivery, and retry checks. Use clearly labeled example data for any live submission verification.

## Validation

Validation covers all nine pages, local assets and anchor targets, desktop/mobile layouts, contact links, mobile navigation, form success/failure states, and the existing customer download handoff. Confirm consistent all-inclusive monthly pricing and custom annual quotes, free audit navigation, and no fixed annual amount, annual savings promise, billing toggles or Stripe purchase links. Run `node --test tests/*.test.mjs supabase/functions/website-appointment/handler.test.mjs supabase/functions/website-free-audit/handler.test.mjs`, JavaScript syntax checks, and `git diff --check` before publishing. Appointment and free audit submissions use separate dedicated request tables. `supabase/tests/free_audit_requests_rollback.sql` checks service-only permissions, receipt state, conflicting replays, and rate boundaries using synthetic records that are rolled back without sending email.
