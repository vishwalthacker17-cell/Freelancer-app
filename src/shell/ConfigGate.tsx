import { useState, type ReactNode } from 'react';
import { StyleSheet, Text } from 'react-native';

import { Card, Screen } from '@/components';
import { ConfigError, getSupabase } from '@/lib/supabase';
import { colors, fontSize, lineHeight } from '@/theme/tokens';

type GateState = { ok: true } | { ok: false; problems: string[] };

function initialise(): GateState {
  try {
    getSupabase(); // creates the single client; throws ConfigError if misconfigured
    return { ok: true };
  } catch (e) {
    if (e instanceof ConfigError) return { ok: false, problems: e.problems };
    throw e;
  }
}

/**
 * Startup check. If the Supabase configuration is missing or invalid, the app
 * does NOT start in a half-working state: it shows exactly what to fix. The
 * messages never contain configuration values.
 */
export function ConfigGate({ children }: { children: ReactNode }) {
  const [state] = useState(initialise);
  if (state.ok) return <>{children}</>;

  return (
    <Screen title="Backend not configured" subtitle="The app cannot start without its Supabase settings.">
      <Card>
        {state.problems.map((p) => (
          <Text key={p} accessibilityRole="alert" style={styles.problem}>
            • {p}
          </Text>
        ))}
      </Card>
      <Card>
        <Text style={styles.heading}>How to fix</Text>
        <Text style={styles.text}>1. Copy .env.example to .env.local (it is git-ignored).</Text>
        <Text style={styles.text}>
          2. Set EXPO_PUBLIC_SUPABASE_URL and EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY from the Supabase Dashboard
          (Project Settings, API / Connect). Use the PUBLISHABLE key only, never the secret or service-role key.
        </Text>
        <Text style={styles.text}>3. Restart the dev server, or rebuild the web export or app, so the new values are included (Expo inlines them at build time).</Text>
        <Text style={styles.text}>See the README section Supabase connection for details.</Text>
      </Card>
    </Screen>
  );
}

const styles = StyleSheet.create({
  problem: { fontSize: fontSize.body, lineHeight: lineHeight.body, color: colors.danger },
  heading: { fontSize: fontSize.subtitle, lineHeight: lineHeight.subtitle, fontWeight: '700', color: colors.text },
  text: { fontSize: fontSize.body, lineHeight: lineHeight.body, color: colors.text },
});
