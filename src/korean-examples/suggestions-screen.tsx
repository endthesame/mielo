import { asDownloadError } from '../downloads/errors';
import { useTranslation } from '../i18n/use-translation';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, StyleSheet, Text, View } from 'react-native';
import Button from '../components/Button';
import type { Deck } from '../decks/deck';
import { colors, fontSize, radius, spacing } from '../theme';
import { downloadSizeLabel, formatMegabytes } from '../utils/download-size';
import { getCorpusInfo, installCorpus, remoteCorpus } from './corpus';
import { ExampleSentence, ExampleSource } from './example-sentence';
import { hasKiwiModel, kiwiDownloadSize, prepareKiwiModel } from '../languages/korean/kiwi-model';
import { countReadyExamples, saveKoreanExamples, searchKoreanExamples, type SearchResult } from './suggestions';

type Props = { onRemaining?: () => void; deck: Deck; onBusyChange: (busy: boolean) => void; onClose: () => void; onOpenSettings: () => void };

export default function SuggestionsScreen({ onRemaining, deck, onBusyChange, onClose, onOpenSettings }: Props) {
  const t = useTranslation();
  const [corpus, setCorpus] = useState<'checking' | 'missing' | 'ready' | 'unreadable'>('checking');
  const [downloadPercent, setDownloadPercent] = useState<number | null>(null);
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');
  const [result, setResult] = useState<SearchResult>();
  const [hasModel, setHasModel] = useState(hasKiwiModel);
  const [ready, setReady] = useState(0);
  const [added, setAdded] = useState<number>();
  const pending = useRef(false);

  useEffect(() => {
    let active = true;
    void getCorpusInfo().then((info) => {
      if (!active) return;
      setCorpus(info ? 'ready' : 'missing');
      if (info) search(false);
    }).catch((reason) => {
      console.error(reason);
      if (active) setCorpus('unreadable');
    });
    return () => { active = false; };
  }, []);

  async function run(initial: string, failure: string, operation: () => Promise<void>) {
    if (pending.current) return;
    pending.current = true;
    onBusyChange(true);
    setError('');
    setStatus(initial);
    try { await operation(); }
    catch (reason) { console.error(reason); setError(failure); }
    finally { pending.current = false; onBusyChange(false); setStatus(''); setDownloadPercent(null); }
  }

  async function findExamples(withKiwi: boolean) {
    setStatus(t("Preparing search…"));
    if (withKiwi) {
      try {
        await prepareKiwiModel(percent => setStatus(percent === null ? t("Setting up word form analysis…")
          : percent ? t("Downloading word form analysis… {percent}%", { percent }) : t("Downloading word form analysis…")));
      } catch (reason) {
        setError(asDownloadError(reason).message);
        return;
      } finally {
        setHasModel(hasKiwiModel());
      }
    }
    const next = await searchKoreanExamples(deck, withKiwi ? result : undefined, (done, total) => {
      if (done === total || done % 10 === 0) setStatus(t("Checking words… {done} of {total}", { done, total }));
    });
    setReady(await countReadyExamples(deck, next.suggestions));
    setResult(next);
  }

  function downloadAndSearch() {
    void run(t("Downloading data…"), t("Couldn’t find examples. Try again."), async () => {
      try {
        await installCorpus((percent) => {
          setDownloadPercent(percent);
          if (percent === null) setStatus(t("Checking downloaded data…"));
        });
      } catch (reason) {
        setError(asDownloadError(reason).message);
        return;
      }
      setCorpus('ready');
      await findExamples(false);
    });
  }

  function search(withKiwi: boolean) {
    void run(t("Preparing search…"), t("Couldn’t find examples. Try again."), () => findExamples(withKiwi));
  }

  const busy = Boolean(status);
  const suggestions = added === undefined ? result?.suggestions ?? [] : [];
  return <FlatList data={suggestions} keyExtractor={({ id }) => id} contentInsetAdjustmentBehavior="automatic"
    contentContainerStyle={styles.layout}
    ListHeaderComponent={<View style={styles.group}>
      {added !== undefined ? <>
        <Text style={styles.heading} accessibilityRole="header">{added ? t("Added: {added}", { added }) : t("Suggestions are out of date")}</Text>
        <Text style={styles.body}>{added ? t("Open a card for editing to see its examples.") : t("Words or examples have changed. Run the search again.")}</Text>
        {onRemaining && result && result.eligible > added && <Button title={t('Use AI for remaining words')} variant="secondary" onPress={onRemaining} />}
        <Button title={t("Back to deck")} onPress={onClose} />
      </> : corpus === 'missing' ? <View style={styles.group}>
        {remoteCorpus ? <>
          <Text style={styles.body}>{t("Download the Korean sentence collection ({size}) using an internet connection. Once downloaded, exact search works offline.", { size: formatMegabytes(remoteCorpus.size) })}</Text>
          <Button title={error ? t("Try loading again") : t("Download and find examples")} busy={busy} onPress={downloadAndSearch} />
        </> : <Text style={styles.error} accessibilityRole="alert">{t("Downloads are currently unavailable.")}</Text>}
      </View> : corpus === 'unreadable' ? <View style={styles.errorPanel}>
        <Text style={styles.error} accessibilityRole="alert">{t("Couldn’t open the downloaded data. Delete it in Settings and download it again.")}</Text>
        <Button title={t("Open settings")} variant="text" align="start" onPress={onOpenSettings} />
      </View> : corpus === 'ready' && !result && !busy ? <>
        <Text style={styles.heading} accessibilityRole="header">{t("Find examples for your words")}</Text>
        <Button title={t("Try again")} busy={busy} onPress={() => search(false)} />
      </> : result ? <>
        <Text style={styles.heading} accessibilityRole="header">{suggestions.length ? t("Examples found: {length}", { length: suggestions.length })
          : result.eligible ? t("No matching examples yet") : t("No words to search for")}</Text>
        <Text style={styles.body}>{suggestions.length ? t("Fill-in-the-blank exercises ready: {ready}", { ready })
          : result.eligible ? t("The collection has no matching examples for these words yet.") : t("Add words to the deck or check the examples in the card editor.")}</Text>
        {onRemaining && !suggestions.length && <Button title={t('Use AI for remaining words')} variant="secondary" onPress={onRemaining} />}
        {result.unresolved.length > 0 && <View style={styles.panel}>
          <Text style={styles.body}>{t("Words without an exact match: {count}. Try looking for other forms of these words.", { count: result.unresolved.length })}</Text>
          {!hasModel && <Text style={styles.body}>{kiwiDownloadSize
            ? downloadSizeLabel(kiwiDownloadSize) : t("This pack is unavailable for download.")}</Text>}
          <Button title={hasModel ? t("Find other word forms") : t("Download pack and search")}
            variant="secondary" disabled={!hasModel && !kiwiDownloadSize} busy={busy} onPress={() => search(true)} />
        </View>}
        {suggestions.length > 0 && <Button title={t("Add examples · {length}", { length: suggestions.length })} busy={busy}
          onPress={() => void run(t("Saving examples…"), t("Couldn’t save examples. Try again."), async () => {
            setAdded(await saveKoreanExamples(deck, suggestions));
          })} />}
      </> : null}
      {downloadPercent !== null ? <View style={styles.download} accessibilityRole="progressbar"
        accessibilityLabel={t("Downloading data")} accessibilityValue={{ min: 0, max: 100, now: downloadPercent }}>
        <Text style={styles.body}>{t("Downloading data… {value}", { value: downloadPercent })}%</Text>
        <View style={styles.track}><View style={[styles.fill, { width: `${downloadPercent}%` }]} /></View>
      </View> : (busy || corpus === 'checking') && <View style={styles.progress} accessibilityRole="progressbar" accessibilityLabel={status || t("Verifying data")}>
        <ActivityIndicator color={colors.primary} /><Text style={[styles.body, { flexShrink: 1 }]} accessibilityLiveRegion="polite">{status || t("Verifying data…")}</Text>
      </View>}
      {error ? <View style={styles.errorPanel}><Text style={styles.error} accessibilityRole="alert">{error}</Text></View> : null}
    </View>}
    renderItem={({ item }) => <View style={styles.panel}>
      <Text style={styles.label}>{item.word}</Text>
      <ExampleSentence example={item} style={styles.sentence} />
      <Text style={styles.body}>{item.translation}</Text>
      <ExampleSource example={item} style={styles.body} />
    </View>} />;
}

const styles = StyleSheet.create({
  layout: { width: '100%', maxWidth: 640, alignSelf: 'center', padding: spacing.screen, gap: spacing.sm },
  group: { gap: spacing.sm },
  panel: { paddingVertical: spacing.md, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: colors.border, gap: spacing.xs },
  heading: { color: colors.text, fontSize: fontSize.heading, fontWeight: '800' },
  label: { color: colors.primaryDark, fontSize: fontSize.caption, fontWeight: '700' },
  body: { color: colors.muted, fontSize: fontSize.caption },
  sentence: { color: colors.text, fontSize: fontSize.body, fontWeight: '600' },
  download: { gap: spacing.xs },
  track: { height: 6, backgroundColor: colors.progressTrack, borderRadius: radius.input, overflow: 'hidden' },
  fill: { height: '100%', backgroundColor: colors.primary },
  errorPanel: { padding: spacing.sm, backgroundColor: colors.surface, borderRadius: radius.input, borderWidth: 1, borderColor: colors.border },
  progress: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  error: { color: colors.danger, fontSize: fontSize.caption },
});
