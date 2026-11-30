// Small input guards shared by repositories. Anything interpolated into a
// PostgREST filter string MUST pass one of these first (no injection through
// pagination cursors or ids).

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ISO_TIMESTAMP = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,6})?(Z|[+-]\d{2}:\d{2})$/;

export const isUuid = (v: unknown): v is string => typeof v === 'string' && UUID.test(v);
export const isIsoTimestamp = (v: unknown): v is string => typeof v === 'string' && ISO_TIMESTAMP.test(v);
export const asString = (v: unknown): string | null => (typeof v === 'string' ? v : null);
export const asNumber = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);
export const asBoolean = (v: unknown): boolean | null => (typeof v === 'boolean' ? v : null);
