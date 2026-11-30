# Data Model (design only)

Status: **proposal for team approval. No SQL was written or run, no migration exists, and the hosted Supabase project was not touched.** Existing migrations: **none** (verified: no `supabase/` directory in the repo; the hosted project's current contents are unknown, see Q-01). Companion: `docs/RLS_MATRIX.md` (policy plan). Sources: blueprint (BP) §3, §5, §8, §10; `docs/IMPLEMENTATION_MAP.md` (IDs such as `FR-07`, `AT-S01`); `docs/ARCHITECTURE.md`.

Conventions
- Schema `public` for app tables (exposed through PostgREST, therefore **every table has RLS enabled and explicit grants**). Auth data stays in `auth.*`.
- Primary keys: `uuid default gen_random_uuid()`; small lookup tables use `smallint generated always as identity`.
- Timestamps: `timestamptz`, UTC, `created_at default now()`, `updated_at` maintained by a `set_updated_at` trigger.
- Money: **integer paise** (`bigint`), currency fixed to INR. Never float.
- Closed value sets: native Postgres **enums** (stable, add-only via migration). Extensible catalogues (industries, roles, skills): **lookup tables**.
- Text sizes are bounded by CHECK constraints (e.g. `char_length(title) between 5 and 120`).
- Write model: simple owner-edited tables use direct writes under RLS with **column-level grants**; state-machine and privileged tables (applications, verification, projects, notifications, history, activity) are written **only through reviewed RPCs / Edge Functions** (no INSERT/UPDATE/DELETE grant to `authenticated`).
- Default posture: `revoke all on all tables in schema public from anon, authenticated;` then grant per table/column. `anon` has **no** table access in P0 (Q-05).

---

## 1. Entity relationship diagram

```mermaid
erDiagram
  AUTH_USERS ||--|| PROFILES : "id"
  PROFILES ||--o| FREELANCER_PROFILES : has
  PROFILES ||--o| FREELANCER_PRIVATE : has
  PROFILES ||--o| FREELANCER_VERIFICATIONS : has
  PROFILES ||--o| COMPANIES : owns
  COMPANIES ||--|| COMPANY_PRIVATE : has
  COMPANIES ||--o| COMPANY_VERIFICATIONS : has
  PROFILES ||--o{ CONSENT_RECORDS : gives
  FREELANCER_PROFILES ||--o{ FREELANCER_SKILLS : lists
  SKILLS ||--o{ FREELANCER_SKILLS : used_in
  FREELANCER_PROFILES ||--o{ FREELANCER_INTERESTS : prefers
  FREELANCER_PROFILES ||--o{ EXPERIENCE_ENTRIES : has
  FREELANCER_PROFILES ||--o{ PORTFOLIO_ITEMS : shows
  PORTFOLIO_ITEMS ||--o{ PORTFOLIO_MEDIA : has
  PORTFOLIO_ITEMS ||--o{ PORTFOLIO_ITEM_SKILLS : tags
  FREELANCER_PROFILES ||--o{ CV_VERSIONS : uploads
  INDUSTRIES ||--o{ JOB_ROLES : contains
  COMPANIES ||--o{ JOBS : posts
  INDUSTRIES ||--o{ JOBS : classifies
  JOB_ROLES ||--o{ JOBS : classifies
  JOBS ||--o{ JOB_SKILLS : requires
  SKILLS ||--o{ JOB_SKILLS : used_in
  JOBS ||--o{ JOB_STATUS_HISTORY : tracks
  FREELANCER_PROFILES ||--o{ SAVED_JOBS : saves
  JOBS ||--o{ SAVED_JOBS : saved
  JOBS ||--o{ APPLICATIONS : receives
  FREELANCER_PROFILES ||--o{ APPLICATIONS : submits
  CV_VERSIONS ||--o{ APPLICATIONS : attached
  APPLICATIONS ||--|| APPLICATION_SNAPSHOTS : freezes
  APPLICATIONS ||--o{ APPLICATION_STATUS_HISTORY : logs
  APPLICATIONS ||--o{ EMPLOYER_PRIVATE_NOTES : notes
  APPLICATIONS ||--o| PROJECTS : "hire creates"
  PROJECTS ||--o{ PROJECT_TASKS : has
  PROJECTS ||--o{ PROJECT_MILESTONES : has
  PROJECTS ||--o{ PROJECT_FILES : stores
  PROJECTS ||--o{ DELIVERABLES : has
  DELIVERABLES ||--o{ DELIVERABLE_VERSIONS : versions
  DELIVERABLE_VERSIONS ||--o| DELIVERABLE_REVIEWS : reviewed_by
  PROJECTS ||--o{ PROJECT_MESSAGES : discusses
  PROJECTS ||--o{ PROJECT_ACTIVITY : records
  PROJECTS ||--o{ PROJECT_SCOPE_CHANGES : amends
  PROFILES ||--o{ NOTIFICATIONS : receives
  PROFILES ||--o| USER_PREFERENCES : sets
  PROFILES ||--o{ REPORTS : files
  REPORTS ||--o{ MODERATION_ACTIONS : handled_by
  PROFILES ||--o{ AUDIT_EVENTS : acts
```

---

## 2. Enum and check values

| Enum | Values | Notes |
|---|---|---|
| `account_role` | `freelancer`, `company`, `admin` | `admin` never settable via signup metadata or profile edit (§12) |
| `account_state` | `active`, `suspended`, `closed` | `suspended` only by moderator action |
| `content_visibility` | `private`, `application_only`, `logged_in`, `public` | default `application_only` for profile; `private` for portfolio |
| `employment_status` | `employed`, `unemployed`, `student`, `freelancing` | PRD values |
| `skill_status` | `active`, `pending`, `rejected` | user suggestions stay `pending` until moderated |
| `requirement_level` | `required`, `preferred` | job skills |
| `experience_level` | `fresher`, `years_1_3`, `years_3_plus` | UI: Fresher / 1-3 years / 3+ years |
| `job_type` | `full_time`, `part_time`, `one_time_project` | separate from pay type |
| `pay_type` | `per_project`, `per_hour`, `per_month` | never converted |
| `pay_structure` | `fixed`, `range` | |
| `job_state` | `draft`, `open`, `closed`, `filled` | `expired` is **derived** (`open` and `deadline_at <= now()`), never stored |
| `application_status` | `applied`, `viewed`, `shortlisted`, `rejected`, `hired` | exact PRD meanings |
| `verification_kind` | `pan`, `gst` | |
| `verification_state` | `not_started`, `format_checked`, `pending`, `verified`, `failed`, `needs_support`, `unavailable`, `demo_verified` | `format_checked` and `demo_verified` are never "verified"; `unavailable` = provider not configured/down. "Format invalid" is a client/transient result and is not persisted |
| `consent_purpose` | `pan_verification`, `gst_verification`, `privacy_notice` | |
| `project_state` | `setup`, `active`, `in_review`, `revision_requested`, `completed`, `cancelled` | |
| `task_status` | `todo`, `in_progress`, `in_review`, `done` | reopen allowed with activity event |
| `task_priority` | `low`, `normal`, `high` | |
| `milestone_status` | `not_started`, `in_progress`, `submitted`, `approved`, `revision_requested` | tracker only, not payment |
| `deliverable_state` | `awaiting_submission`, `submitted`, `changes_requested`, `approved` | |
| `review_decision` | `approved`, `changes_requested` | |
| `deliverable_kind` | `file`, `link` | |
| `report_state` | `open`, `reviewing`, `actioned`, `dismissed` | |
| `report_target` | `job`, `company`, `freelancer` | |
| `report_category` | `fake_or_misleading_job`, `unrealistic_pay_or_terms`, `unpaid_production_work`, `advance_fee_or_suspicious_payment`, `off_platform_pressure`, `misrepresented_profile_or_work`, `harassment_or_abuse`, `other` | neutral wording in UI |
| `moderation_action_type` | `note`, `dismiss`, `warn_user`, `hide_job`, `suspend_account` | each audited; no automatic action |
| `notification_type` | `new_matching_job`, `application_status_changed`, `new_application`, `job_deadline_approaching`, `task_assigned`, `task_due_changed`, `task_overdue`, `project_message`, `deliverable_submitted`, `revision_requested`, `deliverable_approved`, `milestone_status_changed`, `project_completed`, `project_cancelled` | first four = PRD |
| `company_size` | `solo`, `s_2_10`, `s_11_50`, `s_51_200`, `s_200_plus` | optional |
| `data_request_type` / `_state` | `export`, `deletion` / `received`, `in_progress`, `completed`, `declined` | P1, before public launch |

Allowed **application transitions** (enforced by trigger/RPC, not UI): `applied -> viewed | rejected | hired`; `viewed -> shortlisted | rejected | hired`; `shortlisted -> rejected | hired`; `rejected` and `hired` terminal. `viewed` is set once by the first authorised open.
Allowed **job transitions**: `draft -> open` (publish gate); `open -> closed | filled`; `closed -> open` only if the deadline is still in the future (assumption, Q-12); `filled` terminal.

---

## 3. Tables

Legend: **R** required (NOT NULL), **O** optional, **PK/FK/UQ/CK/IX**. "Writer" = who may write (details in `RLS_MATRIX.md`).

### 3.1 Identity and account

**`app_settings`** (key-value, global config). Writer: service role only; readable by everyone authenticated for non-secret keys.
| Column | Type | Rule |
|---|---|---|
| `key` | text | PK |
| `value` | jsonb | R |
| `updated_at` | timestamptz | R |

Keys (initial): `environment` (`development`/`staging`/`production`), `allow_demo_verification` (bool, must be false in production), `min_freelancer_age` (int, **no default until Q-02 decided**), `require_pan_verified_to_apply` (bool), upload limits per bucket. No secrets here.

**`profiles`** (one per auth user; the trusted role record). Writer: signup trigger; user may edit only `display_name`.
| Column | Type | Rule |
|---|---|---|
| `id` | uuid | PK, FK `auth.users(id)` ON DELETE RESTRICT |
| `role` | account_role | R, set by `handle_new_user` trigger, immutable for users |
| `display_name` | text | R, CK 1-80 chars |
| `account_state` | account_state | R default `active`, service/moderator only |
| `created_at`, `updated_at` | timestamptz | R |

IX: PK; `(role)`. Email is **not** duplicated here (single source: `auth.users`).

**`freelancer_profiles`** (professional/public-able fields). Writer: owner (column grant: all except `freelancer_id`).
| Column | Type | Rule |
|---|---|---|
| `freelancer_id` | uuid | PK, FK `profiles(id)` ON DELETE CASCADE; CK role = freelancer via trigger |
| `headline` | text | O, <= 120 |
| `summary` | text | O, <= 2000 |
| `city` | text | R for onboarding, <= 80 (city/area only, never an address) |
| `employment_status` | employment_status | R |
| `experience_summary` | text | O |
| `availability_note` | text | O, only if user supplies |
| `profile_visibility` | content_visibility | R default `application_only` |

**`freelancer_private`** (never public). Writer/Reader: owner only (+ audited support RPC).
| Column | Type | Rule |
|---|---|---|
| `freelancer_id` | uuid | PK, FK `freelancer_profiles` CASCADE |
| `phone` | text | R, CK E.164 pattern |
| `age_years` | smallint | R, CK `>= min_freelancer_age` (via trigger reading `app_settings`); self-declared (Q-02/Q-03) |
| `legal_name` | text | O, only used server-side to compare with provider result (Q-04) |
| `current_cv_version_id` | uuid | O, FK `cv_versions` |

Age is **never** copied into snapshots and never used for ranking.

**`freelancer_verifications`** (PAN **metadata only**). Writer: service role / Edge Function only. Reader: owner (state only), admin via audited RPC.
| Column | Type | Rule |
|---|---|---|
| `freelancer_id` | uuid | PK, FK `freelancer_profiles` CASCADE (one row per freelancer; attempts logged in `audit_events`) |
| `kind` | verification_kind | R, CK = `pan` |
| `state` | verification_state | R default `not_started` |
| `provider` | text | O (R when state in pending/verified/failed/demo_verified) |
| `provider_reference` | text | O (R when `verified`): transaction id from provider |
| `is_demo` | boolean | R default false |
| `consent_id` | uuid | O, FK `consent_records` (R before leaving `not_started`) |
| `result_meta` | jsonb | O, **allow-listed keys only** (e.g. `pan_active`, `name_match`, `dob_match` booleans); CK no key outside allow-list, size <= 2 KB |
| `failure_code` | text | O, provider-agnostic code, no provider body |
| `format_checked_at`, `submitted_at`, `verified_at` | timestamptz | O |

CK: `state = 'verified' => provider_reference is not null and provider is not null and is_demo = false`; `state = 'demo_verified' => is_demo = true`; `is_demo = true => state <> 'verified'`.
**No column holds the PAN, a partial PAN, or a hash of it** (Q-06 asks whether to add `pan_last4` or a keyed fingerprint; default **no**).

**`consent_records`** (what notice a user accepted). Append-only. Writer: RPC (server records on submit).
| Column | Type | Rule |
|---|---|---|
| `id` | uuid | PK |
| `user_id` | uuid | R FK `profiles` |
| `purpose` | consent_purpose | R |
| `notice_version` | text | R (version id of the content module text) |
| `provider` | text | O |
| `accepted_at` | timestamptz | R |

**`companies`** (public-able company profile). Writer: owner (column grant excludes `id`, `owner_id`).
| Column | Type | Rule |
|---|---|---|
| `id` | uuid | PK |
| `owner_id` | uuid | R, **UQ**, FK `profiles(id)`; CK owner role = company (trigger); immutable |
| `name` | text | R, 2-120 |
| `description` | text | R, <= 2000 (PRD "About") |
| `industry_id` | smallint | O FK `industries` |
| `website` | text | O, https URL CK |
| `logo_path` | text | O (bucket `company-logos`) |
| `size_band` | company_size | O |
| `business_city` | text | R (public business location only) |

**`company_private`** (private contact/identifiers). Writer/Reader: owner; admin via audited RPC.
| Column | Type | Rule |
|---|---|---|
| `company_id` | uuid | PK, FK `companies` CASCADE |
| `gstin` | text | R, CK 15-char GSTIN format regex (**format only**), UQ (Q-07) |
| `phone` | text | R, E.164 CK |
| `contact_email` | text | R |
| `address_line` | text | R, full company address (PRD), never public |

**`company_verifications`** (GST metadata only). Same shape/rules as `freelancer_verifications` with `company_id` PK, `kind = 'gst'`; `result_meta` allow-list: `legal_name_match`, `status_active` booleans. Writer: service role / Edge Function only. Provider credentials never stored in the database.

### 3.2 Taxonomy, skills, interests

| Table | Columns | Constraints / indexes |
|---|---|---|
| `industries` | `id smallint` PK, `slug` UQ, `name`, `sort_order`, `active bool` | seed from PRD (IT, Design, Marketing, Finance, Construction, Education, Other) pending Q-08 |
| `job_roles` | `id smallint` PK, `industry_id` FK R, `slug`, `name`, `active` | UQ `(industry_id, slug)`; UQ `(id, industry_id)` (enables composite FK so a role can't be attached to the wrong industry) |
| `skills` | `id uuid` PK, `name citext` UQ, `industry_id` FK O, `status skill_status`, `suggested_by` FK O, `created_at` | IX `(status)`; only `active` skills usable in a published job (trigger) |
| `freelancer_skills` | `freelancer_id`, `skill_id`, `level` O (`beginner/intermediate/advanced`), `years` O numeric(3,1) | PK `(freelancer_id, skill_id)`; always self-reported |
| `freelancer_interests` | `freelancer_id`, `industry_id`, `role_id` O | UQ `(freelancer_id, industry_id, coalesce(role_id,0))`; composite FK `(role_id, industry_id)`; drives default filters and `new_matching_job` notifications |

### 3.3 Experience and portfolio (see §8)
(Section numbering: §4 profile/private split, §5 PAN/GST, §6 taxonomy, §7 application snapshot, §8 portfolio, §9 workroom, §10 notifications/reports, §11 lifecycle, §12 security answers, §13 queries, §14 P0 subset, §15 questions.)

| Table | Columns | Constraints / indexes |
|---|---|---|
| `experience_entries` | `id`, `freelancer_id` FK, `title` R, `organisation_label` O (generic label allowed), `start_date` R, `end_date` O, `is_current bool`, `description`, `responsibilities`, `outcomes`, `visibility content_visibility` default `application_only`, `sort_order`, `archived_at` | CK `end_date >= start_date`; CK `is_current => end_date is null`; IX `(freelancer_id, sort_order)` |
| `portfolio_items` | `id`, `freelancer_id` FK, `title` R, `summary` R, `problem_brief` O, `contribution_role` R, `deliverables_text` O, `tools text[]`, `period_start`, `period_end`, `outcome` O, `public_url` O (https CK), `visibility content_visibility` default `private`, `status` (`active`/`archived`), `sort_order` | IX `(freelancer_id, status, sort_order)`; **no verification column exists by design** |
| `portfolio_item_skills` | `item_id`, `skill_id` | PK pair |
| `portfolio_media` | `id`, `item_id` FK CASCADE, `freelancer_id` FK, `storage_bucket` CK = `portfolio-private`, `storage_path` UQ, `mime_type`, `size_bytes`, `kind` (`image`,`document`), `created_at` | CK mime allow-list & size <= bucket limit; path must start with `freelancer_id/` |
| `cv_versions` | `id`, `freelancer_id` FK, `storage_path` UQ, `mime_type`, `size_bytes`, `original_name` (display only), `created_at`, `hidden_at` O | immutable after insert except `hidden_at`; object retained while any application references it |

### 3.4 Jobs

**`jobs`**
| Column | Type | Rule |
|---|---|---|
| `id` | uuid | PK; UQ `(id, company_id)` (composite FK target) |
| `company_id` | uuid | R FK `companies` ON DELETE RESTRICT; immutable |
| `title` | text | R, 5-120 |
| `description` | text | R, 50-8000 (anti-vague rule is also checked at publish) |
| `deliverables` | text | O (R at publish, P0 per implementation map) |
| `acceptance_criteria` | text | O |
| `industry_id`, `role_id` | smallint | R; composite FK `(role_id, industry_id)` -> `job_roles(id, industry_id)` |
| `experience_level` | experience_level | R |
| `job_type` | job_type | R |
| `pay_type` | pay_type | R |
| `pay_structure` | pay_structure | R |
| `pay_min_paise` | bigint | R, CK `> 0` |
| `pay_max_paise` | bigint | O; CK `(pay_structure='fixed' and pay_max_paise is null) or (pay_structure='range' and pay_max_paise >= pay_min_paise)` |
| `currency` | char(3) | R, CK = `'INR'` |
| `city` | text | O |
| `is_remote` | boolean | R default false; CK `is_remote or city is not null` |
| `work_location` | geography(Point,4326) | O, **business/work location only, never a freelancer's home** (needs PostGIS, Q-09) |
| `deadline_at` | timestamptz | R at publish (UTC; policy Q-10); CK `> created_at` |
| `start_date`, `duration_text`, `working_hours_text`, `tools text[]`, `revision_policy` | | O |
| `openings` | smallint | R default 1, CK `>= 1` |
| `hires_count` | smallint | R default 0, CK `<= openings`; maintained only by `hire_applicant` |
| `state` | job_state | R default `draft`; changes to `open` only via `publish_job` (trigger) |
| `published_at`, `closed_at`, `filled_at`, `archived_at` | timestamptz | O |
| `client_request_id` | uuid | O, UQ `(company_id, client_request_id)` (double-tap/retry safe) |
| `search` | tsvector | generated from title, description (+ skills via view/refresh) |

IX: partial `(published_at desc, id) where state='open'`; `(company_id, state, created_at desc)`; partial `(industry_id, role_id) where state='open'`; partial `(pay_type, pay_min_paise) where state='open'`; partial `(deadline_at) where state='open'`; partial `(city) where state='open'`; GIST `(work_location)` where open; GIN `(search)`.
Publish checks (in `publish_job`): company gate passes (§5), required fields present, deadline in the future, all skills `active`, at least one required skill, caller owns company, state is `draft`.

| Table | Columns | Constraints |
|---|---|---|
| `job_skills` | `job_id`, `skill_id`, `requirement requirement_level` | PK `(job_id, skill_id)`; IX `(skill_id, job_id)` |
| `job_status_history` (P1) | `id`, `job_id`, `from_state`, `to_state`, `actor_id`, `created_at` | append-only |
| `job_scope_revisions` (P1) | `id`, `job_id`, `changed_by`, `before jsonb`, `after jsonb`, `created_at` | append-only; written when a job with applicants is edited (applicants must not see terms silently rewritten) |
| `saved_jobs` (P1) | `freelancer_id`, `job_id`, `created_at` | PK pair; saving closed/filled allowed but labelled |

### 3.5 Applications and hiring

**`applications`**
| Column | Type | Rule |
|---|---|---|
| `id` | uuid | PK; UQ `(id, job_id, freelancer_id)` (FK target for projects) |
| `job_id` | uuid | R FK `jobs` RESTRICT |
| `freelancer_id` | uuid | R FK `freelancer_profiles` RESTRICT |
| `status` | application_status | R default `applied` (set by RPC) |
| `note` | text | O, CK <= 1000 |
| `cv_version_id` | uuid | R FK `cv_versions` RESTRICT |
| `viewed_at`, `decided_at` | timestamptz | O |
| `created_at`, `updated_at` | timestamptz | R |

**UQ `(job_id, freelancer_id)`** (no duplicate applications). IX `(job_id, status, created_at desc)`, `(freelancer_id, created_at desc)`.

| Table | Columns | Constraints |
|---|---|---|
| `application_snapshots` | `application_id` PK/FK, `schema_version smallint`, `snapshot jsonb`, `created_at` | **immutable** (trigger blocks UPDATE/DELETE); CK `jsonb_typeof(snapshot)='object'` and `octet_length(snapshot::text) < 200000`; shape in §7 |
| `application_status_history` | `id`, `application_id` FK, `from_status` O, `to_status`, `actor_id`, `reason` O, `created_at` | append-only; IX `(application_id, created_at)` |
| `employer_private_notes` (P1) | `id`, `application_id`, `company_id`, `author_id`, `body`, `created_at`, `updated_at` | readable/writable only by the owning company; never joined into freelancer-facing queries, notifications, or AI input |

### 3.6 Project workroom (see §9)

**`projects`** (created inside the hire transaction)
| Column | Type | Rule |
|---|---|---|
| `id` | uuid | PK; UQ `(id, company_id, freelancer_id)` |
| `application_id` | uuid | R, **UQ** (one project per hired application) |
| `job_id`, `company_id`, `freelancer_id` | uuid | R |
| | | FK `(application_id, job_id, freelancer_id)` -> `applications(id, job_id, freelancer_id)` and FK `(job_id, company_id)` -> `jobs(id, company_id)`: the project is mathematically tied to the exact job/application/parties |
| `title` | text | R |
| `scope_snapshot` | jsonb | R, immutable: job description, deliverables, acceptance criteria, pay terms, dates, party ids at hire time |
| `state` | project_state | R default `setup` |
| `start_date`, `due_date` | date | O |
| `completed_at`, `cancelled_at`, `cancel_reason` | | O |
CK `state = 'completed' => completed_at is not null`; trigger: application must have status `hired`.

| Table | Key columns | Notes |
|---|---|---|
| `project_scope_changes` (P1) | `id`, `project_id`, `changed_by`, `before jsonb`, `after jsonb`, `approved_by` O, `created_at` | append-only; original `scope_snapshot` never edited |
| `project_tasks` (P1) | `id`, `project_id`, `title`, `description`, `assignee_id` O (must be a participant), `due_date` O, `priority`, `status`, `milestone_id` O, `created_by`, timestamps | IX `(project_id, status)`, `(assignee_id, due_date)`; transitions validated; reopen logs activity |
| `project_milestones` (P1) | `id`, `project_id`, `title`, `expected_output`, `due_date`, `status`, `amount_paise` O, `terms_note` O, `sort_order` | amount = **agreed term only**; no payment/escrow semantics |
| `project_files` (P1) | `id`, `project_id`, `uploader_id`, `bucket`, `storage_path` UQ, `original_name`, `mime_type`, `size_bytes`, `task_id` O, `milestone_id` O, `version_label` O, `created_at`, `deleted_at` O | row is **pre-registered before upload**; delete is soft; blocked while referenced by a version |
| `deliverables` (P1) | `id`, `project_id`, `task_id` O, `milestone_id` O, `title`, `description`, `acceptance_criteria`, `due_date`, `state deliverable_state`, `current_version_no`, `approved_version_id` O | state changes via RPC |
| `deliverable_versions` (P1) | `id`, `deliverable_id`, `version_no`, `submitter_id`, `kind`, `file_id` O FK `project_files` RESTRICT, `external_url` O (https CK), `note`, `submitted_at` | **UQ `(deliverable_id, version_no)`**; immutable; CK exactly one of `file_id`/`external_url` per kind |
| `deliverable_reviews` (P1) | `id`, `version_id` UQ FK, `reviewer_id`, `decision`, `feedback`, `created_at` | immutable; CK `decision='changes_requested' => char_length(feedback) >= 10`; one review per version |
| `project_messages` (P1) | `id`, `project_id`, `author_id`, `body` (<= 4000, plain text), `task_id` O, `deliverable_id` O, `created_at`, `edited_at` O, `deleted_at` O | IX `(project_id, created_at desc, id)`; soft delete only |
| `project_activity` (P1) | `id`, `project_id`, `actor_id`, `action` (enum-like text with CK), `entity_type`, `entity_id`, `summary` (safe text), `created_at` | written **only** by triggers/RPCs; append-only; no signed URLs/PII in `summary` |

### 3.7 Notifications, preferences, reports, moderation, audit

| Table | Key columns | Constraints / notes |
|---|---|---|
| `notifications` | `id`, `recipient_id`, `type notification_type`, `title`, `body` (<= 200, **no PII/file names**), `route` (relative app path), `entity_type`, `entity_id`, `dedupe_key text`, `read_at`, `created_at` | UQ `(recipient_id, dedupe_key)` (retry-safe); IX `(recipient_id, created_at desc)`, partial `(recipient_id) where read_at is null`; created only by DB triggers/RPCs; recipient never client-supplied; client may only set `read_at` |
| `user_preferences` | `user_id` PK, `job_filters jsonb`, `notification_prefs jsonb`, `updated_at` | CK size <= 8 KB; trigger rejects keys such as `lat`, `lng`, `location_coords` (no precise coordinates persisted) |
| `reports` | `id`, `reporter_id`, `target_type`, `target_id`, `category`, `details` (<= 2000), `target_summary` (safe text snapshot), `state report_state`, `assigned_to` O, `created_at`, `reviewed_at` | partial UQ `(reporter_id, target_type, target_id) where state in ('open','reviewing')` (duplicate protection); reporter reads own only; moderators read all; reported party has no access |
| `moderation_actions` | `id`, `report_id`, `moderator_id`, `action moderation_action_type`, `rationale`, `created_at` | append-only |
| `audit_events` | `id`, `actor_id` O, `action`, `entity_type`, `entity_id`, `meta jsonb`, `created_at` | append-only; `meta` allow-listed keys, **never** PAN/GSTIN/phone/email/paths/tokens; written by RPCs/functions only; admin read only |
| `account_data_requests` (P1) | `id`, `user_id`, `type`, `state`, `created_at`, `updated_at` | no identity values inside; must not claim completion that did not happen |
| `device_push_tokens` (P2) | `id`, `user_id`, `platform`, `token`, `revoked_at` | owner only |
| `company_members` (P2) | `company_id`, `user_id`, `member_role`, `state` | design now, build later (Q-11); RLS helpers are written against `owns_company()` so members slot in |

---

## 4. Profile and private-data separation

| Data | Table | Who can read |
|---|---|---|
| Display name, role | `profiles` | self; others only per visibility of the related profile (companies via applications/snapshot) |
| Headline, summary, city, employment status, experience, skills, portfolio | `freelancer_profiles`, `experience_entries`, `portfolio_*`, `freelancer_skills` | self; companies when `visibility` permits (`logged_in`/`public`) or through an application snapshot; default is `application_only` |
| Phone, age, legal name | `freelancer_private` | **self only** (company receives phone/email only inside an application snapshot) |
| PAN | **not stored**. Verification metadata in `freelancer_verifications` | self (state), service/admin-audited |
| CV file | Storage `cvs` + `cv_versions` | self; company owning a job the freelancer applied to |
| Company name, description, industry, city, website, logo, **computed** badge | `companies` + `company_public` view | any authenticated user |
| GSTIN, company phone/email/address | `company_private` | owner; admin via audited RPC. Never in public views/job cards |
| GST verification metadata | `company_verifications` | owner (state); badge exposed via view only |

Public/professional views are `security_invoker` views over only the safe columns (`company_public`, `job_feed`, `freelancer_public`), so the base-table RLS still applies and unsafe columns are not selectable through them.

---

## 5. PAN and GST design (verification references and statuses only)

**PAN flow (no raw PAN in any table):**
1. Client shows consent text from the privacy content module and runs a **format check** (labelled "Format checked, not identity verified").
2. Client calls Edge Function `verify-pan` over TLS with the PAN in the request body only (never URL/query/headers/logs).
3. The function authenticates the caller, inserts a `consent_records` row, runs the format check again, then calls the approved provider adapter (or the **sandbox adapter**, which accepts synthetic values only and returns `is_demo = true`).
4. The function writes `freelancer_verifications` with state/provider/reference/timestamps/allow-listed `result_meta`. It never logs the request body (log scrubber + no body logging config) and never persists it.
5. Provider not configured => state `unavailable` ("Verification unavailable / pending setup"). Never `verified`.
6. Client clears the PAN field immediately after the response. Employers never see PAN or its verification detail (Q-13: whether to show a boolean "identity verified by provider").

**GST flow:** identical pattern with `verify-gst`; GSTIN comes from `company_private.gstin` (stored because the PRD requires it as a company field and verification needs it). States as in §2. No scraping, no CAPTCHA bypass.

**Publication gate (database-enforced):** `company_can_publish(company_id)` is true iff the company's verification row has `state='verified' and is_demo=false`, **or** (`state='demo_verified'` and `app_settings.environment <> 'production'` and `allow_demo_verification = true`). `publish_job` calls it, and a trigger on `jobs` rejects any direct transition to `open` that did not pass through it. The production project must set `allow_demo_verification=false`; demo values can never be promoted into a genuine `verified` row (CK constraints above).

**Disclosure:** privacy copy is one reusable content module, uses the provisional wording in BP §8.3, and is only finalised after the provider's retention terms are known. Never "we don't store your information". `consent_records.notice_version` ties each submission to the exact wording shown.

**Verification states are not user-writable:** no INSERT/UPDATE/DELETE grant on either verification table for `authenticated` or `anon`; only the Edge Function (service role) writes.

---

## 6. Job taxonomy and skills
- `industries` -> `job_roles` (role belongs to exactly one industry; composite FK stops mismatches). The same two tables feed freelancer filters, job forms and `freelancer_interests`, so there is one taxonomy.
- `skills` is a canonical catalogue. Free-text additions create `status='pending'` rows (suggestions) that moderators activate or reject; only `active` skills can be attached to a **published** job. Required vs preferred lives on `job_skills.requirement`.
- Match insights are computed at read time from `job_skills` and `freelancer_skills` (no stored score, no percentage).

## 7. Application profile / CV snapshot approach
- **CV:** each upload creates an immutable `cv_versions` row. `applications.cv_version_id` points at the exact version submitted. Replacing the CV creates a new row; old files stay while any application references them (FK RESTRICT; storage cleanup job checks references).
- **Profile:** at submit, `apply_to_job` builds `application_snapshots.snapshot` from the freelancer's current data, **server-side**, from an allow-list; the client cannot supply it. Employers read the snapshot, never the live profile (unless the live profile's `visibility` independently allows it).
- Snapshot shape (`schema_version = 1`): `display_name`, `headline`, `summary`, `city`, `employment_status`, `experience_summary`, `availability_note`, `skills[{skill_id,name,level,years}]`, `experience[...]`, `portfolio[{item_id,title,summary,contribution_role,tools,skills,outcome,public_url,media_ids}]`, `contact{phone,email}`. **Excluded:** age, legal name, PAN or its metadata, verification detail, private notes.
- Immutability: no UPDATE/DELETE grant and a trigger that raises on any change, including for the service role.
- Contact data therefore reaches a company only through a snapshot of an application to one of its jobs (satisfies PRD §2.12). `email` is copied from `auth.users` inside the RPC at apply time.

## 8. Portfolio and experience model
- Experience and portfolio are freelancer-owned CRUD with per-item `visibility`. Self-reported by definition; the UI labels them "Freelancer supplied". There is no verified/endorsed column anywhere in the schema.
- Portfolio media is stored in the private bucket `portfolio-private`; access for companies is granted through an application snapshot that lists the media ids (or for `logged_in`/`public` items via signed URLs). No public bucket in P0 (Q-14).
- Client-confidential work: item may use a generic organisation label, a redacted description, or `visibility='private'`.
- Archive instead of delete when an item appears in an application snapshot; deleting an item never alters existing snapshots.

## 9. Project workroom model

- **Creation:** `hire_applicant(application_id)` runs in one transaction: lock `jobs` row `FOR UPDATE`; verify caller owns the job's company; verify status in (`applied`,`viewed`,`shortlisted`) and `jobs.state='open'` and `hires_count < openings`; set application `hired` + history row + notification; increment `hires_count` (set job `filled` when it reaches `openings`); insert `projects` with `scope_snapshot`; insert `project_activity`. Retry returns the existing project (UQ `application_id`). Any failure rolls back everything, so no "Hired without project" state.
- **Access:** a project is readable only by its `freelancer_id` and by the owner of `company_id` (helper `is_project_participant`). `project_members` is deferred (P2); the helper is the single place to extend.
- **Immutability:** `deliverable_versions`, `deliverable_reviews`, `project_activity`, `project_scope_changes`, `application_status_history`, `application_snapshots` carry a `BEFORE UPDATE OR DELETE` trigger that raises, plus no UPDATE/DELETE grants and `REVOKE TRUNCATE`. Resubmission always inserts `version_no + 1`. `project_files` referenced by a version cannot be deleted (FK RESTRICT; soft delete only).
- **Read-only after close:** triggers reject task/message/file/version writes when `projects.state in ('completed','cancelled')` (closure comments excepted if the team approves).
- **Activity integrity:** only triggers/RPCs insert into `project_activity` from `SECURITY DEFINER` functions with a pinned `search_path`; clients have no grant, so events cannot be forged.
- Payment disclaimer: `amount_paise` fields are agreed terms only; no table models payments, holds, releases or refunds.

## 10. Notification, report and moderation model
- **Notifications** are inserted by triggers/RPCs on trusted events (status change, new application, task assignment, deliverable events...). `dedupe_key` (e.g. `app_status:{application_id}:{status}`) makes retries idempotent. Deadline reminders are produced by a scheduled function (P1) using `dedupe_key = deadline:{job_id}:{date}`. Matching-job notifications (`new_matching_job`) fan out from `publish_job` using `freelancer_interests`, batched. Previews contain no PAN/CV/phone/file names.
- **Reports**: user-created via RPC with validation + duplicate guard; state workflow `open -> reviewing -> actioned | dismissed` via moderator RPC that also writes `moderation_actions` (append-only) and `audit_events`. Reporter identity is hidden from the reported party by omission (no grant/policy path).
- **Moderator access:** `profiles.role = 'admin'`, assigned only by controlled server-side process; every moderator read of private data goes through an audited RPC.

## 11. Data lifecycle and retention

| Entity | Lifecycle | Deletion / retention (assumptions for legal review, Q-15) |
|---|---|---|
| Job | draft -> open -> closed / filled; `archived_at` soft-archive; expired derived | Never hard-deleted while applications exist (FK RESTRICT). Drafts without applications may be deleted by the owner |
| Application | applied -> viewed -> shortlisted -> rejected / hired | Retained with the job for counterparty record; history immutable |
| Project | setup -> active -> in_review / revision_requested -> completed / cancelled | Read-only after close; archive after N months (TBD) |
| Deliverable/versions/reviews/activity | append-only | Kept with the project; removed only with the whole project under an approved retention rule |
| Messages | soft delete (`deleted_at`) | Retained for the project's life |
| CV / portfolio files | versioned | Storage object kept while referenced by an application/snapshot; orphan cleanup is an authorised, logged, retry-safe job |
| Verification rows | one per subject | Keep metadata while the account exists; provider reference deleted on account closure unless required by law/provider |
| Notifications | created, read | Prune after ~90 days (assumption) |
| Reports/moderation/audit | open -> closed | Retain per policy (assumption: 12 months+); audit never contains identifiers |
| Account closure | `account_state = 'closed'` | RPC `anonymise_account`: clear `freelancer_private`/`company_private`, replace display name, delete private files not referenced by counterparties, keep minimal history others rely on. `auth.users` deletion is blocked (RESTRICT) until anonymisation. Export/deletion requests are tracked in `account_data_requests`; the UI must not claim completion until done |

---

## 12. Security design: direct answers

**Who can read/insert/update/delete each table?** See the table-by-table matrix in `docs/RLS_MATRIX.md`. Summary: owners CRUD their own simple rows; companies read only data tied to their jobs/applications/projects; state-machine tables are written only by RPCs; append-only tables have no UPDATE/DELETE for anyone; `anon` has nothing.

**Public/professional vs private identity/contact?** See §4. Private: phone, age, legal name, PAN (not stored), CV, GSTIN, company phone/email/address, verification metadata, messages, project files.

**When can a company access CV/contact?** Only when an `applications` row exists with `job_id` in a job whose `company_id` belongs to the caller. Phone/email arrive via `application_snapshots`; the CV via the Storage policy that joins `applications -> cv_versions.storage_path`. A freelancer who never applied to that company is unreachable; other companies inherit nothing.

**How does a company see only its own jobs/applications/projects?** Every policy resolves ownership through `owns_company(company_id)` = `exists(select 1 from companies where id = company_id and owner_id = auth.uid())`, applied to `jobs.company_id`, `applications` via `jobs`, `projects.company_id`. Composite FKs (`applications -> jobs`, `projects -> jobs/applications`) make cross-company references impossible to create. `jobs.company_id` and `companies.owner_id` are immutable for users.

**How is a hired project tied to the exact job/application?** `projects.application_id` UQ + composite FKs `(application_id, job_id, freelancer_id)` and `(job_id, company_id)`, a trigger requiring `applications.status='hired'`, and creation inside the hire transaction with an immutable `scope_snapshot`.

**How do deliverable versions and activity stay immutable?** Append-only design: no UPDATE/DELETE grants, immutability triggers (which also bind the service role), FK RESTRICT from versions to files, `REVOKE TRUNCATE`, and insert-only RPCs. Corrections are new rows.

**Can a user directly change role, verification state, company ownership, or application status?** No:
- *Role / account_state:* `UPDATE` grant on `profiles` is limited to `display_name`; RLS `WITH CHECK (id = auth.uid())`; a `BEFORE UPDATE` trigger rejects any change to `role`/`account_state` unless performed by the service role; `handle_new_user` accepts only `freelancer|company` from signup metadata (any other value, including `admin`, is rejected or defaults safely) and ignores later metadata edits. Admin is granted only by an operator via the service role, with an `audit_events` row.
- *Verification state:* no write grants; only the Edge Function (service role) writes; CHECKs prevent demo data becoming `verified`.
- *Company ownership:* `companies.owner_id` immutable (column grant + trigger); one company per owner (UQ).
- *Application status:* no UPDATE grant on `applications`; only `update_application_status`/`hire_applicant` RPCs, which re-check ownership, current state and transition rules, and write history in the same transaction.
- *Also:* `jobs.state` -> `open` only via `publish_job`; `jobs.hires_count` only via `hire_applicant`; notification recipients only server-side.

Security-definer functions: `set search_path = ''`, fully-qualified names, `REVOKE EXECUTE ... FROM PUBLIC, anon`, granted only to the intended role, reviewed individually (separate attack surface from tables).

---

## 13. Query patterns (sketches; not executable SQL)

**Freelancer feed (keyset-paginated, server-filtered).** From view `job_feed` (security invoker; joins `jobs`, `companies`, `company_public` badge):
`where state='open' and deadline_at > now()` + optional: `industry_id = any($1)`, `role_id = any($2)`; pay: `pay_type = $3 and coalesce(pay_max_paise, pay_min_paise) >= $4 and pay_min_paise <= $5` (same pay type only); `lower(city) = $6`; `is_remote` (Remote only; remote jobs stay visible when location is denied); `job_type`, `experience_level`; `published_at >= now() - interval` for date posted; `search @@ websearch_to_tsquery($7)`; order `published_at desc, id desc`; cursor `(published_at, id) < ($c1, $c2)`; limit capped (e.g. 20). Count via a bounded `count(*)` over the same predicate (or estimate above a cap).
**Near me:** RPC `jobs_near(lat, lng, radius_km in (5,10,25,50))` using `st_dwithin(work_location, st_makepoint($lng,$lat)::geography, $radius_m)`; coordinates are transient parameters, never stored; jobs without `work_location` are excluded from radius results and the UI says so. "Nearest" sort only when coordinates are supplied.
**Highest pay:** sort only within a single selected `pay_type`; otherwise disabled/explained.
**Saved/Offers:** `applications where freelancer_id = auth.uid()` joined to `jobs`/`companies` public fields, newest first.
**Company posts:** `jobs where company_id = <own> order by state, created_at desc` with `applicant_count` from `applications` group-by (real counts only).
**Applicant pipeline:** `applications a join application_snapshots s ... where a.job_id = $1 [and a.status = $2] order by a.created_at desc` keyset on `(created_at, id)`; RLS ensures only the owner sees rows. Matched skills computed from `job_skills` vs `snapshot.skills`.
**Candidate profile:** the snapshot (evidence: skills, experience, portfolio, note) first; CV and contact after, via signed URL / snapshot `contact`; employer notes from `employer_private_notes` for the owning company only. First authorised open calls `open_application` (idempotent `applied -> viewed`).
**Workroom:** `projects` by id (participant check); overview aggregates computed from `project_tasks` (open/overdue counts), `project_milestones` (due), `deliverables` (state `submitted` awaiting review), latest `project_activity`; tasks `where project_id = $1 order by status, due_date`; versions `order by version_no desc` joined to reviews; messages keyset on `(created_at, id)`; activity keyset likewise.
**Notifications:** `where recipient_id = auth.uid() order by created_at desc` keyset; unread badge from the partial index.

---

## 14. Smallest P0 subset and what can be added later

**P0 first migration batch (hiring loop):** `app_settings`, `profiles` (+ signup trigger), `consent_records`, `industries`, `job_roles`, `skills`, `freelancer_profiles`, `freelancer_private`, `freelancer_interests`, `freelancer_skills`, `experience_entries`, `cv_versions`, `portfolio_items`, `portfolio_item_skills`, `portfolio_media`, `freelancer_verifications`, `companies`, `company_private`, `company_verifications`, `jobs`, `job_skills`, `applications`, `application_snapshots`, `application_status_history`, `notifications`, `user_preferences`, `audit_events`, **plus a minimal `projects`** (so hiring is atomic from day one) and the RPCs `apply_to_job`, `open_application`, `update_application_status`, `hire_applicant`, `publish_job`. Storage buckets: `cvs`, `portfolio-private`, `company-logos`.

**P1 (add by later migrations):** `saved_jobs`, `job_status_history`, `job_scope_revisions`, `employer_private_notes`, `project_scope_changes`, `project_tasks`, `project_milestones`, `project_files`, `deliverables`, `deliverable_versions`, `deliverable_reviews`, `project_messages`, `project_activity`, `reports`, `moderation_actions`, `account_data_requests`; buckets `project-files`, `deliverables`.
**P2:** `company_members`, `device_push_tokens`, reviews/ratings, payment/entitlement tables (none designed; no payment claim), AI usage/rate-limit log, analytics tables (kept outside the app schema), `portfolio-public` bucket if approved.

---

## 15. Schema questions and assumptions for team approval

| ID | Question / assumption | Default if unanswered |
|---|---|---|
| Q-01 | Does the hosted `free` project already contain tables/buckets/extensions? (backend owner to inspect in the Dashboard before any migration) | Treat as empty; first migration is additive |
| Q-02 | Minimum age value (launch-blocking, D-01) | No default in `app_settings`; onboarding blocks submit until set |
| Q-03 | Store `age_years` (self-declared) vs `date_of_birth` | `age_years` only (data minimisation) |
| Q-04 | Collect `legal_name` for provider name-matching? | Off in P0; add if the provider requires |
| Q-05 | Any public (anon) job pages/SEO in P0? | No; `anon` has no access; add a `public_jobs` view later |
| Q-06 | Persist `pan_last4` or a keyed PAN fingerprint (duplicate-account detection)? | **No** (no PAN-derived values stored) |
| Q-07 | Unique GSTIN across companies? | Yes (UQ); revisit for agencies/branches |
| Q-08 | Industry/role/skill seed catalogue (D-06) | PRD industries + small role list proposed for approval |
| Q-09 | PostGIS available/approved on the hosted project; store job `work_location`? | Radius filter only if yes; else city/Remote and documented limitation |
| Q-10 | Deadline timezone policy | Stored UTC; interpreted as end of day Asia/Kolkata at publish; compared server-side |
| Q-11 | Company team accounts | Single owner in v1; `company_members` deferred |
| Q-12 | Can a `closed` job be reopened? | Yes if deadline still in future; `filled` is terminal |
| Q-13 | Show employers a boolean "PAN verified by provider"? | No in P0 |
| Q-14 | Public portfolio bucket | None; signed URLs only |
| Q-15 | Retention periods and account-closure behaviour | As in §11, pending legal review |
| Q-16 | Freelancer may apply when PAN is `pending`/`unavailable`? (`require_pan_verified_to_apply`) | Setting defaults true in production; demo path only with `demo_verified` outside production |
| Q-17 | Application withdrawal feature? | Not in P0; would be a separate audited action |
| Q-18 | Multiple openings per job | Column present, default 1 |
| Q-19 | Native enums vs text+CHECK | Enums for closed sets, lookup tables for catalogues |
| Q-20 | Role resolution via DB lookup vs custom JWT claim | DB lookup via helper functions (simple, always fresh); claims later if needed for performance |
