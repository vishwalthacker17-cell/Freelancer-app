import type { ReactNode } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import type { AccountType } from './validation';
import { BRAND } from '@/brand/brand';
import { ConnectedWorkIllustration } from '@/brand/Illustration';
import { HomeLink } from '@/brand/HomeLink';
import { WorkolaLogo } from '@/brand/WorkolaLogo';
import { FadeIn, GradientSurface, Icon, type IconName } from '@/components';
import { colors, radius, shadow, spacing, touchTarget, type as t } from '@/theme/tokens';

const POINTS: { icon: IconName; text: string }[] = [
  { icon: 'portfolio', text: 'Show real work, not just a CV' },
  { icon: 'jobs', text: 'Scoped jobs with clear pay and work mode' },
  { icon: 'projects', text: 'Tasks, milestones and deliverables in one workroom' },
];

/**
 * Branded authentication frame. Desktop/tablet: a split screen with the Workola story on a violet gradient and the
 * form on a calm canvas. Phone: a compact gradient header above a single-column form. Purely presentational: the
 * screens keep their own validation, submission and routing.
 */
export function AuthFrame({ title, subtitle, children, footer }: { title: string; subtitle?: string; children: ReactNode; footer?: ReactNode }) {
  const { width } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const split = width >= 900;
  const heading = (
    <View style={styles.headingBlock}>
      <Text accessibilityRole="header" style={[styles.title, !split && styles.titlePhone]}>{title}</Text>
      {subtitle ? <Text style={styles.subtitle}>{subtitle}</Text> : null}
    </View>
  );
  const form = (
    <FadeIn style={styles.formCol}>
      {split ? heading : null}
      <View style={styles.formCard}>{children}</View>
      {footer ? <View style={styles.footer}>{footer}</View> : null}
    </FadeIn>
  );

  if (!split) {
    return (
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.root}>
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingBottom: insets.bottom + spacing.xl }}>
          <GradientSurface name="hero" style={[styles.phoneHero, { paddingTop: insets.top + spacing.lg }]}>
            <HomeLink style={styles.logoLink}><WorkolaLogo size={38} surface="dark" /></HomeLink>
            <View style={styles.headingBlock}>
              <Text accessibilityRole="header" style={[styles.title, styles.titlePhone, styles.titleOnDark]}>{title}</Text>
              {subtitle ? <Text style={styles.phoneTagline}>{subtitle}</Text> : <Text style={styles.phoneTagline}>{BRAND.tagline}</Text>}
            </View>
          </GradientSurface>
          <View style={styles.phoneBody}>{form}</View>
        </ScrollView>
      </KeyboardAvoidingView>
    );
  }

  return (
    <View style={styles.splitRoot}>
      <GradientSurface name="hero" angle="diagonal" style={[styles.story, { width: Math.min(620, Math.round(width * 0.44)) }]}>
        <HomeLink style={styles.logoLink}><WorkolaLogo size={48} surface="dark" /></HomeLink>
        <View style={styles.storyBody}>
          <Text style={styles.storyHeadline}>
            Find talent.{'\n'}Do great work.{'\n'}
            <Text style={styles.storyAccent}>Grow together.</Text>
          </Text>
          <Text style={styles.storyPitch}>{BRAND.pitch}</Text>
          <View style={styles.points}>
            {POINTS.map((p) => (
              <View key={p.text} style={styles.point}>
                <View style={styles.pointIcon}><Icon name={p.icon} size={16} color={colors.onInk} /></View>
                <Text style={styles.pointText}>{p.text}</Text>
              </View>
            ))}
          </View>
        </View>
        <View style={styles.illustration}>
          <ConnectedWorkIllustration width={Math.min(360, Math.round(width * 0.24))} />
        </View>
      </GradientSurface>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.formSide}>
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.formScroll}>
          {form}
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}

const ROLE_COPY: Record<AccountType, { icon: IconName; title: string; body: string }> = {
  freelancer: { icon: 'account', title: "I'm a freelancer", body: 'Find work, apply with your profile and deliver projects.' },
  company: { icon: 'company', title: "I'm a company", body: 'Post jobs, review applicants and manage hired work.' },
};

/**
 * Premium selectable role cards (a radio group). Each card has an icon, a title, a description and a check mark when
 * selected, so the choice never relies on colour alone.
 */
export function RoleCards({ value, onChange, error, label = 'Choose your account type' }: { value: AccountType | null; onChange: (v: AccountType) => void; error?: string; label?: string }) {
  const { width } = useWindowDimensions();
  const row = width >= 420;
  return (
    <View accessibilityRole="radiogroup" accessibilityLabel={label} style={styles.roleWrap}>
      <Text style={styles.roleLabel}>{label}</Text>
      <View style={[styles.roleRow, !row && styles.roleCol]}>
        {(['freelancer', 'company'] as const).map((r) => {
          const on = value === r;
          const c = ROLE_COPY[r];
          return (
            <Pressable
              key={r}
              accessibilityRole="radio"
              accessibilityState={{ checked: on }}
              aria-checked={on}
              accessibilityLabel={`${c.title}. ${c.body}`}
              onPress={() => onChange(r)}
              style={(s) => [styles.roleCard, row && styles.roleCardRow, on && styles.roleCardOn, (s as { hovered?: boolean }).hovered && !on ? styles.roleCardHover : null]}
            >
              <View style={[styles.roleCheck, on && styles.roleCheckOn]}>{on ? <Icon name="check" size={14} color={colors.onAccent} /> : null}</View>
              <View style={[styles.roleIcon, on && styles.roleIconOn]}>
                <Icon name={c.icon} size={22} color={on ? colors.onAccent : colors.accent} />
              </View>
              <Text style={[styles.roleTitle, on && styles.roleTitleOn]}>{c.title}</Text>
              <Text style={styles.roleBody}>{c.body}</Text>
            </Pressable>
          );
        })}
      </View>
      {error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.canvas },
  logoLink: { alignSelf: 'flex-start' },
  splitRoot: { flex: 1, flexDirection: 'row', backgroundColor: colors.canvas },
  story: { padding: spacing.xxl, justifyContent: 'space-between', gap: spacing.xl },
  storyBody: { gap: spacing.lg, maxWidth: 460 },
  storyHeadline: { fontSize: 44, lineHeight: 52, fontWeight: '800', color: colors.onInk, letterSpacing: -1 },
  storyAccent: { color: colors.accentOnInk },
  storyPitch: { fontSize: t.subtitle.size, lineHeight: t.subtitle.line + 4, color: colors.onInkMuted },
  points: { gap: spacing.sm },
  point: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  pointIcon: { width: 32, height: 32, borderRadius: radius.md, backgroundColor: colors.inkSoft, alignItems: 'center', justifyContent: 'center' },
  pointText: { flexShrink: 1, fontSize: t.body.size, lineHeight: t.body.line, color: colors.onInk, fontWeight: '500' },
  illustration: { alignItems: 'flex-end' },
  formSide: { flex: 1 },
  formScroll: { flexGrow: 1, justifyContent: 'center', alignItems: 'center', padding: spacing.xxl },
  formCol: { width: '100%', maxWidth: 480, gap: spacing.lg },
  headingBlock: { gap: spacing.xs },
  title: { fontSize: 32, lineHeight: 40, fontWeight: '800', color: colors.text, letterSpacing: -0.6 },
  titlePhone: { fontSize: 26, lineHeight: 32 },
  titleOnDark: { color: colors.onInk, marginTop: spacing.md },
  subtitle: { fontSize: t.body.size, lineHeight: t.body.line, color: colors.textMuted },
  formCard: { backgroundColor: colors.surface, borderRadius: radius.xl, borderWidth: 1, borderColor: colors.border, padding: spacing.xl, gap: spacing.md, ...shadow.raised },
  footer: { gap: spacing.sm, alignItems: 'stretch' },
  phoneHero: { paddingHorizontal: spacing.lg, paddingBottom: spacing.xxl + spacing.md, gap: spacing.sm },
  phoneTagline: { fontSize: t.body.size, lineHeight: t.body.line, color: colors.onInkMuted },
  phoneBody: { marginTop: -spacing.xl, paddingHorizontal: spacing.md },
  roleWrap: { gap: spacing.sm },
  roleLabel: { fontSize: t.label.size, lineHeight: t.label.line, fontWeight: '600', color: colors.text },
  roleRow: { flexDirection: 'row', gap: spacing.md },
  roleCol: { flexDirection: 'column' },
  roleCard: { minHeight: touchTarget * 2, padding: spacing.md, gap: spacing.xs, borderRadius: radius.lg, borderWidth: 2, borderColor: colors.border, backgroundColor: colors.surface },
  roleCardRow: { flex: 1, flexBasis: 0 },
  roleCardHover: { borderColor: colors.accentTint, backgroundColor: colors.canvas },
  roleCardOn: { borderColor: colors.accent, backgroundColor: colors.accentTint, ...shadow.card },
  roleCheck: { position: 'absolute', top: spacing.sm, right: spacing.sm, width: 22, height: 22, borderRadius: 11, borderWidth: 2, borderColor: colors.borderStrong, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.surface },
  roleCheckOn: { borderColor: colors.accent, backgroundColor: colors.accent },
  roleIcon: { width: 44, height: 44, borderRadius: radius.md, backgroundColor: colors.accentTint, alignItems: 'center', justifyContent: 'center', marginBottom: spacing.xs },
  roleIconOn: { backgroundColor: colors.accent },
  roleTitle: { fontSize: t.subtitle.size, lineHeight: t.subtitle.line, fontWeight: '700', color: colors.text },
  roleTitleOn: { color: colors.accentOnTint },
  roleBody: { fontSize: t.caption.size, lineHeight: t.caption.line, color: colors.textMuted },
  error: { fontSize: t.caption.size, lineHeight: t.caption.line, color: colors.danger, fontWeight: '600' },
});
