-- LOCAL DEVELOPMENT / DEMO SEED ONLY. Runs on `supabase db reset` / first `supabase start`.
-- NEVER run this against a shared or hosted project (see docs/RELEASE_CHECKLIST.md and docs/SECURITY_TESTS.md).
--
-- The same fictional demo dataset as `npm run demo:seed` (local mock backend), see docs/DEMO_SCRIPT.md.
-- Everything here is FICTIONAL and labelled "(Demo)" / "(demo)":
--   * phone numbers are obviously fake (+9100000001xx), GSTINs use the invalid state code 99, e-mails use the
--     reserved example.test domain;
--   * verification states are DEMO ONLY (state = demo_verified, is_demo = true): never shown as verified;
--   * no real PAN/GSTIN, CVs, reviews, ratings, payments or people are used;
--   * CV rows are metadata only: no file exists in Storage for these synthetic CVs on a local stack (the mock
--     backend serves a synthetic PDF);
--   * no password is set here, so the users cannot sign in on a local Supabase stack until you set one in the local
--     Studio (Authentication > Users). The demo password used by the mock backend is in docs/RELEASE_CHECKLIST.md.
-- It also switches the LOCAL database to the development environment so demo verification can unlock publishing.
-- The migrations default to production.

update public.app_settings set value = '"development"' where key = 'environment';
update public.app_settings set value = 'true' where key = 'allow_demo_verification';
insert into public.app_settings (key, value) values
  ('min_freelancer_age', '18'),   -- local convenience only; decision D-01 is still open
  ('local_seed', 'true')          -- marker used by the structural tests
on conflict (key) do update set value = excluded.value;

-- Users (profiles are created by the signup trigger from the account type) ----------------------------------
insert into auth.users (id, email, raw_user_meta_data) values
  ('d0000000-0000-4000-8000-000000000001', 'asha.demo@example.test',      '{"account_type":"freelancer","display_name":"Asha Rao (Demo)"}'),
  ('d0000000-0000-4000-8000-000000000002', 'ravi.demo@example.test',      '{"account_type":"freelancer","display_name":"Ravi Kumar (Demo)"}'),
  ('d0000000-0000-4000-8000-000000000003', 'neha.demo@example.test',      '{"account_type":"freelancer","display_name":"Neha Shah (Demo applicant)"}'),
  ('d0000000-0000-4000-8000-000000000004', 'arjun.demo@example.test',     '{"account_type":"freelancer","display_name":"Arjun Menon (Demo applicant)"}'),
  ('d0000000-0000-4000-8000-000000000005', 'kavya.demo@example.test',     '{"account_type":"freelancer","display_name":"Kavya Reddy (Demo applicant)"}'),
  ('d0000000-0000-4000-8000-0000000000a1', 'northwind.demo@example.test', '{"account_type":"company","display_name":"Priya (Northwind demo owner)"}'),
  ('d0000000-0000-4000-8000-0000000000a2', 'contoso.demo@example.test',   '{"account_type":"company","display_name":"Karan (Contoso demo owner)"}'),
  ('d0000000-0000-4000-8000-0000000000ad', 'mod.demo@example.test',       '{"account_type":"freelancer","display_name":"Moderator (Demo)"}')
on conflict (id) do nothing;
update public.profiles set role = 'admin' where id = 'd0000000-0000-4000-8000-0000000000ad';

-- Freelancers (profile visibility stays application_only) ---------------------------------------------------
insert into public.freelancer_profiles (freelancer_id, headline, summary, city, employment_status, experience_summary, availability_note) values
  ('d0000000-0000-4000-8000-000000000001', 'UI designer and content writer (fictional demo profile)', 'Final-year design student who builds clean, accessible app screens and writes clear product copy. Everything on this profile is fictional demo data.', 'Pune', 'student', 'About 1.5 years of internships and small freelance projects (fictional).', 'Weekdays after 4 pm and weekends (demo)'),
  ('d0000000-0000-4000-8000-000000000002', 'Frontend developer (fictional demo profile)', 'React developer for dashboards and marketing sites. Fictional demo data.', 'Bengaluru', 'freelancing', null, null),
  ('d0000000-0000-4000-8000-000000000003', 'Visual designer (fictional)', 'Fictional demo applicant.', 'Ahmedabad', 'employed', null, null),
  ('d0000000-0000-4000-8000-000000000004', 'Design student (fictional)', 'Fictional demo applicant.', 'Kochi', 'student', null, null),
  ('d0000000-0000-4000-8000-000000000005', 'Product designer (fictional)', 'Fictional demo applicant.', 'Hyderabad', 'freelancing', null, null)
on conflict (freelancer_id) do nothing;
insert into public.freelancer_private (freelancer_id, phone, age_years) values
  ('d0000000-0000-4000-8000-000000000001', '+910000000101', 22),
  ('d0000000-0000-4000-8000-000000000002', '+910000000102', 27),
  ('d0000000-0000-4000-8000-000000000003', '+910000000103', 24),
  ('d0000000-0000-4000-8000-000000000004', '+910000000104', 21),
  ('d0000000-0000-4000-8000-000000000005', '+910000000105', 26)
on conflict (freelancer_id) do nothing;
-- CV rows are metadata only (see the header).
insert into public.cv_versions (id, freelancer_id, storage_path, mime_type, size_bytes, original_name)
select ('d2000000-0000-4000-8000-00000000000' || n)::uuid, ('d0000000-0000-4000-8000-00000000000' || n)::uuid,
       'd0000000-0000-4000-8000-00000000000' || n || '/demo-cv.pdf', 'application/pdf', 1000, slug || '-synthetic-cv.pdf'
from (values (1, 'asha-rao'), (2, 'ravi-kumar'), (3, 'neha-shah'), (4, 'arjun-menon'), (5, 'kavya-reddy')) as c(n, slug)
on conflict (id) do nothing;
update public.freelancer_private set current_cv_version_id = ('d2000000-0000-4000-8000-' || right(freelancer_id::text, 12))::uuid
 where freelancer_id between 'd0000000-0000-4000-8000-000000000001' and 'd0000000-0000-4000-8000-000000000005';
update public.freelancer_verifications set state = 'demo_verified', is_demo = true, provider = 'demo-sandbox'
 where freelancer_id between 'd0000000-0000-4000-8000-000000000001' and 'd0000000-0000-4000-8000-000000000005';

insert into public.freelancer_skills (freelancer_id, skill_id, level, years)
select f.id::uuid, s.id, f.lvl::public.skill_level, f.yrs
from (values
  ('d0000000-0000-4000-8000-000000000001', 'Figma', 'advanced', 2), ('d0000000-0000-4000-8000-000000000001', 'UI design', 'intermediate', 1),
  ('d0000000-0000-4000-8000-000000000001', 'Content writing', 'intermediate', 1), ('d0000000-0000-4000-8000-000000000001', 'Communication', 'intermediate', 1),
  ('d0000000-0000-4000-8000-000000000002', 'React', 'advanced', 3), ('d0000000-0000-4000-8000-000000000002', 'TypeScript', 'intermediate', 2),
  ('d0000000-0000-4000-8000-000000000002', 'JavaScript', 'advanced', 3),
  ('d0000000-0000-4000-8000-000000000003', 'UI design', 'intermediate', 2),
  ('d0000000-0000-4000-8000-000000000004', 'Figma', 'beginner', 1),
  ('d0000000-0000-4000-8000-000000000005', 'Figma', 'intermediate', 2), ('d0000000-0000-4000-8000-000000000005', 'UI design', 'intermediate', 2)
) as f(id, skill, lvl, yrs)
join public.skills s on s.name = f.skill
on conflict do nothing;
insert into public.freelancer_interests (freelancer_id, industry_id)
select f.id::uuid, i.id
from (values ('d0000000-0000-4000-8000-000000000001', 'design'), ('d0000000-0000-4000-8000-000000000001', 'marketing'),
             ('d0000000-0000-4000-8000-000000000002', 'it'), ('d0000000-0000-4000-8000-000000000003', 'design'),
             ('d0000000-0000-4000-8000-000000000004', 'design'), ('d0000000-0000-4000-8000-000000000005', 'design')) as f(id, ind)
join public.industries i on i.slug = f.ind
on conflict do nothing;
insert into public.experience_entries (freelancer_id, title, organisation_label, start_date, end_date, is_current, description) values
  ('d0000000-0000-4000-8000-000000000001', 'Design intern', 'Fictional Studio Pvt Ltd (demo)', date '2025-06-01', date '2025-11-30', false, 'Designed onboarding screens and a small design system for a fictional fintech app.'),
  ('d0000000-0000-4000-8000-000000000001', 'Freelance designer', 'Self-employed (demo)', date '2025-12-01', null, true, 'Logos, social posts and landing pages for fictional small businesses.'),
  ('d0000000-0000-4000-8000-000000000002', 'Frontend developer', 'Fictional Web Co (demo)', date '2023-04-01', date '2025-12-31', false, 'Built React dashboards for fictional clients.');
insert into public.portfolio_items (id, freelancer_id, title, summary, contribution_role, problem_brief, deliverables_text, tools, visibility) values
  ('d5000000-0000-4000-8000-000000000001', 'd0000000-0000-4000-8000-000000000001', 'Onboarding flow for a savings app (demo case study)', 'Five onboarding screens with large type and plain-language copy for first-time users.', 'Sole designer: research notes, wireframes and final screens', 'First-time users dropped off before creating an account.', 'Figma file with five screens and a click-through prototype', array['Figma'], 'application_only'),
  ('d5000000-0000-4000-8000-000000000002', 'd0000000-0000-4000-8000-000000000001', 'Menu and social posts for a neighbourhood café (demo case study)', 'A printable menu and six Instagram posts in a consistent style.', 'Designer and copywriter', null, 'Print-ready menu PDF and six post images', array['Figma', 'Canva'], 'application_only'),
  ('d5000000-0000-4000-8000-000000000003', 'd0000000-0000-4000-8000-000000000002', 'Admin dashboard rebuild (demo case study)', 'Rebuilt a slow admin dashboard in React.', 'Frontend developer', null, null, array['React', 'TypeScript'], 'application_only'),
  ('d5000000-0000-4000-8000-000000000004', 'd0000000-0000-4000-8000-000000000005', 'Sign-up screens for a fitness app (demo case study)', 'Four mobile sign-up screens with clear progress and plain-language errors.', 'Sole designer: wireframes and final Figma screens', null, 'Figma file with four screens and a prototype', array['Figma'], 'application_only')
on conflict (id) do nothing;
insert into public.portfolio_item_skills (item_id, skill_id)
select p.id::uuid, s.id from (values
  ('d5000000-0000-4000-8000-000000000001', 'Figma'), ('d5000000-0000-4000-8000-000000000001', 'UI design'),
  ('d5000000-0000-4000-8000-000000000002', 'Content writing'), ('d5000000-0000-4000-8000-000000000002', 'UI design'),
  ('d5000000-0000-4000-8000-000000000003', 'React'),
  ('d5000000-0000-4000-8000-000000000004', 'Figma'), ('d5000000-0000-4000-8000-000000000004', 'UI design')) as p(id, skill)
join public.skills s on s.name = p.skill
on conflict do nothing;

-- Companies ------------------------------------------------------------------------------------------------
insert into public.companies (id, owner_id, name, description, business_city) values
  ('d3000000-0000-4000-8000-00000000000a', 'd0000000-0000-4000-8000-0000000000a1', 'Northwind Demo Studio', 'A fictional design and marketing studio used for the hackathon demo. Its verification is "Demo verified (demo only)", not a real GST check.', 'Pune'),
  ('d3000000-0000-4000-8000-00000000000b', 'd0000000-0000-4000-8000-0000000000a2', 'Contoso Demo Labs (unverified)', 'A fictional company with no verification. It cannot publish jobs.', 'Hyderabad')
on conflict (id) do nothing;
insert into public.company_private (company_id, gstin, phone, contact_email, address_line) values
  ('d3000000-0000-4000-8000-00000000000a', '99DEMOX0011D1ZF', '+910000000111', 'northwind.demo@example.test', '1 Demo Street, Pune (fictional)'),
  ('d3000000-0000-4000-8000-00000000000b', '99DEMOY0012D1ZD', '+910000000112', 'contoso.demo@example.test', '2 Demo Street, Hyderabad (fictional)')
on conflict (company_id) do nothing;
update public.company_verifications set state = 'demo_verified', is_demo = true, provider = 'demo-sandbox'
 where company_id = 'd3000000-0000-4000-8000-00000000000a';

-- Jobs across six industries, pay types, job types, locations and deadlines ----------------------------------
insert into public.jobs (id, company_id, title, description, deliverables, industry_id, role_id, experience_level, job_type,
                         pay_type, pay_structure, pay_min_paise, pay_max_paise, city, is_remote, deadline_at, state, published_at)
select j.id, 'd3000000-0000-4000-8000-00000000000a', j.title, j.descr, j.deliv, i.id, r.id, j.exp::public.experience_level, j.jt::public.job_type,
       j.pt::public.pay_type, j.ps::public.pay_structure, j.pmin, j.pmax, j.city, j.remote, now() + (j.days || ' days')::interval, 'open', now()
from (values
  ('d4000000-0000-4000-8000-000000000001'::uuid, 'Mobile app onboarding screens (demo)', 'We are redesigning the first five screens of a savings app for first-time users in small towns. You will design clear, accessible onboarding screens in Figma. Fictional demo content.', 'Five onboarding screens in Figma, a clickable prototype and a short note on the choices made.', 'design', 'ui_ux_designer', 'fresher', 'one_time_project', 'per_project', 'range', 2500000, 4000000, null, true, 14),
  ('d4000000-0000-4000-8000-000000000002'::uuid, 'Brand refresh for a neighbourhood bakery (demo)', 'A fictional family bakery wants a simple refreshed logo, a menu board and two social posts.', 'Logo files (SVG and PNG), a menu board PDF and two social post images.', 'design', 'graphic_designer', 'fresher', 'one_time_project', 'per_project', 'fixed', 1800000, null, 'Pune', false, 9),
  ('d4000000-0000-4000-8000-000000000003'::uuid, 'React dashboard bug fixes (demo)', 'Fix layout and data-loading bugs in a fictional internal React dashboard.', 'Pull requests with fixes and a short change log.', 'it', 'web_developer', 'years_1_3', 'part_time', 'per_hour', 'range', 60000, 90000, 'Bengaluru', false, 20),
  ('d4000000-0000-4000-8000-000000000004'::uuid, 'Instagram content for a local café (demo)', 'Write captions and plan 12 posts a month for a fictional café.', 'A monthly content calendar and 12 captions.', 'marketing', 'social_media_manager', 'fresher', 'part_time', 'per_month', 'range', 1200000, 1800000, null, true, 18),
  ('d4000000-0000-4000-8000-000000000005'::uuid, 'Monthly bookkeeping for a small shop (demo)', 'Keep the books for a fictional stationery shop each month.', 'Monthly ledger and summary report.', 'finance', 'bookkeeper', 'years_1_3', 'part_time', 'per_month', 'fixed', 1500000, null, 'Pune', false, 25),
  ('d4000000-0000-4000-8000-000000000006'::uuid, 'Floor-plan drafting in AutoCAD (demo)', 'Draft floor plans for a fictional two-storey house from hand sketches.', 'DWG and PDF floor plans for two floors.', 'construction', 'cad_drafter', 'years_3_plus', 'one_time_project', 'per_project', 'range', 2000000, 3000000, 'Mumbai', false, 11),
  ('d4000000-0000-4000-8000-000000000007'::uuid, 'Weekend maths tutor for Class 8 (demo)', 'Teach maths to a fictional Class 8 student on weekends.', 'Two sessions a week and a short monthly progress note.', 'education', 'tutor', 'fresher', 'part_time', 'per_hour', 'fixed', 40000, null, 'Chennai', false, 30)
) as j(id, title, descr, deliv, ind, role, exp, jt, pt, ps, pmin, pmax, city, remote, days)
join public.industries i on i.slug = j.ind
join public.job_roles r on r.industry_id = i.id and r.slug = j.role
on conflict (id) do nothing;
insert into public.job_skills (job_id, skill_id, requirement)
select j.id::uuid, s.id, j.req::public.requirement_level from (values
  ('d4000000-0000-4000-8000-000000000001', 'Figma', 'required'), ('d4000000-0000-4000-8000-000000000001', 'UI design', 'required'), ('d4000000-0000-4000-8000-000000000001', 'Content writing', 'preferred'),
  ('d4000000-0000-4000-8000-000000000002', 'Figma', 'required'), ('d4000000-0000-4000-8000-000000000002', 'Content writing', 'preferred'),
  ('d4000000-0000-4000-8000-000000000003', 'React', 'required'), ('d4000000-0000-4000-8000-000000000003', 'TypeScript', 'required'),
  ('d4000000-0000-4000-8000-000000000004', 'Content writing', 'required'), ('d4000000-0000-4000-8000-000000000004', 'SEO', 'preferred'),
  ('d4000000-0000-4000-8000-000000000005', 'Bookkeeping', 'required'),
  ('d4000000-0000-4000-8000-000000000006', 'AutoCAD', 'required'),
  ('d4000000-0000-4000-8000-000000000007', 'Teaching', 'required'), ('d4000000-0000-4000-8000-000000000007', 'Communication', 'preferred')
) as j(id, skill, req)
join public.skills s on s.name = j.skill
on conflict do nothing;

-- A draft by the unverified company (publishing it would be refused) ------------------------------------------
insert into public.jobs (id, company_id, title) values
  ('d4000000-0000-4000-8000-0000000000d1', 'd3000000-0000-4000-8000-00000000000b', 'Draft by an unverified company (demo)')
on conflict (id) do nothing;

-- Applications through the real RPCs (each RPC reads the caller from auth.uid(), so the identity is set per step) ---
-- Job 1 shows every pre-hire status: Kavya applied, Arjun viewed, Ravi shortlisted, Neha rejected.
select set_config('request.jwt.claim.sub', 'd0000000-0000-4000-8000-000000000005', false);
select public.apply_to_job('d4000000-0000-4000-8000-000000000001', 'I have designed onboarding for two student projects (demo).');
select set_config('request.jwt.claim.sub', 'd0000000-0000-4000-8000-000000000004', false);
select public.apply_to_job('d4000000-0000-4000-8000-000000000001');
select set_config('request.jwt.claim.sub', 'd0000000-0000-4000-8000-000000000002', false);
select public.apply_to_job('d4000000-0000-4000-8000-000000000001', 'Developer who also designs; happy to share Figma work (demo).');
select public.apply_to_job('d4000000-0000-4000-8000-000000000003', 'React and TypeScript daily (demo).');
select set_config('request.jwt.claim.sub', 'd0000000-0000-4000-8000-000000000003', false);
select public.apply_to_job('d4000000-0000-4000-8000-000000000001');
select set_config('request.jwt.claim.sub', 'd0000000-0000-4000-8000-000000000001', false);
select public.apply_to_job('d4000000-0000-4000-8000-000000000002', 'I love small-business branding; see my café case study (demo).');

select set_config('request.jwt.claim.sub', 'd0000000-0000-4000-8000-0000000000a1', false);
select public.open_application(a.id) from public.applications a
 where a.job_id = 'd4000000-0000-4000-8000-000000000001' and a.freelancer_id <> 'd0000000-0000-4000-8000-000000000005';
select public.update_application_status(a.id, 'shortlisted') from public.applications a
 where a.job_id = 'd4000000-0000-4000-8000-000000000001' and a.freelancer_id = 'd0000000-0000-4000-8000-000000000002';
select public.update_application_status(a.id, 'rejected', 'We chose candidates with more mobile app work for this role (demo).') from public.applications a
 where a.job_id = 'd4000000-0000-4000-8000-000000000001' and a.freelancer_id = 'd0000000-0000-4000-8000-000000000003';

-- One hired application with an active workroom (Asha on the bakery job).
select public.open_application(a.id) from public.applications a where a.job_id = 'd4000000-0000-4000-8000-000000000002';
select public.update_application_status(a.id, 'shortlisted') from public.applications a where a.job_id = 'd4000000-0000-4000-8000-000000000002';
select public.hire_applicant(a.id) from public.applications a where a.job_id = 'd4000000-0000-4000-8000-000000000002';
select public.set_project_state(p.id, 'active') from public.projects p;

-- Workroom content: a milestone, three tasks, a deliverable with v1 (changes requested) and v2 (waiting for review) ---
insert into public.project_milestones (project_id, title, expected_output, amount_paise, terms_note, due_date, created_by)
select p.id, 'Logo and menu board approved (demo)', 'Approved logo files and menu board PDF', 1200000, 'Agreed term only (demo). This app does not hold or move money.', current_date + 10, 'd0000000-0000-4000-8000-0000000000a1'
from public.projects p;
insert into public.project_tasks (project_id, title, description, assignee_id, created_by, priority, due_date)
select p.id, t.title, t.descr, p.freelancer_id, 'd0000000-0000-4000-8000-0000000000a1', t.prio::public.task_priority, current_date + t.due
from public.projects p cross join (values
  ('Share three logo directions (demo)', 'Rough sketches are fine for the first round.', 'high', 3),
  ('Draft the menu board layout (demo)', 'Use the prices in the brief.', 'normal', 6),
  ('Prepare two social posts (demo)', 'Square format, Hindi and English captions.', 'low', 9)
) as t(title, descr, prio, due);
insert into public.deliverables (project_id, title, description, acceptance_criteria, expected_format, created_by)
select p.id, 'Logo concepts (demo)', 'Three logo directions for the bakery.', 'Readable at small sizes; works in one colour.', 'PDF or a Figma link', 'd0000000-0000-4000-8000-0000000000a1'
from public.projects p;

select set_config('request.jwt.claim.sub', 'd0000000-0000-4000-8000-000000000001', false);
select public.submit_deliverable(d.id, 'link', null, 'https://www.figma.com/file/demo-logo-concepts-v1', 'Three directions: classic, playful, minimal (demo).') from public.deliverables d;
select set_config('request.jwt.claim.sub', 'd0000000-0000-4000-8000-0000000000a1', false);
select public.review_deliverable(v.id, 'changes_requested', 'We like the playful direction. Please make the wordmark warmer and add a one-colour version (demo).')
  from public.deliverable_versions v where v.version_no = 1;
select public.send_project_message(p.id, 'Welcome aboard! The brief is in the job description (demo).') from public.projects p;
select set_config('request.jwt.claim.sub', 'd0000000-0000-4000-8000-000000000001', false);
select public.submit_deliverable(d.id, 'link', null, 'https://www.figma.com/file/demo-logo-concepts-v2', 'Warmer wordmark and a one-colour version added (demo).') from public.deliverables d;
select public.send_project_message(p.id, 'Thanks! I have shared the first logo directions (demo).') from public.projects p;

select set_config('request.jwt.claim.sub', '', false);
