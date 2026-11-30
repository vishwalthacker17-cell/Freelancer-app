# Final test results (release candidate)

Prompt 33, run on 2026-11-25 on Windows 11, Node LTS, branch `feat/app-shell`. **Release-candidate commit: not yet created** (all work since `5f0b355` is uncommitted; see [RELEASE_CHECKLIST.md](RELEASE_CHECKLIST.md) §8.7 "Freeze"). Record the hash here once the team commits and freezes it:

> Demo commit: `________` (fill in after the freeze commit)

Legend: **PASS** executed and met the expectation · **FAIL** executed and did not · **BLOCKED** could not be executed here, with the reason.

## 1. Summary

| Area | Result |
|---|---|
| Static checks (typecheck, lint) | PASS |
| Unit / library checks | PASS (159 + 21 + 23) |
| Database / RLS / Storage-policy tests (real migrations in PGlite) | PASS (48 + 1,223 assertions, with and without seed; PAN 9, GST 13) |
| Builds: web, Android, iOS bundles | PASS (bundles only; no device run) |
| Bundle secret scan | PASS |
| Git secret scan (history + tree) | PASS |
| Full journey from a clean launch (browser, local mock) | PASS |
| Cross-user denied access, storage, retries (scripted, local mock) | PASS (35/35) |
| Loading / empty / error + retry states on the demo path | PASS (loading observed, not timed) |
| Dead buttons / placeholder links / provider calls posing as live | PASS (one unlinked labelled placeholder route) |
| Hosted Supabase project: configuration, keys, applied migrations | **BLOCKED**: no project URL/key available; project reference never confirmed by the backend owner |
| Android / iOS on a device or emulator | **BLOCKED**: no device or emulator in this environment |
| Automated UI E2E suite | **BLOCKED**: none exists (QA-010) |
| Usability with outside participants | **BLOCKED**: none available (evaluator walkthrough only) |

No FAIL results.

## 2. Static checks, unit and database tests

| Command | Result | Evidence |
|---|---|---|
| `npm run typecheck` | PASS | `tsc --noEmit` exit 0 |
| `npm run lint` | PASS | `expo lint`: no problems |
| `npm run test:lib` | PASS | 159 checks passed (validation, privacy and wording guard-rails, analytics payload rules, usability fixes, demo data synthetic and labelled) |
| `npm run test:pan` | PASS | 21 checks passed (PAN core: consent, outcomes, unavailable, PAN never in writes) |
| `npm run test:gst` | PASS | 23 checks passed (GSTIN format and check digit, outcomes, downtime, no leakage) |
| harness `npm test` | PASS | `001_schema_and_privileges`: 48 passed, 0 failed; `002_security_behaviour`: 1,223 passed, 0 failed |
| harness `npm run test:seed` | PASS | same counts with `supabase/seed.sql` loaded |
| harness `npm run test:pan` / `test:gst` | PASS | 9 and 13 checks against the real schema |

The database suite is the authoritative security evidence. Among other things it covers:
- RLS on every table; anon has no table access;
- server-written tables are not client-writable;
- the role, account state and verification state cannot be self-edited;
- Freelancer A/B, Company A/B, a non-project user and a moderator against every feature;
- forged ids; duplicate applications (unique `(job_id, freelancer_id)`);
- hire retry produces one project; status transitions and history;
- notification dedupe keys; Storage policies for CVs, portfolio media, project files and deliverables;
- analytics privacy, dedupe and never-blocking behaviour.

## 3. Builds and secret scans

| Check | Result | Evidence |
|---|---|---|
| `npm run build:web` | PASS | `Exported: dist` |
| `npx expo export --platform android --platform ios` | PASS | Hermes bundles: `ios/entry-….hbc` 4.1 MB, `android/entry-….hbc` 4.1 MB |
| Bundles contain no server secrets | PASS | `dist` and both native exports: no `SUPABASE_SERVICE_ROLE_KEY`, `sb_secret_…`, `sk-ant-…`, provider variable names |
| Only public client variables in code | PASS | `EXPO_PUBLIC_SUPABASE_URL` and `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY` only. Server-only names (`SUPABASE_SERVICE_ROLE_KEY`, `PAN_VERIFIER`, `GST_VERIFIER`) appear only in `supabase/functions` |
| `.env*` ignored | PASS | `.gitignore` ignores `.env` and `.env.*` except `.env.example`; `git check-ignore` confirms `.env.local`; only `.env.example` (placeholders) is tracked |
| Git history secret scan | PASS | `git log -p --all`: 0 matches for secret-key, JWT, private-key and DB-URL patterns |
| Working-tree secret scan | PASS | the only match is the fake `sb_secret_SUPERSECRETVALUE` fixture in `scripts/check-lib.ts`, used to test that secret keys are refused |
| `npm run check:supabase` | **BLOCKED** | "configuration INVALID: EXPO_PUBLIC_SUPABASE_URL is not set" (no hosted project values available; exit code 2 by design) |

## 4. Full journey from a clean launch (browser, 1280×800, local mock, fresh `npm run demo:seed`)

| Step | Result | Evidence |
|---|---|---|
| Clean launch → Welcome | PASS | Storage cleared, app reloaded, Welcome shown (screenshot 01) |
| Company signs up, details, skips profile, GST sandbox | PASS | "Demo verified (demo only)… This is not a real verification." (02) |
| Post a job through the 6-step wizard and publish | PASS | Preview matches; "Your company meets the verification policy for publishing in this environment"; state Open (03) |
| Freelancer (Asha) filters Remote + Per project | PASS | "2 jobs match your search and filters"; new job listed; "Your projects" card present (04) |
| Job detail shows pay basis, deadline, demo badge | PASS | "₹8,000–₹12,000 per project", "Apply by 2026-12-20", "Demo verified (demo only)" |
| Apply: preview of what is shared, confirm, send | PASS | "Its status is Applied" (05) |
| Company sees 1 new application, opens it (→ Viewed) | PASS | Evidence, portfolio, exact CV, phone "Shared because this freelancer applied" (06) |
| Company opens the CV | PASS | Signed-URL request to the private `cvs` bucket issued and allowed |
| Shortlist → Hire (confirm) → Activate (confirm) | PASS | History: Applied → Viewed → Shortlisted → Hired; project "Status: Active" |
| Company assigns a task and defines a deliverable | PASS | Task listed; deliverable "Awaiting submission" |
| Freelancer is notified | PASS | "You were assigned…", "You were hired…", "…is now shortlisted" (07) |
| Freelancer submits the deliverable (link) | PASS | "Submitted for review", Version 1 |
| Company approves | PASS | Notice "does not release, hold or guarantee any payment"; "Approved" (08) |

Screenshots: `docs/demo/rc-screenshots/01…08` (reduced size, 480×300). Earlier full rehearsals (change request → new version, PAN "Demo only" page, files, activity) are in DEMO_SCRIPT.md and USABILITY_TEST_REPORT.md.

## 5. Cross-user access, storage and retries (scripted against the local mock, each user's own session)

Identities: Freelancer A (Asha), Freelancer B (Ravi), Company A (Northwind, owns the job Asha was hired on), Company B (Contoso), non-project user (Neha), anonymous.

| Check | Allowed | Refused | Result |
|---|---|---|---|
| CV signed link | Asha 200, Northwind 200 | Contoso 404, Ravi 404, Neha 404, anon 401 | PASS |
| Project file (brief PDF) signed link | Northwind 200, Asha 200 | Contoso 404, Ravi 404, Neha 404, anon 401 | PASS |
| Workroom tasks / messages / deliverables | Asha 200 ×3 | Contoso, Ravi, Neha: 404 ×3 each | PASS |
| Applicant detail (CV, phone) | Northwind 200 | Contoso 404, Ravi 404, Asha (herself) 404 | PASS |
| Asha's portfolio rows read directly | — | Contoso: `[]` | PASS |
| Freelancer sets own role to admin | — | 403 | PASS |
| Apply 3× to the same open job | — | 409 `already_applied` ×3; still 1 application | PASS |
| Hire retry | returns the same project id | — | PASS |
| Same status again | — | 400 | PASS |
| Counts after retries | applications 6, projects 1, status events 14, notifications 22: unchanged | — | PASS |

The mock reimplements the rules; it is not Postgres RLS. Private portfolio **media** is covered by the database Storage-policy tests, not by this mock run (the seed has no media files).

## 6. States and dead ends on the demo path

| Check | Result | Evidence |
|---|---|---|
| Error + retry (backend unreachable) | PASS | Mock stopped → Your Posts shows "Connection problem. Check your connection and try again." + "Try again". Mock offline switch → Company profile shows the same; back online → "Try again" loads the profile |
| Empty state | PASS | Applicants of a job with none: "No applications yet. Nobody has applied yet…" |
| Loading state | PASS (observed) | "Loading job", "Checking your application" shown during loads; not timed |
| Placeholder routes | PASS with note | Only `app/privacy.tsx` uses `PlaceholderScreen`; it is labelled as not built and **not linked** from any screen |
| Empty handlers / `href="#"` | PASS | none found |
| Provider calls posing as live | PASS | No direct external API call from the client; PAN/GST go only through `verify-pan` / `verify-gst` and show "Demo only" or "unavailable"; Plans page "Not enabled"; helper "Guided helper (not AI)" |
| Console errors during the run | Note | Only `ERR_CONNECTION_REFUSED` / `401` entries from the deliberate backend stop and session switches |

## 7. Blocked items and what unblocks them

| Item | Needed from | Unblocks |
|---|---|---|
| Hosted project URL, publishable key and confirmed project ref; `npm run check:supabase` CONFIRMED | Backend owner (P3) | Environment check for web/Android/iOS |
| Review and apply the 26 migrations to a **non-production** project, then run `supabase test db` | Backend owner + team approval | Real RLS/Storage/Auth evidence (QA-001, QA-011) |
| `supabase functions serve` for `verify-pan` / `verify-gst` with a real JWT | Backend owner | Edge Function entry points (QA-002) |
| Device/emulator run (Android, iOS) | Any teammate with a device | Native runtime, file picker, secure storage |
| Outside usability participants | Team | Section 7 of USABILITY_TEST_REPORT.md |
| PAN/GST providers, legal privacy notice and terms, retention decision | Product + legal | Production readiness |
