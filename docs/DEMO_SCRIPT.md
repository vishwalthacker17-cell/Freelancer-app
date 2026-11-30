# Demo script (3–4 minutes)

Hackathon demonstration of the P0 hiring loop plus the workroom. Everything runs **offline** on the local mock backend (`scripts/dev/mock-supabase.mjs`) with fictional data. No hosted Supabase project, no PAN/GST provider, no AI service and no payment service is used or claimed.

Rehearsed end to end on 2026-11-25 (desktop browser, 1280×800) with the exact accounts below. Every step in this file was clicked through; the timings are from that rehearsal plus speaking time.

## 0. Before you present (10 minutes earlier)

Follow [RELEASE_CHECKLIST.md](RELEASE_CHECKLIST.md) section 2. In short, three terminals:

```powershell
npm run mock
```

```powershell
npm run demo:seed
```

```powershell
npm run web
```

`.env.local` must point at the mock (`EXPO_PUBLIC_SUPABASE_URL=http://127.0.0.1:54329`, `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY=sb_publishable_LOCALMOCK`).

**Two browser windows**, because each window keeps one session:

| Window | Who | Start at |
|---|---|---|
| A: normal window | the company | `http://localhost:8081` (Welcome) |
| B: private / incognito window | Asha, the freelancer | logged in as Asha on `/freelancer/home` |

Open these tabs in advance in window A after step 2 so you do not type URLs live: none are needed, every step below is a click.

### Demo accounts (all fictional, password `DemoPass#2026`)

| Role | Email | What it shows |
|---|---|---|
| Freelancer A | `asha.demo@example.test` | Asha Rao (Demo), Pune, design student: 4 skills, 2 experience entries, 2 portfolio case studies, synthetic CV, PAN "Demo only, not verified" |
| Freelancer B | `ravi.demo@example.test` | Ravi Kumar (Demo), React developer, shortlisted on one job; used for permission checks |
| Company A | `northwind.demo@example.test` | Northwind Demo Studio: "Demo verified (demo only)", 6 open jobs across IT, Design, Marketing, Finance, Construction, Education; one job with applicants in Applied / Viewed / Shortlisted / Rejected; one hired project with tasks, a milestone, a brief PDF, deliverable v1 (changes requested) and v2 (waiting for review) |
| Company B | `contoso.demo@example.test` | Contoso Demo Labs (unverified): one draft, cannot publish; used for permission checks |
| Other applicants | `neha.demo@`, `arjun.demo@`, `kavya.demo@example.test` | fill the applicant list |
| Live sign-up | `demotrading.demo@example.test` | created **during** the demo (step 2); it does not exist after a reseed |

These are test credentials for the local mock only. They are not valid anywhere else.

## 1. The problem (20 s)

> "Students and early-career freelancers in India struggle to show evidence of their work, and small companies struggle to tell real applicants from noise. Job boards stop at 'apply'; what happens after a hire lives in WhatsApp. We built one trust-aware app that goes from a structured job post to applying with evidence, to a fair review, to a shared workroom."

## 2. Company onboarding and a structured job (60 s) — window A

1. Welcome → **I am a company** → Sign up: name `Meera (Demo Trading owner)`, email `demotrading.demo@example.test`, password `DemoPass#2026` → **Create account**.
2. **Company details**: Company name `Demo Trading Co`, GSTIN `99DEMOA0001D1Z4`, email `demotrading.demo@example.test`, phone `+910000000199`, address `9 Demo Road, Pune (fictional)`, city `Pune`, description `Fictional trading company used for the hackathon demo.` → **Save and continue**.
   - Point out: the GSTIN is format-checked and labelled "not verified"; it is private and never on public cards.
3. **Public profile** → **Skip for now** (optional step).
4. **GST verification**: tick "I understand this is a demo…" → **Submit for verification** → result **"Demo verified (demo only)"** with "This is not a real verification" and "would not allow publishing in production".
5. **Continue** → **Add Post** wizard (copy-paste text):
   - Title `Product photos for an online store (demo)`
   - Work: `We sell handmade tea blends online and need 20 clean product photos on a white background, plus 5 lifestyle shots for Instagram. We will review once and want edited JPG files.`
   - Deliverables: `20 edited product photos and 5 lifestyle photos as JPG.`
   - Industry **Design**, role **Design Specialist**, required skill **Figma**, level **Fresher**
   - **One-time project**, **Per project**, **A range**: `8000` to `12000`
   - **Remote**, last date to apply: a date ~3 weeks ahead (e.g. `2026-12-20`)
   - Preview → **Publish** → **Yes, publish this job**.
   - Point out: the preview is exactly what freelancers will see; pay is always shown with its basis.

## 3. Freelancer browses, filters and applies (45 s) — window B (Asha)

1. Refresh **Home**. The new job appears under **Recommended for you** with plain reasons ("1 of 1 required skill found in your profile"). Say: "No score, no percentage; it explains itself."
2. Filters: tick **Remote only**, pay type **Per project** → the list narrows.
3. Open **Product photos for an online store (demo)** → show the fit facts and the company's **Demo verified (demo only)** badge.
4. **Apply** → show "What Demo Trading Co will receive" and "What it will not receive" (no PAN, no age, no account email) → note `I shoot product photos for my college store page (demo).` → **Review and apply** → **Yes, send my application** → "Application sent… status is Applied".

## 4. Company reviews skills, portfolio and CV (30 s) — window A

1. **Home** shows "1 application · 1 not yet viewed" → **View applicants** → **View application** (Asha). Opening it marks it **Viewed** (the freelancer is notified).
2. Scroll: evidence for this job (neutral facts, "not a score or ranking"), skills, two portfolio case studies, experience, the **exact CV submitted with this application** and the phone number with "Shared because this freelancer applied to your job".
3. **Open submitted CV** opens the synthetic PDF through a 60-second signed link (new browser tab; allow pop-ups for localhost).
   - Say: "This company sees the CV and phone only because Asha applied to its job. Another company, another freelancer, or a signed-out visitor gets nothing." (Checked: Company B and Freelancer B are refused the CV link and the workroom; see RELEASE_CHECKLIST section 5.)

## 5. Shortlist and hire (15 s) — window A

**Shortlist** → **Hire** → **Confirm: hire this freelancer** → "This application is hired", linked project in Setup → **Activate project workroom** → confirm → **Open project workroom**.

## 6. Freelancer sees the status (10 s) — window B

Click **Notifications** in the top bar: "You were hired…", "Application shortlisted", "Application viewed". **Job Offers** shows the status **Hired**.

## 7. Workroom (45 s)

Live in the new project (window A): **Tasks** → **Add a task** → `Shoot 5 sample photos (demo)`, assign to Asha → **Add task** (Asha gets "Task assigned").

Then switch to the **pre-built** project to show the full loop without waiting: window A → **Sign out** → log in as `northwind.demo@example.test` → **Home** → the bakery job → Applicants → Asha (Hired) → **Open project workroom** ("Brand refresh for a neighbourhood bakery (demo)"):

1. **Tasks**: three tasks assigned to Asha (one done, one in progress).
2. **Files**: "Brand refresh brief (demo).pdf" (private, signed download).
3. **Deliverables** → "Logo concepts (demo)": version 1 with **Changes requested** and written feedback, version 2 waiting → **Review the submitted version** → **Approve** → read the notice aloud: "Approving… does not release, hold or guarantee any payment" → **Confirm: approve this version**.
4. **Activity**: every step recorded by the database, newest first.

Do **not** click "Open link" on deliverable versions: the Figma links are fictional and need the internet.

## 8. Verification, honestly (20 s)

Window B → **Accounts** → **PAN verification**: "Demo only, not verified. This is not a real verification." Say:

> "PAN and GSTIN verification is designed to go through an authorised provider on the server. No provider is contracted yet, so in this demo a sandbox adapter accepts only synthetic values and every result says 'Demo'. A format check is never called verification, the PAN never reaches the company, and in production a demo result cannot publish jobs."

## 9. MVP today vs later (15 s)

- **Today:** sign-up with server-decided roles, both onboardings, structured jobs, search and explainable recommendations, apply with an immutable snapshot, the five exact statuses, notifications, the workroom (tasks, milestones as agreed terms, private files, versioned deliverables with review), reporting and moderation queue, guided (non-AI) helper.
- **Later:** payments and escrow (none exist; milestone amounts are terms only), a contracted PAN/GST verification provider, server-side AI with approved budget, push/email notifications, map-based "near me", native store builds. Full list: [KNOWN_LIMITATIONS.md](KNOWN_LIMITATIONS.md).

## Fallback plan

| If… | Do this |
|---|---|
| Live sign-up or GST step fails | Skip step 2 live; log in as `northwind.demo@example.test` (already "Demo verified (demo only)") and show **Add Post** with the same text. Asha then applies to **Mobile app onboarding screens (demo)**. |
| The posted job does not appear for Asha | Click **Refresh** on Home or **Clear all** filters. Apply to "Instagram content for a local café (demo)" instead. |
| Hiring or activation errors | Use the pre-built bakery project (step 7); it is already hired and active. |
| The CV tab does not open | Pop-ups are blocked: allow pop-ups for `localhost:8081`, or skip and describe it. |
| Anything is in a strange state | Stop presenting for 10 s: run `npm run demo:seed` (resets the mock to the clean demo data in about a second), sign in again in both windows. This is a scripted reset of the **local mock**, not a database edit. |
| The mock terminal was closed | `npm run mock`, then `npm run demo:seed` (the mock keeps everything in memory). |
| The web app shows "Backend not configured" | `.env.local` is missing or wrong; fix it and restart `npm run web`. |
| No internet at the venue | The app, data and fonts are local (system fonts, no CDN). Run `npm install` beforehand; if the Expo CLI complains while offline, start with `npx expo start --web --offline`. Only "Open link" on deliverable versions needs the internet; skip it. (The rehearsal ran with the network on; a fully disconnected run was not tested.) |

**Never** during the presentation: edit data by hand, point the app at the hosted project, enter a real PAN/GSTIN, or describe a demo result as verified.
