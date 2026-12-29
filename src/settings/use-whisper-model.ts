import { useEffect, useRef, useState } from 'react';
import { useTranslation } from '../i18n/use-translation';
import { prepareWhisperModel } from '../speech/whisper-engine';

export function useWhisperModel(onBusyChange: (busy: boolean) => void) {
  const t = useTranslation();
  const controller = useRef<AbortController | null>(null);
  const [working, setWorking] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  useEffect(() => () => controller.current?.abort(), []);

  async function prepare() {
    if (controller.current) return false;
    const task = new AbortController();
    controller.current = task;
    setWorking(true);
    onBusyChange(true);
    setError('');
    setMessage('');
    try {
      await prepareWhisperModel(setMessage, task.signal);
      if (task.signal.aborted) return false;
      setMessage(t('Model ready.'));
      return true;
    } catch (reason) {
      setMessage('');
      if (!task.signal.aborted) {
        console.warn('Could not prepare Whisper:', reason);
        setError(t('Couldn’t prepare the model. Check your connection and try again.'));
      }
      return false;
    } finally {
      controller.current = null;
      setWorking(false);
      onBusyChange(false);
    }
  }

  return { prepare, working, message, error, cancel: () => controller.current?.abort(),
    clear: () => { setMessage(''); setError(''); } };
}
