import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { Rating, type CardInput, type Grade } from 'ts-fsrs';
import { LibraryIcon } from '../decks/library-controls';
import type { Message } from '../i18n/messages';
import { useInterfaceLanguage, useTranslation } from '../i18n/use-translation';
import { colors, fontSize, radius, spacing } from '../theme';
import { scheduleReview } from './scheduler';
import { formatReviewInterval } from './review-interval';

const ratingColors = [colors.dangerSoft, colors.peach, colors.primarySoft, colors.successSoft];

const ratings: { title: Message; value: Grade }[] = [
  { title: "Again", value: Rating.Again },
  { title: "Hard", value: Rating.Hard },
  { title: "Good", value: Rating.Good },
  { title: "Easy", value: Rating.Easy },
];

export default function RatingChoices({ stateJson, saving, onRate }: {
  stateJson: string; saving: boolean; onRate: (rating: Grade) => void;
}) {
  const t = useTranslation();
  const locale = useInterfaceLanguage();
  const { fontScale, width } = useWindowDimensions();
  const compact = fontScale < 1.25 && width >= 365;
  const [helpOpen, setHelpOpen] = useState(false);
  const intervals = useMemo(() => {
    try {
      const now = new Date();
      const state = JSON.parse(stateJson) as CardInput;
      return ratings.map(({ value }) => formatReviewInterval(scheduleReview(state, value, now).card.due, now, locale));
    } catch (error) {
      console.warn('Could not preview review intervals:', error);
      return [];
    }
  }, [stateJson, locale]);

  return <View style={styles.section}>
    <View style={styles.heading}>
      <Text style={styles.prompt} accessibilityRole="header">{t("How easily did you recall the word?")}</Text>
      <Pressable accessibilityRole="button" accessibilityState={{ expanded: helpOpen }}
        accessibilityLabel={t(helpOpen ? "Hide rating guide" : "How to choose a rating")}
        style={({ pressed }) => [styles.help, pressed && styles.pressed]} onPress={() => setHelpOpen((open) => !open)}>
        <LibraryIcon name="questionmark.circle" size={18} />
      </Pressable>
    </View>
    <View style={styles.options}>
      {ratings.map(({ title, value }, index) => {
        const interval = intervals[index];
        return <Pressable key={value} accessibilityRole="button"
          accessibilityLabel={interval ? t("{rating}. Next review in about {interval}", { rating: t(title), interval }) : t(title)}
          accessibilityState={{ disabled: saving, busy: saving }} disabled={saving} onPress={() => onRate(value)}
          style={({ pressed }) => [styles.rating, { backgroundColor: ratingColors[index] }, compact && styles.compact, fontScale >= 2.2 && styles.fullWidth,
            pressed && styles.pressed, saving && styles.disabled]}>
          <Text style={styles.name}>{t(title)}</Text>
          {interval && <Text style={styles.interval}>{interval}</Text>}
        </Pressable>;
      })}
    </View>
    {helpOpen && <View style={styles.guide}>
      <Text style={styles.interval}>{t("Again — forgot · Hard — with effort")}</Text>
      <Text style={styles.interval}>{t("Good — confidently · Easy — effortlessly")}</Text>
    </View>}
  </View>;
}

const styles = StyleSheet.create({
  section: { gap: spacing.xs, marginTop: spacing.sm },
  heading: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing.xxs },
  prompt: { color: colors.text, fontSize: fontSize.body, fontWeight: '600', textAlign: 'center', flexShrink: 1 },
  help: { minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center', borderRadius: radius.round },
  options: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs },
  rating: { flexBasis: '46%', flexGrow: 1, minHeight: 54, paddingVertical: spacing.xs, paddingHorizontal: spacing.xxs, alignItems: 'center', backgroundColor: colors.surface,
    borderWidth: 1, borderColor: colors.border, borderRadius: radius.input, justifyContent: 'center', gap: 2 },
  compact: { flexBasis: 0, minWidth: 0 },
  fullWidth: { flexBasis: '100%' },
  name: { color: colors.text, fontWeight: '700', fontSize: fontSize.caption, textAlign: 'center' },
  interval: { color: colors.muted, fontSize: fontSize.caption, textAlign: 'center', fontVariant: ['tabular-nums'] },
  guide: { paddingHorizontal: spacing.sm, gap: spacing.xs },
  pressed: { opacity: 0.65 },
  disabled: { opacity: 0.55 },
});
