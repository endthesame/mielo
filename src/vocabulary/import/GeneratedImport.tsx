import { useRef, useState } from 'react';
import { Alert, ScrollView, Text, TextInput, View } from 'react-native';
import Papa from 'papaparse';
import { request } from '../../ai/client';
import { Customize, LevelPicker, SelectionPicker, Send, Toggle, ui, useOperation } from '../../ai/controls';
import { MAX_GENERATED_CARDS, parseVocabulary, vocabularyBatchSize, vocabularyTask, type Generation } from '../../ai/generate';
import Button from '../../components/Button';
import SelectField from '../../components/SelectField';
import { useTranslation } from '../../i18n/use-translation';
import { colors } from '../../theme';
import type { TranslationPair } from '../../translation/engine';
import { importWordKey, type ImportRow } from './import-row';
import { prepareDraft, type DraftWord } from './photo/draft';
import TranslationDraft from './photo/TranslationDraft';

type Props = {
  pair: TranslationPair; deckName: string; existingWords: string[]; busy: boolean; message: string;
  onDirty: () => void;
  save: (rows: ImportRow[], duplicates: number, saved: () => void, finish?: (message: string) => void) => Promise<void>;
  onFinish: (message: string) => void;
};

export default function GeneratedImport({ pair, deckName, existingWords, busy, message, onDirty, save, onFinish }: Props) {
  const t = useTranslation();
  const operation = useOperation(JSON.stringify(pair));
  const [options, setOptions] = useState<Generation>({ topic: '', count: 20, level: 'any', selection: 'both', examples: false, hint: '' });
  const [custom, setCustom] = useState(false);
  const [draft, setDraft] = useState<DraftWord[]>([]);
  const [editing, setEditing] = useState(true);
  const [missing, setMissing] = useState(0);
  const [requested, setRequested] = useState(0);
  const [completed, setCompleted] = useState(0);
  const [copied, setCopied] = useState('');
  const [last, setLast] = useState(options);
  const proposed = useRef<string[]>([]);
  const nextId = useRef(0);
  function change(patch: Partial<Generation>) {
    onDirty();
    setOptions(current => ({ ...current, ...patch }));
  }
  const composing = editing || !draft.length;
  const plan = composing ? options : last;
  const amount = composing ? options.count : missing;
  const size = vocabularyBatchSize(plan.examples);
  const valid = Number.isInteger(amount) && amount >= 1 && amount <= MAX_GENERATED_CARDS;
  function generate() {
    void operation.run(async (profile, signal) => {
      let remaining = amount;
      let replace = composing;
      const seen = new Set(existingWords.map(importWordKey));
      if (!replace) {
        for (const row of draft) seen.add(importWordKey(row.text));
        for (const text of proposed.current) seen.add(importWordKey(text));
      }
      setRequested(amount);
      setCompleted(0);
      setCopied('');
      for (let offset = 0; offset < amount; offset += size) {
        const count = Math.min(amount - offset, size);
        const output = await request(profile, vocabularyTask(pair, plan, count, replace ? [] : proposed.current), signal);
        if (signal.aborted) return;
        const batch = parseVocabulary(output, count, plan.examples, seen);
        setCompleted(offset + count);
        if (!batch.length) continue;
        if (replace) {
          proposed.current = [];
          setLast(plan);
          setEditing(false);
          setDraft([]);
          replace = false;
        }
        const entries = batch.map(item => {
          proposed.current.push(item.text);
          seen.add(importWordKey(item.text));
          return { ...item, id: nextId.current++, selected: true, translatedBy: 'generation' };
        });
        remaining -= entries.length;
        setMissing(remaining);
        setDraft(current => current.concat(entries));
      }
      if (remaining === amount) operation.setError('No suggestions. Try another request.');
    });
  }

  function start() {
    if (!editing || !draft.length) return generate();
    Alert.alert(t('Replace the current cards?'), t('Unsaved changes will be lost.'), [
      { text: t('Cancel'), style: 'cancel' }, { text: t('Replace'), style: 'destructive', onPress: generate },
    ]);
  }

  async function copy() {
    try {
      const rows = prepareDraft(draft, new Set(existingWords.map(importWordKey)), pair.source).ready;
      if (!rows.length) return setCopied(t('Select at least one ready card.'));
      const clipboard = require('expo-clipboard') as typeof import('expo-clipboard');
      const value = Papa.unparse(rows.map(row => [row.text, row.translation, '', '']), { delimiter: '\t', header: false });
      await clipboard.setStringAsync(value);
      setCopied(t('Copied words and translations.'));
    } catch { setCopied(t('Copy failed.')); }
  }

  const send = <Send operation={operation} count={valid ? Math.ceil(amount / size) : 0}
    title={t(composing ? 'Prepare {count} cards' : 'Generate {count} more', { count: amount })}
    disabled={busy || !valid || !plan.topic.trim()} onSend={start} />;
  if (composing || operation.busy) return <ScrollView contentInsetAdjustmentBehavior="automatic" contentContainerStyle={ui.page}
    automaticallyAdjustKeyboardInsets keyboardShouldPersistTaps="handled">
    <Text style={ui.label}>{deckName} · {pair.source} → {pair.target}</Text>
    {operation.busy ? <Text style={ui.note} accessibilityLiveRegion="polite">
      {t('Processed {count} of {total}', { count: completed, total: requested })}
    </Text> : <>
      <Text style={ui.title}>{t('Which words do you need?')}</Text>
      <TextInput value={options.topic} style={ui.input} multiline maxLength={300} accessibilityLabel={t('Which words do you need?')}
        placeholder={t('Common words for ordering food')} placeholderTextColor={colors.muted} onChangeText={topic => change({ topic })} />
      <Text style={ui.label}>{t('Number of cards')}</Text>
      <SelectField label={t('Number of cards')} value={custom ? 'custom' : String(options.count)}
        options={['10', '20', '50', String(MAX_GENERATED_CARDS), 'custom'].map(value => ({ value, label: value === 'custom' ? t('Custom amount') : value }))}
        onChange={value => { setCustom(value === 'custom'); change({ count: value === 'custom' ? 0 : Number(value) }); }} />
      {custom && <TextInput style={ui.input} keyboardType="number-pad" accessibilityLabel={t('Number of cards')}
        value={options.count ? String(options.count) : ''} maxLength={String(MAX_GENERATED_CARDS).length} placeholder={`1–${MAX_GENERATED_CARDS}`}
        onChangeText={value => change({ count: Number(value.replace(/\D/g, '')) })} />}
      {custom && composing && !valid && <Text style={ui.error}>{t('Use a number from 1 to {max}.', { max: MAX_GENERATED_CARDS })}</Text>}
      <Toggle label={t('Include examples')} value={options.examples} onChange={examples => change({ examples })} />
      {options.examples && <Text style={ui.note}>{t('One sentence and its translation per word.')}</Text>}
      <Customize hint={options.hint} onChange={hint => change({ hint })}>
        <LevelPicker level={options.level} change={level => change({ level })} />
        <SelectionPicker value={options.selection} change={selection => change({ selection })} />
      </Customize>
      <Text style={ui.note}>{t('AI suggestions are approximate, not a frequency ranking.')}</Text>
    </>}
    {send}
    {!operation.busy && !!draft.length && <Button title={t('Check entries')} variant="text" onPress={() => setEditing(false)} />}
  </ScrollView>;

  return <TranslationDraft generated draft={draft} existingWords={existingWords} pair={pair} deckName={deckName}
    busy={busy} message={message} onChange={value => { setCopied(''); setDraft(value); }} onMore={() => setEditing(true)}
    sources={<View style={ui.group}>
      <Text style={ui.note}>{last.topic}</Text>
      {last.examples && <Text style={ui.note}>{t('Only unique words are kept. Missing examples can be added later.')}</Text>}
      {missing > 0 && <Text style={ui.note}>{t('Missing or duplicate entries: {count}', { count: missing })}</Text>}
      {missing > 0 && send}
      <Button title={t('Copy TSV')} variant="text" disabled={busy} onPress={() => void copy()} />
      {!!copied && <Text style={ui.note}>{copied}</Text>}
    </View>}
    onSave={({ ready, remaining }) => save(ready, 0, () => setDraft(remaining), remaining.length ? undefined : onFinish)} />;
}
