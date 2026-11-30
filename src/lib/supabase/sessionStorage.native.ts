// Session persistence for ANDROID / iOS.
//
// Tokens are stored in the OS keystore via expo-secure-store (iOS Keychain,
// Android Keystore-backed encrypted preferences), not in plain AsyncStorage.
// A Supabase session JSON is larger than SecureStore's ~2 KB per-value
// guidance, so it is split into small chunks under derived keys.
//
// Differences from web: encrypted at rest and not readable by other apps;
// removed on app uninstall (Android) or kept in the Keychain across reinstall
// on iOS unless the user signs out, which is why sign-out must call
// supabase.auth.signOut() (it clears these keys).
import * as SecureStore from 'expo-secure-store';

import type { AuthStorage } from './sessionStorage';

const CHUNK_SIZE = 1000; // chars; leaves headroom for multi-byte characters
// SecureStore keys may only contain alphanumerics, ".", "-" and "_".
const safe = (k: string) => k.replace(/[^A-Za-z0-9._-]/g, '_');
const countKey = (k: string) => `${safe(k)}.n`;
const chunkKey = (k: string, i: number) => `${safe(k)}.${i}`;

async function readCount(key: string): Promise<number> {
  const n = await SecureStore.getItemAsync(countKey(key));
  const parsed = n === null ? 0 : Number.parseInt(n, 10);
  return Number.isFinite(parsed) && parsed > 0 && parsed < 1000 ? parsed : 0;
}

async function clear(key: string): Promise<void> {
  const n = await readCount(key);
  await Promise.all(Array.from({ length: n }, (_, i) => SecureStore.deleteItemAsync(chunkKey(key, i))));
  await SecureStore.deleteItemAsync(countKey(key));
}

export const authStorage: AuthStorage = {
  async getItem(key) {
    try {
      const n = await readCount(key);
      if (n === 0) return null;
      const parts = await Promise.all(Array.from({ length: n }, (_, i) => SecureStore.getItemAsync(chunkKey(key, i))));
      return parts.some((p) => p === null) ? null : parts.join('');
    } catch {
      return null; // an unreadable session is treated as signed out
    }
  },
  async setItem(key, value) {
    try {
      await clear(key);
      const chunks = value.match(new RegExp(`[\\s\\S]{1,${CHUNK_SIZE}}`, 'g')) ?? [];
      await Promise.all(chunks.map((c, i) => SecureStore.setItemAsync(chunkKey(key, i), c)));
      await SecureStore.setItemAsync(countKey(key), String(chunks.length));
    } catch {
      // best-effort persistence; the in-memory session keeps working
    }
  },
  async removeItem(key) {
    try {
      await clear(key);
    } catch {
      // ignore
    }
  },
};
