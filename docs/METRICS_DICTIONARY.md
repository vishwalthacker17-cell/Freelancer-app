# Metrics dictionary

Source: `public.analytics_metrics(p_from, p_to, p_activation_days default 14)` (migration `20261207100000_analytics_events.sql`), built only on `analytics_events`. Event definitions and privacy: [ANALYTICS.md](ANALYTICS.md).

## Read this first

- **Demo and test numbers are not meaningful business performance.** The hackathon data has a handful of fictional accounts. Every row with fewer than 30 cases in its denominator (or count) has `low_sample = true`; do not present those values as rates, trends or results. No chart or value in this repository is pre-filled or invented.
- **Window:** `[p_from, p_to)` in UTC selects the **cohort** (accounts, jobs, applications, projects or reviews that started in the window). Later events of that cohort are counted even after `p_to` (follow-through), so recent cohorts look worse until they mature. Windows longer than 400 days are refused.
- **Common exclusions (all metrics):** other environments (only rows whose `env` equals the current `app_settings.environment`, so demo/development data never mixes with production); actions by admin/moderator accounts, including accounts later promoted to staff. Events lost while analytics was disabled (kill switch) are absent, not estimated.
- **Empty denominator:** `value` is null (never 0 %).

| Metric | Numerator | Denominator | Window | Exclusions / notes | Unit |
|---|---|---|---|---|---|
| `freelancer_activation` | freelancer accounts in the cohort that completed onboarding **and** submitted an application within N days (default 14) of sign-up | freelancer `account_created` in the window | sign-up date | common | ratio |
| `company_activation` | company accounts in the cohort that published a job within N days of sign-up | company `account_created` in the window | sign-up date | common. A company cannot publish without meeting the verification policy, so this also reflects verification friction. | ratio |
| `freelancer_profile_completion` | freelancer accounts in the cohort with `onboarding_completed` (any time) | freelancer `account_created` in the window | sign-up date | common. "Completed" means every required step was done or honestly deferred; it never means verified. | ratio |
| `company_profile_completion` | company accounts in the cohort with `onboarding_completed` | company `account_created` in the window | sign-up date | common. Same meaning as above. | ratio |
| `jobs_published` | `job_published` events | none | publish date | common. Each job counts once (Draft → Open). | count |
| `applications_per_published_job` | `application_submitted` (any time) for jobs published in the window | jobs published in the window | publish date | common. Jobs with zero applications count in the denominator. | average |
| `application_to_view` | applications in the cohort with any later status change (Viewed, Shortlisted, Rejected or Hired) | `application_submitted` in the window | submit date | common. Opening an application marks it Viewed, so any change implies the company looked. | ratio |
| `view_to_shortlist` | applications in the cohort that reached Shortlisted or Hired | applications in the cohort with any status change | submit date | common | ratio |
| `shortlist_to_hire` | applications in the cohort that reached Hired | applications in the cohort that reached Shortlisted or Hired | submit date | common | ratio |
| `median_hours_to_first_employer_response` | median hours from submission to the first status change made by a company (the value) | applications in the cohort that received a company response (shown as the denominator) | submit date | common. Applications never answered are excluded from the median; read `application_to_view` alongside it. | hours (median) |
| `hire_to_project_created` | hires in the window whose application has a `project_created` | `application_status_changed` to Hired in the window | hire date | common. Should be 1.0; anything lower is a defect in the atomic hire. | ratio |
| `deliverable_first_version_approval` | reviews of version 1 in the window that approved it | reviews of version 1 in the window | review date | common | ratio |
| `revisions_before_approval` | sum of (version number − 1) over approvals in the window | approvals in the window | review date | common. Average number of change rounds before the approved version. | average |
| `project_completion` | projects created in the window that reached Completed (any time) | `project_created` in the window | creation date | common. Cancelled and still-running projects count as not completed. | ratio |
| `reports_per_100_published_jobs` | reports in the window whose target is a job | jobs published in the window | report date / publish date | common. Report volume depends on prompts and safety copy; a higher number can mean better reporting, not more abuse. | per 100 |
| `reports_per_100_applications` | reports in the window made from an application context | applications submitted in the window | report date / submit date | common. Same caution. | per 100 |

## Example

```sql
-- last 30 days, as a moderator/admin or from the SQL console
select * from public.analytics_metrics(now() - interval '30 days', now());
```

## What these metrics must not be used for

Ranking or scoring individual freelancers or companies, hiring decisions, advertising, or public claims ("X % hired") before samples are large and the data comes from production.
