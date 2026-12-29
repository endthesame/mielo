import { useRouter } from 'expo-router';
import { Alert, StyleSheet, Text, View } from 'react-native';
import Button from '../components/Button';
import { LibraryMenu } from '../decks/library-controls';
import { useInterfaceLanguage, useTranslation } from '../i18n/use-translation';
import { colors, fontSize, spacing } from '../theme';
import { localDay, planRound, type DailyBudget, type QueueCounts, type ReviewStart } from './study-load';

type Queue = { counts: QueueCounts; budget: DailyBudget | null };

export function QueueLabel({ counts, budget }: Queue) {
  const t = useTranslation();
  const locale = useInterfaceLanguage();
  const { available } = planRound(counts, budget);
  if (!counts.due && !available) {
    if (counts.nextAt) {
      const next = new Date(counts.nextAt);
      const today = counts.nextAt < localDay(new Date())[1];
      const time = next.toLocaleString(locale, { hour: 'numeric', minute: '2-digit',
        ...(!today && { month: 'short', day: 'numeric' }) });
      return t('Next review: {time}', { time });
    }
    if (counts.fresh && budget) return t(budget.limit === 0 ? 'New cards paused' : 'Daily new card limit reached');
    if (!budget) return t('unavailable');
    return t('No cards are due right now.');
  }
  const due = t('Due now: {count}', { count: counts.due.toLocaleString(locale) });
  return available ? [due, t('New today: {count}', { count: available.toLocaleString(locale) })].join(' · ') : due;
}

type Props = {
  queue: Queue | null | undefined;
  onStart: (start: ReviewStart) => void;
  onRetry: () => void;
  onDone?: () => void;
  reviewsOnly?: boolean;
  disabled?: boolean;
};

export default function RoundControls({ queue, onStart, onRetry, onDone, reviewsOnly, disabled }: Props) {
  const t = useTranslation();
  const router = useRouter();
  const locale = useInterfaceLanguage();
  if (!queue) return <View>
    <Text style={styles.hint}>{queue === null ? t('Couldn’t load the review queue.') : t('Loading…')}</Text>
    {queue === null && <Button variant="text" title={t('Refresh counts')} onPress={onRetry} />}
    {onDone && <Button title={t('Done')} onPress={onDone} />}
  </View>;
  const { counts, budget } = queue;
  const start = reviewsOnly ? 'reviews' : 'normal';
  const round = planRound(counts, budget, start);
  const all = planRound(counts, budget, 'all').size;
  const reviews = planRound(counts, budget, 'reviews').size;
  const extra = planRound(counts, budget, 'extra').size;
  const exhausted = budget && !round.available && counts.fresh > 0;
  const changeLimit = () => router.push('/settings/study');
  const extraLabel = extra === 1 ? t('One more new card') : t('{count} more new cards', { count: extra });
  const allLabel = t('All available · {count}', { count: all.toLocaleString(locale) });
  function launchAll() {
    if (counts.fresh <= round.available) return onStart('all');
    Alert.alert(allLabel, t('This session includes new cards beyond your daily limit. Your settings will stay the same.'), [
      { text: t('Cancel'), style: 'cancel' }, { text: t('Start review'), onPress: () => onStart('all') },
    ]);
  }
  const actions = [];
  if (reviewsOnly && planRound(counts, budget).size) {
    actions.push({ label: t('Resume regular rounds'), run: () => onStart('normal') });
  } else if (!reviewsOnly && reviews) {
    actions.push({ label: t('Reviews only · {count}', { count: reviews }), run: () => onStart('reviews') });
  }
  if (all > round.size) actions.push({ label: allLabel, run: launchAll });
  if (round.size && exhausted && extra) actions.push({ label: extraLabel, run: () => onStart('extra') });
  actions.push({ label: t('New cards per day'), run: changeLimit });
  return <View style={styles.panel}>
    <View style={styles.row}>
      <View style={styles.copy}>
        {!onDone && <Text style={styles.title}>{t('Spaced repetition')}</Text>}
        <Text style={styles.hint} accessibilityLiveRegion="polite">
          {reviewsOnly ? t('Reviews only · {count}', { count: counts.due }) : <QueueLabel {...queue} />}
        </Text>
      </View>
      <LibraryMenu label={t('Study options')} icon="ellipsis" disabled={disabled} actions={actions} />
    </View>
    {counts.invalid > 0 && <Text style={styles.hint}>{t('Some cards have invalid review data and were skipped.')}</Text>}
    {!budget && <>
      <Text style={styles.hint}>{t('New cards are unavailable until the daily count loads.')}</Text>
      <Button variant="text" title={t('Refresh counts')} onPress={onRetry} disabled={disabled} />
    </>}
    {exhausted && !reviewsOnly && <Text style={styles.hint}>
      {budget.limit === 0 ? (counts.due || counts.nextAt ? t('New cards paused') + ' · ' : '') :
        t('Started today across all decks: {used}', { used: budget.used }) + ' · '}
      {t('Not started here: {count}', { count: counts.unseen.toLocaleString(locale) })}
    </Text>}
    {round.size > 0 && <Button title={t(onDone ? 'Continue' : 'Start review')} align="start"
      badge={{ text: round.size.toLocaleString(locale), accessibilityLabel: t('Start {total} cards, including {new} new', { total: round.size, new: round.fresh }) }}
      disabled={disabled} onPress={() => onStart(start)} />}
    {onDone && <Button title={t('Done')} variant={round.size ? 'text' : 'primary'} onPress={onDone} />}
    {!round.size && exhausted && !reviewsOnly && <Button variant="text" disabled={disabled}
      title={extra ? extraLabel : t('New cards per day')} onPress={extra ? () => onStart('extra') : changeLimit} />}
  </View>;
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  panel: { gap: spacing.xs },
  copy: { flex: 1, gap: spacing.xxs },
  title: { color: colors.text, fontSize: fontSize.body, fontWeight: '700' },
  hint: { color: colors.muted, fontSize: fontSize.caption },
});
