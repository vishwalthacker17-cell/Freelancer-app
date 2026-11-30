# Web deployment

Prompt 34, 2026-11-25. **No hosting provider is approved, connected or configured** (no host config, CI or deployment credentials in the repository). Nothing has been deployed. This guide is the prepared plan; the first real deployment needs the team's choice of host and explicit approval.

## 1. What "desktop" means for this MVP

A responsive browser app for Windows and macOS. No `.exe`, `.dmg` or PWA/offline claims.

## 2. Build

| Item | Value |
|---|---|
| Stack | Expo SDK 58.0.26, Expo Router 58.0.32, React Native 0.88.1, React Native Web 0.21, React 19.3 |
| `app.json` → `expo.web` | `bundler: "metro"`, `output: "single"` (SPA), `favicon`, `name`, `shortName`, `description`, `themeColor: "#3659E3"`, `backgroundColor`, `lang: "en"` |
| HTML template | `public/index.html`: the Expo template plus `robots: noindex`, a readable "Loading… if this stays, reload" message inside `#root` (replaced on first render; no script, so it works under a strict CSP) and a `<noscript>` message |
| Maintenance page | `public/maintenance.html` (static, copied to `dist/`) |
| Command | `npx expo export --platform web` (same as `npm run build:web`) → `dist/` |
| Output (verified) | `index.html`, `maintenance.html`, `favicon.ico`, `metadata.json`, `_expo/static/js/web/*.js` (route-split chunks), about 2.2 MB uncompressed; **no source maps** |

`output` was **not** changed: SDK 58 falls back to `single` when it is omitted, and the installed CLI reads `public/index.html` plus `web.name`, `web.description`, `web.themeColor` and `web.lang` for single output (checked in `@expo/cli` `webTemplate.js`). `static` (one HTML file per route) or `server` would need a separate, reviewed decision.

### Environment variables (build time)

`EXPO_PUBLIC_*` values are **inlined into the JavaScript at build time**. Set them in the shell or CI job that runs the export, never in Git.

| Variable | Where | Notes |
|---|---|---|
| `EXPO_PUBLIC_SUPABASE_URL` | build environment | `https://<confirmed-project-ref>.supabase.co` |
| `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | build environment | publishable key only; the app refuses to start with a secret/service-role key |
| `SUPABASE_SERVICE_ROLE_KEY`, `PAN_VERIFIER`, `GST_VERIFIER`, provider/AI/payment secrets | **Supabase Edge Function secrets only** | never in the web build or the host's build variables |

A build made without the two public values shows a readable "Backend not configured" screen instead of a blank page (verified). Changing a value means **rebuilding and redeploying**.

## 3. Verified locally (production build, not deployed)

The production export was served from `dist` by a minimal static server that behaves like a host: SPA fallback to `index.html`, long cache for hashed `/_expo/static/*`, `no-cache` for HTML, and 404 for unknown files. It ran against the local mock backend.

| Check | Result |
|---|---|
| `typecheck`, `lint`, `test:lib` (159) | PASS |
| Export succeeds; HTML has title, description, theme colour, favicon | PASS |
| No source maps; no secret names or values in `dist` (service role, `sb_secret_`, provider variables, private keys) | PASS; only the two `EXPO_PUBLIC_*` names are present |
| Build without config → readable "Backend not configured" page on a deep link | PASS |
| Direct URL refresh on a deep link (`/company/jobs/<id>/applicants`) with a stored session | PASS: same page, data reloaded |
| Protected route while signed out (`/company/home`) | PASS → `/welcome` |
| Sign-in redirect | PASS → the role's home |
| Role guard (company opens `/freelancer/home`) | PASS → `/company/home` |
| Browser back / forward | PASS |
| Password-reset e-mail link → `/update-password` on the production origin | PASS |
| File download (project brief) | PASS: signed link opened in a new tab, `200 application/pdf` |
| Unknown asset path | PASS: 404, not the app shell |

Note: during a password recovery, reloading the page treats the session as a normal sign-in (lands on Home) instead of keeping the user on "Choose a new password". This is UX only: the session is a valid Supabase session. Logged as a minor issue.

## 4. Host requirements (any host)

1. **HTTPS** with a valid certificate (all mainstream hosts provide it). Never serve the app over plain HTTP outside `localhost`.
2. **SPA rewrite:** every route that is not a file must return `/index.html` with status 200. Without it, refreshing `/freelancer/home` returns 404.
3. **Caching:** `/_expo/static/*` immutable, one year; `index.html` `no-cache`.
4. **Security headers before any shared deployment** (QA-004): a Content-Security-Policy that allows `self` plus the Supabase project origin (`connect-src`, and `img-src` for signed Storage links), `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `frame-ancestors 'none'`, and `font-src 'self'` for the icon font. Test the CSP on a preview first; the fallback text in `index.html` needs no inline script.
5. **Supabase Auth URL configuration:** add the deployed origin (for example `https://<domain>/**`) to the redirect allow-list so verification and reset links return to the right site.
6. **Edge Function CORS:** restrict `access-control-allow-origin` from `*` to the deployed origin (QA-003). This is a code change to the functions, deployed with approval.
7. **Maintenance:** point the host's maintenance or rollback switch to `/maintenance.html`.

## 5. Host options (choose one; each needs team approval and an account owner)

From the current Expo guide "Publishing websites" and "EAS Hosting: get started" (read 2026-11-25):

| Host | Setup for `single` output | Notes |
|---|---|---|
| **EAS Hosting** | `npm i -g eas-cli`, `eas login`, `npx expo export --platform web`, `eas deploy` (the first run links an Expo project and picks a preview subdomain) | Available on the free Expo plan; paid plans add capacity and custom domains. **Creates an Expo project and writes a project id**: needs approval. Preview URL `https://<name>--<id>.expo.app`, production `https://<name>.expo.app`. |
| Netlify | add `public/_redirects` with `/*    /index.html   200`, rebuild, `netlify deploy --dir dist` | Headers via `public/_headers` |
| Vercel | `vercel.json`: `buildCommand: "expo export -p web"`, `outputDirectory: "dist"`, rewrite `/:path*` → `/` | Headers in `vercel.json` |
| Firebase Hosting | `firebase init` with public dir `dist`, "single-page app" = yes | Headers in `firebase.json` |

No host file has been added to the repository yet, so nothing can be deployed by accident. Add the chosen host's file in the deployment PR.

## 6. Deploy, redeploy and roll back (once a host is approved)

1. Check out the frozen release commit; `npm ci`.
2. Export with the build-time variables for the target environment (preview/staging first):
   ```powershell
   $env:EXPO_PUBLIC_SUPABASE_URL = '<staging url>'; $env:EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY = '<publishable key>'; npx expo export --platform web
   ```
3. Scan `dist` (no secrets, no `.map`), then deploy `dist` to a **preview** URL.
4. On the preview: run section 3's checks and the DEMO_SCRIPT path.
5. Promote to production only after sign-off. Record the URL and deployment id in RELEASE_CHECKLIST §9.
6. **Redeploy** = repeat from step 1 with the new commit. **Rollback** = promote the previous deployment (all four hosts keep immutable deployments) or redeploy the previous commit's `dist`. **Maintenance** = route all paths to `/maintenance.html`.

## 7. Status

| Item | Status |
|---|---|
| Production web build | Built and tested locally |
| Public deployment | **Not done**: no approved host, account, domain or hosted Supabase project |
| HTTPS, domain | Pending the host choice |
| CSP and security headers, function CORS | Pending (QA-003, QA-004) |
