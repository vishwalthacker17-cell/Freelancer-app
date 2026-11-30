# Release checklist (hackathon release candidate)

Scope: the **demo build** shown at the hackathon. This is not a production release checklist; production needs the items in [KNOWN_LIMITATIONS.md](KNOWN_LIMITATIONS.md) first.

Owners (CLAUDE.md §10): **P1** product lead, shell and design tokens · **P2** freelancer experience · **P3** company, backend, security and migrations. Each line names who signs it off.

## 1. Environment checks (owner: P1, the person presenting)

- [ ] Node.js LTS installed; `npm install` has been run **with internet** before the event (P1).
- [ ] `.env.local` exists and points at the local mock, nothing else (P1):
  ```dotenv
  EXPO_PUBLIC_SUPABASE_URL=http://127.0.0.1:54329
  EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY=sb_publishable_LOCALMOCK
  ```
  `.env.local` is git-ignored. It must not contain a hosted project URL, a service-role/secret key, a database password, or any provider/AI/payment key (P3 confirms).
- [ ] Ports 54329 (mock) and 8081 (web) are free (P1).
- [ ] Browser: one normal window and one private window; pop-ups allowed for `localhost:8081` (the CV and file downloads open a new tab) (P1).
- [ ] Laptop: notifications muted, screen sharing tested, zoom at 100 %, a second copy of [DEMO_SCRIPT.md](DEMO_SCRIPT.md) on paper or a phone (P1).

## 2. Seed / reset procedure

### Demo (local mock, what is presented) — owner P1

```powershell
npm run mock
```
Leave that terminal open (the mock keeps all data in memory; closing it loses everything). In a second terminal:
```powershell
npm run demo:seed
```
It prints `"ok": true`, the account list and the project id. Then:
```powershell
npm run web
```
Open `http://localhost:8081`. **To reset at any time** (also between rehearsals): run `npm run demo:seed` again. It wipes the mock and rebuilds the same demo data in about a second, using the app's own RPCs (apply, open, shortlist, reject, hire, activate, tasks, milestone, brief upload, deliverable versions, review, messages). It refuses any URL that is not `localhost`/`127.0.0.1`.

The live sign-up from step 2 of the demo (`demotrading.demo@example.test`) does not survive a reset; that is intended.

### Local Supabase stack (optional, developers only) — owner P3

`supabase/seed.sql` contains the same fictional people, companies, jobs (six industries), applicant statuses and hired project, built through the real RPCs. It is for a **local** Supabase stack only:

```powershell
supabase start
```
```powershell
supabase db reset
```
(`db reset` runs the migrations and then `seed.sql` on the **local** database.) The seeded users have **no password**: set one in local Studio (Authentication → Users) before signing in. CV and brief files are metadata only on this path (no file bytes), so "Open submitted CV" shows a friendly error.

**Never** run `supabase db reset`, `supabase db push`, `seed.sql` or any migration against the shared hosted project (org `freelancer-app-team`, project `free`) without the backend owner's explicit approval of the exact operation and a recovery plan (CLAUDE.md §9). The hackathon demo does not need the hosted project at all.

Validate the seed without Docker (owner P3):
```powershell
Push-Location supabase/tests/harness; npm run test:seed; Pop-Location
```

## 3. Test accounts

Password for every account: `DemoPass#2026` (local mock only; seeded by `npm run demo:seed`). All names, emails (`example.test` is a reserved test domain), phones (`+9100000001xx`), GSTINs (state code `99`, which no real state uses) and PANs (`DEMP…`) are synthetic.

| Role | Email | Purpose |
|---|---|---|
| Freelancer A | `asha.demo@example.test` | main freelancer (complete profile, 2 portfolio items, synthetic CV, PAN demo) |
| Freelancer B | `ravi.demo@example.test` | permission tests; shortlisted applicant |
| Company A | `northwind.demo@example.test` | demo-verified company with 6 open jobs, applicants and a hired project |
| Company B | `contoso.demo@example.test` | unverified company with a draft; permission tests |
| Applicants | `neha.demo@`, `arjun.demo@`, `kavya.demo@example.test` | rejected / viewed / applied |

Synthetic verification fixtures shown on screen: GSTIN `99DEMOA0001D1Z4` (with company name "Demo Trading Co") → Demo verified; `99DEMOB0002D1Z2` not found; `99DEMOC0003D1Z0` pending; `99DEMOD0004D1ZY` needs support; `99DEMOE0005D1ZW` inactive. PAN `DEMPA0001D` demo verified; `DEMPB0002F` failed; `DEMPC0003G` pending; `DEMPD0004H` needs support.

No reviews, ratings, payment records, applicant counts or match scores are seeded.

## 4. Automated checks before the event (owner: P3, P2 for test:lib)

```powershell
npm run typecheck
npm run lint
npm run test:lib
npm run test:pan
npm run test:gst
Push-Location supabase/tests/harness; npm test; npm run test:seed; npm run test:pan; npm run test:gst; Pop-Location
npm run build:web
```
All must pass. Results of the last run are in the Prompt 30 report and the table at the end of this file.

## 5. Manual rehearsal (owner: P1 presents, P2 and P3 watch their parts)

- [ ] The full [DEMO_SCRIPT.md](DEMO_SCRIPT.md) path, timed, with the exact accounts, after a fresh `npm run demo:seed`.
- [ ] Permission spot checks (done 2026-11-25 against the seeded mock with a script using each user's own session):

| Check | Expected | Result |
|---|---|---|
| Company A (job owner) asks for Asha's CV link after she applied | allowed | 200 |
| Company B asks for Asha's CV link | refused | 404 |
| Freelancer B asks for Asha's CV link | refused | 404 |
| Signed-out request for the CV link | refused | 401 |
| Freelancer B lists tasks of Asha's project | refused | 404 not found |
| Company B lists tasks of Asha's project | refused | 404 not found |
| Company B lists applications | none of other companies' | `[]` |
| Company B reads the `jobs` table directly | refused | 403 |

The authoritative RLS/Storage tests are the database suite (`supabase/tests`, run by the harness) and [SECURITY_TESTS.md](SECURITY_TESTS.md).

## 6. Known limitations to state if asked

See [KNOWN_LIMITATIONS.md](KNOWN_LIMITATIONS.md). The three to say out loud: no payments/escrow, no contracted PAN/GST provider (demo adapter only), no live AI.

## 7. After the demo (owner: P1)

- Stop `npm run web` and `npm run mock` (Ctrl+C). The mock's data disappears with it.
- Nothing to clean up in any hosted project: none was used.
- Do not commit `.env.local`.

## 8. Release-candidate sections (Prompt 33)

### 8.1 Environment per platform (owner: P3)

| Platform | Config source | Status today |
|---|---|---|
| Desktop web | `EXPO_PUBLIC_SUPABASE_URL` + `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY` in `.env.local`, inlined at build time | Demo uses the **local mock** values only |
| Android / iOS | Same two variables, inlined at bundle time (no per-platform config, no `eas.json`) | Bundles build; never run on a device; never pointed at a hosted project |

- [ ] The backend owner confirms the hosted project reference in the Dashboard and sets `SUPABASE_EXPECTED_PROJECT_REF`; `npm run check:supabase` reports **CONFIRMED** (today: BLOCKED, no values).
- [ ] One `.env.local` per environment (demo/staging vs production) on the machine that builds it; never shared in chat, issues or Git.
- [x] Key classes: only the URL and the **publishable** key are in the app (the app refuses to start with a secret/service-role key). Service-role, database password, PAN/GST provider credentials (`PAN_VERIFIER`, `GST_VERIFIER` + provider secrets), AI and payment keys are server-side only (Edge Function secrets). Verified by code scan and bundle scan.
- [x] `.env` / `.env.*` ignored; only `.env.example` (placeholders) tracked; no secret in Git history (scan in FINAL_TEST_RESULTS §3). If a key ever leaks: the owner **rotates** it; deleting it from a file is not enough.
- [x] Demo data is separated: synthetic only, lives in the local mock or a local stack; `env` is recorded on analytics events; demo verification can never be enabled while `app_settings.environment = 'production'` (database guard).

### 8.2 Migrations (owner: P3, one person at a time)

- [x] 26 reviewed, versioned SQL files in `supabase/migrations/`; all pass on PGlite (FINAL_TEST_RESULTS §2).
- [ ] **Not applied to any hosted project.** Before applying: team review of the diff, a recovery plan (point-in-time backup or a fresh non-production project), apply to **staging first**, run `supabase test db`, then decide on production.
- Never: `supabase db reset`, `db push` or dashboard schema edits against the shared project without explicit approval of the exact operation. Never delete or recreate the hosted project.

### 8.3 Auth (owner: P3)

- [ ] Email confirmation on/off decided; redirect allow-list: web origin + `freelancerapp://**`; password policy ≥ the app's (8+ with a letter and a number); custom SMTP before real users; rate limits reviewed.
- [ ] `app_settings.min_freelancer_age` set (decision D-01 open; the demo uses 18).
- [x] Roles come only from the sign-up trigger; admin is never obtainable from the client (database tests).

### 8.4 Storage (owner: P3)

- [x] Private buckets for CVs, portfolio media, project files and deliverables; register-before-upload; 60-second signed links; server-validated type and size (database Storage-policy tests; mock cross-user run).
- [ ] Re-run the Storage tests against the real Storage API on staging (QA-011).

### 8.5 Security (owner: P3)

- [x] RLS on every table; cross-user denial for two freelancers, two companies, a non-project user, anon and a moderator (database suite + mock run).
- [x] No duplicate application, hire, project, status event or notification from retries.
- [ ] Restrict Edge Function CORS from `*` to the app origin (QA-003) and add CSP/security headers at the host (QA-004) **before any shared deployment**.
- [ ] Serve and test `verify-pan` / `verify-gst` under Deno with a real JWT (QA-002).

### 8.6 Rollback

- **Demo (mock):** `npm run demo:seed` restores the clean demo data in about a second; restarting `npm run mock` clears everything (then re-seed).
- **App code:** check out the recorded release-candidate commit (8.7) and restart `npm run web`; a later change is never demoed unless re-frozen.
- **Hosted database (when it exists):** migrations are additive; roll back by restoring the pre-migration backup / point-in-time recovery agreed in 8.2. Do not hand-edit tables during the event.
- **Analytics:** `update public.app_settings set value = 'false' where key = 'analytics_enabled';` stops all event writes immediately without affecting the product.

### 8.7 Freeze (owner: P1, approved by P2 and P3)

- [ ] Commit the release candidate on a feature branch and open a PR for review (never commit to or force-push `main`). **Today nothing is committed**: all work since `5f0b355` is in the working tree.
- [ ] Record the frozen commit hash in FINAL_TEST_RESULTS.md ("Demo commit") and here: `________`.
- [ ] After the freeze, no unreviewed merges. Any change means a new RC hash and a re-run of §4 and §5.
- [ ] Rehearse from a clean launch with the exact accounts (done 2026-11-25 on the working tree; repeat on the frozen commit).
- [ ] Fallback media: `docs/demo/rc-screenshots/01…08` exist (small); if the event allows, record a full-resolution screen video of the rehearsal.

### 8.8 Blockers before production (not before the demo)

PAN and GST providers (contract, credentials, retention terms); legal privacy notice and terms; retention periods (Q-15); minimum age (D-01); hosted project confirmed and migrations applied through review; Edge Functions executed; CORS and security headers; device testing; outside usability participants; payments only with a licensed provider and legal review. **This build is not production-ready.**

## 9. Platforms, demo URLs and build ids (Prompt 34)

Details: [PLATFORM_SUPPORT_MATRIX.md](PLATFORM_SUPPORT_MATRIX.md), [WEB_DEPLOYMENT.md](WEB_DEPLOYMENT.md), [MOBILE_BUILD.md](MOBILE_BUILD.md).

| Target | Build | Where it runs | Id / URL | Evidence |
|---|---|---|---|---|
| Desktop web (Windows) | `npx expo export --platform web` → `dist/` | Local only: `npm run web` (`http://localhost:8081`), or `dist` served by a static server | **No public URL**: no approved host | Production build tested: deep links, refresh, back/forward, protected routes, sign-in and reset redirects, downloads, readable fallback; desktop and 375 px phone layouts |
| Desktop web (macOS) | same build | — | — | **Not tested** (no Mac) |
| Android | JS bundle only | — | **No build id**: no EAS project or package name | Bundle compiles; no APK |
| iOS | JS bundle only | — | **No build id**: no Apple account or EAS project | Bundle compiles; no IPA |

**Demo plan:** the live demo uses desktop web on the presenter's Windows laptop, local mock backend (DEMO_SCRIPT.md), with a second browser window. Phone-size layout can be shown with the browser's device mode. Do **not** present Android/iOS apps or a public URL; none exists.

Before a public demo URL or app build can be listed here, the team must approve: the host and account (WEB_DEPLOYMENT §5); the Android package / iOS bundle identifier and an EAS project (MOBILE_BUILD §3); an Apple Developer account for iOS; a confirmed hosted Supabase project with reviewed migrations (§8.1–8.2).

## Last run

| Check | Result (2026-11-25, Prompt 33) |
|---|---|
| Static, unit, database/RLS, builds, secret scans | PASS (FINAL_TEST_RESULTS §2–3) |
| Full journey from a clean launch | PASS (§4) |
| Cross-user, storage, retries | PASS 35/35 (§5) |
| Error/retry, empty states, dead ends | PASS (§6) |
| Hosted project, devices, outside participants | BLOCKED (§7) |
| Production web build served locally (Prompt 34) | PASS (§9) |
| Public web deployment, Android/iOS builds | BLOCKED: no approved host, EAS project, identifiers or Apple account (§9) |
