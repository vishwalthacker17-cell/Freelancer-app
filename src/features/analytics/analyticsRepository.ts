// Product analytics from the client: only job_viewed. Every other event is recorded by database triggers on the real
// state change (see docs/ANALYTICS.md), so the app never sends analytics for applying, hiring or project work.
//
// Fire-and-forget: never awaited by the UI, never throws, never retried (the server keeps at most one view per job,
// source and day, so a retry could not double count anyway). Nothing but the job id and a fixed source code is sent.
import type { JobViewSource } from './jobViewSource';
import { logSafe } from '@/lib/errors';
import { getSupabase } from '@/lib/supabase/client';
import { isUuid } from '@/lib/validation';

export function trackJobView(jobId: string, source: JobViewSource): void {
  if (!isUuid(jobId)) return;
  try {
    void Promise.resolve(getSupabase().rpc('track_job_view', { p_job_id: jobId, p_source: source }))
      .then(({ error }) => {
        if (error) logSafe('analytics.job_view', error); // development builds only; scope, kind and code, no values
      })
      .catch((e: unknown) => logSafe('analytics.job_view', e));
  } catch (e) {
    logSafe('analytics.job_view', e);
  }
}
