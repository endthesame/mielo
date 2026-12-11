import { useEffect, useMemo, useRef, useState } from 'react';
import { Alert, StyleSheet, Text, TextInput, View } from 'react-native';
import { createGapMatcher, splitGap, type ClozeGap } from '../cloze/cloze-gap';
import GapSentence from '../cloze/gap-sentence';
import Button from '../components/Button';
import { useIsFocused } from 'expo-router/react-navigation';
import { ExampleSentence, ExampleSource } from '../korean-examples/example-sentence';
import { examplesRepository } from '../database/examples-repository';
import { colors, fontSize, radius, spacing } from '../theme';
import type { Example } from './example';

export type ExampleDraft = { text: string; translation: string };

type Props = {
  wordId: string;
  word: string;
  language: string;
  draft: ExampleDraft;
  revision: number;
  onDraftChange: (draft: ExampleDraft) => void;
  onSaved: (saved: ExampleDraft) => void;
  onChanged: () => void;
};

export default function Examples({ wordId, word, language, draft, revision, onDraftChange, onSaved, onChanged }: Props) {
  const focused = useIsFocused();
  const [examples, setExamples] = useState<Example[]>([]);
  const { text, translation } = draft;
  const [editing, setEditing] = useState<{ id: string; fragment: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const pending = useRef(false);
  const matcher = useMemo(() => createGapMatcher(language), [language]);
  const autoGap = useMemo(() => matcher.find(text.trim(), word, 'automatic'), [matcher, text, word]);

  useEffect(() => {
    if (busy || !focused) return;
    let active = true;
    void examplesRepository.list(wordId)
      .then((items) => { if (active) setExamples(items); })
      .catch((err) => { console.error(err); if (active) setError('Не удалось загрузить примеры.'); });
    return () => { active = false; };
  }, [wordId, revision, busy, focused]);

  async function save(change: () => Promise<void>, errorMessage: string) {
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    setError('');
    try { await change(); }
    catch (err) { console.error(err); setError(errorMessage); }
    finally { pending.current = false; setBusy(false); }
  }

  function add() {
    void save(async () => {
      const example = await examplesRepository.create(wordId, text, translation);
      setExamples((items) => [...items, example]);
      onSaved({ text, translation });
    }, 'Не удалось сохранить пример.');
  }

  function saveGap(example: Example, gap: ClozeGap | null) {
    void save(async () => {
      await examplesRepository.setGap({ id: wordId, text: word }, example, gap, language);
      setExamples((items) => items.map((item) => item.id === example.id ? { ...item, gap } : item));
      setEditing(null);
    }, 'Не удалось сохранить пропуск.');
  }

  function remove(example: Example) {
    Alert.alert('Удалить пример?', example.text, [
      { text: 'Отмена', style: 'cancel' },
      { text: 'Удалить', style: 'destructive', onPress: () => {
        void save(async () => {
          await examplesRepository.remove(wordId, example.id);
          setExamples((items) => items.filter((item) => item.id !== example.id));
          onChanged();
        }, 'Не удалось удалить пример.');
      } },
    ]);
  }

  return (
    <View style={styles.container}>
      <Text style={styles.heading} accessibilityRole="header">Примеры</Text>
      {examples.map((example) => {
        const editor = editing?.id === example.id ? editing : null;
        const savedGap = example.corpus && !example.gap ? null : matcher.resolve(example.text, word, example.gap);
        const candidate = editor ? matcher.find(example.text, editor.fragment, 'manual') : null;
        const nextGap = candidate ? matcher.resolve(example.text, word, candidate) : null;
        return (
          <View key={example.id} style={styles.example}>
            <ExampleSentence example={example} style={styles.sentence} />
            {example.translation && <Text style={styles.hint}>{example.translation}</Text>}
            <ExampleSource example={example} style={styles.hint} />
            {editor ? <>
              <Text style={styles.label}>Текст пропуска</Text>
              <TextInput accessibilityLabel="Текст пропуска" style={styles.input} value={editor.fragment} editable={!busy}
                autoCorrect={false} autoCapitalize="none"
                onChangeText={(fragment) => setEditing({ id: example.id, fragment })} />
              {nextGap ? <Preview text={example.text} gap={nextGap} />
                : <Text style={styles.hint}>{candidate
                  ? 'Ответ остаётся виден в предложении. Выберите другой фрагмент.'
                  : 'Введите или вставьте фрагмент, который встречается в предложении один раз.'}</Text>}
              <Button title={busy ? 'Сохраняем…' : 'Сохранить пропуск'} variant="secondary" disabled={!nextGap} busy={busy}
                onPress={() => { if (nextGap) saveGap(example, nextGap); }} />
              <View style={styles.actions}>
                <Button title="Отмена" variant="text" disabled={busy} onPress={() => setEditing(null)} />
                {example.gap && !example.corpus && <Button title="Определять автоматически" variant="text" disabled={busy} onPress={() => saveGap(example, null)} />}
              </View>
            </> : <>
              {savedGap && <Preview text={example.text} gap={savedGap} />}
              <View style={styles.actions}>
                <Button title={savedGap ? 'Изменить пропуск' : 'Отметить пропуск'} variant="text" disabled={busy}
                  onPress={() => setEditing({ id: example.id, fragment: savedGap ? splitGap(example.text, savedGap).answer : '' })} />
                <Button title="Удалить пример" variant="destructive" disabled={busy} onPress={() => remove(example)} />
              </View>
            </>}
          </View>
        );
      })}
      <Text style={styles.label}>Пример употребления</Text>
      <TextInput accessibilityLabel="Пример употребления" style={styles.input} value={text} multiline
        onChangeText={(value) => onDraftChange({ ...draft, text: value })} editable={!busy} />
      {autoGap && <Preview text={text.trim()} gap={autoGap} />}
      <Text style={styles.label}>Перевод примера (необязательно)</Text>
      <TextInput accessibilityLabel="Перевод примера" style={styles.input} value={translation} multiline
        onChangeText={(value) => onDraftChange({ ...draft, translation: value })} editable={!busy} />
      <Button title="Добавить пример" variant="secondary" onPress={add} disabled={busy || !text.trim()} />
      {error ? <Text style={styles.error} accessibilityRole="alert">{error}</Text> : null}
    </View>
  );
}

function Preview({ text, gap }: { text: string; gap: ClozeGap }) {
  const { before, after } = splitGap(text, gap);
  return <View style={styles.previewBlock}>
    <Text style={styles.hint}>В задании</Text>
    <GapSentence before={before} after={after} style={styles.preview} />
  </View>;
}

const styles = StyleSheet.create({
  container: { padding: spacing.sm, backgroundColor: colors.background, borderRadius: radius.input, marginTop: spacing.xs, gap: spacing.xs },
  heading: { color: colors.text, fontSize: fontSize.body, fontWeight: '700' },
  input: {
    minHeight: 44, borderWidth: 1, borderColor: colors.border, borderRadius: radius.input,
    padding: spacing.sm, color: colors.text, backgroundColor: colors.surface, fontSize: fontSize.body,
  },
  example: { gap: spacing.xs, paddingVertical: spacing.xs, borderBottomWidth: 1, borderBottomColor: colors.border },
  actions: { flexDirection: 'row', flexWrap: 'wrap' },
  sentence: { color: colors.text, fontSize: fontSize.body, writingDirection: 'auto' },
  previewBlock: { gap: spacing.xs, paddingVertical: spacing.xs },
  preview: { color: colors.muted, fontSize: fontSize.body, writingDirection: 'auto' },
  label: { color: colors.text, fontSize: fontSize.caption, fontWeight: '600' },
  hint: { color: colors.muted, fontSize: fontSize.caption },
  error: { color: colors.danger, fontSize: fontSize.caption },
});
