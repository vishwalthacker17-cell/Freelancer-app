import type { Href } from 'expo-router';

import type { IconName } from '@/components/Icon';
import type { Role } from '@/features/auth';

export type NavItem = {
  key: string;
  label: string;
  href: Href;
  /** Feather icon (semantic name). Decorative: the label always carries the meaning. */
  icon?: IconName;
  /** Shorter label for the narrow tablet rail (the full `label` stays the accessible name). */
  shortLabel?: string;
  /** Sidebar group heading this item belongs to (items of a group are listed together, in order). */
  group?: string;
  /** Shown in the phone bottom bar (at most 4-5 per role; the rest stay reachable from the header and pages). */
  mobile?: boolean;
  /** Path prefixes that should highlight this item (defaults to its own href). */
  match?: string[];
  /** Path prefixes that must NOT highlight this item even if `match` covers them (a more specific item owns them). */
  exclude?: string[];
  /** Only highlight on an exact path match (e.g. a section's overview). */
  exact?: boolean;
};

// Role-specific main navigation. Roles are never mixed; every destination is an existing route guarded by the role
// layout (and by RLS for the data behind it). Redesign Phase 2 adds icons, groups, Saved jobs, Notifications and Projects.
// Messages live in each project's Discussion tab and applicants inside each job post: there is no separate inbox or
// cross-job applicants route, so neither is listed here.
// Prompt 5: Home is labelled Dashboard (it is the dashboard AND the job search for freelancers, the hiring overview AND
// the post list for companies; one route each, so no duplicate item). "Applications" is the existing Job Offers page.
// Settings opens the existing Appearance and layout page; nested pages highlight their parent section.
export const freelancerNav: NavItem[] = [
  { key: 'home', label: 'Dashboard', shortLabel: 'Home', icon: 'home', group: 'Work', mobile: true, href: '/freelancer/home', match: ['/freelancer/home', '/freelancer/jobs', '/freelancer/companies'] },
  { key: 'saved', label: 'Saved jobs', shortLabel: 'Saved', icon: 'saved', group: 'Work', href: '/freelancer/saved', match: ['/freelancer/saved'] },
  { key: 'offers', label: 'Applications', shortLabel: 'Applied', icon: 'applications', group: 'Work', mobile: true, href: '/freelancer/offers', match: ['/freelancer/offers'] },
  { key: 'projects', label: 'Projects', icon: 'projects', group: 'Work', mobile: true, href: '/freelancer/projects', match: ['/freelancer/projects', '/projects'] },
  { key: 'notifications', label: 'Notifications', shortLabel: 'Updates', icon: 'notifications', group: 'Account', href: '/freelancer/accounts/notifications', match: ['/freelancer/accounts/notifications'] },
  { key: 'accounts', label: 'Profile', icon: 'profile', group: 'Account', mobile: true, href: '/freelancer/accounts', match: ['/freelancer/accounts'], exclude: ['/freelancer/accounts/notifications', '/freelancer/accounts/appearance'] },
  { key: 'settings', label: 'Settings', icon: 'settings', group: 'Account', href: '/freelancer/accounts/appearance', match: ['/freelancer/accounts/appearance'] },
];

export const companyNav: NavItem[] = [
  { key: 'home', label: 'Dashboard', shortLabel: 'Home', icon: 'home', group: 'Hiring', mobile: true, href: '/company/home', match: ['/company/home', '/company/jobs', '/company/post'], exclude: ['/company/post/new'] },
  { key: 'post', label: 'Add Post', icon: 'post', group: 'Hiring', mobile: true, href: '/company/post/new', match: ['/company/post/new'] },
  { key: 'projects', label: 'Projects', icon: 'projects', group: 'Hiring', mobile: true, href: '/company/projects', match: ['/company/projects', '/projects'] },
  { key: 'notifications', label: 'Notifications', shortLabel: 'Updates', icon: 'notifications', group: 'Account', href: '/company/notifications', match: ['/company/notifications'] },
  { key: 'profile', label: 'Company profile', shortLabel: 'Profile', icon: 'company', group: 'Account', mobile: true, href: '/company/profile', match: ['/company/profile'], exclude: ['/company/profile/appearance'] },
  { key: 'settings', label: 'Settings', icon: 'settings', group: 'Account', href: '/company/profile/appearance', match: ['/company/profile/appearance'] },
];

export const adminNav: NavItem[] = [
  { key: 'reports', label: 'Reports', icon: 'reports', mobile: true, href: '/admin/reports', match: ['/admin/reports'] },
];

/** Where the account menu's profile entry goes, per role (existing routes). */
export const profileHref: Record<Role, Href | null> = { freelancer: '/freelancer/accounts', company: '/company/profile', admin: null };
/** Theme Studio page (Prompt 4): under each role's own account area, so permissions and navigation are unchanged. */
export const appearanceHref: Record<Role, Href | null> = { freelancer: '/freelancer/accounts/appearance', company: '/company/profile/appearance', admin: null };

/** Role-specific dashboards, for breadcrumbs. */
export const dashboardHref: Record<Role, Href> = { freelancer: '/freelancer/home', company: '/company/home', admin: '/admin/reports' };
export const projectsHref: Record<'freelancer' | 'company', Href> = { freelancer: '/freelancer/projects', company: '/company/projects' };

export const roleLabel: Record<Role, string> = {
  freelancer: 'Freelancer',
  company: 'Company',
  admin: 'Moderator',
};

export function navFor(role: Role): NavItem[] {
  switch (role) {
    case 'freelancer':
      return freelancerNav;
    case 'company':
      return companyNav;
    case 'admin':
      return adminNav;
  }
}

/** Project workroom sub-navigation (shared by both roles). */
export function workroomNav(projectId: string): NavItem[] {
  const base = `/projects/${projectId}`;
  return [
    { key: 'overview', label: 'Overview', icon: 'overview', href: base as Href, exact: true },
    { key: 'tasks', label: 'Tasks', icon: 'tasks', href: `${base}/tasks` as Href },
    { key: 'milestones', label: 'Milestones', icon: 'milestones', href: `${base}/milestones` as Href },
    { key: 'files', label: 'Files', icon: 'files', href: `${base}/files` as Href },
    { key: 'deliverables', label: 'Deliverables', icon: 'deliverables', href: `${base}/deliverables` as Href },
    { key: 'discussion', label: 'Discussion', icon: 'discussion', href: `${base}/discussion` as Href },
    { key: 'activity', label: 'Activity', icon: 'activity', href: `${base}/activity` as Href },
  ];
}

function hrefToPath(href: Href): string {
  return typeof href === 'string' ? href : (href.pathname as string);
}

export function isActive(item: NavItem, pathname: string): boolean {
  const own = hrefToPath(item.href);
  if (item.exact) return pathname === own;
  const under = (p: string) => pathname === p || pathname.startsWith(`${p}/`);
  if (item.exclude?.some(under)) return false;
  return (item.match ?? [own]).some(under);
}

/** The nav item that owns the current path (for the top bar's section label). */
export function activeItem(items: NavItem[], pathname: string): NavItem | undefined {
  return items.find((i) => isActive(i, pathname));
}
