# Job detail, apply, saved jobs, reports and Job Offers

Scope: Prompt 15 (PRD apply flow, AR-*, SJ-*). Implemented and tested locally; not run against a hosted Supabase project.

## 1. Job detail (`/freelancer/jobs/[jobId]`)

Shows: title; company name with a **View company profile** link and the company's honest verification state (demo is never "verified"); the work (description); deliverables, acceptance criteria and revision expectations when supplied; required and preferred skills (and tools); industry and role; pay with its basis in ₹; job type; experience; city or Remote; deadline, **published date**, expected duration, start date and working hours (all "Not provided" when absent); scope revisions an applicant may read. Actions: **Apply** (or "View your application" once applied, or a disabled "Not accepting applications"), **Save job / Unsave**, **Report job**. The company page (`/freelancer/companies/[companyId]`) reads only the public company view: no GSTIN, phone, e-mail or address.

## 2. Apply flow (PRD steps, enforced by the database)

| Step | Where |
|---|---|
| 1 Authenticated freelancer | `application_preview` / `apply_to_job`: freelancer role only |
| 2 Job open and deadline not passed | re-checked at submission, against the authoritative row (`job_not_open`); a stale screen cannot bypass it |
| 3 Onboarding / PAN policy | the configured policy (`require_pan_verified_to_apply`, default on): verified, or demo verification only outside production. A pending or unavailable verification **blocks** applying with a link to the PAN step; nothing bypasses it |
| 4 Show the CV/profile version that will be sent | the preview lists exactly what the company will receive (name, headline, city, skills, experience entries, non-private portfolio items and file counts, phone, the CV file) and what it will **not** (PAN/verification, age, account e-mail, private items). Same builder as the stored snapshot |
| 5 Optional note | up to 1000 characters |
| 6 Final confirmation | "&lt;Company&gt; will receive the professional information and CV listed above... You can only apply to a job once." |
| 7-8 Submit; status Applied | `apply_to_job` stores the application, the CV reference and an immutable snapshot; the status is always `applied`, set by the server. Clients have no write access to applications |
| 9 Success; shown under Job Offers | success screen with a link; Job Offers lists it with the exact status words |

Integrity: one application per job and freelancer (unique constraint, plus a helpful message in the UI); clients cannot set `viewed`/`shortlisted`/`rejected`/`hired` (no write grants; the company functions are the only path); a later profile or CV change never alters the stored snapshot or the CV version of an existing application; other people's applications and files are unreachable (own-row RLS, `get_my_application` is own only). `profile_incomplete` is a new, explicit refusal instead of a null-snapshot failure.

## 3. Saved jobs

`save_job` / `unsave_job` (own rows only; direct writes refused). Only **open, unexpired** jobs can be saved. A saved job that later closes, fills or expires is **kept and labelled** (Closed / Filled / "Expired: deadline passed") and is not linked to a detail page it can no longer open; the owner can remove it. The list is paginated; at most 200 saved jobs.

## 4. Reports

`report_job(job, reason, details)`: a reason (misleading, inappropriate, discriminatory, spam or duplicate, other) and optional details (cut to 500 characters). The caller must be able to see the job; one report per person per job (`already_reported`); only the reporter and admins can read reports; the company is not told who reported. An audit event is written without any text. **A moderation screen to review reports is not part of this task** (the data and the admin read policy exist).

## 5. Tests

| Where | What |
|---|---|
| pgTAP 15 (harness: 48 + 689 assertions) | first application succeeds and is `applied`; the second is blocked; exactly one row; status cannot be inserted or changed by the client; closed, expired, draft and filled jobs refuse applications; unverified freelancer refused; the preview shows CV and snapshot without e-mail/age/PAN and explains blockers; later profile/CV edits leave the snapshot and CV untouched; the company receives only permitted data and another company is refused; the application appears in Job Offers for its owner only; saved jobs (open only, idempotent, own only, historical labels, direct writes refused); reports (one per job, bounded, own only, admin reads); anon cannot execute |
| `npm run test:lib` (97) | preview shows exactly what is sent and never PAN/age/e-mail; blockers have next steps; note/report bounds; saved/offers/detail parsers with honest labels; the client never sends a status or writes these tables directly; a final confirmation exists |
| Browser (mock backend, desktop and 375px) | detail contents and buttons, save/unsave, company page without private data, report (reason required, duplicate refused), full apply flow with the exact "what is sent" list, confirmation before anything is stored, success, Job Offers and its detail, duplicate in UI and API, status not changeable by the client, company sees permitted data only, company actions appear as status and message, closed/expired refused, a stale screen refused after the job closes, saved list labels, unverified freelancer blocked, another freelancer cannot see or open the application |

## 6. Not verified / open

- Real Supabase project and devices; the mock mirrors the functions but is not the database.
- **No moderation screen** for job reports and no notification to moderators yet.
- The project workroom opens from a hired application ("Open project" appears when one exists); building it is a later task.
- Whether PAN verification should stay mandatory to apply is a product decision (D-04); it is currently the database default, so a freelancer whose PAN provider is unavailable cannot apply in production. Nothing bypasses it.
