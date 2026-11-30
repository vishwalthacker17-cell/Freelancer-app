import { StyleSheet, Text } from 'react-native';

import { Banner, Card, Screen } from '@/components';
import { PLANS_FREE_NOTE, PLANS_PAYMENTS_NOTE, PLANS_STATUS, PLANS_UNDECIDED, PLAN_OPTIONS } from '@/features/plans/plansContent';
import { colors, fontSize, lineHeight } from '@/theme/tokens';

/** Placeholder only: no prices, limits, buttons or checkout. Applying stays free. */
export default function Plans() {
  return (
    <Screen title="Plans" subtitle={PLANS_STATUS} width="reading">
      <Banner tone="info">{`${PLANS_STATUS}. ${PLANS_FREE_NOTE}`}</Banner>
      <Text style={styles.text}>{PLANS_UNDECIDED}</Text>
      {PLAN_OPTIONS.map((p) => (
        <Card key={p.id}>
          <Text accessibilityRole="header" style={styles.title}>{p.name}</Text>
          <Text style={styles.text}>{p.idea}</Text>
          <Text style={styles.small}>Coming later. Not enabled for this demo.</Text>
        </Card>
      ))}
      <Text style={styles.small}>{PLANS_PAYMENTS_NOTE}</Text>
    </Screen>
  );
}

const styles = StyleSheet.create({
  title: { fontSize: fontSize.body, lineHeight: lineHeight.body, fontWeight: '700', color: colors.text },
  text: { fontSize: fontSize.body, lineHeight: lineHeight.body, color: colors.text },
  small: { fontSize: fontSize.caption, lineHeight: lineHeight.caption, color: colors.textMuted },
});
