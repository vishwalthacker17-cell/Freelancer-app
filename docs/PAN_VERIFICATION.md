# PAN verification: data flow, status and open items

Implements the PAN requirements of the PRD (blueprint sections 2.12, 8, 10) for the freelancer onboarding step. **Status: PROVISIONAL. No verification provider is selected, contracted or configured (decision D-07), so no real PAN verification exists. The code is ready to be wired to a provider; it does not pretend to be.**

## What a user sees

| Server mode | PAN step behaviour |
|---|---|
| `unavailable` (default: nothing configured) | States "Verification unavailable / pending setup". **The PAN is not collected or sent.** The user may type a PAN into a local-only box to see "Format checked, not identity verified" (never saved or sent). "Continue (verification pending setup)" records the state `unavailable` so onboarding can finish. They are not shown as verified. |
| `sandbox` (non-production only, `allow_demo_verification = true`) | Demo notice + consent tick-box. Only synthetic fixtures are accepted (`DEMPA0001D` demo success, `DEMPB0002F` failure, `DEMPC0003G` pending, `DEMPD0004H` needs support). Any other value is refused locally and never sent anywhere. Results are labelled "Demo only, not verified" and stored as `demo_verified` with `is_demo = true`. |
| `provider` (not implemented) | Consent notice (provisional wording below) then submission to the approved provider through the adapter. `verified` requires a provider reference. |

The mode is decided **server-side** (function secret `PAN_VERIFIER` + `app_settings`); the client only asks the function for it.

## Data flow (provider/sandbox modes)

1. The user reads the notice (`src/shared/content/privacy.ts`, version `PAN_NOTICE_VERSION`) and ticks consent.
2. The client runs a **format check** (shape only; labelled "Format checked, not identity verified").
3. The client POSTs `{action:'verify', pan, consentVersion}` **in the JSON body** to the `verify-pan` Edge Function over TLS with the user's JWT. The PAN is never in a URL, query string, header, local/session storage, log, analytics, crash context or route parameter, and the form field is cleared the moment it is sent.
4. The function authenticates the caller (user id comes from the verified JWT, role must be an active freelancer), re-checks the format and the consent version, applies a rate limit (5 attempts/hour), records a `consent_records` row, stores `format_checked`, then calls the **adapter** (the only place the PAN goes), and stores the outcome.
5. Persisted (migration 02 tables): `freelancer_verifications` (state, provider, provider reference for a real `verified`, `is_demo`, allow-listed result booleans, failure code, timestamps), `consent_records` (purpose, notice version, provider), `audit_events` (state/provider/is_demo only). **No column can hold a PAN, a partial PAN or a hash of it**; check constraints stop demo data becoming `verified`; users have no write access to any of these tables.
6. The response contains no PAN. The client re-reads its own state and shows the honest label.

## Verified in this environment

| Check | How |
|---|---|
| Core logic: format, consent, rate limit, unavailable, defer, sandbox outcomes, provider success/pending/failure/error, no downgrade, **PAN never in writes/audit/logs/responses for every outcome** | `npm run test:pan` (21 checks, in-memory fakes) |
| Same core against the **real migrated schema**: states accepted by the CHECK constraints; production refuses the demo adapter; consent trail; **scan of all 40 tables (public, auth, storage) and the log lines finds no PAN or fragment** | `cd supabase/tests/harness && npm run test:pan` (PGlite) |
| Static guard-rails: no console logging, no storage/router/URL use in PAN code, no PAN-shaped literal in app code, privacy copy never says "we don't store your information" | `npm run test:lib` |
| UI end to end against `scripts/dev/mock-supabase.mjs` (runs the real core): unavailable and sandbox flows, consent, format errors, every demo outcome, rate limit; **no PAN in page, URL, browser storage, console or any stored data** after verification | browser run, see README |

## NOT verified / still open

- **The Edge Function entry point `supabase/functions/verify-pan/index.ts` was never executed** (no Deno or Supabase CLI here). Run `supabase functions serve verify-pan` locally and review it before any deployment. Do not deploy without the backend owner's approval. Set secrets server-side only: `supabase secrets set PAN_VERIFIER=sandbox` (dev only). Restrict the CORS origin before production.
- **Provider decision (D-07):** provider, cost, API access, eligibility, contract, **data retention terms**, name-match requirements and legal copy are all undecided. `createProviderVerifier()` intentionally returns nothing.
- **Privacy copy is provisional, not legal-approved.** The statement that the platform does not keep the full PAN must be re-checked against the final implementation, platform logs (confirm Edge Function request bodies are not logged by the hosting platform or any proxy) and the provider's retention terms before launch; if anything retains it, the copy must say exactly what, by whom and for how long. A qualified privacy reviewer must approve it.
- **Questions for approval:** persist `pan_last4` or a keyed fingerprint for duplicate detection (Q-06; default **no**), collect `legal_name` for provider name-matching (Q-04), whether employers see a "verified by provider" flag (Q-13; default no).
- **Minimum age (D-01):** unset on purpose; freelancer onboarding is blocked (UI and database) until an operator sets `app_settings.min_freelancer_age`.
- Applying to jobs still requires a real `verified` (or a demo state only outside production with the demo flag), so a freelancer who completed onboarding with `unavailable` cannot apply yet. This is intended and honest.
