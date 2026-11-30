# Employer-facing applicant list and detail

Scope: Prompt 12 (blueprint 3.2, 4; CLAUDE.md sections 5, 7, 14). Implemented and tested locally; not run against a hosted Supabase project.

## 1. Who can see what

| Data | Rule (enforced in the database) |
|---|---|
| Applicant list and detail | Only the company that **owns the job** (company owner only: no team accounts exist). Anyone else (other company, freelancer, anon, an id of someone who never applied, a random id) gets the same `not_found` |
| Submitted profile | The immutable application **snapshot** (what the freelancer submitted), not the live profile |
| Submitted CV | The **exact** `applications.cv_version_id`; a CV uploaded later never replaces it. Opened through a 60-second signed link; Storage re-checks that the company owns the job |
| Contact | Phone, as supplied at application time, shown because they applied to this company. **The authentication e-mail is not shown** and is no longer stored in new snapshots (schema v2); no separate contact e-mail exists yet |
| Never returned | PAN, verification payloads, age, legal name, private employer notes, projects or messages, any storage path as visible text |

A company cannot browse arbitrary private profiles or CVs: the detail is keyed by an **application** id, the table policies and Storage policies are unchanged, and the only profile view for non-applicants is the opt-in `public_freelancer_profile` from Prompt 11.

## 2. Server surface (migration `20261126100000_applicant_detail.sql`)

- `get_applicant_detail(application)`: one authorised read (snapshot, note, job skill requirements, exact CV reference, status history, and which actions are allowed). Media references are returned only when Storage would allow the read.
- `list_job_applicants(job, status?, limit, offset)`: minimal rows (name, headline, city, status, date), newest first, limit capped at 100.
- `build_application_snapshot` v2: no auth e-mail; adds skill sectors/status and the redaction flag; unconfirmed outcomes are never included. Old v1 snapshots are append-only and unchanged (the functions above never return their e-mail either).
- Actions reuse the existing RPCs: `open_application` (first open records "Viewed", once), `update_application_status` (shortlist/reject), `hire_applicant` (atomic, one project). `get_applicant_detail` reports what is currently allowed: shortlist only when Viewed; reject unless Rejected/Hired; hire only when the job is open and has a free opening.

## 3. Presentation (order as required)

1. Name and headline (status badge) 2. Summary 3. Skills (job-requested skills first, grouped by category) 4. Experience (current first, then newest) 5. Portfolio (freelancer's contribution, tools, brief, delivered, outcome labelled as stated by the freelancer, preview files) 6. Evidence for this job 7. Location and availability 8. Application note and submitted CV 9. Contact details. Then decision actions (reject and hire need confirmation; a reject reason is shown to the applicant) and the status history.

Everything carries "Freelancer supplied" and the page says the marketplace has not verified it. Missing information reads **Not provided**.

## 4. Evidence, not ratings

Per skill the job asked for: "Required/Preferred skill present in profile" or "… not provided in profile", with level (self-assessed), years, sectors, and "Portfolio item supplied: <title>". Plus plain facts (portfolio items supplied, experience entries supplied, locations, availability). There is **no** score, rank, percentage, fit label, sorting by match, or generated text; a test scans the code for such wording. The list is ordered by application date only.

## 5. Tests

| Where | What |
|---|---|
| pgTAP 7b/11e (harness: 48 + 461 assertions) | A reads detail/list for its job after applying; B, a freelancer, anon, an unknown id and a candidate who never applied are blocked; exact CV survives a newer upload; no e-mail/age/PAN/notes in the payload; allowed actions per status; freelancer sees only own application, snapshot and history; list pagination/filter without contact data; v2 snapshot has no e-mail |
| `npm run test:lib` (72) | parser tolerance, no private fields in the model, neutral evidence labels and "Not provided", no ranking wording, no e-mail/storage reference rendering, reads only through the two functions |
| Browser (mock backend, desktop and 375px) | list (newest first, status filter), full detail, CV and media links, shortlist, reject with reason, hire with confirmation and cancel, hired/rejected states, Company B and wrong-job URLs blocked, invalid ids, leak scan of the page |

## 6. Not verified / open

- Real Supabase project/Storage; native devices. The mock mirrors, but is not, the database.
- No team accounts: if added, ownership checks (`owns_job`) must be extended deliberately.
- Contact e-mail: the account e-mail is withheld; if the PRD requires an e-mail, add an explicit freelancer-chosen contact e-mail field.
- Notes by employers (private notes), the job overview screen and the posting flow are later prompts.
- v1 snapshots created before this migration still contain the e-mail in the stored JSON (none exist on any hosted project yet); consider a one-time scrub if data ever existed.
