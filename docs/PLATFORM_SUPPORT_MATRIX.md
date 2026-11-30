# Platform support matrix

Prompt 34, 2026-11-25. A platform is marked **Tested** only if the app was actually built and run on it. Everything ran against the local mock backend (no hosted Supabase project exists for this build).

| OS | Browser / device | Tested version | Build type | Core journeys passed | Status | Limitations |
|---|---|---|---|---|---|---|
| Windows 11 | Chromium (Claude desktop app's built-in browser) | Chrome 156.0.8078.100 engine | Dev server (`npm run web`) and **production export** served like a static host | Freelancer sign-up → profile → portfolio → search/filter → apply → track status; employer sign-up → GST demo state → create/publish job → review applicant (CV, portfolio) → shortlist → hire → activate; workroom task → deliverable submit (link and file) → change request → new version → approve; reset-password link; deep links, refresh, back/forward, protected routes, downloads | **Tested (desktop width 1280–1440 px)** | Only one Chromium-based engine; keyboard and focus checks were done in Prompt 29 |
| Windows 11 | Same engine, phone emulation 375×812, touch points 5 | as above | Production export | Freelancer filters (bottom sheet) → job detail → apply; status tracking; workroom deliverable file submission; data made on desktop visible on phone and the reverse | **Tested (emulated phone width)** | Emulation in a desktop browser, not a real phone browser |
| Windows 11 | Microsoft Edge, Google Chrome, Firefox (separate browsers) | — | — | — | **Not tested** | Expected to work (same web build); run DEMO_SCRIPT before relying on them |
| macOS | Safari, Chrome | — | — | — | **Not tested** | No Mac available. Safari is the riskiest gap (storage and file-input behaviour) |
| Android | Phone browser (Chrome) | — | — | — | **Not tested** | |
| Android | Native app | — | Bundle compiled only (Hermes `.hbc`) | — | **Blocked** | No EAS project, package name, Android SDK or device ([MOBILE_BUILD.md](MOBILE_BUILD.md)) |
| iOS | Safari | — | — | — | **Not tested** | |
| iOS | Native app | — | Bundle compiled only | — | **Blocked** | No Apple Developer account, macOS or EAS project |

## Cross-platform parity (what "same data on the other platform" means here)

Both layouts used the **same backend and accounts**:
- An application submitted at phone width was shown to the company at desktop width ("1 application · 1 not yet viewed").
- The shortlist made at desktop width showed as "✓ Shortlisted" in Job Offers at phone width.
- A change request made by the company was quoted in the freelancer's submit box at phone width, and the file submitted there became version 3.

This proves layout parity on one engine. It does **not** prove native-app or other-browser parity.

## Layout, input and accessibility

| Item | Result |
|---|---|
| Desktop (≥ 1024 px): sidebar navigation, two-column job detail | PASS |
| Phone (< 768 px): bottom tabs, scrollable workroom tab strip, filter bottom sheet with "Close Filters" | PASS |
| Mouse and keyboard on desktop | PASS (Prompt 29: skip link, focus ring, Escape closes sheets; tab arrow-key navigation is an open minor issue, FUA-11) |
| Touch (emulated) | PASS for taps; gestures not tested |
| Status labels not colour-only | PASS: every badge has text plus a glyph (✓, !, •, ✕, i) |
| Reduced motion | PASS on web: global `prefers-reduced-motion` rule disables transitions and animations; no looping animations (test:lib guard). Native has no animation that needs a reduced-motion switch; not verified on a device |
| Browser text size setting | Known gap FUA-13 (page zoom to 200 % works) |

Screenshots: `docs/demo/platform-screenshots/` (production build fallback page; phone home; phone workroom) and `docs/demo/rc-screenshots/` (desktop journey).
