// Pure helpers for the one client-reported analytics event (job_viewed). No imports: tested by scripts/check-lib.ts.

/** Where a freelancer opened a job from. Must match the allow-list in track_job_view (migration 20261207100000). */
export const JOB_VIEW_SOURCES = ['feed', 'recommended', 'saved', 'offers', 'notification', 'direct'] as const;
export type JobViewSource = (typeof JOB_VIEW_SOURCES)[number];

/** Reads the `from` route parameter. Anything unknown (or user-edited) becomes "direct"; it never carries free text. */
export function parseJobViewSource(value: unknown): JobViewSource {
  const v = Array.isArray(value) ? value[0] : value;
  return typeof v === 'string' && (JOB_VIEW_SOURCES as readonly string[]).includes(v) ? (v as JobViewSource) : 'direct';
}

/** The job detail route with its analytics source. */
export function jobDetailHref(jobId: string, from: JobViewSource): string {
  return `/freelancer/jobs/${encodeURIComponent(jobId)}?from=${from}`;
}
