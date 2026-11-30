# RLS and Storage Matrix (design only)

Status: **proposal for team approval. No policy, grant, function or bucket has been created.** Companion to `docs/DATA_MODEL.md` (tables, columns, flows) and BP §5.8 (permission matrix). Test IDs refer to `docs/IMPLEMENTATION_MAP.md` §E (e.g. `AT-S01`).

## 1. Principles
1. **Deny by default.** `REVOKE ALL` on every table/sequence/function from `anon` and `authenticated`, then grant the minimum. RLS enabled (and `FORCE ROW LEVEL SECURITY` where owners could otherwise bypass) on every table in `public`. A policy does not remove an over-broad grant, so grants are reviewed alongside policies.
2. **Separate policies per command** (`SELECT`, `INSERT`, `UPDATE`, `DELETE`); no `FOR ALL`.
3. **Column-level grants** for owner-edited tables so immutable/privileged columns (`role`, `owner_id`, `company_id`, `state`, verification fields) are not writable.
4. **RPC-only writes** for state machines and privileged data: no table grant for `INSERT/UPDATE/DELETE`; the function (`SECURITY DEFINER`, `set search_path = ''`, `REVOKE EXECUTE FROM PUBLIC, anon`) re-validates caller, ownership, current state and input.
5. **Identity = `auth.uid()`**; role/ownership come from database rows (`profiles.role`, `companies.owner_id`, `projects`), never from request payloads, `user_metadata`, or client state.
6. **Append-only** tables: no UPDATE/DELETE grant, immutability trigger (binds the service role too), `REVOKE TRUNCATE`.
7. **Views are `security_invoker = true`** and expose only safe columns; RPC/DEFINER functions and views are reviewed as separate attack surfaces.
8. **Service role** is used only inside Edge Functions/ops and never in the client; its writes still pass triggers/CHECKs.

## 2. Helper functions (stable, `SECURITY DEFINER`, pinned search_path, no recursion into RLS)
| Function | Returns true when |
|---|---|
| `auth_role()` | role of `auth.uid()` from `profiles` (null if none/suspended) |
| `is_admin()` | `auth_role() = 'admin'` and account active |
| `owns_company(cid)` | `companies.id = cid and owner_id = auth.uid()` (extend to `company_members` in P2) |
| `owns_job(jid)` | job's company is owned by the caller |
| `applied_to_company(fid, cid)` | an application by freelancer `fid` exists to a job of company `cid` |
| `can_read_application(aid)` | caller is the applicant, or owns the job's company |
| `is_project_participant(pid)` | caller is `projects.freelancer_id` or owns `projects.company_id` |
| `is_project_company(pid)` | caller owns the project's company (review/approve rights) |
| `company_can_publish(cid)` | verification gate in DATA_MODEL §5 |

## 3. Table matrix
Notation: **S** select, **I** insert, **U** update, **D** delete. "own" = rows owned by `auth.uid()`. "RPC" = no direct table write; done by named function. "—" = no access. Moderator = `is_admin()`.

### 3.1 Identity and account
| Table | anon | Freelancer | Company owner | Admin / moderator | Notes / protections |
|---|---|---|---|---|---|
| `app_settings` | — | S (non-secret keys) | S (non-secret keys) | S | writes: service role only |
| `profiles` | — | S own; U own `display_name` only | S own; U own `display_name` only | S (audited RPC for others) | I by signup trigger only; `role`/`account_state` immutable to users (trigger); CK/WITH CHECK `id = auth.uid()` (AT-A03) |
| `freelancer_profiles` | — | S/I/U own; D via account closure RPC | S where `profile_visibility in ('logged_in','public')`; else via snapshot | S (audited) | company read policy never exposes `application_only` rows directly |
| `freelancer_private` | — | S/I/U own | — | audited RPC only | **never** readable by companies; phone reaches companies only via snapshot (AT-S03) |
| `freelancer_verifications` | — | S own (state/provider/timestamps) | — | S via audited RPC | writes: Edge Function (service role) only; no grants to users (AT-V*) |
| `consent_records` | — | S own | S own | S audited | I via RPC only; append-only |
| `companies` | — | S (public-able columns, via `company_public` view) | S/I own (one per owner); U own except `id`/`owner_id` | S | `owner_id` immutable; INSERT `WITH CHECK owner_id = auth.uid() and auth_role()='company'` |
| `company_private` | — | — | S/I/U own | S via audited RPC | GSTIN, phone, email, address (AT-S05) |
| `company_verifications` | — | — | S own (state) | S via audited RPC | writes: Edge Function only; cannot be self-set |

### 3.2 Taxonomy, skills, profile content
| Table | anon | Freelancer | Company owner | Admin | Notes |
|---|---|---|---|---|---|
| `industries`, `job_roles` | — | S | S | S, I/U/D | catalogue writes: admin/ops migration only |
| `skills` | — | S (`active` + own `pending`); I suggestion (`status` forced `pending`) | S (`active`); I suggestion | S/U (moderate) | trigger forces `status='pending'` on non-admin insert |
| `freelancer_skills` | — | S/I/U/D own | S via visibility/snapshot (see below) | S audited | company read: same visibility rule as `freelancer_profiles` |
| `freelancer_interests` | — | S/I/U/D own | — | — | private preference data |
| `experience_entries` | — | S/I/U/D own (D only if not referenced; else archive) | S where entry `visibility` and profile visibility permit (`logged_in`/`public`) | S audited | snapshot carries the application-time copy |
| `portfolio_items` / `portfolio_item_skills` | — | S/I/U own; D own (archive if in a snapshot) | S where item `visibility in ('logged_in','public')`; application items via snapshot | S audited | `private` items: owner only |
| `portfolio_media` | — | S/I/U/D own | follows parent item visibility / snapshot media ids | S audited | file access governed by Storage policy §5 |
| `cv_versions` | — | S/I own; U only `hidden_at` | S only rows referenced by an application to an owned job | S audited | immutable otherwise; D never (cleanup job) |

### 3.3 Jobs
| Table | anon | Freelancer | Company owner | Admin | Notes |
|---|---|---|---|---|---|
| `jobs` | — | S where `state='open' and deadline_at > now()` (via `job_feed`) plus own applied/saved jobs (any state) | S/I own; U own while `draft`/`open`/`closed` (column grants exclude `company_id`, `state`, `hires_count`, `published_at`); D own `draft` with no applications | S; U via moderation RPC (`hide_job`) | `state`->`open` only via `publish_job` (gate + trigger); close/fill via RPC; owner/company immutable (AT-J10, AT-V09) |
| `job_skills` | — | S for readable jobs | S/I/U/D own jobs (while draft) | S | only `active` skills when publishing |
| `job_status_history` (P1) | — | — | S own jobs | S | append-only, RPC/trigger writes |
| `job_scope_revisions` (P1) | — | S for jobs they applied to | S own | S | append-only |
| `saved_jobs` (P1) | — | S/I/D own | — | — | PK `(freelancer_id, job_id)`; (AT-J11) |
| `job_feed`, `company_public` (views) | — | S | S | S | security_invoker; no GSTIN/phone/email/address/private columns |

### 3.4 Applications
| Table | anon | Freelancer | Company owner | Admin | Notes |
|---|---|---|---|---|---|
| `applications` | — | S own; I via `apply_to_job` RPC; **no U/D** | S where `owns_job(job_id)`; U via `open_application` / `update_application_status` / `hire_applicant` RPCs only | S audited | UQ `(job_id, freelancer_id)`; transitions + history in same txn; applicant cannot edit status (AT-S06, AT-R07) |
| `application_snapshots` | — | S own application's snapshot | S where `owns_job` | S audited | immutable; built server-side only |
| `application_status_history` | — | S own application's rows | S where `owns_job` | S | append-only; RPC writes |
| `employer_private_notes` (P1) | — | **never** | S/I/U/D own (company owner, author) | — | no policy path for freelancers/notifications/AI (AT-S06) |

### 3.5 Projects and workroom
Participant = hired freelancer or owning company (`is_project_participant`).
| Table | anon | Freelancer (hired) | Company owner | Admin | Notes |
|---|---|---|---|---|---|
| `projects` | — | S own (as `freelancer_id`); U via RPC (`state` limited transitions) | S own; I via `hire_applicant` only; U via RPC (state, dates) | S audited (support) | UQ `application_id`; composite FKs; read-only after close (AT-W01) |
| `project_scope_changes` (P1) | — | S participant | S/I via RPC | — | append-only |
| `project_tasks` (P1) | — | S participant; U `status` (allowed transitions) and comments on tasks assigned to them; I only if allowed by team rule | S/I/U/D own project | — | `assignee_id` must be a participant; closed project -> read-only (AT-W02) |
| `project_milestones` (P1) | — | S participant | S/I/U (company) ; freelancer may mark `submitted` via RPC | — | tracker only |
| `project_files` (P1) | — | S/I participant; D own (soft) if unreferenced | S/I participant; D own (soft) if unreferenced | — | pre-registered row required before upload (AT-W04) |
| `deliverables` (P1) | — | S participant; U via RPC | S/I own project; U via RPC | — | state via RPC |
| `deliverable_versions` (P1) | — | S participant; I via `submit_deliverable` RPC; no U/D | S participant; no I/U/D | — | immutable; `version_no` assigned by RPC |
| `deliverable_reviews` (P1) | — | S participant | S participant; I via `review_deliverable` RPC (company only) | — | immutable; feedback required for changes (AT-W05) |
| `project_messages` (P1) | — | S/I participant; U/soft-D own message | S/I participant; U/soft-D own message | — | plain text; no outsiders (AT-W06) |
| `project_activity` (P1) | — | S participant | S participant | S audited | **no I/U/D grants**; written by triggers/RPCs (AT-W07) |

### 3.6 Notifications, preferences, trust
| Table | anon | Freelancer | Company owner | Admin | Notes |
|---|---|---|---|---|---|
| `notifications` | — | S own; U own `read_at` only | S own; U own `read_at` only | — | I by triggers/RPCs; recipient never client-supplied; no cross-user read (AT-NT*) |
| `user_preferences` | — | S/I/U own | S/I/U own | — | coordinate keys rejected |
| `reports` | — | S own submitted; I via `submit_report` RPC | S own submitted; I via RPC | S all; U `state`/`assigned_to` via RPC | reported party has **no** policy path (AT-T01) |
| `moderation_actions` | — | — | — | S/I via RPC; no U/D | append-only |
| `audit_events` | — | — | — | S | no I/U/D grants; written by RPCs/functions; no PII in `meta` |
| `account_data_requests` (P1) | — | S/I own | S/I own | S/U | |
| `company_members`, `device_push_tokens` (P2) | — | own (tokens) | owner (members) | — | designed later |

## 4. Direct-write vs RPC summary
| Direct writes under RLS (column-limited) | RPC / Edge Function only |
|---|---|
| `profiles.display_name`, `freelancer_profiles`, `freelancer_private`, `freelancer_skills`, `freelancer_interests`, `experience_entries`, `portfolio_*`, `companies` (non-privileged cols), `company_private`, `jobs` draft fields, `job_skills`, `saved_jobs`, `user_preferences`, `project_tasks`/`milestones`/`messages` (P1), `employer_private_notes` | `apply_to_job`, `open_application`, `update_application_status`, `hire_applicant`, `publish_job` / `close_job`, verification (`verify-pan`, `verify-gst`), notifications, `submit_deliverable`, `review_deliverable`, project state changes, `submit_report`, moderation actions, `anonymise_account`, audit/activity writes |

## 5. Storage buckets and path rules
All buckets: `file_size_limit` and `allowed_mime_types` set per bucket (limits within the Free plan's current global cap; much smaller product limits, e.g. CV <= 5 MB PDF/DOC(X), images <= 5 MB), random server-generated object names, no executable/active content types (SVG/HTML disallowed for user uploads), server re-validation after upload. Signed URLs are short-lived (e.g. 60-120 s) and generated on demand, never stored in rows or logs.

| Bucket | Visibility | Path convention | Read (SELECT) | Write (INSERT) | Delete |
|---|---|---|---|---|---|
| `cvs` | private | `{freelancer_id}/{cv_version_id}.{ext}` | owner (`folder[1] = auth.uid()`); company owner if an `applications` row exists with `cv_version_id` -> this path and `owns_job(job_id)` (AT-S01/S02) | owner, only if path prefix = `auth.uid()` **and** a pre-registered `cv_versions` row matches the path | none from clients; cleanup job when unreferenced |
| `portfolio-private` | private | `{freelancer_id}/{item_id}/{media_id}.{ext}` | owner; company owner if the media id is listed in an application snapshot for an owned job, or item `visibility in ('logged_in','public')` and caller is an authenticated company | owner, path prefix = `auth.uid()` + pre-registered `portfolio_media` row | owner (if item not in a snapshot, else archive) |
| `company-logos` | **public-read** (intended public asset) | `{company_id}/logo.{ext}` | anyone (public logo only; image mime only, <= 1 MB) | company owner for own `company_id` prefix | company owner |
| `project-files` (P1) | private | `{project_id}/{file_id}/{random}.{ext}` | `is_project_participant(project_id)` | participant, only for a pre-registered `project_files` row matching the path and project not closed | uploader (soft-delete row; object removed by cleanup if unreferenced) |
| `deliverables` (P1) | private | `{project_id}/{deliverable_id}/v{n}/{random}.{ext}` | `is_project_participant(project_id)` | freelancer participant via pre-registered version slot; never overwrite | none (immutable versions) |
| `portfolio-public` (P2, only if approved) | public | n/a | n/a | n/a | not created in P0 (Q-14) |

Storage-policy rules:
- The first path segment is **never trusted alone** for project/application buckets: policies join to the metadata row (pre-registration) so a guessed or forged path matches nothing.
- No `anon` access to `storage.objects` except `company-logos` reads. Bucket listing is denied (no SELECT policy on bucket enumeration for non-owners).
- A company never receives a path for a freelancer who has not applied; listing another user's prefix returns nothing.
- Deleting a database row must not orphan a *public* object: only `company-logos` is public, and its objects are replaced/removed with the company record.
- Cleanup of orphaned objects is an authorised, logged, retry-safe job (service role) that first checks no application/version/snapshot references the path.

## 6. Minimum negative-test matrix (feeds Prompt 6 `docs/SECURITY_TESTS.md`)
Identities: Freelancer A/B, Company A/B, non-project user NP, moderator MOD, anon.
| # | Attempt | Expected |
|---|---|---|
| 1 | anon selects any table / lists buckets | denied |
| 2 | FA updates own `profiles.role` / sets `admin` at signup metadata | rejected / safe default (AT-A03) |
| 3 | FA writes `freelancer_verifications` / CA writes `company_verifications` | denied |
| 4 | FA inserts `applications` row directly or updates its `status` | denied (RPC only) (AT-S06) |
| 5 | FA applies twice (and via concurrent calls) | second fails on UQ (AT-J03) |
| 6 | FA applies to closed/filled/expired job | rejected (AT-J04) |
| 7 | CA selects CB's jobs, applications, snapshots, projects | zero rows |
| 8 | CA selects FA's `freelancer_private`, CV, snapshot where FA never applied to CA | denied / zero rows (AT-S01) |
| 9 | CA changes `jobs.company_id`, `state`->`open` directly, or `hires_count` | rejected |
| 10 | Unverified CA calls `publish_job` (and direct update of `state`) in production mode | rejected (AT-V09) |
| 11 | Two concurrent `hire_applicant` on a 1-opening job; retry of the same call | exactly one hire, one project (AT-R06) |
| 12 | Invalid status transition via RPC | rejected (AT-R07) |
| 13 | NP / FB / CB read project rows, files, versions, messages, activity | denied (AT-W01) |
| 14 | Any user UPDATE/DELETE on `deliverable_versions`, `deliverable_reviews`, `project_activity`, `application_snapshots`, `application_status_history`, `audit_events` (including via service role) | rejected |
| 15 | User inserts into `notifications`/`project_activity` or reads another user's notifications | denied (AT-NT*) |
| 16 | Reported user / any non-reporter reads `reports`; non-admin calls moderation RPC | denied (AT-T01) |
| 17 | Storage: FB reads FA's CV; CB reads CV of FA's application to CA; guessed path; upload to another user's prefix; upload without pre-registered row | denied (AT-S02, AT-S04) |
| 18 | Public/anon read of `company_private`/GSTIN through `company_public` or `job_feed` | columns absent (AT-S05) |
| 19 | `user_preferences` write containing coordinates | rejected |
| 20 | Execute SECURITY DEFINER functions as `anon` or with a forged `p_user_id` argument | denied / argument ignored (functions use `auth.uid()`) |

## 7. Open items for approval
See `docs/DATA_MODEL.md` §15 (Q-01..Q-20). Policy-relevant ones: Q-05 (any anon access), Q-13 (employer-visible PAN state), Q-14 (public portfolio bucket), Q-11 (company members), Q-20 (DB lookup vs JWT claim for role).
