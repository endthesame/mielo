import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, StyleSheet, Text, View } from 'react-native';
import Button from '../components/Button';
import type { Deck } from '../decks/deck';
import { colors, fontSize, radius, spacing } from '../theme';
import { formatMegabytes, getCorpusInfo, installCorpus, remoteCorpus } from './corpus';
import { ExampleSentence, ExampleSource } from './example-sentence';
import { hasKiwiModel, kiwiModelSize, prepareKiwiModel } from './kiwi-model';
import { countReadyExamples, saveKoreanExamples, searchKoreanExamples, type SearchResult } from './suggestions';

type Props = { deck: Deck; onBusyChange: (busy: boolean) => void; onClose: () => void; onOpenSettings: () => void };

export default function SuggestionsScreen({ deck, onBusyChange, onClose, onOpenSettings }: Props) {
  const [corpus, setCorpus] = useState<'checking' | 'missing' | 'ready' | 'unreadable'>('checking');
  const [downloadPercent, setDownloadPercent] = useState<number | null>(null);
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');
  const [result, setResult] = useState<SearchResult>();
  const [ready, setReady] = useState(0);
  const [added, setAdded] = useState<number>();
  const pending = useRef(false);

  useEffect(() => {
    let active = true;
    void getCorpusInfo().then((info) => { if (active) setCorpus(info ? 'ready' : 'missing'); }).catch((reason) => {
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
    setStatus('Готовим поиск…');
    if (withKiwi) await prepareKiwiModel(setStatus);
    const next = await searchKoreanExamples(deck, withKiwi ? result : undefined, (done, total) => {
      if (done === total || done % 10 === 0) setStatus(`Проверяем слова… ${done} из ${total}`);
    });
    setReady(await countReadyExamples(deck, next.suggestions));
    setResult(next);
  }

  function downloadAndSearch() {
    void run('Скачиваем данные…', 'Не удалось подобрать примеры. Попробуйте ещё раз.', async () => {
      setDownloadPercent(0);
      try {
        await installCorpus((percent) => {
          setDownloadPercent(percent);
          if (percent === null) setStatus('Проверяем скачанные данные…');
        });
      } catch (reason) {
        console.error(reason);
        setError('Не удалось скачать данные для подбора. Проверьте интернет и попробуйте ещё раз.');
        return;
      }
      setCorpus('ready');
      await findExamples(false);
    });
  }

  function search(withKiwi: boolean) {
    void run('Готовим поиск…', 'Не удалось подобрать примеры. Попробуйте ещё раз.', () => findExamples(withKiwi));
  }

  const busy = Boolean(status);
  const hasModel = hasKiwiModel();
  const suggestions = added === undefined ? result?.suggestions ?? [] : [];
  return <FlatList data={suggestions} keyExtractor={({ id }) => id} contentInsetAdjustmentBehavior="automatic"
    contentContainerStyle={styles.layout}
    ListHeaderComponent={<View style={styles.group}>
      {added !== undefined ? <>
        <Text style={styles.heading} accessibilityRole="header">{added ? `Добавлено: ${added}` : 'Примеры уже не актуальны'}</Text>
        <Text style={styles.body}>{added ? 'Примеры доступны в «Материалах» у слов.' : 'Слова или примеры изменились. Можно запустить подбор заново.'}</Text>
        <Button title="Вернуться к колоде" onPress={onClose} />
      </> : corpus === 'missing' ? <View style={styles.panel}>
        <Text style={styles.heading} accessibilityRole="header">Примеры для этой колоды</Text>
        {remoteCorpus ? <>
          <Text style={styles.body}>Для подбора нужно скачать корейские предложения ({formatMegabytes(remoteCorpus.size)}). Понадобится интернет. После загрузки точный поиск будет работать офлайн.</Text>
          <Button title={error ? 'Повторить загрузку' : 'Скачать и подобрать'} busy={busy} onPress={downloadAndSearch} />
        </> : <Text style={styles.error} accessibilityRole="alert">Скачивание данных пока недоступно.</Text>}
      </View> : corpus === 'unreadable' ? <View style={styles.errorPanel}>
        <Text style={styles.error} accessibilityRole="alert">Не удалось открыть скачанные данные. Удалите их в настройках и скачайте заново.</Text>
        <Button title="Открыть настройки" variant="text" align="start" onPress={onOpenSettings} />
      </View> : corpus === 'ready' && !result ? <>
        <Text style={styles.heading} accessibilityRole="header">Найдите примеры для слов</Text>
        <Text style={styles.body}>Сначала ищем точные совпадения. Предложения можно просмотреть перед добавлением.</Text>
        <Button title="Найти примеры" busy={busy} onPress={() => search(false)} />
      </> : result ? <>
        <Text style={styles.heading} accessibilityRole="header">{suggestions.length ? `Найдено примеров: ${suggestions.length}`
          : result.eligible ? 'Подходящих примеров пока нет' : 'Нет слов для подбора'}</Text>
        <Text style={styles.body}>{suggestions.length ? `Готовых заданий «Заполни пропуск»: ${ready}`
          : result.eligible ? 'В корпусе пока нет подходящих совпадений для этих слов.' : 'Добавьте слова в колоду или проверьте примеры в «Материалах».'}</Text>
        {result.unresolved.length > 0 && <View style={styles.panel}>
          <Text style={styles.body}>Для {result.unresolved.length} слов можно попробовать поиск по словарным формам.</Text>
          <Button title={hasModel ? 'Искать по словарным формам' : `Скачать модель и продолжить · ${formatMegabytes(kiwiModelSize)}`}
            variant="secondary" busy={busy} onPress={() => search(true)} />
        </View>}
        {suggestions.length > 0 && <Button title={`Добавить примеры · ${suggestions.length}`} busy={busy}
          onPress={() => void run('Сохраняем примеры…', 'Не удалось сохранить примеры. Попробуйте ещё раз.', async () => {
            setAdded(await saveKoreanExamples(deck, suggestions));
          })} />}
      </> : null}
      {downloadPercent !== null ? <View style={styles.download} accessibilityRole="progressbar"
        accessibilityLabel="Скачиваем данные" accessibilityValue={{ min: 0, max: 100, now: downloadPercent }}>
        <Text style={styles.body}>Скачиваем данные… {downloadPercent}%</Text>
        <View style={styles.track}><View style={[styles.fill, { width: `${downloadPercent}%` }]} /></View>
      </View> : (busy || corpus === 'checking') && <View style={styles.progress} accessibilityRole="progressbar" accessibilityLabel={status || 'Проверяем данные'}>
        <ActivityIndicator color={colors.primary} /><Text style={styles.body} accessibilityLiveRegion="polite">{status || 'Проверяем данные…'}</Text>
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
  layout: { padding: spacing.screen, gap: spacing.sm },
  group: { gap: spacing.sm },
  panel: { padding: spacing.md, borderRadius: radius.card, backgroundColor: colors.surface, gap: spacing.xs },
  heading: { color: colors.text, fontSize: fontSize.heading, fontWeight: '800' },
  label: { color: colors.primaryDark, fontSize: fontSize.caption, fontWeight: '700' },
  body: { color: colors.muted, fontSize: fontSize.caption },
  sentence: { color: colors.text, fontSize: fontSize.body, fontWeight: '600' },
  download: { gap: spacing.xs },
  track: { height: 6, backgroundColor: colors.softBlue, borderRadius: radius.input, overflow: 'hidden' },
  fill: { height: '100%', backgroundColor: colors.primary },
  errorPanel: { padding: spacing.sm, backgroundColor: colors.surface, borderRadius: radius.input, borderWidth: 1, borderColor: colors.border },
  progress: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  error: { color: colors.danger, fontSize: fontSize.caption },
});
