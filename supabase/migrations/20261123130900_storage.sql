-- Migration 10: Storage buckets and policies.
-- Source: docs/RLS_MATRIX.md section 5.
--
-- Private buckets for CVs, portfolio media, project files and deliverables.
-- The ONLY public bucket is `company-logos` (an intentionally public asset,
-- image types only, 1 MB). There is no public portfolio bucket.
-- Policies never trust a client-supplied path alone: uploads require a
-- pre-registered metadata row (cv_versions / portfolio_media / project_files)
-- whose path equals the object name; reads join back to the application or
-- project relationship. There are NO update or delete policies for clients
-- (no overwrite, no deletion); orphan cleanup is a server job.
-- Limits are product limits well under the Supabase Free-plan global cap.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
  ('cvs', 'cvs', false, 5242880,
     array['application/pdf', 'application/msword',
           'application/vnd.openxmlformats-officedocument.wordprocessingml.document']),
  ('portfolio-private', 'portfolio-private', false, 10485760,
     array['image/png', 'image/jpeg', 'image/webp', 'application/pdf']),
  ('company-logos', 'company-logos', true, 1048576,
     array['image/png', 'image/jpeg', 'image/webp']),
  ('project-files', 'project-files', false, 26214400,
     array['application/pdf', 'image/png', 'image/jpeg', 'image/webp', 'text/plain', 'application/msword',
           'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
           'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
           'application/vnd.openxmlformats-officedocument.presentationml.presentation']),
  ('deliverables', 'deliverables', false, 26214400,
     array['application/pdf', 'image/png', 'image/jpeg', 'image/webp', 'text/plain', 'application/msword',
           'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
           'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
           'application/vnd.openxmlformats-officedocument.presentationml.presentation'])
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

-- cvs --------------------------------------------------------------------------
create policy cvs_select on storage.objects for select to authenticated
  using (bucket_id = 'cvs'
         and ((storage.foldername(name))[1] = (select auth.uid())::text
              or public.company_can_read_cv_path(name)));
create policy cvs_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'cvs'
              and (storage.foldername(name))[1] = (select auth.uid())::text
              and public.registered_cv_path(name));

-- portfolio-private --------------------------------------------------------------
create policy portfolio_private_select on storage.objects for select to authenticated
  using (bucket_id = 'portfolio-private'
         and ((storage.foldername(name))[1] = (select auth.uid())::text
              or public.company_can_read_portfolio_path(name)));
create policy portfolio_private_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'portfolio-private'
              and (storage.foldername(name))[1] = (select auth.uid())::text
              and public.registered_portfolio_path(name));

-- company-logos (public read via public URL; writes restricted to the owner) -----
create policy company_logos_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'company-logos'
              and public.owns_company(public.try_uuid((storage.foldername(name))[1])));
create policy company_logos_update on storage.objects for update to authenticated
  using (bucket_id = 'company-logos'
         and public.owns_company(public.try_uuid((storage.foldername(name))[1])))
  with check (bucket_id = 'company-logos'
              and public.owns_company(public.try_uuid((storage.foldername(name))[1])));
create policy company_logos_delete on storage.objects for delete to authenticated
  using (bucket_id = 'company-logos'
         and public.owns_company(public.try_uuid((storage.foldername(name))[1])));

-- project-files / deliverables ----------------------------------------------------
create policy project_files_select on storage.objects for select to authenticated
  using (bucket_id = 'project-files' and public.can_read_project_file_path('project-files', name));
create policy project_files_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'project-files' and public.registered_project_file_path('project-files', name));

create policy deliverables_select on storage.objects for select to authenticated
  using (bucket_id = 'deliverables' and public.can_read_project_file_path('deliverables', name));
create policy deliverables_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'deliverables' and public.registered_project_file_path('deliverables', name));
