# Usability test report

Prompt 32, 2026-11-25. App: local demo build (`npm run mock` + `npm run demo:seed` + `npm run web`), desktop browser at 1280×800. Synthetic accounts only; PAN and GSTIN steps used the labelled sandbox fixtures, never real values.

## 1. Read this first: what kind of test this was

**No outside participant was available in this session.** The prompt asks for at least one person who did not build the app, observed by a teammate. That could not be arranged from here, so this round is a **structured first-time-user walkthrough**: the evaluator (the AI coding assistant that also wrote much of the code, so not unbiased) completed every task cold, read only what each screen showed, did not use URLs or knowledge of the code to get past a step, made realistic mistakes on purpose, and recorded every hesitation. Treat the findings as a **floor**, not a ceiling: real users will find more.

There are therefore **no participant quotes**. The "Evidence" column holds the exact on-screen text or behaviour observed. Section 7 is the script for the team's real session (one non-builder per role, about 25 minutes each). Please run it before calling usability done.

## 2. Participants (no personal identifiers)

| ID | Role played | Account | Notes |
|---|---|---|---|
| E-F | First-time freelancer (student, no work history) | new sign-up "Priya (usability demo)" (fictional), later Freelancer A "Asha (Demo)" for the hired project | evaluator walkthrough, not an outside participant |
| E-C | First-time company owner | Company B "Contoso Demo Labs (unverified)", then Company A "Northwind Demo Studio" | evaluator walkthrough, not an outside participant |

## 3. Task results

| # | Task | Before fixes | Help needed? | After fixes (retest) |
|---|---|---|---|---|
| F1 | Create a freelancer account and finish setup | Completed in about 3 min. Field errors were clear and recovery was easy (phone without code, age 17). Hesitated at "no work experience" (U1). | No | Pass; the choice is now confirmed |
| F2 | Understand the PAN step: what is stored and visible | **Partly failed**: the screen says companies never see the PAN, but nothing says what the platform keeps (U2). Sign-up promised a terms step that never came (U3). | Would need an explanation | Pass: a "What is kept and who can see it" list in every mode |
| F3 | Add one skill and one portfolio sample | Completed, but the sample silently stayed "Only me" (U4) and the save had no confirmation | No | Pass: private notice, save confirmed |
| F4 | Find a remote design job under ₹30,000 per project | Completed after a dead end: typing a budget before choosing a pay type did nothing, with no message (U5). "Up to ₹30,000" matched a ₹25,000–₹40,000 job without explanation (U6). | No, but trial and error | Pass: the boxes say why; the range rule is explained |
| F5 | Understand scope, pay basis, deadline and company verification | Pay, basis, deadline and badge visible at the top. Badge meaning not explained (U7); the scope sits below the fit and safety sections (U18). | No | Unchanged (Minor, open) |
| F6 | Apply and find the application status | Completed; the status "Applied" is clear. The preview said "Portfolio items: Not provided" right after adding one (U4). | No | Pass: the preview says how many samples are private and links to them; it refreshes on return (U16) |
| F7 | Open the hired project's workroom and submit a deliverable | Completed, but the workroom was only reachable via Job Offers → Open project (U11), the submit box did not show what to change (U13), and "Nothing needs attention" contradicted "Your next step" (U12) | Would likely ask "where is my project?" | Pass: "Your projects" on Home; the request is quoted in the submit box |
| C1 | Log in as a company | Completed | No | Pass |
| C2 | Understand GST state and why publishing may be blocked | Status, reason and next step were clear on the GST screen. The seeded demo GSTINs were invalid, so the server said "does not look right" (U14, data bug). | No | Pass: valid fixtures; a non-fixture now shows "Failed, needs attention" with the next step |
| C3 | Create a clear post and preview it as a freelancer | Preview is good. An unverified company was not told it could not publish until step 6, after writing the whole post (U9). | No | Pass: warning on Your Posts and step 1, with a link to GST verification |
| C4 | Find an applicant and explain why the portfolio is relevant | **Blocked by demo data**: the best-matching applicant had no work sample, and the only sample was unrelated (U15). The screen itself was fine. | n/a | Pass: Kavya's Figma/UI sample appears under evidence and in the portfolio with skill tags |
| C5 | Shortlist or hire | Completed (shortlist, hire, activate, each with confirmation) | No | Pass (unchanged) |
| C6 | Assign a task and review a deliverable | Completed. A too-short change request gave a clear inline error. Activity showed raw codes like `revision_requested` (U10). | No | Pass: labels shown |

**Critical journey** (company posts → freelancer applies → company reviews and hires → workroom submit and review): completes end to end with on-screen guidance only.

## 4. Issues

Severity: **Blocker** (task cannot be completed), **Major** (completed only with confusion, a dead end or a wrong outcome the user doesn't notice), **Minor** (friction or polish). Type: **U** = usability problem, **D** = demo-data problem, **F** = missing feature (not a usability defect).

| ID | Role / task | Observed issue | Sev. | Type | Evidence (on screen) | Fix | Retest |
|---|---|---|---|---|---|---|---|
| U2 | F / F2 | The PAN step doesn't say what the platform keeps or who sees it; the fuller wording existed only in the (unused) provider notice | Major | U | Only "Companies never see your PAN." under *Why this step is required* | `PAN_WHAT_IS_KEPT` in the privacy module, shown on the PAN step for every mode (unavailable / sandbox / provider; provider wording stays provisional) | Pass |
| U3 | F / F1–F2 | Sign-up promised a terms and privacy acceptance step that does not exist | Major | U (copy) | "By creating an account you will be asked to accept the terms and privacy notice during onboarding." | Replaced with a true statement: each step says why it asks and who can see it. A real terms/privacy notice is **F-1** | Pass |
| U4 | F / F3, F6 | A new sample defaults to "Only me" (correct, private by default) but nothing says companies won't see it; the apply preview said "Portfolio items: Not provided" and the save had no confirmation | Major | U | Default radio "Only me"; apply preview "Portfolio items: Not provided" | Notice beside the visibility choice while "Only me"; "Saved. It is private for now." after the first save; apply preview shows "1 of your work samples is set to 'Only me'…" with a "Review my work samples" button. Default stays private. | Pass |
| U16 | F / F6 (found in retest) | After fixing a sample's visibility and going back, the apply preview still showed the old data | Major | U | Stale "Not provided" after the change | Apply preview re-checks when the screen regains focus | Pass (both directions) |
| U5 | F / F4 | Lowest/Highest pay are read-only until a pay type is chosen; typing did nothing and gave no reason | Major | U | Typed "30000" → empty box, no chip, no error | Helper on both boxes: "Choose a pay type above first, then enter an amount." | Pass |
| U9 | C / C3 | An unverified company learned it could not publish only at step 6 of 6 | Major | U | No notice on Your Posts or step 1; step 6: "…has not met the verification policy…" | `PublishBlockedNotice` on Your Posts and step 1 of new/draft posts, with "Go to GST verification"; step-6 wording in plain language. Publish was already disabled server- and client-side. | Pass (absent for the verified company) |
| U11 | F / F7 | A hired freelancer had no path to the workroom from Home or the nav; only Job Offers → Open project | Major | U | Nav = Home, Job Offers, Accounts; no project entry | "Your projects" card (Open workroom) at the top of Home for hired applications | Pass |
| U13 | F / F7 | The "Submit version N" box didn't show what the company asked to change | Major | U | "Revision cycle 3: a new version is needed. Earlier versions and feedback stay visible below." | The banner quotes the latest request: "…Northwind Demo Studio asked for changes to version 2: '…'" | Pass |
| U14 | C / C2 | The seeded demo GSTINs for Company A/B had invalid check characters, so the server rejected them as malformed | Major | D | "The saved GSTIN does not look right. Fix it in your company details, then try again." | Valid check characters in `scripts/dev/mock-supabase.mjs` and `supabase/seed.sql`; a check-lib test guards it | Pass |
| U15 | C / C4 | No applicant on the main demo job had a relevant work sample, so the employer task couldn't be shown | Major | D | Kavya (Figma, UI design) "No work samples shared"; Ravi's sample is React | Kavya gets a fictional "Sign-up screens for a fitness app (demo case study)" visible to companies she applies to (mock + seed.sql) | Pass |
| U1 | F / F1 | After "I have no work experience yet" the option vanished with no confirmation | Minor | U | Screen showed only "Add work or a project" and "Continue" | "Noted: you have no work experience yet…" | Pass |
| U6 | F / F4 | "Up to ₹30,000" matched a ₹25,000–₹40,000 job without explanation | Minor | U | Chip "Up to ₹30,000 per project" next to "₹25,000–₹40,000 per project" | One line: a range is shown when any part of it falls between your amounts | Pass |
| U10 | C, F / C6, F7 | Activity showed database codes | Minor | U | "Project moved from revision_requested to in_review" | Known state codes are shown as labels ("from Revision requested to In review") in the overview and the feed | Pass |
| U12 | F / F7 | "Nothing needs attention right now" under "Your next step: Submit the requested changes" | Minor | U | Both on the Overview | "Nothing else needs attention besides your next step above." | Pass |
| U21 | F / F4 | Grammar | Minor | U | "1 job match your search and filters" | "1 job matches…" | Pass (code) |
| U7 | F / F5 | The "Demo verified (demo only)" badge isn't explained to freelancers (what was checked, what demo means) | Minor | U | Badge only | Open: add a short explanation (tap/hover-free, e.g. a line under the company section) | Open |
| U8 | F | "Job Offers" holds the freelancer's applications; the label suggests offers received | Minor | U | Nav label vs subtitle "Jobs you applied to…" | Open: PRD naming; propose "My applications" to the team | Open |
| U17 | F / F2 | After a demo PAN is accepted, the PAN box and "Submit for verification" stay visible, inviting a second submission | Minor | U | Form still shown under "Demo only, not verified" | Open: collapse the form once a result exists | Open |
| U18 | F / F5 | On job detail the scope ("The work") is below the fit and safety sections | Minor | U | Scroll needed to read the work | Open: consider moving "The work" above "How this job lines up" | Open |
| U19 | F / F7 | Submitting a deliverable gives no success message (only the status changes) | Minor | U | Badge changes to "Submitted for review" | Open: add "Version 3 sent for review" | Open |
| U20 | C / C2 | The GST failure reason is printed twice | Minor | U | "Only the synthetic demo GSTINs are accepted…" ×2 | Open | Open |
| F-1 | All | No terms of service or privacy notice acceptance step | — | F | — | Legal/product item; not built. Wording no longer promises it. | n/a |
| F-2 | All | Native file pickers, phones and screen readers were not part of this round | — | F (test gap) | — | See section 6 | n/a |

No Blockers were found. Every Major is fixed and retested.

## 5. Changed files

- `src/shared/content/privacy.ts` (`PAN_WHAT_IS_KEPT`), `src/features/freelancer-profile/screens/VerificationStep.tsx`
- `app/(auth)/signup.tsx`
- `src/features/freelancer-profile/screens/ExperienceStep.tsx`, `PortfolioEditor.tsx`, `src/features/freelancer-profile/portfolioRepository.ts` (`countPrivatePortfolioItems`)
- `src/features/applications/screens/ApplyScreen.tsx`, `applyModel.ts` (`projectsFromOffers`), new `screens/MyProjectsCard.tsx`
- `src/features/discovery/screens/FilterForm.tsx`, `JobFeed.tsx`
- New `src/features/company-profile/screens/PublishBlockedNotice.tsx`; `src/features/job-posting/screens/PostsList.tsx`, `JobWizard.tsx`
- `src/features/workroom/workroomModel.ts` (`humaniseSummary`, `latestChangeRequest`), `screens/DeliverablesScreen.tsx`, `screens/OverviewScreen.tsx`
- Demo data: `scripts/dev/mock-supabase.mjs`, `supabase/seed.sql`
- Tests: 4 new checks in `scripts/check-lib.ts`; one older check now looks for the PAN wording in the privacy module

No database migration, no new dependency, no change to what is stored or who can read it. Every new notice only displays a server decision or the user's own data.

## 6. Not tested

- **Outside participants** (see section 1): the main gap.
- Phones and tablets, native file pickers, screen readers, keyboard-only use of the new controls (they reuse existing accessible components).
- Browsers other than the built-in Chromium pane.
- File uploads were driven by injecting a synthetic file into the browser's file input (the pane can't drive a native dialog); the app code path after selection was real.
- Opening the CV and file links in a new tab (blocked in the pane).

## 7. Script for the team's real session (please run)

**Setup:** fresh `npm run demo:seed`, two windows (company normal, freelancer private). A teammate observes and does not help unless the participant is stuck for 2 minutes; every help given is recorded. Ask permission before writing down any quote; record role only, never names.

**Freelancer participant** (new account): F1–F7 above. Say only the task; e.g. F2: "Before you continue, tell me what this app will keep about your PAN and who can see it."
**Company participant** (log in as `contoso.demo@example.test`, then `northwind.demo@example.test`): C1–C6.

**Record per task:** done / done with help / not done; time; hesitations over ~5 s and where; words they misread; things they looked for and didn't find; steps they called unnecessary; whether they recovered from errors alone. Add rows to section 4 with type U/D/F and re-run the affected task after a fix.

**Stop condition:** both participants complete F1–F7 and C1–C6 with no more than one prompt each.
