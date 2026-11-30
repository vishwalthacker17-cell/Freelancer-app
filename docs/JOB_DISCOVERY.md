# Freelancer Home and job discovery

Scope: Prompt 14 (PRD 4.3 filters). Implemented and tested locally; not run against a hosted Supabase project.

## 1. What works

| Area | Behaviour |
|---|---|
| Feed | Live, paginated (20 per page, "Load more"), **open and unexpired jobs only**; card shows title, company, honest company state, pay with its basis, location/Remote, up to 3 required skills, job type, experience, deadline. Selecting a card opens `/freelancer/jobs/[jobId]` |
| Search | One box: title, keywords, skill names and company name (server-side; LIKE wildcards are treated as plain text) |
| Count | The real number of matches for the current query and filters, from the same server query (not the size of the loaded page) |
| States | Loading skeleton, empty state ("No jobs match these filters" with Clear all filters; "no open jobs right now" when unfiltered), error with retry, no-network ("Connection problem" with retry, filters stay usable), Refresh |
| Industry | Multi-select (the 7 PRD industries from the shared taxonomy). Removing an industry also removes its roles |
| Job role | Searchable list that depends on the selected industries |
| Pay | Pay type + min/max in ₹ (stored as integer paise). Amounts and "Highest pay" need a pay type: per-project, hourly and monthly pay are never compared with each other |
| Location | City search (partial, case-insensitive) or **Remote only** (mutually exclusive) |
| Job type, experience, date posted | Multi-select job type and experience; Today / 7 / 30 days |
| Sort | Newest, Highest pay (within one pay type) |
| Filter experience | Desktop: side panel applying instantly. Phone/tablet: **bottom sheet** with a draft, "Show results" and Clear all. Selected filters are removable chips with Clear all above the results |
| Persistence | Filters are saved in the user's own `user_preferences.job_filters` shortly after they settle (never half-typed invalid ones). First visit defaults to the freelancer's **Interested fields**; an emptied state stays empty. Filters survive opening a job and coming back (in-memory store) and a full reload (server) |

## 2. Dependencies that are NOT available (shown as such in the UI)

| PRD item | Status | Why |
|---|---|---|
| **Near me 5/10/25/50 km** | Disabled, with an explanation; radii visible but disabled | Jobs have no location column: the PostGIS `work_location` is a separate, approved migration (decision Q-09). No device-location dependency is installed either. Without both, distance cannot be computed honestly |
| **Sort: Nearest** | Disabled, with an explanation | Same reason. No distance is shown or invented |

Location is never requested, stored, saved in preferences (a database trigger refuses coordinate keys; a test checks the app never writes one), logged or sent to analytics (the app has no analytics). City and Remote filtering are the working location filters. To enable Near me later: approved migration adding `jobs.work_location geography(Point)` (city-level or approximate), a `p_near`/`p_radius_km` argument to `search_open_jobs`, an explicit user-initiated location request (coordinates kept in memory only), and enabling the existing disabled controls.

## 3. Server side (migration `20261128100000_job_discovery.sql`)

- `search_open_jobs(...)`: filtering, search, counting, sorting and paging in one **SECURITY INVOKER** function (row-level security still decides visibility); limit capped at 50, offset capped; validates `pay_type_required`, `invalid_pay_range`, `invalid_sort`, `invalid_posted_within`, `city_and_remote_conflict`. Freelancers only (others get `not_found`).
- `get_job_detail(job)`: the job as a freelancer may read it (open jobs, or jobs they applied to), with the company's honest badge and the scope revisions an applicant may read. No GSTIN, phone, e-mail or address is returned.
- Uses the planned indexes (open feed, taxonomy, pay, deadline, city). Text search uses the existing `search` tsvector plus substring matching; substring matching is not index-assisted, which is acceptable at MVP scale (add `pg_trgm` indexes if the data grows).
- Pagination is offset based (stable ordering `published_at, id`; pay sort adds the pay top). Keyset pagination can replace it if very deep paging matters.

## 4. Tests

| Where | What |
|---|---|
| pgTAP 14 (harness: 48 + 611 assertions) | open/unexpired only (not draft, closed, expired); each filter alone; combined filters and changing one; unlike pay types never compared; wildcards; search by title, skill, company; sort; pagination (page size, total independent of page size, walk every job once, page cap); detail visibility and no private company data; company and anon refused; saved filters own-row only and coordinates refused |
| `npm run test:lib` (91) | filter validation, search arguments (no location), chips (every filter removable, industry removal drops roles, clear all), saving/parsing (junk, coordinates, repaired invalid combinations), first-visit defaults, the filter store (defaults vs saved, debounced latest-only save, invalid not saved, state survives navigation, user switch, clear all), feed/detail parsers (honest badge text, no private data), static scans (no location APIs, no hardcoded feed, no analytics, no logging of queries) |
| Browser (mock backend, desktop and 375px) | defaults from Interested fields, 45+ jobs paged, every filter and combination with live counts, chips and Clear all, validation, pay-type rules, role dependency, disabled Near me/Nearest, detail and back with filters kept, full reload persistence, offline error/retry, empty state, bottom sheet draft/apply/clear |

## 5. Not verified / open

- Real Supabase project and devices; the mock mirrors the function but is not the database.
- The Apply action belongs to the application flow (next task). The detail page shows the job, whether you already applied, and whether it still accepts applications.
- Near me / Nearest (section 2). Job role search is client-side over the roles of the selected industries (small reference table).
- Saved jobs, match insights and notifications are separate tasks.
