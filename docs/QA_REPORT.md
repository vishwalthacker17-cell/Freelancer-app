# QA report

Date: 2026-11-24. Branch `feat/app-shell`, uncommitted working tree. Reviewer: QA pass by Claude (Sonnet 5.5). Scope: the P0 loop plus workroom, notifications, moderation, matching, guided helper and the Plans placeholder. No visual review. No unrelated features added.

## 0. Read this first

- **No Blocker or Critical defect was found, so no P0 fix was made.** Nothing was changed in the product code in this pass.
- **Everything below ran against local stand-ins, not a hosted Supabase project:** an in-memory PGlite database built from `supabase/migrations/*.sql` (the "harness") and a small mock backend (`scripts/dev/mock-supabase.mjs`) driven through the in-app browser. The mock is not Supabase. Nothing here proves behaviour on the real project, the real Storage API, the Edge Functions under Deno, or real devices (QA-001, QA-002, QA-012).
- Evidence key: **[H]** database harness; **[N]** Node tests (`npm run test:lib/pan/gst`); **[B]** browser, this pass, against the mock; **[B-prev]** browser run during the feature's own prompt, not repeated now; **[C]** catalog audit run in this pass (read-only, in memory); **[S]** source reading/search; **[X]** not run.
- Issue IDs refer to section 4.

## 1. Automated results (this pass)

| Check | Result |
|---|---|
| `npm run typecheck` | Clean |
| `npm run lint` (`expo lint`) | Clean. (`eslint .` run directly flags dev tooling only, see QA-009) |
| `npm run test:lib` | 140 passed |
| `npm run test:pan` / `test:gst` (pure cores) | 21 / 23 passed |
| Harness `npm test` | 48 + 1175 assertions passed, 0 failed |
| Harness `npm run test:seed` (with seed data) | 48 + 1175 passed |
| Harness `test:pan` / `test:gst` (flow + "no PAN/GSTIN in any table or log line") | 9 / 13 passed |
| `expo export` web, android, ios | All three bundled and exported |
| Real Supabase / Deno Edge Function run / device run | **Not run** (QA-001, QA-002, QA-012) |

## 2. End-to-end functional cases

### Freelancer

| # | Case | Result | Evidence | Issue |
|---|---|---|---|---|
| F1 | Sign up / log in | Pass (login). Sign-up and role forging covered by DB | [B] logged in as several seeded users; [H] MT-01, MT-02 | |
| F2 | Onboarding, PAN state, profile | Not re-run in UI. State logic and "no raw PAN anywhere" pass | [H] 002 s.2 and PAN flow (9 checks); [N] 21; [B-prev] | QA-010 |
| F3 | Skills, experience, CV, portfolio | Not re-run in UI. Storage rules pass in the harness shim | [H] MT-90 to MT-99; [B-prev] | QA-010, QA-011 |
| F4 | Browse and filter (industry, role, pay, location, remote, type, level, date, sort) | Not re-run in UI. Filter model and server search pass. Guided helper applied "design" filter and returned 3 jobs | [N] filters; [H] 002 s.14; [B] helper preview then apply | QA-010 |
| F5 | Save a job | Not re-run in UI | [H] 002 s.15 | QA-010 |
| F6 | Open job, apply once | Pass. Review screen lists exactly what the company receives and does not receive; one application created | [B] apply on an open job; [H] MT-40 | QA-006 |
| F6b | Apply to an expired job | Pass: "Not found", no application | [B]; [H] MT-42 | |
| F6c | Apply in production mode with only a demo-verified PAN | Blocked: "Complete your PAN verification step" (policy D-04). With no provider configured, nobody can apply in production | [B] (production mode), then development mode applied | QA-013 |
| F7 | Application appears as Applied | Pass | [B] Job Offers shows "Applied" | |
| F8 | Viewed / Shortlisted / Rejected / Hired updates reach the freelancer | Pass for Viewed, Shortlisted, Hired (3 in-app notifications to the right person only). Rejected not exercised in UI | [B] notifications list; [H] MT-110, MT-51 | QA-005 |
| F9 | Open the hired project's workroom | Pass: overview, "Project created from hired application", agreed terms stated as not escrow | [B] | |
| F10 | Tasks, milestones, files; upload deliverable; revision request; new version | Not re-run in UI | [H] MT-70 to MT-80, MT-74 to MT-77; [B-prev] | QA-010 |
| F11 | Approval and completion history | Not re-run in UI | [H] MT-77, MT-84 | QA-010 |

### Company

| # | Case | Result | Evidence | Issue |
|---|---|---|---|---|
| C1 | Sign up / log in | Pass (login) | [B] | |
| C2 | Company profile and GST state | Pass: "Not submitted", GSTIN shown only as "ending A1Z5", clear "cannot publish yet" message | [B] | |
| C3 | Publish while unverified is blocked in production | Blocked in the database. Not driven through the post wizard in the UI | [H] MT-22, MT-23 | QA-010 |
| C4 | Publish once eligible | Database pass. Not driven in UI | [H] MT-20 | QA-010 |
| C5 | View applications, applicant profile, portfolio, CV | Pass: list is "not ranked", detail shows evidence neutrally, CV and phone shown because the freelancer applied, account email not shown | [B]; [H] MT-46, MT-48 | |
| C6 | Change status, freelancer notified | Pass: Applied to Viewed (automatic on open), Shortlist, Hire; history recorded; notification only to the applicant | [B] | |
| C7 | Hire creates exactly one workroom | Pass: three rapid confirm presses created 1 project, 1 hired application, `hires_count` 1 | [B]; [H] MT-60 to MT-62 | |
| C8 | Assign task/milestone, share a file, review deliverable versions | Not re-run in UI | [H] MT-70 to MT-77 | QA-010 |
| C9 | Approve a deliverable, complete the project | Not re-run in UI. Completed projects are read-only in the database | [H] MT-77, MT-84 | QA-010 |

## 3. Cross-role, edge, privacy and quality cases

| Case | Result | Evidence | Issue |
|---|---|---|---|
| Two freelancers cannot read each other's private data | Pass | [H] MT-04, MT-48, MT-93; [C] no anon/PUBLIC grants, RLS on every table | |
| Two companies cannot read each other's jobs/applications/projects | Pass | [H] MT-24, MT-25, MT-47, MT-66 | |
| Company cannot read CV/contact before the freelancer applies | Pass | [H] MT-48, MT-96 | |
| Freelancer cannot change application status or company verification | Pass: no write grant on `applications`, verification tables or `profiles.role` | [H] MT-05, MT-06, MT-45; [C] section C, D | |
| Duplicate application / hire / project blocked | Pass | [H] MT-41, MT-61, MT-62; [C] unique `(job_id, freelancer_id)` and `projects.application_id`; [B] triple-press | QA-006 |
| Closed / expired / filled jobs reject applications | Pass | [H] MT-42; [B] expired | |
| Non-project users cannot reach messages/files/deliverables | Pass in the database and storage shim. Browser check of a second freelancer was **inconclusive** (the seeded second user has unfinished onboarding and is redirected) | [H] MT-66, MT-83, MT-101 | QA-010 |
| Non-admin cannot read moderation reports | Pass: freelancer sent to Home from `/admin/reports` and from `/company/home`; unknown project id shows "Not found" | [B]; [H] MT-274, MT-115 | |
| Notification recipients correct | Pass: only the hired applicant was notified; other applicants received nothing | [B] mock dump; [H] MT-110, MT-111 | |
| Privacy: logs, telemetry, error reporting | Pass. No analytics/crash/telemetry library in `package.json`. The only `console` calls are a dev-only code-and-scope warning and Edge Function event codes (no request data) | [S] | |
| Raw PAN persisted | Not persisted: no PAN column, none in any table, `auth` metadata or function log line after a verification run | [H] PAN flow 9 checks; [C] section O finds only `company_private.gstin` | See SECURITY_REVIEW |
| Privacy copy matches what is stored | Pass on review: no "we do not store" claim; PAN copy is the provisional blueprint wording and says the provider may retain it | [S] | |
| Provider/AI/payment keys server-side | Pass: client reads only the project URL and publishable key; a secret key in the client config stops the app; no AI or payment code or keys exist | [S], [N] | |
| Tables and buckets least privilege | Pass with notes in SECURITY_REVIEW (public `company-logos` bucket by design) | [C] sections A to P | |
| Loading, empty, error, retry, offline | Pass for the offline case: "Connection problem" with Try again, which recovered when the backend returned. Others per earlier feature checks | [B]; [B-prev] | |
| Form validation and keyboard handling | Validation passes (unit tests, apply/filter forms). Keyboard and screen-reader behaviour **not tested** | [N] | QA-012 |
| Pagination and slow network | Pagination logic tested in unit/DB tests. **Slow-network behaviour not tested** | [N], [H] | QA-012 |
| No duplicate requests causing duplicate state | Pass server-side (see duplicates above). UI guard has a small gap | [B] | QA-006 |
| Platform builds | Web, Android and iOS bundles export. **Not run on a device or emulator** | section 1 | QA-012 |

## 4. Prioritised bug list

No Blocker. No Critical.

### Major

| ID | Finding | Why it matters | Suggested action |
|---|---|---|---|
| QA-001 | Nothing was verified on a real Supabase project: all server evidence is PGlite + a mock | Real RLS, Storage API, auth and function behaviour can differ | Run the same migrations and the SQL tests with `supabase test db` on a local stack, then a dev project (owner approval required) |
| QA-002 | Edge Functions `verify-pan` and `verify-gst` were never run under Deno; only their cores are tested | Entry-point wiring, headers and secrets handling are unexercised | `supabase functions serve` locally and test with a real JWT |
| QA-003 | Edge Functions send `access-control-allow-origin: *` (a code comment already says to restrict it) | Any website can call them with a user's token if it can get one | Set the allowed origin from configuration before any shared deployment |
| QA-004 | No Content-Security-Policy or other security headers exist in the repository, and on web the Supabase session lives in browser storage | A script injection would expose the session; headers must be set by the host | Add CSP and security headers in the hosting config; decide the host |
| QA-010 | Many UI flows were not re-run in this pass (sign-up, onboarding, PAN, CV, portfolio, filters, save, deliverable loop, publish wizard) and there is no automated UI end-to-end suite | Regressions in screens would not be caught automatically | Add a Playwright or Maestro suite for the two role journeys |
| QA-011 | Storage rules were tested against the harness's Storage shim, not the real Storage API | Policy semantics can differ | Re-run MT-90 to MT-104 against a local stack |
| QA-012 | Not tested: Android/iOS runtime, keyboard-only and screen-reader use, slow or flaky networks, reduced motion | Required by the project rules; could hide usability and accessibility defects | Device and accessibility pass |
| QA-013 | With no PAN provider configured, production freelancers cannot apply (decision D-04 makes PAN required to apply) | Correct by policy, but a launch blocker until a provider exists or the team changes D-04 | Team decision |

### Minor

| ID | Finding | Suggested action |
|---|---|---|
| QA-005 | Hiring records the system reason "Hired", and Job Offers shows it as "Message from the company: Hired" | Show company-written reasons only, or word it as a status note |
| QA-006 | Pressing "Yes, send my application" several times within one render tick sends several requests. The server keeps exactly one application, but the screen can then show "You have already applied" instead of the success state | Guard with a ref as well as state |
| QA-007 | Downloads use `Linking.openURL`, which on web replaces the app tab with the file | Open signed links in a new tab on web |
| QA-008 | Synthetic demo PAN values are imported into the client bundle (shown only in sandbox mode) | Serve demo values from the function or gate them out of production builds |
| QA-009 | `eslint .` run directly (outside `expo lint`) reports `Buffer` in the dev mock, `npm:` imports in the Edge Functions, and duplicate imports in `check-lib.ts` | Add an ESLint override for `scripts/dev` and `supabase/functions` |

## 5. Checks that could not be completed, and why

- Everything on a real Supabase project, real Storage, real auth emails, real PAN/GST providers: no project access or approval; no providers selected.
- Edge Functions under Deno: no Deno or Supabase CLI in this environment.
- Android/iOS device or emulator, screen readers, slow-network profiles: not available in this session.
- UI re-runs listed as "Not re-run in UI" above: time; they are covered by the harness and by the browser checks done when each feature was built.
- Browser cross-user check with a second freelancer: the seeded second user has unfinished onboarding.
- "Rejected" status delivered to a freelancer in the UI: not exercised in this pass (covered by MT-51).
- Real-world load, abuse and rate limiting: not tested; no rate limits exist yet outside the AI plan.

## 6. Cleanup

Mock backend stopped, preview server stopped, `.env.local` deleted, browser viewport reset. `dist/` (web export, git-ignored) was created by the build check. Nothing committed.
