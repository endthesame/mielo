import { useCallback, useLayoutEffect, useRef, useState, type Dispatch, type SetStateAction } from 'react';
import { AccessibilityInfo, Alert } from 'react-native';
import { useTranslation } from '../../../i18n/use-translation';
import { appleTranslation } from '../../../translation/apple-translation';
import type { TranslationItem, TranslationJob, TranslationPair, TranslationUpdate } from '../../../translation/engine';
import { useTranslationAvailability } from '../../../translation/use-translation-availability';
import type { DraftWord } from './draft';
import { applyDraftTranslations, undoDraftTranslations } from './draft-translation';

const chunkSize = 32;
let nextOperationId = 0;
type Status = 'running' | 'done' | 'failed' | 'stopped';
type Progress = { id: string; total: number; processed: number; status: Status; rowId?: number };
type Operation = {
  id: string;
  originals: Map<number, DraftWord>;
  items: TranslationItem[];
  offset: number;
  job?: TranslationJob;
  seen: Set<number>;
  buffer: Map<number, string>;
  frame?: number;
};

export function usePhotoTranslation({ source, target }: TranslationPair, change: Dispatch<SetStateAction<DraftWord[]>>) {
  const t = useTranslation();
  const { availability, setAvailability, available } = useTranslationAvailability({ source, target });
  const active = useRef<Operation | null>(null);
  const [job, setJob] = useState<TranslationJob>();
  const [progress, setProgress] = useState<Progress>();

  const discard = useCallback(() => {
    const operation = active.current;
    active.current = null;
    if (operation?.frame !== undefined) cancelAnimationFrame(operation.frame);
  }, []);

  useLayoutEffect(() => {
    setJob(undefined);
    setProgress(undefined);
    return discard;
  }, [source, target, discard]);

  function flush(operation: Operation) {
    if (operation.frame !== undefined) cancelAnimationFrame(operation.frame);
    operation.frame = undefined;
    if (active.current !== operation) return;
    const translated = operation.buffer;
    operation.buffer = new Map();
    if (translated.size) change(draft => applyDraftTranslations(draft, operation.originals, translated, operation.id));
    const processed = operation.seen.size;
    setProgress(current => current?.id === operation.id ? { ...current, processed } : current);
  }

  function finish(status: Exclude<Status, 'running'>) {
    const operation = active.current;
    if (!operation) return;
    flush(operation);
    discard();
    setJob(undefined);
    setProgress(current => current?.id === operation.id ? { ...current, status } : current);
  }

  function nextChunk(operation: Operation, allowDownload: boolean) {
    if (active.current !== operation) return;
    const offset = operation.offset;
    const items = operation.items.slice(offset, offset + chunkSize);
    const next = { id: `${operation.id}:${offset}`, source, target, items, allowDownload };
    operation.offset += items.length;
    operation.job = next;
    setJob(next);
  }

  async function start(rows: DraftWord[], targetName: string, rowId?: number) {
    if (active.current || !rows.length || !available) return;
    const operation: Operation = {
      id: String(++nextOperationId), originals: new Map(rows.map(row => [row.id, row])),
      items: rows.map(row => ({ id: String(row.id), text: row.text.trim() })),
      offset: 0, seen: new Set(), buffer: new Map(),
    };
    active.current = operation;
    setProgress({ id: operation.id, total: rows.length, processed: 0, status: 'running', rowId });
    const status = await appleTranslation.availability({ source, target });
    if (active.current !== operation) return;
    setAvailability(status);
    if (status === 'installed') nextChunk(operation, false);
    else if (status === 'downloadRequired') {
      Alert.alert(t('Download translation languages?'), t('iOS needs to download languages to translate into {language}. Connect to the internet.', { language: targetName }), [
        { text: t('Cancel'), style: 'cancel', onPress: () => { if (active.current === operation) finish('stopped'); } },
        { text: t('Download'), onPress: () => nextChunk(operation, true) },
      ]);
    } else finish('failed');
  }

  function update(event: TranslationUpdate) {
    const operation = active.current;
    const currentJob = operation?.job;
    if (!operation || currentJob?.id !== event.jobId) return;
    if (event.kind === 'item') {
      if (!currentJob.items.some(item => item.id === event.itemId)) return;
      const id = Number(event.itemId);
      if (operation.seen.has(id)) return;
      operation.seen.add(id);
      operation.buffer.set(id, event.text);
      operation.frame ??= requestAnimationFrame(() => flush(operation));
    } else if (event.kind === 'done') {
      if (operation.offset < operation.items.length) {
        flush(operation);
        nextChunk(operation, false);
      } else {
        finish('done');
        AccessibilityInfo.announceForAccessibility(t('Translation complete.'));
      }
    } else if (event.kind === 'failed') {
      if (event.reason === 'unsupported' || event.reason === 'unavailable' || event.reason === 'downloadRequired') {
        setAvailability(event.reason);
      }
      finish(event.reason === 'cancelled' ? 'stopped' : 'failed');
    }
  }

  function undo() {
    if (!progress || active.current) return;
    change(draft => undoDraftTranslations(draft, progress.id));
    setProgress(undefined);
  }

  function cancelForSave() {
    discard();
    setJob(undefined);
    setProgress(undefined);
  }

  return { available, availability, job, progress, start, update, undo, stop: () => finish('stopped'), cancelForSave };
}
