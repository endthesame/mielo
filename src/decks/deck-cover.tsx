import { StyleSheet, Text, View } from 'react-native';
import { useTranslation } from '../i18n/use-translation';
import { colors, fontSize, radius, spacing } from '../theme';

export default function DeckCover({ title, language, wordCount, korean }: {
  title: string; language?: string; wordCount?: number; korean?: boolean;
}) {
  const t = useTranslation();
  return <View style={styles.cover}>
    {korean && <View pointerEvents="none" style={styles.art} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <View style={styles.orbit} />
      <View style={[styles.paper, styles.lowerPaper]} />
      <View style={[styles.paper, styles.upperPaper]}><Text style={styles.glyph}>한</Text></View>
      <View style={styles.sun} />
    </View>}
    <View style={[styles.text, korean && styles.withArt]}>
      {language && <Text style={styles.meta}>{language}</Text>}
      <Text accessibilityRole="header" style={styles.title}>{title}</Text>
      {wordCount !== undefined && <Text style={styles.meta}>{t("Cards in deck: {count}", { count: wordCount })}</Text>}
    </View>
  </View>;
}

const styles = StyleSheet.create({
  cover: { backgroundColor: colors.primary, borderRadius: radius.card, overflow: 'hidden', padding: spacing.lg, minHeight: 140, justifyContent: 'center' },
  text: { gap: spacing.xs },
  withArt: { paddingEnd: 84 },
  title: { color: colors.surface, fontSize: 28, fontWeight: '800', letterSpacing: -0.75 },
  meta: { color: colors.coverText, fontSize: fontSize.caption, fontWeight: '500' },
  art: { position: 'absolute', bottom: -8, end: 4, width: 106, height: 110 },
  orbit: { position: 'absolute', top: 4, end: -16, width: 105, height: 105, borderWidth: 1, borderColor: colors.coverLine, borderRadius: radius.round },
  paper: { position: 'absolute', width: 59, height: 79, borderRadius: 9, alignItems: 'center', justifyContent: 'center', borderWidth: 1 },
  lowerPaper: { top: 24, end: 20, backgroundColor: colors.coverShade, borderColor: colors.coverLine, transform: [{ rotate: '17deg' }] },
  upperPaper: { top: 24, end: 26, backgroundColor: colors.softBlue, borderColor: colors.surface, transform: [{ rotate: '-10deg' }] },
  glyph: { color: colors.primaryDark, fontSize: 30, fontWeight: '800' },
  sun: { position: 'absolute', top: 12, end: 5, width: 25, height: 25, borderRadius: radius.round, backgroundColor: colors.coverAccent },
});
