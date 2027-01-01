import { languageCode } from './language-code';
import type { ClozeGap } from '../cloze/cloze-gap';

export type SentenceMatch = { gap: ClozeGap; grammar: string | null };

export type FormAnalyzer = {
  sameLexemes(expected: string, actual: string): Promise<boolean>;
  locate?(word: string, text: string): Promise<SentenceMatch | null>;
  dispose?(): Promise<void>;
};

type LoadAnalyzer = () => Promise<FormAnalyzer | null>;
type FormProvider = {
  open: LoadAnalyzer;
  // Some scripts need a dictionary boundary check even for literal matches.
  checkExact?: boolean;
};

const providers: Record<string, FormProvider> = {
  ja: { open: async () => (await import('./japanese/forms')).openJapaneseAnalyzer(), checkExact: true },
  ko: { open: async () => (await import('./korean/forms')).openKoreanAnalyzer() },
};
const analyzers = Object.fromEntries(Object.entries(providers).map(([code, provider]) => [code, provider.open]));

export function checkExactBoundaries(language: string) {
  return providers[languageCode(language)]?.checkExact === true;
}

export function supportsForms(language: string) {
  return Object.hasOwn(analyzers, languageCode(language));
}

export function createFormSession(registry: Readonly<Record<string, LoadAnalyzer>> = analyzers, timeoutMs = 3000) {
  const active = new Map<string, Promise<FormAnalyzer | null>>();
  const unavailable = new Set<string>();
  let closed = false;

  async function run<T>(language: string, action: (analyzer: FormAnalyzer) => Promise<T>) {
    const code = languageCode(language);
    const load = registry[code];
    if (closed || !load || unavailable.has(code)) return undefined;

    // A native model can fail to initialize. Stop waiting and skip it for the rest
    // of this round, keeping the original promise available for cleanup.
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      if (!active.has(code)) active.set(code, load());
      const comparison = active.get(code)!.then(analyzer =>
        !closed && analyzer && !unavailable.has(code) ? action(analyzer) : undefined);
      const timeout = new Promise<undefined>(resolve => {
        timer = setTimeout(() => {
          unavailable.add(code);
          resolve(undefined);
        }, timeoutMs);
      });
      return await Promise.race([comparison, timeout]);
    } catch {
      unavailable.add(code);
      return undefined;
    } finally {
      clearTimeout(timer);
    }
  }

  function dispose() {
    closed = true;
    for (const pending of active.values()) {
      void pending.then(analyzer => analyzer?.dispose?.()).catch(() => {});
    }
    active.clear();
  }

  return {
    async sameLexemes(language: string, expected: string, actual: string) {
      return (await run(language, analyzer => analyzer.sameLexemes(expected, actual))) ?? false;
    },
    // undefined means unavailable, null means the analyzer found no unambiguous match.
    locate(language: string, word: string, text: string) {
      return run(language, async analyzer => analyzer.locate?.(word, text));
    },
    dispose,
  };
}
