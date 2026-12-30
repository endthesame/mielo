import { useEffect, useRef, useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import Button from '../components/Button';
import { deckRepository } from '../database/deck-repository';
import { readWidgets, saveWidgets } from '../database/widget-repository';
import type { Deck } from '../decks/deck';
import { DeckRings } from '../decks/deck-cover';
import { deckPaper } from '../decks/deck-palette';
import { useTranslation } from '../i18n/use-translation';
import { colors, radius, spacing } from '../theme';
import { refreshWidgets, widgetsAvailable } from '../widgets/publisher';
import { currentSlot, defaults, intervals, type DisplayOptions, type WidgetFormat, type Snapshot, type WidgetSettings as Preferences } from '../widgets/rotation';
import type { SettingsProps } from './SettingsPage';
import SettingsPicker from './SettingsPicker';
import SettingsToggle from './SettingsToggle';
import { settingsStyles as ui } from './settings-styles';

const formats = ['wide', 'square', 'lockScreen'] as const;
const labels = { wide: 'Wide', square: 'Square', lockScreen: 'Lock Screen' } as const;

function Preview({ snapshot, format, translate }: { snapshot: Snapshot | null; format: WidgetFormat; translate: boolean }) {
  const t = useTranslation();
  const word = snapshot ? currentSlot(snapshot, Date.now() / 1000).word : null;
  const lock = format === 'lockScreen';
  const square = format === 'square';
  const paper = snapshot ? '#' + snapshot.paper.toString(16).padStart(6, '0') : deckPaper('', 'sage').paper;
  const color = lock ? colors.coverText : snapshot ? '#' + snapshot.ink.toString(16).padStart(6, '0') : colors.primary;
  return <View style={styles.stage}>
    <View style={[styles.preview, square && styles.square, lock && styles.lock,
      { backgroundColor: lock ? colors.primaryDark : paper }]}>
      {format === 'wide' && <DeckRings compact ink={color} glyph={snapshot?.glyph ?? '한'} />}
      {!lock && <Text style={[styles.header, { color }, square ? styles.center : styles.ringInset]}
        numberOfLines={1}>{snapshot?.name ?? 'Mielo'}</Text>}
      <Text numberOfLines={lock ? 1 : 3} style={[styles.word, square && styles.center, format === 'wide' && styles.ringInset, { color, fontSize: lock ? 16 : square ? 18 : 22 }]}>
        {word?.text ?? '기억하다'}
      </Text>
      {translate && <Text numberOfLines={lock ? 1 : 3} style={[{ color, fontSize: square || lock ? 14 : 16 }, square && styles.center]}>
        {word?.translation ?? t('remember')}
      </Text>}
      {format === 'wide' && word?.example && <>
        <Text numberOfLines={2} style={{ color, marginTop: 4 }}>{word.example}</Text>
        {translate && !!word.meaning && <Text numberOfLines={1} style={ui.caption}>{word.meaning}</Text>}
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
  const [format, setFormat] = useState<WidgetFormat>('wide');
  const lock = format === 'lockScreen';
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
      if (next.deckId !== prefs.deckId) setSnapshot(null);
      setSnapshot(await refreshWidgets());
    } catch { setError(true); }
    finally { saving.current = false; setBusy(false); onBusyChange(false); }
  }

  const options = prefs.display[format];
  function updateDisplay(patch: Partial<DisplayOptions>) {
    void change({ ...prefs, display: { ...prefs.display, [format]: { ...options, ...patch } } });
  }

  if (!widgetsAvailable) return <Text style={ui.caption}>{t('Widgets require a new iOS build.')}</Text>;
  if (error) return <View style={ui.section}>
    <Text style={ui.error}>{t('Couldn’t update widgets.')}</Text>
    <Button title={t('Try again')} onPress={() => setAttempt(x => x + 1)} />
  </View>;
  if (!decks) return <Text style={ui.caption}>{t('Loading…')}</Text>;
  const durations = [t('30 minutes'), t('1 hour'), t('3 hours'), t('24 hours')];
  const largeText = fontScale > 1.35;
  return <>
    <View style={ui.section}>
      <Text style={ui.heading} accessibilityRole="header">{t('Widget settings')}</Text>
      <View style={ui.card}>
        <View style={[styles.tabs, largeText && styles.stacked]}>
          {formats.map(tab => <Pressable key={tab} accessibilityRole="tab"
            accessibilityState={{ selected: tab === format }} onPress={() => setFormat(tab)}
            style={[styles.tab, !largeText && styles.inlineTab, tab === format && styles.selected]}>
            <Text style={[ui.label, styles.center]}>{t(labels[tab])}</Text>
          </Pressable>)}
        </View>
        <Preview snapshot={options.fit ? null : snapshot} format={format} translate={options.translate} />
        <Text style={[ui.caption, styles.center]}>{!snapshot || options.fit ? t('Sample card') : lock && !prefs.lock
          ? t('Preview only · Lock Screen is off') : t('Preview')}</Text>
        {!!prefs.deckId && <>
          <View style={styles.divider} />
          {lock && <>
            <SettingsToggle label={t('Show words on Lock Screen')} stacked={largeText}
              value={prefs.lock} disabled={busy} onValueChange={value => void change({ ...prefs, lock: value })} />
            <Text style={ui.caption}>{t('Others may see your words. iOS can delay changes. Remove the widget to hide it immediately.')}</Text>
          </>}
          {(!lock || prefs.lock) && <>
            <SettingsToggle label={t('Show translation')} stacked={largeText}
              value={options.translate} disabled={busy} onValueChange={translate => updateDisplay({ translate })} />
            <View style={styles.divider} />
            <Text style={ui.label}>{t('Text length')}</Text>
            <SettingsPicker label={t('Text length')} expanded={largeText}
              value={options.fit ? 'fit' : 'all'} disabled={busy}
              options={[{ value: 'fit', label: t('Only words that fit') }, { value: 'all', label: t('No limit') }]}
              onChange={value => updateDisplay({ fit: value === 'fit' })} />
            <Text style={ui.caption}>{options.fit
              ? t('If the word or visible translation doesn’t fit, this widget shows another word.')
              : t('Long words and translations are shortened with an ellipsis (…).')}</Text>
          </>}
        </>}
      </View>
    </View>
    <View style={ui.section}>
      <Text style={ui.heading} accessibilityRole="header">{t('For all widgets')}</Text>
      <View style={ui.card}>
        <Text style={ui.label}>{t('Deck')}</Text>
        {!decks.length ? <Text style={ui.caption}>{t('Create a deck to show words here.')}</Text> :
          <SettingsPicker label={t('Deck')} expanded={false} disabled={busy} value={prefs.deckId}
            options={[{ value: '', label: t('Off') }, ...decks.map(deck => ({ value: deck.id, label: deck.name }))]}
            onChange={deckId => void change({ ...prefs, deckId, lock: false })} />}
        {!!prefs.deckId && <>
          {!snapshot && !busy && <Text style={ui.caption}>{t('No words yet')}</Text>}
          <View style={styles.divider} />
          <Text style={ui.label}>{t('Change word every')}</Text>
          <SettingsPicker expanded={largeText} label={t('Change word every')} value={String(prefs.minutes)}
            options={intervals.map((n, i) => ({ value: String(n), label: durations[i] }))} disabled={busy}
            onChange={value => void change({ ...prefs, minutes: intervals.find(n => String(n) === value) ?? 60 })} />
          <Text style={ui.caption}>{t('All widgets follow the same schedule. Timing depends on iOS.')}</Text>
        </>}
      </View>
    </View>
    <Button variant="text" title={t('How to add a widget')} onPress={() => Alert.alert(
      lock ? t('Lock Screen') : t('Home Screen'), lock
        ? t('Touch and hold the Lock Screen, tap Customize, then tap below the clock and choose Mielo.')
        : t('Touch and hold the Home Screen, tap Edit, then Add Widget. Choose Mielo and swipe to select a size.'))} />
  </>;
}

const styles = StyleSheet.create({
  tabs: { flexDirection: 'row', backgroundColor: colors.primarySoft, padding: 3, borderRadius: radius.input },
  divider: { height: StyleSheet.hairlineWidth, backgroundColor: colors.border, marginVertical: spacing.xxs },
  stacked: { flexDirection: 'column' },
  inlineTab: { flex: 1 },
  tab: { justifyContent: 'center', minHeight: 44, padding: spacing.xxs },
  selected: { backgroundColor: colors.surface, borderRadius: radius.input - 2 },
  center: { textAlign: 'center' },
  stage: { minHeight: 168, justifyContent: 'center' },
  preview: { overflow: 'hidden', minHeight: 158, justifyContent: 'center', borderRadius: radius.card, padding: spacing.md, gap: 3 },
  square: { alignSelf: 'center', width: 168, minHeight: 168 },
  lock: { alignSelf: 'center', width: 186, minHeight: 84 },
  header: { fontSize: 13, fontWeight: '500', marginBottom: 5 },
  ringInset: { paddingRight: 76 },
  word: { fontWeight: '700' },
});
