import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react';

/**
 * PLACEHOLDER account/role resolution for the app shell (Prompt 4).
 *
 * Real behaviour (Prompt 8): restore the Supabase session, then read the user's
 * OWN `profiles` row (RLS: id = auth.uid()) for `role` + onboarding state. The
 * role must come from that trusted database record, never from client storage,
 * route params or user-editable metadata.
 *
 * Until then there is no backend, so no one is ever signed in in a production
 * build. In development builds only (`__DEV__`), the welcome screen exposes a
 * clearly-labelled picker so the role-specific navigation can be previewed.
 *
 * THIS IS NOT SECURITY. Route guards only shape the UI; data access must be
 * enforced by Supabase RLS / Storage policies / server checks.
 */

export type Role = 'freelancer' | 'company' | 'admin';

export type AccountState =
  | { status: 'signed_out'; role: null }
  | { status: 'signed_in'; role: Role };

type AccountContextValue = AccountState & {
  /** True only in development builds; gates the preview role picker. */
  devRolePickerEnabled: boolean;
  /** Dev preview only. No-op in production builds. */
  devSignInAs: (role: Role) => void;
  signOut: () => void;
};

const AccountContext = createContext<AccountContextValue | null>(null);

export function AccountProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<AccountState>({ status: 'signed_out', role: null });
  const devRolePickerEnabled = __DEV__;

  const devSignInAs = useCallback(
    (role: Role) => {
      if (!devRolePickerEnabled) return;
      setState({ status: 'signed_in', role });
    },
    [devRolePickerEnabled],
  );

  const signOut = useCallback(() => setState({ status: 'signed_out', role: null }), []);

  const value = useMemo<AccountContextValue>(
    () => ({ ...state, devRolePickerEnabled, devSignInAs, signOut }),
    [state, devRolePickerEnabled, devSignInAs, signOut],
  );

  return <AccountContext.Provider value={value}>{children}</AccountContext.Provider>;
}

export function useAccount(): AccountContextValue {
  const ctx = useContext(AccountContext);
  if (!ctx) throw new Error('useAccount must be used inside <AccountProvider>');
  return ctx;
}

/** Home route for each role. */
export function homeFor(role: Role): '/freelancer/home' | '/company/home' | '/admin/reports' {
  switch (role) {
    case 'freelancer':
      return '/freelancer/home';
    case 'company':
      return '/company/home';
    case 'admin':
      return '/admin/reports';
  }
}
