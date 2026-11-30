/**
 * One-time "Account created successfully" notice. Set in memory ONLY after Supabase sign-up returned a real session;
 * shown once on the role dashboard after the account and profile have loaded (so it never appears if the profile
 * failed: AccountProvider shows the error screen instead). Never persisted, never contains personal data.
 */
const state = { pending: false };

export function markAccountCreated(): void {
  state.pending = true;
}

/** Returns true once, then clears the flag. */
export function takeAccountCreated(): boolean {
  const was = state.pending;
  state.pending = false;
  return was;
}
