import type { Href } from 'expo-router';

import type { Role } from '@/features/auth';

export type NavItem = {
  key: string;
  label: string;
  href: Href;
  /** Path prefixes that should highlight this item (defaults to its own href). */
  match?: string[];
  /** Only highlight on an exact path match (e.g. a section's overview). */
  exact?: boolean;
};

// Role-specific main navigation (blueprint section 4). Roles are never mixed.
export const freelancerNav: NavItem[] = [
  {
    key: 'home',
    label: 'Home',
    href: '/freelancer/home',
    match: ['/freelancer/home', '/freelancer/jobs', '/freelancer/saved', '/freelancer/companies'],
  },
  { key: 'offers', label: 'Job Offers', href: '/freelancer/offers', match: ['/freelancer/offers'] },
  { key: 'accounts', label: 'Accounts', href: '/freelancer/accounts', match: ['/freelancer/accounts'] },
];

export const companyNav: NavItem[] = [
  { key: 'home', label: 'Home', href: '/company/home', match: ['/company/home', '/company/jobs'] },
  { key: 'post', label: 'Add Post', href: '/company/post/new', match: ['/company/post'] },
  { key: 'profile', label: 'Profile', href: '/company/profile', match: ['/company/profile', '/company/notifications'] },
];

export const adminNav: NavItem[] = [
  { key: 'reports', label: 'Reports', href: '/admin/reports', match: ['/admin/reports'] },
];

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
    { key: 'overview', label: 'Overview', href: base as Href, exact: true },
    { key: 'tasks', label: 'Tasks', href: `${base}/tasks` as Href },
    { key: 'milestones', label: 'Milestones', href: `${base}/milestones` as Href },
    { key: 'files', label: 'Files', href: `${base}/files` as Href },
    { key: 'deliverables', label: 'Deliverables', href: `${base}/deliverables` as Href },
    { key: 'discussion', label: 'Discussion', href: `${base}/discussion` as Href },
    { key: 'activity', label: 'Activity', href: `${base}/activity` as Href },
  ];
}

function hrefToPath(href: Href): string {
  return typeof href === 'string' ? href : (href.pathname as string);
}

export function isActive(item: NavItem, pathname: string): boolean {
  const own = hrefToPath(item.href);
  if (item.exact) return pathname === own;
  const prefixes = item.match ?? [own];
  return prefixes.some((p) => pathname === p || pathname.startsWith(`${p}/`));
}
