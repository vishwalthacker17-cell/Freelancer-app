# Security tests

Covers the database implementation in `supabase/` (see `supabase/README.md`). Two layers:

1. **Automated** (`supabase/tests/database/*.test.sql`): 39 structural + 285 behavioural assertions, every rule below has at least one.
2. **Manual** (this document): the same rules checked through the real API/Studio with real sessions, to be run on a **local** Supabase stack first and then on the shared dev project after the backend owner applies the migrations.

> Status: automated tests pass in the PGlite harness (with and without `seed.sql`) and five deliberate weakenings were caught. They have **not** yet been run with real pgTAP/Supabase (no Docker or CLI in the authoring environment). Treat the manual run on a real stack as a required gate.

## Running the automated tests

```powershell
supabase start ; supabase test db          # authoritative, local stack
cd supabase/tests/harness ; npm install ; npm test   # quick PGlite check, no Docker
```

## Test identities (fictional; never use real data)

| Id | Role | Notes |
|---|---|---|
| **FA** | Freelancer A | demo-verified, has a CV, applies to Company A's job |
| **FB** | Freelancer B | demo-verified, has a CV and a portfolio item |
| **CA** | Company A owner | demo-verified company with an open job |
| **CB** | Company B owner | demo-verified company with an open job |
| **NP** | Freelancer C, a non-project user | applies but is never hired |
| **MOD** | Admin/moderator | role set only through a server (SQL) path |

Create them locally by signing up through the Auth API with `{"data": {"account_type": "freelancer" | "company", "display_name": "..."}}`. `account_type: "admin"` must fail. Promote MOD with SQL as the project owner: `update public.profiles set role = 'admin' where id = '<uuid>'` (never from the client). Set the local environment for demo verification: `update public.app_settings set value = '"development"' where key = 'environment'; update public.app_settings set value = 'true' where key = 'allow_demo_verification'; insert into public.app_settings(key,value) values ('min_freelancer_age','18') on conflict (key) do update set value = excluded.value;` (**local only**), then mark demo verification as the server: `update public.freelancer_verifications set state='demo_verified', is_demo=true, provider='demo-sandbox' where freelancer_id = '<uuid>'` (same for `company_verifications`).

**Calling the API as a user**: sign in to get that user's JWT, then use it as the bearer token against the local REST/RPC endpoints, or in the SQL editor use
`set local role authenticated; select set_config('request.jwt.claims', '{"sub":"<uuid>","role":"authenticated"}', true);` and `reset role;` to go back.

## Manual test matrix

Legend: **P** positive (must succeed), **N** negative (must be refused or return no rows). "Refused" means a 401/403/42501-style error or an empty result; none may succeed. Automated coverage in parentheses refers to the descriptions in the test files.

### A. Identity, roles and verification state
| ID | As | Action | Expected | Type |
|---|---|---|---|---|
| MT-01 | anon | Sign up with `account_type: admin`, or with no type | Signup fails | N |
| MT-02 | FA | Sign up as freelancer, then `PATCH /profiles` setting `role: 'admin'` | Refused (no column privilege) | N |
| MT-03 | FA | Edit own `display_name` | Succeeds | P |
| MT-04 | FA | `PATCH` another user's profile (FB) | No rows changed; FB unchanged | N |
| MT-05 | FA | Update/insert own `freelancer_verifications` (state `verified`) | Refused | N |
| MT-06 | CA | Update/insert own `company_verifications` (state `verified`) | Refused | N |
| MT-07 | FA | Read own verification row | Sees only own state (`not_started`/`demo_verified`), no provider reference | P |
| MT-08 | CA | Change `companies.owner_id` to CB's id; create a second company; create one owned by CB | All refused | N |
| MT-09 | FA | Create a company, or a job | Refused (role) | N |
| MT-10 | FA | Onboard with age below the configured minimum / invalid phone | Rejected | N |
| MT-11 | anon | Read any table/view/RPC (`jobs`, `job_feed`, `profiles`, `apply_to_job`) | Refused | N |
| MT-12 | any | Inspect schema for a PAN column; search `result_meta`/logs for a test PAN after a verification run | No such column, no raw PAN anywhere | N |

### B. Companies, jobs and the publication gate
| ID | As | Action | Expected | Type |
|---|---|---|---|---|
| MT-20 | CA | Create a draft job, then `publish_job` (needs required skill, complete fields, demo-verified company, non-production) | Job becomes `open` | P |
| MT-21 | CA | `insert` a job with `state: 'open'`, or `PATCH state`/`hires_count` | Refused | N |
| MT-22 | CU (unverified company) | `publish_job` | `company_not_verified` | N |
| MT-23 | CA | Set `environment` to production, `publish_job` with only demo verification | Refused | N |
| MT-24 | CB | `publish_job`, `close_job`, `PATCH`, `DELETE` on CA's job | Refused / no rows | N |
| MT-25 | CA | See own jobs only (CB's jobs absent) | Only A's rows | P/N |
| MT-26 | CA | Retry job create with the same `client_request_id` | Second insert refused | N |
| MT-27 | CA | Pay range with min > max; deadline in the past on publish; pending skill attached | Rejected | N |
| MT-28 | CA | Edit title/pay of a job that already has applications | Refused ("terms are locked") | N |
| MT-29 | FA | Browse `job_feed` | Only open, unexpired jobs; no draft/closed/expired | P/N |
| MT-30 | FA | `select gstin`/`owner_id` from company views/tables | Column absent/refused; public views expose no private fields | N |

### C. Applications and employer access to CV/contact
| ID | As | Action | Expected | Type |
|---|---|---|---|---|
| MT-40 | FA | `apply_to_job` on an open job | Application created with status `applied`; snapshot stored | P |
| MT-41 | FA | Apply again (and concurrently / double tap) | Second attempt refused (`already_applied`) | N |
| MT-42 | FA | Apply to closed, filled, or expired job | `job_not_open` | N |
| MT-43 | CA | Apply to a job | Refused (freelancers only) | N |
| MT-44 | FA | Apply without verification state / without a CV | `verification_required` / `cv_required` | N |
| MT-45 | FA | Direct `insert`/`update`/`delete` on `applications` (e.g. `status: hired`, `viewed`, `shortlisted`) | Refused | N |
| MT-46 | CA | Read applications/snapshots/CV record for its job | Visible, contact in snapshot | P |
| MT-47 | CB | Read CA's applications, snapshots, CV records, employer notes | Zero rows | N |
| MT-48 | CA | Read `freelancer_private` or a profile of a freelancer who did **not** apply | Zero rows (unless the profile owner chose `logged_in`/`public`; private data never) | N |
| MT-49 | FA | Edit profile after applying | Existing snapshot unchanged | P |
| MT-50 | CA | `open_application` twice | `viewed` once; history has exactly one viewed event | P |
| MT-51 | CA | Reject; then try to shortlist/hire the rejected applicant | Second step refused (terminal) | N |
| MT-52 | CA | `update_application_status` with `hired` or `viewed` | Refused (dedicated functions) | N |
| MT-53 | FA | Read own application history and status | Visible; **no** employer private notes | P/N |
| MT-54 | CB | Insert a note on CA's application | Refused | N |

### D. Hiring and projects
| ID | As | Action | Expected | Type |
|---|---|---|---|---|
| MT-60 | CA | `hire_applicant` | Application `hired`, job `filled` at capacity, exactly one project | P |
| MT-61 | CA | Retry the same hire | Same project returned; no duplicate | P |
| MT-62 | CA | Hire a second applicant on a one-opening job (also try two parallel calls) | One succeeds only; the other `job_not_open`/`no_openings` | N |
| MT-63 | FA/FB/CB | `hire_applicant` | Refused | N |
| MT-64 | any | Insert/update `projects` directly; change `scope_snapshot` | Refused | N |
| MT-65 | FA, CA | Read the project | Visible to the hired freelancer and the owning company only | P |
| MT-66 | FB, NP, CB, MOD | Read the project, its tasks, files, messages, activity | Zero rows | N |

### E. Workroom
| ID | As | Action | Expected | Type |
|---|---|---|---|---|
| MT-70 | CA | Create tasks/milestones/deliverables for the project; assign a task to FA | Succeeds | P |
| MT-71 | CA | Assign a task to an outsider (FB) | Refused | N |
| MT-72 | FA | Create a task or change an assigned task's title/due date | Refused; may only change **status** along allowed transitions | N |
| MT-73 | FA | Skip a task state (`in_progress` to `done`) | Refused | N |
| MT-74 | FA | `submit_deliverable` (file or https link) | New immutable version | P |
| MT-75 | FA | Submit again while awaiting review | Refused | N |
| MT-76 | CA | `review_deliverable` with `changes_requested` and no/short feedback | Refused | N |
| MT-77 | CA | Request changes with feedback, FA submits v2, CA approves v2 | v1 + feedback remain; v2 approved | P |
| MT-78 | FA/CB | Review a deliverable | Refused | N |
| MT-79 | any | Update/delete a version, review, activity row or status-history row | Refused (append-only), including with a server session | N |
| MT-80 | FA | Soft-delete a file referenced by a version | Refused | N |
| MT-81 | FA | Insert activity or notifications by hand | Refused | N |
| MT-82 | FA, CA | Post messages; edit own; edit the other party's | Own only | P/N |
| MT-83 | FB | Post/read messages, register files | Refused / none | N |
| MT-84 | CA | Complete the project; then add task, message, file, or reopen | All refused (read-only) | N |

### F. Storage
Use the Storage API with each user's JWT (local stack first).

| ID | As | Action | Expected | Type |
|---|---|---|---|---|
| MT-90 | FA | Register a `cv_versions` row, then upload to exactly that path in `cvs` | Succeeds | P |
| MT-91 | FA | Upload to a path never registered, or into FB's folder | Refused | N |
| MT-92 | FA | Download own CV; list the bucket | Own file only | P/N |
| MT-93 | FB | Download/list FA's CV | Refused/empty | N |
| MT-94 | CA | Download FA's CV after FA applied to CA's job | Succeeds (signed URL) | P |
| MT-95 | CB | Download the same CV | Refused | N |
| MT-96 | CA | Download a CV of someone who never applied | Refused | N |
| MT-97 | anon | Any read/write on private buckets; guess a path | Refused | N |
| MT-98 | FA | Overwrite, rename or delete an uploaded CV | Refused (no update/delete policy) | N |
| MT-99 | FB | Portfolio: CA reads the file that was in the applicant snapshot; not the private one | Shared file yes, private no | P/N |
| MT-100 | FA | Upload to `project-files`/`deliverables` after registering the path; then try an unregistered path | Registered OK; unregistered refused | P/N |
| MT-101 | FB, CB | Read or upload to a project they do not belong to; reuse a registered path | Refused | N |
| MT-102 | CA | Upload a company logo to its own `{company_id}/` folder; to B's folder; to a non-uuid folder | Own OK; others refused | P/N |
| MT-103 | any | Upload an executable/HTML/SVG or an oversize file | Refused by bucket mime/size limits | N |
| MT-104 | CA | After completion, upload new project files | Refused | N |

### G. Notifications, preferences and moderation boundary
| ID | As | Action | Expected | Type |
|---|---|---|---|---|
| MT-110 | CA | Receives `new_application`; FA receives status changes | Correct recipients only; retried events do not duplicate | P |
| MT-111 | FB | Read CA's/FA's notifications | Only own | N |
| MT-112 | FA | Edit notification title; create notifications; mark own as read | Only `read_at` allowed | P/N |
| MT-113 | FA | Save filters with `lat`/`lng` keys | Refused (no precise location persisted) | N |
| MT-114 | MOD | Read profiles and `audit_events` | Allowed | P |
| MT-115 | MOD | Read applications, `freelancer_private`, `company_private`, projects, messages | Zero rows (no default access to private data) | N |
| MT-116 | FA/CA | Read `audit_events` | Zero rows | N |
| MT-117 | suspended user | Apply / create content | Refused | N |

### H. Forging identity
| ID | As | Action | Expected | Type |
|---|---|---|---|---|
| MT-120 | FA | Insert rows with `freelancer_id`, `uploader_id`, `author_id`, `created_by` or `owner_id` set to another user | Refused | N |
| MT-121 | any | Call any RPC with another user's id as a parameter | No RPC accepts a user id; identity is `auth.uid()` | N |
| MT-122 | forged JWT sub / unknown user | Any select/RPC | Empty / refused | N |
| MT-123 | any client | Execute `notify`, `build_application_snapshot`, `log_activity` | Refused (not granted) | N |


### I. Freelancer onboarding, CV and PAN
| ID | As | Action | Expected | Type |
|---|---|---|---|---|
| MT-130 | FA | Submit step 1 empty; with age below the configured minimum; with an invalid phone; with a full address as city | Field-level errors; nothing stored | N |
| MT-131 | operator | Unset `min_freelancer_age`, then open step 1 | "Sign-up is not open yet"; Save disabled; the database also refuses to store an age | N |
| MT-132 | FA | Complete steps 1-5 and reload mid-way; open a later step by URL | Resumes at the first incomplete step; cannot skip ahead | P/N |
| MT-133 | FA | Upload a renamed `.exe` as `.pdf`, a `.txt`, a 6 MB PDF | Rejected before any record is created | N |
| MT-134 | FA | Upload while storage fails, then Retry | The same registered record is reused; one CV, one object | P |
| MT-135 | FA | Replace the CV after applying to a job | Old version kept; the application still references the CV it sent | P |
| MT-136 | FA | Preview own CV | 60-second signed link; a tampered token is refused | P/N |
| MT-137 | FB / CB / CA (not applied to) | Read FA's CV record or file; list the bucket | Refused / empty (pgTAP: 11b, 6, 10) | N |
| MT-138 | FA | PAN step with no provider configured | "Verification unavailable / pending setup"; the PAN is **not** sent; onboarding can finish; never shown as verified | P |
| MT-139 | FA | Type a PAN in the local-only box | "Format checked, not identity verified"; no network request, nothing stored | P/N |
| MT-140 | FA (demo mode, non-production) | Submit without consent; with an invalid format; with a real-looking PAN; with each `DEMP...` value | Consent/format errors; real-looking value refused locally; outcomes labelled "Demo only"; never "Verified by provider"; field cleared after sending | P/N |
| MT-141 | FA | Make 6 attempts in an hour | Rate limited | N |
| MT-142 | any | After any PAN submission, search: all tables, auth metadata, Storage, request URLs, browser storage, console, page, function logs | The PAN appears nowhere | N |
| MT-143 | FA | Call `freelancer_verifications` / `consent_records` writes directly | Refused (no grants) | N |
| MT-144 | CA | Read FA's phone, age, PAN state or profile before FA applied | Refused / empty | N |

### J. Company onboarding and GST verification
| ID | As | Action | Expected | Type |
|---|---|---|---|---|
| MT-150 | CA | Submit the company form empty; with an invalid GSTIN (wrong check character); with a bad email/phone; a street address as city | Field-level errors on every required field; nothing stored | N |
| MT-151 | CA | Type a well-formed GSTIN | Badge reads "Format checked, not verified" and the helper says format check only | P |
| MT-152 | CA | Skip the optional profile step; add a non-https website or 6 links | Skip works; invalid values refused (DB CHECK as well) | P/N |
| MT-153 | CA | GST step with no provider configured | "Verification unavailable / pending setup"; GSTIN not sent; onboarding can finish; publishing stays off | P |
| MT-154 | CA (demo, non-production) | Submit without consent; then with each `99DEMO…` GSTIN | Consent error; outcomes: demo verified (labelled demo only), failed (not found / inactive / name mismatch), pending, needs support; never "Verified" | P/N |
| MT-155 | CA | Provider down (adapter error) and function unreachable | "Nothing was marked as verified"; stored state is needs support / unchanged; never success | N |
| MT-156 | CA | Change company name or GSTIN after a result | Verification resets to Not submitted; publish permission removed (pgTAP 11c, harness) | P |
| MT-157 | CA | Change name/GSTIN while pending (UI and direct RPC) | Refused with `verification_in_progress` | N |
| MT-158 | CA | Production setting + demo-verified company: open Add Post and call `publish_job` | Gate says cannot publish; `publish_job` refuses (pgTAP 11c) | N |
| MT-159 | CB | Update CA's company, `owner_id`, logo path; write any verification column; read `company_private` / `company_verifications`; upload into CA's logo folder | Refused or zero rows changed; CA unchanged (pgTAP 11c, mock) | N |
| MT-160 | CB | Register with CA's GSTIN | `gstin_already_registered`; no data about CA revealed | N |
| MT-161 | FA | Call `save_company_details` or `verify-gst` | Refused (company role only) | N |
| MT-162 | any | After any GST submission, search: all tables except `company_private`, URLs, logs, audit events, the public view | The GSTIN and the provider's business name appear nowhere | N |
| MT-163 | FA | Read `company_public` / job cards | No GSTIN, phone, email or address | N |

### K. Freelancer profile, skills, experience and portfolio
| ID | As | Action | Expected | Type |
|---|---|---|---|---|
| MT-170 | FA | Add, edit, reorder, archive, restore and delete experience and portfolio items (delete asks for confirmation) | Own items only change; delete removes the item and its files | P |
| MT-171 | FB | Read, edit, delete, tag, attach media to, upload into the folder of, sign a link for, or reorder FA's items | Empty / refused / no change (pgTAP 11d) | N |
| MT-172 | FA | Save an outcome without ticking the substantiation box; a non-https link; a 7th file; a 51st project | Refused in the form and in the database | N |
| MT-173 | FA | Upload a renamed `.exe` as `.png`, a `.txt`, an 11 MB image | Rejected before any record is created | N |
| MT-174 | FA | Make the upload fail, then retry | No record without a file; one record and one object after the retry | P |
| MT-175 | CA | Fetch FA's profile while it is application-only; after FA sets it to companies | `NULL`, then only visible, non-archived items; no phone/email/age/PAN/CV | N/P |
| MT-176 | FA | Set a sample to private after it was visible | It disappears from the company view and its file stops being readable | P |
| MT-177 | FA | Open the empty portfolio and the preview with no visible items | Clear empty states with a next step | P |
| MT-178 | any | Search the UI, DOM, URLs and console for a portfolio storage path | Never shown or logged (links are 60-second signed URLs for the owner only) | N |
### L. Employer-facing applicant detail
| ID | As | Action | Expected | Type |
|---|---|---|---|---|
| MT-180 | CA | Open the applicant list and an applicant of its own job | Newest first; full detail in the required order; first open records Viewed once | P |
| MT-181 | CB | Open CA's applicant list, detail, CV or portfolio file links; call open/shortlist/reject/hire | `not_found` / 404; nothing changes | N |
| MT-182 | CA | Use an id of a freelancer who never applied, a random id, a mismatched job id in the URL | Identical `not_found`; their CV is unreadable | N |
| MT-183 | CA | Check the detail for e-mail, age, legal name, PAN/verification, private notes, storage paths | None present or visible | N |
| MT-184 | FA | Upload and select a new CV after applying; CA reopens the detail | CA still gets the submitted version | P |
| MT-185 | FA | Call the employer detail/list functions; read applications, snapshots, history | Refused; only own rows | N |
| MT-186 | CA | Try shortlist on an unopened or rejected application; hire a rejected one or on a filled job | Buttons absent and the server refuses | N |
| MT-187 | CA | Look for any score, rank, percentage, fit label or generated text; missing data | None; gaps read "Not provided" | N |
### M. Company job management
| ID | As | Action | Expected | Type |
|---|---|---|---|---|
| MT-190 | CA | Create a draft, retry the same request, finish the wizard, publish with confirmation | One draft; publish only after the explicit second confirmation | P |
| MT-191 | CA | Negative or zero pay; max below min; a role from another industry; remote plus city; a past deadline; an invented or pending skill | Refused with field-level messages and by the database | N |
| MT-192 | CB | Read, edit, publish, revise, close or delete CA's job (functions, URLs, direct table calls) | `not_found` / no rows changed | N |
| MT-193 | FA | Create a job, list posts | Refused (company accounts only) | N |
| MT-194 | CU / demo-verified | Publish in a production setting | `company_not_verified`; the preview explains and links to GST verification | N |
| MT-195 | CA | Compare the preview card with the saved post and the feed row | Identical | P |
| MT-196 | CA | After an applicant exists: change title, pay, location, skills, deliverables directly | Locked / "must be recorded as a revision" | N |
| MT-197 | CA | Record a scope change without a reason, with no change, shortening the deadline; then a valid one | Refused; the valid one is stored with old -> new, applicants notified and able to read it | N/P |
| MT-198 | CA | Close a post (confirm); apply as FA; open applicants | Application refused; existing applicants still visible | P/N |
| MT-199 | FA | Apply to a closed, expired and filled job | `job_not_open` each time | N |
### N. Freelancer job discovery
| ID | As | Action | Expected | Type |
|---|---|---|---|---|
| MT-200 | FA | Open Home; check the list against draft, closed and expired jobs | Only open, unexpired jobs; the count matches the query | P/N |
| MT-201 | FA | Search by title, skill and company; type `%` or `_` | Matches the right jobs; wildcards are plain text | P/N |
| MT-202 | FA | Combine industry, role, pay type with amounts, city, job type, experience and date posted; change one | Results and count follow every change | P |
| MT-203 | FA | Enter pay amounts or choose Highest pay with no pay type; min above max | Refused with an explanation; unlike pay types never compared | N |
| MT-204 | FA | Choose Remote only, then a city | Mutually exclusive; the server also refuses both | N |
| MT-205 | FA | Open Near me and Nearest | Disabled with the real reason; no location prompt, no distance | N |
| MT-206 | FA | Remove chips one by one; Clear all; remove an industry that has roles selected | Filters and count follow; the industry's roles go too | P |
| MT-207 | FA | Open a job and go back; reload the page; sign in as another freelancer | Filters kept; restored from preferences; the other user has their own | P |
| MT-208 | FA | First visit with Interested fields | Defaults are those fields (removable); an emptied state stays empty | P |
| MT-209 | FA | Go offline and refresh; reconnect and retry; empty result | Connection problem with retry; recovers; empty state offers Clear all | P/N |
| MT-210 | CA / anon | Call the search or detail functions | `not_found` / refused | N |
| MT-211 | FA | Open the detail of a draft, closed or expired job; check detail text for company GSTIN, phone, e-mail, address | `not_found` for unseen jobs; no private company data | N |
| MT-212 | FA | Try to save filters containing latitude/coordinates | Refused by the database trigger; the app never writes one | N |
### O. Apply, saved jobs, reports, Job Offers
| ID | As | Action | Expected | Type |
|---|---|---|---|---|
| MT-220 | FA (verified) | Open a job, Apply, review what is sent, add a note, confirm | Nothing is stored before the final confirmation; then status Applied, success screen, listed under Job Offers | P |
| MT-221 | FA | Apply to the same job again (UI, stale screen, direct call) | Blocked with a helpful message; exactly one application | N |
| MT-222 | FA | Apply to a closed, expired, filled or draft job; close a job while the apply screen is open, then submit | `job_not_open`; nothing stored | N |
| MT-223 | FB (unverified) | Open the apply screen; call the function | Told verification is required with a link; refused by the database | N |
| MT-224 | FA | Insert an application with a chosen status; change an existing status | Refused; status unchanged | N |
| MT-225 | FA | Edit the profile and upload a new CV after applying | The company still receives the submitted snapshot and CV version | N |
| MT-226 | CA/CB | Read the application | The owning company gets permitted data only (no e-mail, age, PAN); another company is refused | N |
| MT-227 | FB | Open or list FA's application | `not_found` / not listed | N |
| MT-228 | FA | Save and unsave; save a closed or expired job; a saved job closes later | Open only; the closed one stays, labelled; other freelancers cannot read saves | P/N |
| MT-229 | FA | Report a job; report it again; use an invalid reason; report a job you cannot see | Stored once; refused with clear messages; only reporter and moderators can read | P/N |
| MT-230 | CA | Open the applicant list of CA's own job | Newest first, exact status tabs with counts, evidence per row (skills the job asked for, experience, portfolio), no score or rank | P |
| MT-231 | CA | Open an application, then Shortlist; add a private note | Viewed on first open; Shortlisted with actor, time and history; the note is stored for CA only | P |
| MT-232 | CB | List, open, mark Viewed, shortlist, reject, hire, read project or notes of CA's application | `not_found` / no rows / insert refused | N |
| MT-233 | FA | Read employer notes; change own status; read the notes through any freelancer function | No rows; refused; notes never appear | N |
| MT-234 | CA | Reject, then Hire (UI and direct call) | A confirmation is required for each; nothing changes before it | P |
| MT-235 | CA | Move an application backwards, or reject a hired one; hire again after the job filled | Refused (`invalid transition`, `job_not_open`) | N |
| MT-236 | CA | Retry the hire (double click, direct call) | The same project is returned; one project per application | N |
| MT-237 | CA | After Hired, activate the project workroom | A confirmation first; Setup becomes Active; invalid project moves refused | P/N |
| MT-238 | FA | After shortlist and hire, open Job Offers | The new status words and the hire notification are visible | P |
| MT-239 | CA | Open Company Home | Open/Closed/Filled state, deadline, application and not-yet-viewed counts, links into the pipeline (`?status=applied`) | P |
| MT-240 | CA / FA | Hire, then open `/projects/<id>` as each | Both see the same project; the retry of a hire never makes a second project | P/N |
| MT-241 | FB / CB / FC' | Open the project, its tasks, files, activity and comments; register a file; upload to its path | `not_found` / no rows / refused | N |
| MT-242 | FA | On an assigned task: change status, title, create a task, approve a milestone | Status only; the rest refused | P/N |
| MT-243 | CA | Create tasks and milestones, reassign, change due dates, move milestone through its states | Allowed; history shows creation, reassignment and date changes; invalid jumps refused | P/N |
| MT-244 | FA / CA | Upload a valid file, a renamed executable, a file over 25 MB; force a failure then retry | Valid stored privately; others refused with a clear message; Retry completes without duplicates | P/N |
| MT-245 | FB / CB | Request a signed link or download for a project file | Refused; members only, 60-second links | N |
| MT-246 | FA / CA | Submit a deliverable (file and link), request changes, resubmit, approve | New immutable version each time; review feedback required for changes; statuses follow | P/N |
| MT-247 | CA / FA | Complete the project, then try every write | All refused (read-only); reading and downloads still work | N |
| MT-248 | CA | Add a milestone with an amount | Shown as an agreed term with the "no funds, payments or escrow" notice; invalid amounts refused | P/N |
| MT-249 | CA | Define a deliverable (format, due date, task); edit it without a reason, then with one | Reason required; a change event shows who, when, why, before/after, visible to the freelancer | P/N |
| MT-250 | FA | Submit a link to an unknown host, a `figma.com@evil` link, then a Figma link; submit a file | Unknown hosts refused; allowed link or file becomes version 1 with a timestamp | P/N |
| MT-251 | FA | Upload a deliverable file with a path-like name, a wrong type, over 25 MB; force a failure and retry | Refused with clear messages; Retry completes once | N |
| MT-252 | FB / CB | Open version 1 (page and function), review it | `not_found` | N |
| MT-253 | CA | Request changes with no feedback, then with feedback | Refused, then recorded with reviewer, time, decision, version; freelancer notified | P/N |
| MT-254 | FA | Submit version 2 after changes; try to edit or delete version 1; reuse version 1's file | Version 2 is a new row; version 1 untouched; reuse refused | P/N |
| MT-255 | CA | Approve version 2 | Confirmation repeats the payment disclaimer; approved version marked; no more versions; no edits | P/N |
| MT-256 | FA / CA | Open the history | Chronological versions, current and approved markers, version 1 feedback still readable | P |
| MT-257 | FA / CA | Send messages both ways; attach one to a task and one to a deliverable | Both parties read them; item threads show only their own; the other side is notified without message text | P |
| MT-258 | FB / CB / FA' | Read, post, edit or delete messages in a project they are not in | `not_found`; direct reads return nothing | N |
| MT-259 | FA | Edit and delete own message; try the other party's | Own only; edited flag; deleted placeholder without text | P/N |
| MT-260 | FA | Send while the server is unreachable, then retry; go offline on the page | Message stays with Retry, posted once; offline banner, recovery clears it | P/N |
| MT-261 | any | Insert, edit or delete an activity row; call the logging function | Refused | N |
| MT-262 | CA | Compare the activity feed with the actual tasks, milestones, files, versions and reviews | One event per real change; none for messages | P |
| MT-263 | CA / FA | Complete the project, then try to message, edit or delete | Refused; the discussion stays readable | N |
| MT-264 | FA / CA | Change an application status; submit an application | Only the applicant is notified of the status; only the owning company of a new application | P/N |
| MT-265 | FB / CB | Open the notification centre after the events above | Nothing from other users is visible, listable or markable | N |
| MT-266 | CA | Run the reminder function (scheduler) with jobs and tasks near their dates | Owning company / assignee only, once per item and date; app users cannot run it | P/N |
| MT-267 | FA | Open a notification; mark one read; mark all read | Opens the authorised screen and marks it read; the badge and read state persist; other users unaffected | P |
| MT-268 | FA | Switch Tasks off, assign a task; switch it on, change a due date | No notification while off; created again after | P/N |
| MT-269 | FB | A notification about a project FB is not in (forced row) | Not readable; the centre shows "Update no longer available" without the text or a route | N |
| MT-270 | any | Read every notification text | No PAN, CV, phone, e-mail, link or file name | N |
| MT-271 | FA | Report a job from its page (category, details); report it again | Neutral reference shown; repeat refused while open | P/N |
| MT-272 | CA | Report an applicant from the applicant page; try another company's applicant | Accepted; other company's applicant not found | P/N |
| MT-273 | FA / CA | As the reported user or the company whose job was reported, look for the report | Nothing readable, listable or detectable | N |
| MT-274 | FA / CA / anon | Open `/admin/reports` and call the moderator functions | Not available; `not_found` / refused | N |
| MT-275 | Moderator | Open the queue, start a review, add a note, record an action with outcome and rationale, dismiss another | States Open, Reviewing, Actioned, Dismissed; history shows who, when, outcome, rationale | P |
| MT-276 | Moderator | After recording "recommend closing the job" | The job is still open and the account still active (nothing enforced) | N |
| MT-277 | FA | Send eleven reports in a day | The eleventh is refused | N |
| MT-278 | any | Read the safety panel and report notices | General reminders only; no accusation, no certainty, no claim of automatic detection | P |
| MT-279 | FA | Open Home with a complete profile | Recommendations with reasons appear above the unchanged search; no score or percentage anywhere | P |
| MT-280 | FA | Open a job page | "How this job lines up with your profile" lists found/missing skills, role, experience, location, pay, timing in plain words | P |
| MT-281 | FA | Remove skills, interests and experience one by one | Each gap is named; unknown is never shown as "no match"; with nothing entered, "Not enough profile information" and no invented recommendations | P/N |
| MT-282 | FA | Dismiss, undo, show dismissed, turn off, stop using saved filters | Dismissed jobs leave recommendations but stay in search; settings persist | P |
| MT-283 | FA | Reload and reopen recommendations repeatedly | Identical order every time | P |
| MT-284 | CA / anon / FB | Ask for a match or another user's dismissals | Refused / nothing visible | N |
| MT-285 | FA | Home: open "Describe what you are looking for", type "Find remote design jobs in Pune", press Suggest filters | Preview titled "not applied yet"; the real filters and job list are unchanged; the dropped city is explained; labelled "Guided helper (not AI)" | P |
| MT-286 | FA | In the preview remove a chip, then press "Apply these filters" | Removed chip is not applied; the filter panel, chips and job count then reflect the suggestion; "Discard" changes nothing | P |
| MT-287 | FA | Type an amount without a pay type, nonsense, "in India", or instruction-like text | Amount not applied with the reason; nothing invented; never an invalid filter state | N |
| MT-288 | any | Help and safety: ask "What does Shortlisted mean?", then something unrelated | Approved text verbatim (five exact statuses); unrelated question says no approved answer exists | P/N |
| MT-289 | FA | Help topics | "Posting jobs" is not offered to freelancers; verification and privacy text makes no "we do not store" claim and no payment-protection claim | N |
| MT-290 | any | Inspect network traffic while using the helper and Help | No request to any AI provider, no key, no placeholder endpoint | N |
| MT-291 | FA / CA | (Live AI, NOT built) Applicant summary, job draft, explain-a-job through an AI function | Blocked until the plan in `docs/AI_HELPER_PLAN.md` is approved and credentials, budget and legal sign-off are confirmed; then cross-role and cross-company calls must be refused before any read, drafts must not publish, and an outage must fall back | N |
## Results log

Record each manual run here (date, environment, commit hash, tester, pass/fail/blocked per ID). Do not claim a rule is verified on a hosted project until its row is signed off.

| Date | Environment | Commit | Tester | Result |
|---|---|---|---|---|
| (pending) | local Supabase stack | | | |
| (pending) | shared dev project (after approved push) | | | |
