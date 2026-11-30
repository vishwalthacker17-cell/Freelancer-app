# Freelancer profile, skills, experience and portfolio

Scope: Prompt 11 (blueprint 3.1, 4; CLAUDE.md sections 5, 7, 14). Implemented and tested locally; not run against a hosted Supabase project. Visual styling is intentionally unchanged.

## 1. What a freelancer can manage (all under Accounts)

| Area | Where | Notes |
|---|---|---|
| Display name, headline, city/area, employment status | Profile > Your details | Existing onboarding step, reused |
| About summary, experience summary, optional availability, **profile visibility** | Profile > About you | Availability is only stored if typed. Clearing the experience summary for someone with no entries keeps the internal "no experience yet" marker so onboarding is not reopened |
| Skills, **level / years / sectors per skill** | Profile > Skills, Skill details | Level is labelled self-assessed. Up to 5 sectors per skill |
| Interested industries/roles, CV | existing steps | Unchanged; the CV is never part of the profile view |
| Experience entries | Profile > Work experience | Title, optional organisation or generic client label, dates, description, responsibilities, outcomes, visibility; edit, move up/down, archive/restore, delete with confirmation |
| Portfolio ("Add a project") | Accounts > Portfolio | Title, description, exact role, brief, deliverables, skills (from own skills), tools, period, outcome, public link, redacted flag, visibility, up to 6 private preview files; edit, reorder, archive, delete with confirmation |
| Preview | Profile > Preview | Rendered from the **server-built** `public_freelancer_profile()`, i.e. exactly what a company with access can read |
| Completeness | Profile hub | Missing-field suggestions only. No percentage, score or rating |

## 2. Trust and honesty rules

- Everything is labelled "Freelancer supplied" (portfolio items also "Portfolio work sample"). The schema has **no** verified column on these tables (tested), and UI copy never claims verification (tested).
- An **outcome/impact** can only be stored with the owner's confirmation that they can substantiate it (`outcome_confirmed`, DB CHECK `portfolio_outcome_needs_confirmation`); unconfirmed outcomes are never returned by the public view. The UI asks the owner to tick the box and warns against invented numbers.
- **Confidential clients:** generic organisation labels are suggested, a "client details redacted" flag labels redacted descriptions, and the default visibility for new portfolio items is **private**.
- Nothing is invented: no placeholder clients, dates, results, certifications or metrics are created anywhere.

## 3. Visibility model

Choices offered: *Only me* (`private`), *Companies I apply to* (`application_only`), *Companies browsing profiles* (`logged_in`). `public` exists in the enum but is not offered (there are no logged-out pages). A company sees an item only if the **profile** is `logged_in`/`public` **and** the item's own visibility allows it and it is not archived. `application_only` content reaches a company only through the application snapshot (Prompt for applications).

## 4. Server side (migration `20261125100000_profile_portfolio.sql`)

- `freelancer_skill_sectors` (sectors where each skill is used): owner write, visible to companies like skills; max 5 per skill.
- `portfolio_items.outcome_confirmed`, `is_redacted` (+ CHECK); row caps (50 items, 50 experience entries, 6 media per item).
- Storage: owners may delete their **own** `portfolio-private` objects (so deleting an item removes its files). Reads and uploads unchanged: upload requires a registered `portfolio_media` row; reads follow `company_can_read_portfolio_path`.
- `reorder_profile_items(kind, ids[])`: atomic; every id must belong to the caller (`invalid_items` otherwise); freelancers only.
- `public_freelancer_profile(freelancer)`: returns `NULL` unless the caller is the owner (preview) or a company that may see the profile. Contains no email, phone, age, PAN/verification data or CV reference. Items are filtered by visibility/archive; only active catalogue skills appear; a media `ref` (storage path) is returned only when Storage would allow the read, and the app never displays or logs it (it only signs a 60-second link for the owner's own preview).

## 5. Files

Portfolio media: PNG/JPG/WEBP/PDF, 10 MB, checked by extension and real bytes, registered before upload to `<user id>/<item id>/<random>.<ext>`; a failed upload removes its record so no record exists without a file. **Videos are not uploaded** (the approved bucket only allows images and PDF); a video is shared as a public https link.

## 6. Tests

| Where | What |
|---|---|
| pgTAP 11d (harness: 415 assertions) | A manages own, B cannot read/edit/delete/tag/attach/reorder A's items, sectors, media or files; caps; honesty checks; public profile hidden until chosen, then excludes private/archived items and contains no phone/email/age/CV/verification; media readable only for visible items; delete cascades; 001 structural checks (grants, no verified column) |
| `npm run test:lib` (67) | validation (outcome confirmation, dates, URL, tools, media bytes), suggestions without a score, public-profile parser drops private data and paths, no verification claims, no storage-path exposure |
| Browser (mock backend) | about, skill details, experience (add/edit/reorder/archive/delete-confirm), empty portfolio, add project with every validation, media upload (valid, renamed exe, wrong type, oversize, failure then retry), delete with files, preview, cross-user attempts, company view, mobile width |

## 7. Not verified / open

- Real Supabase project, real Storage, devices (document picker untested on Android/iOS).
- The mock's company view returns `ref = null`; the real function returns it only when readable (covered in pgTAP).
- Company-facing profile screens (applicant review) are a later prompt; this prompt only built the server view and the owner's preview.
- Skill level and years are self-reported; the catalogue (D-06) is provisional.
- `application_only` experience/portfolio inclusion in application snapshots is handled by the apply RPC, not changed here.
