-- Migration 09: table grants, Row Level Security policies and safe views.
-- Source: docs/RLS_MATRIX.md sections 1, 3, 4.
--
-- Model: deny by default. `anon` receives NOTHING on app tables. `authenticated`
-- receives explicit, column-limited grants. RLS then narrows rows. State-machine
-- and privileged tables get SELECT only; their writes go through the RPCs in
-- migration 08 (or the service role in Edge Functions).
-- Policies are separate per command (no FOR ALL). `(select auth.uid())` is used
-- so Postgres evaluates it once per statement.

-- Clean slate for objects created before default privileges were tightened.
revoke all on all tables in schema public from anon, authenticated;
revoke all on all sequences in schema public from anon, authenticated;

-- ---------------------------------------------------------------------------
-- app_settings (read-only for clients; non-secret keys only)
-- ---------------------------------------------------------------------------
grant select on public.app_settings to authenticated;
create policy app_settings_select on public.app_settings for select to authenticated using (true);

-- ---------------------------------------------------------------------------
-- profiles: users edit display_name only; id/role/account_state are untouchable.
-- ---------------------------------------------------------------------------
grant select (id, role, display_name, account_state, created_at) on public.profiles to authenticated;
grant update (display_name) on public.profiles to authenticated;
create policy profiles_select on public.profiles for select to authenticated
  using (id = (select auth.uid()) or public.is_admin());
create policy profiles_update_own on public.profiles for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));

-- ---------------------------------------------------------------------------
-- consent_records (read own; written by server)
-- ---------------------------------------------------------------------------
grant select on public.consent_records to authenticated;
create policy consent_records_select_own on public.consent_records for select to authenticated
  using (user_id = (select auth.uid()));

-- ---------------------------------------------------------------------------
-- Freelancer identity
-- ---------------------------------------------------------------------------
grant select on public.freelancer_profiles to authenticated;
grant insert (freelancer_id, headline, summary, city, employment_status, experience_summary, availability_note, profile_visibility)
  on public.freelancer_profiles to authenticated;
grant update (headline, summary, city, employment_status, experience_summary, availability_note, profile_visibility)
  on public.freelancer_profiles to authenticated;
create policy freelancer_profiles_select on public.freelancer_profiles for select to authenticated
  using (freelancer_id = (select auth.uid()) or public.freelancer_visible_to_company(freelancer_id));
create policy freelancer_profiles_insert_own on public.freelancer_profiles for insert to authenticated
  with check (freelancer_id = (select auth.uid()) and public.auth_role() = 'freelancer');
create policy freelancer_profiles_update_own on public.freelancer_profiles for update to authenticated
  using (freelancer_id = (select auth.uid())) with check (freelancer_id = (select auth.uid()));

-- Phone/age/legal name: owner only. Companies get phone/email ONLY via an application snapshot.
grant select on public.freelancer_private to authenticated;
grant insert (freelancer_id, phone, age_years, legal_name, current_cv_version_id) on public.freelancer_private to authenticated;
grant update (phone, age_years, legal_name, current_cv_version_id) on public.freelancer_private to authenticated;
create policy freelancer_private_select_own on public.freelancer_private for select to authenticated
  using (freelancer_id = (select auth.uid()));
create policy freelancer_private_insert_own on public.freelancer_private for insert to authenticated
  with check (freelancer_id = (select auth.uid()) and public.auth_role() = 'freelancer');
create policy freelancer_private_update_own on public.freelancer_private for update to authenticated
  using (freelancer_id = (select auth.uid())) with check (freelancer_id = (select auth.uid()));

-- Verification: read-only state for the owner. NO insert/update/delete grants:
-- only the service role (Edge Function) can write, so users cannot self-verify.
grant select (freelancer_id, kind, state, provider, is_demo, failure_code, format_checked_at, submitted_at, verified_at, updated_at)
  on public.freelancer_verifications to authenticated;
create policy freelancer_verifications_select_own on public.freelancer_verifications for select to authenticated
  using (freelancer_id = (select auth.uid()));

-- ---------------------------------------------------------------------------
-- Company identity
-- ---------------------------------------------------------------------------
-- Public-able columns only (owner_id is not selectable by clients).
grant select (id, name, description, industry_id, website, logo_path, size_band, business_city, created_at, updated_at)
  on public.companies to authenticated;
grant insert (owner_id, name, description, industry_id, website, size_band, business_city) on public.companies to authenticated;
grant update (name, description, industry_id, website, logo_path, size_band, business_city) on public.companies to authenticated;
create policy companies_select on public.companies for select to authenticated using (true);
create policy companies_insert_own on public.companies for insert to authenticated
  with check (owner_id = (select auth.uid()) and public.auth_role() = 'company');
create policy companies_update_owner on public.companies for update to authenticated
  using (public.owns_company(id)) with check (public.owns_company(id));

-- GSTIN, phone, email, address: owner only. GSTIN is not user-updatable after
-- creation (changing it would orphan a verification); use support/Edge Function.
grant select on public.company_private to authenticated;
grant insert (company_id, gstin, phone, contact_email, address_line) on public.company_private to authenticated;
grant update (phone, contact_email, address_line) on public.company_private to authenticated;
create policy company_private_select_owner on public.company_private for select to authenticated
  using (public.owns_company(company_id));
create policy company_private_insert_owner on public.company_private for insert to authenticated
  with check (public.owns_company(company_id));
create policy company_private_update_owner on public.company_private for update to authenticated
  using (public.owns_company(company_id)) with check (public.owns_company(company_id));

grant select (company_id, kind, state, provider, is_demo, failure_code, format_checked_at, submitted_at, verified_at, updated_at)
  on public.company_verifications to authenticated;
create policy company_verifications_select_owner on public.company_verifications for select to authenticated
  using (public.owns_company(company_id));

-- ---------------------------------------------------------------------------
-- Taxonomy, skills, profile content
-- ---------------------------------------------------------------------------
grant select on public.industries, public.job_roles to authenticated;
create policy industries_select on public.industries for select to authenticated using (true);
create policy job_roles_select on public.job_roles for select to authenticated using (true);

grant select on public.skills to authenticated;
grant insert (name, industry_id, suggested_by) on public.skills to authenticated; -- status defaults to 'pending'
create policy skills_select on public.skills for select to authenticated
  using (status = 'active' or suggested_by = (select auth.uid()));
create policy skills_insert_suggestion on public.skills for insert to authenticated
  with check (suggested_by = (select auth.uid()) and public.auth_role() in ('freelancer', 'company'));

grant select, delete on public.freelancer_skills to authenticated;
grant insert (freelancer_id, skill_id, level, years) on public.freelancer_skills to authenticated;
grant update (level, years) on public.freelancer_skills to authenticated;
create policy freelancer_skills_select on public.freelancer_skills for select to authenticated
  using (freelancer_id = (select auth.uid()) or public.freelancer_visible_to_company(freelancer_id));
create policy freelancer_skills_insert_own on public.freelancer_skills for insert to authenticated
  with check (freelancer_id = (select auth.uid()) and public.auth_role() = 'freelancer');
create policy freelancer_skills_update_own on public.freelancer_skills for update to authenticated
  using (freelancer_id = (select auth.uid())) with check (freelancer_id = (select auth.uid()));
create policy freelancer_skills_delete_own on public.freelancer_skills for delete to authenticated
  using (freelancer_id = (select auth.uid()));

grant select, delete on public.freelancer_interests to authenticated;
grant insert (freelancer_id, industry_id, role_id) on public.freelancer_interests to authenticated;
create policy freelancer_interests_select_own on public.freelancer_interests for select to authenticated
  using (freelancer_id = (select auth.uid()));
create policy freelancer_interests_insert_own on public.freelancer_interests for insert to authenticated
  with check (freelancer_id = (select auth.uid()) and public.auth_role() = 'freelancer');
create policy freelancer_interests_delete_own on public.freelancer_interests for delete to authenticated
  using (freelancer_id = (select auth.uid()));

grant select, delete on public.experience_entries to authenticated;
grant insert (freelancer_id, title, organisation_label, start_date, end_date, is_current, description, responsibilities,
              outcomes, visibility, sort_order, archived_at) on public.experience_entries to authenticated;
grant update (title, organisation_label, start_date, end_date, is_current, description, responsibilities,
              outcomes, visibility, sort_order, archived_at) on public.experience_entries to authenticated;
create policy experience_entries_select on public.experience_entries for select to authenticated
  using (freelancer_id = (select auth.uid())
         or (visibility in ('logged_in', 'public') and public.freelancer_visible_to_company(freelancer_id)));
create policy experience_entries_insert_own on public.experience_entries for insert to authenticated
  with check (freelancer_id = (select auth.uid()) and public.auth_role() = 'freelancer');
create policy experience_entries_update_own on public.experience_entries for update to authenticated
  using (freelancer_id = (select auth.uid())) with check (freelancer_id = (select auth.uid()));
create policy experience_entries_delete_own on public.experience_entries for delete to authenticated
  using (freelancer_id = (select auth.uid()));

-- CVs: owner, or the company that received this exact CV in an application to one of its jobs.
grant select on public.cv_versions to authenticated;
grant insert (freelancer_id, storage_path, mime_type, size_bytes, original_name) on public.cv_versions to authenticated;
grant update (hidden_at) on public.cv_versions to authenticated;
create policy cv_versions_select on public.cv_versions for select to authenticated
  using (freelancer_id = (select auth.uid()) or public.company_can_read_cv_path(storage_path));
create policy cv_versions_insert_own on public.cv_versions for insert to authenticated
  with check (freelancer_id = (select auth.uid()) and public.auth_role() = 'freelancer');
create policy cv_versions_update_own on public.cv_versions for update to authenticated
  using (freelancer_id = (select auth.uid())) with check (freelancer_id = (select auth.uid()));

grant select, delete on public.portfolio_items to authenticated;
grant insert (freelancer_id, title, summary, problem_brief, contribution_role, deliverables_text, tools, period_start,
              period_end, outcome, public_url, visibility, archived_at, sort_order) on public.portfolio_items to authenticated;
grant update (title, summary, problem_brief, contribution_role, deliverables_text, tools, period_start,
              period_end, outcome, public_url, visibility, archived_at, sort_order) on public.portfolio_items to authenticated;
create policy portfolio_items_select on public.portfolio_items for select to authenticated
  using (freelancer_id = (select auth.uid())
         or (visibility in ('logged_in', 'public') and public.freelancer_visible_to_company(freelancer_id)));
create policy portfolio_items_insert_own on public.portfolio_items for insert to authenticated
  with check (freelancer_id = (select auth.uid()) and public.auth_role() = 'freelancer');
create policy portfolio_items_update_own on public.portfolio_items for update to authenticated
  using (freelancer_id = (select auth.uid())) with check (freelancer_id = (select auth.uid()));
create policy portfolio_items_delete_own on public.portfolio_items for delete to authenticated
  using (freelancer_id = (select auth.uid()));

grant select, insert, delete on public.portfolio_item_skills to authenticated;
create policy portfolio_item_skills_select on public.portfolio_item_skills for select to authenticated
  using (exists (select 1 from public.portfolio_items i where i.id = item_id)); -- inherits item visibility
create policy portfolio_item_skills_insert_own on public.portfolio_item_skills for insert to authenticated
  with check (exists (select 1 from public.portfolio_items i where i.id = item_id and i.freelancer_id = (select auth.uid())));
create policy portfolio_item_skills_delete_own on public.portfolio_item_skills for delete to authenticated
  using (exists (select 1 from public.portfolio_items i where i.id = item_id and i.freelancer_id = (select auth.uid())));

grant select, delete on public.portfolio_media to authenticated;
grant insert (item_id, freelancer_id, storage_path, mime_type, size_bytes, kind) on public.portfolio_media to authenticated;
create policy portfolio_media_select on public.portfolio_media for select to authenticated
  using (exists (select 1 from public.portfolio_items i where i.id = item_id));
create policy portfolio_media_insert_own on public.portfolio_media for insert to authenticated
  with check (freelancer_id = (select auth.uid())
              and exists (select 1 from public.portfolio_items i where i.id = item_id and i.freelancer_id = (select auth.uid())));
create policy portfolio_media_delete_own on public.portfolio_media for delete to authenticated
  using (freelancer_id = (select auth.uid()));

-- ---------------------------------------------------------------------------
-- Jobs
-- state / hires_count / published_at / closed_at / filled_at / company_id are
-- not in any client grant: publish/close/hire go through RPCs.
-- ---------------------------------------------------------------------------
grant select, delete on public.jobs to authenticated;
grant insert (company_id, title, description, deliverables, acceptance_criteria, industry_id, role_id, experience_level,
              job_type, pay_type, pay_structure, pay_min_paise, pay_max_paise, city, is_remote, deadline_at, start_date,
              duration_text, working_hours_text, tools, revision_policy, openings, client_request_id)
  on public.jobs to authenticated;
grant update (title, description, deliverables, acceptance_criteria, industry_id, role_id, experience_level, job_type,
              pay_type, pay_structure, pay_min_paise, pay_max_paise, city, is_remote, deadline_at, start_date,
              duration_text, working_hours_text, tools, revision_policy, openings)
  on public.jobs to authenticated;
create policy jobs_select on public.jobs for select to authenticated
  using (
    public.owns_company(company_id)
    or (public.auth_role() = 'freelancer' and (
          (state = 'open' and deadline_at > now())
          or exists (select 1 from public.applications a where a.job_id = jobs.id))));
create policy jobs_insert_owner on public.jobs for insert to authenticated
  with check (public.owns_company(company_id));
create policy jobs_update_owner on public.jobs for update to authenticated
  using (public.owns_company(company_id) and state <> 'filled') with check (public.owns_company(company_id));
create policy jobs_delete_owner_draft on public.jobs for delete to authenticated
  using (public.owns_company(company_id) and state = 'draft');

grant select, insert, update, delete on public.job_skills to authenticated;
create policy job_skills_select on public.job_skills for select to authenticated
  using (exists (select 1 from public.jobs j where j.id = job_id)); -- inherits job visibility
create policy job_skills_insert_owner on public.job_skills for insert to authenticated
  with check (public.job_is_draft_owned(job_id));
create policy job_skills_update_owner on public.job_skills for update to authenticated
  using (public.job_is_draft_owned(job_id)) with check (public.job_is_draft_owned(job_id));
create policy job_skills_delete_owner on public.job_skills for delete to authenticated
  using (public.job_is_draft_owned(job_id));

-- ---------------------------------------------------------------------------
-- Applications: SELECT only. apply / view / shortlist / reject / hire are RPCs.
-- ---------------------------------------------------------------------------
grant select on public.applications to authenticated;
create policy applications_select on public.applications for select to authenticated
  using (freelancer_id = (select auth.uid()) or public.owns_job(job_id));

grant select on public.application_snapshots to authenticated;
create policy application_snapshots_select on public.application_snapshots for select to authenticated
  using (public.can_read_application(application_id));

grant select on public.application_status_history to authenticated;
create policy application_status_history_select on public.application_status_history for select to authenticated
  using (public.can_read_application(application_id));

-- Private employer notes: the owning company only; never the applicant.
grant select, delete on public.employer_private_notes to authenticated;
grant insert (application_id, company_id, author_id, body) on public.employer_private_notes to authenticated;
grant update (body) on public.employer_private_notes to authenticated;
create policy employer_private_notes_select on public.employer_private_notes for select to authenticated
  using (public.owns_company(company_id));
create policy employer_private_notes_insert on public.employer_private_notes for insert to authenticated
  with check (public.owns_company(company_id) and author_id = (select auth.uid())
              and company_id = public.application_company_id(application_id));
create policy employer_private_notes_update on public.employer_private_notes for update to authenticated
  using (public.owns_company(company_id)) with check (public.owns_company(company_id));
create policy employer_private_notes_delete on public.employer_private_notes for delete to authenticated
  using (public.owns_company(company_id));

-- ---------------------------------------------------------------------------
-- Projects and workroom
-- ---------------------------------------------------------------------------
grant select on public.projects to authenticated; -- created by hire_applicant, state via set_project_state
create policy projects_select on public.projects for select to authenticated
  using ((freelancer_id = (select auth.uid()) and public.auth_role() = 'freelancer') or public.owns_company(company_id));

grant select, delete on public.project_milestones to authenticated;
grant insert (project_id, title, expected_output, due_date, amount_paise, terms_note, sort_order, created_by)
  on public.project_milestones to authenticated;
grant update (title, expected_output, due_date, status, amount_paise, terms_note, sort_order)
  on public.project_milestones to authenticated;
create policy project_milestones_select on public.project_milestones for select to authenticated
  using (public.is_project_participant(project_id));
create policy project_milestones_insert on public.project_milestones for insert to authenticated
  with check (public.is_project_company(project_id) and created_by = (select auth.uid()));
create policy project_milestones_update on public.project_milestones for update to authenticated
  using (public.is_project_participant(project_id)) with check (public.is_project_participant(project_id));
create policy project_milestones_delete on public.project_milestones for delete to authenticated
  using (public.is_project_company(project_id));

grant select, delete on public.project_tasks to authenticated;
grant insert (project_id, title, description, assignee_id, due_date, priority, milestone_id, created_by)
  on public.project_tasks to authenticated;
grant update (title, description, assignee_id, due_date, priority, status, milestone_id) on public.project_tasks to authenticated;
create policy project_tasks_select on public.project_tasks for select to authenticated
  using (public.is_project_participant(project_id));
create policy project_tasks_insert on public.project_tasks for insert to authenticated
  with check (public.is_project_company(project_id) and created_by = (select auth.uid()));
create policy project_tasks_update on public.project_tasks for update to authenticated
  using (public.is_project_participant(project_id)) with check (public.is_project_participant(project_id));
create policy project_tasks_delete on public.project_tasks for delete to authenticated
  using (public.is_project_company(project_id));

-- Files: the metadata row must be inserted BEFORE the upload; storage policies require it.
grant select on public.project_files to authenticated;
grant insert (project_id, uploader_id, storage_bucket, storage_path, original_name, mime_type, size_bytes, task_id,
              milestone_id, version_label) on public.project_files to authenticated;
grant update (deleted_at) on public.project_files to authenticated;
create policy project_files_select on public.project_files for select to authenticated
  using (deleted_at is null and public.is_project_participant(project_id));
create policy project_files_insert on public.project_files for insert to authenticated
  with check (public.is_project_participant(project_id) and uploader_id = (select auth.uid()));
create policy project_files_update_own on public.project_files for update to authenticated
  using (uploader_id = (select auth.uid()) and public.is_project_participant(project_id))
  with check (uploader_id = (select auth.uid()) and public.is_project_participant(project_id));

grant select on public.deliverables to authenticated;
grant insert (project_id, task_id, milestone_id, title, description, acceptance_criteria, due_date, created_by)
  on public.deliverables to authenticated;
grant update (title, description, acceptance_criteria, due_date, task_id, milestone_id) on public.deliverables to authenticated;
create policy deliverables_select on public.deliverables for select to authenticated
  using (public.is_project_participant(project_id));
create policy deliverables_insert on public.deliverables for insert to authenticated
  with check (public.is_project_company(project_id) and created_by = (select auth.uid()));
create policy deliverables_update on public.deliverables for update to authenticated
  using (public.is_project_company(project_id)) with check (public.is_project_company(project_id));

-- Versions and reviews: SELECT only (submit_deliverable / review_deliverable write them).
grant select on public.deliverable_versions to authenticated;
create policy deliverable_versions_select on public.deliverable_versions for select to authenticated
  using (exists (select 1 from public.deliverables d where d.id = deliverable_id));
grant select on public.deliverable_reviews to authenticated;
create policy deliverable_reviews_select on public.deliverable_reviews for select to authenticated
  using (exists (select 1 from public.deliverable_versions v where v.id = version_id));

grant select on public.project_messages to authenticated;
grant insert (project_id, author_id, body, task_id, deliverable_id) on public.project_messages to authenticated;
grant update (body, deleted_at) on public.project_messages to authenticated;
create policy project_messages_select on public.project_messages for select to authenticated
  using (deleted_at is null and public.is_project_participant(project_id));
create policy project_messages_insert on public.project_messages for insert to authenticated
  with check (public.is_project_participant(project_id) and author_id = (select auth.uid()));
create policy project_messages_update_own on public.project_messages for update to authenticated
  using (author_id = (select auth.uid()) and public.is_project_participant(project_id))
  with check (author_id = (select auth.uid()) and public.is_project_participant(project_id));

-- Activity: read-only for participants; written by definer triggers/RPCs only.
grant select on public.project_activity to authenticated;
create policy project_activity_select on public.project_activity for select to authenticated
  using (public.is_project_participant(project_id));

-- ---------------------------------------------------------------------------
-- Notifications, preferences, audit
-- ---------------------------------------------------------------------------
grant select on public.notifications to authenticated;
grant update (read_at) on public.notifications to authenticated;
create policy notifications_select_own on public.notifications for select to authenticated
  using (recipient_id = (select auth.uid()));
create policy notifications_mark_read_own on public.notifications for update to authenticated
  using (recipient_id = (select auth.uid())) with check (recipient_id = (select auth.uid()));

grant select, insert, update on public.user_preferences to authenticated;
create policy user_preferences_select_own on public.user_preferences for select to authenticated
  using (user_id = (select auth.uid()));
create policy user_preferences_insert_own on public.user_preferences for insert to authenticated
  with check (user_id = (select auth.uid()));
create policy user_preferences_update_own on public.user_preferences for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

grant select on public.audit_events to authenticated;
create policy audit_events_select_admin on public.audit_events for select to authenticated
  using (public.is_admin());

-- ---------------------------------------------------------------------------
-- Views. security_invoker = true: base-table RLS still applies to the caller,
-- and only safe columns are exposed (no GSTIN / phone / email / address).
-- ---------------------------------------------------------------------------
create view public.company_public with (security_invoker = true) as
  select c.id, c.name, c.description, c.industry_id, c.website, c.logo_path, c.size_band, c.business_city,
         public.company_badge(c.id) as verification_badge
  from public.companies c;
grant select on public.company_public to authenticated;

create view public.job_feed with (security_invoker = true) as
  select j.id, j.company_id, c.name as company_name, public.company_badge(j.company_id) as company_badge,
         j.title, j.description, j.industry_id, j.role_id, j.experience_level, j.job_type, j.pay_type,
         j.pay_structure, j.pay_min_paise, j.pay_max_paise, j.currency, j.city, j.is_remote,
         j.deadline_at, j.published_at, j.search
  from public.jobs j
  join public.companies c on c.id = j.company_id
  where j.state = 'open' and j.deadline_at > now();
grant select on public.job_feed to authenticated;
