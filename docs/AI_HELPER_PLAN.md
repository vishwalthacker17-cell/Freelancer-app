# AI helper: plan, approvals needed, and what is built

Scope: Prompt 23. **Status: the live AI helper is NOT built.** Runtime credentials, budget, legal sign-off and team approval of this plan are not confirmed, so (per the prompt and CLAUDE.md §13) no Edge Function, placeholder endpoint or fake "AI" exists. What is built is a **guided, non-AI** FAQ and filter helper with a clear extension point. Nothing here calls any provider.

> A Claude Code subscription is not runtime API access. The app would need its own Anthropic API key from the Anthropic Console, billed separately, with its own spend limits.

## 1. What is built now (no AI)

| Piece | File | Notes |
|---|---|---|
| Approved help content (FAQ) | `src/features/assistant/helpContent.ts` | Fixed text: applying, application statuses (exact names), editing a profile, job posting, verification (honest PAN/GST states), privacy (provisional blueprint 8.3 wording), what the workroom does. Answers are returned verbatim, never generated. |
| FAQ retrieval | same file (`searchHelp`) | Deterministic keyword match; says "no answer found" instead of guessing. |
| Filter helper | `src/features/assistant/filterParser.ts` | Rule-based: "remote design jobs in Pune" becomes industry Design + Remote only + city handling, shown as a **preview with removable chips**. Never applied until the user presses "Apply these filters". Unknown words stay in the keyword search or are listed as "not understood". |
| Extension point | `src/features/assistant/assistantProvider.ts` | `AssistantProvider` interface, `getAssistantMode()` returns `guided`. The `ai` provider is an explicit "not configured" stub that makes **no network call**; any failure routes to the guided helper with a plain message. |
| Screens | `app/help.tsx`, filter helper card on Freelancer Home | Both labelled "Guided helper (not AI)". |

## 2. Data flow for the live AI (proposed, not built)

```
App (user JWT) --> Edge Function `assistant` --> checks --> minimum context --> Anthropic API
                                               |             ^
                                               v             |
                                         Postgres (RLS as the caller, or checked RPC)
```

1. The app sends the user's JWT and a request: `{ task, input }`. No key is ever in the app.
2. The function verifies the JWT, loads the caller's role/account state from `profiles` (trusted row), applies per-user rate limits and the global kill switch (`app_settings`), and rejects oversize input.
3. It reads data **as the caller** (user-scoped client, so RLS applies) or through an RPC that checks ownership. It never uses service role to read business data on the caller's behalf.
4. It builds the smallest prompt for the task, calls the provider server-side with a timeout, requests structured output where the task allows, and **validates the result against the app schema** before returning it.
5. The app shows the result labelled "AI-generated suggestion; user must review", as an editable preview. Nothing is applied, saved or published until the user confirms.
6. Logs record task, status, token counts and latency only: never prompts, outputs, names, PAN, GSTIN, phone, email, CV paths or message text.

## 3. Permissions per use case

| Use case | Role | Data the function may read | Never sent |
|---|---|---|---|
| Text to filters | Freelancer | Public taxonomy (industries, roles), the typed sentence | Profile, location, saved filters |
| Explain a job simply | Freelancer | One **open** job's public fields (via the same RPC as the job page) | Company GSTIN, other applicants |
| Profile / CV suggestions | Freelancer | Only text the user pastes or selects in the request | PAN, phone, email, files, other users' data |
| Rough notes to job draft | Company | The typed notes; taxonomy for validation | Anything from other companies |
| Summarise applicants | Company | Applicants to a job **that company owns**, only fields the applicant detail screen already permits (profile snapshot, skills, experience summary, application note) | PAN, phone, email, CV file bytes/paths, age, protected traits |
| FAQ | Everyone | Approved help content | Any user data |

Hard rules: no hiring decision, no "best candidate", no ranking, no claim to verify identity or skill. A freelancer's call for applicant data and a company's call for another company's job both fail the ownership check **before** any read.

## 4. Secrets required

| Secret | Where | Never |
|---|---|---|
| `ANTHROPIC_API_KEY` | Supabase Edge Function secret (`supabase secrets set`) per environment (separate dev and prod keys) | `EXPO_PUBLIC_*`, Git, logs, prompts, screenshots |
| Spend limit | Anthropic Console workspace limit | n/a |
| `ai_enabled`, daily limits | `app_settings` (kill switch, no redeploy to disable) | n/a |

The function would also need the platform-provided `SUPABASE_URL` and `SUPABASE_ANON_KEY` (to build a user-scoped client). No service-role key is required for the AI path.

## 5. Cost drivers and proposed budget controls

- Input tokens per call: FAQ (approved content, cacheable), job explanation (one job, about 1-2k tokens), applicant summary (the largest: one prompt per applicant or per small batch), CV suggestions (user-pasted text, capped).
- Output tokens: capped per task (for example filters 300, job draft 1,200, explanation 600, applicant summary 600).
- Model tiering: a small model for filter parsing and FAQ routing; a mid model for drafting and summaries. A larger model is not needed for any listed task.
- Prompt caching for the stable system prompt and FAQ context.
- Limits: per-user daily request cap, per-task input cap (characters), global monthly cap and kill switch. **Numbers are for the team to set**; none are assumed here.
- Providers' prices change; verify current pricing before setting a budget.

## 6. Privacy and safety risks

| Risk | Mitigation |
|---|---|
| Third-party processing of applicant/CV-derived data | Legal/DPA review and team approval before enabling summaries; minimum fields; no contact data or files; disclose in privacy copy |
| Prompt injection from job text, applicant text or pasted CV | Untrusted content wrapped as data, instructed never to follow it; output restricted to a fixed schema; the model has no tools and cannot write; user confirms every action |
| Biased or overconfident applicant summaries | Facts only from permitted fields, no scores, no ranking, no "best" language, mandatory label; protected traits excluded |
| Hallucinated filters/job fields | Strict schema validation against real taxonomy ids; unknown values dropped and shown as "not understood" |
| Provider retention | Confirm provider terms before launch; do not claim "we do not store" |
| Cost abuse | Auth, rate limits, input/output caps, kill switch |
| Provider outage/timeout/refusal | Timeout, typed error handling, automatic fallback to the guided helper |

## 7. Acceptance tests (required by the prompt)

| Required test | Where it is covered now | Live-AI follow-up |
|---|---|---|
| Freelancer cannot access company applicant details through AI | The built helper reads no private data; provider is not wired; test asserts the helper code has no applicant/profile/PAN access | Edge Function test: freelancer JWT calling `summarise_applicants` is refused before any read |
| Company cannot query another company's jobs/applicants through AI | Same static test | Edge Function test with two companies and forged job ids |
| AI draft is not published without confirmation | No draft generator exists; the filter preview is the only output and requires a press | Job-draft output only fills the existing draft form; publish stays a separate action |
| AI filter suggestions are previewed and editable | Node tests: preview does not change the store; chips removable; apply is explicit | Same flow reused for model output |
| Provider outage shows graceful fallback | Node tests: `ai` mode unavailable/throws routes to the guided helper with a message | Simulated 429/timeout/refusal tests on the function |

## 8. What the team must provide to activate real AI

1. Approval of this plan (data flow, permissions, which tasks to include).
2. A runtime Anthropic API key (Console account owned by the team) and a confirmed budget and monthly cap.
3. Per-user and global rate-limit values.
4. Legal/privacy sign-off for sending applicant-derived text to a third party, and updated privacy copy.
5. Backend-owner approval to add the Edge Function and `app_settings` keys (migration) and to deploy and set secrets.

## 9. Not verified

No provider call was ever made. The guided helper is covered by Node tests and a browser check against the mock backend; it has not been run against a hosted Supabase project.
