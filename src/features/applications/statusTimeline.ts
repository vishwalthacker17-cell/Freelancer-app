// Application progress timeline rules (pure; tested in Node by npm run test:lib).
import type { ApplicationStatus } from './applyModel.ts';

export type TimelineStep = { key: ApplicationStatus; state: 'done' | 'current' | 'skipped' | 'upcoming'; date?: string };

/**
 * Builds the visual steps from REAL data only: Applied -> Viewed -> Shortlisted -> Hired (or Rejected as the final step
 * when that is the status). A step is "done" only if the application actually reached it (status history or the
 * viewed date); a step the application jumped over is "skipped"; nothing in the future is ever shown as completed.
 */
export function timelineSteps(status: ApplicationStatus, opts: { appliedAt?: string; viewedAt?: string | null; history?: { at: string; to: string }[] }): TimelineStep[] {
  const order: ApplicationStatus[] = ['applied', 'viewed', 'shortlisted', status === 'rejected' ? 'rejected' : 'hired'];
  const reachedAt = (s: ApplicationStatus): string | undefined => {
    if (s === 'applied') return opts.appliedAt ?? opts.history?.find((h) => h.to === 'applied')?.at ?? '';
    const h = opts.history?.find((x) => x.to === s);
    if (h) return h.at;
    if (s === 'viewed' && opts.viewedAt) return opts.viewedAt;
    return s === status ? '' : undefined;
  };
  const currentIndex = order.indexOf(status);
  return order.map((key, i) => {
    const at = reachedAt(key);
    const reached = at !== undefined || i < currentIndex && key === 'applied';
    const state: TimelineStep['state'] = key === status ? 'current' : reached ? 'done' : i < currentIndex ? 'skipped' : 'upcoming';
    return { key, state, date: at ? at.slice(0, 10) : undefined };
  });
}

