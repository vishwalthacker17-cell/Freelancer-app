# GST verification and the company publish gate

Scope: company onboarding (blueprint 2.5, 3.2, 8.5; CLAUDE.md section 6). Status: **implemented and tested locally; no real provider exists.** Wording is provisional, not legal-approved (`src/shared/content/privacy.ts`).

## 1. Principles

1. A GSTIN **format check is not verification.** The UI says "Format checked, not verified".
2. Verification runs **only on the server** (Edge Function `verify-gst`) through an adapter for an **approved** provider. The app never calls a provider, never scrapes the GST portal, never bypasses a CAPTCHA, never invents a government API.
3. The client never re-sends the GSTIN. The function reads it from the owner-only `company_private` row and passes it only to the adapter.
4. Stored result is minimal: `state`, `provider`, `provider_reference`, `is_demo`, `consent_id`, timestamps, `failure_code`, and `result_meta` limited to two booleans (`legal_name_match`, `status_active`). The business name returned by a provider is compared in memory and discarded.
5. A demo/sandbox result is `demo_verified` with `is_demo = true`. Database CHECK constraints make `demo_verified -> verified` impossible and require a provider reference for a real `verified`.
6. Provider downtime, timeout or an unconfigured provider **never** produces a success state.

## 2. States

| Stored state | Shown as | Meaning / next step |
|---|---|---|
| `not_started` | Not submitted | Submit the saved GSTIN after reading the notice |
| `format_checked` | Format checked, not verified | Intermediate; submit to continue |
| `pending` | Verification pending | Provider still processing; name/GSTIN locked; "Check again" |
| `verified` | Verified by provider | Real, provider-referenced; allows publishing |
| `failed` | Failed, needs attention | Not found / inactive / name mismatch (reason shown); correct details, resubmit |
| `needs_support` | Needs attention: manual support | Provider error, identity not returned, or missing reference |
| `unavailable` | Verification unavailable / pending setup | No provider configured; GSTIN not sent; publishing stays off |
| `demo_verified` | Demo verified (demo only) | Synthetic test GSTIN in a non-production environment; not a real verification |

## 3. Flow

1. `save_company_details()` (RPC, company role only) stores name, description, business city and the private GSTIN/phone/email/address in one transaction. Format and uniqueness (`gstin_already_registered`) are enforced in the database.
2. GST step: `verify-gst {action:'status'}` reports the server mode (`unavailable | sandbox | provider`). In `unavailable` the screen collects nothing and "Continue (verification pending setup)" calls `{action:'defer'}`, which records `unavailable`.
3. With a provider/sandbox: the user accepts the notice (`GST_NOTICE_VERSION` is sent and checked server-side; a `consent_records` row is written), the function re-checks the format, records `format_checked`, calls the adapter, compares identity, and stores the final state. 5 attempts per hour per user (audit-based).
4. Outcome mapping: `found` + active + name match + provider reference -> `verified` (sandbox -> `demo_verified`, no reference); name mismatch -> `failed/name_mismatch`; inactive -> `failed/gstin_inactive`; not found -> `failed/gstin_not_found`; no identity returned -> `needs_support`; real success without a reference -> `needs_support`; pending -> `pending`; adapter exception -> `needs_support/provider_error`.
5. Changing the company name or GSTIN resets any started verification to `not_started` (triggers `companies_name_changed`, `company_private_gstin_changed`); changing them while `pending` is refused (`verification_in_progress`).

## 4. Publish gate

`company_can_publish(company)` is the single decision: real `verified`, or `demo_verified` only when `environment <> 'production'` and demo verification is enabled (a trigger refuses enabling it in production). `jobs_guard` and `publish_job` enforce it; `my_company().can_publish` exposes it to the UI, which only **displays** it (Profile hub and Add Post, with the next step). Hiding the banner grants nothing.

## 5. Access

Company edits only its own company (RLS + `owner_id` not client-readable/writable; verification columns not grantable; `company_private` owner-only). Private contact data never appears in `company_public`, job cards or the public preview. Role and ownership are set by the signup trigger and `save_company_details`, never by the client.

## 6. Tests

| Where | Command | Covers |
|---|---|---|
| Core (in-memory) | `npm run test:gst` | format/check digit, name comparison, every outcome, downtime, unavailable, production refusal, consent, rate limit, no GSTIN/name in store/audit/logs/response |
| Database (PGlite) | `supabase/tests/harness`: `npm test`, `npm run test:gst` | pgTAP 11c: `my_company`, `save_company_details`, invalidation, pending lock, gate per state (demo only outside production), links, cross-company edits; GST core against the real schema and a table scan |
| App | `npm run test:lib` | validation (required vs optional, GSTIN, links, logo bytes), copy guard-rails, GSTIN never sent/stored/routed by the client, no private data in public types/preview |
| Browser | mock backend + built-in browser | see README; manual matrix MT-150..163 in `docs/SECURITY_TESTS.md` |

## 7. Open items (need the team, none are silently decided)

- **D-07 provider:** no GST provider, contract, credentials, sandbox or retention terms. `createGstProviderVerifier()` returns null. Name-comparison rules (currently normalised legal-form-insensitive equality) and what the provider returns must be revisited with the real API.
- **GSTIN contains the business PAN.** Treated as private (owner-only, never in views, logs, URLs, audit). Legal/privacy review should confirm retention of `company_private.gstin` and the provider's retention.
- **Business city is required** by the schema (NOT NULL, shown publicly) although the PRD lists it as optional. Confirm or relax the column.
- **Pending without a resolver:** there is no provider callback/poll yet; a real `pending` needs one. In the sandbox the "pending" fixture stays pending and locks name/GSTIN edits (a demo-only dead end).
- **GSTIN change rule:** the app now lets owners change GSTIN/name with a visible reset warning (the client path uses `save_company_details`); the earlier migration notes said support-only. Confirm.
- **Production policy:** unverified companies cannot publish in production, enforced server-side. Whether demo-verified companies get any capabilities outside production is a team decision (currently: may publish in non-production only).
- Edge Function entry never executed (no Deno); deploy only with backend-owner approval after `supabase functions serve` review. CORS is `*` and must be restricted before production.
