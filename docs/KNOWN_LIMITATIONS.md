# Known limitations

A truthful list of what this build does **not** do, what it depends on, and what was never verified. Use it when answering judges' questions. Sources: [QA_REPORT.md](QA_REPORT.md), [SECURITY_REVIEW.md](SECURITY_REVIEW.md), [FINAL_USABILITY_AUDIT.md](FINAL_USABILITY_AUDIT.md), [USABILITY_TEST_REPORT.md](USABILITY_TEST_REPORT.md), [FINAL_TEST_RESULTS.md](FINAL_TEST_RESULTS.md) and the feature docs. Last updated 2026-11-25 (Prompt 33, release candidate).

**This is a hackathon demo build, not a production release.** Provider, legal and hosted-environment checks are outstanding (section 0 and [RELEASE_CHECKLIST.md](RELEASE_CHECKLIST.md) "Blockers before production").

## 0. Straight answers

| Question | Answer | Exact scope |
|---|---|---|
| Real **PAN** verification provider connected? | **No** | `verify-pan` has three server modes: *unavailable* (default; PAN is not collected, the step is honestly "pending setup"), *sandbox* (accepts only the synthetic `DEMP…` values, always labelled "Demo only, not verified"), *provider* (an adapter slot with no provider behind it). No provider is selected, contracted or configured (decision D-04/D-07). The Edge Function entry point has never run under Deno. |
| Real **GST** verification provider connected? | **No** | Same three modes in `verify-gst`. Sandbox accepts only synthetic `99DEMO…` GSTINs and returns "Demo verified (demo only)", which never gives a verified badge and **cannot publish in production** (enforced by the database). No GST portal scraping, no CAPTCHA bypass. |
| **AI** connected? | **No** | No model, API key, Edge Function or budget. The "guided helper" is rule-based (FAQ answers from approved text, and a sentence-to-filters preview applied only after the user confirms). It sends nothing anywhere and is labelled "Guided helper (not AI)". The plan for real AI (server-side only, minimum data, never PAN/GSTIN/CV/contact, user confirms every action, provider dependency) is in [AI_HELPER_PLAN.md](AI_HELPER_PLAN.md). |
| **Payments / escrow** connected? | **No** | No payment provider, table, webhook, checkout, payout or escrow. Milestone amounts are agreed terms only; approving a deliverable states it "does not release, hold or guarantee any payment". |
| **Push notifications** configured? | **No** | In-app notifications only. No push service, no device tokens, no e-mail notifications. Reminder notifications run only if the backend owner schedules `process_notification_reminders()` (not scheduled). |
| Hosted **Supabase** project connected? | **No** | The app has never been pointed at the hosted project; its reference was never confirmed by the backend owner; **no migration has been applied to it**. All evidence comes from the PGlite test harness (real migrations) and the local mock backend. |
| **Public web URL / Android / iOS app** | **No / No / No** | Web runs locally (tested production build); no approved host. Android and iOS bundles compile, but no app build exists (no EAS project, package/bundle ids, Android SDK, Apple account). See [PLATFORM_SUPPORT_MATRIX.md](PLATFORM_SUPPORT_MATRIX.md). |
| **Mock / demo-only** | — | `scripts/dev/mock-supabase.mjs` (in-memory stand-in for Auth, REST/RPC and Storage), `npm run demo:seed`, all demo accounts (`*.demo@example.test`, password `DemoPass#2026`), synthetic PAN/GSTIN fixtures, synthetic CV/brief PDFs, fictional Figma/Drive links, `supabase/seed.sql`. The `/privacy` route is a labelled placeholder (not linked anywhere). |

## 0a. What user data the app stores, who can access it, and why

Enforced by Postgres Row Level Security, column grants, server functions and private Storage buckets (see [RLS_MATRIX.md](RLS_MATRIX.md)); the UI only reflects it. "Moderator" = an admin account created by operations, never through the app. Retention periods are **not decided** (legal question Q-15).

| Data | Stored where | Who can read it | Purpose |
|---|---|---|---|
| Account: e-mail, password hash | Supabase Auth | The user; operations (service role) | Sign-in |
| Role, display name, account state | `profiles` | The user; others see the display name where it is shown (applications, projects) | Routing by role, naming |
| Freelancer phone, age, current CV pointer | `freelancer_private` | **Owner only.** The phone (not age) is copied into an application snapshot and then visible to the company that owns that job | Contact after applying; age only for the minimum-age rule (never used to rank) |
| Headline, summary, city, employment status, skills, experience, portfolio | profile tables | Owner; companies only as allowed by each item's visibility ("Only me" / companies I apply to / signed-in companies) | Showing work evidence |
| CV files | private `cvs` bucket, 60-second signed links | Owner; a company only for applications to its own jobs (the exact submitted version) | Hiring decisions |
| Portfolio media | private bucket | As the item's visibility allows | Work evidence |
| **PAN** | **Not stored** in app tables, logs, storage or analytics. Sandbox mode checks it in memory on the server. A future provider may process or retain it under its own terms | Nobody in the app | Identity step (state, provider, reference, timestamps are kept; companies never see them) |
| Company details: GSTIN, e-mail, phone, address | `company_private` | **Owner only**; never on public cards | Verification and account contact |
| Company public profile | `companies` (public view) | Signed-in users | Trust and recognition |
| GST verification result | `company_verifications` | Owner (state); never the GSTIN to others | Publish gate |
| Jobs | `jobs` | Owner; signed-in freelancers when open | Hiring |
| Applications and snapshots | `applications`, `application_snapshots`, status history | The applicant and the job-owning company only | Hiring; the snapshot freezes exactly what was shared |
| Private notes on applicants | `employer_private_notes` | The company only | Company's own notes |
| Projects, tasks, milestones, files, deliverables, versions, reviews, messages, activity | workroom tables, private `project-files` / `deliverables` buckets | The two project members only | Delivering the work |
| Notifications, preferences, saved jobs, saved filters | own-row tables | The user only | In-app updates, convenience |
| Reports | `reports` | The reporter (own reports) and moderators | Trust and safety |
| Audit events | `audit_events` | Moderators/operations | Accountability |
| Product analytics | `analytics_events` (pseudonymous keys, codes only) | Server sessions; moderators see aggregates only | Understanding the hiring funnel ([ANALYTICS.md](ANALYTICS.md)) |


## 1. Not built (by decision, not by accident)

| Area | Today | What it needs |
|---|---|---|
| **Payments, escrow, payouts, invoices** | None. No payment table, webhook, provider or checkout exists. Milestone amounts are *agreed terms only*; approving a deliverable says it "does not release, hold or guarantee any payment". | A payment provider, legal/compliance review, server-side entitlement design ([MONETISATION_OPTIONS.md](MONETISATION_OPTIONS.md)). |
| **Plans / paywall** | A "Plans (not enabled)" page that describes options in words. Applying is free and unlimited. | Team decision on a model and prices. |
| **Live AI** | None. A rule-based guided helper (FAQ + "describe what you want" → filter preview) with no network call. Nothing is labelled AI. | API credentials, budget, legal sign-off, a server-side Edge Function ([AI_HELPER_PLAN.md](AI_HELPER_PLAN.md)). |
| **Reviews / ratings** | None, and none are seeded. | Post-MVP (P2). |
| **Push and email notifications** | In-app notifications only. Deadline/task reminders run only if the backend owner schedules `process_notification_reminders()`. | Push service, SMTP, scheduling. |
| **"Near me" / distance** | Disabled with an explanation. City and Remote filters work; location is never requested. | Job coordinates (PostGIS migration) and a device-location dependency. |
| **Company team accounts** | One owner account per company. | Team/roles model. |
| **Moderation enforcement** | Reports and a moderator queue with recorded outcomes; nothing is enforced automatically. | An audited enforcement process approved by the team. |
| **Automatic job expiry** | Past-deadline posts refuse applications but stay "Open" until closed. | A scheduled job. |
| **Analytics dashboard / consent** | First-party funnel events and an SQL metrics function exist ([ANALYTICS.md](ANALYTICS.md)); no dashboard UI, purge not scheduled, per-user opt-out not decided. The mock backend accepts job-view calls but keeps no events. | Legal/product decision on consent; scheduling by the backend owner. |
| **Real-time chat** | Workroom discussion refreshes every 15 s (no Realtime). | Supabase Realtime if needed. |
| **Native store builds / PWA / offline** | Not in the MVP. The app bundles for Android/iOS but was not run on a device. | EAS builds and device testing. |

## 2. Integration dependencies (not connected)

| Dependency | Status | Effect today |
|---|---|---|
| **PAN verification provider** | Not selected or contracted (decision D-04/D-07). | Server modes: *unavailable* (honest "pending setup", PAN not collected) or *sandbox* (synthetic `DEMP…` values only, always "Demo only, not verified"). With D-04 (PAN required to apply) a production freelancer **cannot apply** until a provider exists or the team changes D-04 (QA-013). |
| **GST verification provider** | Not selected or contracted. No GST portal scraping, no CAPTCHA bypass. | Same two modes. Sandbox results are "Demo verified (demo only)", never a real badge; in production a demo result cannot publish jobs (enforced in the database). |
| **Hosted Supabase project** | Not used. Migrations have never been applied to it; the project reference was never confirmed. | Everything was verified on a PGlite test harness and a local mock backend. |
| **Edge Functions** (`verify-pan`, `verify-gst`) | Cores tested in Node; the Deno entry points were never executed. CORS is `*` (to restrict before any deployment, QA-003). | Must be served and tested locally, then deployed with approval. |
| **Hosting** | Not chosen. No Content-Security-Policy or security headers yet (QA-004); on web the session lives in `localStorage`. | Choose host, add headers. |
| **Email delivery** | Supabase built-in sender only (rate-limited). | Custom SMTP before real users. |

## 3. What the demo runs on

- The demo uses `scripts/dev/mock-supabase.mjs`, an **in-memory stand-in** for Supabase Auth, the REST/RPC endpoints the app calls, and Storage. It reimplements the rules of the migrations it emulates, but it is **not** Postgres RLS. The authoritative security evidence is the SQL test suite run on the real migrations (harness: 48 + 1175 assertions) and [SECURITY_TESTS.md](SECURITY_TESTS.md).
- Demo data is fictional and labelled "(demo)": `example.test` emails, `+9100000001xx` phones, GSTINs with state code `99`, `DEMP…` PANs, synthetic one-page PDFs for the CV and the brief.
- Deliverable versions in the demo are Figma links with fictional addresses; "Open link" needs the internet and will not show a real file.
- `supabase/seed.sql` (local stack only) creates the same data but users have no password and files are metadata only.

## 4. Not verified

- A real Supabase project, real Storage API and real auth emails (QA-001, QA-011).
- Android and iOS runtime, the native document picker and secure storage.
- Screen readers (NVDA, JAWS, VoiceOver, TalkBack); OS reduced-motion and high-contrast settings were not toggled.
- Browsers other than the built-in Chromium pane (Edge, Safari, Firefox).
- Large data volumes, slow networks, load and abuse (no rate limits outside PAN/GST/reports).
- A fully disconnected (no internet) demo run.

## 5. Known open issues (none Blocker or Critical)

| ID | Issue |
|---|---|
| FUA-08 | Workroom lists (tasks, milestones, files, deliverables) return every row for a project; needs server pagination (a reviewed migration). |
| FUA-09 | Portfolio images and logos load the original file; no thumbnails. |
| FUA-10 | A few owner-scoped lists have no explicit cap. |
| FUA-11 | Status filter tabs do not support Arrow-key navigation (Tab and Enter work). |
| FUA-12 | Field errors are announced but not linked with `aria-describedby`. |
| FUA-13 | On web, the browser text-size setting does not scale text (page zoom to 200 % works). |
| QA-008 | Synthetic demo PAN values are in the client bundle (shown only in sandbox mode). |
| QA-009 | Running `eslint .` directly (not `expo lint`) reports issues in the dev mock and Edge Functions. |
| — | Icons: the app uses text labels and simple glyphs; no icon library is installed. |
| — | Dark mode is not built. |
| — | Database types are hand-maintained (no local stack to run `supabase gen types`). |
| — | Business city is required by the schema although the PRD lists it as optional (deviation to confirm). |
| — | Minimum freelancer age is configuration (`app_settings.min_freelancer_age`); the mock and seed use 18, the team decision D-01 is still open. |
| U7, U8, U17–U20 | Open minor usability items from [USABILITY_TEST_REPORT.md](USABILITY_TEST_REPORT.md): demo badge not explained to freelancers, "Job Offers" label, PAN form still shown after a result, job scope below the fit section, no success message after submitting a deliverable, GST failure reason shown twice. |
| — | The usability round was an evaluator walkthrough; **no outside participant** has tested the app yet. |
| — | No terms of service or privacy notice page (`/privacy` is a labelled placeholder); privacy wording in the app is provisional and not legal-approved. |
| — | No automated UI end-to-end suite; the journey is verified by scripted browser runs against the mock ([FINAL_TEST_RESULTS.md](FINAL_TEST_RESULTS.md)). |
