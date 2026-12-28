import { useCallback, useLayoutEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Alert } from 'react-native';
import { useFocusEffect } from 'expo-router';
import type { Message } from '../i18n/messages';
import { useTranslation } from '../i18n/use-translation';
import { appleTranslation } from './apple-translation';
import type { TranslationJob, TranslationPair, TranslationUpdate } from './engine';
import { useTranslationAvailability } from './use-translation-availability';
import { wordTranslationResult } from './word-translation';

export function useWordTranslation(deckId: string, { source, target }: TranslationPair, enabled: boolean) {
  const t = useTranslation();
  const [rowId, setRowId] = useState<number>();
  const [feedback, setFeedback] = useState<Message>();
  const [busy, setBusy] = useState(false);
  const [job, setJob] = useState<TranslationJob>();
  const { availability, setAvailability, available } = useTranslationAvailability({ source, target }, enabled);
  const revision = useRef(0);
  const pending = useRef<{ id: string; job?: TranslationJob; apply: (translation: string) => void } | null>(null);

  const cancel = useCallback(() => {
    pending.current = null;
    setBusy(false);
    setJob(undefined);
  }, []);

  useLayoutEffect(() => {
    setFeedback(undefined);
    return cancel;
  }, [deckId, source, target, enabled, cancel]);

  useFocusEffect(useCallback(() => cancel, [cancel]));

  function clear(id: number) {
    if (rowId !== id) return;
    cancel();
    setRowId(undefined);
    setFeedback(undefined);
  }

  async function start(row: number, text: string, targetName: string, apply: (translation: string) => void) {
    const trimmed = text.trim();
    if (!enabled || !trimmed || pending.current) return;
    const id = String(++revision.current);
    pending.current = { id, apply };
    setRowId(row);
    setBusy(true);
    setFeedback(undefined);
    function run(allowDownload: boolean) {
      if (pending.current?.id !== id) return;
      const next = { id, source, target, items: [{ id: 'word', text: trimmed }], allowDownload };
      pending.current.job = next;
      setJob(next);
    }
    try {
      const status = await appleTranslation.availability({ source, target });
      if (pending.current?.id !== id) return;
      setAvailability(status);
      if (status === 'installed') run(false);
      else if (status === 'downloadRequired') {
        Alert.alert(t('Download translation languages?'), t('iOS needs to download languages to translate into {language}. Connect to the internet.', { language: targetName }), [
          { text: t('Cancel'), style: 'cancel', onPress: () => { if (pending.current?.id === id) cancel(); } },
          { text: t('Download'), onPress: () => run(true) },
        ]);
      } else {
        cancel();
        if (status === 'unavailable') setFeedback('Couldn’t translate. Try again.');
      }
    } catch {
      if (pending.current?.id !== id) return;
      cancel();
      setFeedback('Couldn’t translate. Try again.');
    }
  }

  function update(event: TranslationUpdate) {
    if (pending.current?.id !== event.jobId) return;
    const result = wordTranslationResult(pending.current.job, event);
    if (result !== undefined) {
      pending.current.apply(result);
      cancel();
      AccessibilityInfo.announceForAccessibility(t('Translation added to the field.'));
    } else if (event.kind === 'done' || event.kind === 'failed') {
      cancel();
      if (event.kind === 'failed' && event.reason === 'cancelled') return;
      if (event.kind === 'failed' && (event.reason === 'unsupported' || event.reason === 'downloadRequired')) {
        setAvailability(event.reason);
      } else setFeedback('Couldn’t translate. Try again.');
    }
  }

  return { rowId, clear, busy, job, start, update, available, feedback, availability };
}
