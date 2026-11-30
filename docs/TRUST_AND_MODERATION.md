# Trust and moderation

Scope: Prompt 21. Implemented and tested locally (database harness, Node tests, mock backend in the browser). Not run against a hosted Supabase project. **Stops at report submission and the protected review queue.** No enforcement (suspending an account, closing a job, removing content) is implemented, because that needs team approval and a dedicated audited process.

## 1. Reporting

| Where | Action | Who | Server function (target resolved by the server, never a client-sent user id) |
|---|---|---|---|
| Job detail | Report job | freelancer who can see the job (open, or applied to it) | `report_job(job, category, details)` |
| Company page | Report this company | freelancer; the company has a job they can see, or they applied to it, or share a project | `report_company(company, ...)` |
| Applicant detail | Report this applicant | the company that owns the job the person applied to | `report_applicant(application, ...)` |
| Project overview | Report the other party | either party of the project | `report_project_party(project, ...)` |

Reporting needs a real relationship to the target: there are no reports about strangers and nobody can name an arbitrary user. A client cannot call the internal creator (`create_report`).

**Categories:** suspected fake or misleading job; unrealistic pay or misleading terms; unpaid production work or a long unpaid test; advance fee or suspicious payment; pressure to move communication or payment off-platform; misrepresented profile or work sample (user reports only); harassment, abuse or inappropriate content; spam or duplicate; something else. Optional details up to 1000 characters.

**Confirmation:** a neutral reference (`RPT-XXXXXXXX`) and a statement that a person will review it, that nothing happens automatically, and that the reported person is not told who reported. The reporter's own list (`list_my_reports`) shows the reference, what was reported and a neutral status (Received, Being reviewed, Reviewed); never an outcome, rationale or moderator.

**Spam control:** one live report per reporter and target (a repeat while the first is Open or Reviewing is refused with a friendly message); at most 10 reports per reporter per 24 hours; reporting yourself is refused.

**Privacy:** the reported account cannot read, list or detect reports (the table policy allows only the reporter and moderators), and a report grants nobody access to the reported user's private profile, CV, files, contact data or messages (the moderator detail shows public listing content only; a test checks it carries no contact data, PAN, GSTIN or CV reference). Earlier job reports were copied into the new table; the old `job_reports` table is kept read-only and nothing writes to it.

## 2. Moderator queue (`/admin/reports`, `/admin/reports/[reportId]`)

Reachable only by an account with the admin role; every moderator function returns `not_found` to anyone else, which does not even reveal that a queue exists. The admin role is assigned only by a controlled server-side process (never by a client route, local state or profile edit); the route guard is UX, the database is the control.

- **Queue:** report reference, target, category, created time and state, with counts for **Open, Reviewing, Actioned, Dismissed**, state tabs and pagination.
- **Detail:** the report and its details (plain text, untrusted), the target's public listing content, the reporter (moderators only), a count of other reports on the same target ("a count, not a verdict"), and the full history.
- **Workflow:** Start review (Open to Reviewing); add an internal note (any state); Dismiss (Open or Reviewing); Record an action (Reviewing). Dismiss and Record an action need a written rationale (10+ characters) and a confirmation; an action also needs one of three outcomes: **escalate to the team, recommend a warning, recommend closing the job**. These outcomes are recorded recommendations: **nothing changes about the job or the account** (a test checks the job stays open and the user stays active). Resolved reports are final; notes can still be added.
- **Records:** every step is an append-only history row (who, when, from and to state, outcome, rationale) and an audit event without any text. Reports cannot be edited, not even by a server session; history cannot be deleted.

## 3. Safety guidance

A short "Staying safe" panel (collapsed on detail and apply screens, inside the report form) covering unrealistic offers, vague scope, free production work, advance-fee requests, pressure to move off-platform and never sharing secrets. It is general guidance: it never says a particular job or person is fraudulent, claims no automated detection, and tells people to report concerns so a person reviews them. A Node test scans the wording for accusations or certainty claims.

## 4. Security notes

- Ordinary users cannot reach moderation routes or data (functions, tables, policies); anonymous callers cannot execute the report functions.
- No automatic action: no heuristic, count of reports or category triggers suspension, removal or any public accusation.
- Report text is never logged by the app and never copied into audit events or notifications.

## 5. Tests

| Where | What |
|---|---|
| pgTAP 21 (harness: 48 + 1095) | freelancer reports a job (reference, status, target); duplicate and invalid category refused; freelancer reports a company; company reports its applicant (target from the application) and not someone else's; project-party report; reported users and the company whose job was reported cannot read reports, history or detail; moderators cannot read private freelancer data or CVs through a report; rate limit; non-admin, company and anonymous callers cannot reach the queue or any moderator function; start review, notes, rationale and outcome rules, allowed transitions, history order and moderator names, dismissal, counts; no direct writes; reports and history immutable; audit events recorded without text; job and account unchanged after a recommendation; reporter sees only a neutral status; privileges |
| `npm run test:lib` (118) | categories and per-target rules, validation, confirmation, the reporter's view carries no moderator text, wording has no accusations, no enforcement outcome or call, queue and detail parsing, no direct table access or user ids |
| Browser (mock) | report form (category required, details, confirmation with reference), moderator queue with counts, detail, start review, record an action with outcome, rationale and confirmation, history |

## 6. Not verified / open

- A real Supabase project. The mock mirrors the functions but is not the database.
- **Enforcement** (close or hide a job, suspend or restrict an account, content takedown, notifying the reported person) is intentionally absent and needs team approval, a legal and policy review and a dedicated audited function.
- Moderator provisioning (how an admin account is granted) is a server-side process outside this app; there is no moderator invitation screen.
- No screen yet lists "Your reports" (the function `list_my_reports` exists); no notification is sent when a report is handled.
- No appeal flow, no SLA tracking, no bulk actions.
