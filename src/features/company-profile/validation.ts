// Pure form validation for company onboarding / profile edit. Usability only: the
// database re-checks everything and is the real boundary.
import { isValidGstinFormat, normaliseGstin } from '../../../supabase/functions/_shared/gstin.ts';
import { normalisePhone } from '../freelancer-profile/validation.ts';
import type { CompanySize } from '@/lib/supabase/database.types';

export type Errors<K extends string> = Partial<Record<K, string>>;
export { isValidGstinFormat, normaliseGstin, normalisePhone };

export const SIZE_OPTIONS: { value: CompanySize; label: string }[] = [
  { value: 'solo', label: 'Just me' },
  { value: 's_2_10', label: '2-10 people' },
  { value: 's_11_50', label: '11-50 people' },
  { value: 's_51_200', label: '51-200 people' },
  { value: 's_200_plus', label: '200+ people' },
];

export const MAX_SOCIAL_LINKS = 5;
export const DESCRIPTION_MAX = 500;

// ---- required details ---------------------------------------------------------------------------

export type CompanyDetailsInput = {
  name: string;
  gstin: string;
  email: string;
  phone: string;
  address: string;
  description: string;
  city: string;
};
export type CompanyDetailsField = keyof CompanyDetailsInput;

export function validateGstinInput(value: string): string | null {
  if (!value.trim()) return 'Enter your GSTIN.';
  if (!isValidGstinFormat(value)) return 'This GSTIN does not look right. It has 15 characters, for example 2 digits, 10 letters and digits, then 3 more. Check for typos.';
  return null;
}

export function validateEmail(value: string): string | null {
  const v = value.trim();
  if (!v) return 'Enter your company email.';
  if (v.length > 200 || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v)) return 'Enter a valid email address.';
  return null;
}

/** City or area only (it is shown publicly): reject street addresses. */
function looksLikeAddress(value: string): boolean {
  return /\d{3,}/.test(value) || (value.match(/,/g)?.length ?? 0) >= 2 || /\b(flat|house|plot|door|street|road|apartment|apt)\b/i.test(value);
}

export function validateCompanyDetails(input: CompanyDetailsInput): Errors<CompanyDetailsField> {
  const e: Errors<CompanyDetailsField> = {};
  const name = input.name.trim();
  if (name.length < 2) e.name = 'Enter your company name (at least 2 characters).';
  else if (name.length > 120) e.name = 'Use at most 120 characters.';

  const g = validateGstinInput(input.gstin);
  if (g) e.gstin = g;

  const em = validateEmail(input.email);
  if (em) e.email = em;

  if (!input.phone.trim()) e.phone = 'Enter a phone number.';
  else if (!normalisePhone(input.phone)) e.phone = 'Enter a valid phone number (10-digit Indian mobile, or with a country code like +44…).';

  const addr = input.address.trim();
  if (addr.length < 3) e.address = 'Enter your company address.';
  else if (addr.length > 300) e.address = 'Use at most 300 characters.';

  const d = input.description.trim();
  if (!d) e.description = 'Add a short description of your company.';
  else if (d.length > DESCRIPTION_MAX) e.description = `Use at most ${DESCRIPTION_MAX} characters.`;

  const c = input.city.trim();
  if (!c) e.city = 'Enter the city your business is based in.';
  else if (c.length > 80) e.city = 'Use at most 80 characters.';
  else if (looksLikeAddress(c)) e.city = 'Enter only the city here (it is public). Your full address goes in the address field.';
  return e;
}

// ---- optional profile ---------------------------------------------------------------------------

export function validateHttpsUrl(value: string): string | null {
  const v = value.trim();
  if (!v) return null;
  if (v.length > 300) return 'Use at most 300 characters.';
  if (!/^https:\/\/[^\s/$.?#][^\s]*\.[^\s]{2,}$/i.test(v)) return 'Enter a full web address starting with https://';
  return null;
}

export type CompanyProfileInput = {
  industryId: number | null;
  website: string;
  socialLinks: string[]; // blank entries are ignored
  sizeBand: CompanySize | null;
};
export type CompanyProfileField = 'website' | 'socialLinks';

export function cleanLinks(links: string[]): string[] {
  return links.map((l) => l.trim()).filter(Boolean);
}

export function validateCompanyProfile(input: CompanyProfileInput): Errors<CompanyProfileField> {
  const e: Errors<CompanyProfileField> = {};
  const w = validateHttpsUrl(input.website);
  if (w) e.website = w;
  const links = cleanLinks(input.socialLinks);
  if (links.length > MAX_SOCIAL_LINKS) e.socialLinks = `Add at most ${MAX_SOCIAL_LINKS} links.`;
  else {
    const bad = links.find((l) => validateHttpsUrl(l));
    if (bad !== undefined) e.socialLinks = 'Every link must be a full web address starting with https://';
    else if (new Set(links.map((l) => l.toLowerCase())).size !== links.length) e.socialLinks = 'Remove duplicate links.';
  }
  return e;
}

// ---- logo -------------------------------------------------------------------------------------------

export const LOGO_MAX_BYTES = 1024 * 1024;
export const LOGO_TYPES = { png: 'image/png', jpg: 'image/jpeg', webp: 'image/webp' } as const;
export type LogoExt = keyof typeof LOGO_TYPES;

export function logoExtensionOf(name: string): LogoExt | null {
  const ext = name.split('.').pop()?.toLowerCase();
  if (ext === 'jpeg' || ext === 'jpg') return 'jpg';
  return ext === 'png' || ext === 'webp' ? ext : null;
}

export function validateLogoMeta(file: { name: string; size: number | null }): string | null {
  if (!logoExtensionOf(file.name)) return 'Choose a PNG, JPG or WEBP image.';
  if (file.size !== null && file.size <= 0) return 'That file is empty.';
  if (file.size !== null && file.size > LOGO_MAX_BYTES) return 'The image is too large. The maximum size is 1 MB.';
  return null;
}

/** Identify the real image type from its first bytes (a renamed file is rejected). */
export function detectLogoType(head: Uint8Array): LogoExt | null {
  const starts = (sig: number[], at = 0) => sig.every((b, i) => head[at + i] === b);
  if (starts([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return 'png';
  if (starts([0xff, 0xd8, 0xff])) return 'jpg';
  if (starts([0x52, 0x49, 0x46, 0x46]) && starts([0x57, 0x45, 0x42, 0x50], 8)) return 'webp'; // RIFF....WEBP
  return null;
}
