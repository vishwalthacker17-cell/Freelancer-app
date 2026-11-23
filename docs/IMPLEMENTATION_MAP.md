# Implementation Map

Derived from `docs/FREELANCER_MARKETPLACE_MASTER_BUILD_DOCUMENT.docx` (v6.0, the canonical source; "BP §" = blueprint section) and `docs/REPOSITORY_AUDIT.md` (repo is empty: **every "Implemented" cell is `planned`**). This file adds no new product requirements. Anything the PRD and blueprint disagree on is kept visible in §F.

Legend: **Pri** P0/P1/P2 per BP §6. **PRD** = original 8-page PRD (BP §2); **BP+** = blueprint addition. **AT** = acceptance test ID defined in §E. Owners: **P1** product lead/integrator, **P2** freelancer experience, **P3** company + backend/security.

---

## A. Requirement traceability

### A1. Freelancer account and profile (PRD pp1–2, BP §2.1)
| ID | Requirement | PRD § | Screen / area | Entities | Pri | Implemented | AT |
|---|---|---|---|---|---|---|---|
| FR-01 | Name (required, shown per privacy settings) | 2.1 | Onboarding step 1; Accounts › Profile | profiles, freelancer_profiles | P0 | planned | AT-F01 |
| FR-02 | Email (required; sign-in + communication) | 2.1 | Sign-up; Accounts | auth.users, profiles | P0 | planned | AT-A01 |
| FR-03 | Phone (required, private, never public) | 2.1 | Onboarding step 1 | freelancer_private | P0 | planned | AT-F02, AT-S03 |
| FR-04 | Age (required; minimum configurable, see D-01) | 2.1 | Onboarding step 1 | freelancer_profiles (age or age-confirmation) | P0 | planned | AT-F03 |
| FR-05 | Place of living: city/area only, no exact address | 2.1 | Onboarding step 1 | freelancer_profiles | P0 | planned | AT-F01 |
| FR-06 | Employment status: Employed/Unemployed/Student/Freelancing | 2.1 | Onboarding step 2 | freelancer_profiles | P0 | planned | AT-F01 |
| FR-07 | PAN required; format check + identity verification step | 2.1, 2.12 | Onboarding PAN step; Accounts › Verification | freelancer_verifications, consent_records | P0 | planned | AT-V01–V05 |
| FR-08 | Work experience (past and present) | 2.1 | Onboarding step 3; Experience screens | experience_entries | P0 | planned | AT-F04 |
| FR-09 | Skills and knowledge, with sectors | 2.1 | Onboarding step 3; Skills screen | skills, freelancer_skills, industries | P0 | planned | AT-F04 |
| FR-10 | Interested fields (pre-fill job filters) | 2.1, 4.3 | Onboarding step 4 | user_preferences, industries, job_roles | P0 | planned | AT-D07 |
| FR-11 | CV upload, private by default | 2.1 | Onboarding step 5; CV upload/replace | freelancer_private (CV metadata), Storage `cv` | P0 | planned | AT-F05, AT-S04 |
| FR-12 | Profile edit after onboarding | BP §3.1/Prompt 9 | Accounts › Profile edit | all profile tables | P0 | planned | AT-F06 |

### A2. Freelancer dashboard, navigation, filters (PRD pp2–3)
| ID | Requirement | PRD § | Screen / area | Entities | Pri | Implemented | AT |
|---|---|---|---|---|---|---|---|
| FD-01 | Scrollable list of available jobs/projects (Open only, paginated) | 2.2 | Freelancer Home | jobs, companies | P0 | planned | AT-D01 |
| FD-02 | Main nav: Home · Job Offers · Accounts | 2.2, 4.2 | Freelancer shell (bottom nav / desktop sidebar) | n/a | P0 | planned | AT-N01 |
| FD-03 | Floating chatbot entry on every main screen (does not obscure nav) | 2.2 | Shell overlay | n/a | P2 (placeholder entry only if FAQ helper built) | planned | AT-AI01 |
| FD-04 | Filter: Industry multi-select (IT, Design, Marketing, Finance, Construction, Education, Other) | 4.3 | Filter sheet/panel | industries | P0 | planned | AT-D02 |
| FD-05 | Filter: Job role dependent on industry, searchable | 4.3 | Filter sheet/panel | job_roles | P0 | planned | AT-D02 |
| FD-06 | Filter: Pay min–max in ₹ + pay type (project/hour/month); unlike types never compared | 4.3 | Filter sheet/panel | jobs (pay_min/max, pay_type) | P0 | planned | AT-D03 |
| FD-07 | Filter: Location, city search | 4.3 | Filter sheet/panel | jobs.city | P0 | planned | AT-D04 |
| FD-08 | Filter: Remote only | 4.3 | Filter sheet/panel | jobs.remote | P0 | planned | AT-D04 |
| FD-09 | Filter: Near me 5/10/25/50 km (core intent; only with real coordinates + permission, else honest limitation; see D-04) | 4.3 | Filter sheet/panel | jobs work-location geography (PostGIS) | P0 (conditional) | planned | AT-D05 |
| FD-10 | Filter: Job type (Full-time, Part-time, One-time project) | 4.3 | Filter sheet/panel | jobs.job_type | P1 (PRD "build later") | planned | AT-D02 |
| FD-11 | Filter: Experience (Fresher, 1–3 yrs, 3+ yrs) | 4.3 | Filter sheet/panel | jobs.experience_level | P1 | planned | AT-D02 |
| FD-12 | Filter: Date posted (Today, 7d, 30d) | 4.3 | Filter sheet/panel | jobs.published_at | P1 | planned | AT-D02 |
| FD-13 | Sort: Newest, Highest pay, Nearest (Nearest disabled without location; Highest pay not mixing pay types) | 4.3 | Results header | jobs | P1 | planned | AT-D06 |
| FD-14 | Filter UI: bottom sheet (mobile) / side panel (desktop), removable chips, Clear all, "N jobs found" | 4.3 | Home | n/a | P0 | planned | AT-D08 |
| FD-15 | Filters persist until cleared incl. app restart | 4.3 | Home | user_preferences | P0 | planned | AT-D09 |
| FD-16 | First-use pre-fill from Interested fields (PRD tension: "build later", see D-05) | 4.3, 11 | Home | user_preferences | P1 | planned | AT-D07 |
| FD-17 | Location permission optional; never blocks browsing; Remote stays discoverable | 4.3 | Filter panel | n/a | P0 | planned | AT-D05 |

### A3. Freelancer application flow (PRD p4)
| ID | Requirement | PRD § | Screen | Entities | Pri | Implemented | AT |
|---|---|---|---|---|---|---|---|
| AP-01 | Open job from feed | 4.4 | Job detail | jobs | P0 | planned | AT-J01 |
| AP-02 | Detail shows title, company, pay, location, required skills, deadline | 4.4 | Job detail | jobs, job_skills, companies | P0 | planned | AT-J01 |
| AP-03 | Apply action sends profile snapshot + CV to company | 4.4 | Apply confirm | applications (snapshot, CV version) | P0 | planned | AT-J02 |
| AP-04 | Application appears under Job Offers as Applied | 4.4 | Job Offers | applications | P0 | planned | AT-J02 |
| AP-05 | Freelancer notified on status change | 4.4, 7 | Notifications | notifications | P0 | planned | AT-NT02 |
| AP-06 | One application per job (DB-unique), double-tap safe | BP §5.3 | Apply | applications unique(job_id,freelancer_id) | P0 | planned | AT-J03 |
| AP-07 | Cannot apply to closed/filled/expired jobs | BP §5.3–5.4 | Apply | jobs | P0 | planned | AT-J04 |

### A4. Company account (PRD p4)
| ID | Requirement | PRD § | Screen | Entities | Pri | Implemented | AT |
|---|---|---|---|---|---|---|---|
| CO-01 | Company name (required) | 2.5 | Company onboarding | company_profiles | P0 | planned | AT-C01 |
| CO-02 | GSTIN required; format check ≠ verified; real verification via approved provider | 2.5, 2.12 | Onboarding; Profile › GST | company_verifications | P0 | planned | AT-V06–V10 |
| CO-03 | Email (required) | 2.5 | Sign-up | profiles | P0 | planned | AT-A02 |
| CO-04 | Phone (required, private) | 2.5 | Onboarding | company private fields | P0 | planned | AT-S03 |
| CO-05 | Company address (required; only business city public) | 2.5 | Onboarding | company_profiles | P0 | planned | AT-C01 |
| CO-06 | About your company | 2.5 | Onboarding / Profile | company_profiles | P0 | planned | AT-C01 |
| CO-07 | Optional: industry, website/social, logo, size/stage, business city | BP §3.2 | Profile | company_profiles | P1 | planned | AT-C02 |
| CO-08 | Public company preview without GSTIN/phone/email/address | BP §3.2 | Company preview | company_profiles | P0 | planned | AT-S05 |

### A5. Company dashboard and job posting (PRD pp4–5)
| ID | Requirement | PRD § | Screen | Entities | Pri | Implemented | AT |
|---|---|---|---|---|---|---|---|
| CD-01 | Nav: Home · Add Post · Profile | 2.6, 4.3 | Company shell | n/a | P0 | planned | AT-N02 |
| CD-02 | Home shows Your Posts; opening a post shows applications | 2.6 | Company Home › Post | jobs, applications | P0 | planned | AT-J10 |
| CD-03 | Chatbot entry throughout company experience | 2.6 | Shell overlay | n/a | P2 | planned | AT-AI01 |
| JP-01 | Job title (required) | 2.6 | Add Post step 1 | jobs | P0 | planned | AT-J05 |
| JP-02 | Description/what the work is | 2.6 | Step 1 | jobs | P0 | planned | AT-J05 |
| JP-03 | Skills needed from controlled list (required vs preferred separate) | 2.6, BP §3.9 | Step 3 | skills, job_skills | P0 | planned | AT-J06 |
| JP-04 | Industry and role from the shared taxonomy | 2.6 | Step 3 | industries, job_roles | P0 | planned | AT-J06 |
| JP-05 | Pay amount/range in ₹ + pay type; min ≤ max; integer paise | 2.6 | Step 4 | jobs | P0 | planned | AT-J07 |
| JP-06 | Job type | 2.6 | Step 4 | jobs | P0 | planned | AT-J07 |
| JP-07 | Experience level | 2.6 | Step 3 | jobs | P0 | planned | AT-J07 |
| JP-08 | Location: city or Remote (consistent) | 2.6 | Step 5 | jobs | P0 | planned | AT-J07 |
| JP-09 | Deadline / last date to apply (not in the past) | 2.6 | Step 5 | jobs | P0 | planned | AT-J07 |
| JP-10 | Recommended: deliverables, duration, start date, hours/timezone, revisions, tools | BP §2.6, 3.3 | Steps 2, 5 | jobs | P1 (deliverables P0 as it seeds workroom) | planned | AT-J08 |
| JP-11 | Preview before publish; show missing/contradictory info; explicit confirm; no auto-publish | BP §3.3 | Step 6 | jobs | P0 | planned | AT-J08 |
| JP-12 | Lifecycle Draft/Open/Closed/Filled; expired treated as not open by query logic | BP §5.4 | Company Home | jobs, job_status_history | P0 | planned | AT-J04 |
| JP-13 | Publish blocked until GST policy satisfied (server-enforced) | 2.12 | Publish | company_verifications | P0 | planned | AT-V09 |
| JP-14 | Duplicate-submit protection + near-duplicate warning | BP §3.13 | Add Post | jobs (idempotency key) | P0 / P1 warning | planned | AT-J09 |

### A6. Applicant review and statuses (PRD p5)
| ID | Requirement | PRD § | Screen | Entities | Pri | Implemented | AT |
|---|---|---|---|---|---|---|---|
| AR-01 | List applicants per own post | 2.7 | Applicant pipeline | applications | P0 | planned | AT-R01 |
| AR-02 | Open applicant: profile + CV | 2.7 | Applicant detail | applications snapshot, Storage cv | P0 | planned | AT-R02 |
| AR-03 | Shortlist / Reject / Hire actions (Reject, Hire confirmed) | 2.7 | Applicant detail | applications, application_status_history | P0 | planned | AT-R03 |
| AR-04 | CV/contact visible only for a real application to an owned job | 2.7, 2.12 | Applicant detail | RLS, Storage | P0 | planned | AT-S01, AT-S02 |
| ST-01 | Status Applied | 2.8 | Tracker, pipeline | applications.status | P0 | planned | AT-R04 |
| ST-02 | Status Viewed (idempotent first open) | 2.8, BP §5.3 | Pipeline | same | P0 | planned | AT-R05 |
| ST-03 | Status Shortlisted | 2.8 | same | same | P0 | planned | AT-R03 |
| ST-04 | Status Rejected (terminal) | 2.8 | same | same | P0 | planned | AT-R03 |
| ST-05 | Status Hired (terminal; atomic with project; capacity-safe) | 2.8, BP §5.7 | same | applications, projects | P0 | planned | AT-R06 |
| ST-06 | Transition rules + timestamps + history, enforced in DB | 2.8, BP §5.3 | n/a | application_status_history | P0 | planned | AT-R07 |
| ST-07 | Freelancer cannot set own status; employer notes private | BP §5.3, 3.14 | n/a | employer_private_notes | P0 | planned | AT-S06 |

### A7. Paywall, chatbot, notifications, verification (PRD pp6–7)
| ID | Requirement | PRD § | Area | Entities | Pri | Implemented | AT |
|---|---|---|---|---|---|---|---|
| PW-01 | Option A monthly unlimited | 2.9 | Docs + "Coming later" placeholder (Accounts › Plans) | none | P2 | planned | AT-PW01 |
| PW-02 | Option B pay per application | 2.9 | same | none | P2 | planned | AT-PW01 |
| PW-03 | Option C free limit then pay | 2.9 | same | none | P2 | planned | AT-PW01 |
| PW-04 | Applying stays free; no fake checkout/prices | BP §2.9 | n/a | none | P0 (constraint) | planned | AT-PW01 |
| AI-01 | Freelancer: natural-language → filters/results (preview + confirm) | 2.10 | AI helper | none (reads jobs) | P2 | planned | AT-AI02 |
| AI-02 | Freelancer: explain a job in plain language | 2.10 | AI helper | jobs | P2 | planned | AT-AI03 |
| AI-03 | Freelancer: profile/CV improvement suggestions | 2.10 | AI helper | profile (user-supplied) | P2 | planned | AT-AI03 |
| AI-04 | Company: rough notes → structured job draft (never auto-published) | 2.10 | AI helper in Add Post | jobs (draft) | P2 | planned | AT-AI04 |
| AI-05 | Company: summarise applicants (authorised data only; no hire decision) | 2.10 | AI helper in pipeline | applications | P2 | planned | AT-AI05 |
| AI-06 | Everyone: FAQ (apply, payments, edit profile) from approved help content | 2.10 | Help/AI helper | static content | P1 (non-AI FAQ) / P2 (LLM) | planned | AT-AI06 |
| AI-07 | Reads only authorised data; user confirms before change/save/publish; no hiring/verification claims | 2.10 | Edge Function | n/a | P2 | planned | AT-AI07 |
| NT-01 | Freelancer: new job matches Interested fields | 2.11 | Notification centre | notifications | P0 (in-app); delivery P1 | planned | AT-NT01 |
| NT-02 | Freelancer: application status changes | 2.11 | same | notifications | P0 | planned | AT-NT02 |
| NT-03 | Company: new application received | 2.11 | same | notifications | P0 | planned | AT-NT03 |
| NT-04 | Company: deadline approaching (needs scheduled job) | 2.11 | same | notifications | P1 | planned | AT-NT04 |
| NT-05 | Push/email = later, real provider + opt-in only | 2.11, 2.13 | n/a | device_push_tokens | P2 | planned | AT-NT05 |
| VP-01 | PAN: format check + provider verification where possible | 2.12 | PAN step | freelancer_verifications | P0 | planned | AT-V01–V05 |
| VP-02 | GSTIN verified through authorised service before publish | 2.12 | Company profile | company_verifications | P0 | planned | AT-V06–V10 |
| VP-03 | PAN, phone, CV never public | 2.12 | RLS/Storage | multiple | P0 | planned | AT-S01–S05 |
| VP-04 | Company sees CV/contact only after applicant applies | 2.12 | RLS | applications | P0 | planned | AT-S01 |

### A8. MVP-vs-later table (PRD p7, BP §2.13)
| ID | PRD item | Column | Mapped to | Pri | Note |
|---|---|---|---|---|---|
| MV-01 | Freelancer and company sign-up | Build first | FR-*, CO-*, AT-A* | P0 | |
| MV-02 | Freelancer dashboard with core filters | Build first | FD-01–09, 14–15, 17 | P0 | |
| MV-03 | Job list and apply flow | Build first | FD-01, AP-* | P0 | |
| MV-04 | Company dashboard, Add Post, view applications | Build first | CD-*, JP-*, AR-* | P0 | |
| MV-05 | Application status | Build first | ST-* | P0 | |
| MV-06 | Basic notifications | Build first | NT-01–03 | P0 | |
| MV-07 | Smart default filters | Build later | FD-16 | P1 | conflict with PRD §4.3; D-05 |
| MV-08 | AI chatbot beyond FAQs | Build later | AI-01–05, 07 | P2 | |
| MV-09 | Paywall | Build later | PW-* | P2 | |
| MV-10 | Automatic PAN / GST verification | Build later | VP-01/02 (real provider) | P0 gate honestly labelled; real provider when configured | D-07 |
| MV-11 | Extra filters and sorting | Build later | FD-10–13 | P1 | D-05 |
| MV-12 | Advanced notifications | Build later | NT-04, NT-05 | P1/P2 | |

### A9. Success metrics (PRD p8, BP §2.14)
| ID | Metric | Source events/tables | Pri | Implemented | AT |
|---|---|---|---|---|---|
| SM-01 | Freelancer + company sign-ups | account_created (role only) | P1 | planned | AT-M01 |
| SM-02 | Jobs posted per week | job_published | P1 | planned | AT-M01 |
| SM-03 | Applications per job | application_submitted | P1 | planned | AT-M01 |
| SM-04 | Successful hires | application_status_changed → Hired | P1 | planned | AT-M01 |
| SM-05 | Weekly returning users | authenticated session events | P1 | planned | AT-M01 |
| SM-06 | Diagnostics (profile completion, verified-employer share, conversion, time to first response, completion, report rate): only if useful | derived | P2 | planned | AT-M01 |

All metrics need a `docs/METRICS_DICTIONARY.md` entry (Prompt 31); no fake chart values.

### A10. Development workflow and open questions (PRD p8)
| ID | Item | Mapped to |
|---|---|---|
| WF-01 | GitHub branches → PR → review → merge → deploy | CLAUDE.md §10; §G |
| OQ-01 | Paywall option + price | D-02 |
| OQ-02 | Minimum age | D-01 |
| OQ-03 | AI model | D-03 |
| OQ-04 | Android / iOS / both | D-04 (blueprint scope amendment: both + desktop web) |
| OQ-05 | Industry / job-role taxonomy | D-06 |
| OQ-06 | App name | D-07 |

### A11. Blueprint additions (BP+, beyond the PRD)
| ID | Requirement | BP § | Area | Entities | Pri | Implemented | AT |
|---|---|---|---|---|---|---|---|
| PF-01 | Headline, summary, grouped skills, experience with outcomes | 3.1 | Profile | freelancer_profiles, experience_entries | P0 basic | planned | AT-F04 |
| PF-02 | Portfolio items (role, tools, outcome, visibility, optional media/link) | 3.1, 10.2 | Portfolio screens | portfolio_items, portfolio_media | P0 basic / P1 rich | planned | AT-F07 |
| PF-03 | CV replacement history; choose CV for new applications | 3.1 | CV screen | freelancer_private | P0 | planned | AT-F05 |
| PF-04 | Self-reported vs verified distinction; no fabricated completeness score | 3.1 | Profile | n/a | P0 | planned | AT-H01 |
| SV-01 | Saved jobs | 3.7 | Home, Saved jobs | saved_jobs | P1 (P0 if time) | planned | AT-J11 |
| SV-02 | Search by title/description/skills/company | 3.7 | Home | jobs, skills | P0 | planned | AT-D01 |
| EV-01 | Applicant evidence-first layout; employer private notes; compare shortlist | 3.4, 3.10 | Applicant detail | employer_private_notes | P0 layout / P1 compare | planned | AT-R02, AT-R08 |
| WR-01 | Project created from hire, with scope snapshot, one per hired application | 3.5, 5.5 | Workroom Overview | projects | P1 (thin slice first) | planned | AT-W01 |
| WR-02 | Tasks (To do → In progress → In review → Done) | 3.5, 5.6 | Tasks | project_tasks | P1 | planned | AT-W02 |
| WR-03 | Milestones (not escrow) | 3.5, 5.6 | Milestones | project_milestones | P1 | planned | AT-W03 |
| WR-04 | Private project files | 3.5 | Files | project_files, Storage | P1 | planned | AT-W04 |
| WR-05 | Versioned deliverables + Approve/Request changes | 3.5, 5.6 | Deliverables | deliverables, versions, reviews | P1 | planned | AT-W05 |
| WR-06 | Discussion | 3.5 | Discussion | project_messages | P1 | planned | AT-W06 |
| WR-07 | Activity history; completion/cancel; read-only afterwards | 3.5, 5.5 | Activity | project_activity | P1 | planned | AT-W07 |
| TR-01 | Reports + neutral wording + private storage + moderator queue (Open/Reviewing/Actioned/Dismissed) | 3.6 | Report, Moderation | reports, moderation_actions | P1 | planned | AT-T01 |
| TR-02 | Safety guidance (neutral); help/support route | 3.6, 3.9 | Help | static | P1 | planned | AT-T02 |
| TR-03 | Account closure / export / deletion request (placeholder must not pretend completion) | 3.6 | Accounts | account_data_requests | P1 before public launch | planned | AT-T03 |
| MT-01 | Explainable match insights (no percentage) | 3.16, Prompt 22 | Job card/detail | derived | P1 | planned | AT-D10 |
| QL-01 | Job quality rules / anti-spam / no fake counts | 3.13 | Jobs | jobs | P0 | planned | AT-J05–J09 |
| NF-01 | Cross-platform: desktop browser Win/macOS, tablet, Android, iOS | 7.2, 9.8 | Whole app | n/a | P0 | planned | AT-X01–X03 |
| NF-02 | Accessibility WCAG 2.2 AA target | 7, Prompt 29 | Whole app | n/a | P1 audit; P0 basics | planned | AT-X04 |
| NF-03 | Privacy-safe analytics | Prompt 31 | n/a | analytics events | P1 | planned | AT-M02 |
| NF-04 | Honest-claims constraint (no fake verification/payment/reviews/scores) | 8, CLAUDE.md §14 | Whole app | n/a | P0 (constraint) | planned | AT-H01 |
| RV-01 | Mutual reviews after completion | 3.8 | n/a | n/a | P2 | planned | none yet |
| PY-01 | Payments / escrow / disputes | 6 P2 | n/a | n/a | P2 / not built | planned | none |

---

## B. User flows

Notation: `[rule]` = server/DB enforced check; `⚠` = confirmation or honest-state point.

### B1. Freelancer: sign-up to completion
1. Welcome → choose **Freelancer** → email + password sign-up → email-verification state if enabled. `[exactly one profile row; role set server-side]`
2. Onboarding steps (progress shown, draft saved): details (name, phone, age, city, employment status) → **PAN step** → experience → skills/sectors → interested fields → CV upload.
3. PAN step: explain why; ⚠ consent text (provisional copy from one content module) → enter PAN → client format check shows **"Format checked: not identity verified"** → PAN sent only to authenticated server adapter `[raw PAN never stored/logged]` → state: Pending / Verified by *provider* / Failed / Needs support. Provider not configured → "Verification unavailable / pending setup". Demo adapter → "Demo only".
4. Profile: headline, summary, portfolio items ("Add work sample"), visibility settings, public-profile preview.
5. Home: feed (Open jobs only, paginated) with search; filters pre-filled from Interested fields if approved (D-05); chips, count, Clear all; filters persisted.
6. Open job → detail (scope, deliverables, required/preferred skills, pay + basis, deadline, company verification state, Report, Save).
7. Apply → ⚠ review sheet: which CV/profile snapshot is sent, optional note, "company will see this information" → confirm. `[authenticated freelancer; job Open; deadline not passed; unique (job_id, freelancer_id); status set to Applied by server; snapshot immutable]`
8. Job Offers tracker: Applied → Viewed → Shortlisted / Rejected / Hired; each change creates a notification `[freelancer cannot change status]`.
9. Hired → notification → open workroom `[access: hired freelancer + owning company only]`.
10. Workroom: read brief/scope snapshot → My next actions → update allowed task statuses, comment, upload files → submit deliverable version (file or link + note).
11. Employer requests changes with feedback → freelancer submits new version (old versions retained) → employer approves.
12. Project marked Completed → read-only; history visible. (Reviews are P2; none shown.)

### B2. Company: sign-up to project completion
1. Welcome → **Company** → sign-up → company profile (name, GSTIN, email, phone, address, about).
2. GST step: explain purpose ⚠ → format check labelled "Format checked" → server adapter submits to approved provider `[no scraping]` → Pending / Verified / Failed / Demo verified (visibly demo-only). Provider down → Pending/Not verified; never success.
3. Add Post wizard (draft autosave): work → deliverables → skills → pay & type → when/where → preview/publish. Publish attempt: `[company verification meets production policy; ownership; valid fields; deadline in future; idempotent]` else blocked with explanation.
4. ⚠ Publish confirmation → job Open.
5. Company Home → post → Applicants pipeline (status tabs, counts). Opening an applicant first time sets **Viewed** once `[idempotent]`.
6. Applicant detail: evidence first (matched skills, experience, portfolio, note), then CV/contact `[only because applicant applied to this company's job]`; private notes.
7. Shortlist / ⚠ Reject (confirm) / ⚠ Hire (confirm) `[allowed transitions; capacity; atomic hire + project creation; no duplicate project on retry]`.
8. Workroom: confirm brief/deliverables/dates → create tasks and milestones → upload reference files → review deliverable versions (Approve, or Request changes with required feedback) → ⚠ mark Completed/Cancelled → read-only.
9. Job becomes Filled when hire capacity is met; closed/filled/expired jobs reject new applications.

### B3. Report job/user → moderator review
1. User taps **Report for review** on job detail / company / profile → reason category + optional details → submit (duplicate protection) → neutral confirmation with reference and what happens next (no response-time promise).
2. Report stored privately `[reported user and ordinary users cannot read; reporter sees only own submission]`.
3. Moderator (server-assigned admin role) opens protected queue → report detail with limited context → status Open → Reviewing → Actioned / Dismissed with internal note `[every action audited; no automatic suspension; reporter identity not shown to reported party]`.
4. Non-moderator hitting the route (or changing client state) gets permission denied from RLS.

### B4. AI helper (P2; non-AI FAQ/filter helper if no key/budget)
Common: server-side Edge Function authenticates caller, checks role/ownership, sends minimum context, labels output "AI-generated suggestion", validates structured output, rate-limits.
- **Freelancer, filters:** "Find remote design jobs in Pune" → proposed filters shown as a preview, editable → ⚠ user taps Apply filters → results. No silent filter change.
- **Freelancer, explain job / improve profile:** read-only output; any edit to the profile is a separate user action with confirmation.
- **Company, job draft:** rough notes → structured draft shown as a preview → ⚠ user edits and confirms; goes through normal wizard (verification gate, preview, publish confirmation). Never auto-published.
- **Company, applicant summary:** only applicants to its own job, only permitted fields, cites profile evidence, no ranking or hire recommendation.
- **FAQ:** answers from approved help content.
- **No credentials/budget:** show guided FAQ/filter helper, no fake live AI. Job text, portfolios and messages are untrusted (prompt-injection safe).

---

## C. Screen inventory

Common states for **every** screen: loading (skeleton), populated, empty (one sentence + one action), validation error (field-level), permission denied, network/server error with Retry, success confirmation where relevant. Table lists only what is specific. Layouts: **M** = phone (bottom nav, single column, bottom sheets), **T** = tablet (rail/adaptive tabs), **D** = desktop browser (persistent sidebar + top bar, max-width content, split panes/tables). Breakpoints 320–767 / 768–1023 / 1024+.

### C1. Shared / auth
| Screen | Purpose | Primary / secondary | Data | Empty / error specifics | Permission | Goes to |
|---|---|---|---|---|---|---|
| Welcome / role choice | Explain product, pick Freelancer/Company | Continue; Log in, Help | none | n/a / offline | public | Sign-up |
| Sign-up | Create account | Create account; terms/privacy ack | auth | weak password, duplicate email | public | Email-verify state or Onboarding |
| Login | Authenticate | Log in; Forgot password | auth | wrong creds, expired session | public | Role Home or next onboarding step |
| Password reset | Recover | Send link | auth | unknown email shown neutrally | public | Login |
| Email-verification state | Wait for verification | Resend | auth | n/a | authed | Onboarding |
| Session loading | Restore session | n/a | session | expired → Login | n/a | Role Home |
| Privacy explanation / consent | Data-use explanation (single content module) | Acknowledge | consent_records | n/a | authed | Next step |
| Help & safety | FAQ, safety tips, support route, report explanation | Contact support | static | n/a | public | n/a |
| 404 / permission denied / maintenance | Safe fallback | Go home | n/a | n/a | any | Home |

### C2. Freelancer
| Screen | Purpose | Primary / secondary | Data | Empty / error specifics | Permission | Goes to |
|---|---|---|---|---|---|---|
| Onboarding steps 1–5 (details, PAN, experience, skills, interests, CV) | Collect all PRD fields | Next; Save & exit, Back | profile tables, Storage | draft restore; upload retry | own | Home |
| PAN verification state | Show honest state | Submit PAN; Retry, Contact support | freelancer_verifications | provider unavailable | own | Accounts |
| Home / jobs feed | Discover jobs | Open job; search, Filter, Save | jobs, companies, preferences | "No jobs match: clear filters" | freelancer; Open jobs only | Job detail |
| Filter sheet (M) / side panel (D) | Set filters | Apply; Clear all | taxonomy, preferences | Near-me disabled-with-reason if no data/permission | freelancer | Home |
| Job detail | Evaluate job | Apply; Save, Report, Company preview | job, skills, company | closed/expired banner, Apply disabled | public fields to authed freelancer | Apply confirm |
| Company preview | See company public info | Back; Report | company_profiles | n/a | authed | n/a |
| Saved jobs | Revisit saved | Open; Unsave | saved_jobs | "Nothing saved yet" | own | Job detail |
| Apply review / confirmation / success | Send snapshot | Confirm application; Cancel | profile snapshot, CV | duplicate, closed, verification gate message | freelancer | Job Offers |
| Job Offers (tracker) | Track applications | Open; filter by status | applications, history | "No applications yet: browse jobs" | own | Application detail / Workroom |
| Application detail / history | See status timeline | n/a | applications, history | n/a | own (no employer notes) | Workroom if Hired |
| Accounts hub | Profile, verification, preferences, help, plans | Edit | profile | n/a | own | children |
| Profile edit / skills / experience | Maintain profile | Save | profile tables | n/a | own | Accounts |
| Portfolio list / add-edit item | Show work evidence | Add work sample; reorder, archive, delete (confirm) | portfolio_* | "Add your first work sample" | own | Profile preview |
| Public profile preview | See employer-facing view | Edit | public fields only | n/a | own | n/a |
| CV upload/replace | Manage CV | Upload; Replace, Download own | Storage cv | file type/size errors, retry | own | Accounts |
| Notifications + preferences | Read/mark read; choose categories | Open item; Mark all read | notifications | "You're all caught up" | own | Authorised target screen |
| Plans (placeholder) | Show "Coming later" | n/a | static | n/a | authed | n/a |
| Data/closure request | Support placeholder | Contact support | account_data_requests | no fake completion | own | n/a |

### C3. Company
| Screen | Purpose | Primary / secondary | Data | Empty / error specifics | Permission | Goes to |
|---|---|---|---|---|---|---|
| Company onboarding / profile | Required company fields | Save | company_profiles | validation | owner | Home |
| GST verification state | Honest status | Submit GSTIN; Retry | company_verifications | provider down → Pending | owner | Profile |
| Company Home (Your Posts) | Manage posts by Draft/Open/Closed/Filled | Add Post; open post | jobs, applicant counts | "Post your first job" | own jobs | Post overview |
| Add Post wizard (6 steps) | Create structured job | Next / Publish | jobs, taxonomy | draft recovery; blocked-publish explanation | verified owner to publish | Preview |
| Preview + publish confirmation | See job as freelancer sees it | Publish; Edit | job draft | missing/contradictory warnings | owner | Post overview |
| Drafts list | Resume drafts | Open | jobs(draft) | "No drafts" | owner | Wizard |
| Post overview / manage | Edit, close, view applicants | Applicants; Close (confirm) | job | closed/expired labels | owner | Pipeline |
| Applicant pipeline | Scan applicants | Open applicant; status filter | applications | "No applicants yet" | owner of job | Applicant detail |
| Applicant detail | Decide | Shortlist; Reject/Hire (confirm), note | snapshot, portfolio, CV | "Not provided" for missing data | owner of job, applicant applied | Workroom on Hire |
| Shortlist compare | Compare few candidates on same criteria | Hire | derived | <2 candidates message | owner | Detail |
| Private notes | Employer-only notes | Save | employer_private_notes | n/a | owner only | n/a |
| Company profile / preview | Edit; public preview | Save | company_profiles | n/a | owner | n/a |
| Notifications | as freelancer | | | | | |

### C4. Project workroom (both roles)
| Screen | Purpose | Primary action (role-adjusted) | Data | Empty / error specifics | Permission | Goes to |
|---|---|---|---|---|---|---|
| Overview | Brief snapshot, next action, due dates, awaiting-review | Next action | projects + summaries | "Setup" state | hired freelancer + owning company | tabs |
| Tasks list/board + detail | Work breakdown | Company: add task; Freelancer: update status | project_tasks | "No tasks yet" | participants (status rules by role) | Task detail |
| Milestones | Terms/progress tracker (not escrow) | Update state | project_milestones | empty | participants | n/a |
| Files | Private files | Upload | project_files, Storage | upload retry | participants | n/a |
| Deliverables / Review | Versions, feedback | Freelancer: submit version; Company: Approve / Request changes | deliverable_* | "Nothing submitted" | participants; review: company only | History |
| Discussion | Project chat/comments | Send | project_messages | send-failed retry | participants | n/a |
| Activity | Timeline | n/a | project_activity | n/a | participants | n/a |
| Complete / cancel dialog | Close project | Confirm | projects | n/a | company | read-only workroom |

Layouts: M uses segmented tabs; D uses a left sub-nav or split task/detail pane.

### C5. Moderation and AI
| Screen | Purpose | Primary / secondary | Data | States | Permission | Goes to |
|---|---|---|---|---|---|---|
| Report dialog | Submit report | Submit | reports | duplicate warning | authed | confirmation |
| Report confirmation | Neutral reference | Done | n/a | n/a | reporter | n/a |
| Moderation queue | Review reports | Open; filter by state | reports | "Queue empty" | moderator only | Report detail |
| Report detail / action | Decide | Set state; note | reports, moderation_actions | n/a | moderator only | Queue |
| AI helper panel | Assist | Preview suggestion; Confirm/Dismiss | context-limited | provider-outage fallback | authed | in-place |

---

## D. Feature backlog

Task IDs `T-xx`; "Deps" lists prerequisite tasks. Owner = P1/P2/P3 (see §G). Shared files single-owned: `app/_layout`, theme tokens, shared primitives, `package.json`/config (P1); `supabase/migrations/**`, `supabase/config`, Edge Functions (P3).

### P0 – core marketplace
| ID | Task | Deps | Owner | Reqs |
|---|---|---|---|---|
| T-01 | Baseline repo hygiene: `.gitignore`, `.env.example`, README stub | none | P1 | audit §7 |
| T-02 | Taxonomy + skills catalogue seed proposal (docs) | D-06 | P3 | JP-03/04, FD-04/05 |
| T-03 | Scaffold Expo/TS/Router app shell, route groups, role-aware nav (M/T/D), primitives | T-01 | P1 | FD-02, CD-01, NF-01 |
| T-04 | Schema design + RLS matrix (docs, then reviewed migrations) for P0 tables | T-02 | P3 | all |
| T-05 | Supabase client + env handling + typed repositories | T-03, T-04 | P3 | CLAUDE.md §8 |
| T-06 | Auth: sign-up/login/reset/session, trusted role | T-03, T-05 | P1 (UI) + P3 (policy) | AT-A* |
| T-07 | Freelancer onboarding steps + profile edit (no PAN yet) | T-06 | P2 | FR-01–12 |
| T-08 | PAN step UI + format check + state display + privacy copy module | T-07 | P2 | FR-07 |
| T-09 | PAN verification Edge Function adapter (sandbox/demo + provider-ready) + consent record | T-04 | P3 | VP-01 |
| T-10 | CV upload/replace (private bucket, validation) | T-04, T-07 | P2 (UI) / P3 (bucket policy) | FR-11 |
| T-11 | Basic portfolio items + public-profile preview | T-07 | P2 | PF-02 |
| T-12 | Company onboarding + profile + public preview | T-06 | P3 | CO-01–08 |
| T-13 | GST adapter Edge Function + status UI + publish gate (DB/function) | T-04, T-12 | P3 | CO-02, JP-13 |
| T-14 | Add Post wizard (draft, preview, publish, validation, idempotency) | T-12, T-13 | P3 | JP-* |
| T-15 | Company Home: Your Posts, close/edit, lifecycle states | T-14 | P3 | CD-02, JP-12 |
| T-16 | Freelancer Home: feed, search, pagination, core filters (industry/role/pay/city/remote), chips, count, persistence | T-05, T-14 (seed data ok) | P2 | FD-01–08, 14, 15, 17 |
| T-17 | Near-me radius (PostGIS) or documented limitation | T-04, T-16 | P3 (query) / P2 (UI) | FD-09 |
| T-18 | Job detail + company preview + Save | T-16 | P2 | AP-01/02, SV-01 |
| T-19 | Apply flow with snapshot + duplicate/closed guards | T-18, T-10 | P2 (UI) / P3 (RPC/constraint) | AP-03–07 |
| T-20 | Job Offers tracker + application detail/history | T-19 | P2 | AP-04, ST-* |
| T-21 | Applicant pipeline + applicant detail (evidence first), CV access via signed URL | T-19 | P3 | AR-01/02/04 |
| T-22 | Status transitions + history + Viewed-once + Hire (atomic, creates project row in P1) | T-21 | P3 | AR-03, ST-* |
| T-23 | In-app notifications: new application, status change, new matching job | T-22 | P3 (server events) / P1 (notification UI) | NT-01–03 |
| T-24 | RLS negative + Storage tests, duplicate-hire tests | T-04.. | P3 | AT-S* |
| T-25 | Synthetic seed/demo data + one E2E (freelancer ↔ company) | T-22 | P1 | demo |

### P1 – delivery and differentiation
| ID | Task | Deps | Owner |
|---|---|---|---|
| T-30 | Workroom thin slice: project from hire, overview, 1 task, deliverable submit → review (request changes/approve) | T-22 | P3 (data) / P1 (shell) |
| T-31 | Tasks, milestones, files (private), discussion, activity | T-30 | P3 |
| T-32 | Freelancer-side workroom screens ("My next actions", submit, versions) | T-30 | P2 |
| T-33 | Extra filters (job type, experience, date) + sort; smart default filters (after D-05) | T-16 | P2 |
| T-34 | Rich portfolio (media, visibility, reorder) + shortlist compare | T-11, T-21 | P2 / P3 |
| T-35 | Saved-jobs view | T-18 | P2 |
| T-36 | Reports + moderation queue + safety guidance | T-04 | P3 |
| T-37 | Explainable match insights | T-16 | P2 |
| T-38 | Deadline-approaching notifications (scheduled), notification preferences | T-23 | P3 |
| T-39 | Non-AI FAQ/help content + filter helper | T-16 | P1 |
| T-40 | Privacy-safe analytics + metrics dictionary | core stable | P1 |
| T-41 | Account closure/data request placeholder (honest) | T-06 | P1 |
| T-42 | Design system, per-role polish, accessibility/responsive audit | functionality stable | P1 (tokens) / P2, P3 (own screens) |

### P2 – advanced
| ID | Task | Deps | Owner |
|---|---|---|---|
| T-50 | AI helper Edge Function + UI (after D-03) | T-16, T-14, T-21 | P3 (function) / P1 (UI) |
| T-51 | Push/email notifications with real provider | D-07 | P3 |
| T-52 | Plans placeholder + monetisation doc | D-02 | P1 |
| T-53 | Reviews/ratings, payments, advanced analytics, company teams | decisions | later |
| T-54 | Web deployment + mobile builds + platform matrix | release | P1 |

Dependency rule: merge shared contracts (route names, types, tokens, migration for a table) before parallel UI work; no two owners share a file (see §G).

---

## E. Acceptance criteria

Each is observable (pass/fail), uses synthetic accounts: Freelancers **FA, FB**, Companies **CA, CB**, non-project user **NP**, moderator **MOD**.

### Auth and roles
- **AT-A01** New freelancer signs up → one `profiles` row with role freelancer → lands on onboarding; session survives app restart; logout returns to Welcome and protected routes redirect.
- **AT-A02** New company signs up → role company → company onboarding.
- **AT-A03** FA edits local storage/payload to claim `company` or `admin` → server rejects; company routes show permission denied; no company data returned by queries.
- **AT-A04** Weak password, duplicate email, expired session and offline each show a specific recovery message.

### Freelancer profile / PAN / CV
- **AT-F01–F03** Each required field blocks "Next" with a field-level message when empty/invalid; age below configured minimum blocked (once D-01 set); phone not present in any public-profile response.
- **AT-F04** Skills/experience added, edited, deleted; appear in public preview only per visibility.
- **AT-F05** CV upload accepts allowed types/size, rejects others; replace keeps prior submitted application's CV unchanged.
- **AT-F06** Edits persist after restart.
- **AT-F07** FA manages own portfolio items; FB cannot read/alter FA's private items (403/empty).
- **AT-V01** Invalid PAN format rejected. **V02** Valid format shows "Format checked, not identity verified", never "Verified". **V03** Provider not configured → "Verification unavailable / pending setup", user not marked verified. **V04** Sandbox adapter result shows "Demo only". **V05** After a verification run, search DB rows, auth metadata, function/client logs, analytics payloads, URLs and UI for the raw test PAN: zero hits. FA cannot set own verification state.
- **AT-V06–V08** GSTIN invalid format rejected; valid format shows "Format checked"; provider pending/failure shown honestly; demo-verified shows "Demo verified" with no genuine badge.
- **AT-V09** Unverified CA calls publish (UI and direct API/RPC) in production mode → rejected. **V10** CB cannot edit CA's verification or profile.

### Discovery and application
- **AT-D01** Feed shows only Open, non-expired jobs, paginated (page size capped); search by title/skill/company returns matches.
- **AT-D02** Industry + dependent role (+ job type/experience/date once P1) combine as AND; role list changes when industry changes.
- **AT-D03** Pay range filter only matches same pay type; "Highest pay" never orders per-month against per-project amounts.
- **AT-D04** City and Remote-only filters work; Remote jobs stay visible when location permission is denied.
- **AT-D05** Near-me: either returns only jobs within the chosen radius using real coordinates after permission, or is disabled with a stated reason; no stored user coordinates.
- **AT-D06** Sort options produce stable, verifiable order; Nearest disabled without location.
- **AT-D07** First-time defaults equal Interested fields (when approved) and are editable.
- **AT-D08** Chips removable, Clear all resets, count equals result total.
- **AT-D09** Filters persist after restart and after open-job-and-back.
- **AT-D10** Each match line traces to a real field; no percentage appears; missing data shows "Not provided".
- **AT-J01** Job detail shows title, company, pay + basis, location, required skills, deadline, verification state.
- **AT-J02** FA applies → status Applied, snapshot recorded, appears in Job Offers; company sees it.
- **AT-J03** Second apply (UI double-tap and direct API) blocked by unique constraint; exactly one row.
- **AT-J04** Closed, Filled, expired (deadline passed, stored state still Open) all reject apply and are hidden from the feed but visible to owner/applicants.
- **AT-J05–J07** Missing title/description/industry/role/pay basis/job type/location/deadline or min > max or past deadline blocks publish with field messages.
- **AT-J08** Preview equals saved detail; missing/contradictory warnings shown; no publish without confirmation.
- **AT-J09** Double-tap Publish creates one job.
- **AT-J10** CA sees only own posts; CB cannot read/edit/close them.
- **AT-J11** Save/unsave works; FB cannot read FA's saved jobs.

### Review, statuses, hiring
- **AT-R01** CA's pipeline lists only applicants to CA's job; status filter by exact labels.
- **AT-R02** Applicant detail shows evidence before CV; CV opens via short-lived signed URL.
- **AT-R03** Shortlist, Reject, Hire recorded with actor/timestamp/history; Reject and Hire require confirmation.
- **AT-R04** Freelancer tracker shows current status and history without employer notes.
- **AT-R05** Reopening an applicant creates no extra Viewed event.
- **AT-R06** Two simultaneous hires on a one-opening job: exactly one succeeds; exactly one project exists; retry creates no duplicate.
- **AT-R07** Invalid transitions (e.g. Rejected → Shortlisted, Applied → Shortlisted) rejected at the DB even via direct API.
- **AT-R08** Compare view applies identical criteria to every candidate.

### Notifications
- **AT-NT01** New matching job notifies only freelancers whose interests match. **NT02** Status change notifies only that freelancer, once per event (retry-safe). **NT03** New application notifies only owning company. **NT04** Deadline reminder targets only owning company. **NT05** No push/email claimed unless provider configured. Notification previews contain no PAN/CV/phone. Mark-read persists; user cannot query another user's notifications.

### Security / privacy (cross-role)
- **AT-S01** CA cannot fetch FA's CV/phone unless FA applied to a CA job; CB cannot inherit that access.
- **AT-S02** Direct Storage path guess/URL for another user's CV returns denied.
- **AT-S03** Phone never in any public/other-user response.
- **AT-S04** FB cannot read FA's CV; anon cannot list buckets/objects.
- **AT-S05** Public company preview contains no GSTIN, phone, email, precise address.
- **AT-S06** FA cannot update own application status, role, verification state, or read employer notes.
- **AT-S07** For every exposed table: RLS enabled; anon, FB, CB, NP negative tests documented and passing; grants, views, RPCs and SECURITY DEFINER functions reviewed.
- **AT-S08** Search repo, client bundle, source maps and Git history for service/secret keys, DB password, provider/AI/payment keys: none; only publishable Supabase config in client.

### Workroom
- **AT-W01** Hire creates exactly one project with scope snapshot; NP, FB, CB cannot open it. **W02** Task status moves only along allowed transitions by permitted roles; reopening logged. **W03** Milestone UI states "tracker, not payment". **W04** Project files private; outsider access denied. **W05** v1 submit → request changes (feedback required) → v2 submit → approve; v1 + feedback remain visible; reviewer ID and timestamps stored; only owning company may review. **W06** Outsider cannot read/post messages. **W07** Activity matches real DB changes, cannot be forged by client payload, contains no signed URLs/PII; Completed/Cancelled project is read-only.

### Trust, AI, monetisation, metrics, cross-platform
- **AT-T01** FA reports a job; CA/reported user cannot read it; non-moderator denied the queue; MOD changes state and an audit row exists. **T02** Warnings use neutral wording, no fraud accusation. **T03** Account-closure placeholder never claims completed deletion.
- **AT-AI01** Chat entry doesn't obscure nav. **AI02** Filter suggestion previewed/editable, applied only after click. **AI03** Read-only explanations. **AI04** Draft not published without wizard confirmation. **AI05** CA's AI cannot access CB's applicants. **AI06** FAQ answers from approved content. **AI07** No key/budget → non-AI helper, no "live AI" claim; no raw PAN/GSTIN/private contact in the prompt payload; provider outage degrades gracefully.
- **AT-PW01** No checkout, price or limit is visible; Plans says "Coming later"; applying works unlimited.
- **AT-M01** Each metric has a dictionary entry (numerator, denominator, window, exclusions). **M02** Analytics payloads contain none of: PAN, GSTIN, names, phone/email, CV, message text, signed URLs; analytics failure never blocks apply/hire.
- **AT-N01/N02** Freelancer shows only Home/Job Offers/Accounts; company only Home/Add Post/Profile (sidebar on desktop, bottom nav on phone).
- **AT-X01** Core journeys pass in Chrome/Edge (Windows), Safari/Chrome (macOS), Android, iOS. **X02** No horizontal overflow at 320 px; tested at 360×800, 390×844, 768×1024, 1024×768, 1280×800, 1440×900. **X03** Keyboard-only: logical tab order, visible focus, Esc closes dialogs; no hover-only actions. **X04** Status not colour-only; reduced motion respected; WCAG 2.2 AA checks documented (no compliance claim without audit).
- **AT-H01** No screen shows fake verification, reviews, payments, escrow, match percentages, applicant/view counts or urgency labels.
- **E2E-1 (cross-role):** CA verified (demo) posts job → FA applies → CA views/shortlists/hires → FA notified → workroom → deliverable v1 → changes → v2 → approved → completed; FB/CB/NP denied at every step.

---

## F. Unresolved decisions (not decided here)

| ID | Decision | Blueprint recommendation / constraint | Needs | Blocks |
|---|---|---|---|---|
| D-01 | Minimum freelancer age | Configurable; 18+ simplest first release; launch-blocking | Mentor/legal | T-07, public launch |
| D-02 | Paywall option (monthly / per-application / free limit) and price | Applying free; no fake checkout | Team + user validation | T-52 only |
| D-03 | Runtime AI model, API access, budget | Server-side only; non-AI helper otherwise | Credentials, budget, data terms | T-50 |
| D-04 | Platform/release: Android/iOS store timing, desktop web host/domain, PWA yes/no (blueprint: core scope = desktop browser + Android + iOS; PWA/offline/native desktop out of MVP) | Preserve stack after audit | Mentor/team, Apple/Google accounts | T-54; Near-me depends on PostGIS check (FD-09) |
| D-05 | PRD tension: smart default filters and extra filters/sort listed in both §4.3 and "build later" | P1 unless mentor says otherwise | Mentor | T-33 |
| D-06 | Industry and job-role catalogue | Start with PRD industries + mentor-approved roles; moderated new-skill suggestions | Team/mentor | T-02, T-14, T-16 |
| D-07 | App name and brand direction; verification provider(s), retention, legal copy, production credentials | Server adapter, honest states, qualified legal review | Backend owner + legal | T-09, T-13, public launch |
| D-08 | Hosted Supabase: confirm project identity (`free`, `ap-southeast-2` are screenshot clues), pause/backup plan | Don't change region/reset | Backend owner | T-05 |
| D-09 | Company team accounts (one owner for v1); multiple openings per job (default 1) | Owner-only first | Team | T-22 |
| D-10 | Portfolio/file limits, accepted types, storage budget; review/ratings rules; support contact route | Private by default | Team | T-10, T-34 |

---

## G. Team assignment

Roles per BP §11: **P1** Product lead / integrator; **P2** Freelancer experience; **P3** Employer + backend/security. Rule: one primary owner per module; reviewer ≠ owner; migrations reviewed by P3's counterpart who is strongest in SQL (default P1 reviews schema-affecting UI contracts; P3 owns approvals).

| Area / tasks | Owner | Reviewer |
|---|---|---|
| T-01, T-03 shell/nav/tokens/primitives | P1 | P3 |
| T-04, T-05 schema, RLS, Storage, client | P3 | P1 |
| T-06 auth UI | P1 | P2 |
| T-06 auth policies/trigger | P3 | P1 |
| T-07–T-11 freelancer onboarding, PAN UI, CV, portfolio | P2 | P3 (security) |
| T-09 PAN adapter | P3 | P1 |
| T-12–T-15 company onboarding, GST, Add Post, Company Home | P3 | P2 |
| T-16–T-20 feed, filters, detail, apply, tracker | P2 | P1 |
| T-17 near-me query | P3 | P2 |
| T-21–T-22 pipeline, statuses, hire | P3 | P1 |
| T-23 notifications | P3 (events) | P2 |
| T-24 security tests | P3 | P1 |
| T-25 seed + E2E | P1 | P2 and P3 |
| T-30–T-31 workroom data/employer side | P3 | P1 |
| T-32 freelancer workroom screens | P2 | P3 |
| T-33–T-35, T-37 | P2 | P1 |
| T-36 reports/moderation | P3 | P2 |
| T-39–T-42, T-52, T-54 | P1 | P2 or P3 |
| T-50 AI function / UI | P3 / P1 | P1 / P3 |

**Single-owner shared files** (others request changes via PR comment to the owner):
- P1: `app/_layout.*`, role route-group layouts, theme/tokens, shared primitives (Screen, Button, TextField, Card, StatusBadge, Empty/Error/Loading), `package.json`, lockfile, `app.config.*`, `tsconfig`, lint/test config, README, `.env.example`, CI.
- P3: `supabase/migrations/**`, `supabase/config.toml`, `supabase/functions/**`, generated DB types, RLS/Storage policy docs, shared Supabase client and repository base.
- P2: `features/freelancer/**` and freelancer route group screens; shared **filter state/types** only after the contract is agreed with P1.
- P3: `features/company/**`, `features/workroom` data layer; P2 owns freelancer workroom screens under `features/workroom/freelancer/**`; shared workroom types owned by P3.
- Shared contracts (route names, DB types, taxonomy, notification types, status enums) are merged first, by their single owner, before parallel UI work.

---

## Completeness review
Cross-checked against BP §2 (PRD): every §2.1 field, §2.2 nav/list/chatbot, all §2.3 filters and interaction rules, §2.4 apply steps, §2.5 company fields, §2.6 nav + job fields, §2.7–2.8 review + five statuses, §2.9 paywall options A/B/C, §2.10 all five chatbot use cases + FAQ, §2.11 four notifications, §2.12 verification/privacy, §2.13 build-first/later rows, §2.14 five metrics, §2.15 six open questions appear in §A. Both mandated journeys reach project completion in §B1/B2. Known gaps by design: implemented-file cells are all `planned` (empty repo); reviews/ratings, payments, push/email have no acceptance test yet because they are P2/not built; per-screen field lists will be refined in `ROUTES_AND_COMPONENTS.md` (Prompt 3).
