import type { ReactNode } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, View } from 'react-native';

import { Breadcrumbs, type Crumb } from './Breadcrumbs';
import { FadeIn, webMotion } from './Motion';
import { HomeLink } from '@/brand/HomeLink';
import { WorkolaLogo } from '@/brand/WorkolaLogo';
import { useAppearance } from '@/theme/appearance';
import { useBreakpoint } from '@/shell/useBreakpoint';
import { colors, gutter, spacing, type as t, widths } from '@/theme/tokens';

type Props = {
  title: string;
  subtitle?: string;
  /** Scroll the content (default true). */
  scroll?: boolean;
  /** Optional actions rendered beside the title. */
  actions?: ReactNode;
  /**
   * wide: dashboards, list + detail and grids (uses desktop space); page: standard workspace width; reading/form: a
   * readable column for long text and forms; narrow: auth-style centred column.
   */
  width?: 'wide' | 'page' | 'reading' | 'form' | 'narrow';
  /** A short overline above the title (context such as the role area or the parent page). */
  eyebrow?: string;
  /** Show the product wordmark above the title (signed-out screens, which have no app shell). */
  brand?: boolean;
  /** Replace the default title block with a custom header (e.g. a dashboard hero). It must contain the page heading. */
  header?: ReactNode;
  /** Breadcrumb trail for nested pages (parents as links, the current page last). */
  crumbs?: Crumb[];
  children?: ReactNode;
};

/**
 * Page container: wordmark (optional), title, supporting text, responsive gutters, a readable max width and
 * scrolling content. Titles are 24px on phones and 28px on larger screens.
 */
export function Screen({ title, subtitle, scroll = true, actions, width = 'page', brand = false, eyebrow, header, crumbs, children }: Props) {
  const breakpoint = useBreakpoint();
  const look = useAppearance().current;
  const dense = look.density === 'compact';
  // Wide content (Theme Studio) and the Workspace preset widen workspace pages; reading and form columns stay readable.
  const roomy = breakpoint === 'desktop' && (look.width === 'wide' || look.layout === 'workspace');
  const maxWidth = roomy && width === 'page' ? widths.wide : roomy && width === 'wide' ? widths.full : widths[width];
  const pad = dense ? Math.round(gutter[breakpoint] * 0.75) : gutter[breakpoint];
  const gap = breakpoint === 'phone' || dense ? spacing.lg : spacing.xl;
  const body = (
    <View {...webMotion({ fhShell: '1' })} style={[styles.inner, { maxWidth, padding: pad, gap }]}>
      {brand ? <HomeLink style={styles.brandLink}><WorkolaLogo size={40} /></HomeLink> : null}
      {crumbs ? <Breadcrumbs items={crumbs} /> : null}
      {header ?? (
      <View style={styles.header}>
        <View style={styles.headerText}>
          {eyebrow ? <Text style={styles.eyebrow}>{eyebrow}</Text> : null}
          <Text accessibilityRole="header" style={breakpoint === 'phone' ? styles.title : styles.titleLarge}>{title}</Text>
          {subtitle ? <Text style={styles.subtitle}>{subtitle}</Text> : null}
        </View>
        {actions}
      </View>
      )}
      <FadeIn style={{ gap }}>{children}</FadeIn>
    </View>
  );

  if (!scroll) return <View style={styles.root}>{body}</View>;
  // On iOS the keyboard covers the bottom of the screen, so the content is padded while it is open (Android and web resize the window).
  return (
    <KeyboardAvoidingView style={styles.root} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView style={styles.root} contentContainerStyle={styles.scrollContent} keyboardShouldPersistTaps="handled">
        {body}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.canvas },
  scrollContent: { flexGrow: 1, paddingBottom: spacing.xxl },
  inner: { width: '100%', alignSelf: 'center' },
  brandLink: { alignSelf: 'flex-start' },
  header: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: spacing.md },
  headerText: { flexShrink: 1, flexGrow: 1, gap: spacing.xs },
  title: { fontSize: t.title.size, lineHeight: t.title.line, fontWeight: '800', color: colors.text, letterSpacing: -0.3 },
  titleLarge: { fontSize: t.titleDesktop.size, lineHeight: t.titleDesktop.line, fontWeight: '800', color: colors.text, letterSpacing: -0.5 },
  subtitle: { fontSize: t.body.size, lineHeight: t.body.line, color: colors.textMuted },
  eyebrow: { fontSize: t.overline.size, lineHeight: t.overline.line, fontWeight: '700', color: colors.accentOnTint, textTransform: 'uppercase', letterSpacing: 0.8 },
});
