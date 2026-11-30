// Pure types, parsers, labels and route safety for the in-app notification centre (no I/O, unit-tested in Node).
//
// Notifications are created by the database only. This module never builds a notification and never trusts a route
// from the server blindly: a route is opened only if it is an in-app path for the viewer's role.

export type NotificationRole = 'freelancer' | 'company';
export type NotificationCategory =
  | 'matching_jobs' | 'application_updates' | 'new_applications' | 'deadline_reminders' | 'tasks' | 'messages' | 'deliverables' | 'milestones' | 'project_status';

export const CATEGORY_LABEL: Record<NotificationCategory, { title: string; description: string }> = {
  matching_jobs: { title: 'New job matches', description: 'When a new job is published in a field you are interested in.' },
  application_updates: { title: 'Application updates', description: 'When the company views, shortlists, rejects or hires you, or changes a job you applied to.' },
  new_applications: { title: 'New applications', description: 'When a freelancer applies to one of your jobs.' },
  deadline_reminders: { title: 'Deadline reminders', description: 'Application deadlines approaching on your jobs, and tasks that are due soon or overdue. Reminders only run when the server schedules them.' },
  tasks: { title: 'Tasks', description: 'When a task is assigned to you or its due date changes.' },
  messages: { title: 'Project messages', description: 'New messages and comments in your projects (at most one alert per project every 10 minutes).' },
  deliverables: { title: 'Deliverables', description: 'Submissions, change requests, approvals and changes to agreed deliverables.' },
  milestones: { title: 'Milestones', description: 'When a milestone changes status.' },
  project_status: { title: 'Project status', description: 'When a project is completed or cancelled.' },
};
export const ALL_CATEGORIES = Object.keys(CATEGORY_LABEL) as NotificationCategory[];
/** Only categories that can ever apply to the role are offered. */
export const ROLE_CATEGORIES: Record<NotificationRole, NotificationCategory[]> = {
  freelancer: ['matching_jobs', 'application_updates', 'tasks', 'deadline_reminders', 'messages', 'deliverables', 'milestones', 'project_status'],
  company: ['new_applications', 'deadline_reminders', 'tasks', 'messages', 'deliverables', 'milestones', 'project_status'],
};

export type NotificationItem = {
  id: string; type: string; category: string; at: string; readAt: string | null; available: boolean;
  title: string; body: string; route: string | null;
};
export type NotificationPage = { items: NotificationItem[]; hasMore: boolean; unreadCount: number };

const o = (v: unknown): Record<string, unknown> => (typeof v === 'object' && v !== null && !Array.isArray(v) ? (v as Record<string, unknown>) : {});
const s = (v: unknown): string => (typeof v === 'string' ? v : '');
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);

/** In-app paths the viewer may be sent to. Anything else is shown but not opened. */
export function safeRoute(route: string | null, role: NotificationRole): string | null {
  if (!route || route.length > 200 || !/^\/[A-Za-z0-9/_-]*$/.test(route) || route.includes('//') || route.includes('..')) return null;
  const own = role === 'freelancer' ? '/freelancer/' : '/company/';
  return route.startsWith(own) || route.startsWith('/projects/') ? route : null;
}

export function parseNotificationPage(raw: unknown, role: NotificationRole): NotificationPage {
  const r = o(raw);
  const items = arr(r.items).flatMap((x) => {
    const n = o(x);
    if (typeof n.id !== 'string' || !s(n.at) || !s(n.title)) return [];
    const available = n.available !== false;
    return [{
      id: n.id, type: s(n.type), category: s(n.category), at: s(n.at), readAt: typeof n.read_at === 'string' ? n.read_at : null, available,
      title: s(n.title), body: s(n.body), route: available ? safeRoute(typeof n.route === 'string' ? n.route : null, role) : null,
    }];
  });
  return { items, hasMore: r.has_more === true, unreadCount: typeof r.unread_count === 'number' ? r.unread_count : Number(r.unread_count) || 0 };
}

/** Newest first, stable for equal timestamps. */
export const sortNotifications = (list: NotificationItem[]): NotificationItem[] =>
  [...list].sort((a, b) => (a.at === b.at ? b.id.localeCompare(a.id) : b.at.localeCompare(a.at)));

export function mergeNotifications(current: NotificationItem[], incoming: NotificationItem[]): NotificationItem[] {
  const byId = new Map(current.map((n) => [n.id, n] as const));
  for (const n of incoming) byId.set(n.id, n);
  return sortNotifications([...byId.values()]);
}

export type Preferences = Record<NotificationCategory, boolean>;
export function parsePreferences(raw: unknown): Preferences {
  const r = o(raw);
  return Object.fromEntries(ALL_CATEGORIES.map((c) => [c, r[c] !== false])) as Preferences;
}

export const POLL_MS = 30000;
export const when = (at: string): string => `${at.slice(0, 16).replace('T', ' ')} UTC`;
export const unreadLabel = (n: number): string => (n > 99 ? '99+' : String(n));
export const CHANNEL_NOTICE = 'Notifications appear inside the app only. Email and push notifications are not set up, and nothing is sent outside the app.';
