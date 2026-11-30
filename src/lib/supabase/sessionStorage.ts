// Session persistence for WEB (and the type-checking default).
//
// Web uses the browser's localStorage, which is what supabase-js uses by
// default. It is readable by any script on the same origin, so keep the web
// app free of third-party scripts and rely on short-lived access tokens.
// Native platforms use ./sessionStorage.native.ts (encrypted OS keystore).

export type AuthStorage = {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
  removeItem(key: string): Promise<void>;
};

function local(): Storage | null {
  try {
    return typeof window !== 'undefined' ? window.localStorage : null;
  } catch {
    return null; // storage blocked (private mode / policy)
  }
}

export const authStorage: AuthStorage = {
  async getItem(key) {
    try {
      return local()?.getItem(key) ?? null;
    } catch {
      return null;
    }
  },
  async setItem(key, value) {
    try {
      local()?.setItem(key, value);
    } catch {
      // Persisting is best-effort; the in-memory session still works.
    }
  },
  async removeItem(key) {
    try {
      local()?.removeItem(key);
    } catch {
      // ignore
    }
  },
};
