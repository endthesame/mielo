import type { TinyEvent, TinyWord, getTinyASR } from 'tinyasr-expo';
import type { LiveSpeechSession, LiveTranscript, SpeechResult } from '../speech-engine';
import { t } from '../../i18n/messages';

type Session = Awaited<ReturnType<NonNullable<ReturnType<typeof getTinyASR>>['start']>>;
type Render = (words: readonly TinyWord[]) => string;
const maxChunk = 32000;
const maxQueued = maxChunk * 3;

type Transcript = { words: TinyWord[]; preview: TinyWord[] };

function updateTranscript(current: Transcript, event: TinyEvent): Transcript {
  switch (event.type) {
    case 'partial': return { words: current.words, preview: [...event.open, ...event.tail] };
    case 'commit': return { words: [...current.words, ...event.words], preview: [] };
    case 'replace': return { words: event.words, preview: [] };
    case 'eou': return current;
  }
}

export function createTinyStream(session: Session, render: Render, onText: (update: LiveTranscript) => void,
  onError: (error: unknown) => void, release: () => void): LiveSpeechSession {
  let transcript: Transcript = { words: [], preview: [] };
  let queued = 0;
  let pending = Promise.resolve();
  let ending: Promise<SpeechResult> | undefined;
  let closing: Promise<void> | undefined;
  let failed = false;

  function consume(events: TinyEvent[]) {
    const previous = transcript;
    transcript = events.reduce(updateTranscript, previous);
    if (previous !== transcript && !closing && !ending) {
      const { words, preview } = transcript;
      onText({ segment: 0, text: render([...words, ...preview]), confirmedText: render(words) });
    }
  }

  function fail() {
    if (closing || failed) return;
    failed = true;
    onError(new Error(t('Couldn’t recognize speech. Try again or type your answer.')));
  }

  return {
    pushAudio(data) {
      if (ending || closing || failed || !data.byteLength) return;
      if (data.byteLength % 2 || queued + data.byteLength > maxQueued) return fail();
      // The audio callback may reuse the buffer before this job reaches Swift.
      const bytes = new Uint8Array(data.slice(0));
      queued += bytes.length;
      pending = pending.then(async () => {
        for (let offset = 0; offset < bytes.length && !closing && !failed; offset += maxChunk) {
          consume(await session.push(bytes.length <= maxChunk ? bytes : bytes.slice(offset, offset + maxChunk)));
        }
      }).catch(fail).finally(() => { queued -= bytes.length; });
    },
    finish() {
      return ending ??= pending.then(async () => {
        if (closing || failed) return { candidates: [] };
        consume(await session.finish());
        const text = render(transcript.words).trim();
        return { candidates: !closing && text ? [text] : [] };
      });
    },
    close() {
      return closing ??= (ending ?? pending).catch(() => {}).then(() => session.close()).finally(release);
    },
  };
}
