import { SuggestExample } from './AiExamples';
import { useTranslation } from '../i18n/use-translation';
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

export type ExampleDraft = { ai?: boolean; text: string; translation: string };

type Props = {
  wordId: string;
  word: string;
  language: string;
  meaning: string;
  target: string;
  draft: ExampleDraft;
  revision: number;
  onDraftChange: (draft: ExampleDraft) => void;
  onSaved: (saved: ExampleDraft) => void;
  onChanged: () => void;
};

export default function Examples({ wordId, word, language, meaning, target, draft, revision, onDraftChange, onSaved, onChanged }: Props) {
  const t = useTranslation();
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
      .catch((err) => { console.error(err); if (active) setError(t("Couldn’t load examples.")); });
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
    if (draft.ai && examples.some(example => example.text.trim().normalize('NFC') === text.trim().normalize('NFC'))) {
      setError(t('Already in this deck'));
      return;
    }
    void save(async () => {
      const example = await examplesRepository.create(wordId, text, translation, draft.ai);
      setExamples((items) => [...items, example]);
      onSaved({ text, translation });
    }, t("Couldn’t save the example."));
  }

  function saveGap(example: Example, gap: ClozeGap | null) {
    void save(async () => {
      await examplesRepository.setGap({ id: wordId, text: word }, example, gap, language);
      setExamples((items) => items.map((item) => item.id === example.id ? { ...item, gap } : item));
      setEditing(null);
    }, t("Couldn’t save the blank."));
  }

  function remove(example: Example) {
    Alert.alert(t("Delete example?"), example.text, [
      { text: t("Cancel"), style: 'cancel' },
      { text: t("Delete"), style: 'destructive', onPress: () => {
        void save(async () => {
          await examplesRepository.remove(wordId, example.id);
          setExamples((items) => items.filter((item) => item.id !== example.id));
          onChanged();
        }, t("Couldn’t delete the example."));
      } },
    ]);
  }

  return (
    <View style={styles.container}>
      <Text style={styles.heading} accessibilityRole="header">{t("Examples")}</Text>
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
              <Text style={styles.label}>{t("Text to hide")}</Text>
              <TextInput accessibilityLabel={t("Text to hide")} style={styles.input} value={editor.fragment} editable={!busy}
                autoCorrect={false} autoCapitalize="none"
                onChangeText={(fragment) => setEditing({ id: example.id, fragment })} />
              {nextGap ? <Preview text={example.text} gap={nextGap} />
                : <Text style={styles.hint}>{candidate
                  ? t("The answer is still visible in the sentence. Choose a different passage.")
                  : t("Enter or paste a passage that appears only once in the sentence.")}</Text>}
              <Button title={busy ? t("Saving…") : t("Save blank")} variant="secondary" disabled={!nextGap} busy={busy}
                onPress={() => { if (nextGap) saveGap(example, nextGap); }} />
              <View style={styles.actions}>
                <Button title={t("Cancel")} variant="text" disabled={busy} onPress={() => setEditing(null)} />
                {example.gap && !example.corpus && <Button title={t("Detect automatically")} variant="text" disabled={busy} onPress={() => saveGap(example, null)} />}
              </View>
            </> : <>
              {savedGap && <Preview text={example.text} gap={savedGap} />}
              <View style={styles.actions}>
                <Button title={savedGap ? t("Edit blank") : t("Mark blank")} variant="text" disabled={busy}
                  onPress={() => setEditing({ id: example.id, fragment: savedGap ? splitGap(example.text, savedGap).answer : '' })} />
                <Button title={t("Delete example")} variant="destructive" disabled={busy} onPress={() => remove(example)} />
              </View>
            </>}
          </View>
        );
      })}
      {focused && !busy && <SuggestExample key={JSON.stringify([wordId, word, meaning])}
        pair={{ source: language, target }} word={{ id: wordId, text: word, translation: meaning }} draft={draft} change={onDraftChange} />}
      <Text style={styles.label}>{t("Example sentence")}</Text>
      <TextInput accessibilityLabel={t("Example sentence")} style={styles.input} value={text} multiline
        onChangeText={(value) => onDraftChange({ ...draft, text: value, ai: draft.ai && !!value.trim() })} editable={!busy} />
      {autoGap && <Preview text={text.trim()} gap={autoGap} />}
      <Text style={styles.label}>{t("Example translation (optional)")}</Text>
      <TextInput accessibilityLabel={t("Example translation")} style={styles.input} value={translation} multiline
        onChangeText={(value) => onDraftChange({ ...draft, translation: value })} editable={!busy} />
      <Button title={t("Add example")} variant="secondary" onPress={add} disabled={busy || !text.trim()} />
      {error ? <Text style={styles.error} accessibilityRole="alert">{error}</Text> : null}
    </View>
  );
}

function Preview({ text, gap }: { text: string; gap: ClozeGap }) {
  const t = useTranslation();
  const { before, after } = splitGap(text, gap);
  return <View style={styles.previewBlock}>
    <Text style={styles.hint}>{t("In the exercise")}</Text>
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
