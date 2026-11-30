# Freelancer Marketplace

A trust-aware freelance hiring and delivery platform (India-first): one role-aware app for Freelancers and Companies, on desktop browsers (Windows/macOS), tablet, Android and iOS.

- **Product source of truth:** `docs/FREELANCER_MARKETPLACE_MASTER_BUILD_DOCUMENT.docx`
- **Team rules:** `CLAUDE.md`
- **Plan and design:** `docs/IMPLEMENTATION_MAP.md`, `docs/ARCHITECTURE.md`, `docs/ROUTES_AND_COMPONENTS.md`, `docs/REPOSITORY_AUDIT.md`

## Status

The **P0 hiring loop and the project workroom** are built: sign-up with server-decided roles, freelancer and company onboarding (PAN/GSTIN steps with honest demo/unavailable states), structured job posts, search and explainable recommendations, apply with a snapshot, applicant review with the five exact statuses, hiring, in-app notifications, the workroom (tasks, milestones, files, versioned deliverables, discussion, activity), reporting and a moderation queue, and a guided (non-AI) helper. **Not built:** payments/escrow, a real PAN/GST provider, live AI, push/email. Everything was verified on a local test harness and a local mock backend; nothing has been applied to the hosted Supabase project. Full list: [docs/KNOWN_LIMITATIONS.md](docs/KNOWN_LIMITATIONS.md).

**Hackathon release candidate (not production-ready):**
- [docs/DEMO_SCRIPT.md](docs/DEMO_SCRIPT.md): click path and fallbacks
- [docs/RELEASE_CHECKLIST.md](docs/RELEASE_CHECKLIST.md): environment, migrations, auth, storage, security, seed/reset, rollback, freeze, production blockers
- [docs/FINAL_TEST_RESULTS.md](docs/FINAL_TEST_RESULTS.md): every executed test with pass/fail/blocked evidence
- [docs/KNOWN_LIMITATIONS.md](docs/KNOWN_LIMITATIONS.md): straight answers on PAN/GST/AI/payments/push, what data is stored and who can see it
- [docs/USABILITY_TEST_REPORT.md](docs/USABILITY_TEST_REPORT.md), [docs/PITCH.md](docs/PITCH.md)
- [docs/PLATFORM_SUPPORT_MATRIX.md](docs/PLATFORM_SUPPORT_MATRIX.md) (what was really tested where), [docs/WEB_DEPLOYMENT.md](docs/WEB_DEPLOYMENT.md) (host plan, not deployed), [docs/MOBILE_BUILD.md](docs/MOBILE_BUILD.md) (Android/iOS blockers and path)

Platforms today: desktop web is tested on Windows (one Chromium engine, desktop and phone widths). macOS browsers are not tested. Android and iOS: JavaScript bundles compile, but there is **no app build** yet (no EAS project, package names or Apple account).

No real PAN/GST provider, AI, payments, escrow or push is connected, and nothing has been applied to the hosted Supabase project.

## Test everything

```powershell
npm run typecheck
npm run lint
npm run test:lib
npm run test:pan
npm run test:gst
Push-Location supabase/tests/harness; npm install; npm test; npm run test:seed; npm run test:pan; npm run test:gst; Pop-Location
npm run build:web
```

Native bundles (no device needed): `npx expo export --platform android --platform ios --output-dir <temp folder>`. Last results: [docs/FINAL_TEST_RESULTS.md](docs/FINAL_TEST_RESULTS.md).

## Quick start: run the demo locally (no Supabase project needed)

```powershell
npm install
```
Create `.env.local` (git-ignored) with exactly:
```dotenv
EXPO_PUBLIC_SUPABASE_URL=http://127.0.0.1:54329
EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY=sb_publishable_LOCALMOCK
```
Then, in three terminals:
```powershell
npm run mock
```
```powershell
npm run demo:seed
```
```powershell
npm run web
```
Open `http://localhost:8081` and sign in with a demo account (password `DemoPass#2026`): `asha.demo@example.test` (freelancer), `northwind.demo@example.test` (company, demo verified), `ravi.demo@example.test` / `contoso.demo@example.test` (second freelancer / unverified company). `npm run demo:seed` resets the mock to the same fictional data at any time. The mock (`scripts/dev/mock-supabase.mjs`) is an in-memory stand-in for Supabase used for development and the demo; it is not Postgres RLS. All demo people, companies, phones, GSTINs (state code 99), PANs (`DEMP…`) and PDFs are synthetic.

## Stack

Expo SDK 58, React Native 0.88, React 19, TypeScript (strict), Expo Router (file-based routes), React Native Web. Supabase (supabase-js) is the backend; the database migrations are in `supabase/migrations` (reviewed SQL, not yet applied to any hosted project).

## Requirements

- Node.js (LTS) and npm
- For phones: the Expo Go app or an emulator/simulator (iOS simulators need macOS)

## Setup and run

```powershell
npm install
npm run web        # desktop browser (http://localhost:8081)
npm run start      # Expo dev server; press a (Android), i (iOS), w (web)
npm run android    # Android emulator/device
npm run ios        # iOS simulator (macOS only)
```

## Scripts

| Script | Purpose |
|---|---|
| `npm run typecheck` | `tsc --noEmit` (strict) |
| `npm run lint` | `expo lint` (ESLint) |
| `npm run build:web` | static web export to `dist/` |
| `npm run test:lib` | dependency-free checks of validation, parsing, privacy and wording guard-rails |
| `npm run test:pan` / `npm run test:gst` | PAN and GST verification cores (every outcome, no leakage) |
| `npm run mock` | local in-memory Supabase stand-in on port 54329 |
| `npm run demo:seed` | reset the mock and load the fictional demo data (refuses non-localhost) |
| `npm run check:supabase` | connection check for a real project (needs `.env.local`) |

Database tests run on the real migrations in PGlite, without Docker:

```powershell
Push-Location supabase/tests/harness; npm install; npm test; npm run test:seed; npm run test:pan; npm run test:gst; Pop-Location
```

## Migrations and seed data

- Schema changes are reviewed SQL files in `supabase/migrations/` only (no dashboard edits). One person (P3) owns migrations at a time.
- `supabase/seed.sql` holds the same fictional demo data for a **local** Supabase stack (`supabase start`, then `supabase db reset` on the local database). Seeded users have no password (set one in local Studio).
- **Never** run `supabase db reset`, `supabase db push` or the seed against the shared hosted project without the backend owner's explicit approval of the exact operation and a recovery plan. See `supabase/README.md` and `CLAUDE.md` §9.

## Supabase connection

The app talks to Supabase through **one client module** (`src/lib/supabase/client.ts`, `getSupabase()`), used only by feature repositories. It is **not connected to any project until you provide configuration**; nothing here has been pointed at a project yet.

### Configure (local, never committed)

1. Copy `.env.example` to `.env.local` (all `.env*` files except `.env.example` are git-ignored; verified with `git check-ignore`).
2. Set the two client variables from the Supabase Dashboard (Project Settings, API / Connect):
   ```dotenv
   EXPO_PUBLIC_SUPABASE_URL=https://<project-ref>.supabase.co
   EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY=<publishable key: sb_publishable_... or the legacy anon key>
   ```
3. Restart the dev server (Expo inlines `EXPO_PUBLIC_*` values at build time).

If either value is missing, still a placeholder, not https (http is allowed only for a local stack), or is a **secret / service-role key**, the app does **not** start: it shows a "Backend not configured" screen that explains the fix and never prints the values. A key from a different project than the URL is also rejected.

**Server-side only, never in the client or Git:** Supabase secret/service-role key, database password, PAN/GST provider credentials, Anthropic/AI keys, payment keys.

### Confirm the project (do not guess from the display name)

The team's screenshot showed a project named `free` in region `ap-southeast-2`; those are clues only. The **backend owner must confirm the project reference** (the subdomain of the project URL) in the Dashboard, then set it in `.env.local` as `SUPABASE_EXPECTED_PROJECT_REF` (script-only variable, not used by the app).

```powershell
npm run check:supabase
```

It validates the configuration, prints only a **masked** project ref, compares it with `SUPABASE_EXPECTED_PROJECT_REF` (mismatch stops with exit code 3; unset reports UNCONFIRMED), checks the Auth service health endpoint, and probes whether anonymous callers are refused on the Data API (to tell "migrations not applied" from "applied and locked down"). It reads **no data**, signs nobody in, and never prints the URL, the key or any response body. Exit codes: 0 reachable, 2 bad configuration, 3 project mismatch, 4 unreachable.

> Status: this has been run against local mock servers only (all three database states and every failure path). It has **not** been run against the real project because no project URL/key was available. Do not apply migrations or seed data until the check reports the reference as CONFIRMED.

### Session persistence (platform differences)

| | Android / iOS | Web (desktop browser) |
|---|---|---|
| Storage | `expo-secure-store` (Keychain / Android Keystore-backed), the session JSON is split into small chunks | `localStorage` (supabase-js default) |
| Protection | encrypted at rest, not readable by other apps | readable by any script on the same origin: keep the web app free of third-party scripts; access tokens are short-lived |
| Refresh | paused in the background and resumed on foreground (`AppState`) | handled by supabase-js (page visibility) |
| URL tokens | not used (`detectSessionInUrl: false`) | parsed from the URL for email/reset links |
| Polyfill | `react-native-url-polyfill` (native only) | none |

Sign-out calls `supabase.auth.signOut({ scope: 'local' })` so stored tokens are cleared on every platform.

### Code layout

| Path | Purpose |
|---|---|
| `src/lib/supabase/config.ts` | pure validation of URL + publishable key (refuses secret keys); no value ever appears in a message |
| `src/lib/supabase/client.ts` | the single lazy client; throws `ConfigError` |
| `src/lib/supabase/sessionStorage*.ts` | per-platform session storage (`.native.ts` uses SecureStore) |
| `src/lib/supabase/database.types.ts` | **hand-maintained** types for only the tables/views/RPCs the repositories use |
| `src/lib/errors.ts` | `toAppError` / `logSafe`: raw errors are inspected but never shown or logged |
| `src/features/{profiles,jobs,applications}/*Repository.ts` | the only code that queries Supabase |
| `src/shell/ConfigGate.tsx` | startup check and error screen |

Repositories implemented (schema already approved and migrated in `supabase/migrations`): profiles (`getMyProfile`, `updateMyDisplayName`), jobs (`listOpenJobs` keyset-paginated from `job_feed`, `getOpenJob`), applications (`listMyApplications`, `applyToJob`, `openApplication`, `updateApplicationStatus`, `hireApplicant`; all writes go through the reviewed RPCs). UI components never import the client; there are no screens calling these yet.

**Types:** `supabase gen types` needs a running local stack (Docker + Supabase CLI), which was unavailable here, so `database.types.ts` is a hand-written subset. When a stack is available, regenerate it (`supabase gen types typescript --local > src/lib/supabase/database.types.ts`) and fix any drift the compiler reports.

### Safe errors and logging

Every repository maps failures to an `AppError` with a fixed, friendly message (`network`, `permission_denied`, `not_found`, `conflict`, `validation`, `unknown`). Raw messages (which can contain SQL, constraint names or row values) are never displayed. The only logging is `logSafe` (development builds only), which prints just the scope, error kind and code. **Never log** PAN, GSTIN, phone, email, CV paths, signed URLs or message contents.

### Checks

```powershell
npm run typecheck
npm run lint
npm run test:lib       # 22 dependency-free checks: error mapping leaks nothing, config validation, input guards
npm run check:supabase # connection check (needs .env.local)
```
## Project layout

```
app/                 Expo Router routes (thin): (auth), freelancer/, company/, projects/[projectId]/, admin/
src/components/      shared primitives: Screen, Button, TextField, Card, StatusBadge, Loading/Empty/ErrorState
src/shell/           AdaptiveShell (sidebar / rail / bottom tabs), WorkroomShell, nav config, useBreakpoint
src/features/auth/   auth repository, account provider (trusted role), guards, auth screens
src/features/*/       repositories (profiles, jobs, applications): the only Supabase query code
src/lib/              Supabase client + config, safe error mapping, input guards
scripts/              connection check and library checks
src/theme/           design tokens
docs/                blueprint, plan, architecture
```

Import alias: `@/*` maps to `src/*`.

## Navigation

| Role | Sidebar (desktop) | Phone bottom bar | Home route |
|---|---|---|---|
| Freelancer | **Work:** Find jobs, Saved jobs, Job Offers, Projects. **Account:** Notifications, Profile | Find jobs, Job Offers, Projects, Profile | `/freelancer/home` |
| Company | **Hiring:** Job posts, Add Post, Projects. **Account:** Notifications, Company profile | Job posts, Add Post, Projects, Company profile | `/company/home` |
| Moderator | Reports | Reports | `/admin/reports` |

A top bar shows the current section, the notification bell (unread count), Help (tablet) and an account menu (profile, notifications and settings, help, sign out). **Projects** (`/freelancer/projects`, `/company/projects`) lists the projects the database lets the user see (the hired freelancer or the owning company) and opens the existing workroom at `/projects/[projectId]`: Overview, Tasks, Milestones, Files, Deliverables, Discussion, Activity. Messages live in each project's Discussion tab, and applicants inside each job post; there is no separate inbox or cross-job applicants page. Layout: desktop (>= 1024 px) sidebar, tablet (768-1023) icon rail, phone (< 768) compact header + bottom bar.

## Freelancer onboarding and profile

Six short steps with a progress indicator, each saved to the database when you continue, so progress survives restarts and you can go back but never skip ahead: **Your details** (name, phone, age, city/area, employment status, optional headline), **Work experience** (entries, or an explicit "no work experience yet"), **Skills and sectors** (catalogue + suggestions that stay "pending review"), **Interested fields** (pre-fills job filters), **CV**, **PAN verification**. The same forms are reused for editing later under Accounts > Profile.

- **Private data:** phone and age go to the owner-only `freelancer_private` table; the page says so. City/area only (a full address or pin code is rejected as a hint). The email shown is the account email, read-only.
- **Minimum age** is read from server configuration (`app_settings.min_freelancer_age`, decision D-01) and enforced by the database. While it is unset, onboarding shows that sign-up is not open and cannot save.
- **CV** (PDF/DOC/DOCX, 5 MB): the real type is checked from the file's first bytes, the file is registered then uploaded to the private `cvs` bucket under `<user id>/<random id>.<ext>`, a failed upload can be retried, replacing keeps earlier versions (applications keep the CV they submitted), and preview/download uses a 60-second signed link that is never stored or logged.
- **PAN:** see [docs/PAN_VERIFICATION.md](docs/PAN_VERIFICATION.md). In short: no provider exists yet, so the step is honestly "unavailable / pending setup" and **the PAN is not collected**; a demo mode accepts only synthetic values and is labelled "Demo only". A format check is never called verification. Privacy wording lives in one module, `src/shared/content/privacy.ts` (provisional, not legal-approved).
- Company onboarding is described in the next section.

### Onboarding test commands

```powershell
npm run test:lib      # 49 checks: validation (required fields, age config, phone, city, dates, CV type/size), privacy and logging guard-rails
npm run test:pan      # 21 checks: PAN core (consent, outcomes, unavailable, never-in-writes)
cd supabase/tests/harness; npm test; npm run test:pan   # database suite (353 assertions) and the PAN core against the real schema
```

UI flows were run in a desktop browser against `scripts/dev/mock-supabase.mjs` (now also emulating the onboarding tables, private CV storage and `verify-pan`): required-field and minimum-age validation, each step, resume after reload and skip-ahead protection, CV rejection of renamed/oversized/wrong files, upload failure then retry, replace and preview, the PAN step in both server modes with every synthetic outcome, the rate limit, profile editing, and a scan for the PAN in the page, URL, browser storage, console and stored data (none found). **Not verified:** a real Supabase project, the Edge Function entry point (never executed), and native devices (bundled only; the document picker and secure storage are untested on Android/iOS).
## Company onboarding, GSTIN verification and the publish gate

Three steps with a progress indicator: **Company details** (required: company name, GSTIN, email, phone, address, short description, business city; each marked `*`), **Public profile** (optional and skippable: industry, size/stage, website, up to 5 official https links, logo), **GST verification**. The same forms are reused for editing under Profile. Full design, state table, provider status and open decisions: [docs/GST_VERIFICATION.md](docs/GST_VERIFICATION.md).

- **GSTIN format check is only a format check.** The shape and check character are validated on input and labelled "Format checked, not verified". Verification happens only on the server (`verify-gst` Edge Function → an approved provider adapter). No provider is selected or contracted (decision D-07), so the step is honestly "Verification unavailable / pending setup" and the GSTIN is **not sent anywhere**. The client never sends the GSTIN to the function: the server reads it from the owner-only `company_private` row.
- **Stored result only:** state, provider, reference, timestamps and two booleans (`legal_name_match`, `status_active`). The provider's returned business name is compared in memory with the submitted company name and then discarded. Changing the company name or GSTIN resets the verification (database trigger); changes are refused while a request is pending.
- **Demo mode** (non-production only, synthetic `99DEMO…` GSTINs) ends in "Demo verified (demo only)", never "Verified". `company_can_publish` accepts a demo result only outside production; in production only a real, provider-referenced verification allows publishing. The gate is enforced by the database (`jobs_guard`, `publish_job`); the UI only displays it (Profile hub and Add Post).
- **Private vs public:** GSTIN, phone, email and address are owner-only (`my_company()` returns only the caller's own company). Freelancers see name, description, city, size, website/links and logo via `company_public`. A GSTIN embeds the business PAN, so it is treated as private.
- **Deviation to confirm:** the schema requires `business_city` (NOT NULL, shown publicly), so the form collects it as a required field although the PRD lists "business city" as optional.

```powershell
npm run test:gst      # 23 checks: GSTIN format/check digit, name comparison, every provider outcome, downtime, unavailable, consent, rate limit, no GSTIN/name leakage
cd supabase/tests/harness; npm test; npm run test:gst   # database suite (396 assertions) and the GST core against the real schema (publish gate, invalidation, table scan)
```

Browser checks (desktop and 375px) ran against `scripts/dev/mock-supabase.mjs`, which now also emulates `my_company`, `save_company_details`, company storage and `verify-gst` with the real core: required/optional fields, format-check labelling, each demo outcome, pending lock, provider downtime (adapter error and unreachable function), unavailable mode, rename invalidation, the production gate, cross-company attempts (403/204-no-change), logo upload rules, and a scan for the GSTIN and contact data outside `company_private`. **Not verified:** a real Supabase project, the `verify-gst` Deno entry point (never executed), a real GST provider, and native devices (logo picker untested on Android/iOS).

## Freelancer profile, skills, experience and portfolio

Under Accounts: **Profile** (hub with missing-field suggestions, never a score), **About you** (summary, experience summary, optional availability, profile visibility), **Skill details** (self-assessed level, years, sectors where each skill is used), **Work experience** (responsibilities, outcomes, generic client labels, edit/reorder/archive/delete with confirmation), **Portfolio** ("Add a project": role and contribution, brief, deliverables, skills, tools, period, outcome only if the owner can substantiate it, public link, redacted flag, visibility, up to 6 private preview files) and **Preview** of the server-built public profile. Details: [docs/PROFILE_PORTFOLIO.md](docs/PROFILE_PORTFOLIO.md).

- Everything is labelled "Freelancer supplied"; nothing is described as verified and the tables have no verified column. New portfolio items are **private** by default.
- The public view (`public_freelancer_profile`) never contains email, phone, age, PAN/verification data, CV references or readable storage paths; companies see only what the profile and each item allow.
- Videos are shared as links (the approved bucket accepts images and PDF only).

```powershell
npm run test:lib      # 67 checks incl. portfolio/profile validation and privacy guard-rails
cd supabase/tests/harness; npm test   # 48 + 415 assertions incl. per-owner access, public profile and storage rules
```

**Not verified:** a real Supabase project/Storage and native devices (browser checks ran against the local mock backend).
## Employer-facing applicant list and detail

Company > a job > Applicants lists who applied (newest first, status filter). Opening an application shows the candidate in this order: name and headline, summary, skills (grouped by category, job-requested first), experience, portfolio with the freelancer's contribution and tools, **evidence for this job**, location/availability, application note and the **exact submitted CV**, then contact details. Shortlist, Reject (with an optional reason the applicant can see) and Hire (atomic, with confirmation) appear only when the status and the job allow them. Details: [docs/APPLICANT_DETAIL.md](docs/APPLICANT_DETAIL.md).

- Access is by **application**, only for the company that owns the job (company owner only; no team accounts). Another company, the freelancer, anon, or someone who never applied gets the same "not found". The submitted snapshot is shown, never the live private profile; PAN, verification data, age, legal name and the account e-mail are never shown (new snapshots no longer store the e-mail).
- Evidence is factual and neutral ("Required skill present in profile", "Not provided"); there is no score, ranking or generated claim, and the list is ordered by date only.

```powershell
npm run test:lib      # 72 checks incl. evidence labels, no-ranking and no-leak scans
cd supabase/tests/harness; npm test   # 48 + 461 assertions incl. A/B/freelancer/never-applied access
```

**Not verified:** a real Supabase project/Storage and native devices (browser checks ran against the local mock backend).
## Company job management

**Your Posts** (Company Home) lists Draft / Open / Closed / Filled posts with deadline and real application counts. **Add a post** is a six-step wizard (the work, deliverables, skills and field, pay and type, when and where, preview and publish) with field-level validation, drafts saved on the server, a live job-card preview, a list of missing or conflicting details, and an explicit publish confirmation. Open a post to preview it as saved, view applications, edit it (draft, or open with no applicants) or close it. Details: [docs/JOB_MANAGEMENT.md](docs/JOB_MANAGEMENT.md).

- Pay is entered in ₹ and stored as integer paise; the industry/role come from the shared taxonomy and skills only from the controlled catalogue (a missing skill can be suggested but stays pending moderation and cannot be attached).
- Only the owning company can read, edit, publish or close a post; publishing is also blocked server-side until the company meets the verification policy (demo verification never counts in production).
- Once someone applies, the title, description, pay, taxonomy, type, level, location and skills are locked. Changes to the scope (deliverables, criteria, duration, hours, tools, revision policy, deadline extension) are possible only as **recorded revisions** with a reason; applicants are notified and can read them.
- Closed, filled and expired posts reject new applications; existing applications stay accessible.

```powershell
npm run test:lib      # 81 checks incl. validation, preview == saved card, no invented urgency
cd supabase/tests/harness; npm test   # 48 + 552 assertions incl. ownership, locks, revisions and the production gate
```

**Not verified:** a real Supabase project and native devices (browser checks ran against the local mock backend). Posts past their deadline stay "Open" until closed (they refuse applications); an automatic close is not built.
## Freelancer Home and job discovery

**Home** is a live, paginated feed of open jobs. Search (title, keyword, skill, company), a visible match count, industry (multi-select) and role (dependent on industry), pay type with ₹ min/max, city or Remote only, job type, experience, date posted, and sort (Newest, Highest pay). Selected filters appear as removable chips with Clear all; desktop shows a filter side panel, phones use a bottom sheet. Cards open a read-only job detail. Details and limits: [docs/JOB_DISCOVERY.md](docs/JOB_DISCOVERY.md).

- Everything is filtered, counted and paged in one server function (`search_open_jobs`); the app never downloads the jobs table, and there is no hardcoded feed.
- Pay amounts and "Highest pay" need a pay type: per-project, hourly and monthly pay are never compared.
- Filters default to Interested fields on the first visit, then are saved in the freelancer's preferences and kept when opening a job and coming back. Saved filters never contain a location.
- **Not available yet (shown disabled with the reason):** Near me 5/10/25/50 km and Sort Nearest. Jobs have no map location in the schema (a separate approved PostGIS change) and no device-location dependency is installed, so no distance is computed or invented. City and Remote filtering work. Location is never requested or saved.

```powershell
npm run test:lib      # 91 checks incl. combined filters, reset/persistence, no location access
cd supabase/tests/harness; npm test   # 48 + 611 assertions incl. search, filters, pagination, visibility
```

**Not verified:** a real Supabase project and native devices (browser checks ran against the local mock backend). Applying to a job is the next task.
## Job detail, apply, saved jobs and Job Offers

The job detail shows everything a freelancer needs (scope, deliverables, skills, industry/role, pay in ₹ with its basis, type, level, location, deadline, published date, duration/start date) with the company's honest verification state and profile link, plus **Apply**, **Save job** and **Report job**. Applying shows exactly what the company will receive (and what it will not), takes an optional note, asks for a final confirmation, then submits; the application appears under **Job Offers** with its real status, and **Saved jobs** keeps saved jobs (closed or expired ones stay, clearly labelled). Details: [docs/APPLY_AND_SAVED_JOBS.md](docs/APPLY_AND_SAVED_JOBS.md).

- The database enforces the rules at submit time: freelancer only, job open and not expired, one application per job, the PAN policy (not bypassed), a CV and a complete profile. The status is always Applied and set by the server; the client cannot choose any status.
- The application keeps an immutable snapshot and the exact CV version; later profile or CV edits do not change it. The company receives only permitted data (no PAN, age or account e-mail).
- Reports go to moderators (one per person per job); a moderation screen is a later task.

```powershell
npm run test:lib      # 97 checks incl. apply preview, no client status writes
cd supabase/tests/harness; npm test   # 48 + 689 assertions incl. apply, duplicates, closed/expired/filled, saved jobs, reports, Job Offers
```

**Not verified:** a real Supabase project and native devices (browser checks ran against the local mock backend).

## Company applications pipeline

For each job a company owns: **Your Posts** shows Open/Closed/Filled, deadline, application and not-yet-viewed counts and links straight into the applicants; the **applicant list** (newest first, never ranked) has the exact status tabs Applied / Viewed / Shortlisted / Rejected / Hired with counts and shows name, headline, the skills the job asked for, an experience line, work-sample availability, applied date and status; the **detail** shows skills, experience and work samples before the CV and phone; **Shortlist / Reject / Hire** follow the database transition rules (Reject and Hire ask for confirmation), record actor, time and history, and notify the freelancer; **private notes** are visible to the owning company only; after **Hired**, the linked project (created once, in Setup) can be activated after a confirmation. Details: [docs/APPLICATION_PIPELINE.md](docs/APPLICATION_PIPELINE.md).

```powershell
npm run test:lib      # 99 checks incl. list parsing, no ranking field, home counts
cd supabase/tests/harness; npm test   # 48 + 736 assertions incl. Company B blocked, freelancer cannot self-change, invalid transitions, hire retry, notes
```

**Not verified:** a real Supabase project and devices.

## Project workroom

After a hire, the hired freelancer and the owning company share one workroom at `/projects/[projectId]`: **Overview** (parties, the copied original brief and agreed terms, status, dates, progress, recent activity and one clear next action), **Tasks** (assignee, due date, priority, status, comments, attached files), **Milestones** (explicit progression, optional agreed amount shown as a term only), **Files** (private, validated, retryable uploads and 60-second signed downloads), **Deliverables** (versioned submissions and review) and **Activity**. Permissions follow the role (the company manages; the freelancer works on assigned tasks and submits), outsiders get nothing, and Completed/Cancelled projects are read-only. No payments, escrow or AI. The **deliverable loop** (docs/WORKROOM.md section 6): the company defines deliverables (format, due date, milestone or task) and any later change is recorded with who and why; the freelancer submits files or allow-listed https links as immutable versions; the owning company approves or requests changes (written feedback required) on a specific version; history keeps every version, review and change, and approval is never described as a payment. **Discussion and activity:** members-only plain-text messages (project-wide, per task, per deliverable) with pagination, retry-safe sending, edit/delete of your own, and a 15-second refresh (no Realtime needed); the activity feed is written only by the database, groups real changes by type and links to the item. Details: [docs/WORKROOM.md](docs/WORKROOM.md).

```powershell
npm run test:lib      # 111 checks incl. discussion parsing, workroom parsing, transitions, file validation, deliverable history and link rules
cd supabase/tests/harness; npm test   # 48 + 952 assertions incl. discussion, activity integrity, membership, role limits, files, closure, the deliverable review loop
```

**Not verified:** a real Supabase project/Storage and devices. Company team members are not supported (no team accounts).

## Notification centre

In-app notifications for both roles (top-bar **Notifications (n)** button and a full centre): new job matches, application status changes, new applications, deadline reminders, task assignment and due dates, project messages, deliverable and milestone events, project completed/cancelled. They are created only by trusted database events (never from a client-supplied recipient), de-duplicated by a dedupe key, hidden when the recipient can no longer access the subject, and carry no PAN, CV, phone, e-mail, link or file name. Users can mark one or all as read and switch categories off (enforced when the notification would be created). **In-app only: no push or e-mail is configured**, and deadline/task reminders run only when the backend owner schedules `process_notification_reminders()`. Details: [docs/NOTIFICATIONS.md](docs/NOTIFICATIONS.md).

```powershell
npm run test:lib      # 114 checks incl. notification parsing, route safety, preferences
cd supabase/tests/harness; npm test   # 48 + 1016 assertions incl. recipients, reminders, preferences, read state, privacy
```

**Not verified:** a real Supabase project, reminder scheduling, devices.
## Trust and moderation

Report a job, a company, an applicant or the other party of a project (nine categories, optional details, neutral reference, one live report per target, 10 a day). Reports are private: the reported account cannot read or detect them and a report gives no access to private profiles or files. Moderator accounts get a protected queue (Open, Reviewing, Actioned, Dismissed), internal notes, dismissal and recorded actions with a written rationale; every step is in an append-only history. Recorded outcomes are recommendations: **nothing is enforced and nothing happens automatically** (closing jobs or suspending accounts needs team approval and a separate audited process). Safety reminders (unrealistic offers, vague scope, free production work, advance fees, moving off-platform) are general guidance and never claim detected fraud. Details: [docs/TRUST_AND_MODERATION.md](docs/TRUST_AND_MODERATION.md).

```powershell
npm run test:lib      # 118 checks incl. report categories, wording, moderation parsing
cd supabase/tests/harness; npm test   # 48 + 1095 assertions incl. reporting, privacy, moderator workflow, history
```

**Not verified:** a real Supabase project; no enforcement tooling exists.
## Job matching

Deterministic, explainable recommendations: for each job the app shows, in plain sentences, how many required and preferred skills are in the freelancer's profile, whether the selected role or industry matches, how the job's experience level compares with the freelancer's own experience entries, remote/city compatibility, and pay compatibility when a comparable saved pay filter exists. **No score, no percentage, no model.** Missing data is named (and never counted against a job) instead of guessed; recommendations sit above the unchanged search, follow a documented stable order, can be dismissed or turned off, and never use PAN, GSTIN, age, contact data or any identity information. Details: [docs/JOB_MATCHING.md](docs/JOB_MATCHING.md).

```powershell
npm run test:lib      # 128 checks incl. matching wording and ordering
cd supabase/tests/harness; npm test   # 48 + 1175 assertions incl. matching facts, ordering, incomplete profiles, dismissals
```

**Not verified:** a real Supabase project.

## AI helper (guided, not AI, today)

**Live AI is not built.** Runtime credentials, a budget, legal sign-off and team approval of the plan are not confirmed, so there is no Edge Function, no placeholder endpoint and no "AI" claim. What exists is a rule-based **guided helper** with an extension point: Help and safety answers common questions from approved text (applying, the five exact statuses, profile, posting, verification, privacy, workroom), and Freelancer Home has "Describe what you are looking for", which turns a sentence into an editable **preview** of filters that are applied only after "Apply these filters". Neither reads account data or makes a network call. `src/features/assistant/assistantProvider.ts` is where a server-side AI provider would plug in; any failure falls back to the guided helper. The data flow, permissions, secrets, cost drivers, privacy risks and what the team must provide to activate real AI are in [docs/AI_HELPER_PLAN.md](docs/AI_HELPER_PLAN.md). A Claude Code subscription is not runtime API access.

```powershell
npm run test:lib      # 137 checks incl. filter parsing, FAQ retrieval, fallback, no-network guards
```

**Not verified:** a real Supabase project; no AI provider was ever called.

## Product analytics (first-party, privacy-safe)

Funnel events (sign-up, onboarding, publish, view, save, apply, status changes, hire/project, tasks, deliverable review, completion, reports) are written to `analytics_events` **by database triggers on the real state changes**; the app itself only reports job views, fire-and-forget. No third-party SDK, cookies or session replay. Ids are replaced by salted pseudonymous keys, payloads accept only allow-listed lower-case codes (no names, contact data, PAN/GSTIN, free text, URLs or paths), every fact is deduplicated, and a failed analytics write never blocks the user's action. `app_settings.analytics_enabled = false` turns it off. Moderators/admins read 16 aggregate metrics with `select * from analytics_metrics(from, to)`; numbers under 30 cases are flagged `low_sample`. Details: [docs/ANALYTICS.md](docs/ANALYTICS.md), definitions: [docs/METRICS_DICTIONARY.md](docs/METRICS_DICTIONARY.md).

```powershell
npm run test:lib      # 155 checks incl. client sends only job id + source, no SDK, every metric documented
Push-Location supabase/tests/harness; npm test; Pop-Location   # 48 + 1223 assertions incl. payload scans, dedupe, never-blocking, access
```

**Not verified:** a real Supabase project; retention purge is not scheduled; consent/opt-out is an open decision.

## Plans and monetisation (placeholder only)

No model, price or limit is approved. Accounts has a **Plans** page labelled "Not enabled for this demo" that describes the three PRD options in words; it has no buttons, prices, checkout or limits, and applying stays free and unlimited. No payment table, webhook, entitlement or plan-based access rule exists (a test scans the app and migrations for them). The options, risks, liquidity effects, research needed, the future server-side entitlements design and the payment-safety prerequisites are in [docs/MONETISATION_OPTIONS.md](docs/MONETISATION_OPTIONS.md). The milestone tracker is not escrow or payment protection.

## Design system

One light-first system ("ink and cobalt on warm paper") shared by Freelancer and Company: central tokens in `src/theme/tokens.ts`, shared components in `src/components`, adaptive shell (phone bottom tabs, tablet rail, desktop sidebar). Rules, palette with checked contrast, status semantics, screen compositions, before/after screenshots and the visual QA checklist are in [docs/DESIGN_SYSTEM.md](docs/DESIGN_SYSTEM.md). `npm run test:lib` (146 checks) fails on a low-contrast pair, a colour literal outside the theme, or a looping animation in shared components. Feature-specific screen polish is the next step; dark mode is later.

## Authentication and roles

Supabase Auth (email + password) with PKCE e-mail links. Screens: Welcome (account type choice), Sign up, Log in, Password reset request, "Check your email", Set new password (recovery), session loading, onboarding hub, and account error states (missing/suspended profile, offline, expired session). All Auth calls live in `src/features/auth/authRepository.ts`.

**How the role is decided (never by the client):**
- Sign-up sends `account_type` (`freelancer` or `company`) only as a hint. The database trigger creates **exactly one** `profiles` row for the new user id and **rejects anything else, including `admin`** (migration 02). The app never inserts or updates a profile role.
- On every start/sign-in the app reads the user's **own `profiles` row** (RLS) and routes from that. User metadata, local storage and URL params are never used to authorise a route: verified by editing the stored session and storage keys (no effect) and by a pgTAP test that changing `raw_user_meta_data` after sign-up does not change the role.
- `profiles` allows clients to change `display_name` only (column grants + trigger; tested in `supabase/tests`). The `Update` type of `profiles` in the repository layer only contains `display_name`.
- Route groups are protected with `Stack.Protected` from that trusted state; these guards shape the UI only, **Row Level Security is the real access control**.

**Routing:** signed out → public screens only; signed in but onboarding incomplete → `/onboarding/details` only; complete → the role's home (`/freelancer/home`, `/company/home`, `/admin/reports`); recovery session → `/update-password` only. A freelancer opening a company route (or the reverse) is bounced to their own home. "Onboarding complete" means every required step was done or honestly deferred (freelancer: details to PAN step; company: details and the GST step). It never means "verified": verification state is tracked and displayed separately.

**Session handling:** restored from secure storage on start (see platform table above), refreshed automatically; a failed refresh or an invalid token signs the user out and shows "Your session has expired"; sign-out clears the stored session and all in-memory account state. Offline at start keeps the session and shows a retry screen. Errors are mapped to fixed friendly messages (duplicate email, weak password, rate limits, wrong credentials are generic and never reveal whether an address exists).

### Supabase Dashboard settings to confirm (manual, backend owner)

Nothing was changed in any project. Please check, in Authentication:
1. **Email confirmation** on/off: the app supports both (with it on, sign-up shows "Check your email"). Decide for the shared dev project.
2. **URL configuration**: set the **Site URL** to the deployed site (`https://workola.vercel.app`) and add every origin the app uses to **Redirect URLs**: `https://workola.vercel.app/**`, `http://localhost:8081/**` and `freelancerapp://**`. Verification links return to `/auth/callback`; reset links to `/update-password`. Full steps and the recommended email template: [docs/AUTH_EMAIL_SETUP.md](docs/AUTH_EMAIL_SETUP.md).
3. **Password policy**: the app asks for 8+ characters with a letter and a number; set the project minimum to match or stricter.
4. **Rate limits / CAPTCHA**: review sign-up and e-mail limits; the app maps limit errors to a friendly message.
5. **Email templates/SMTP**: the built-in sender is rate-limited; configure custom SMTP before real users.
6. Set `app_settings.min_freelancer_age` (open decision D-01) before freelancer onboarding is built, as described in `supabase/README.md`.

### Auth test results

Automated: `npm run test:lib` (33 checks: auth error mapping never leaks the e-mail/raw text, field errors, form validation) and the database suite (`supabase/tests`, 325 assertions, role/metadata/verification protections).

UI flows were exercised **in a desktop browser against `scripts/dev/mock-supabase.mjs`**, a small in-memory stand-in for Auth and the profile queries (it is not Supabase; it exists so the flows can be repeated without a project: `node scripts/dev/mock-supabase.mjs`, then a `.env.local` pointing at it). All of these passed:

| Area | Checked |
|---|---|
| New freelancer / new company | field validation without sending a request; valid sign-up creates one account; lands on the onboarding step for the stored role; e-mail normalised |
| Login / logout / restore | wrong password and unknown user give the same generic message; success routes by stored role; hard reload restores the session; sign-out clears storage and protected URLs redirect to Welcome |
| Tampering | editing the stored session metadata (`account_type`, `role: admin`) and extra storage keys changes nothing after reload |
| Role routes | a freelancer opening `/company/*`, `/admin/*` and a company opening `/freelancer/*`, `/admin/*` stay in their own area; incomplete users cannot leave onboarding; a recovery session cannot leave `/update-password` |
| Password reset | neutral confirmation for known and unknown addresses (no e-mail for unknown); e-mailed link opens the set-password screen; weak and same password rejected; old password stops working |
| Email verification | sign-up shows "Check your email" (address kept out of the URL), resend with cooldown, login before verifying returns to that screen, the link verifies and signs in |
| Duplicate email | shown on the e-mail field, also with confirmation on (obfuscated duplicate) |
| Errors | session expiry signs out with a notice; invalid/revoked token clears the session; offline login and offline restore show a friendly error and Retry recovers; suspended and missing-profile accounts get a clear screen with sign-out |

**Not verified:** nothing was run against a real Supabase project (none configured), and the native deep-link handling (PKCE code on Android/iOS) and secure storage were only bundled, not run on a device. Web and the two native bundles compile.
## Contributing

Use your own clone and a feature branch, open a PR, and have it reviewed. Do not commit to `main` directly. See `CLAUDE.md`.
