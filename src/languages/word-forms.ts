// One analyzer per language per exercise session. No model is needed for exact answers.
export type FormAnalyzer = {
  sameLexemes(expected: string, actual: string): Promise<boolean>;
  dispose?(): Promise<void>;
};

type LoadAnalyzer = () => Promise<FormAnalyzer | null>;
const analyzers: Record<string, LoadAnalyzer> = {
  ko: async () => (await import('./korean/forms')).openKoreanAnalyzer(),
};

export function createFormSession(registry: Readonly<Record<string, LoadAnalyzer>> = analyzers, timeoutMs = 3000) {
  const active = new Map<string, Promise<FormAnalyzer | null>>();
  const unavailable = new Set<string>();
  let closed = false;

  async function sameLexemes(language: string, expected: string, actual: string) {
    const code = language.split(/[-_]/)[0].toLowerCase();
    const load = registry[code];
    if (closed || !load || unavailable.has(code)) return false;

    // A native model can fail to initialize. Stop waiting and skip it for the rest
    // of this round, keeping the original promise available for cleanup.
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      if (!active.has(code)) active.set(code, load());
      const comparison = active.get(code)!.then(analyzer =>
        !closed && !!analyzer && !unavailable.has(code) && analyzer.sameLexemes(expected, actual));
      const timeout = new Promise<boolean>(resolve => {
        timer = setTimeout(() => {
          unavailable.add(code);
          resolve(false);
        }, timeoutMs);
      });
      return await Promise.race([comparison, timeout]);
    } catch {
      unavailable.add(code);
      return false;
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

  return { sameLexemes, dispose };
}
