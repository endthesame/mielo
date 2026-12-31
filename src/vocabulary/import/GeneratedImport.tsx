import type { DraftSession } from '../drafts/session';
import { nextRowId } from '../drafts/draft';
import { useAi } from '../../ai/connection';
import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Alert, ScrollView, Text, TextInput, View } from 'react-native';
import Papa from 'papaparse';
import { request } from '../../ai/client';
import { Customize, LevelPicker, SelectionPicker, Send, Toggle, ui, useOperation } from '../../ai/controls';
import { MAX_GENERATED_CARDS, generateVocabulary, vocabularyBatchSize, type GenerationResult, type Generation } from '../../ai/generate';
import Button from '../../components/Button';
import SelectField from '../../components/SelectField';
import { useTranslation } from '../../i18n/use-translation';
import { colors } from '../../theme';
import type { TranslationPair } from '../../translation/engine';
import { ImportIndex, type WordPair, type ImportRow } from './import-row';
import { prepareDraft, type DraftWord } from './photo/draft';
import TranslationDraft from './photo/TranslationDraft';

type Props = {
  pair: TranslationPair; deckName: string; existingWords: WordPair[]; busy: boolean; message: string;
  session: DraftSession;
  onDraftChange: (dirty: boolean) => void;
  save: (rows: ImportRow[], duplicates: number, saved: () => void, finish?: (message: string) => void, remaining?: DraftWord[]) => Promise<void>;
  onFinish: (message: string) => void;
};

export default function GeneratedImport({ pair, deckName, existingWords, busy, message, session, onDraftChange, save, onFinish }: Props) {
  const t = useTranslation();
  const operation = useOperation(JSON.stringify(pair));
  const [options, setOptions] = useState<Generation>({ topic: '', count: 20, level: 'any', selection: 'both', examples: false, hint: '' });
  const [custom, setCustom] = useState(false);
  const ai = useAi();
  const restored = session.initial?.source === 'generated' ? session.initial.rows : undefined;
  const [draft, setDraft] = useState<DraftWord[]>(restored ?? []);
  const [editing, setEditing] = useState(!restored);
  useLayoutEffect(() => {
    session.change({ source: 'generated', rows: draft });
    if (draft.length) onDraftChange(false);
  }, [draft, session, onDraftChange]);
  const [retrySize, setRetrySize] = useState<number>();
  const [result, setResult] = useState<GenerationResult>();
  // A replacement may return only duplicates. Keep the previous draft until a new card arrives.
  const [pending, setPending] = useState<GenerationResult>();
  const [requested, setRequested] = useState(0);
  const [requestCount, setRequestCount] = useState(0);
  const [completed, setCompleted] = useState(0);
  const [copied, setCopied] = useState('');

  const nextId = useRef(useMemo(() => nextRowId(restored ?? []), [restored]));
  function change(patch: Partial<Generation>) {
    onDraftChange(true);
    operation.setError(undefined);
    setRetrySize(undefined);
    setPending(undefined);
    setOptions(current => ({ ...current, ...patch }));
  }
  const composing = editing || !draft.length;
  const currentResult = composing ? pending : result;
  const plan = currentResult?.plan ?? options;
  const amount = currentResult?.missing ?? options.count;
  const size = retrySize ?? vocabularyBatchSize(plan.examples);
  const valid = Number.isInteger(amount) && amount >= 1 && amount <= MAX_GENERATED_CARDS;
  function generate() {
    void operation.run(async (profile, signal) => {
      let replace = composing;
      setRequested(amount);
      setRequestCount(Math.ceil(amount / size));
      setCompleted(0);
      setCopied('');
      await generateVocabulary({
        pair, plan, amount, size, signal, terms: currentResult?.terms ?? [],
        existing: replace ? existingWords : existingWords.concat(draft),
        send: task => request(profile, task, signal),
        onRetrySize: setRetrySize,
        onBatch(progress, rows, completed) {
          setCompleted(completed);
          if (replace && !rows.length) return setPending(progress);
          setResult(progress);
          if (!rows.length) return;
          const entries = rows.map(item => ({
            ...item, id: nextId.current++, selected: true, translatedBy: 'generation',
          }));
          if (replace) {
            setPending(undefined);
            setEditing(false);
            setDraft(entries);
            replace = false;
          } else {
            setDraft(current => current.concat(entries));
          }
        },
      });
      if (!signal.aborted) setRetrySize(undefined);
    });
  }

  function showEditor(value: boolean) {
    operation.setError(undefined);
    setRetrySize(undefined);
    setPending(undefined);
    setEditing(value);
  }

  function start() {
    if (!editing || !draft.length) return generate();
    Alert.alert(t('Replace the current cards?'), t('Unsaved changes will be lost.'), [
      { text: t('Cancel'), style: 'cancel' }, { text: t('Replace'), style: 'destructive', onPress: generate },
    ]);
  }

  async function copy() {
    try {
      const rows = prepareDraft(draft, new ImportIndex(existingWords), pair.source).ready;
      if (!rows.length) return setCopied(t('Select at least one ready card.'));
      const clipboard = require('expo-clipboard') as typeof import('expo-clipboard');
      const value = Papa.unparse(rows.map(row => [row.text, row.translation, '', '']), { delimiter: '\t', header: false });
      await clipboard.setStringAsync(value);
      setCopied(t('Copied words and translations.'));
    } catch { setCopied(t('Copy failed.')); }
  }

  const nextRequests = valid ? Math.ceil(amount / size) : 0;
  const duplicateNote = currentResult && currentResult.duplicates > 0 && !operation.busy &&
    <Text style={ui.note} accessibilityLiveRegion="polite">
      {t('Duplicates skipped in the last attempt: {count}', { count: currentResult.duplicates })}
    </Text>;
  const send = <Send secondary={!composing} operation={operation} count={operation.busy ? requestCount : nextRequests}
    title={retrySize && nextRequests > 1
      ? t('Retry · up to {count} per request', { count: size })
      : t(currentResult ? 'Generate {count} more' : 'Prepare {count} cards', { count: amount })}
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
    {duplicateNote}
    {send}
    {!operation.busy && !!draft.length && <Button title={t('Check entries')} variant="text" onPress={() => showEditor(false)} />}
  </ScrollView>;

  return <TranslationDraft generated onBlur={session.checkpoint} draft={draft} existingWords={existingWords} pair={pair} deckName={deckName}
    busy={busy} message={message} onChange={value => { setCopied(''); setDraft(value); }} onMore={ai ? () => showEditor(true) : undefined}
    sources={<View style={ui.group}>
      {!!plan.topic && <Text style={ui.note}>{plan.topic}</Text>}
      {plan.examples && !draft.some(row => row.example) && <Text style={ui.note}>{t('Missing examples can be added later.')}</Text>}
      {duplicateNote}
      {result && amount > 0 && send}
      <Button title={t('Copy as a table')} variant="text" disabled={busy} onPress={() => void copy()} />
      {!!copied && <Text style={ui.note}>{copied}</Text>}
    </View>}
    onSave={({ ready, remaining, skipped }) => save(ready, skipped, () => setDraft(remaining), remaining.length ? undefined : onFinish, remaining)} />;
}
