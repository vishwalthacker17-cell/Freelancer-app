# Design system

Scope: Prompt 26, the shared system only. Business logic, data contracts, database and access rules were not touched. Feature-specific screen polish is the next step. All tokens live in [src/theme/tokens.ts](../src/theme/tokens.ts); web-only globals (focus ring, line height, reduced motion) in [src/theme/webGlobals.ts](../src/theme/webGlobals.ts). `npm run test:lib` fails if a text pair drops below WCAG AA, if a colour literal appears outside the theme, or if a shared component starts looping animation.

## 1. Direction: "ink and cobalt on warm paper"

**What I inspected.** 49 route files (auth, onboarding, freelancer, company, project workroom, admin, help/plans/privacy), the shared components (Button, TextField, Card, Banner, StatusBadge, ChoiceGroup, form parts, state views) and the QA report. What I found before changing anything (screenshots in section 10):

- every action, including "Sign out" and "Notifications", was an accent-outlined button, so nothing was the primary action;
- captions were small and mid-grey; badges were thin outlines; cards had no hierarchy between title, fact and metadata;
- the auth screens were left-aligned with no brand, the desktop shell had no identity, and Company Home stretched a full-width "Add a post" button across 960px;
- on a phone the Freelancer Home fold contained only the recommendations and the helper: no job was visible without scrolling.

**The direction.** A calm professional workspace. Light first, warm near-white canvas, white panels, deep ink type, and **one** confident accent (cobalt `#3659E3`) that marks the next meaningful action, the selected navigation item, active filters and real progress. Everything else is neutral. Semantic colours (green, amber, red) mean status and feedback only and always come with a glyph and text. Freelancer and Company share the same brand, components and layout system; role names, navigation items and content make them different, not the look. No gradients, glass, decorative imagery, ornamental icons or looping animation.

## 2. Colour

| Token | Value | Use | Checked contrast |
|---|---|---|---|
| `canvas` | #F7F8FA | App background | text 14.98:1 |
| `surface` | #FFFFFF | Cards, sheets, inputs | text 15.92:1 |
| `surfaceMuted` | #F0F2F6 | Skeletons, tags, read-only fields, progress track | muted text 5.1:1+ |
| `text` | #182235 | Titles and body | see above |
| `textMuted` | #5B6578 | Supporting text; never lighter | 5.52:1 on canvas, 5.87:1 on white |
| `border` | #E4E8EF | Card outlines, dividers (decorative) | n/a |
| `borderStrong` | #7D8799 | Input and control outlines | 3.6:1 on white (3:1 required) |
| `accent` | #3659E3 | Primary button, links, focus ring, selected borders | 5.68:1 on white; white on accent 5.68:1 |
| `accentPressed` | #2643B5 | Primary pressed/hover | white on it 8.2:1 |
| `accentTint` / `accentOnTint` | #EEF2FF / #2A46C4 | Selected nav, chips, tabs, info panels | 6.78:1 |
| `success` / `successTint` | #18794E / #E7F5EE | Completed, verified (only when true) | 4.81:1 on tint |
| `warning` / `warningTint` | #8F5200 / #FFF3DC | Pending, attention, closed | 5.66:1 on tint |
| `danger` / `dangerTint` | #B42318 / #FDEBE9 | Errors, destructive | 5.71:1 on tint |

The values come from blueprint 7.2 and were adjusted only where contrast required it: muted text darkened (the starting `#667085` was 4.68:1 on the canvas), amber text darkened, and a separate stronger border for controls added. Light theme only; **dark mode is later** (the token layer is structured so a second palette can be swapped in).

Use of accent: primary action, selected navigation, active filters, focus, and true progress. Not for decoration, not for "attention-grabbing" counters. Do not describe any colour as increasing engagement.

## 3. Typography

System font stack (SF, Segoe UI, Roboto: no download, no layout shift). Sizes in px; line height in the second number.

| Style | Size / line | Weight | Use |
|---|---|---|---|
| display | 32 / 40 | 700 | Reserved (marketing-style headers) |
| titleDesktop | 28 / 36 | 700 | Page title on tablet and desktop |
| title | 24 / 32 | 700 | Page title on phones |
| heading | 20 / 28 | 700 | Sheet titles, pay on the job summary |
| subtitle | 18 / 26 | 700 | Card titles |
| body / bodyStrong | 16 / 24 | 400 / 600 | Default text; pay and key facts use strong |
| label | 14 / 20 | 600 | Field labels, tags, tabs |
| caption | 13 / 18 | 400 | Deadlines, helper text (never lighter than `textMuted`) |
| overline | 12 / 16 | 700 | Rail role label |

On web, text without an explicit line height gets 1.45 through a zero-specificity rule, so older screens benefit without edits. Text follows the browser's font setting.

## 4. Spacing, radius, elevation, layout

- **Spacing** 4px rhythm: 4, 8, 12, 16, 24, 32, 48. Cards pad 16; stacks gap 8 to 12; page sections gap 16 (phone) / 24.
- **Radius**: 8 (small controls, banners), 12 (buttons, inputs, cards), 16-20 (sheets), pill (chips, badges, tabs).
- **Elevation**: cards rest on a hairline border plus a 5% shadow; only sheets and menus use `shadow.raised`.
- **Gutters**: 16 phone, 24 tablet, 32 desktop. **Widths**: page 1120, reading 760, form 640, auth 480. **Shell**: sidebar 248, rail 88, top bar 56, workroom sub-sidebar 208.
- **Touch targets**: 44px minimum for buttons, tabs, nav; inputs 48. **Safe areas**: top bar adds the top inset on phones; bottom navigation and sheets add the bottom inset.
- **Icon sizes** are defined (16 / 20 / 24), but **no icon library was added**: a dependency install (`react-native-svg`) was declined in this session, and the design does not need ornamental icons. Status uses the existing text glyphs (✓ ! i ✕ •) plus a label. See section 11.

## 5. Components

| Component | Rules |
|---|---|
| `Button` | `primary` (one per view), `secondary` (white, strong border, ink text), `ghost` (text-only), `danger` (callers confirm first). Pressed and hover change colour, not opacity. Loading ignores presses. `compact` trims padding for toolbars; height stays 44 |
| `TextField` | 14px semibold label above, 48px box, strong border, 2px accent border on focus, red border plus message on error; messages explain the fix |
| `ChoiceGroup` (radio) / `Checkbox` | Real ring/box shapes with an inner dot / check mark, accent fill when selected, 44px rows |
| `ChipSelect`, `FilterChip`, `Tag`, `SegmentTabs` | Selected = tint + 2px accent border + bold + check or ✕. `Tag` is neutral (facts); `FilterChip` always shows ✕ |
| `Card` | Border + light shadow; `tone="accent"` highlights the next step; `muted` for secondary information |
| `StatusBadge` | Pill with tint background, dark tone text and glyph; label is always text |
| `Banner` | Tinted panel, 4px left bar, glyph, text; errors announced to screen readers |
| `BottomSheet` | Titled panel, grabber, close, scrolling body, sticky footer for the primary action, safe-area aware; used for mobile filters |
| `EmptyState` / `ErrorState` / `LoadingState` / `Skeleton` | One sentence plus at most one action; errors name the problem and offer Try again; skeletons are static (no pulsing) |
| `Avatar`, `Divider`, `ProgressBar` | Avatar is initials only (no image to fail). Progress renders only from real counts and always carries a text label |
| `Screen` | Wordmark (signed-out screens), title, supporting text, responsive gutters, width variants `page` / `form` / `narrow` |
| Shell (`AdaptiveShell`, `NavigationBar`, `WorkroomShell`) | Brand mark + name, role pill (text), tinted active pill with bold accent text, bottom tabs with a top indicator on phones |

Not built yet: `Select`, `Toast`, `FileUploader` (the CV, portfolio and deliverable uploaders are feature-specific and keep their current look). Inline `Banner` is the alert pattern until a toast is needed.

## 6. Status semantics

| Tone | Glyph | Colours | Examples |
|---|---|---|---|
| success | ✓ | green on green tint | Open, Hired, Verified by provider, Approved |
| info | i | cobalt on cobalt tint | Filled, Viewed, Pending |
| warning | ! | amber on amber tint | Closed, Demo verified (demo only), Needs attention |
| danger | ✕ | red on red tint | Rejected, Failed |
| neutral | • | grey on grey tint | Draft, Not verified, Setup |

Colour is never the only cue: every badge and banner has a glyph and words. Feature code maps its own states to a label and a tone; the labels are the exact product wording.

## 7. Responsive rules

| Width | Shell | Content |
|---|---|---|
| Phone < 768 | Top bar (mark + role, Notifications, Sign out) and bottom tabs; filters in a bottom sheet; recommendations start collapsed so the job list is near the top | One column; buttons full width in cards |
| Tablet 768 to 1023 | 88px rail with mark and role, top bar for actions | Constrained column; two-column only where it adds value |
| Desktop >= 1024 | 248px sidebar (brand, role, navigation) and a slim top bar | Max width 1120; side filter panel; two-pane job detail; actions in the page header; workroom keeps a second sub-sidebar |

Never stretch a phone layout across a wide screen: primary buttons are not full width on desktop, and long text stays inside the reading width.

## 8. Screen compositions (defined before applying)

| Screen | Composition |
|---|---|
| **Freelancer Home** | Target: search first, then results. Desktop: a 300px filter card on the left, results on the right, active filters as chips under the search box, recommendations as a compact section. Phone: search, Filters button (bottom sheet), chips, results; recommendations collapsed. *Applied now:* chips, bottom sheet, filter panel card, job card, collapsed recommendations on phones. *Still to do:* moving search above the recommendation block on desktop |
| **Company Home** | Title with the single primary action "Add a post" in the header (desktop) or full width (phone); state tabs with counts; each post a card: title and state badge, pay, deadline, counts on the left, actions in a right column (desktop) or below (phone). *Applied* |
| **Job Detail** | Title, company and verification badge, then a decision card (pay, facts as tags, deadline, Apply, Save, Report) that is the right-hand column on desktop and first on smaller screens; the match explanation, scope, deliverables, skills as tags, timing and company follow. *Applied* |
| **Applicant Detail** | Evidence first (summary, skills, experience, work samples, neutral evidence list), decision actions grouped in one card, status history last; a sticky decision bar on desktop is planned. *Shared styling applied; recomposition is next* |
| **Workroom Overview** | The next action is a highlighted card at the top, then project facts, progress counts (never invented percentages), brief and agreed terms, recent activity. *Next-step card highlighted; the rest next* |

## 9. Ethical engagement rules

Accent marks real actions and real state only. No fake urgency, scarcity, streaks or counters; no pulsing, flashing or looping motion; transitions only to explain a change (120 to 180 ms) and removed under `prefers-reduced-motion`. Notification counts are real counts and are polled quietly. Judge any later accent experiment on task completion and clarity, not clicks or time in app.

## 10. Screenshot log

Environment for every capture: the Claude desktop app's built-in Chromium browser pane, Expo web dev server (Metro, `expo start --web`, development bundle), local mock backend with fictional data, branch `feat/app-shell` (uncommitted working tree). Viewports are **emulated** in that pane, so these are layout checks, not real-device or Safari/Edge results. Files: [docs/design/screenshots](design/screenshots).

| Screen | Viewport | Before | After |
|---|---|---|---|
| Login | Desktop 1280x800 | before-login-desktop-1280x800 | after-login-desktop-1280x800 |
| Freelancer Home | Desktop 1280x800 | before-freelancer-home-desktop-1280x800 | after-freelancer-home-desktop-1280x800 |
| Freelancer Home | Tablet 820x1100 | before-freelancer-home-tablet-820x1100 | after-freelancer-home-tablet-820x1100 |
| Freelancer Home | Phone 390x844 | before-freelancer-home-phone-390x844 | after-freelancer-home-phone-390x844 |
| Freelancer Home | Small phone 360x740 | n/a | after-freelancer-home-small-phone-360x740 |
| Freelancer Home | Large phone 430x932 | n/a | after-freelancer-home-large-phone-430x932 |
| Job Detail | Desktop and phone | before-job-detail-desktop / phone | after-job-detail-desktop / phone |
| Workroom Overview | Desktop and phone | before-workroom-overview-desktop / phone | after-workroom-overview-desktop / phone |
| Company Home | Desktop and phone | before-company-home-desktop / phone | after-company-home-desktop / phone |
| Applicant Detail | Desktop and phone | before-applicant-detail-desktop / phone | after-applicant-detail-desktop / phone |
| GST step (form) | Desktop | before-onboarding-gst-desktop-1280x800 | not re-captured |

Not captured: Windows/macOS Chrome, Edge and Safari natively, real Android and iOS devices, a tablet in landscape.

## 11. Visual QA checklist

Run on desktop (1280 and 1920), tablet and phones (360, 390, 430), for each key screen and then each feature screen as it is polished.

**Hierarchy and density**
- [ ] One primary action per view, in a predictable place (header on desktop, first or last full-width on phone)
- [ ] Title is clearly the largest text; supporting text is one or two lines
- [ ] Pay, deadline and status are readable without zooming (none below 13px, none lighter than the muted token)
- [ ] Cards have a clear title, then facts, then metadata; no screen is a wall of equal-weight text

**Content realism**
- [ ] Checked with long company names, long job titles (60+ characters), 8+ skills, long applicant names and unbroken strings
- [ ] No horizontal scroll at 360px; text wraps instead of truncating key facts
- [ ] Missing image/logo/portfolio: initials or a neutral block, layout unchanged
- [ ] Currency is shown as ₹ with the pay basis; dates are unambiguous

**States**
- [ ] Loading (skeleton or label), empty (one sentence plus one action), error (what happened plus Try again), offline, permission denied
- [ ] Disabled and loading buttons look inactive and ignore presses
- [ ] Destructive actions show a confirmation step

**Accessibility**
- [ ] Text contrast 4.5:1, control outlines and focus 3:1 (the token tests cover the palette; check any new colour pair)
- [ ] Status never relies on colour alone
- [ ] Tab through the page: a visible focus ring on every control, logical order, no hover-only actions
- [ ] Touch targets at least 44px; spacing between adjacent targets
- [ ] Reduced motion: no animation remains; text scales when the system or browser font size grows
- [ ] Screen reader labels on icon-like controls and counts

**Phone specifics**
- [ ] Safe-area padding at the top (notch) and bottom (home indicator); sheets and bottom nav not covered
- [ ] Keyboard open: the focused field is visible and the primary action reachable
- [ ] Bottom sheets scroll, close on scrim tap and keep the footer action visible

## 11b. Freelancer routes pass (Prompt 27)

Presentation only: no business logic, data contract, permission or database change. New shared pieces: `ListRow` / `ListGroup` (hub rows), `Screen` width `reading` (760), `KeyboardAvoidingView` on iOS, narrow-phone shell. Screenshots: `docs/design/screenshots/freelancer-*` (390x844 phone, 320x640 narrow, 1280x800 desktop; same environment note as section 10).

| Route | What changed |
|---|---|
| Welcome, sign-up, login | Brand mark, centred 480px column; "Get started" title on Welcome |
| Onboarding steps | 640px form column, brand mark, step progress; one primary action per step; Back is a quiet link |
| PAN verification | New "Why this step is required" card: a format check is not verification, only "Verified by provider" counts, demo is never verified, companies never see the PAN; real state badge unchanged |
| Home and feed | Search first, then filter chips, the guided helper and recommendations (collapsed on phones), then the feed; job cards show title, employer and verification, pay with basis, location/type/level tags, skills, deadline |
| Filters | Bottom sheet with sticky "Show results" / "Clear all"; desktop filter card; `FilterChip` with visible ✕ |
| Job detail | Decision card (pay, tags, Apply, Save, Report) beside scope on desktop, first on phones |
| Saved jobs | Same job-card structure, titled empty state, labelled remove action |
| Apply, success | 640px column; ✓ for what the company receives and ✕ for what it never receives; confirm step unchanged; success keeps the status "Applied" |
| Job Offers and detail | 760px reading width; status badges; "Status note" instead of "Message from the company" for system notes; titled empty state listing the five statuses |
| Accounts | Real hub (profile summary, grouped rows with descriptions); the "Placeholder" text is gone; Plans stays labelled "Not enabled" |
| Profile hub | Small dismissible "Ideas to complete your profile" prompt (not a rating), preview action, grouped rows with descriptions |
| Skills, experience, CV | Form column width, shared field and chip styles |
| Portfolio | "Add work sample": title, description, contribution and an optional link first; the other optional fields open with "Add more details (optional)"; "Add image or PDF" is labelled; item actions are labelled with the item name |
| Notifications | 760px width, one secondary "Open" per card, quiet "Mark as read", titled empty state |
| AI helper | Guided helper card on Home, labelled "not AI" (unchanged behaviour) |
| Workroom (freelancer) | Tasks: real-count progress bar ("0 of 3 tasks done") and status tabs; next-step card highlighted on Overview; titled empty states on Tasks, Milestones, Files, Deliverables, Activity |

**Freelancer test path re-run after the changes** (mock backend, browser): sign in, Accounts and profile hubs, portfolio add and save, open a job, apply (review, confirm, success, status Applied in Job Offers), Job Offers with the Hired project, workroom Tasks/Milestones/Files/Deliverables, notifications, onboarding step. `test:lib` (148), `test:pan`, `test:gst`, typecheck, lint and the web, Android and iOS exports pass.

**Accessibility checks this pass:** keyboard Tab order on desktop (sidebar, top bar, then content) with a visible 2px ring on every stop; 320px width (no horizontal scroll; the brand text no longer collides with the actions); repeated actions carry item-specific labels. **Not done:** a "skip to content" link (the sidebar is three stops before the content; planned), real screen reader runs, on-device keyboard/safe-area checks (iOS padding added, not run), system font-size scaling (React Native Web uses fixed px, so browser page zoom works but the browser's text-size setting does not scale text; native uses scalable text).

## 11c. Company and workroom pass (Prompt 28)

Presentation only; every rule (who can do what, status transitions, the publish gate, confirmations, read-only states) is unchanged. New shared piece: `Button` variant `dangerOutline` for destructive triggers that still lead to a confirmation. Screenshots: `docs/design/screenshots/company-*`.

| Screen | What changed |
|---|---|
| Company onboarding, GST | Form column with brand and step progress; the verification status card is unchanged and honest; "Edit company name or GSTIN" is a quiet link |
| Company profile hub | Verification gate first, public preview with an initials avatar when there is no logo, grouped rows (details, public profile, GST verification, notifications), contact-privacy note last |
| Your Posts | (Prompt 26) single "Add a post" action, state tabs, cards with actions on the right on desktop |
| Add Post wizard | 640px column; a short guidance card on every step (what to write, an example for the description and deliverables, how to choose skills, how pay is counted, deadline advice); Back and "Save draft and exit" are quiet links; publish still needs "Yes, publish this job" |
| Preview / manage post | The list card plus the same sections and headings as the freelancer job page (The work, Deliverables, Skills as tags, Timing), so the preview is what freelancers see; close and delete are quiet triggers with the existing confirmations |
| Applicants | Status tabs with counts, whole card opens the application, relevant skills as tags, "View application ›" |
| Applicant detail | Desktop: evidence on the left, a decision column on the right (Hire primary, Shortlist secondary, Reject outlined in red), then project, private notes, history and report. Phone: summary, evidence, skills and work samples first, then the decision card, then experience, CV and contact. Reject explains it is final; both Reject and Hire confirm |
| Workroom Overview | Next step, then "What needs attention" built only from non-zero real counts (each row opens the right tab) with a tasks-done bar, then project facts; dates form opens on request; Cancel project is outlined in red |
| Tasks, Milestones | Status tabs, state badges with text, quiet Edit/Delete with the existing confirmations |
| Files | Upload state ("Checking the file…", "Uploading…") shown as announced text, not only a spinner; labelled upload control |
| Deliverables | Review button and the submit panel sit on the deliverable; each version has a left rule (accent for the current one), a review badge (Approved / Changes requested) and the feedback text; changes requested shows a warning banner with the revision cycle |
| Version review | Two clear paths: Approve (approval notice, optional feedback, confirm) or Request changes (explanation, required "What needs to change?", "Send change request") |

**Flows re-run after the changes** (mock backend, in-app browser at 1280x800 and 390x844): company sign-in through the GST step; applicants list; applicant detail; Shortlist; Reject confirmation opened and cancelled; Hire with confirmation; status history updated; project activated from the applicant page; workroom opened; deliverable defined; freelancer submitted version 1 (link) in the UI; company requested changes (empty feedback rejected inline, then sent); version 2 submitted by the freelancer (through the same RPC, not the UI); company approved; history shows v1 with "Changes requested" and feedback and v2 as current and approved. Add Post step 1, workroom Overview and applicant detail checked on a phone width.

**Not covered this pass:** the full Add Post wizard to publish in the UI (step 1 and the preview code only), a list with many applicants (only one to three in the mock), an actual file upload (no file picker automation), task and milestone status changes in the UI, Discussion and Activity beyond the shared styling, real devices and native browsers.

## 11d. Redesign Phase 1: foundation (approved 2026-11-29)

In-place and additive: every existing token, component prop and screen keeps working unchanged; screens opt in to the new parts in later phases. No business logic, routes, data access or permissions changed.

**Brand.** Ink and cobalt stays the foundation. Cobalt is still the **only** colour for primary actions, links, focus and selection. A small complementary palette adds identity, never status:

| Token | Use | Text pair checked (≥ 4.5:1) |
|---|---|---|
| `ink` / `inkSoft` / `onInk` / `onInkMuted` / `accentOnInk` | Deep navy brand panels: brand mark, hero areas (auth, dashboards) | onInk 17.4, onInkMuted 9.7, accentOnInk 7.5 |
| `saffron` / `saffronTint` / `saffronOnTint` | Warm emphasis for "featured / recommended / new"; at most one per view | 5.0 / 6.5 |
| `teal` / `tealTint` / `tealOnTint` | Projects, delivery and progress identity (workroom, completed counts) | 5.5 / 6.8 |
| `violet` / `violetTint` / `violetOnTint` | Company identity accent (company avatars and company-side highlights) | 7.1 / 7.9 |
| `borderSubtle` | Dividers inside cards and tables | decorative |

Status keeps success/warning/danger/info (a test fails if StatusBadge or Banner uses an identity colour, or Button uses one).

**Layout tokens.** `widths.wide` = 1360 for dashboards, list + detail and grids (reading/form widths stay for long text and forms inside them); `panel.aside` 340 (summary/decision panel) and `panel.rail` 280 (filter rail); `controlHeight` md 44 (default, touch) and sm 36 (dense desktop toolbars and table rows only); `iconSize` xs–xl; `shadow.hover` for pressable cards on pointer devices.

**Icons.** `@expo/vector-icons` (Feather line icons, one family) through `src/components/Icon.tsx`. Screens use **semantic names** (`projects`, `applicants`, `deliverables`, `verified`…), never raw glyph names. Icons are decorative (hidden from screen readers) unless given a `label`; meaning always comes from text. There are no money or score icons (the app processes no payments and shows no scores). Web exports the 56 KB `Feather.ttf` from `/assets/…`; a future CSP must allow `font-src 'self'`.

**Components (new optional props, defaults unchanged)**

| Component | Phase 1 change |
|---|---|
| `Button` | `icon` + `iconPosition`, `size="sm"` (36 px, desktop toolbars), `fullWidth`, new `subtle` variant (cobalt tint) between secondary and ghost |
| `Card` | tones `highlight` (saffron) and `ink`; `padding` none/sm/md/lg; hover lift and stronger border when pressable |
| `StatusBadge` | Feather glyph instead of a text character (still glyph + text label); `size="sm"` |
| `Banner` | Feather glyph; optional bold `title` |
| `ListRow` | optional leading `icon` in a tinted tile; Feather chevron |
| `EmptyState` / `ErrorState` | optional `icon` focal point / Feather error mark |
| `FilterChip` | Feather close icon |
| `Screen` | `width="wide"`; optional `eyebrow` overline |
| **New** `SplitLayout` | main + side panel (sticky on web desktop); stacks on tablet/phone with `stackAsideFirst` |
| **New** `ResponsiveGrid` | equal wrapping columns by minimum width |
| **New** `SectionHeader` | section title + optional icon, subtitle, action |
| **New** `StatCard` | a real count + label + identity tone for dashboards; never a score or percentage |

**Verified:** typecheck and lint clean; `test:lib` 162 (three new Phase 1 checks: identity palette contrast and separation from status and actions; icons as one decorative family with no money icons; layout primitives free of data access, and stat tiles showing counts only); icon font loaded in the browser; badges, banners, list rows and the error state checked at 1440 px and 375 px; web export includes the font.

**Next (Phase 2, shell):** top bar and account menu, **Projects** in both navigations (approved), use of `wide` layouts, and the ink brand mark.

## 11e. Redesign Phase 2: shell, navigation, layout (approved 2026-11-29)

In place: the same `AdaptiveShell` / `NavigationBar` / `WorkroomShell`, route tree, role guards (`RoleGuard`, `Stack.Protected`) and data access. Every navigation destination is an existing route (a test fails otherwise).

**Navigation (navConfig).** Items gained icons, sidebar groups, a phone-priority flag, a short tablet label and `exclude` (so Notifications, not Profile, is active on `/freelancer/accounts/notifications`).
- Freelancer: Work (Find jobs, Saved jobs, Job Offers, Projects) / Account (Notifications, Profile).
- Company: Hiring (Job posts, Add Post, Projects) / Account (Notifications, Company profile).
- **Projects** is new for both roles: `app/freelancer/projects.tsx` and `app/company/projects.tsx` render one `ProjectsListScreen`, which reads `projects` (the database's `projects_select` policy returns only the hired freelancer's or the owning company's rows) and opens the existing workroom. The mock mirrors that policy. Inside a workroom, Projects stays highlighted.
- Not added, because no route exists: a Messages inbox (messages are per project, in Discussion) and a cross-job Applicants page (applicants are per job post). Global search was deferred to Phase 3, because the only searchable data is the job feed, which has its own search.

**Desktop shell.** Sidebar: brand mark + two-line wordmark, a "workspace" role pill, grouped navigation with icons, a hover state, and an active state (tint + 3 px cobalt bar + cobalt icon + bold label + `aria-current`). The foot holds Help and safety and an account card that opens the profile. Top bar (64 px): current section (icon + label), the notification bell (icon, unread badge, count in the accessible name), a divider and an account menu (avatar, name, role). Workroom sub-sidebar gained a "Project" heading and icons.

**Account menu (`src/shell/AccountMenu.tsx`).** Anchored under its trigger; entries Profile and account / Company profile, Notifications and settings, Help and safety, Sign out. `aria-expanded` and `aria-haspopup`, focus moves in on open and back on close, Escape and outside-press close it. No Settings entry (no settings route).

**Tablet and phone.** Tablet: 96 px icon rail with short labels ("Saved", "Updates", "Profile"), top bar with Help, bell and account. Phone: compact header (mark, current section, bell, avatar menu) and a 4-item bottom bar (Find jobs / Job Offers / Projects / Profile; Job posts / Add Post / Projects / Company profile). The bar hides while the native keyboard is open. Touch targets measured 51 px; no horizontal scroll at 375 px.

**Using desktop space.** Job Offers and Saved jobs: page width with a 2-column card grid. The Accounts hub: page width, identity card plus two icon groups side by side. Workroom pages: page width inside the sub-sidebar. The Projects list: wide grid. `ResponsiveGrid` gained a column maximum (1.75 × minimum), so a lone card never stretches across the screen. Notifications keep a reading measure (a text stream); forms keep form width. Phase 3+ will redesign the feed, the company dashboard and the applicants views.

**New/changed:** `src/components/IconButton.tsx` (label required, optional badge), `NotificationBell` (`appearance` icon | text), `navConfig` (`activeItem`, `profileHref`), `shell.rail` 88 → 96.

**Verified:** typecheck, lint; `test:lib` 165 (3 new Phase 2 checks); database suite 48 + 1,223; web build. Browser checks for both roles:
- every nav item opens its route with exactly one active item;
- Projects for both roles, and the projects list shows only the members' project (other users get 0 rows, writes 403, anonymous 401);
- account menu: open, Escape with focus return, outside click, each entry, sign out clears the session;
- back/forward; direct URLs (including refresh);
- a freelancer opening `/company/projects`, or a company opening `/freelancer/projects`, is sent to its own home;
- 1440, 1280, 768 and 375 px.

Screenshots: `docs/design/screenshots/phase2/`.

## 12. Not done

- Per-screen polish beyond the representative screens (applicant detail recomposition, workroom tabs, forms and onboarding, notifications, profile and portfolio screens inherit tokens and components only).
- Freelancer Home search-first order on desktop; `Select`, `Toast` and `FileUploader` components.
- Icons: not added (a `react-native-svg` install was not permitted here; text glyphs and labels are used).
- Dark mode (later, after the light system is complete).
- A moderated accent comparison test, and checks in native Chrome/Edge/Safari and on real phones.
- Default line height on native for older screens (web has a global rule; native uses the platform default until each screen is polished).

## 12. FableHire brand, theme and motion (Prompt 3)

- **Brand** is central in `src/brand/brand.ts` (name, wordmark parts, tagline, pitch) and `src/brand/Logo.tsx` (`LogoMark`, `Wordmark`, `Logo`; light and `onDark` variants). Static SVGs: `assets/brand/fablehire-mark.svg`, `fablehire-logo-light.svg`, `fablehire-logo-dark.svg`, `public/favicon.svg`. Repo, package ids, slug, scheme and routes are unchanged.
- **Palette** (tokens only): violet `accent #6246E8` / `accentPressed #402A9D`, electric `indigo #4F6BFF`, `coral #FF806B`, `teal #16B8A6`, `gold #F3B64A`, text `#19172C`, canvas `#F6F5FB`, borders `#E7E4F0`, ink surfaces `ink #1A1340` / `inkSoft #2A2160`. Accents decorate (stat tiles, tags, icon tiles); status colours stay semantic and always carry text + glyph.
- **Gradients** (`gradients` token + `GradientSurface`): hero bands on Home, Hiring overview, workroom and candidate pages, the auth story panel and portfolio fallback covers. Text on gradients uses `onInk` / `onInkMuted`.
- **Shell**: dark-ink sidebar and rail; active item is a violet pill with glow plus a gold indicator bar; the top and bottom bars stay white.
- **Motion** (`src/components/Motion.tsx`, CSS in `src/theme/webGlobals.ts`): page fade/rise, card hover lift, button press scale, nav/indicator transitions, tab transitions, menu pop, banner fade, progress width, skeleton shimmer and the "saved" bump. 150-250 ms, one-shot (shimmer excepted), all disabled by `prefers-reduced-motion`; native uses `isReduceMotionEnabled`.
- **Dev preview switcher**: `src/dev/` (one central setting in `devPreview.ts`). Development builds only, `EXPO_PUBLIC_DEV_PREVIEW=true`, local mock only; it signs in as the seeded demo freelancer/company via the mock's `/__admin/dev-session`. Absent from production bundles.
- Screenshots: `docs/design/screenshots/fablehire/`.

## 13. Theme Studio, palettes, layout presets and density (Prompt 4)

- **Where:** desktop top bar → **Customize** (right-hand drawer), or Profile/Account → **Appearance and layout** (`/freelancer/accounts/appearance`, `/company/profile/appearance`; also in the account menu). Same `ThemeStudio` component in both.
- **How it works:** on the web every colour token is a CSS custom property (`colors.accent` = `var(--fh-accent, #6246E8)`). `src/theme/appearance.ts` writes the active palette to `<html>`, so a theme or mode change repaints the whole app without a reload, with a 250 ms colour cross-fade. SVG pieces (logo, gradients, illustration) read the resolved palette from `useAppearance()`.
- **Draft, Apply, Cancel:** choices are previewed live on the real app. **Apply changes** saves; **Cancel** (or leaving the page or drawer) restores the saved look; **Reset to default** returns to Fable Violet · Light · Classic · Comfortable · Standard (then Apply).
- **Palettes** (`src/theme/palettes.ts`): Fable Violet, Ocean Blue, Emerald, Sunset, Rose, Amber, Monochrome, each with a designed dark variant (lighter primary with dark text on primary buttons, dark raised surfaces, visible borders). A theme changes primary/pressed/tint, secondary (`indigo` slot), navigation surface (`ink`), canvas tint and gradients. **Semantic colours (success, warning, danger, info) depend only on light/dark and are identical in every theme.** All 14 combinations are contrast-tested in `npm run test:lib`.
- **Modes:** Light, Dark, System (follows `prefers-color-scheme` live).
- **Desktop layout presets** (`AdaptiveShell`): Classic sidebar (default); Compact sidebar (96 px icon rail, expands over the content on hover or with the Expand button, so the page never shifts); Top navigation (brand, horizontal menu, account controls; the wordmark hides below 1280 px); Workspace (sidebar plus a wider canvas for page-width screens such as the workroom). Tablets always use the rail and phones the bottom bar. Routes, destinations and permissions are unchanged.
- **Density:** Comfortable or Compact (tighter page padding, card padding and grid gaps; type sizes never change). **Content width:** Standard or Wide (page-width screens widen to 1360 px, wide ones to 1680 px; reading and form columns keep their measure).
- **Persistence:** per device, in browser `localStorage` under `fablehire.appearance.v1` (only the five choices; no account data). It survives navigation, refresh and sign-out, and does not change when the dev preview switches roles. It is not synced across devices; no database change was made. Native iOS/Android builds keep the default Fable Violet light look for now (their styles are static).
- Screenshots: `docs/design/screenshots/prompt4/`.

## 14. Workola brand and the theme-aware Beacon logo (Prompt 6)

- **Name:** Workola (central in `src/brand/brand.ts`; previous name removed from every screen, page title, manifest and static page). Internal identifiers (repo, package/slug, scheme, routes, database, preference storage key) are unchanged on purpose.
- **Logo:** Concept F "Beacon", recreated as vector paths in `src/brand/beaconGeometry.ts` (roof, lantern, tower with arched door, curved base, light beam). One geometry feeds both the live component and every static asset.
- **Component:** `src/brand/WorkolaLogo.tsx`: `WorkolaLogo` (lockups `horizontal`, `compact`, `icon`), `BeaconMark`, `Wordmark`. Props: `surface` (`auto` follows light/dark/system; `dark` for the sidebar and gradient headers; `light`) and `variant` (`color`, `mono-white`, `mono-dark`).
- **Theme-aware colours:** `beaconColorsFor(theme, surface)` in `src/theme/palettes.ts` maps each of the seven themes to roof, lantern, tower, base, beam and wordmark colours. The default (Workola Violet, light) is the approved purple Beacon with a golden beam; other themes recolour the same artwork. The logo reads the live appearance, so Theme Studio previews, Apply, Cancel and OS dark-mode changes update it instantly. Tested: every theme x surface keeps the wordmark at 7:1 or better and the tower at 3:1 or better.
- **Per layout:** expanded sidebar (Classic) = lighthouse + wordmark on the dark sidebar; Workspace = compact lockup; Compact rail and tablet rail = icon (expanding the compact rail reveals the wordmark); Top navigation = horizontal lockup (smaller below 1280 px); phone header = icon beside the section title; auth pages = horizontal on the gradient. The logo is a role-aware home link everywhere (see `src/brand/HomeLink.tsx`).
- **Static assets** (`node scripts/brand/generate-logo-assets.mjs`, then `node scripts/brand/rasterise-icons.mjs`): `assets/brand/workola-logo-{light,dark,mono-white,mono-dark}.svg`, `workola-icon{,-dark,-mono-white,-mono-dark}.svg`, `workola-sidebar-compact.svg`, `public/favicon.svg`, and PNGs `assets/icon.png`, `favicon.png`, `android-icon-{foreground,background,monochrome}.png`. Review sheet: `docs/design/workola-logo-sheet.html` / `.png`. In-app matrix: `docs/design/screenshots/workola/logo-matrix.png`.
- The static SVG wordmark is live text with a fixed `textLength` (font: Poppins, falling back to Segoe UI/Arial). For print-grade artwork, convert it to outlines in a design tool.
