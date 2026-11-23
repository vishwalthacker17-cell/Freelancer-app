# Freelancer Marketplace

A trust-aware freelance hiring and delivery platform (India-first): one role-aware app for Freelancers and Companies, on desktop browsers (Windows/macOS), tablet, Android and iOS.

- **Product source of truth:** `docs/FREELANCER_MARKETPLACE_MASTER_BUILD_DOCUMENT.docx`
- **Team rules:** `CLAUDE.md`
- **Plan and design:** `docs/IMPLEMENTATION_MAP.md`, `docs/ARCHITECTURE.md`, `docs/ROUTES_AND_COMPONENTS.md`, `docs/REPOSITORY_AUDIT.md`

## Status

Navigable **app shell only**. All screens are labelled placeholders. There is no backend connection, no database, no authentication, and no PAN/GST, payment, AI or messaging code yet. See `docs/IMPLEMENTATION_MAP.md` for what is planned.

## Stack

Expo SDK 58, React Native 0.88, React 19, TypeScript (strict), Expo Router (file-based routes), React Native Web. Supabase is the planned backend (not connected yet).

## Requirements

- Node.js (LTS) and npm
- For phones: the Expo Go app or an emulator/simulator (iOS simulators need macOS)

## Setup and run

```powershell
npm install
npm run web        # desktop browser (http://localhost:8081)
npm run start      # Expo dev server; press a (Android), i (iOS), w (web)
npm run android    # Android emulator/device
npm run ios        # iOS simulator (macOS only)
```

## Scripts

| Script | Purpose |
|---|---|
| `npm run typecheck` | `tsc --noEmit` (strict) |
| `npm run lint` | `expo lint` (ESLint) |
| `npm run build:web` | static web export to `dist/` |

There is no test runner yet (added with the first testable logic).

## Environment

Copy `.env.example` to `.env.local` when the Supabase client is added (Prompt 7). Only the Supabase project URL and **publishable** key may be used in the client. Never put service-role/secret keys, database passwords, PAN/GST/AI/payment credentials in any `EXPO_PUBLIC_*` variable or in Git. `.env` files are git-ignored (only `.env.example` is tracked).

## Project layout

```
app/                 Expo Router routes (thin): (auth), freelancer/, company/, projects/[projectId]/, admin/
src/components/      shared primitives: Screen, Button, TextField, Card, StatusBadge, Loading/Empty/ErrorState
src/shell/           AdaptiveShell (sidebar / rail / bottom tabs), WorkroomShell, nav config, useBreakpoint
src/features/auth/   placeholder account/role context + UX route guard
src/theme/           design tokens
docs/                blueprint, plan, architecture
```

Import alias: `@/*` maps to `src/*`.

## Navigation

| Role | Main navigation | Home route |
|---|---|---|
| Freelancer | Home, Job Offers, Accounts | `/freelancer/home` |
| Company | Home, Add Post, Profile | `/company/home` |
| Moderator | Reports | `/admin/reports` |

The project workroom (`/projects/[projectId]`) is shared by both roles: Overview, Tasks, Milestones, Files, Deliverables, Discussion, Activity. Layout adapts: desktop (>= 1024 px) sidebar, tablet (768-1023) compact rail, phone (< 768) bottom tabs.

## Roles and guards (important)

There is no sign-in yet. In **development builds only**, the welcome screen shows a clearly labelled "Development preview only" picker so each role's navigation can be previewed. It is absent from production builds, where nobody can sign in until Prompt 8.

Route guards (`Stack.Protected` in `app/_layout.tsx`, `RoleGuard`) only shape the UI. They are **not security**: access control must be enforced by Supabase Row Level Security, Storage policies and server-side checks. The in-memory role resets on refresh.

## Contributing

Use your own clone and a feature branch, open a PR, and have it reviewed. Do not commit to `main` directly. See `CLAUDE.md`.
