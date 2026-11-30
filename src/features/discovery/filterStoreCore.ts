// The in-memory filter store (pure, injectable, tested in Node). It keeps the filters
// consistent while the user opens a job and comes back, loads the saved filters (or the
// "Interested fields" defaults on a first visit), and saves changes shortly after they
// settle. Half-typed invalid filters are never saved. No location is ever part of it.
import { EMPTY_FILTERS, hasErrors, type JobFilters } from './jobFilters.ts';

export type FilterStoreDeps = {
  loadSaved: () => Promise<JobFilters | null>;
  loadDefaults: () => Promise<JobFilters>;
  save: (f: JobFilters) => Promise<void>;
  /** Injectable timer (tests flush it). Returns a cancel function. */
  schedule?: (fn: () => void, ms: number) => () => void;
  saveDelayMs?: number;
};

export type FilterState = { userId: string | null; filters: JobFilters; ready: boolean };

export function createFilterStore(deps: FilterStoreDeps) {
  const schedule = deps.schedule ?? ((fn, ms) => { const t = setTimeout(fn, ms); return () => clearTimeout(t); });
  const delay = deps.saveDelayMs ?? 600;
  let state: FilterState = { userId: null, filters: EMPTY_FILTERS, ready: false };
  const listeners = new Set<() => void>();
  let loading: { userId: string; promise: Promise<void> } | null = null;
  let cancelSave: (() => void) | null = null;
  let pendingSave: JobFilters | null = null;

  const emit = () => listeners.forEach((l) => l());
  const runSave = () => {
    cancelSave = null;
    const f = pendingSave;
    pendingSave = null;
    if (f && !hasErrors(f)) void deps.save(f);
  };

  return {
    get: (): FilterState => state,
    subscribe(l: () => void) {
      listeners.add(l);
      return () => void listeners.delete(l);
    },
    /** Loads (once per user) the saved filters, else the interest defaults. Safe to call repeatedly. */
    ensure(userId: string): Promise<void> {
      if (state.userId === userId && state.ready) return Promise.resolve();
      if (loading?.userId === userId) return loading.promise;
      cancelSave?.();
      pendingSave = null;
      state = { userId, filters: EMPTY_FILTERS, ready: false };
      const promise = (async () => {
        const saved = await deps.loadSaved();
        const filters = saved ?? (await deps.loadDefaults());
        if (state.userId === userId) {
          state = { userId, filters, ready: true };
          emit();
        }
      })().finally(() => {
        if (loading?.userId === userId) loading = null;
      });
      loading = { userId, promise };
      return promise;
    },
    set(filters: JobFilters) {
      state = { ...state, filters };
      emit();
      pendingSave = filters;
      cancelSave?.();
      cancelSave = schedule(runSave, delay);
    },
    /** Clear all: every filter and the search text. Saved like any other change. */
    clearAll() {
      this.set(EMPTY_FILTERS);
    },
    /** Save immediately (for example when leaving the screen). */
    flush() {
      cancelSave?.();
      runSave();
    },
    /** Forget everything in memory (sign out). Nothing is deleted from the server. */
    forget() {
      cancelSave?.();
      cancelSave = null;
      pendingSave = null;
      loading = null;
      state = { userId: null, filters: EMPTY_FILTERS, ready: false };
      emit();
    },
  };
}
