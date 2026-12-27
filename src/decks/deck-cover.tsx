import { StyleSheet, Text, View } from 'react-native';
import { useInterfaceLanguage, useTranslation } from '../i18n/use-translation';
import { languageName } from '../languages/languages';
import { colors, fontSize, radius, spacing } from '../theme';
import { languageGlyph } from './language-glyph';
import { deckPaper, type DeckColor } from './deck-palette';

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
  due?: number;
};

export default function DeckCover({ title, deckId = '', color, languageCode, wordCount, due }: Props) {
  const t = useTranslation();
  const locale = useInterfaceLanguage();
  const { paper, ink } = deckPaper(deckId, color);
  const review = due !== undefined;
  return <View style={[styles.cover, { backgroundColor: paper, borderColor: ink + '35' }, review && styles.review]}>
    <View pointerEvents="none" style={[styles.art, review && styles.reviewArt]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      {[86, 116, 146, 176].map(size =>
        <View key={size} style={[styles.ring, { width: size, height: size, borderColor: ink + '32' }]} />)}
      {languageCode && <Text allowFontScaling={false} style={[styles.glyph, review && styles.reviewGlyph, { color: ink }]}>
        {languageGlyph(languageCode) ?? languageCode.slice(0, 2).toUpperCase()}
      </Text>}
    </View>
    {languageCode && <Text style={[styles.meta, review && { paddingEnd: 40 }, { color: ink }]}>{languageName(languageCode, locale)}</Text>}
    <Text accessibilityRole={review ? undefined : 'header'} numberOfLines={review ? 2 : undefined}
      style={[styles.title, review && styles.shortTitle]}>{title}</Text>
    {wordCount !== undefined && <Text style={[styles.meta, { color: ink }]}>{t("Cards in deck: {count}", { count: wordCount })}</Text>}
    {review && <Text style={[styles.action, { color: ink }]}>{t("Start review")} · {due.toLocaleString(locale)} →</Text>}
  </View>;
}

const styles = StyleSheet.create({
  cover: { overflow: 'hidden', borderWidth: 1, borderRadius: radius.card, padding: spacing.lg,
    paddingEnd: 96, gap: 6, minHeight: 128, justifyContent: 'center' },
  review: { flex: 1, padding: spacing.md, paddingEnd: spacing.md, minHeight: 174 },
  title: { color: colors.text, fontSize: 26, fontWeight: '700', letterSpacing: -0.65 },
  shortTitle: { marginTop: spacing.sm, fontSize: 21, letterSpacing: -0.4 },
  meta: { fontSize: fontSize.caption, fontWeight: '500' },
  action: { fontSize: 15, fontWeight: '700', marginTop: 'auto', paddingTop: spacing.xs },
  art: { position: 'absolute', right: -44, top: -20, width: 176, height: 176, alignItems: 'center', justifyContent: 'center' },
  reviewArt: { top: -62, right: -58, transform: [{ scale: 0.72 }] },
  reviewGlyph: { fontSize: 34 },
  ring: { position: 'absolute', borderRadius: radius.round, borderWidth: 1 },
  glyph: { fontSize: 38, fontWeight: '600', transform: [{ rotate: '-9deg' }] },
  stamp: { width: 40, height: 48, borderRadius: 8, borderWidth: 1, alignItems: 'center', justifyContent: 'center',
    shadowColor: colors.text, shadowOpacity: 0.13, shadowOffset: { width: 1, height: 2 }, shadowRadius: 1 },
  initial: { fontSize: fontSize.heading, fontWeight: '600' },
});
