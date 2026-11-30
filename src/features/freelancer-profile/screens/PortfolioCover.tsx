import { useEffect, useState } from 'react';
import { Image, StyleSheet, Text, View } from 'react-native';

import { getMediaUrl, type MediaInfo } from '../portfolioRepository';
import { GradientSurface, Icon } from '@/components';
import { colors, radius, spacing, type as t } from '@/theme/tokens';

const FALLBACKS = ['brand', 'electric', 'sunrise'] as const;

/**
 * The cover of a work sample in the gallery: the first attached image (through a short-lived signed URL from the
 * private bucket; the URL is held in memory only and never logged), or a branded tile when there is no image or it
 * cannot be opened. Decorative: the card's title carries the meaning.
 */
export function PortfolioCover({ media, index, height = 160 }: { media: MediaInfo[]; index: number; height?: number }) {
  const image = media.find((m) => m.kind === 'image');
  const [loaded, setLoaded] = useState<{ id: string; uri: string } | null>(null);
  const uri = image && loaded?.id === image.id ? loaded.uri : null;
  useEffect(() => {
    let alive = true;
    if (!image) return;
    getMediaUrl(image.path)
      .then((u) => alive && setLoaded({ id: image.id, uri: u }))
      .catch(() => undefined); // the branded tile stays
    return () => {
      alive = false;
    };
  }, [image]);
  const docs = media.filter((m) => m.kind === 'document').length;
  return (
    <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={[styles.wrap, { height }]}>
      {uri ? (
        <Image source={{ uri }} style={styles.img} resizeMode="cover" />
      ) : (
        <GradientSurface name={FALLBACKS[index % FALLBACKS.length]} style={styles.fallback}>
          <View style={styles.glyph}><Icon name={docs ? 'cv' : 'portfolio'} size={28} color={colors.onInk} /></View>
        </GradientSurface>
      )}
      {media.length ? (
        <View style={styles.count}>
          <Icon name="files" size={12} color={colors.onInk} />
          <Text style={styles.countText}>{String(media.length)}</Text>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { borderRadius: radius.md, overflow: 'hidden', backgroundColor: colors.surfaceMuted, marginHorizontal: -spacing.xs, marginTop: -spacing.xs },
  img: { width: '100%', height: '100%' },
  fallback: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  glyph: { width: 56, height: 56, borderRadius: 28, backgroundColor: colors.inkSoft, alignItems: 'center', justifyContent: 'center', opacity: 0.9 },
  count: { position: 'absolute', right: spacing.sm, bottom: spacing.sm, flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: spacing.sm, paddingVertical: 2, borderRadius: radius.pill, backgroundColor: colors.overlay },
  countText: { fontSize: t.caption.size, lineHeight: t.caption.line, fontWeight: '700', color: colors.onInk },
});
