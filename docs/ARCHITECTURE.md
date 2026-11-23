# Architecture

Status: **proposal for team approval**. Sources: `CLAUDE.md`, the master blueprint (BP), `docs/REPOSITORY_AUDIT.md` (repo is empty, so there is no existing stack to preserve), `docs/IMPLEMENTATION_MAP.md` (IDs like `T-03`, `AT-S01`, `D-04`). No packages were installed and no code was written. Library names below are *proposals*; adding any dependency needs the owner's approval (CLAUDE.md: smallest dependency set).

## 1. Stack decision
Because nothing exists, use the blueprint default: **Expo + React Native + TypeScript (strict) + Expo Router + React Native Web**, backed by **Supabase** (Auth, Postgres + RLS, Storage, Edge Functions). One codebase produces Android, iOS and a desktop-browser web app. Desktop browser (Chrome/Edge on Windows, Safari/Chrome on macOS) is a core surface, not a preview. No native `.exe`/`.dmg`, PWA or offline claims (BP §9.8, D-04). Exact versions are chosen from the current Expo SDK at scaffold time (T-03), not now.

Proposed supporting libraries (each needs approval at scaffold/Prompt 7 time):
| Concern | Proposal | Why / alternative |
|---|---|---|
| Server state | TanStack Query | caching, pagination, retry, mutation invalidation; avoids hand-rolled global stores. Alternative: plain hooks + `useReducer` (more code, more bugs) |
| Validation | Zod | one schema reused by forms, repositories and Edge Functions |
| Forms | React Hook Form + Zod resolver | field-level errors, draft values |
| Local persistence | `@react-native-async-storage/async-storage` (filters, drafts); Supabase auth uses a platform storage adapter | cross-platform key-value |
| Generated types | Supabase CLI `gen types` | typed data access |

## 2. Layering and boundaries
Dependencies point **downward only**; a lower layer never imports a higher one.

```
app/ (routes, thin)                → renders a Screen from features/*
features/<x>/screens, components   → presentation only; calls hooks
features/<x>/hooks                 → server-state + view-model hooks (TanStack Query)
features/<x>/services              → domain rules (pure TS: transitions, match explanation, pay formatting)
features/<x>/repositories          → ONLY place that calls Supabase (PostgREST/RPC/Storage/functions.invoke)
shared/validation (zod)            → schemas shared by forms, repositories, Edge Functions
shared/types                       → domain types + generated DB types
lib/supabase                       → the single client (publishable key only)
```

| Boundary | Rule |
|---|---|
| **Supabase client** | One module (`src/lib/supabase/client.ts`). Reads only `EXPO_PUBLIC_SUPABASE_URL` and the publishable key; throws a clear startup error if missing. Never imported by screens/components. Session storage adapter differs per platform (SecureStore/AsyncStorage on native, localStorage on web). |
| **Repositories** | Per feature; typed in/out via generated types + Zod parse of results at the boundary; map DB/PostgREST errors to a small `AppError` union (`permission_denied`, `not_found`, `conflict`, `validation`, `network`, `unknown`) so raw SQL/provider text never reaches the UI. No logging of PAN, GSTIN, phone, email, CV paths, signed URLs, message bodies. |
| **Services** | Pure functions, unit-testable, no I/O (e.g. `canTransition(status→status)` for UI hints, `explainMatch(profile, job)`, `formatPay(paise, basis)`). They *mirror* server rules for UX; the server remains authoritative. |
| **Hooks** | Wrap repositories in query/mutation hooks (`useJobsFeed(filters)`, `useApplyToJob()`); expose `{data, status, error, retry}`. Mutations carry an idempotency key where retry is possible. |
| **Validation schemas** | `shared/validation/*` (e.g. `panFormat`, `gstinFormat`, `jobDraft`). Format checks only; they can never produce a "verified" state. Edge Functions import the same schemas. |
| **Domain types** | Named enums for roles, statuses, pay type, job type, experience, verification states match DB enums/check constraints one-to-one (no duplicate models, CLAUDE.md §3). |
| **Feature screens** | Compose shared components + hooks; contain no query strings, no role logic beyond rendering. |
| **Design tokens** | `src/theme` single source (BP §7.2); no raw hex in screens. |

## 3. Server-only integrations
Anything holding a secret or touching identity data runs in a **Supabase Edge Function** (or a reviewed Postgres RPC) and is invoked through a repository. The client never calls providers.

| Capability | Server artifact | Notes |
|---|---|---|
| PAN verification | Edge Fn `verify-pan` + `PanVerifier` adapter interface (`sandbox` demo adapter, `provider` adapter when approved) | Raw PAN: request body → provider only. Not logged, not persisted, not in analytics/URLs. Persists provider, reference, state, timestamp (`freelancer_verifications`) + consent reference. Unconfigured provider → returns `unavailable`; demo adapter returns `demo` state. |
| GSTIN verification | Edge Fn `verify-gst` + `GstVerifier` adapter | No scraping/CAPTCHA bypass. Writes `company_verifications`. Publish gate enforced in DB/RPC, not only here. |
| Apply / hire / status change | Postgres RPCs (`apply_to_job`, `update_application_status`, `hire_applicant`) | Single transaction: ownership, state, deadline, capacity, history row, notification outbox row, project row. Unique constraint `(job_id, freelancer_id)`. SECURITY DEFINER only if reviewed; search_path pinned. |
| Notifications | DB triggers/outbox → `notifications` rows; scheduled function for deadlines (P1) | Recipient chosen server-side. |
| Signed file access | RPC/Edge Fn that checks relationship, then returns a short-lived signed URL | Or a tested Storage policy; never a client-supplied path trusted alone. |
| AI (P2) | Edge Fn `ai-assist` | Key is a function secret; checks role/ownership; minimum context; structured output validated; user confirms writes. Absent credentials → non-AI FAQ/filter helper. |
| Payments (future, not built) | none | No payment, escrow or "protection" is implemented or claimed. |

## 4. Session and role resolution
1. App start: `SessionProvider` restores the Supabase session (loading state shown; no protected content rendered while unknown).
2. With a session, `useAccount()` fetches **the user's own `profiles` row** (RLS: `id = auth.uid()`), which holds `role` (`freelancer | company | admin`) and `onboarding_state`. The role is **never** read from client storage, route params or user-editable auth metadata.
3. Role is assigned server-side at account creation (trigger/RPC from the chosen account type) and cannot be updated by the user (no UPDATE grant on the column; admin only via a controlled admin process).
4. `AccessGate` (in root layout) derives `route target = f(session, role, onboarding_state)`:
   anon → `/welcome`; freelancer/company with incomplete onboarding → the next step; complete → role home; `admin` → `/admin`.
5. Group layouts redirect on mismatch (freelancer opening `/company/...` → role home or permission-denied screen).
6. These guards are **UX only**. Every query/RPC/Storage call is independently authorised by the database as the *authenticated user* (§5). A forged client role yields an empty result or an error, never data (AT-A03).
7. Logout clears the session, the query cache and persisted per-user drafts.

## 5. How RLS and Storage complement route guards
| Layer | Purpose | Failure if bypassed |
|---|---|---|
| Route guards / hidden nav | Show the right experience; avoid dead ends | Only confusing UI, no data |
| Repositories (Zod, typed errors) | Safe, consistent client behaviour | Server still rejects |
| **RLS policies + grants** (per table, separate SELECT/INSERT/UPDATE/DELETE) | Enforce ownership/relationship rules (BP §5.8 matrix) | This is the security boundary |
| **RPCs / Edge Functions** | Multi-row, privileged, idempotent actions (apply, hire, verify, moderate) | Boundary for state-machine rules |
| **Storage policies** (private buckets: `cv`, `portfolio-private`, `project-files`, `deliverables`; separate opt-in public `portfolio-public`) | File access by ownership/application/project relationship; signed URLs short-lived | Files unreadable even with a known path (AT-S02) |

Rule of thumb: if removing the UI guard would expose data, the design is wrong. Views, RPCs and SECURITY DEFINER functions are reviewed as separate attack surfaces; grants are reviewed alongside policies.

## 6. State and data source of truth
| Category | Lives in | Examples | Persisted? |
|---|---|---|---|
| **Server state** (truth = Postgres) | TanStack Query cache, keyed by feature/params; invalidated by mutations | jobs, applications, projects, tasks, notifications | Cache only, discarded on logout |
| **Local form state** | React Hook Form per screen/wizard | onboarding steps, Add Post wizard | Drafts: server-side where a draft entity exists (job drafts), otherwise AsyncStorage keyed by user; **never PAN** |
| **Transient UI state** | component state | open sheet, selected tab, upload progress | no |
| **Auth/session** | Supabase client + `SessionProvider` | session, `profiles.role` via `useAccount` | Platform-secure storage |
| **Filter preferences** | `useJobFilters` hook: in-memory store hydrated from AsyncStorage, written through to `user_preferences` | industries, roles, pay, city, remote | Yes (FD-15). Never stores precise coordinates; Near Me location is transient |
| **Notification unread count** | derived from the notifications query | badge | no |

Do not copy server data into a global store (Redux/Zustand holding jobs etc.). A tiny client store is allowed only for filters and the responsive-shell state.

## 7. Platform strategy (desktop / tablet / phone)
Shared: domain logic, repositories, types, validation, tokens, most components. Adapted: shell, navigation, density, overlays.

| Width (BP §9.8) | Shell | Navigation | Overlays | Lists |
|---|---|---|---|---|
| Phone 320–767 | top bar + single column | bottom tabs (role-specific) | bottom sheet for filters | stacked cards |
| Tablet 768–1023 | compact rail | rail or tabs | dialog / side sheet | cards, 2-col where readable |
| Desktop ≥1024 | persistent sidebar + top bar, content max-width | sidebar (role-specific) | side panel / popover / dialog | table or split-pane (applicants, tasks) |

Implementation: one `useBreakpoint()` hook (token breakpoints) and an `AdaptiveShell` that renders the correct navigator chrome around the same route tree. Components accept variants (`FilterPanel` renders sheet vs panel); screens do not branch on `Platform.OS` except through shared adapters. Verify at 360×800, 390×844, 768×1024, 1024×768, 1280×800, 1440×900; no overflow at 320 px.

### Native-only capabilities and web equivalents
| Capability | Native | Web (desktop browser) | Honest limitation |
|---|---|---|---|
| Session storage | SecureStore/Keychain | localStorage (Supabase default) | Less isolated on web; keep sessions short, no secrets beyond the publishable key |
| File pick (CV, files) | document picker, gallery, camera | `<input type=file>` + drag-and-drop | Camera capture only on mobile browsers |
| Download/preview signed files | share/open in viewer | anchor/new tab | Signed URLs expire; re-request on demand |
| Location (Near Me) | OS permission, transient coords | browser Geolocation, HTTPS only | Prompt only after "Near me" tapped; denial leaves city/Remote working; feature disabled with reason if job coordinates absent (D-04/FD-09) |
| Push notifications | Expo push (P2, opt-in) | **not in MVP** | In-app notification centre only; no web-push claim |
| Bottom sheet | native sheet | responsive dialog/side panel | n/a |
| Haptics / keyboard avoidance / safe areas | native | n/a (focus rings, Esc, tab order instead) | Web must meet keyboard criteria (AT-X03) |
| Deep links | app scheme / universal links | normal URLs, refresh-safe | Deep links to protected routes bounce via login then return |
| Offline | none promised | none (no PWA) | Show offline + retry states only |

## 8. Cross-cutting rules
- **Errors:** `AppError` → localized, safe messages; Retry on network; permission-denied screen distinct from not-found.
- **Pagination:** cursor/keyset for feeds, applicants, messages; page size capped server-side.
- **Idempotency:** apply, hire, publish, deliverable submit, notification creation carry client-generated keys; DB constraints are the backstop.
- **Time/money:** UTC timestamps; money as integer paise with pay basis always rendered together.
- **Accessibility:** every interactive component has role/label/focus state; status = text + icon, never colour alone; reduced-motion respected.
- **Observability:** redacted logging only; analytics (P1) is separate, event allow-list, no identifiers/free text.
- **Untrusted content:** job text, portfolios, messages rendered as plain text (no HTML/markdown execution) and never forwarded to AI as instructions.

## 9. Diagram
```mermaid
flowchart TB
  subgraph Client["Expo universal app (Android / iOS / desktop web)"]
    R["app/ routes (thin)"] --> S[feature screens]
    S --> H[hooks: TanStack Query + view models]
    H --> SV[services: pure domain rules]
    H --> RP[repositories]
    RP --> V[zod schemas + types]
    RP --> C["supabase client\n(publishable key only)"]
  end
  C -->|"JWT as user"| API["PostgREST / RPC"]
  C --> ST[Storage private buckets]
  C --> EF["Edge Functions\nverify-pan · verify-gst · ai-assist"]
  subgraph Supabase
    API --> DB[("Postgres + RLS + grants")]
    ST --> POL[Storage policies]
    EF --> DB
  end
  EF -.->|"secrets: server only"| EXT["PAN / GST / AI providers\n(sandbox until approved)"]
```

## 10. Proposed folder tree
```
app/                               # routes only (see ROUTES_AND_COMPONENTS.md)
  _layout.tsx                      # providers, AccessGate
  (auth)/ ...   freelancer/ ...   company/ ...   projects/[projectId]/ ...   admin/ ...   help.tsx
src/
  features/
    auth/            {screens,hooks,repositories,services}
    freelancer-profile/   (profile, skills, experience, PAN state, CV)
    portfolio/
    company-profile/      (company + GST state)
    jobs/                 (feed, filters, detail, saved, company job CRUD)
    applications/         (apply, tracker, pipeline, status)
    workroom/             (overview, tasks, milestones, files, deliverables, discussion, activity)
    notifications/
    moderation/           (reports, queue)
    assistant/            (FAQ/filter helper; AI later)
  components/             # shared presentational (Button, Card, StatusBadge, ...)
  shell/                  # AdaptiveShell, nav config per role, useBreakpoint
  shared/
    validation/  types/  content/ (privacy copy module, help content)  utils/
  lib/supabase/           # client, storage adapter, db types (generated)
  theme/                  # tokens
supabase/
  migrations/  functions/{verify-pan,verify-gst,ai-assist}/  seed/  tests/
docs/
```
Rule: a feature may import `components`, `shared`, `lib`; features do not import each other's internals (use exported hooks/types in `index.ts`).

## 11. Navigation / permission matrix
Detail by route is in `docs/ROUTES_AND_COMPONENTS.md` §2. Summary:
| Area | Anon | Freelancer | Company | Project participant | Moderator |
|---|---|---|---|---|---|
| Auth/help | yes | redirect home | redirect home | n/a | redirect |
| `/freelancer/*` | → login | yes | denied | n/a | denied |
| `/company/*` | → login | denied | yes (verified gate on publish) | n/a | denied |
| `/projects/[id]/*` | → login | only if hired freelancer | only if owning company | yes | support access only if granted |
| `/admin/*` | → login | denied | denied | n/a | yes (server-assigned role) |

## 12. Shared files: single owner
| Files | Owner |
|---|---|
| `app/_layout.tsx`, role layouts, `src/shell/**`, `src/theme/**`, `src/components/**` primitives, `package.json`, lockfile, `app.config.*`, `tsconfig`, lint/test config, `.env.example`, README, CI | **P1** |
| `supabase/**` (migrations, functions, seed, tests), `src/lib/supabase/**`, generated DB types, `shared/validation` for verification/security schemas, RLS docs | **P3** |
| `src/features/{freelancer-profile,portfolio}/**`, `jobs/feed|filters|detail|saved`, `applications/apply|tracker`, freelancer routes | **P2** |
| `src/features/{company-profile,applications/pipeline,workroom}/**`, `jobs/company`, `moderation/**`, company/admin routes | **P3** |
| `shared/types` domain enums, route constants, notification types | **P3 proposes, P1 merges first**; contracts merge before parallel UI work |
| `shared/content` (privacy copy, help) | **P1** (legal review pending, D-07) |
| Freelancer workroom screens `features/workroom/freelancer/**` | **P2** (data layer is P3's) |

## 13. Key trade-offs
1. **One app, role groups vs two apps:** shared auth/theme/data and one deploy at the cost of stricter guard discipline; RLS makes the cost safe.
2. **Real path segments (`/freelancer/...`, `/company/...`) not same-name groups:** Expo Router groups don't appear in URLs, so identical `home` screens would collide; explicit prefixes also make desktop URLs readable and refresh-safe.
3. **Workroom at `/projects/[id]`, outside role groups:** one implementation for both roles with role-adjusted actions, instead of two copies; membership is enforced by RLS.
4. **Server logic in Postgres RPCs vs Edge Functions:** RPCs for transactional state changes (atomic hire, unique apply), functions for anything needing secrets or third parties. Fewer round trips and real transactions, but SQL needs careful review (P3 owns).
5. **TanStack Query vs global store:** less custom state code and no server-data duplication; one added dependency.
6. **Adaptive components over separate desktop/mobile screens:** less duplication; some components (filters, applicant list) need two layouts, so they take explicit variants.
7. **Sandbox verification adapters first:** unblocks the demo honestly; real providers plug into the same interface once credentials/legal terms are approved (D-07).
8. **No offline/PWA/push on web:** keeps the MVP honest and smaller; revisit post-P0 (D-04).

## 14. Open items this design depends on
D-04 (hosting, PWA, store timing), D-06 (taxonomy), D-07 (providers/legal), D-08 (confirm Supabase project), D-09 (company teams: v1 = single owner, `company_members` deferred). Library versions and Expo SDK are fixed at T-03.
