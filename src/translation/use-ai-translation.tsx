import { useState } from 'react';
import { Alert, Text, View } from 'react-native';
import { randomUUID } from 'expo-crypto';
import { request } from '../ai/client';
import { Customize, Send, ui, useOperation } from '../ai/controls';
import { recipient } from '../ai/providers';
import { byId, translateTask, translationResult } from '../ai/tasks';
import { EditorSheet } from '../components/Sheet';
import Button from '../components/Button';
import { useTranslation } from '../i18n/use-translation';
import LanguagePicker from '../languages/LanguagePicker';
import type { TranslationPair } from './engine';

type Row = { id: number; text: string; translation: string; revision?: number; translatedBy?: string };
type Apply = (originals: Map<number, Row>, translations: Map<number, string>, operation: string) => void;

export function useAiTranslation(pair: TranslationPair, apply: Apply, undo: (operation: string) => void) {
  const operation = useOperation(JSON.stringify([pair.source, pair.target]));
  const { profile, busy } = operation;
  const t = useTranslation();
  const [rows, setRows] = useState<Row[]>([]);
  const [target, setTarget] = useState(pair.target);
  const [hint, setHint] = useState('');
  const [quickId, setQuickId] = useState<number>();
  const [limited, setLimited] = useState(false);
  const [batchId, setBatchId] = useState('');
  const [processed, setProcessed] = useState(0);
  const [last, setLast] = useState<string>();
  const [partial, setPartial] = useState(false);

  function choose(items: Row[], local?: () => void) {
    if (busy) return;
    if (!profile) return local?.();
    function open() {
      setQuickId(undefined);
      setLimited(items.length > 100);
      setTarget(pair.target);
      setRows(items.slice(0, 100));
      setBatchId(randomUUID());
      setProcessed(0);
      setHint('');
      operation.setError(undefined);
    }
    if (items.length === 1 && profile.instant) {
      Alert.alert(t('Translate'), items[0].text, [
        ...(local ? [{ text: t('System translation'), onPress: local }] : []),
        { text: t('Translate with {name}', { name: recipient(profile) }), onPress: () => start(items) },
        { text: t('Customize'), onPress: open },
        { text: t('Cancel'), style: 'cancel' },
      ]);
      return;
    }
    if (!local) return open();
    Alert.alert(t('Translate'), undefined, [
      { text: t('System translation'), onPress: local },
      { text: t('Translate with {name}', { name: recipient(profile) }), onPress: open },
      { text: t('Cancel'), style: 'cancel' },
    ]);
  }

  function close() {
    operation.stop();
    setRows([]);
    operation.setError(undefined);
  }

  function start(quick?: Row[]) {
    const entries = quick ?? rows;
    void operation.run(async (config, signal) => {
      setQuickId(quick?.[0].id);
      // Resuming a stopped batch must keep all fills under one undo action.
      const id = quick ? randomUUID() : batchId;
      let skipped = !quick && processed > 0 && partial;
      setPartial(skipped);
      for (let offset = quick ? 0 : processed; offset < entries.length; offset += 20) {
        const batch = entries.slice(offset, offset + 20);
        const items = batch.map(row => ({ id: String(row.id), text: row.text.trim() }));
        const output = await request(config, translateTask(quick ? pair : { source: pair.source, target }, items, quick ? '' : hint), signal);
        const valid = byId(output, items, translationResult);
        if (signal.aborted) return;
        const translations = new Map<number, string>();
        for (const item of valid.values()) translations.set(Number(item.id), item.translation);
        skipped ||= translations.size !== batch.length;
        if (translations.size) {
          apply(new Map(batch.map(row => [row.id, row])), translations, id);
          setLast(id);
        }
        setPartial(skipped);
        if (!quick) setProcessed(offset + batch.length);
      }
      setRows([]);
    });
  }

  const sheet = profile && rows.length > 0 && <EditorSheet title={t('Translate')} onClose={close}>
    <View style={ui.group}>
      <Text style={ui.label}>{t('Words to translate: {count}', { count: rows.length })}</Text>
      <Text style={ui.note}>{pair.source} → {target} · {rows.slice(0, 4).map(row => row.text).join(', ')}{rows.length > 4 && '…'}</Text>
      {limited && <Text style={ui.note}>{t('Only the first 100 empty entries will be sent.')}</Text>}
      {target !== pair.target && <Text style={ui.note}>{t('This language differs from the deck.')}</Text>}
      {!busy && !processed && <Customize hint={hint} onChange={setHint}>
        <LanguagePicker value={target} onChange={setTarget} />
      </Customize>}
      {(busy || processed > 0) && <Text style={ui.note}>{t('Processed {count} of {total}', { count: processed, total: rows.length })}</Text>}
      <Send operation={operation} count={Math.ceil((rows.length - processed) / 20)} onSend={() => start()} />
    </View>
  </EditorSheet>;
  const feedback = <>
    {busy && !rows.length && <Button title={t('Stop request')} variant="text" onPress={operation.stop} />}
    {!rows.length && operation.error && <Text style={ui.error} accessibilityRole="alert">{t(operation.error)}</Text>}
    {partial && <Text style={ui.note}>{t('Some entries were skipped. Check the draft.')}</Text>}
    {last && <Button title={t('Undo fill')} variant="text" onPress={() => { undo(last); setLast(undefined); }} />}
  </>;
  return { available: !!profile, choose, sheet, feedback, busy, quickId: busy ? quickId : undefined };
}
