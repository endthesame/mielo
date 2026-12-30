import { useEffect } from 'react';
import Animated, { ReduceMotion, useAnimatedStyle, useSharedValue, withTiming, type SharedValue } from 'react-native-reanimated';
import { StyleSheet, Text, View } from 'react-native';
import { useInterfaceLanguage, useTranslation } from '../i18n/use-translation';
import { languageName } from '../languages/languages';
import { colors, fontSize, radius, spacing } from '../theme';
import { languageGlyph } from './language-glyph';
import { deckPaper, type DeckColor } from './deck-palette';

const coverRingSizes = [86, 116, 146, 176] as const;
const reviewRingSizes = [52, 70, 88, 106] as const;

export function DeckStamp({ id, color, language }: { id: string; color?: DeckColor | null; language: string }) {
  const { paper, ink } = deckPaper(id, color);
  return <View style={[styles.stamp, { backgroundColor: paper, borderColor: ink + '40' }]}
    accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
    <Text style={[styles.initial, { color: ink }]} allowFontScaling={false}>
      {languageGlyph(language) ?? language.slice(0, 2).toUpperCase()}
    </Text>
  </View>;
}

type Props = {
  title: string;
  deckId?: string;
  color?: DeckColor | null;
  languageCode?: string;
  wordCount?: number;
  roundSize?: number;
  progress?: number | null;
};

export default function DeckCover({ title, deckId = '', color, languageCode, wordCount, roundSize, progress }: Props) {
  const t = useTranslation();
  const locale = useInterfaceLanguage();
  const { paper, ink } = deckPaper(deckId, color);
  const review = roundSize !== undefined;
  return <View style={[styles.cover, { backgroundColor: paper, borderColor: ink + '35' }, review && styles.review]}>
    <DeckRings ink={ink} compact={review} progress={progress}
      glyph={languageCode && (languageGlyph(languageCode) ?? languageCode.slice(0, 2).toUpperCase())} />
    {languageCode && <Text style={[styles.meta, review && { paddingEnd: 52, minHeight: 44 }, { color: ink }]}>{languageName(languageCode, locale)}</Text>}
    <Text accessibilityRole={review ? undefined : 'header'} numberOfLines={review ? 2 : undefined}
      style={[styles.title, review && styles.shortTitle]}>{title}</Text>
    {wordCount !== undefined && <Text style={[styles.meta, { color: ink }]}>{t("Cards in deck: {count}", { count: wordCount })}</Text>}
    {review && <Text style={[styles.action, { color: ink }]}>{t("Start review")} · {roundSize.toLocaleString(locale)} →</Text>}
  </View>;
}

export function DeckRings({ ink, glyph, compact, progress }: {
  ink: string; glyph?: string; compact: boolean; progress?: number | null;
}) {
  const ringSizes = compact ? reviewRingSizes : coverRingSizes;
  return <View pointerEvents="none" style={[styles.art, compact && styles.reviewArt]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
    {progress != null && <ProgressRing progress={progress} ink={ink} size={ringSizes[0]} strokeWidth={compact ? 2 : 3} />}
    {ringSizes.map(size =>
      <View key={size} style={[styles.ring, { width: size, height: size, borderColor: ink + '32' }]} />)}
    {glyph && <Text allowFontScaling={false} style={[styles.glyph, compact && styles.reviewGlyph, { color: ink }]}>
      {glyph}
    </Text>}
  </View>;
}

// Rotate a clipped semicircle into each half of the innermost ripple.
function ArcHalf({ value, left, ink, size, strokeWidth }: {
  value: SharedValue<number>; left: boolean; ink: string; size: number; strokeWidth: number;
}) {
  const half = size / 2;
  const offset = left ? 0 : half;
  const maskSize = { width: half, height: size };
  const circleSize = { width: size, height: size };
  const motion = useAnimatedStyle(() => {
    const degrees = Math.min(180, Math.max(0, value.get() * 360 - (left ? 180 : 0)));
    return { transform: [{ rotate: `${degrees}deg` }] };
  });
  return <View style={[styles.arcMask, maskSize, { left: offset }]}>
    <Animated.View style={[circleSize, { left: -offset }, motion]}>
      <View style={[styles.arcMask, maskSize, { right: offset }]}>
        <View style={[circleSize, { left: offset - half, borderColor: ink, borderRadius: half, borderWidth: strokeWidth }]} />
      </View>
    </Animated.View>
  </View>;
}

function ProgressRing({ progress, ink, size, strokeWidth }: { progress: number; ink: string; size: number; strokeWidth: number }) {
  const value = useSharedValue(progress);
  useEffect(() => {
    value.set(withTiming(progress, { duration: 420, reduceMotion: ReduceMotion.System }));
  }, [progress, value]);
  return <View style={{ position: 'absolute', width: size, height: size, opacity: 0.78 }}>
    <ArcHalf value={value} left={false} ink={ink} size={size} strokeWidth={strokeWidth} />
    <ArcHalf value={value} left ink={ink} size={size} strokeWidth={strokeWidth} />
  </View>;
}

const styles = StyleSheet.create({
  cover: { overflow: 'hidden', borderWidth: 1, borderRadius: radius.card, padding: spacing.lg,
    paddingEnd: 106, gap: 6, minHeight: 128, justifyContent: 'center' },
  review: { flex: 1, padding: spacing.md, paddingEnd: spacing.md, minHeight: 174 },
  title: { color: colors.text, fontSize: 26, fontWeight: '700', letterSpacing: -0.65 },
  shortTitle: { marginTop: spacing.sm, fontSize: 21, letterSpacing: -0.4 },
  meta: { fontSize: fontSize.caption, fontWeight: '500' },
  action: { fontSize: 15, fontWeight: '700', marginTop: 'auto', paddingTop: spacing.xs },
  art: { position: 'absolute', right: -34, top: -20, width: 176, height: 176, alignItems: 'center', justifyContent: 'center' },
  reviewArt: { right: -19, width: reviewRingSizes[3], height: reviewRingSizes[3] },
  arcMask: { position: 'absolute', overflow: 'hidden' },
  ring: { position: 'absolute', borderRadius: radius.round, borderWidth: 1 },
  glyph: { fontSize: 38, fontWeight: '600', transform: [{ rotate: '-9deg' }] },
  reviewGlyph: { fontSize: 23 },
  stamp: { width: 40, height: 48, borderRadius: 8, borderWidth: 1, alignItems: 'center', justifyContent: 'center',
    shadowColor: colors.text, shadowOpacity: 0.13, shadowOffset: { width: 1, height: 2 }, shadowRadius: 1 },
  initial: { fontSize: fontSize.heading, fontWeight: '600' },
});
