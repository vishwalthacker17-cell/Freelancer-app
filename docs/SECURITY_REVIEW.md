# Security review

Date: 2026-11-24. Method: source reading and searches, a read-only catalog audit of an in-memory database built from `supabase/migrations/*.sql` (script run from the scratchpad, nothing applied anywhere), the existing security test suites, and a browser pass against the local mock. **No hosted Supabase project, Edge Function runtime, real provider or device was used** (see residual risk R1 to R3). Companion: [QA_REPORT.md](QA_REPORT.md).

**Result: no Blocker or Critical access finding.** Several Major residual risks stand before any shared or production deployment.

## 1. Access findings

| Area | Finding | Status |
|---|---|---|
| RLS | Every public table has RLS enabled; none lacks a policy | Pass [catalog A, K] |
| Anonymous access | `anon` and `PUBLIC` have no grants on any public table, no policy applies to them, and no SECURITY DEFINER function is executable by `anon` | Pass [E, F, L] |
| SECURITY DEFINER | All pin `search_path`; one authenticated function takes a foreign id parameter (`report_company(p_company_id ...)`, a report target, not an identity) | Pass [G, H] |
| Views | `job_feed` and `company_public` use `security_invoker` | Pass [B] |
| Direct writes | Authenticated clients have **no** write grant on `applications`, verification tables, `projects`, `profiles.role`, `notifications` (only `read_at`), audit or history tables. Table-level DELETE/INSERT/UPDATE exists only on owner-scoped content (profile items, own job skills, drafts, preferences, task/milestone rows) and is limited by RLS and guard triggers | Pass, with the guards covered by the harness [C, D] |
| Role and ownership | Role comes from `profiles` (only `display_name` is writable); company owner and project membership come from database rows | Pass [D, H] |
| Duplicates | `UNIQUE (job_id, freelancer_id)` on applications and `UNIQUE (application_id)` on projects | Pass [M, N] |
| Employer access | Company sees CV and contact only through application-scoped functions and Storage policies for applicants to its own jobs | Pass [harness MT-46 to MT-48, MT-94 to MT-96] |
| Moderation | Moderators have no default access to private data; non-admin routes redirect; reports are not readable by reported users | Pass [harness MT-115, MT-273, MT-274; browser redirect] |
| Forged identity | No RPC accepts a user id as identity; direct inserts with someone else's id are refused | Pass [harness MT-120 to MT-123] |
| Input bounds | JSON columns (filters, preferences, snapshots, result metadata) have size checks; text columns have length checks | Pass [source] |

## 2. Storage

| Bucket | Public | Size / types | Policies |
|---|---|---|---|
| `cvs` | No | 5 MB; PDF/DOC/DOCX | insert, select (owner, or company of an applied job); no update or delete |
| `portfolio-private` | No | 10 MB; images, PDF | insert, select, delete (owner) |
| `deliverables`, `project-files` | No | 25 MB; documents, images, text | insert (registered path), select (project members) |
| `company-logos` | **Yes, by design** | 1 MB; PNG/JPEG/WebP | insert, update, delete for the owning company folder |

- Paths must be registered before upload; signed links are created for 60 seconds, used immediately and not stored or logged (source). Executables, HTML and SVG are not in any allow-list.
- Residual: tested against the harness Storage shim only (R3). The public logo bucket exposes logos to anyone who has the URL, which matches the product (logos are public company information).

## 3. Privacy and data audit

| Question | Answer |
|---|---|
| Is raw PAN stored? | **No.** There is no PAN column. After a verification run the flow test finds no PAN or fragment in 48 tables (public, auth, storage) or in the function log lines. PAN lives in component memory, is cleared on submit, and is sent only in the body of an authenticated function call. Provider integration is not selected, so nothing is retained by us; the provider may retain it, and the UI copy says so (provisional wording) |
| Is GSTIN stored? | Yes, in `company_private.gstin` (private, owner-only; never in views, cards or the public company page; the UI shows only the last four characters). The flow test finds it nowhere else. Privacy copy says so |
| Logs and telemetry | No analytics, crash or telemetry library is installed. Client logging is a dev-only line with an error kind and scope. Edge Functions log event names and codes only. No phone, email, CV path, signed URL or message text is logged (source, plus a test that fails if repository code logs such fields) |
| Privacy copy | One content module; no "we do not store" claim; says what is stored and that the provider may process or retain PAN; marked provisional, not legal-approved |
| Secrets | Client reads only the Supabase URL and publishable key; a secret/service-role key in client config stops the app and tells the owner to rotate it; `.env*` is git-ignored except `.env.example`. No AI or payment keys or code exist. Edge Function secrets are server-side only |
| Sensitive fields in views/snapshots | Applicant snapshots exclude PAN, age and account email; the apply screen lists exactly what the company will and will not receive |

## 4. Residual risks

| ID | Risk | Severity | Needed |
|---|---|---|---|
| R1 | No testing on a real Supabase project | Major | Run migrations and SQL tests on a local stack, then a dev project, with owner approval (QA-001) |
| R2 | Edge Functions never executed under Deno; CORS is `*` | Major | `functions serve` test, then restrict origin (QA-002, QA-003) |
| R3 | Storage policies verified on a shim | Major | Storage API tests against a real stack (QA-011) |
| R4 | No CSP or security headers; web session in browser storage | Major | Hosting-level headers and CSP (QA-004) |
| R5 | PAN/GST providers not selected or contracted; retention by providers unknown | Major (launch) | Provider terms, legal review, final privacy wording |
| R6 | No rate limiting or abuse controls beyond a daily report cap | Major (launch) | Rate limits at the edge and on functions |
| R7 | Moderation records decisions but enforces nothing | Minor (hackathon) | Approved enforcement design |
| R8 | Demo PAN fixtures in the client bundle (synthetic) | Minor | QA-008 |
| R9 | No automated UI end-to-end suite | Major (quality) | QA-010 |

## 5. Not covered

Penetration testing, dependency vulnerability scanning (`npm audit` was not run), real email/auth flows, real payment or AI integrations (none exist), device security (secure storage on native), and denial-of-service testing.
