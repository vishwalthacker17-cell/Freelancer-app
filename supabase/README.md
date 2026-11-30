# Supabase database (migrations, seed, tests)

Implements `docs/DATA_MODEL.md` and `docs/RLS_MATRIX.md`. **Nothing here has been applied to any hosted project.** The backend owner applies migrations only after reviewing this diff (see "Safe workflow").

## Layout

| Path | Purpose |
|---|---|
| `migrations/` | Versioned, additive SQL migrations (Supabase CLI convention `YYYYMMDDHHMMSS_name.sql`) |
| `seed.sql` | **Local development only** fictional data (never run on a shared/hosted project) |
| `tests/database/` | pgTAP tests (`supabase test db`) |
| `tests/harness/` | Local PGlite harness that runs the migrations, seed and tests **without Docker** (validation aid, not a replacement for the real stack) |

`supabase/config.toml` is not committed. The CLI generates it: run `supabase init` once (it does not touch `migrations/`), review it, then commit it.

## Migrations (apply in this order, all additive)

| File | What it does |
|---|---|
| `20261123130000_enums_and_utilities.sql` | Enums; helper triggers; **default-privilege lockdown** (new objects are not granted to `anon`/`authenticated`; functions are not executable by `PUBLIC` by default) |
| `20261123130100_identity_and_verification.sql` | `app_settings`, `profiles` (+ signup trigger: only `freelancer`/`company` accepted), `consent_records`, freelancer/company identity, **PAN/GST verification metadata** (no column can hold a PAN) |
| `20261123130200_taxonomy_and_profile_content.sql` | industries, roles, skills, interests, experience, immutable CV versions, portfolio |
| `20261123130300_jobs_applications_projects.sql` | jobs (+ publish gate/column guards), applications, immutable snapshots, status history, private employer notes, minimal `projects` |
| `20261123130400_notifications_preferences_audit.sql` | notifications, user preferences (no coordinates), append-only audit events |
| `20261123130500_workroom.sql` | tasks, milestones, files, deliverables, immutable versions/reviews, messages, activity (current build slice) |
| `20261123130600_helper_functions.sql` | `SECURITY DEFINER` authorisation helpers used by policies, triggers and Storage |
| `20261123130700_rpc_functions.sql` | transactional RPCs: `apply_to_job`, `open_application`, `update_application_status`, `hire_applicant`, `publish_job`, `close_job`, `set_project_state`, `submit_deliverable`, `review_deliverable` |
| `20261123130800_rls_policies_and_grants.sql` | column-limited grants, per-command RLS policies, `company_public` and `job_feed` views |
| `20261123130900_storage.sql` | buckets `cvs`, `portfolio-private`, `project-files`, `deliverables` (private) and `company-logos` (the only public bucket) + policies |
| `20261123131000_reference_data.sql` | **provisional** industries/roles (PRD industries; roles pending Q-08) |
| `20261124090000_reference_skills.sql` | **provisional** skills catalogue for onboarding (final catalogue pending D-06) |
| `20261206100000_job_matching.sql` | Explainable matching: `compute_job_match` (facts only, internal), `get_job_match`, `list_recommended_jobs` (documented stable order), `job_recommendation_dismissals`, `matching_prefs` (enabled, use saved filters), `dismiss_job_recommendation`, `restore_job_recommendations`, `get_/set_matching_preference`; no score, no identity data |`n| `20261205100000_trust_moderation.sql` | Unified private `reports` (job and user targets, nine categories, one live report per reporter and target, 10 per day), `report_job` (replaced), `report_company`, `report_applicant`, `report_project_party`, `list_my_reports`; moderator functions `list_reports`, `get_report`, `moderator_start_review`, `moderator_add_note`, `moderator_resolve_report` with append-only `report_actions` and audit events; no enforcement; old `job_reports` rows copied, table kept read-only |`n| `20261204100000_notification_centre.sql` | Notification categories and preferences (validated, enforced by an insert trigger), row policy limited to accessible content, `list_my_notifications` / `unread_notification_count` / `mark_notification_read` / `mark_all_notifications_read`, `get_/set_notification_preference`, `process_notification_reminders` (scheduler-only; not scheduled by the migration), new `task_due_soon` type |`n| `20261203100000_project_discussion.sql` | `send_project_message` (retry-safe, notification collapsed), `edit_project_message`, `delete_project_message`, `list_project_messages` (keyset pages, deleted placeholders); `list_project_activity` returns entity references |`n| `20261202100000_deliverable_review.sql` | Deliverable loop: `expected_format`; edits only through `update_deliverable` (reason required) with append-only `deliverable_changes`; link host allow-list and a file-used-once rule in `submit_deliverable`; safe display file-name constraint; `list_project_deliverables` replaced (chronological versions, current/approved markers, reviewer, change events); `get_deliverable_version` |
| `20261201100000_workroom_api.sql` | Workroom API: `get_project_overview`, `update_project_dates`, `list_project_tasks/milestones/files/deliverables/activity`, `list_task_comments`/`add_task_comment`; party names copied into the project snapshot; cross-project reference guards; explicit milestone transitions for every caller; activity and notifications for reassignment, due dates, completion and milestone creation (new `activity_action` values). Tables, RLS and Storage policies are unchanged |
| `20261130100000_application_pipeline.sql` | `list_job_applicants` replaced (evidence-only rows: skills the job asked for, experience, portfolio availability; per-status counts; still newest first, no ranking); `get_application_project` (owning company only); `list_my_jobs` replaced (adds `new_count`). Employer notes keep their existing owner-company-only RLS |
| `20261129100000_apply_save_report.sql` | `saved_jobs` + `save_job`/`unsave_job`/`list_saved_jobs`; `job_reports` + `report_job`; `application_preview` (apply checks and exactly what would be sent); `apply_to_job` replaced (adds `profile_incomplete`, otherwise same rules); `list_my_applications`/`get_my_application` (Job Offers); `get_job_detail` replaced (adds `saved`, `application_id`) |
| `20261128100000_job_discovery.sql` | `search_open_jobs()` (filter, search, count, sort and page open jobs in one SECURITY INVOKER call) and `get_job_detail()`; no location features (no PostGIS column yet) |
| `20261127100000_job_management.sql` | `job_scope_revisions` (append-only); `jobs_guard` replaced (core terms and skills locked once applicants exist, scope changes only through `revise_job_scope`); `job_publish_issues()` (internal); `save_job_draft()`, `get_my_job()`, `list_my_jobs()`, `revise_job_scope()`; `publish_job()` replaced (same contract + verification gate + issue list); notification type `job_scope_changed` |
| `20261126100000_applicant_detail.sql` | snapshot v2 (no authentication e-mail; sectors, redaction flag); `get_applicant_detail()` and `list_job_applicants()` (job owner only, `not_found` for everyone else) |
| `20261125100000_profile_portfolio.sql` | `freelancer_skill_sectors`; portfolio `outcome_confirmed` / `is_redacted`; row caps; owner delete of own `portfolio-private` objects; `reorder_profile_items()`; `public_freelancer_profile()` (the only server-built public profile) |
| `20261124100000_company_onboarding.sql` | `companies.social_links` (https only, max 5), `company_public` rebuilt to include it, verification **reset triggers** (company name / GSTIN change), `my_company()` (own company + private details + verification + `can_publish`), `save_company_details()` (required PRD fields, atomic, GSTIN uniqueness, no change while pending) |

Not implemented in this slice (later migrations): reports/moderation tables, saved jobs, job status history/scope revisions, account data requests, company members, push tokens, PostGIS work-location (needs Q-09), payments (none designed).

## Deviations from `docs/DATA_MODEL.md` (for team review)

1. **Draft jobs may be incomplete.** Most job columns are nullable; a table CHECK (`jobs_complete_when_not_draft`) requires every field for any job that is not a draft. Same guarantee, but the posting wizard can save progress.
2. **No `work_location` (PostGIS) column yet** (Q-09). Near-me is a later, separately approved migration.
3. **`company_private.gstin` is not updatable by users.** Changing it would orphan a verification; use support/Edge Function.
4. **Suspended accounts** (`profiles.account_state = 'suspended'`) cannot act (all role-gated writes/RPCs fail) but can still read their own rows.
5. **`min_freelancer_age` is intentionally unset** (decision D-01). Creating `freelancer_private` fails with "min_freelancer_age is not configured" until an operator sets it, e.g. `insert into public.app_settings(key, value) values ('min_freelancer_age', '18')` (value to be decided by the team). The local seed sets 18 for convenience only.
6. **Production-safe settings:** `environment = "production"` and `allow_demo_verification = false` by default; a trigger refuses to enable demo verification while production.
7. Client inserts do not accept `id` or `state`-type columns (not granted); use `client_request_id` for idempotent job creation. Files/CVs must be registered (metadata row) **before** the upload.
8. Two `SECURITY DEFINER` surfaces to review closely: the helper functions (migration 07) and the RPCs (migration 08).

## Running the tests

Authoritative (requires Docker + Supabase CLI, local stack only):

```powershell
supabase init                # once, generates config.toml
supabase start               # applies migrations + seed.sql to the LOCAL stack
supabase test db             # runs tests/database/*.test.sql with pgTAP
```

Quick local check without Docker (PGlite + small shims; validated here):

```powershell
cd supabase/tests/harness
npm install
npm test            # migrations + tests
npm run test:seed   # same, with seed.sql loaded first
```

Last result in the authoring environment (PGlite harness): 48 + 1175 assertions passed with and without the seed (after migration 25); five deliberate weakenings (open applications policy, writable role, public CV storage policy, direct application insert grant, writable verification state) were each caught. The tests were **not** executed with real pgTAP or a real Supabase stack (neither Docker nor the CLI was available), so run `supabase test db` locally before applying anything.

## Edge Function: verify-pan

`functions/verify-pan/index.ts` (Deno entry, **never executed here**) wraps the tested core in `functions/_shared/`. See `docs/PAN_VERIFICATION.md`. Core tests: `npm run test:pan` (root, in-memory) and `npm run test:pan` in `tests/harness` (real schema). Secrets are server-side only; do not deploy without the backend owner's approval.

## Edge Function: verify-gst

`functions/verify-gst/index.ts` (Deno entry, **never executed here**) wraps the tested core in `functions/_shared/verify-gst-core.ts` and `gstin.ts`. See `docs/GST_VERIFICATION.md`. Secret: `GST_VERIFIER = sandbox | provider | unset`. No provider adapter exists (`createGstProviderVerifier()` returns null). Core tests: `npm run test:gst` (root) and `npm run test:gst` in `tests/harness`. Do not deploy without the backend owner's approval.

## Safe workflow (do not skip)

1. Review every migration diff (the backend owner approves; one migration author at a time).
2. Run `supabase test db` against a local stack; all tests must pass.
3. Confirm in the Dashboard that the target project is the intended one and that it has no conflicting tables/buckets (Q-01). Export/back up first.
4. Only then, with the backend owner's explicit approval of the exact command: `supabase link` + `supabase db push` (dry run first with `--dry-run`).
5. **Never** run `supabase db reset` against the shared project, never run `seed.sql` there, and never edit schema in the Dashboard (use new migrations).
6. After applying, set `min_freelancer_age` (once decided), confirm `environment`/`allow_demo_verification`, and re-run the manual checks in `docs/SECURITY_TESTS.md`.
