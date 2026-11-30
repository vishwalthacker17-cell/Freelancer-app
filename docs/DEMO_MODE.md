# Workola Demo Preview (temporary, hackathon)

A floating **WORKOLA DEMO PREVIEW** panel that lets anyone open the Freelancer and Company experiences instantly, without logging in, for live presentations.

## How it works
- One build-time flag: `EXPO_PUBLIC_WORKOLA_DEMO_MODE=true`.
- In preview mode the app runs the project's mock Supabase engine (`scripts/dev/mock-engine.mjs`) **inside the browser tab**. It's seeded with the same fictional story as `npm run demo:seed` (`scripts/dev/demo-seed-core.mjs`).
- A separate Supabase client points at `https://demo.workola.invalid` (an address that can never resolve). Its requests are answered in the tab, and any other address is refused.
- **Isolation:** the real Supabase project is never contacted while previewing, so Row Level Security is never involved and no real user's data can be read.
- **Changes stay in the tab:** saving, applying, status changes, hiring and uploads work, but only on the in-tab copy, and they reset on reload. The preview role and current page survive a reload; the demo IDs are deterministic.
- **No credentials:** the fictional accounts get a random password on every page load.
- **Real sessions untouched:** the real client and any real session stay as they are. Exiting returns to the landing page, and normal login works.
- **Flag off:** the panel, the engine and the fixtures are not in the build. Checked: a flag-off production bundle contains none of them.

## Enable locally
Add `EXPO_PUBLIC_WORKOLA_DEMO_MODE=true` to `.env.local`, then restart the dev server (`npx expo start --web --clear`).

## Enable on Vercel for the event
1. Vercel → Project → Settings → Environment Variables: add `EXPO_PUBLIC_WORKOLA_DEMO_MODE` = `true` (Production).
2. Redeploy with **"Use existing Build Cache" unchecked**. Expo inlines the value at build time.

## Disable afterwards
Delete the variable (or set it to `false`) and redeploy without the build cache. Normal login and role-based behaviour are unchanged either way.

## Limitations
- File previews and downloads (CV, briefs, portfolio images) are not available in the preview. The app shows "could not be opened" and uses placeholder covers.
- Each browser tab has its own demo copy; it is not shared between viewers.
- The flag is not a security boundary. It is safe to expose because the preview never touches real data.
- Native iOS/Android builds were not tested in demo mode.
