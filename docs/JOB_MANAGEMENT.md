# Company job management

Scope: Prompt 13 (IMPLEMENTATION_MAP JP-01..JP-14, CD-02; blueprint 3.3, 5.4). Implemented and tested locally; not run against a hosted Supabase project.

## 1. Screens

| Route | What |
|---|---|
| `/company/home` | **Your Posts**: tabs All / Draft / Open / Closed / Filled with real counts, deadline, real application count, "deadline passed, not accepting applications" for expired open posts, empty state ("Post your first job"), pagination |
| `/company/post/new`, `/company/post/[jobId]` | **Add Post wizard**, 6 steps with progress: The work, Deliverables, Skills and field, Pay and type, When and where, Preview and publish. Field-level errors; each step saves the draft on the server; resume later; "Save draft and exit" |
| `/company/jobs/[jobId]` | **Manage a post**: preview of the *saved* job card, details, real application count, View applications, Edit (draft, or open with no applicants), Close (confirmation), Delete draft (confirmation), recorded scope changes |
| `/company/jobs/[jobId]/applicants...` | existing applicant list and detail (Prompt 12); stay accessible after the job closes |

Required PRD fields (marked `*`): title, description, deliverables, industry and role (shared taxonomy, role must belong to the industry), required skills from the controlled catalogue, experience level, job type, pay type and amount or range in ₹, location (city or Remote), deadline. Optional and labelled so: acceptance criteria, tools, revision expectations, start date, duration, working hours/time zone, preferred skills, number of openings.

## 2. Rules and where they are enforced

| Rule | Enforcement |
|---|---|
| Only the owning company reads/edits/publishes/closes a job | Every function checks `owns_company` and answers `not_found` otherwise; direct table writes are limited to drafts (RLS) |
| Pay > 0 integer paise, valid range, ₹ only | UI (rupees <-> paise) and DB CHECKs (`currency = 'INR'`, positive, range shape) |
| Role belongs to the industry | Composite FK `(role_id, industry_id)` |
| Skills only from the controlled list | `job_skills_guard` (active skills only); a missing skill can be **suggested** (pending moderation) but cannot be attached until approved |
| Remote and city consistent | `save_job_draft` raises `remote_city_conflict`; the form clears the city when Remote is chosen; `job_publish_issues` reports it |
| Deadline valid and in the future at publish | `jobs_guard` + `publish_job` (`deadline_must_be_in_the_future`); the form validates a real `YYYY-MM-DD` and stores end of day India time |
| Verification policy before publishing | `company_can_publish` in `publish_job` and `jobs_guard` (demo verification never counts in production); the wizard shows the state and a link to GST verification; Publish needs an explicit second confirmation |
| Missing/conflicting details shown before publish | `job_publish_issues()` (server list) plus the same checks in the form; `get_my_job` returns them |
| Idempotent create | `client_request_id`: a retried create returns the same draft |
| Closed, filled and expired jobs reject applications | `apply_to_job` (`job_not_open`); they also leave `job_feed` |
| Existing applications survive closing | Applicant list/detail work for any job state |
| Do not silently rewrite what applicants saw | See section 3 |

## 3. Scope changes after applicants exist (auditable)

Once any application exists, `jobs_guard` locks the **core terms** (title, description, pay, industry/role, job type, experience level, location) and the required/preferred skills: change them by closing the job and posting a new one. The **scope terms** (deliverables, acceptance criteria, duration, start date, working hours, tools, revision policy, deadline) can only change through `revise_job_scope(job, changes, reason)`, which requires a reason, records old -> new values and the actor in the append-only `job_scope_revisions`, notifies applicants (`job_scope_changed`), and refuses to shorten the deadline. Applicants and the owner can read the revisions; nobody else can. A direct table update of a scope field is refused ("must be recorded as a revision").

## 4. Preview equals saved

The job card is one shape (`JobCard`) built by the same function from the form (preview) and from the saved record (manage page, and the same values the `job_feed` view returns). Tests compare both in Node (form -> saved -> card is identical) and in the database (`job_feed` row equals the saved job field by field).

## 5. Tests

| Where | What |
|---|---|
| pgTAP 13 (harness: 48 + 552 assertions) | A creates/edits/closes; draft idempotency; issue list; remote/city, negative pay, range, taxonomy, pending/invented skill and enum validation; B and freelancers blocked from read/edit/publish/revise/close/delete; unverified (and demo-only) company blocked in production; card equals saved record; locked core terms and recorded revisions (reason, no changes, shortening, append-only, visibility to applicant only); closed, expired and filled jobs reject applications; applications stay accessible after close; draft delete rules; anon has no execute |
| `npm run test:lib` (81) | money and date handling, per-step validation, payload (only valid fields), preview == saved card, record round trip, parsers, no invented urgency/social proof, writes only through the reviewed functions |
| Browser (mock backend, desktop and 375px) | list empty state, full wizard with every validation, skill picker (search, preferred, suggestion stays pending), preview, explicit publish, saved card, list/tabs/counts, locked terms and recorded revision with reason/deadline rules, close with confirmation, applicants after close, new application rejected, Company B blocked on every URL, production gate in the preview, draft resume and delete, editing an open post without applicants |

## 6. Not verified / open

- Real Supabase project and devices; the mock mirrors the functions but is not the database.
- Posts past their deadline stay "Open" until the owner closes them (they are excluded from the feed and refuse applications); an automatic close job is not built.
- Near-duplicate warning (JP-14, P1) and AI drafting (P2) are not built; duplicate *submits* are covered by the request id.
- No team accounts: if added, `owns_company` must be extended deliberately.
- The freelancer-facing discovery/detail screens are a later prompt; this prompt only guarantees what they will read.
