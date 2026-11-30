// PAN helpers shared by the app (format check only) and the verify-pan Edge
// Function. Pure TypeScript with no imports so it runs in Deno, Node and Metro.
//
// A FORMAT check proves nothing about identity: it only tells the user that
// the value has the shape of a PAN. It must never be presented as verification.

/** Version of the consent/notice text the user accepted (see src/shared/content/privacy.ts). */
export const PAN_NOTICE_VERSION = 'pan-2026-11-provisional-1';

// 3 letters, entity type (A,B,C,F,G,H,L,J,P,T), surname initial, 4 digits, check letter.
const PAN_SHAPE = /^[A-Z]{3}[ABCFGHLJPT][A-Z][0-9]{4}[A-Z]$/;

/** Trim, remove inner spaces and upper-case. Never logs or stores anything. */
export function normalisePan(value: string): string {
  return value.replace(/\s+/g, '').toUpperCase();
}

export function isValidPanFormat(value: string): boolean {
  return PAN_SHAPE.test(normalisePan(value));
}

/**
 * Synthetic values accepted ONLY by the demo/sandbox adapter. They are
 * obviously fake (they start with DEM) and map to the outcome they simulate.
 * Real PANs are never needed or accepted in test environments.
 */
export const DEMO_PAN_FIXTURES: Readonly<Record<string, 'verified' | 'failed' | 'pending' | 'needs_support'>> = {
  DEMPA0001D: 'verified',
  DEMPB0002F: 'failed',
  DEMPC0003G: 'pending',
  DEMPD0004H: 'needs_support',
};

export function isDemoPanFixture(value: string): boolean {
  return Object.prototype.hasOwnProperty.call(DEMO_PAN_FIXTURES, normalisePan(value));
}

/** Verification states stored in the database (see migration 02). */
export type VerificationState =
  | 'not_started'
  | 'format_checked'
  | 'pending'
  | 'verified'
  | 'failed'
  | 'needs_support'
  | 'unavailable'
  | 'demo_verified';

/** What the server can currently do with a PAN. */
export type VerifierMode = 'unavailable' | 'sandbox' | 'provider';
