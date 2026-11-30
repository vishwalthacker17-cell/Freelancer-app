# Company application pipeline

Scope: Prompt 16. Implemented and tested locally (database harness, Node tests, mock backend in the browser at desktop and 375px). Not run against a hosted Supabase project.

## 1. Applicant list (`/company/jobs/[jobId]/applicants`)

- Server function `list_job_applicants` (owning company only; everyone else gets `not_found`). **Order is applied date, newest first. There is no score, rank, percentage or "match" anywhere** (a static test scans the payload).
- Row: display name, headline, **skills the job asked for** (the applicant's submitted skills that appear in the job's skill list), an experience line (their own summary, else "N roles listed · latest: ..."), work-sample availability ("N work samples shared" / "No work samples shared"), city, applied date, status.
- Tabs use the exact PRD labels **Applied, Viewed, Shortlisted, Rejected, Hired** (plus All) and show the real count for each. `?status=applied` opens a tab directly (used by Company Home). Empty states are specific to the tab and to whether the job is still open. A banner explains when all openings are filled.
- Pages of 25; "Load more".

## 2. Applicant detail

Unchanged privacy rules from the earlier prompt: the submitted snapshot only, labelled "Freelancer supplied"; summary, skills, experience and work samples come **before** the CV and phone; no account e-mail, age, PAN or verification data. The submitted CV and phone are shown only because the application is to a job this company owns (the database returns `not_found` otherwise). Opening an Applied application records **Viewed** once.

## 3. Status actions

| Action | Allowed from | Rule |
|---|---|---|
| Viewed | Applied | recorded automatically on first open (`open_application`) |
| Shortlist | Viewed | `update_application_status` |
| Reject | Applied, Viewed, Shortlisted | **confirmation**, optional reason (visible to the applicant) |
| Hire | Applied, Viewed, Shortlisted | **confirmation**; `hire_applicant` is atomic and idempotent |

The database enforces all of it, for every caller (`applications_guard` trigger). Every change writes an append-only history row with the **actor** (`auth.uid()`), the **time** and an optional reason, and notifies the freelancer (Job Offers shows the new status). A freelancer, another company and anonymous callers cannot change a status. A one-opening job cannot hire a second person (`job_not_open` once filled; multi-opening jobs fill up to `openings`). Retrying a hire returns the same project; there is one project per hired application.

## 4. After Hired: project workroom

Hiring already creates the linked project, once, in state **Setup**. The detail screen then shows **Project workroom** with the state and an **Activate project workroom** button that asks for confirmation and calls `set_project_state(project, 'active')` (owner only; invalid moves are refused). An **Open project workroom** button then opens the shared workroom (see [WORKROOM.md](WORKROOM.md)).

## 5. Private employer notes

`employer_private_notes` (owner company only by RLS and column grants; migration 4/8, unchanged). The client reads, inserts and deletes its own company's notes directly under that RLS; the applicant detail payload and every freelancer function never include notes, and freelancers have no grant or policy on the table. Up to 2000 characters each, 50 listed per application.

## 6. Company Home

`list_my_jobs` now also returns `new_count` (applications still Applied). Each non-draft post shows state, deadline, "N applications · M not yet viewed · H of O openings filled", **View applicants**, **New (M)** (opens the Applied tab) and **Manage post**.

## 7. Tests

| Where | What |
|---|---|
| pgTAP 16 (harness: 48 + 736) | counts and rows for the owner; no ranking/e-mail/age/PAN/phone/file reference in the list; Viewed then Shortlisted with actor, reason and time; Applied cannot be shortlisted directly or moved back; notes added/read by the owner, invisible to Company A and to the freelancer, not in the detail payload; Company A cannot list, open, reject, hire or read the project; the freelancer cannot change their own status and sees Shortlisted and the notifications; hire, retried hire (same project, one row), project Setup then Active, a hired application cannot be rejected; anon refused |
| `npm run test:lib` (99) | list parsing, exact labels, evidence lines, no ranking field, home counts |
| Browser (mock backend, desktop and 375px) | home counts and deep links; list order and tabs; detail section order; Viewed on open; note saved; Shortlist; Hire needs a confirmation; project Active after confirmation; `?status=applied`; API checks: Company B 404 on every function, freelancer cannot change status, retry hire returns the same project, second hire refused, hired cannot be rejected |

## 8. Not verified / open

- Real Supabase project and devices; the mock mirrors the functions but is not the database.
- The workroom was added later; see WORKROOM.md.
- No team accounts: only the company owner can review applicants.
- Hiring is not "unlimited": one-opening jobs are filled by the first hire; multi-opening jobs use `openings`.
- Notifications are stored in-app; no e-mail or push.
