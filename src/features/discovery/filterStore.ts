import { useSyncExternalStore } from 'react';

import { getMyInterests, getSavedFilters, saveFilters } from './discoveryRepository';
import { createFilterStore } from './filterStoreCore';
import { defaultsFromInterests } from './jobFilters';
import { logSafe } from '@/lib/errors';

/** One store for the signed-in freelancer: filters survive opening a job and coming back. */
export const filterStore = createFilterStore({
  loadSaved: getSavedFilters,
  loadDefaults: async () => {
    try {
      return defaultsFromInterests(await getMyInterests());
    } catch (e) {
      logSafe('discovery.defaults', e);
      return defaultsFromInterests([]);
    }
  },
  save: saveFilters,
});

export function useFilterState() {
  return useSyncExternalStore(filterStore.subscribe, filterStore.get, filterStore.get);
}
