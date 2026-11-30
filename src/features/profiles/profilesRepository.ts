import { AppError, logSafe, toAppError } from '@/lib/errors';
import { getSupabase } from '@/lib/supabase/client';
import type { AccountRole, AccountState } from '@/lib/supabase/database.types';
import { getCurrentUserId } from '@/lib/supabase/session';

export type MyProfile = {
  id: string;
  role: AccountRole;
  displayName: string;
  accountState: AccountState;
};

/**
 * The signed-in user's own profile (the trusted role record), or null when
 * signed out / not yet created. Scoped by user id because an admin's RLS
 * policy would otherwise return every profile.
 */
export async function getMyProfile(): Promise<MyProfile | null> {
  try {
    const uid = await getCurrentUserId();
    if (!uid) return null;
    const { data, error } = await getSupabase()
      .from('profiles')
      .select('id, role, display_name, account_state')
      .eq('id', uid)
      .maybeSingle();
    if (error) throw error;
    if (!data) return null;
    return {
      id: data.id,
      role: data.role,
      displayName: data.display_name,
      accountState: data.account_state,
    };
  } catch (e) {
    logSafe('profiles.getMyProfile', e);
    throw toAppError(e);
  }
}

/** Display name is the only profile column a user may change (role/state are server-controlled). */
export async function updateMyDisplayName(displayName: string): Promise<void> {
  const name = displayName.trim();
  if (name.length < 1 || name.length > 80) {
    throw new AppError('validation', 'Your name must be between 1 and 80 characters.', 'display_name_length');
  }
  try {
    const uid = await getCurrentUserId();
    if (!uid) throw new AppError('permission_denied', 'Please sign in first.', 'signed_out');
    const { error } = await getSupabase().from('profiles').update({ display_name: name }).eq('id', uid);
    if (error) throw error;
  } catch (e) {
    logSafe('profiles.updateMyDisplayName', e);
    throw toAppError(e);
  }
}
