-- Migration 12: PROVISIONAL skills catalogue so freelancer onboarding has
-- something to choose from. Additive and idempotent. The final catalogue is the
-- team's decision (D-06 / Q-08); freelancers can also suggest skills (stored as
-- `pending` until a moderator activates them). Nothing here is user data.

insert into public.skills (name, industry_id, status)
select s.name, i.id, 'active'
from (values
  ('JavaScript', 'it'), ('TypeScript', 'it'), ('React', 'it'), ('React Native', 'it'), ('Node.js', 'it'),
  ('Python', 'it'), ('SQL', 'it'), ('Data analysis', 'it'), ('Software testing', 'it'),
  ('Figma', 'design'), ('UI design', 'design'), ('UX research', 'design'), ('Graphic design', 'design'),
  ('Video editing', 'design'), ('Illustration', 'design'),
  ('Content writing', 'marketing'), ('Copywriting', 'marketing'), ('SEO', 'marketing'),
  ('Social media management', 'marketing'), ('Email marketing', 'marketing'),
  ('Bookkeeping', 'finance'), ('Financial analysis', 'finance'), ('GST filing', 'finance'),
  ('AutoCAD', 'construction'), ('Site supervision', 'construction'), ('Estimation', 'construction'),
  ('Teaching', 'education'), ('Curriculum design', 'education'), ('Lesson planning', 'education'),
  ('Communication', 'other'), ('Project management', 'other')
) as s(name, industry_slug)
join public.industries i on i.slug = s.industry_slug
on conflict (lower(btrim(name))) do nothing;
