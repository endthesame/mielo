import { Redirect } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { AppState, Keyboard, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import Button from '../../components/Button';
import type { Message } from '../../i18n/messages';
import { useTranslation } from '../../i18n/use-translation';
import { colors, fontSize, radius, spacing } from '../../theme';
import { appleTranslation } from '../../translation/apple-translation';
import type { TranslationAvailability, TranslationJob, TranslationUpdate } from '../../translation/engine';
import { probeSamples } from '../../translation/probe-samples';

const availabilityLabels: Record<TranslationAvailability, Message> = {
  installed: 'Translation languages are installed.',
  downloadRequired: 'iOS needs to download languages. Connect to the internet.',
  unsupported: 'This language pair is unavailable.',
  unavailable: 'Apple Translation requires an iPhone with iOS 18 or later and a current Mielo build.',
  simulator: 'Test Apple Translation on a physical iPhone.',
};

export default function TranslationRoute() {
  return __DEV__ ? <TranslationProbe /> : <Redirect href="/" />;
}

function TranslationProbe() {
  const t = useTranslation();
  const [sample, setSample] = useState(0);
  const [input, setInput] = useState<string>(probeSamples[0].text);
  const [availability, setAvailability] = useState<TranslationAvailability>();
  const [checkingAgain, recheck] = useState(0);
  const [job, setJob] = useState<TranslationJob>();
  const [lastJob, setLastJob] = useState<TranslationJob>();
  const [results, setResults] = useState<Record<string, string>>({});
  const [message, setMessage] = useState('');
  const [timing, setTiming] = useState<{ first?: number; total?: number; elapsed?: number }>({});
  const requestId = useRef(0);
  const run = useRef<{ id: string; startedAt: number; readyAt?: number } | null>(null);
  const pair = probeSamples[sample];
  const count = Object.values(results).filter(text => text.trim()).length;

  useEffect(() => {
    let active = true;
    let version = 0;
    async function check() {
      const current = ++version;
      try {
        const status = await appleTranslation.availability(pair);
        if (active && current === version) setAvailability(status);
      } catch {
        if (active && current === version) setAvailability('unavailable');
      }
    }
    void check();
    const subscription = AppState.addEventListener('change', state => { if (state === 'active') void check(); });
    return () => { active = false; subscription.remove(); };
  }, [pair, checkingAgain]);

  function start() {
    if (run.current || (availability !== 'installed' && availability !== 'downloadRequired')) return;
    const lines = input.split(/\r?\n/).map(line => line.trim()).filter(Boolean);
    if (!lines.length) return;
    const next: TranslationJob = {
      id: String(++requestId.current), source: pair.source, target: pair.target,
      allowDownload: availability === 'downloadRequired',
      items: lines.map((text, index) => ({ id: String(index), text })),
    };
    Keyboard.dismiss();
    run.current = { id: next.id, startedAt: performance.now() };
    setResults({});
    setTiming({});
    setMessage('');
    setLastJob(next);
    setJob(next);
  }

  function finish(message: string) {
    run.current = null;
    setJob(undefined);
    setMessage(message);
    recheck(value => value + 1);
  }

  function update(event: TranslationUpdate) {
    const current = run.current;
    if (!current || event.jobId !== current.id) return;
    const now = performance.now();
    if (event.kind === 'ready') {
      current.readyAt = now;
    } else if (event.kind === 'item') {
      setTiming(value => value.first === undefined ? { ...value, first: Math.round(now - (current.readyAt ?? now)) } : value);
      setResults(value => ({ ...value, [event.itemId]: event.text }));
    } else {
      setTiming(value => ({ ...value, elapsed: Math.round(now - current.startedAt),
        total: current.readyAt === undefined ? undefined : Math.round(now - current.readyAt) }));
      if (event.kind === 'done') finish(t('Translation complete.'));
      if (event.kind === 'failed') {
        const message = event.reason === 'cancelled' ? t('Translation stopped.')
          : event.reason === 'failed' ? t('Couldn’t translate. Try again.')
            : t(availabilityLabels[event.reason]);
        finish(event.diagnostic ? `${message} (${event.diagnostic})` : message);
      }
    }
  }

  return <View style={styles.screen}>
    {job && <appleTranslation.Task job={job} onUpdate={update} />}
    <ScrollView contentInsetAdjustmentBehavior="automatic" keyboardShouldPersistTaps="handled"
      contentContainerStyle={styles.container}>
      <View style={styles.pairs}>
        {probeSamples.map((preset, index) => <Button key={preset.label} title={preset.label}
          variant={index === sample ? 'primary' : 'secondary'} disabled={!!job} onPress={() => {
            if (index === sample) return;
            setAvailability(undefined);
            setSample(index);
            setInput(preset.text);
            setLastJob(undefined);
            setResults({});
            setTiming({});
            setMessage('');
          }} />)}
      </View>
      <Text style={styles.hint}>{availability ? t(availabilityLabels[availability]) : t('Checking translation languages…')}</Text>
      <TextInput value={input} onChangeText={setInput} editable={!job} multiline autoCorrect={false}
        accessibilityLabel={t('Words or phrases, one per line')} style={styles.input} />
      {job ? <Button title={t('Stop translation')} variant="secondary" onPress={() => finish(t('Translation stopped.'))} />
        : <Button title={t(availability === 'downloadRequired' ? 'Download languages and translate' : 'Translate')}
          disabled={!input.trim() || (availability !== 'installed' && availability !== 'downloadRequired')} onPress={start} />}
      {lastJob && <Text style={styles.hint}>{t('Translated {count} of {total}', { count, total: lastJob.items.length })}</Text>}
      {!!message && <Text accessibilityLiveRegion="polite" style={styles.hint}>{message}</Text>}
      {timing.first !== undefined && <Text style={styles.hint}>{t('First translation: {ms} ms', { ms: timing.first })}</Text>}
      {timing.total !== undefined && <Text style={styles.hint}>{t('Translation time: {ms} ms', { ms: timing.total })}</Text>}
      {timing.elapsed !== undefined && <Text style={styles.hint}>{t('Total time including setup: {ms} ms', { ms: timing.elapsed })}</Text>}
      {lastJob && count > 0 && <Text selectable style={styles.results}>{lastJob.items
        .filter(item => results[item.id]?.trim()).map(item => `${item.text} → ${results[item.id]}`).join('\n')}</Text>}
    </ScrollView>
  </View>;
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  container: { padding: spacing.screen, gap: spacing.sm },
  pairs: { gap: spacing.xs, flexDirection: 'row', flexWrap: 'wrap' },
  input: { padding: spacing.sm, backgroundColor: colors.surface, borderRadius: radius.input,
    borderWidth: 1, borderColor: colors.border, color: colors.text, fontSize: fontSize.body, minHeight: 100, maxHeight: 150 },
  hint: { color: colors.muted, fontSize: fontSize.caption },
  results: { color: colors.text, fontSize: fontSize.body },
});
