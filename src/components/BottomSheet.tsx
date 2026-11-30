import { useEffect, type ReactNode } from 'react';
import { Modal, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Button } from './Button';
import { colors, radius, shadow, spacing, type as t } from '@/theme/tokens';

/**
 * Bottom sheet for phones and tablets (filters, pickers). A titled panel with a close button, scrolling content and an
 * optional sticky footer for the primary action. Respects the bottom safe area; tapping the scrim closes it.
 */
export function BottomSheet({ visible, title, onClose, footer, children }: { visible: boolean; title: string; onClose: () => void; footer?: ReactNode; children: ReactNode }) {
  const insets = useSafeAreaInsets();
  // Escape closes the sheet on web (the platform Modal did not reliably do this in testing); native uses the back gesture via onRequestClose.
  useEffect(() => {
    if (!visible || Platform.OS !== 'web' || typeof document === 'undefined') return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [visible, onClose]);
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.overlay}>
        <Pressable accessibilityRole="button" accessibilityLabel={`Close ${title}`} style={styles.scrim} onPress={onClose} />
        {visible ? (
          <View style={styles.sheet} accessibilityViewIsModal>
            <View style={styles.grabber} />
            <View style={styles.header}>
              <Text accessibilityRole="header" style={styles.title}>{title}</Text>
              <Button label="Close" variant="ghost" onPress={onClose} />
            </View>
            <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">{children}</ScrollView>
            {footer ? <View style={[styles.footer, { paddingBottom: Math.max(spacing.lg, insets.bottom) }]}>{footer}</View> : null}
          </View>
        ) : null}
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: { flex: 1, justifyContent: 'flex-end' },
  scrim: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: colors.overlay },
  sheet: { maxHeight: '90%', backgroundColor: colors.canvas, borderTopLeftRadius: radius.xl, borderTopRightRadius: radius.xl, ...shadow.raised },
  grabber: { alignSelf: 'center', width: 40, height: 4, borderRadius: 2, backgroundColor: colors.borderStrong, marginTop: spacing.sm },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingLeft: spacing.lg, paddingRight: spacing.sm, paddingTop: spacing.xs },
  title: { fontSize: t.heading.size, lineHeight: t.heading.line, fontWeight: '700', color: colors.text },
  body: { padding: spacing.lg, gap: spacing.md },
  footer: { flexDirection: 'row', gap: spacing.sm, paddingHorizontal: spacing.lg, paddingTop: spacing.md, borderTopWidth: 1, borderTopColor: colors.border, backgroundColor: colors.surface },
});
