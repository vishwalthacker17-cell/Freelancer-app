// Company profile data access. Ownership and role are decided by the database:
//  * `my_company()` returns ONLY the caller's own company (identity = auth.uid());
//  * `save_company_details()` creates/updates the required fields atomically and
//    only for a company-role account; clients never send an owner id, role or any
//    verification field;
//  * optional public fields are updated directly under RLS (owner only, column grants).
// The GSTIN, phone, email and address live in `company_private` and are never
// returned by any public view.
import * as Crypto from 'expo-crypto';

import {
  LOGO_MAX_BYTES,
  LOGO_TYPES,
  cleanLinks,
  detectLogoType,
  logoExtensionOf,
  normaliseGstin,
  normalisePhone,
  validateLogoMeta,
  type CompanyDetailsInput,
  type CompanyProfileInput,
  type LogoExt,
} from './validation';
import { AppError, logSafe, toAppError } from '@/lib/errors';
import { getSupabase } from '@/lib/supabase/client';
import type { CompanySize, VerificationState } from '@/lib/supabase/database.types';

export type CompanyVerification = {
  state: VerificationState;
  provider: string | null;
  isDemo: boolean;
  failureCode: string | null;
};

export type MyCompany = {
  id: string;
  name: string;
  description: string;
  industryId: number | null;
  website: string;
  socialLinks: string[];
  sizeBand: CompanySize | null;
  businessCity: string;
  logoPath: string | null;
  gstin: string;
  phone: string;
  contactEmail: string;
  addressLine: string;
  verification: CompanyVerification;
  /** Server decision (company_can_publish): the UI only displays it. */
  canPublish: boolean;
};

const str = (v: unknown): string => (typeof v === 'string' ? v : '');
const strOrNull = (v: unknown): string | null => (typeof v === 'string' ? v : null);
const obj = (v: unknown): Record<string, unknown> => (typeof v === 'object' && v !== null && !Array.isArray(v) ? (v as Record<string, unknown>) : {});

function parseCompany(raw: unknown): MyCompany | null {
  const r = obj(raw);
  if (typeof r.id !== 'string') return null;
  const v = obj(r.verification);
  return {
    id: r.id,
    name: str(r.name),
    description: str(r.description),
    industryId: typeof r.industry_id === 'number' ? r.industry_id : null,
    website: str(r.website),
    socialLinks: Array.isArray(r.social_links) ? r.social_links.filter((x): x is string => typeof x === 'string') : [],
    sizeBand: (strOrNull(r.size_band) as CompanySize | null) ?? null,
    businessCity: str(r.business_city),
    logoPath: strOrNull(r.logo_path),
    gstin: str(r.gstin),
    phone: str(r.phone),
    contactEmail: str(r.contact_email),
    addressLine: str(r.address_line),
    verification: {
      state: (strOrNull(v.state) as VerificationState | null) ?? 'not_started',
      provider: strOrNull(v.provider),
      isDemo: v.is_demo === true,
      failureCode: strOrNull(v.failure_code),
    },
    canPublish: r.can_publish === true,
  };
}

/** The signed-in company's own record, or null if it has not been created yet. */
export async function getMyCompany(): Promise<MyCompany | null> {
  try {
    const { data, error } = await getSupabase().rpc('my_company');
    if (error) throw error;
    return data ? parseCompany(data) : null;
  } catch (e) {
    logSafe('company.get', e);
    throw toAppError(e);
  }
}

/** Creates or updates the required PRD fields. The server enforces role, ownership and uniqueness. */
export async function saveCompanyDetails(input: CompanyDetailsInput): Promise<void> {
  const phone = normalisePhone(input.phone);
  if (!phone) throw new AppError('validation', 'Enter a valid phone number.', 'phone_format');
  try {
    const { error } = await getSupabase().rpc('save_company_details', {
      p_name: input.name.trim(),
      p_description: input.description.trim(),
      p_business_city: input.city.trim(),
      p_gstin: normaliseGstin(input.gstin),
      p_phone: phone,
      p_contact_email: input.email.trim(),
      p_address_line: input.address.trim(),
    });
    if (error) throw error;
  } catch (e) {
    logSafe('company.saveDetails', e); // never log the input
    throw toAppError(e);
  }
}

/** Optional public fields. Only the owner's row can be updated (RLS); `owner_id` is never sent. */
export async function saveCompanyProfile(companyId: string, input: CompanyProfileInput): Promise<void> {
  try {
    const { error } = await getSupabase()
      .from('companies')
      .update({
        industry_id: input.industryId,
        website: input.website.trim() || null,
        social_links: cleanLinks(input.socialLinks),
        size_band: input.sizeBand,
      })
      .eq('id', companyId);
    if (error) throw error;
  } catch (e) {
    logSafe('company.saveProfile', e);
    throw toAppError(e);
  }
}

// ---- logo ---------------------------------------------------------------------------------------------

export type PickedImage = { uri: string; name: string; size: number | null; webFile?: Blob };

/** Public URL of a company logo (the `company-logos` bucket is the only public bucket). */
export function logoUrl(path: string | null): string | null {
  if (!path) return null;
  return getSupabase().storage.from('company-logos').getPublicUrl(path).data.publicUrl;
}

async function readBytes(file: PickedImage): Promise<ArrayBuffer> {
  if (file.webFile) return file.webFile.arrayBuffer();
  return (await fetch(file.uri)).arrayBuffer();
}

/** Validates the picked image by extension AND its real bytes, uploads it, and records its path. */
export async function uploadLogo(companyId: string, file: PickedImage): Promise<string> {
  const metaProblem = validateLogoMeta(file);
  if (metaProblem) throw new AppError('validation', metaProblem, 'logo_invalid');
  try {
    const bytes = await readBytes(file);
    if (bytes.byteLength === 0) throw new AppError('validation', 'That file is empty.', 'logo_empty');
    if (bytes.byteLength > LOGO_MAX_BYTES) throw new AppError('validation', 'The image is too large. The maximum size is 1 MB.', 'logo_too_large');
    const real = detectLogoType(new Uint8Array(bytes.slice(0, 12)));
    const claimed = logoExtensionOf(file.name);
    if (!real || real !== claimed) throw new AppError('validation', 'This does not look like a valid PNG, JPG or WEBP image.', 'logo_type_mismatch');

    const ext: LogoExt = real;
    const path = `${companyId}/logo-${Crypto.randomUUID()}.${ext}`; // random name: cache-busting and unguessable
    const supabase = getSupabase();
    const up = await supabase.storage.from('company-logos').upload(path, bytes, { contentType: LOGO_TYPES[ext], upsert: false });
    if (up.error) throw up.error;
    const { error } = await supabase.from('companies').update({ logo_path: path }).eq('id', companyId);
    if (error) throw error;
    return path;
  } catch (e) {
    if (e instanceof AppError) throw e;
    logSafe('company.logo', e);
    const err = toAppError(e);
    throw err.kind === 'unknown' ? new AppError('network', 'The upload did not finish. Check your connection and try again.', 'logo_upload_failed') : err;
  }
}

export async function removeLogo(companyId: string): Promise<void> {
  try {
    const { error } = await getSupabase().from('companies').update({ logo_path: null }).eq('id', companyId);
    if (error) throw error;
  } catch (e) {
    logSafe('company.logoRemove', e);
    throw toAppError(e);
  }
}
