import { useEffect, useMemo, useRef, useState } from 'react';
import { Alert, FlatList, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { request } from '../ai/client';
import { Customize, LevelPicker, Send, ui, useOperation } from '../ai/controls';
import { exampleTask, identifiedExample, type ExampleInput } from '../ai/examples';
import { byId } from '../ai/tasks';
import type { VocabularyItem } from './vocabulary';
import { prepareCloze } from '../cloze/cloze-round';
import { createGapMatcher, splitGap } from '../cloze/cloze-gap';
import Button from '../components/Button';
import SelectField from '../components/SelectField';
import { EditorSheet } from '../components/Sheet';
import { examplesRepository, saveAiExamples } from '../database/examples-repository';
import { vocabularyRepository } from '../database/vocabulary-repository';
import { SelectionMark } from '@/components/SelectionMark';
import type { Deck } from '../decks/deck';
import { useTranslation } from '../i18n/use-translation';
import type { TranslationPair } from '../translation/engine';
import type { ExampleDraft } from './Examples';

function useSuggestions(pair: TranslationPair) {
  const t = useTranslation();
  const operation = useOperation(JSON.stringify(pair));
  const [hint, setHint] = useState('');
  const [level, setLevel] = useState('beginner');
  const [style, setStyle] = useState('neutral');
  const [results, setResults] = useState<Map<string, ExampleDraft>>(new Map());
  function generate(words: ExampleInput[]) {
    void operation.run(async (profile, signal) => {
      for (let offset = 0; offset < words.length; offset += 5) {
        const batch = words.slice(offset, offset + 5);
        const items = batch.map(({ text, translation }, index) => ({ id: String(index), text, translation }));
        const output = await request(profile, exampleTask(pair, items, hint, level, style), signal);
        const valid = byId(output, items, identifiedExample);
        if (signal.aborted) return;
        if (valid.size !== items.length) operation.setError('Some entries were skipped. Check the draft.');
        setResults(current => {
          const next = new Map(current);
          for (const [id, value] of valid) {
            next.set(batch[Number(id)].id, { text: value.sentence, translation: value.translation, ai: true });
          }
          return next;
        });
      }
    });
  }
  const options = !operation.busy && <Customize hint={hint} onChange={setHint}>
    <LevelPicker level={level} change={setLevel} />
    <SelectField label={t('Style')} value={style} onChange={setStyle} options={[
      { value: 'neutral', label: t('Neutral') }, { value: 'conversational', label: t('Conversational') },
    ]} />
  </Customize>;
  return { results, setResults, generate, operation, options };
}

export function SuggestExample({ pair, word, draft, change }: {
  pair: TranslationPair; word: ExampleInput; draft: ExampleDraft; change: (draft: ExampleDraft) => void;
}) {
  const t = useTranslation();
  const [open, setOpen] = useState(false);
  const { operation, options, results, setResults, generate } = useSuggestions(pair);
  const result = results.get(word.id);
  if (!operation.profile) return null;
  function close() {
    operation.stop();
    setOpen(false);
    setResults(new Map());
  }
  function apply(value: ExampleDraft) {
    const accept = () => { change(value); close(); };
    if (!draft.text.trim() && !draft.translation.trim()) return accept();
    Alert.alert(t('Replace your example draft?'), value.text, [
      { text: t('Cancel'), style: 'cancel' }, { text: t('Replace'), onPress: accept },
    ]);
  }
  return <>
    <Button title={t('Suggest an example')} variant="text" align="start" onPress={() => setOpen(true)} />
    {open && <EditorSheet title={t('Suggest an example')} onClose={close}>
      <View style={ui.group}>
        <Text style={ui.label}>{word.text} · {word.translation}</Text>
        <Text style={ui.note}>{pair.source} → {pair.target}</Text>
        {result ? <>
          <Text style={ui.label}>{result.text}</Text><Text style={ui.note}>{result.translation}</Text>
          <Button title={t('Use example')} onPress={() => apply(result)} />
        </> : <>{options}<Send operation={operation} count={1} onSend={() => generate([word])} /></>}
      </View>
    </EditorSheet>}
  </>;
}

export default function AiExamples({ deck, onBusyChange, onClose }: {
  deck: Deck; onBusyChange: (value: boolean) => void; onClose: () => void;
}) {
  const t = useTranslation();
  const { results, setResults, options, operation, generate } = useSuggestions({ source: deck.targetLanguage, target: deck.translationLanguage });
  const [words, setWords] = useState<ExampleInput[]>([]);
  const [allWords, setAllWords] = useState<VocabularyItem[]>([]);
  const [selected, setSelected] = useState(new Set<string>());
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [added, setAdded] = useState<number>();
  const [writing, setWriting] = useState(false);
  const saving = useRef(false);
  const matcher = useMemo(() => createGapMatcher(deck.targetLanguage), [deck.targetLanguage]);
  useEffect(() => {
    let active = true;
    Promise.all([vocabularyRepository.listByDeck(deck.id), examplesRepository.listByDeck(deck.id)]).then(([all, examples]) => {
      if (!active) return;
      const used = new Set(examples.map(row => row.wordId));
      const eligible = all.filter(word => !used.has(word.id));
      setAllWords(all);
      setWords(eligible);
      setSelected(new Set(eligible.slice(0, 20).map(word => word.id)));
    }).catch(() => { if (active) setError(t('Couldn’t load the words.')); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [deck.id, t]);

  const chosen = words.filter(word => selected.has(word.id));
  const pending = chosen.filter(word => !results.has(word.id));
  const ready = chosen.flatMap(word => {
    const example = results.get(word.id);
    return example?.text.trim() ? [{ word, example }] : [];
  });
  const [readyCount, setReadyCount] = useState(0);
  useEffect(() => {
    const timer = setTimeout(() => {
      const suggestions = Array.from(results, ([id, example]) => ({
        id, wordId: id, text: example.text.trim(), translation: example.translation, gap: null,
      })).filter(item => item.text && selected.has(item.id));
      setReadyCount(prepareCloze(allWords, suggestions, deck.targetLanguage, { limit: suggestions.length }).length);
    }, 250);
    return () => clearTimeout(timer);
  }, [results, selected, allWords, deck.targetLanguage]);

  async function save() {
    if (saving.current) return;
    saving.current = true;
    setWriting(true);
    onBusyChange(true);
    try { setAdded(await saveAiExamples(deck, ready)); }
    catch { setError(t('Couldn’t save the example.')); }
    finally { saving.current = false; setWriting(false); onBusyChange(false); }
  }
  if (added !== undefined) return <ScrollView contentInsetAdjustmentBehavior="automatic" contentContainerStyle={ui.page}>
    <Text style={ui.title}>{t('Added: {added}', { added })}</Text>
    {added !== ready.length && <Text style={ui.note}>{t('Words or examples have changed. Run the search again.')}</Text>}
    <Button title={t('Back to deck')} onPress={onClose} />
  </ScrollView>;
  return <FlatList contentInsetAdjustmentBehavior="automatic" data={words} contentContainerStyle={ui.page} automaticallyAdjustKeyboardInsets keyboardShouldPersistTaps="handled"
    ListHeaderComponent={<View style={ui.group}>
      <Text style={ui.label}>{deck.name} · {deck.targetLanguage} → {deck.translationLanguage}</Text>
      {!!error && <Text style={ui.error}>{error}</Text>}
      {!loading && !words.length && !error && <Text style={ui.note}>{t('All words already have examples.')}</Text>}
      {!!words.length && <>
        <Text style={ui.note}>{t('Select up to 20 words without examples. Selected words and translations will be sent.')}</Text>
        <Text style={ui.note}>{t('Selected words: {count}', { count: selected.size })} / {words.length}</Text>
        {!!pending.length && !writing && options}
        {!writing && (!!pending.length || operation.busy) && <Send operation={operation} count={Math.ceil(pending.length / 5)}
          title={results.size ? t('Try remaining words ({count})', { count: pending.length }) : undefined}
          onSend={() => generate(pending)} />}
        {!!ready.length && <Text style={ui.note}>{t('Fill-in-the-blank exercises ready: {ready}', { ready: readyCount })}</Text>}
        {!!ready.length && <Button title={t('Add examples · {length}', { length: ready.length })} busy={writing} disabled={operation.busy} onPress={save} />}
      </>}
    </View>}
    renderItem={({ item }) => {
      const checked = selected.has(item.id);
      const result = results.get(item.id);
      const gap = result && matcher.resolve(result.text, item.text, null);
      const fragment = result && gap ? splitGap(result.text, gap) : null;
      function edit(patch: Partial<ExampleDraft>) {
        if (result) setResults(current => new Map(current).set(item.id, { ...result, ...patch }));
      }
      return <View style={ui.group}>
        <Pressable accessibilityRole="checkbox" accessibilityState={{ checked }} style={ui.line}
          disabled={writing || operation.busy || (!checked && selected.size >= 20)} onPress={() => {
            const next = new Set(selected);
            if (checked) next.delete(item.id); else next.add(item.id);
            setSelected(next);
          }}>
          <Text style={ui.label}>{item.text} · {item.translation}</Text><SelectionMark checked={checked} />
        </Pressable>
        {checked && result && <>
          <TextInput style={ui.input} editable={!writing} multiline accessibilityLabel={t('Example sentence')} value={result.text} onChangeText={text => edit({ text })} />
          <TextInput style={ui.input} editable={!writing} multiline accessibilityLabel={t('Example translation')} value={result.translation} onChangeText={translation => edit({ translation })} />
          <Text style={ui.note}>{fragment ? <>{fragment.before}<Text style={ui.label}>{fragment.answer}</Text>{fragment.after}</> : t('For reading only')}</Text>
        </>}
      </View>;
    }} />;
}
