import { useEffect, useState } from 'react';
import { Alert, AppState } from 'react-native';
import type { Deck } from '../../decks/deck';
import { useTranslation } from '../../i18n/use-translation';
import type { VocabularyRepository } from '../vocabulary';
import type { CardDraft } from './draft';
import { createDraftSession, type DraftSession } from './session';

export function useCardDraft(deck: Deck, repository: VocabularyRepository) {
  const t = useTranslation();
  const [session, setSession] = useState<DraftSession>();
  const [count, setCount] = useState(0);
  const [busy, setBusy] = useState(false);
  const pair = { source: deck.targetLanguage, target: deck.translationLanguage };

  useEffect(() => {
    if (session) {
      const listener = AppState.addEventListener('change', state => {
        if (state !== 'active') session.checkpoint();
      });
      return () => {
        listener.remove();
        session.checkpoint();
      };
    }
    let active = true;
    repository.draftCount(deck.id).then(value => {
      if (active) setCount(value);
    }).catch(() => { /* Keep normal deck actions available. */ });
    return () => { active = false; };
  }, [deck.id, repository, session]);

  function begin(initial: CardDraft | null = null) {
    setSession(createDraftSession(pair, initial, draft => repository.writeDraft(deck.id, draft)));
  }

  async function resume(open: (source: CardDraft['source']) => void) {
    setBusy(true);
    try {
      const draft = await repository.readDraft(deck.id);
      if (!draft) return setCount(0);
      function restore(value: CardDraft) {
        begin(value);
        open(value.source);
      }
      if (draft.pair.source === pair.source && draft.pair.target === pair.target) return restore(draft);
      Alert.alert(t('Deck languages changed'), t('Check the words and translations before adding them.'), [
        { text: t('Cancel'), style: 'cancel' },
        { text: t('Continue'), onPress: () => restore(draft) },
      ]);
    } catch {
      Alert.alert(t('Couldn’t open the draft.'));
    } finally {
      setBusy(false);
    }
  }

  function discard() {
    Alert.alert(t('Delete draft?'), t('Unsaved changes will be lost.'), [
      { text: t('Cancel'), style: 'cancel' },
      { text: t('Delete'), style: 'destructive', onPress: async () => {
        setBusy(true);
        try {
          await repository.writeDraft(deck.id, null);
          setCount(0);
        } catch {
          Alert.alert(t('Couldn’t delete the draft.'));
        } finally {
          setBusy(false);
        }
      } },
    ]);
  }

  function finish() {
    setSession(undefined);
    setCount(0);
  }

  async function close(exit: () => void) {
    if (busy) return;
    function leave() {
      setSession(undefined);
      exit();
    }
    setBusy(true);
    try {
      await session?.close();
      leave();
    } catch {
      Alert.alert(t('Couldn’t save the draft.'), t('Unsaved changes will be lost.'), [
        { text: t('Keep editing'), style: 'cancel' },
        { text: t('Close without saving'), style: 'destructive', onPress: () => { session?.abandon(); leave(); } },
      ]);
    } finally {
      setBusy(false);
    }
  }

  return { session, count, busy, begin, resume, discard, close, finish };
}
