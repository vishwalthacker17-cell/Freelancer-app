# Product analytics and operational events

Prompt 31. Migration `supabase/migrations/20261207100000_analytics_events.sql`. Metric definitions: [METRICS_DICTIONARY.md](METRICS_DICTIONARY.md).

## 1. Choice: the smallest solution that works

**First-party events in our own Postgres, written by database triggers.** No analytics platform, SDK, cookie, tag manager or session replay was added (no team approval for one, and none is needed for a hackathon funnel).

Why triggers instead of client calls:
- the numbers come from what actually happened (the application row exists, the status changed), not from a client claim that could be forged, retried or lost;
- the app does not need to send anything for applying, hiring or project work, so analytics **cannot** slow down or break those actions;
- one place to audit what is collected.

The only client-reported event is `job_viewed` (a read has no row to trigger on), through one narrow RPC.

## 2. Events

| Event | Recorded when (trusted source) | Stored besides time/role | Not stored |
|---|---|---|---|
| `account_created` | `profiles` row created at sign-up | role | email, phone, name |
| `onboarding_completed` | the last onboarding step (PAN / GST verification) is first completed or honestly deferred | role, step names | entered values, verification result, PAN/GSTIN |
| `job_published` | job goes Draft → Open | job id, industry id, role id, pay type, job type, remote flag | title, description, pay amount, company private fields |
| `job_viewed` | freelancer opens a job detail (client RPC) | job id, source (`feed`, `recommended`, `saved`, `offers`, `notification`, `direct`) | search text, filters |
| `job_saved` / `job_unsaved` | saved-jobs row added / removed | job id | |
| `application_submitted` | application row created | job id, pseudonymous application key, role | note, CV, snapshot |
| `application_status_changed` | a transition is written to the status history | from/to status, actor role, application key | rejection reason |
| `project_created` | hire creates the project | job id, application key, project key | scope, terms |
| `task_updated` | a task's status changes | from/to status, project key, task key | title, description, comments |
| `deliverable_submitted` | a version is submitted | version number, project key, deliverable key | link, file, note |
| `revision_requested` / `deliverable_approved` | a version is reviewed | version number, project key, deliverable key | feedback text |
| `project_completed` | project state → Completed | project key | |
| `report_submitted` | a report is created | target type, category code, context type | details text, reporter, target |

Every event also has `occurred_at` (UTC), `env` (from `app_settings.environment`), `actor_role` (`freelancer`, `company`, `admin`, `system`) and `actor_key`.

`notification` is an accepted source, but notifications currently open jobs without it, so those views count as `direct`.

## 3. Privacy design

- **Pseudonymous keys, not ids.** User, application, project and object ids are replaced by `md5(salt || id)`. The salt is in `analytics_secret`, which no client and no moderator can read. Events can be joined to each other (for funnels) but not to a person without the salt. **Rotating the salt** (update `analytics_secret`) unlinks all earlier events. `job_id` is kept in clear because jobs are public posts.
- **Structurally unable to hold personal data.** `props` must pass `analytics_props_safe`: allow-listed keys only, and values that are lower-case codes (`[a-z0-9_]`, ≤ 40 chars), integers up to 6 digits, booleans, or short arrays of codes. E-mails, phone numbers, PAN/GSTIN (upper case), names, free text, URLs, file paths and signed links cannot pass. The table has no column for any of them.
- **Never sent:** PAN, GSTIN, names, phone, e-mail, CV, portfolio files, message bodies, job free text, signed URLs. Nothing goes to a third party.
- **No session replay**, heatmaps or screen recording anywhere.
- **Who can read:** raw rows only by server sessions (service role / SQL console). Moderators and admins get aggregates only, through `analytics_metrics()`. Clients cannot read, write or call the writer; anon has no access.
- **Purpose:** understand the hiring funnel (activation, response time, conversions, delivery, safety reports) to improve the product. Not used for ranking candidates, advertising, profiling individuals or any hiring decision.

### Consent and the kill switch

These are first-party, pseudonymous product measurements needed to operate the service. Whether a per-user opt-out or consent prompt is required is a **legal/product decision (open, to log as D-xx)**; the code does not decide it. What exists:
- **Global kill switch:** `update public.app_settings set value = 'false' where key = 'analytics_enabled';` stops every write immediately (triggers and the view RPC become no-ops). Default `true`.
- Disabling never affects the product; tests prove it.
- A per-user opt-out would be one preference column checked in `analytics_emit`; not built until decided.

## 4. Retention

Default **395 days (13 months)**, enough for a year-on-year comparison. `analytics_purge(p_days)` deletes older events; it refuses API callers and must be **scheduled by the backend owner** (pg_cron or an ops job). Not scheduled yet. Rotating the salt is the second lever (unlinking without deleting).

## 5. Deduplication and reliability

- **Deduplication:** each event has a unique `dedupe_key = event || ':' || md5(salt || seed)`, where the seed is the source row's id (application id, status-history row id, project id, version id, review id, report id; `onboarding_completed` uses the account; `job_viewed` uses job + viewer + source + UTC day). Inserts use `on conflict do nothing`, so a retried RPC (e.g. the hire retry, a double-clicked apply) or a re-fired trigger cannot count a conversion twice. Tested: one `application_submitted` per application, one `project_created` per project, one status event per transition, one view per job/source/day.
- **Never blocking:** every write runs inside its own exception block. If the insert fails (constraint, disabled table, bug), it raises a `WARNING analytics_emit_failed <SQLSTATE>` (no values) and the user's action commits normally. Tested by forcing every analytics insert to fail while saving a job and submitting a report.
- The client tracker is fire-and-forget: not awaited, errors swallowed, nothing shown to the user.

## 6. Operational logs (separate)

Product analytics are the `analytics_events` table only. Operational logs are separate and stay redacted:
- app: `logSafe` (development builds only) prints scope, error kind and code, never values;
- database: `analytics_emit_failed` / `analytics_trigger_failed` warnings carry only the SQLSTATE;
- Edge Functions: event codes only (unchanged).
Neither ever contains PAN, GSTIN, phone, email, CV paths, signed URLs or message text. Operational logs are never joined with analytics.

## 7. Metrics view

`select * from public.analytics_metrics(p_from, p_to [, p_activation_days default 14]);` returns 16 rows `(metric, numerator, denominator, value, unit, low_sample)` for admins/moderators and server sessions. `low_sample` is true when the denominator (or the count) is below 30; such values are **not** business performance. Definitions in [METRICS_DICTIONARY.md](METRICS_DICTIONARY.md). There is no chart and no UI screen; nothing is pre-filled.

## 8. Tests

- Database (`supabase/tests/database/002_security_behaviour.test.sql`, section 20): events from the real flows, exactly-once counts, payload scans for e-mail/phone/PAN/GSTIN/URL/path/token, allow-listed keys, refusal of unsafe payloads even from server sessions, no raw ids, access (freelancer/company/anon refused, admin aggregates only), the view RPC rules, dedupe of the writer, writes failing without blocking save/report, the kill switch, low-sample flags and no invented values.
- Library (`npm run test:lib`): source codes match the server list, the client sends only job id + source and never awaits, no other client code touches analytics, no third-party analytics/replay dependency, every metric and event is documented.

## 9. Not done / limits

- Never run against a real Supabase project (local harness and mock only). The local mock accepts the view RPC but has no event store.
- No dashboard UI; aggregates are read with SQL.
- Purge is not scheduled; consent/opt-out decision open.
- `onboarding_completed` is emitted when the final step is first completed; the UI enforces the step order, the database does not re-check earlier steps at that moment.
- Activation uses a 14-day window by default; change it with the third argument.
