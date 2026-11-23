# Routes and Component Contracts

Companion to `docs/ARCHITECTURE.md`. Proposal for approval; nothing implemented. Screen IDs refer to `docs/IMPLEMENTATION_MAP.md` §C; test IDs (AT-*) to §E.

## 1. Routing conventions
- Expo Router file-based routes in `app/`. Route files are thin: they import a Screen from `src/features/*`.
- Role areas use **real path segments** (`freelancer/`, `company/`, `admin/`), not same-named groups, so URLs are distinct and refresh-safe on desktop. Only the auth screens use a group, `(auth)`.
- The **workroom is shared** at `/projects/[projectId]/...` because both roles use it; actions are adjusted per role and membership is enforced by RLS.
- Dynamic ids are UUIDs. **No personal data in URLs or query strings** (no PAN, GSTIN, phone, email, file paths, signed URLs). Filter state is not put in the URL in v1.
- Guards run in layouts (`AccessGate` → role layout). They are UX; the database is the boundary (ARCHITECTURE §5).
- Navigation chrome: phone = bottom tabs, tablet = rail, desktop = sidebar + top bar (one `AdaptiveShell` around the same routes).

## 2. Route map and permissions
Legend: ✔ allowed · ✖ denied (permission-denied or redirect) · → redirect. "Owner" = company that owns the job; "Participant" = hired freelancer or owning company. "Server rule" is what the DB enforces independently.

### 2.1 Shared / auth (public or session-state)
| Route | Screen | Anon | Authed | Server rule / note |
|---|---|---|---|---|
| `/` | Redirect via AccessGate | → `/welcome` | → role home | n/a |
| `/welcome` | Welcome + role choice | ✔ | → home | n/a |
| `/signup` | Sign-up (role passed in state, not trusted) | ✔ | → home | role assigned server-side at creation |
| `/login` | Login | ✔ | → home | Supabase Auth |
| `/reset-password` | Request reset | ✔ | → home | Auth |
| `/reset-password/confirm` | Set new password (recovery session) | ✔ link only | n/a | Auth |
| `/verify-email` | Email-verification state | ✔ | ✔ | Auth setting dependent |
| `/onboarding/[step]` | Role-specific onboarding step router (renders freelancer or company steps by `profiles.role`) | → login | own role | own rows only |
| `/privacy` | Privacy explanation (single content module; provisional copy) | ✔ | ✔ | n/a |
| `/help` | Help, safety, support route | ✔ | ✔ | n/a |
| `/not-authorized` | Permission denied | ✔ | ✔ | n/a |
| `+not-found` | 404 | ✔ | ✔ | n/a |

### 2.2 Freelancer — `app/freelancer/`
Tabs: Home · Job Offers · Accounts (BP §4.2).
| Route | Screen | Freelancer | Others | Server rule |
|---|---|---|---|---|
| `/freelancer/home` | Jobs feed, search, filter chips | ✔ | ✖ | Open, non-expired jobs only; public job fields |
| `/freelancer/jobs/[jobId]` | Job detail (+ apply, save, report) | ✔ | ✖ | public job fields; apply via RPC |
| `/freelancer/jobs/[jobId]/apply` | Apply review → confirm → success | ✔ | ✖ | RPC: open, deadline, unique, snapshot |
| `/freelancer/companies/[companyId]` | Company public preview | ✔ | ✖ | no GSTIN/phone/email/address |
| `/freelancer/saved` | Saved jobs | ✔ | ✖ | own rows |
| `/freelancer/offers` | Job Offers tracker | ✔ | ✖ | own applications |
| `/freelancer/offers/[applicationId]` | Application detail + history | ✔ (own) | ✖ | no employer notes; link to workroom if Hired |
| `/freelancer/accounts` | Accounts hub | ✔ | ✖ | n/a |
| `/freelancer/accounts/profile` | Profile edit | ✔ | ✖ | own rows; role/verification not writable |
| `/freelancer/accounts/profile/preview` | Employer-facing preview | ✔ | ✖ | public fields only |
| `/freelancer/accounts/skills` | Skills | ✔ | ✖ | own |
| `/freelancer/accounts/experience` | Experience list/edit | ✔ | ✖ | own |
| `/freelancer/accounts/portfolio` | Portfolio list | ✔ | ✖ | own |
| `/freelancer/accounts/portfolio/[itemId]` | Add/edit item (`new` for create) | ✔ | ✖ | own; visibility enforced |
| `/freelancer/accounts/cv` | CV upload/replace/download own | ✔ | ✖ | private bucket, own prefix |
| `/freelancer/accounts/verification` | PAN verification state/submit | ✔ | ✖ | via `verify-pan` only; state read-only to user |
| `/freelancer/accounts/notifications` | Notification centre + preferences | ✔ | ✖ | own |
| `/freelancer/accounts/plans` | "Coming later" placeholder (P2) | ✔ | ✖ | no entitlement logic |
| `/freelancer/accounts/data-requests` | Closure/export placeholder | ✔ | ✖ | honest placeholder |
| `/freelancer/assistant` | FAQ/filter helper (AI later) | ✔ | ✖ | AI via Edge Function |

### 2.3 Company — `app/company/`
Tabs: Home · Add Post · Profile (BP §4.3).
| Route | Screen | Company | Others | Server rule |
|---|---|---|---|---|
| `/company/home` | Your Posts (Draft/Open/Closed/Filled) | ✔ | ✖ | own jobs |
| `/company/post/new` | Add Post wizard (step in state: work, deliverables, skills, pay, when/where, preview) | ✔ | ✖ | create draft; publish gated by verification |
| `/company/post/[jobId]/edit` | Edit draft/open job | ✔ (owner) | ✖ | ownership; scope changes audited if applicants exist |
| `/company/jobs/[jobId]` | Post overview/manage (preview, close) | ✔ (owner) | ✖ | ownership |
| `/company/jobs/[jobId]/applicants` | Applicant pipeline | ✔ (owner) | ✖ | applications to owned job only |
| `/company/jobs/[jobId]/applicants/[applicationId]` | Applicant detail (evidence → CV/contact) | ✔ (owner) | ✖ | relationship = application to owned job; signed URL for CV |
| `/company/jobs/[jobId]/compare` | Shortlist compare (P1) | ✔ (owner) | ✖ | same |
| `/company/profile` | Company profile edit | ✔ | ✖ | own row |
| `/company/profile/preview` | Public preview | ✔ | ✖ | public fields |
| `/company/profile/verification` | GST state/submit | ✔ | ✖ | via `verify-gst`; state read-only to user |
| `/company/notifications` | Notification centre | ✔ | ✖ | own |
| `/company/assistant` | FAQ/draft helper (AI later) | ✔ | ✖ | Edge Function |

### 2.4 Project workroom — `app/projects/[projectId]/` (both roles)
Created on Hire (P1). Tab bar on phone, sub-nav on desktop.
| Route | Screen | Participant | Others | Server rule |
|---|---|---|---|---|
| `/projects/[projectId]` | Overview (brief snapshot, next action, awaiting-review) | ✔ | ✖ | membership (hired freelancer or owning company) |
| `/projects/[projectId]/tasks` | Tasks list/board | ✔ | ✖ | membership; status transitions by role |
| `/projects/[projectId]/tasks/[taskId]` | Task detail, comments, attachments | ✔ | ✖ | same |
| `/projects/[projectId]/milestones` | Milestones (tracker, not escrow) | ✔ | ✖ | same |
| `/projects/[projectId]/files` | Private files | ✔ | ✖ | Storage policy by project |
| `/projects/[projectId]/deliverables` | Deliverables list | ✔ | ✖ | membership |
| `/projects/[projectId]/deliverables/[deliverableId]` | Versions + review (company: Approve/Request changes; freelancer: submit new version) | ✔ | ✖ | review: owning company only; versions immutable |
| `/projects/[projectId]/discussion` | Discussion | ✔ | ✖ | members only |
| `/projects/[projectId]/activity` | Activity timeline | ✔ | ✖ | server-written events |

Entry points: freelancer from `/freelancer/offers/[applicationId]` when Hired; company from `/company/jobs/[jobId]/applicants/[applicationId]` after Hire.

### 2.5 Moderator (in scope, P1) — `app/admin/`
| Route | Screen | Moderator | Others | Server rule |
|---|---|---|---|---|
| `/admin` | redirect to `/admin/reports` | ✔ | ✖ | role `admin` assigned only by controlled process |
| `/admin/reports` | Report queue (state filter) | ✔ | ✖ | RLS: moderators only |
| `/admin/reports/[reportId]` | Report detail + set state + internal note | ✔ | ✖ | action audited; reporter identity hidden from reported party |

Report submission is a dialog (not a route) opened from job detail, company preview and profile views.

### 2.5b Layout files (proposed)
```
app/_layout.tsx                         providers + AccessGate (P1)
app/(auth)/_layout.tsx                  welcome, signup, login, reset-password, verify-email
app/onboarding/[step].tsx               role-aware steps
app/freelancer/_layout.tsx              role guard + AdaptiveShell(tabs: home, offers, accounts)
app/freelancer/{home,saved,offers,accounts,jobs,companies,assistant}...
app/company/_layout.tsx                 role guard + AdaptiveShell(tabs: home, post, profile)
app/company/{home,post,jobs,profile,notifications,assistant}...
app/projects/[projectId]/_layout.tsx    membership guard + workroom sub-nav
app/admin/_layout.tsx                   moderator guard
app/help.tsx  app/privacy.tsx  app/not-authorized.tsx  app/+not-found.tsx
```

## 3. Component contracts
Conventions: all components are presentational (no Supabase), take typed props, expose accessibility props (`accessibilityLabel`/role), use theme tokens, and implement the loading/empty/error variants listed. `Job`, `Application`, etc. are domain types from `shared/types`. Callbacks are named `onX`. Ownership: **P1** unless stated.

### 3.1 Primitives (P1, Prompt 4 scope)
| Component | Props (key) | Notes |
|---|---|---|
| `Screen` | `title`, `scroll?`, `maxWidth?`, `actions?` | safe area, keyboard-aware, desktop max-width |
| `Button` | `label`, `onPress`, `variant: primary|secondary|danger|ghost`, `loading?`, `disabled?`, `icon?` | one primary per screen; blocks double-tap while `loading`; ≥44 px target; visible focus |
| `TextField` | `label`, `value`, `onChangeText`, `error?`, `helper?`, `secure?`, `required?`, `keyboardType?` | error linked to field; `sensitive` flag disables autofill logging |
| `Select`, `Checkbox`, `Radio`, `Tabs`, `Avatar`, `Divider`, `Toast` | standard | Tabs usable as segmented control |
| `Card` | `children`, `onPress?`, `padding` | |
| `StatusBadge` | see §3.3 | text + icon, not colour alone |
| `Skeleton` | `variant`, `lines` | |

### 3.2 State components (P1)
| Component | Props | Contract |
|---|---|---|
| `LoadingState` | `variant: list|detail|form`, `label?` | skeleton, announces busy |
| `EmptyState` | `message`, `actionLabel?`, `onAction?`, `icon?` | one sentence + one action |
| `ErrorState` | `error: AppError`, `onRetry?` | maps `permission_denied`/`network`/`not_found` to distinct copy; no raw error text |
| `PermissionDenied` | `onGoHome` | |
| `ConfirmDialog` | `title`, `consequence`, `confirmLabel`, `cancelLabel`, `destructive?`, `onConfirm`, `onCancel`, `busy?` | used for Reject, Hire, Delete, Close job, Cancel/Complete project, Publish, Apply; Esc/back closes; focus trapped |
| `FormStepper` | `steps`, `current`, `onStepChange`, `saving?` | wizards; draft status text |

### 3.3 Domain components
| Component | Props / data requirements | Owner | Variants and rules |
|---|---|---|---|
| `RoleAwareNav` (in `shell/`) | `role`, `items[]` (from nav config), `activeRoute`, `unreadCount?` | P1 | renders bottom tabs / rail / sidebar by breakpoint; freelancer items = Home, Job Offers, Accounts; company = Home, Add Post, Profile; never mixes roles |
| `AdaptiveShell` | `role`, `children` | P1 | top bar (search, notifications, account) on desktop |
| `JobCard` | `job: {id,title,companyName,companyVerification,pay:{min,max,basis},location,remote,skills[≤3],jobType,deadline}`, `saved`, `onPress`, `onToggleSave`, `matchHints?` | P2 | pay always shows basis; verification via `VerificationBadge`; no fake counts; match hints are text lines |
| `VerificationBadge` | `kind: pan|gst`, `state`, `provider?`, `verifiedAt?` | P1 | states: not_submitted, format_checked, pending, verified, failed, needs_support, demo; **format_checked and demo never styled as verified**; demo labelled "Demo only" |
| `FilterChip` | `label`, `onRemove`, `selected?` | P2 | removable; keyboard removable |
| `FilterSheet` / `FilterPanel` | `value: JobFilters`, `onChange`, `onApply`, `onClearAll`, `taxonomy`, `resultCount?`, `nearMe: {available, reason?}`, `variant: sheet|panel` | P2 | one component, two layouts; role list depends on industries; Near me disabled with reason when unavailable; pay type separate from job type |
| `ActiveFilterBar` | `filters`, `onRemove`, `onClearAll`, `count` | P2 | chips + "N jobs found" |
| `StatusBadge` (application) | `status: Applied|Viewed|Shortlisted|Rejected|Hired` | P1 | exact PRD labels |
| `StatusTimeline` | `events[{status,at,note?}]` | P2 | freelancer view excludes employer notes |
| `ProfilePreview` | `profile: PublicProfile`, `audience: self|employer|public`, `jobSkillsToMatch?` | P2 | public fields only; "Not provided" for missing; "Freelancer supplied" label on portfolio |
| `PortfolioCard` | `item: {id,title,summary,role,tools[],skills[],period,outcome?,visibility,mediaThumb?,link?}`, `editable?`, `onEdit`, `onArchive`, `onDelete` | P2 | delete via ConfirmDialog; no "verified" styling |
| `SkillTag` / `SkillMatchLine` | `skill`, `present?` / `required[]`, `have[]` | P2 | neutral wording, "Required skill present in profile" |
| `FileUploader` | `bucket`, `accept[]`, `maxBytes`, `onUploaded`, `existing?`, `variant: picker|dropzone` | P1 shell, P3 policies | progress, cancel, retry, type/size errors; desktop drag-drop + browse; mobile picker/camera where allowed; server validation remains authoritative |
| `PanVerificationCard` | `state`, `consentVersion`, `onSubmit(panInput)`, `busy`, `error?` | P2 | holds PAN only in field state; clears on submit/unmount; never persisted/logged/URL; consent text from content module |
| `GstVerificationCard` | `state`, `onSubmit(gstin)`, `publishBlockedReason?` | P3 | explains why publishing is blocked |
| `ApplicantRow` | `applicant: {applicationId,name,headline,matchedSkills[],experienceSummary,hasPortfolio,appliedAt,status}`, `onPress`, `selected?`, `layout: card|row` | P3 | desktop table row / mobile card; newest first; no score |
| `ApplicantDetailHeader` + `EvidenceSection` | snapshot, portfolio, note, CV state | P3 | order: evidence → CV/contact; contact shown only when relationship holds |
| `StatusActionBar` | `status`, `allowed: Status[]`, `onAction(status)`, `busy` | P3 | buttons derived from allowed transitions; Reject/Hire open ConfirmDialog |
| `EmployerNotes` | `value`, `onSave` | P3 | never rendered in freelancer routes |
| `JobPostStep*` (wizard steps) | RHF form slice + `taxonomy` | P3 | autosave draft; required/optional marked |
| `JobPreview` | `draft`, `warnings[]` | P3 | **reuses `JobDetailView`** so preview = real detail |
| `JobDetailView` | `job`, `viewer: freelancer|owner`, `actions` | P2 | single implementation |
| `PostListItem` | `job`, `state`, `applicantCount`, `deadline`, `onPress` | P3 | counts are real |
| `NotificationItem` | `n: {id,type,title,body,route,createdAt,readAt?}`, `onPress`, `onMarkRead` | P1 | routes only to authorised targets |
| `ProjectOverviewCard` / `NextActionPanel` | `project`, `viewerRole`, `summary{openTasks,overdue,milestonesDue,awaitingReview}` | P3 | counts derived from data only; no invented percentages |
| `TaskItem` | `task: {id,title,assignee,due,priority,status}`, `viewerRole`, `onStatusChange`, `onPress` | P3 | allowed transitions only; reopening logs activity |
| `TaskBoard` / `TaskList` | `tasks[]`, `layout` | P3 | list is the small-screen fallback |
| `MilestoneItem` | `milestone: {id,name,expected,due,state,amountRef?}`, `onStateChange` | P3 | carries "tracker, not payment protection" note where amounts appear |
| `FileItem` | `file: {id,name,type,size,uploader,uploadedAt,linked?,version}`, `onDownload`, `onDelete?` | P3 | download requests a signed URL on demand |
| `DeliverableReviewCard` | `deliverable`, `versions[]`, `viewerRole`, `onSubmitVersion?`, `onApprove?`, `onRequestChanges?` | P3 | versions immutable; request-changes requires feedback text; approve confirmed; shows current vs approved version |
| `VersionList` | `versions[{n,submitter,at,note,reviewState,feedback?}]` | P3 | never hides prior versions |
| `DiscussionThread` / `MessageComposer` | `messages[]`, `onSend`, `status` | P3 | plain text only; send-failed + retry |
| `ActivityFeed` | `events[]` | P3 | safe summaries only |
| `ReportDialog` | `target`, `categories[]`, `onSubmit` | P3 | neutral wording; duplicate message |
| `ReportQueueRow` / `ReportDetail` | report fields | P3 | moderator routes only |
| `SafetyTips` | `context` | P1 | neutral, no accusation |
| `AssistantPanel` | `role`, `mode: faq|filters|draft|summary`, `onConfirm` | P1 | AI output preview + explicit confirm; labelled "AI-generated suggestion"; non-AI fallback |
| `ConsentNotice` | `contentKey` | P1 | text from `shared/content/privacy`; never "we don't store your information" |

### 3.4 Hook contracts (data requirements)
| Hook | Returns | Source of truth |
|---|---|---|
| `useSession`, `useAccount` | session; `{role, onboardingState}` | Supabase Auth + own `profiles` row |
| `useJobFilters` | `{filters, setFilters, clear, hydrate}` | local store ↔ `user_preferences` (AsyncStorage + sync) |
| `useJobsFeed(filters)` | paginated Open jobs + count | `jobs` (server-filtered) |
| `useJob(id)`, `useSavedJobs()`, `useToggleSave()` | | `jobs`, `saved_jobs` |
| `useApply(jobId)` | mutation with idempotency key | RPC `apply_to_job` |
| `useMyApplications()`, `useApplication(id)` | | `applications`, history |
| `useCompanyJobs()`, `useJobDraft()`, `usePublishJob()` | | `jobs` (+ publish RPC) |
| `useApplicants(jobId, status?)`, `useApplicantDetail(id)`, `useUpdateStatus()`, `useHire()` | | RPCs `update_application_status`, `hire_applicant` |
| `useVerification(kind)`, `useSubmitVerification(kind)` | state; mutation | `*_verifications` via Edge Fn |
| `useProject(id)`, `useTasks`, `useMilestones`, `useFiles`, `useDeliverables`, `useMessages`, `useActivity` | | workroom tables, Storage |
| `useNotifications()`, `useMarkRead()` | | `notifications` |
| `useReports()` / `useSubmitReport()` | | `reports`, `moderation_actions` |
| `useBreakpoint()` | `phone|tablet|desktop` | theme tokens |

### 3.5 State separation per feature
| Feature | Server state | Local form state | Transient UI state |
|---|---|---|---|
| Onboarding | profile rows | step values (draft in AsyncStorage keyed by user; **never PAN**) | step index, upload progress |
| PAN | verification state, provider ref | PAN input (cleared immediately) | submitting, consent checkbox |
| Feed/filters | jobs page, count | none | sheet open, scroll position |
| Filter prefs | `user_preferences` | n/a | none (store hydrates once) |
| Apply | application row | optional note | confirm dialog open |
| Add Post | job draft row | wizard fields | current step |
| Pipeline | applications | private-note text | selected row, dialog |
| Workroom | all workroom tables | task/message composer text, feedback text | active tab, selected task, upload progress |
| Reports | reports | category/details | dialog open |

## 4. Mapping to backlog
`T-03` builds `app/` skeleton, shell, primitives, state components, `RoleAwareNav` (placeholder tabs for both roles and the workroom sub-nav, per Prompt 4). Domain components arrive with their feature tasks (T-07 onward). Routes in §2 are the contract: renaming a route needs the P1 owner's approval and a single PR updating `shared/routes`.

## 5. Open points
- Whether `/onboarding/[step]` stays shared or splits into `freelancer/onboarding` and `company/onboarding` (decide at T-06; behaviour identical).
- Admin role provisioning mechanism (service-side only, P3 designs).
- Whether the `assistant` routes exist at all before AI is approved; until then the FAQ/filter helper is a panel, not a route (D-03).
- Comparison, rich portfolio and workroom components are P1; their routes exist only when built, not as dead placeholders (no dead buttons).
