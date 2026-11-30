import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { currentProvider, runWithFallback } from '../assistantProvider';
import { GUIDED_LABEL, GUIDED_NOTE } from '../helpContent';
import { MAX_REQUEST_LENGTH, type FilterSuggestion } from '../filterParser';
import { activeChips, hasErrors, type JobFilters, type Lookups } from '@/features/discovery/jobFilters';
import { Banner, Button, Card, TextField } from '@/components';
import { colors, fontSize, lineHeight, spacing } from '@/theme/tokens';

/**
 * "Describe what you are looking for": turns a sentence into SUGGESTED filters. Nothing changes in the real filters
 * until the user presses "Apply these filters"; before that the suggestion is shown as chips that can be removed, and
 * the sentence can be edited and re-run. It is the guided (rule-based) helper and is labelled as such. It reads no account
 * data and makes no network call.
 */
export function FilterHelper({ lookups, onApply }: { lookups: Lookups; onApply: (f: JobFilters) => void }) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState('');
  const [suggestion, setSuggestion] = useState<FilterSuggestion | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const run = async () => {
    if (busy || !text.trim()) return;
    setBusy(true);
    try {
      const r = await runWithFallback(currentProvider(), (p) => p.suggestFilters(text, lookups));
      setSuggestion(r.value);
      setNotice(r.notice);
    } finally {
      setBusy(false);
    }
  };

  if (!open) {
    return (
      <Card>
        <View style={styles.row}>
          <Text accessibilityRole="header" style={[styles.title, styles.grow]}>Describe what you are looking for</Text>
          <Button label="Open helper" variant="secondary" onPress={() => setOpen(true)} />
        </View>
        <Text style={styles.small}>{`${GUIDED_LABEL}: turns a sentence into filters you can review before they are used.`}</Text>
      </Card>
    );
  }

  const chips = suggestion ? activeChips(suggestion.filters, lookups) : [];
  const valid = suggestion ? !hasErrors(suggestion.filters) : false;

  return (
    <Card>
      <View style={styles.row}>
        <Text accessibilityRole="header" style={[styles.title, styles.grow]}>Describe what you are looking for</Text>
        <Button label="Close" variant="secondary" onPress={() => setOpen(false)} />
      </View>
      <Text style={styles.small}>{`${GUIDED_LABEL}. ${GUIDED_NOTE}`}</Text>
      <TextField
        label="What kind of job?"
        value={text}
        onChangeText={setText}
        maxLength={MAX_REQUEST_LENGTH}
        placeholder="For example: remote design jobs, fresher, per month"
        autoCapitalize="none"
        returnKeyType="go"
        onSubmitEditing={run}
      />
      <Button label="Suggest filters" loading={busy} disabled={!text.trim()} onPress={run} />
      {notice ? <Banner tone="info">{notice}</Banner> : null}

      {suggestion ? (
        <View style={styles.preview} accessibilityLabel="Suggested filters preview" accessibilityLiveRegion="polite">
          <Text accessibilityRole="header" style={styles.subtitle}>Suggested filters (not applied yet)</Text>
          {suggestion.understood.map((u) => <Text key={u} style={styles.text}>{u}</Text>)}
          {suggestion.notes.map((n) => <Banner key={n} tone="warning">{n}</Banner>)}
          {chips.length ? (
            <View style={styles.row}>
              {chips.map((c) => (
                <Button
                  key={c.key}
                  label={`${c.label} ✕`}
                  variant="secondary"
                  accessibilityLabel={`Remove from suggestion: ${c.label}`}
                  onPress={() => setSuggestion({ ...suggestion, filters: c.remove(suggestion.filters) })}
                />
              ))}
            </View>
          ) : null}
          <View style={styles.row}>
            <Button
              label="Apply these filters"
              disabled={suggestion.empty || chips.length === 0 || !valid}
              onPress={() => {
                onApply(suggestion.filters);
                setSuggestion(null);
                setText('');
                setOpen(false);
              }}
            />
            <Button label="Discard" variant="secondary" onPress={() => setSuggestion(null)} />
          </View>
          <Text style={styles.small}>Applying replaces your current filters. You can still change them in the filter panel afterwards.</Text>
        </View>
      ) : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, flexWrap: 'wrap' },
  grow: { flexGrow: 1, flexShrink: 1 },
  preview: { gap: spacing.sm },
  title: { fontSize: fontSize.subtitle, lineHeight: lineHeight.subtitle, fontWeight: '700', color: colors.text },
  subtitle: { fontSize: fontSize.body, lineHeight: lineHeight.body, fontWeight: '700', color: colors.text },
  text: { fontSize: fontSize.body, lineHeight: lineHeight.body, color: colors.text },
  small: { fontSize: fontSize.caption, lineHeight: lineHeight.caption, color: colors.textMuted },
});
