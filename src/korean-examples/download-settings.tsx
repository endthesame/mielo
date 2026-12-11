import { useEffect, useRef, useState } from 'react';
import { Alert, StyleSheet, Text, View } from 'react-native';
import Button from '../components/Button';
import { colors, fontSize, radius, spacing } from '../theme';
import { deleteCorpus, formatMegabytes, getCorpusInfo } from './corpus';
import { deleteKiwiModel, getKiwiModelSize } from './kiwi-model';

export default function KoreanDownloadSettings({ disabled, onBusyChange }: { disabled: boolean; onBusyChange: (busy: boolean) => void }) {
  const [corpus, setCorpus] = useState<Awaited<ReturnType<typeof getCorpusInfo>>>();
  const [corpusError, setCorpusError] = useState(false);
  const [model, setModel] = useState(getKiwiModelSize);
  const [error, setError] = useState('');
  const pending = useRef(false);

  useEffect(() => {
    let active = true;
    void getCorpusInfo().then((info) => { if (active) setCorpus(info); }).catch((reason) => {
      console.error(reason);
      if (active) setCorpusError(true);
    });
    return () => { active = false; };
  }, []);

  function run(action: () => Promise<void>, errorMessage: string) {
    if (pending.current) return;
    pending.current = true;
    onBusyChange(true);
    setError('');
    void action().catch((reason) => {
      console.error(reason);
      setError(errorMessage);
    }).finally(() => { pending.current = false; onBusyChange(false); });
  }

  function confirmDelete(type: 'corpus' | 'kiwi') {
    const isCorpus = type === 'corpus';
    Alert.alert(isCorpus ? 'Удалить данные для подбора?' : 'Удалить модель Kiwi?',
      isCorpus ? 'Добавленные примеры останутся в колодах.' : 'Для нового поиска по словарным формам модель можно скачать снова.', [
        { text: 'Отмена', style: 'cancel' },
        { text: 'Удалить', style: 'destructive', onPress: () => run(async () => {
          if (isCorpus) {
            deleteCorpus();
            setCorpus(null);
            setCorpusError(false);
          } else {
            await deleteKiwiModel();
            setModel(null);
          }
        }, 'Не удалось удалить загрузку.') },
      ]);
  }

  return <View style={styles.section}>
    <Text style={styles.heading} accessibilityRole="header" maxFontSizeMultiplier={2}>Корейские примеры</Text>
    <View style={styles.card}>
      <Text style={styles.label}>Данные для подбора</Text>
      <Text style={styles.caption}>{corpusError ? 'Не удалось открыть скачанные данные.' : corpus === undefined ? 'Проверяем…' : corpus
        ? `Скачаны · ${formatMegabytes(corpus.size)}` : 'Скачиваются при первом подборе примеров в колоде.'}</Text>
      {(corpus || corpusError) && <Button title="Удалить данные" variant="destructive" align="start" disabled={disabled}
        onPress={() => confirmDelete('corpus')} />}
    </View>
    <View style={styles.card}>
      <Text style={styles.label}>Поиск по словарным формам</Text>
      <Text style={styles.caption}>{model !== null ? `Модель Kiwi скачана · ${formatMegabytes(model)}` : 'Модель Kiwi скачивается при расширенном поиске примеров.'}</Text>
      {model !== null && <Button title="Удалить модель Kiwi" variant="destructive" align="start" disabled={disabled} onPress={() => confirmDelete('kiwi')} />}
    </View>
    {disabled && pending.current && <Text style={styles.caption} accessibilityLiveRegion="polite">Обновляем загрузки…</Text>}
    {error ? <Text style={styles.error} accessibilityRole="alert">{error}</Text> : null}
  </View>;
}

const styles = StyleSheet.create({
  section: { gap: spacing.sm },
  heading: { color: colors.text, fontSize: fontSize.heading, fontWeight: '700' },
  card: { padding: spacing.md, borderRadius: radius.card, backgroundColor: colors.surface, gap: spacing.xs },
  label: { color: colors.text, fontSize: fontSize.body, fontWeight: '700' },
  caption: { color: colors.muted, fontSize: fontSize.caption },
  error: { color: colors.danger, fontSize: fontSize.caption },
});
