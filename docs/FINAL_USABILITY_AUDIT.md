# Final usability, accessibility, responsive and performance audit

Date: 2026-11-25. Branch `feat/app-shell` (uncommitted). Scope: the whole app, both roles, signed-out screens. No large features added.

**This is not a WCAG certification or a compliance claim.** WCAG 2.2 AA is the baseline we checked against, on the web build only, with the limits listed in section 7. A qualified audit with assistive-technology users is still needed.

## 1. How it was tested

- **Browser:** the Claude desktop app's built-in Chromium pane, Expo web dev build, local mock backend with fictional data (including a job with a 120-character title, a long description and ten skills). **Not tested:** Windows Edge, macOS Safari and Chrome as separate browsers, Android and iOS devices or simulators (none available in this environment).
- **Automated sweep:** every route was loaded in a same-origin iframe at fixed widths, after the page finished loading, and measured for: horizontal page overflow; elements outside the viewport (excluding intentional horizontal scrollers and the off-screen skip control); interactive elements smaller than 24 px (WCAG 2.5.8) and smaller than 44 px; interactive elements without an accessible name; text smaller than 12 px; visible error screens.
  - Widths: 320, 360, 390, 768, 1024, 1280 and 1440 px (heights 800).
  - Routes: 5 signed-out, 19 freelancer, 14 company, including the project workroom tabs for both roles.
  - **Results: 236 route/width combinations, 0 horizontal overflow, 0 clipped elements, 0 controls under 44 px tall, 0 unnamed controls, 0 text under 12 px.** One "error" flag on the long job page was a false positive (it matched the text "Not found in your profile: …" in the match explanation).
- **Keyboard (web, 390 and 1280):** Tab order, Space and Enter activation, Escape on the filter sheet, focus return, skip control, focus ring visibility.
- **Navigation:** deep link loaded directly, browser back and forward, and refresh on an applicant detail URL.
- **Flows re-run after the fixes:** apply with three rapid presses on "Yes, send my application".
- **Automated suites:** typecheck, lint, `test:lib` 151, `test:pan` 21, `test:gst` 23, database harness 48 + 1175 assertions with and without seed data, PAN flow 9, GST flow 13, web/Android/iOS exports.

## 2. Issues, fixes and retest

| ID | Severity | Screen | Issue | Fix | Retest |
|---|---|---|---|---|---|
| FUA-01 | **Critical** | Filters bottom sheet (phones and tablets, web) | Escape did not close the sheet; keyboard users had to find the Close button | `BottomSheet` closes on Escape (web); native keeps the back gesture | Pass: Space opens the sheet, Escape closes it, focus returns to "Filters" |
| FUA-02 | **Major** (WCAG 2.4.1) | Every signed-in page | No way to skip the navigation; navigation was exposed as a tab list, not a landmark; no main landmark | "Skip to main content" is the first Tab stop (visible on focus); `role="navigation"` on every nav; `role="main"` on the content | Pass: first Tab shows the control with a focus ring; Enter moves focus to the main region; next Tab is the page's primary action |
| FUA-03 | **Major** (found while fixing FUA-02) | Skip control | A pressable with role "link" ignored Enter on web | Exposed as a button (Enter and Space work). Navigation items were already real `<a href>` links and do work with Enter | Pass |
| FUA-04 | **Major** (WCAG 4.1.3) | Any screen with a success or info banner | Success and info messages were not announced to screen readers (only errors were) | `Banner` uses a polite live region for non-error tones | Code and test; screen reader not run |
| FUA-05 | **Major** (QA-006) | Apply confirmation | Several presses in one render sent several requests; the server kept one application, but the screen could show "already applied" instead of success | Synchronous ref guard on submit | Pass: three presses, one application, success screen |
| FUA-06 | Minor | Repo hygiene | `assets/splash-icon.png` was not referenced anywhere | Removed; a test checks every asset `app.json` references exists | Pass |
| FUA-07 | Minor (correction) | Downloads | QA-007 said downloads replace the app tab on web | No change: React Native Web's `Linking.openURL` opens a new tab by default. QA-007 was wrong | Confirmed in library source |
| FUA-08 | **Major** (performance, not fixed) | Workroom Tasks, Milestones, Files, Deliverables | The list functions return every row for a project (no page size). Fine for a hackathon, slow for large projects | Needs server pagination in a reviewed migration (database change: not done here) | Open |
| FUA-09 | Minor (performance, not fixed) | Portfolio preview, company logo | Images load the original file (portfolio up to 10 MB, logo up to 1 MB); no thumbnails | Server-side thumbnails or resized variants | Open |
| FUA-10 | Minor (not fixed) | Private notes, own skills lists | A few owner-scoped queries have no explicit limit (bounded by one user's or one application's data) | Add caps with "load more" if volumes grow | Open |
| FUA-11 | Minor (not fixed) | Status filter tabs (Your Posts, Applicants, Tasks, submission mode) | Tabs are each a Tab stop; Arrow keys do not move between them as the ARIA tabs pattern expects | Add roving focus, or expose as a radio group | Open; usable with Tab and Enter |
| FUA-12 | Minor (not fixed) | Text fields | The inline error is announced (role alert) and the field is marked invalid, but the error is not linked with `aria-describedby` | Link the message id when React Native Web supports the prop on inputs | Open |
| FUA-13 | Major (platform, not fixed) | Web, all screens | The browser's text-size setting does not scale text (React Native Web uses px); page zoom to 200% works and reflows (no overflow at 320 px) | Native apps use the system font scale; on web rely on zoom or move to rem | Open, documented |
| FUA-14 | Info | Web bundle | 1.1 MB entry + 0.7 MB shared chunk (minified, before compression); routes are split into small chunks | Measure compressed size and first load on a real host | Info |
| FUA-15 | Info | Logging | No `console.log` or debug logging in app code; one dev-only warning helper; Edge Functions log event codes only | None | Pass |

Earlier QA findings: QA-005 (system note shown as a company message) was fixed in Prompt 27; QA-006 is FUA-05; QA-007 is FUA-07.

## 3. Accessibility checklist (web)

| Check | Result |
|---|---|
| Focus visible on every control | Pass: global 2 px accent ring with offset (measured "solid" outline on Tab) |
| Focus order follows visual order | Pass on tested pages: skip control, sidebar, top bar actions, then content |
| Target size (2.5.8, 24 px) and 44 px goal | Pass in the sweep: no interactive element under 44 px tall |
| Contrast | Pass for every token pair (automated test: text 4.5:1, outlines and focus 3:1) |
| Status not by colour alone | Pass: badges and banners carry a glyph and words (test) |
| Names for controls | Pass in the sweep: no unnamed control; repeated actions carry the item name |
| Form errors | Field-level, plain language, with how to fix; announced; not yet linked by `aria-describedby` (FUA-12) |
| Status messages | Errors announced; success and info now announced (FUA-04); upload progress announced as text |
| Reflow at 320 px | Pass: no horizontal overflow on any route |
| Text resize | Page zoom works; browser text-size setting does not (FUA-13) |
| Reduced motion | Global rule removes transitions and animation; components do not loop; skeletons do not pulse |
| Dialogs | Bottom sheet: Escape (fixed), close button, scrim, focus moves in and returns. Irreversible actions (reject, hire, close post, delete, cancel or complete project, approve, request changes) use an inline confirmation that states the consequence and has Cancel / Not now / Keep |
| Landmarks and headings | Navigation and main landmarks (fixed); page titles are headings; card titles are headings |

Native (Android, iOS) accessibility: labels, roles and states are set on the same components, and the iOS keyboard padding is in place, but **no native screen reader, font scaling or device run was possible here.**

## 4. Responsive and interaction checks

| Check | Result |
|---|---|
| 320 / 360 / 390 / 768 / 1024 / 1280 / 1440 | No overflow or clipping on any route; phone bottom tabs, tablet rail and desktop sidebar switch at 768 and 1024 |
| Two-column transitions | Job detail and applicant detail switch to two columns at 1024; posts move actions to the right column at 768 |
| Long content | 120-character title, long description and ten skills wrap without overflow at every width |
| Many applicants, many files, long comments | **Not tested at volume** (the mock has one to three items); lists paginate except the workroom lists (FUA-08) |
| Hover | Buttons and rows have hover states; no action is hover-only |
| Enter / Space | Space opened the filter sheet; Enter followed a navigation link and the skip control |
| Escape | Closes the bottom sheet (fixed) |
| Back / forward / refresh | Pass on `/company/jobs/:id/applicants` → detail → back → forward → refresh |
| Safe areas | Top inset on the phone top bar, bottom inset under the tab bar and sheet footers (code); not checked on a notched device |
| File upload and download | **Not tested end to end**: the browser file picker cannot be automated here. Upload shows "Checking the file…" / "Uploading…" as announced text, with Retry and Cancel on failure; there is no byte-level progress (the client library has no progress callback). Downloads open a 60-second signed link in a new tab |

## 5. Performance checks

| Check | Result |
|---|---|
| Job feed, saved jobs, applications, applicants, posts, notifications, messages, activity, reports | Paginated (20 to 50 per page, server-capped) |
| Workroom tasks, milestones, files, deliverables | Not paginated (FUA-08) |
| Images | Fixed display sizes; no thumbnails (FUA-09); avatars are initials (no image) |
| Rerenders and subscriptions | One notification poll (30 s, only while the app is active), one message poll per open thread, one auth subscription; no realtime channels |
| Profile fetches | The account summary loads once per sign-in; screens fetch only their own section |
| Loading and errors | Skeletons on the feed; loading labels elsewhere; error states keep Retry and previous data where relevant |
| Debug logs and unused assets | None left (FUA-06, FUA-15) |

## 6. Usability review by screen

Primary action and next step as they appear now.

| Screen | User is trying to | Primary action | Next step obvious | Unneeded now | Error recovery | Explains what happens next |
|---|---|---|---|---|---|---|
| Welcome | Choose freelancer or company | I am a freelancer | Yes | None | n/a | Says the choice cannot be changed later |
| Sign up / Log in | Get in | Create account / Log in | Yes | None | Field-level errors, reset link | Verification email explained |
| Freelancer onboarding (6 steps) | Finish a usable profile | Save and continue | Yes, step bar | Optional fields only on later steps | Field errors; Back | Each step says why it is asked |
| PAN verification | Complete the required step | Submit for verification | Yes | Demo values shown only in sandbox | Clear failed / needs support states | Explains why, and that a format check is not verification |
| Freelancer Home | Find a suitable job | Search, then open a job | Yes | Recommendations collapsed on phones | Retry; clear filters | Count of matching jobs |
| Filters (sheet / panel) | Narrow the list | Show results | Yes | None | Inline rule errors (pay basis) | Results update after Show results |
| Job detail | Decide whether to apply | Apply | Yes | Safety tips collapsed | Retry | Match explanation and deadline |
| Apply | Send an application | Review and apply → Yes, send | Yes | None | Blockers name the step to fix | Lists what the company will and will not receive |
| Job Offers | Track applications | Open application / Open project | Yes | None | Retry | Exact status per application |
| Accounts / Profile hub | Manage profile | Preview profile or open a section | Yes | Profile ideas are a small, dismissible prompt | Retry | Each row says what it holds |
| Portfolio / Add work sample | Show evidence | Add work sample → Save | Yes | Optional details hidden until requested | Field errors | Files can be added after saving |
| CV | Keep the CV current | Replace CV | Yes | None | Type and size errors, Retry | Says submitted applications keep their CV |
| Notifications | Catch up | Open | Yes | None | Offline banner | Unread count |
| Help and safety | Get an answer | Find an answer | Yes | None | "No approved answer" message | Labelled guided helper, not AI |
| Company onboarding / GST | Become able to publish | Submit for verification / Continue | Yes | None | Failed state says what to fix | Says publishing stays off until verified |
| Your Posts | See posts and applicants | Add a post / View applicants | Yes | None | Retry | Counts per post |
| Add Post (6 steps) | Write a clear job | Save and continue → Publish | Yes, guidance card per step | Optional fields are optional | Issues link back to the step | Preview equals the freelancer job page; publish asks for confirmation |
| Manage post | Edit, close, view applicants | View applications | Yes | None | Inline confirmation | Close / delete consequences stated |
| Applicants | Review applications | Open an application | Yes | None | Retry | Status counts; not ranked |
| Applicant detail | Decide | Hire / Shortlist / Reject | Yes, decision column | CV and contact after evidence | Errors in place | Reject says it is final; hire explains the project |
| Workroom Overview | Know what to do next | Next-step button | Yes | Dates form hidden until requested | Retry | "What needs attention" from real counts |
| Tasks / Milestones | Move work along | Move to … | Yes | Details collapsed | Errors in place | Status labels in words |
| Files | Share files | Upload a file | Yes | None | Retry / Cancel on failure | Private to project members |
| Deliverables / version | Submit or review work | Submit version / Review | Yes | Comments and change log collapsed | Required feedback for change requests | History keeps every version and review |
| Discussion / Activity | Talk / see history | Send / Load older | Yes | None | Failed messages can be resent | Plain-text, members only |

## 7. Not tested, and why

- Windows Edge, macOS Safari and Chrome as separate browsers; Android and iOS devices or simulators: not available in this environment (only the built-in Chromium pane).
- Screen readers (NVDA, JAWS, VoiceOver, TalkBack): not available.
- Real file upload and mobile file picker: cannot be automated here.
- Large volumes (many applicants, files, comments): the mock has small data sets.
- Reduced-motion and high-contrast OS settings: rules are in place, but the OS setting could not be toggled from here.
- Real network conditions (slow 3G): not simulated in this pass (offline and retry were checked in the QA pass).
- Hosted Supabase and Edge Functions: still local stand-ins only (see QA_REPORT).
