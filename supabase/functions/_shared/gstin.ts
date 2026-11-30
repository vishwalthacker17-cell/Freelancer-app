// GSTIN helpers shared by the app (format check) and the verify-gst Edge
// Function. Pure TypeScript, no imports (runs in Deno, Node and Metro).
//
// A FORMAT check (shape + check digit) proves nothing about the business: it
// only tells the user the value is well-formed. It must never be presented as
// GST verification. NOTE: characters 3-12 of a GSTIN are the business's PAN, so
// a GSTIN is treated as private data (owner-only table, never in public views,
// logs, audit events or URLs).

/** Version of the consent/notice text for GST verification (see src/shared/content/privacy.ts). */
export const GST_NOTICE_VERSION = 'gst-2026-11-provisional-1';

// 2-digit state code, PAN (5 letters, 4 digits, 1 letter), entity number, 'Z', check character.
const SHAPE = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;
const ALPHABET = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ';

export function normaliseGstin(value: string): string {
  return value.replace(/\s+/g, '').toUpperCase();
}

/** Official check-character algorithm (mod 36). */
export function gstinCheckChar(first14: string): string {
  let sum = 0;
  for (let i = 0; i < 14; i++) {
    let v = ALPHABET.indexOf(first14[i] ?? '') * (i % 2 === 0 ? 1 : 2);
    v = Math.floor(v / 36) + (v % 36);
    sum += v;
  }
  return ALPHABET[(36 - (sum % 36)) % 36] ?? '0';
}

function validStateCode(code: number): boolean {
  return (code >= 1 && code <= 38) || code === 97 || code === 99;
}

/** Shape, state code and check character. Format only: says nothing about existence. */
export function isValidGstinFormat(value: string): boolean {
  const v = normaliseGstin(value);
  if (!SHAPE.test(v)) return false;
  if (!validStateCode(Number(v.slice(0, 2)))) return false;
  return gstinCheckChar(v.slice(0, 14)) === v[14];
}

/**
 * Synthetic values accepted ONLY by the demo/sandbox adapter. Obviously fake
 * (state code 99, "DEMO" in the PAN part) and valid-looking so the format check
 * passes. Each maps to the outcome it simulates.
 */
export type DemoGstOutcome = {
  result: 'found' | 'not_found' | 'pending' | 'needs_support';
  legalName: string | null;
  active: boolean | null;
};
export const DEMO_GSTIN_FIXTURES: Readonly<Record<string, DemoGstOutcome>> = {
  '99DEMOA0001D1Z4': { result: 'found', legalName: 'Demo Trading Co', active: true },
  '99DEMOB0002D1Z2': { result: 'not_found', legalName: null, active: null },
  '99DEMOC0003D1Z0': { result: 'pending', legalName: null, active: null },
  '99DEMOD0004D1ZY': { result: 'needs_support', legalName: null, active: null },
  '99DEMOE0005D1ZW': { result: 'found', legalName: 'Demo Trading Co', active: false },
};

export function isDemoGstinFixture(value: string): boolean {
  return Object.prototype.hasOwnProperty.call(DEMO_GSTIN_FIXTURES, normaliseGstin(value));
}

// ---- identity comparison -----------------------------------------------------------------------

const NOISE = new Set(['pvt', 'private', 'ltd', 'limited', 'llp', 'co', 'company', 'inc', 'corp', 'corporation', 'the', 'and', 'of']);

/** Lower-case, strip punctuation and legal-form words so "Acme Pvt. Ltd." ~ "ACME PRIVATE LIMITED". */
export function normaliseCompanyName(name: string): string {
  return name
    .toLowerCase()
    .replace(/\(.*?\)/g, ' ') // drop parenthesised labels such as "(test)"
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, ' ')
    .split(' ')
    .filter((w) => w && !NOISE.has(w))
    .join(' ');
}

export function companyNamesMatch(a: string, b: string): boolean {
  const na = normaliseCompanyName(a);
  const nb = normaliseCompanyName(b);
  return na.length > 0 && na === nb;
}
