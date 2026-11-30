// The ONE place for the product's name, tagline and brand copy. Change these values to rebrand; nothing else in the
// app hard-codes the name. (The repository, package id, Supabase project, routes, database and the local preference
// storage key keep their technical names on purpose; this is presentation only.)
// Logo: the Workola "Beacon" (src/brand/WorkolaLogo.tsx, geometry in beaconGeometry.ts).
export const BRAND = {
  name: 'Workola',
  tagline: 'Find talent. Do great work. Grow together.',
  /** Short value statement for auth and empty brand areas. */
  pitch: 'A trust-first marketplace where freelancers show real work and companies hire with confidence.',
  /** What the Beacon means (used in docs and the about text). */
  logoMeaning: 'A lighthouse for guidance, a beam of light for opportunities and connections: helping people find work and grow.',
} as const;
