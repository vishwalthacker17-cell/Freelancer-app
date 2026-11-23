# Repository Audit

Read-only audit. Sources: `CLAUDE.md`, `docs/FREELANCER_MARKETPLACE_MASTER_BUILD_DOCUMENT.docx` (v6.0; extracted this session with Python stdlib `zipfile`, since `python-docx` is not installed), and the actual working tree.

**Headline: the repository is effectively empty.** No app, no backend config, no commits. Nothing was installed, edited, staged or committed during this audit.

## 0. Git state
| Item | Finding |
|---|---|
| Branch | `main` (unborn: `.git/refs/heads` is empty, no `packed-refs`) |
| Commits | None |
| Remote | `origin` is configured (GitHub HTTPS, fetch `+refs/heads/*`); contents of the remote were **not** checked (no `git` on PATH, no network action taken) |
| Working tree | Untracked only: `CLAUDE.md` and `docs/FREELANCER_MARKETPLACE_MASTER_BUILD_DOCUMENT.docx`, both added in the previous task |
| Tooling on PATH | `python` 3.11 only. **`git`, `node`, `npm`, `npx` and the `supabase` CLI were not found** in this shell (they may exist elsewhere, e.g. GitHub Desktop's bundled git) |

Note: the remote may already have commits/branches (e.g. a teammate's scaffold). Because this local clone has no commits, the team must **Fetch origin in GitHub Desktop** before any scaffold work, and the audit should be re-run if the remote has content.

## 1. Current stack and versions
None present. No `package.json`, lockfile, `app.json`/`app.config.*`, `tsconfig.json`, `babel`/`metro`/`eas` config.

## 2. Existing routes/features
None. No `app/` or `src/` directory. Nothing is working, and nothing is "present but unverified".

## 3. Supabase connection status: **unknown (not connected from this repo)**
- No `supabase/` directory, `config.toml`, migrations, seeds, generated types, client module or `.env*` files exist.
- The org `freelancer-app-team`, project `free`, region `ap-southeast-2` come only from the blueprint's screenshot description; nothing in the repo links to them.
- No command touching the hosted project was run; no credentials were read.

**Backend owner must confirm in the Dashboard:** that the invitation was accepted and the project is the intended team backend; the project reference/ID and URL; region; existing tables, Auth providers/email-confirmation settings, Storage buckets and extensions (PostGIS); that no schema already exists that would conflict; plan/pause status (Free projects pause after ~7 days of inactivity); and who holds server-side secrets.

## 4. Existing schema / migrations / conflicts
None in the repo. Unknown for the hosted project until the owner inspects it. Risk: if the hosted project already has hand-made tables, the first migration must reconcile with them (see Prompt 5/6) rather than overwrite.

## 5. Run / test / lint / build commands
None defined. No scripts, test runner, ESLint/Prettier config, typecheck or CI (`.github/` absent).

## 6. Missing pieces required by the blueprint
Everything, in practice:
- App scaffold: Expo + React Native + TypeScript + Expo Router (+ RN Web), route groups for auth / freelancer / company / admin, role-aware shell.
- `.gitignore` (absent: `.env`, `node_modules`, build output, signing files are currently **not** ignored), `.env.example`, `README.md`.
- Supabase: client module, `supabase/migrations/`, RLS/Storage policies, seeds, generated types, Edge Functions (PAN/GST adapters, AI).
- Docs the prompt book expects later: `IMPLEMENTATION_MAP.md`, `ARCHITECTURE.md`, `ROUTES_AND_COMPONENTS.md`, `DATA_MODEL.md`, `RLS_MATRIX.md`, etc.
- Tooling: lint, format, typecheck, unit/RLS/E2E tests, CI.
- Teammate-facing: confirmed taxonomy, app name, minimum age and provider decisions (open per blueprint §13).

## 7. Risks and setup problems
1. **Missing `.gitignore`** before any dev work: highest-priority safety item (secrets/`node_modules` could be committed). Create it in the first scaffold commit, before `.env` exists.
2. **Unknown remote contents.** Scaffolding locally on an unborn `main` could diverge from a teammate's existing work. Fetch first.
3. **Dev tooling not on this shell's PATH** (`git`, `node`, `npm`, `supabase`). Confirm Node LTS, a package manager and Supabase CLI are installed on each teammate's machine; Docker is needed for local Supabase.
4. **Repo is inside OneDrive** (`OneDrive\Documents\GitHub`). OneDrive sync can corrupt `.git` and thrash on `node_modules`/Metro caches. Recommend moving clones outside OneDrive (or excluding the folder from sync) before installing dependencies.
5. **Unbranched `main`:** CLAUDE.md forbids editing `main`; the first commit still needs a deliberate path (see §8 step 1).
6. Hosted Supabase is Free tier (pause risk, no managed backups) and shared; ad hoc dashboard edits would conflict with migrations.
7. Blueprint ambiguities still open (age, PAN/GST providers, taxonomy, near-me, name): none are blockers for the scaffold.
8. No packages exist, so no outdated-package findings; versions should be chosen from the current Expo SDK at scaffold time.

## 8. Recommended smallest safe implementation sequence
1. **Baseline (Person 1):** Fetch origin; if the remote is empty, create the initial `main` commit containing only `CLAUDE.md`, `docs/` and a `.gitignore`/`.env.example`/`README` stub (human-reviewed, via GitHub Desktop), then branch `feat/cross-platform-foundation`. This is a team decision since CLAUDE.md says never edit `main` directly.
2. Confirm Node/package manager/Supabase CLI versions; move clones out of OneDrive.
3. Prompt 2: `IMPLEMENTATION_MAP.md` (docs only).
4. Prompt 3: architecture and routes docs.
5. **Next scaffold task (Prompt 4, not done here):** create the Expo TypeScript + Expo Router universal app with the freelancer/company/workroom route skeleton, neutral primitives, scripts (`start`, `web`, `typecheck`, `lint`, `test`), verified on phone and desktop-web viewports. No tables, no PAN/GST, no hosted Supabase changes.
6. In parallel, backend owner does the Dashboard confirmation in §3, then Prompts 5–6 (schema on paper, then reviewed local migrations) before Prompt 7 connects the client.

## 9. Proposed ownership boundaries (per blueprint §11)
| Person | Owns | Shared-file rule |
|---|---|---|
| 1: Product lead / integrator | App shell, navigation, route groups, theme/design tokens, shared primitives, PR review, E2E, demo | Sole owner of `app/_layout`, theme, shared components, `package.json`/config |
| 2: Freelancer experience | Freelancer onboarding, profile, portfolio, feed/filters, job detail, apply, Job Offers tracker | Edits only `features/freelancer/*` and freelancer route group |
| 3: Company + backend/security | `supabase/` migrations, RLS, Storage, PAN/GST adapters, company onboarding, jobs, applicant review, workroom integration | Sole migration owner; one migration author at a time |

Merge shared contracts (types, routes, tokens, schema) first, then parallelise feature work on separate branches.

## Next step
Stop here. Next task: resolve §8 step 1 (fetch origin, baseline commit, `.gitignore`), then proceed to Prompt 2.
