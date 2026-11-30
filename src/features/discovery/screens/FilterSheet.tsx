import { useState } from 'react';

import { FilterForm } from './FilterForm';
import { EMPTY_FILTERS, hasErrors, type JobFilters, type Lookups } from '../jobFilters';
import { BottomSheet, Button } from '@/components';

type Props = { visible: boolean; value: JobFilters; lookups: Lookups; onApply: (f: JobFilters) => void; onClose: () => void };

/**
 * Mobile filter experience: a bottom sheet with a draft. Nothing changes in the feed until
 * "Show results"; Clear all resets the draft; the search text is kept out of the sheet.
 * The draft restarts from the applied filters every time the sheet opens (the key changes with `visible`).
 */
export function FilterSheet(props: Props) {
  return <Sheet key={props.visible ? 'open' : 'closed'} {...props} />;
}

function Sheet({ visible, value, lookups, onApply, onClose }: Props) {
  const [draft, setDraft] = useState<JobFilters>(value);
  return (
    <BottomSheet
      visible={visible}
      title="Filters"
      onClose={onClose}
      footer={
        <>
          <Button label="Clear all" variant="secondary" onPress={() => setDraft({ ...EMPTY_FILTERS })} />
          <Button label="Show results" onPress={() => onApply(draft)} disabled={hasErrors(draft)} />
        </>
      }
    >
      <FilterForm value={draft} onChange={setDraft} lookups={lookups} />
    </BottomSheet>
  );
}
