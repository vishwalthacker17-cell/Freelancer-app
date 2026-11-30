// Workola "Beacon" logo geometry: the ONE source of truth for the lighthouse shape. The live React component
// (WorkolaLogo.tsx) and the static asset generator (scripts/brand/generate-logo-assets.mjs) both draw from these
// paths, so every variant (theme colours, light/dark, mono, favicon, app icon) shares exactly the same artwork.
// Recreated as vector paths from the approved Concept F reference; coordinates are in a 134 x 98 box.
//
// Parts: roof, lantern room, tower (with the arched doorway cut out), curved ground base, light beam.

export const BEACON_VIEWBOX = { full: '0 0 134 98', icon: '-4 -9 116 116' } as const;
export const BEACON_ASPECT = 134 / 98;

export const BEACON_PATHS = {
  // Roof: a low, rounded gable above the lantern.
  roof: 'M58.6 2.2 C59.6 1.4 61 1.4 62 2.2 L76.4 13.4 C77.6 14.4 76.9 16.3 75.4 16.3 L45.2 16.3 C43.7 16.3 43 14.4 44.2 13.4 Z',
  // Lantern room: rounded rectangle under the roof.
  lantern: 'M49.4 18.4 L69.6 18.4 C71.2 18.4 72.4 19.6 72.4 21.2 L72.4 30.4 L46.6 30.4 L46.6 21.2 C46.6 19.6 47.8 18.4 49.4 18.4 Z',
  // Tower: tapering body with an arched doorway (even-odd fill cuts the door out).
  tower:
    'M44.6 31.6 L74.8 31.6 C76.6 31.6 78.1 32.8 78.5 34.6 L88 78.6 C83.5 77.4 78 76.6 72.2 76.2 L69.8 51.6 C69.4 47.6 66 44.6 62 44.6 C58 44.6 54.6 47.6 54.2 51.6 L52.2 75.4 C46 75.6 40.2 76.4 34.8 77.6 L40.9 34.6 C41.3 32.8 42.8 31.6 44.6 31.6 Z',
  // Ground: the characteristic sweeping curved base.
  base: 'M1.6 95.8 C21 81 44 74.4 64 74.6 C82 74.8 97 80 109.6 88.6 C110.6 89.4 109.8 90.9 108.6 90.5 C95.6 85.4 81 83 64.6 83.2 C44.6 83.4 22.4 88.6 3.2 97.6 C1.8 98.3 0.6 96.6 1.6 95.8 Z',
  // Light beam: widening from the lantern towards the right; fades out through its gradient.
  beam: 'M73.6 22.4 L132 4.6 L132 41.6 L73.6 27.8 Z',
} as const;

/** Colour roles of the mark. Every variant fills these; the shapes never change. */
export type BeaconColors = {
  roof: readonly [string, string];
  lantern: readonly [string, string];
  tower: readonly [string, string];
  base: readonly [string, string];
  beam: string;
  wordmark: string;
};
