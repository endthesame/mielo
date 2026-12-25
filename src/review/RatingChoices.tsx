import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { Rating, type CardInput, type Grade } from 'ts-fsrs';
import Button from '../components/Button';
import type { Message } from '../i18n/messages';
import { useInterfaceLanguage, useTranslation } from '../i18n/use-translation';
import { colors, fontSize, radius, spacing } from '../theme';
import { scheduleReview } from './scheduler';
import { formatReviewInterval } from './review-interval';

const ratings: { title: Message; value: Grade; color: string }[] = [
  { title: "Again", value: Rating.Again, color: colors.caution },
  { title: "Hard", value: Rating.Hard, color: colors.text },
  { title: "Good", value: Rating.Good, color: colors.text },
  { title: "Easy", value: Rating.Easy, color: colors.text },
];

export default function RatingChoices({ stateJson, saving, onRate }: {
  stateJson: string; saving: boolean; onRate: (rating: Grade) => void;
}) {
  const t = useTranslation();
  const locale = useInterfaceLanguage();
  const { fontScale, width } = useWindowDimensions();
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
    <Text style={styles.prompt} accessibilityRole="header">{t("How easily did you recall the word?")}</Text>
    <View style={styles.options}>
      {ratings.map(({ title, value, color }, index) => {
        const interval = intervals[index];
        return <Pressable key={value} accessibilityRole="button"
          accessibilityLabel={interval ? t("{rating}. Next review in about {interval}", { rating: t(title), interval }) : t(title)}
          accessibilityState={{ disabled: saving, busy: saving }} disabled={saving} onPress={() => onRate(value)}
          style={({ pressed }) => [styles.rating, (fontScale >= 1.5 || width < 330) && styles.fullWidth,
            pressed && styles.pressed, saving && styles.disabled]}>
          <Text style={[styles.name, { color }]}>{t(title)}</Text>
          {interval && <Text style={styles.interval}>{interval}</Text>}
        </Pressable>;
      })}
    </View>
    <Button title={t(helpOpen ? "Hide rating guide" : "How to choose a rating")} variant="text"
      expanded={helpOpen} onPress={() => setHelpOpen((open) => !open)} />
    {helpOpen && <View style={styles.guide}>
      <Text style={styles.interval}>{t("Again — forgot · Hard — with effort")}</Text>
      <Text style={styles.interval}>{t("Good — confidently · Easy — effortlessly")}</Text>
    </View>}
  </View>;
}

const styles = StyleSheet.create({
  section: { gap: spacing.xs, marginTop: spacing.sm },
  prompt: { color: colors.text, fontSize: fontSize.body, fontWeight: '600' },
  options: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs },
  rating: { flexBasis: '46%', flexGrow: 1, minHeight: 54, padding: spacing.sm, backgroundColor: colors.surface,
    borderWidth: 1, borderColor: colors.border, borderRadius: radius.input, justifyContent: 'center', gap: 2 },
  fullWidth: { flexBasis: '100%' },
  name: { fontWeight: '700', fontSize: fontSize.body },
  interval: { color: colors.muted, fontSize: fontSize.caption, fontVariant: ['tabular-nums'] },
  guide: { paddingHorizontal: spacing.sm, gap: spacing.xs },
  pressed: { backgroundColor: colors.softBlue },
  disabled: { opacity: 0.55 },
});
