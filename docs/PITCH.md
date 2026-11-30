# Pitch: Freelancer Marketplace

## Problem

In India, students and early-career freelancers have skills but little proof the market trusts, and small companies cannot tell real applicants from noise. Job boards end at "apply": nobody explains why a candidate fits, applicants hear nothing back, and the actual work (briefs, files, versions, approvals) moves into WhatsApp and email, where it gets lost.

## Target users

- **Freelancers:** students, recent graduates and early-career professionals (design, IT, marketing, finance, construction drafting, tutoring) looking for scoped, paid project work.
- **Companies:** small businesses and studios that hire for well-defined pieces of work and want evidence, not CV keyword lists.

## Solution

One role-aware app (web, tablet, Android, iOS) that covers the whole loop:

1. **Evidence-first profiles:** skills with self-assessed level and years, work experience, portfolio case studies that state the freelancer's own contribution, and a CV.
2. **Structured job posts:** a six-step wizard (work, deliverables, skills, pay with its basis, location, deadline) with a live preview of what freelancers will see.
3. **Discovery with reasons:** search and filters plus recommendations that explain themselves in plain sentences ("1 of 1 required skill found in your profile"). No scores, no percentages.
4. **Fair apply and review:** the freelancer sees exactly what the company will receive before sending; the company sees a neutral evidence summary, the portfolio, and the exact CV version submitted. Five clear statuses (Applied, Viewed, Shortlisted, Rejected, Hired) with notifications at each step.
5. **A workroom after the hire:** tasks, milestones as agreed terms, private files, versioned deliverables with "approve" or "request changes", discussion and a database-written activity history.

## Differentiators

- **Honest trust signals.** PAN (freelancer) and GSTIN (company) verification are designed to run server-side through an authorised provider. Until one is contracted, the app says so; demo results are always labelled "Demo only". A format check is never called verification.
- **Privacy by design.** CV and phone are visible only to the company whose job the freelancer applied to; PAN is never stored in app tables or shown to anyone. Access is enforced by the database (Row Level Security and private storage), not by hiding buttons.
- **Explainable, not ranked.** Applicant lists are ordered by date; recommendations show their reasons and can be turned off. Nothing ranks people by age or other protected traits.
- **Hiring and delivery in one place.** The hire atomically creates the project, so the brief, files, versions and approvals stay attached to the job that started them.
- **No fake claims.** No fake reviews, urgency, applicant counts, AI, escrow or "payment protection".

## Demo

3–4 minutes, fully offline on fictional data: a company signs up, gets "Demo verified (demo only)" with a synthetic GSTIN and posts a structured job; a freelancer filters, reads why the job fits and applies; the company reviews evidence and the CV, shortlists and hires; the freelancer is notified; the workroom shows task assignment, a brief, a deliverable with changes requested and an approval. Script: [DEMO_SCRIPT.md](DEMO_SCRIPT.md).

## Roadmap

| Now (MVP) | Next | Later |
|---|---|---|
| Full hiring loop, workroom, notifications, reporting and moderation queue, guided (non-AI) helper | Contract PAN/GST providers; deploy to a Supabase project with the reviewed migrations; push/email notifications; device testing and store builds | Payments and milestone escrow with a licensed provider; server-side AI assistance with approved budget and human confirmation; reviews after completed projects; map-based "near me"; company team accounts |

## Metrics we would track

- **Liquidity:** open jobs per week; applications per job; share of jobs with at least one shortlist within 7 days.
- **Fairness and responsiveness:** median time from Applied to Viewed; share of applications that receive any status change.
- **Hiring conversion:** applications → shortlist → hire.
- **Delivery:** share of hired projects with a deliverable approved; median review rounds per deliverable; projects completed vs cancelled.
- **Trust:** share of companies and freelancers with provider verification (once live); reports per 100 jobs and moderation resolution time.
- **Retention:** freelancers who apply again within 30 days; companies who post a second job.

None of these numbers exist yet: the app has no real users.
