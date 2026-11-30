import { getSupabase } from './client';

/**
 * The signed-in user's id from the locally stored session (no network call).
 * Used only to scope queries; authorisation is always enforced by RLS.
 * Returns null when signed out.
 */
export async function getCurrentUserId(): Promise<string | null> {
  const { data } = await getSupabase().auth.getSession();
  return data.session?.user.id ?? null;
}
