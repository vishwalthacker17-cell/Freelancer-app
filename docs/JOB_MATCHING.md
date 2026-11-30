# Explainable job matching

Scope: Prompt 22. Deterministic and transparent. **No score, no percentage, no model, no LLM or external call.** Implemented and tested locally (database harness, Node tests, mock backend in the browser). Not run against a hosted Supabase project.

## 1. What matching is

For one job and one freelancer the database returns **facts** about how the job lines up with what the freelancer entered (and public job fields). The app turns those facts into plain sentences. Nothing is summed into a number and nothing is called a "fit". The screen says so: *"It is not a score, it does not predict whether you will be chosen, and it does not replace reading the job."*

## 2. Factors and the exact data used

| Factor | Job side | Freelancer side | Result shown |
|---|---|---|---|
| Required skills | `job_skills` (required) | `freelancer_skills` | "3 of 4 required skills found in your profile." + the names not found |
| Preferred skills (separate) | `job_skills` (preferred) | `freelancer_skills` | "1 of 2 preferred skills found." |
| Industry and role | job industry and role | Interested fields (`freelancer_interests`) | "Your selected role matches this job." / "This job is in an industry you selected." / outside what you selected |
| Experience level | job level (fresher, 1 to 3 years, 3+ years) | years computed from the freelancer's own non-archived experience entries (overlaps counted once) | match, more than asked, or below ("You can still apply."); never a number invented when there are no entries |
| Pay | job pay type and amount | pay type and minimum in the freelancer's **saved filters**, only when the pay type is the same | meets, below, same basis with no minimum, **not compared** when the basis differs (per project, hour and month are never compared), or "No pay preference is saved, so pay was not used." |
| Location | remote flag, city | profile city, or the saved city filter, or the saved remote-only filter | remote, same city, different city, conflicts with remote-only, or "does not state a city" |
| Recency and deadline | published date, deadline | n/a | "Posted today. Applications close in 20 days." **Used for ordering only, never as evidence of suitability** |

**Never used:** PAN, GSTIN, age, legal name, phone, e-mail, CV contents, verification state, employment status, or anything about who the person is. A database test reads the source of the matching functions and fails if any of those appear. Employment status is deliberately excluded even though it is stored.

Preferences come only from what the freelancer set: saved job filters (pay type and minimum, city, remote only) and the profile city. The freelancer can stop matching from using the saved filters.

## 3. Missing and incomplete data

Missing data is **never counted against a job**. Instead the screen names what is missing and what to add:

- no skills: "Add skills to your profile so the required skills can be compared." (not "0 of 4 found")
- no interested fields: "Add your interested fields so role and industry can be compared."
- no experience entries: "Add your work experience to improve matching." (the schema has no separate experience-level field; it is computed from entries)
- no pay preference: "No pay preference is saved, so pay was not used."
- job without a city: "...so location could not be compared."
- skills and interests both missing: **"Not enough profile information to match jobs."** plus the list of what to add; no recommendations are invented.

Unknown values rank the same as a match (they are not conflicts), so incomplete profiles are not pushed down.

## 4. Recommendations and their order

Candidates: open, unexpired jobs the freelancer has not applied to or dismissed that share at least one required or preferred skill, the selected role, or the selected industry. **Search and filters are unchanged and still show every open job**, including jobs that are not recommended or were dismissed.

Order (first difference wins; no hidden weights):

1. required skills found: all, then some, then none
2. your selected role, then your industry, then anything else
3. more preferred skills found first
4. fewer conflicts first (different city or remote-only conflict, experience below the job's range, pay below your saved minimum)
5. newest first, then earliest deadline, then job id

The job id as the final key makes the order **identical on every request** and keeps pagination stable (pages concatenate to the full list). The same rule is mirrored in the app (`compareRecommended`) so it is unit-tested.

## 5. User control

- **Why this job?** on each recommendation and a "How this job lines up with your profile" card on every job page.
- **Not interested** dismisses a job from recommendations (it stays in search); **Undo** and **Show dismissed (n)** bring it back.
- **Turn recommendations off** (and on again), and **Stop using my saved filters** for pay, city and remote.
- Preferences are validated by the database (known keys, booleans only) and per user.

## 6. Where the code is

| Part | File |
|---|---|
| Facts, candidate rule and ordering | `supabase/migrations/20261206100000_job_matching.sql` (`compute_job_match`, `list_recommended_jobs`, `get_job_match`) |
| Wording, order text, tests of ordering | `src/features/matching/matchModel.ts` |
| Calls | `src/features/matching/matchRepository.ts` |
| Screens | `src/features/matching/screens/MatchExplanation.tsx` (job page), `RecommendedJobs.tsx` (home, above the unchanged search) |

## 7. Tests

| Where | What |
|---|---|
| pgTAP 22 (harness: 48 + 1175) | exact match (all required, one preferred counted separately, role, experience from entries, remote); partial skills (2 of 4, names); required skill missing (0 of 2, still listed because the role matches); an unrelated job not recommended but found by search; location mismatch vs remote vs saved city and remote-only; no pay preference, not comparable, meets, below, basis only; incomplete profile (unknown, no invented numbers, no added conflicts, skills alone enough; nothing recommended and all three gaps named when empty); documented order with twins ordered by id; identical repeat results; stable pagination; no score/percentage in output; dismiss, restore, search unaffected; own-only dismissals; feature off; invalid preferences; companies and anon refused; matching code never reads identity data |
| `npm run test:lib` (128) | wording for exact, partial, missing-required, location, pay, incomplete, experience cases with no judgement language; ordering rule (preferred, newest, deadline, id; conflicts, role, required tiers); same result for any input order; payload scores ignored; no percentage or certainty language; no model call or identity data in the code |
| Browser (mock) | recommendations above the unchanged search with reasons, the reasons expanded, dismiss with banner, Undo and the same order afterwards, job-page explanation |

## 8. Not verified / open

- A real Supabase project; the mock mirrors the functions but is not the database.
- The schema has no freelancer pay preference or experience-level field, so pay uses the saved filters and experience is computed from entries. If the team wants explicit profile fields, they need an approved schema change; matching would then read them instead.
- Matching compares skills by exact skill id, not by similarity.
- Evaluation of how useful recommendations are (clicks, applications) is out of scope and not collected.
