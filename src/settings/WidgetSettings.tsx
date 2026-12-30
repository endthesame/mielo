import { useEffect, useRef, useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import Button from '../components/Button';
import { deckRepository } from '../database/deck-repository';
import { readWidgets, saveWidgets } from '../database/widget-repository';
import type { Deck } from '../decks/deck';
import { deckPaper } from '../decks/deck-palette';
import { useTranslation } from '../i18n/use-translation';
import { colors, radius, spacing } from '../theme';
import { refreshWidgets, widgetsAvailable } from '../widgets/publisher';
import { currentSlot, defaults, intervals, type Snapshot, type WidgetSettings as Preferences } from '../widgets/rotation';
import type { SettingsProps } from './SettingsPage';
import SettingsPicker from './SettingsPicker';
import SettingsToggle from './SettingsToggle';
import { settingsStyles as ui } from './settings-styles';

const formats = ['Wide', 'Square', 'Lock Screen'] as const;
type Format = typeof formats[number];

function Preview({ snapshot, format, translate }: { snapshot: Snapshot | null; format: Format; translate: boolean }) {
  const t = useTranslation();
  const word = snapshot ? currentSlot(snapshot, Date.now() / 1000).word : null;
  const lock = format === 'Lock Screen';
  const square = format === 'Square';
  const paper = snapshot ? '#' + snapshot.paper.toString(16).padStart(6, '0') : deckPaper('', 'sage').paper;
  const color = lock ? colors.coverText : snapshot ? '#' + snapshot.ink.toString(16).padStart(6, '0') : colors.primary;
  return <View style={styles.stage}>
    <View style={[styles.preview, square && styles.square, lock && styles.lock,
      { backgroundColor: lock ? colors.primaryDark : paper }]}>
      {!lock && <View style={styles.header}>
        <Text style={[{ color, flex: 1 }, square && styles.center]} numberOfLines={1}>{snapshot?.name ?? 'Mielo'}</Text>
        {!square && <Text style={{ color }} accessible={false}>{snapshot?.glyph ?? '한'}</Text>}
      </View>}
      <Text numberOfLines={lock ? 1 : 3} style={[styles.word, square && styles.center, { color, fontSize: lock ? 16 : square ? 18 : 22 }]}>
        {word?.text ?? '기억하다'}
      </Text>
      {(!lock || translate) && <Text numberOfLines={lock ? 1 : 3} style={[{ color, fontSize: square || lock ? 14 : 16 }, square && styles.center]}>
        {word?.translation ?? t('remember')}
      </Text>}
      {format === 'Wide' && word?.example && <>
        <Text numberOfLines={2} style={{ color, marginTop: 4 }}>{word.example}</Text>
        {!!word.meaning && <Text numberOfLines={1} style={ui.caption}>{word.meaning}</Text>}
      </>}
    </View>
  </View>;
}

export default function WidgetSettings({ onBusyChange }: SettingsProps) {
  const t = useTranslation();
  const { fontScale } = useWindowDimensions();
  const [prefs, setPrefs] = useState(defaults);
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [decks, setDecks] = useState<Deck[]>();
  const [format, setFormat] = useState<Format>('Wide');
  const lock = format === 'Lock Screen';
  const [error, setError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [busy, setBusy] = useState(false);
  const saving = useRef(false);

  useEffect(() => {
    let active = true;
    setError(false);
    Promise.all([deckRepository.list(), readWidgets(), refreshWidgets()]).then(([list, settings, data]) => {
      if (!active) return;
      setDecks(list);
      setPrefs(list.some(d => d.id === settings.deckId) ? settings : defaults);
      setSnapshot(data);
    }).catch(() => { if (active) setError(true); });
    return () => { active = false; };
  }, [attempt]);

  async function change(next: Preferences) {
    if (saving.current) return;
    saving.current = true;
    setBusy(true);
    onBusyChange(true);
    try {
      await saveWidgets(next);
      setPrefs(next);
      setSnapshot(null);
      setSnapshot(await refreshWidgets());
    } catch { setError(true); }
    finally { saving.current = false; setBusy(false); onBusyChange(false); }
  }

  if (!widgetsAvailable) return <Text style={ui.caption}>{t('Widgets require a new iOS build.')}</Text>;
  if (error) return <View style={ui.section}>
    <Text style={ui.error}>{t('Couldn’t update widgets.')}</Text>
    <Button title={t('Try again')} onPress={() => setAttempt(x => x + 1)} />
  </View>;
  if (!decks) return <Text style={ui.caption}>{t('Loading…')}</Text>;
  const labels = [t('30 minutes'), t('1 hour'), t('3 hours'), t('24 hours')];
  return <>
    <View style={ui.section}>
      <View style={[styles.tabs, fontScale > 1.35 && { flexDirection: 'column' }]}>
        {formats.map(tab => <Pressable key={tab} accessibilityRole="tab"
          accessibilityState={{ selected: tab === format }} onPress={() => setFormat(tab)}
          style={[styles.tab, tab === format && styles.selected]}>
          <Text style={[ui.label, styles.center]}>{t(tab)}</Text>
        </Pressable>)}
      </View>
      <Preview snapshot={lock && prefs.fitLock ? null : snapshot} format={format} translate={prefs.translate} />
      <Text style={[ui.caption, styles.center]}>{!snapshot || (lock && prefs.fitLock) ? t('Sample card') : lock && !prefs.lock
        ? t('Preview only · Lock Screen is off') : t('Preview')}</Text>
    </View>
    <View style={ui.section}>
      <Text style={ui.heading}>{t('Deck')}</Text>
      {!decks.length ? <Text style={ui.caption}>{t('Create a deck to show words here.')}</Text> :
        <SettingsPicker label={t('Deck')} expanded={false} disabled={busy} value={prefs.deckId}
          options={[{ value: '', label: t('Off') }, ...decks.map(deck => ({ value: deck.id, label: deck.name }))]}
          onChange={deckId => void change({ ...prefs, deckId, lock: false })} />}
      {!!prefs.deckId && !snapshot && !busy && <Text style={ui.caption}>{t('No words yet')}</Text>}
    </View>
    {!!prefs.deckId && <>
      <View style={ui.section}>
        <Text style={ui.heading}>{t('Change word every')}</Text>
        <SettingsPicker expanded={fontScale > 1.35} label={t('Change word every')} value={String(prefs.minutes)}
          options={intervals.map((n, i) => ({ value: String(n), label: labels[i] }))} disabled={busy}
          onChange={value => void change({ ...prefs, minutes: intervals.find(n => String(n) === value) ?? 60 })} />
        <Text style={ui.caption}>{t('Both widgets follow the same schedule. Timing depends on iOS.')}</Text>
      </View>
      <View style={ui.section}>
        <View style={ui.card}>
          <SettingsToggle label={t('Show words on Lock Screen')} stacked={fontScale > 1.35}
            value={prefs.lock} disabled={busy} onValueChange={value => { setFormat('Lock Screen'); void change({ ...prefs, lock: value }); }} />
          {prefs.lock && <SettingsToggle label={t('Show translation')} stacked={fontScale > 1.35}
            value={prefs.translate} disabled={busy} onValueChange={translate => { setFormat('Lock Screen'); void change({ ...prefs, translate }); }} />}
        </View>
        {prefs.lock && <>
          <Text style={ui.heading}>{t('Lock Screen text length')}</Text>
          <SettingsPicker label={t('Lock Screen text length')} expanded={fontScale > 1.35}
            value={prefs.fitLock ? 'fit' : 'all'} disabled={busy}
            options={[{ value: 'fit', label: t('Only words that fit') }, { value: 'all', label: t('No limit') }]}
            onChange={value => { setFormat('Lock Screen'); void change({ ...prefs, fitLock: value === 'fit' }); }} />
          <Text style={ui.caption}>{prefs.fitLock
            ? t('If the word or visible translation doesn’t fit, only the Lock Screen shows a different word.')
            : t('Long words and translations are shortened with an ellipsis (…).')}</Text>
        </>}
        <Text style={ui.caption}>{t('Others may see your words. iOS can delay changes. Remove the widget to hide it immediately.')}</Text>
      </View>
    </>}
    <Button variant="text" title={t('How to add a widget')} onPress={() => Alert.alert(
      lock ? t('Lock Screen') : t('Home Screen'), lock
        ? t('Touch and hold the Lock Screen, tap Customize, then tap below the clock and choose Mielo.')
        : t('Touch and hold the Home Screen, tap Edit, then Add Widget. Choose Mielo and swipe to select a size.'))} />
  </>;
}

const styles = StyleSheet.create({
  tabs: { flexDirection: 'row', backgroundColor: colors.primarySoft, padding: 3, borderRadius: radius.input },
  tab: { flex: 1, justifyContent: 'center', minHeight: 44, padding: spacing.xxs },
  selected: { backgroundColor: colors.surface, borderRadius: radius.input - 2 },
  center: { textAlign: 'center' },
  stage: { minHeight: 168, justifyContent: 'center' },
  preview: { minHeight: 158, justifyContent: 'center', borderRadius: radius.card, padding: spacing.md, gap: 3 },
  square: { alignSelf: 'center', width: 168, minHeight: 168 },
  lock: { alignSelf: 'center', width: 186, minHeight: 84 },
  header: { flexDirection: 'row', gap: spacing.xs, marginBottom: 5 },
  word: { fontWeight: '700' },
});
