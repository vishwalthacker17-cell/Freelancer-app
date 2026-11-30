// The server-built public/professional profile (`public_freelancer_profile`).
// The owner sees it as a PREVIEW of what companies can see. It contains no email,
// phone, age, PAN/verification data or CV reference; everything in it is freelancer
// supplied and not verified by the marketplace.
import { parsePublicProfile, type PublicProfile } from './publicProfile';
import { AppError, logSafe, toAppError } from '@/lib/errors';
import { getSupabase } from '@/lib/supabase/client';
import { getCurrentUserId } from '@/lib/supabase/session';

/** What a company with access would see of the signed-in freelancer's profile. */
export async function getMyProfilePreview(): Promise<PublicProfile> {
  try {
    const uid = await getCurrentUserId();
    if (!uid) throw new AppError('auth', 'Your session has expired. Please log in again.', 'signed_out');
    const { data, error } = await getSupabase().rpc('public_freelancer_profile', { p_freelancer: uid });
    if (error) throw error;
    const parsed = parsePublicProfile(data);
    if (!parsed) throw new AppError('not_found', 'Add your details first to see a preview.', 'no_profile');
    return parsed;
  } catch (e) {
    if (e instanceof AppError) throw e;
    logSafe('profile.preview', e);
    throw toAppError(e);
  }
}

export type { PublicProfile };
