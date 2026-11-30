-- Migration 11: PROVISIONAL reference data.
-- Industries come from the PRD (IT, Design, Marketing, Finance, Construction,
-- Education, Other). The role list is a small PROPOSAL pending the team/mentor
-- decision on the final catalogue (D-06 / Q-08). Idempotent and additive: later
-- migrations may add or deactivate entries; nothing here is user data.

insert into public.industries (slug, name, sort_order) values
  ('it', 'IT', 1), ('design', 'Design', 2), ('marketing', 'Marketing', 3), ('finance', 'Finance', 4),
  ('construction', 'Construction', 5), ('education', 'Education', 6), ('other', 'Other', 99)
on conflict (slug) do nothing;

insert into public.job_roles (industry_id, slug, name)
select i.id, r.slug, r.name
from (values
  ('it', 'web_developer', 'Web Developer'), ('it', 'mobile_developer', 'Mobile App Developer'),
  ('it', 'data_analyst', 'Data Analyst'), ('it', 'qa_tester', 'QA / Test Engineer'),
  ('design', 'ui_ux_designer', 'UI/UX Designer'), ('design', 'graphic_designer', 'Graphic Designer'),
  ('design', 'video_editor', 'Video Editor'),
  ('marketing', 'content_writer', 'Content Writer'), ('marketing', 'social_media_manager', 'Social Media Manager'),
  ('marketing', 'seo_specialist', 'SEO Specialist'),
  ('finance', 'bookkeeper', 'Bookkeeper'), ('finance', 'financial_analyst', 'Financial Analyst'),
  ('construction', 'site_supervisor', 'Site Supervisor'), ('construction', 'cad_drafter', 'CAD Drafter'),
  ('education', 'tutor', 'Tutor'), ('education', 'curriculum_designer', 'Curriculum Designer'),
  ('other', 'other', 'Other')
) as r(industry_slug, slug, name)
join public.industries i on i.slug = r.industry_slug
on conflict (industry_id, slug) do nothing;
