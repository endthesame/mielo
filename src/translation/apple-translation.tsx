import { requireNativeView, requireOptionalNativeModule } from 'expo';
import { Component, useEffect, useEffectEvent, type ReactNode } from 'react';
import { StyleSheet, type ViewProps } from 'react-native';
import { appleLanguage } from './apple-language';
import type { TranslationAvailability, TranslationEngine, TranslationJob, TranslationUpdate } from './engine';

const moduleName = 'MieloTranslation';
type NativeTranslation = { availability: (source: string, target: string) => Promise<TranslationAvailability> };

type NativeProps = ViewProps & {
  job: TranslationJob;
  onUpdate: (event: { nativeEvent: TranslationUpdate }) => void;
};
let NativeTask: ReturnType<typeof requireNativeView<NativeProps>> | undefined;

export const appleTranslation: TranslationEngine = {
  async availability(pair) {
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const nativeModule = requireOptionalNativeModule<NativeTranslation>(moduleName);
      if (!nativeModule) return 'unavailable';
      const source = appleLanguage(pair.source);
      const target = appleLanguage(pair.target);
      if (source === target) return 'unsupported';
      return await Promise.race([
        nativeModule.availability(source, target),
        new Promise<TranslationAvailability>(resolve => { timer = setTimeout(() => resolve('unavailable'), 8_000); }),
      ]);
    } catch (error) {
      return error instanceof RangeError ? 'unsupported' : 'unavailable';
    } finally {
      clearTimeout(timer);
    }
  },

  Task({ job, onUpdate }) {
    return <TaskBoundary key={job.id} onFailure={() => onUpdate({ jobId: job.id, kind: 'failed', reason: 'unavailable' })}>
      <AppleTask job={job} onUpdate={onUpdate} />
    </TaskBoundary>;
  },
};

function AppleTask({ job, onUpdate }: { job: TranslationJob; onUpdate: (event: TranslationUpdate) => void }) {
  const notify = useEffectEvent(onUpdate);
  useEffect(() => {
    const timer = setTimeout(() => notify({ jobId: job.id, kind: 'failed', reason: 'failed' }),
      job.allowDownload ? 300_000 : 45_000);
    return () => clearTimeout(timer);
  }, [job.id, job.allowDownload]);
  NativeTask ??= requireNativeView<NativeProps>(moduleName, 'TranslationTaskHost');
  return <NativeTask pointerEvents="none" accessibilityElementsHidden style={styles.anchor}
    job={{ ...job, source: appleLanguage(job.source), target: appleLanguage(job.target) }}
    onUpdate={event => onUpdate(event.nativeEvent)} />;
}

class TaskBoundary extends Component<{ children: ReactNode; onFailure: () => void }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch() { this.props.onFailure(); }
  render() { return this.state.failed ? null : this.props.children; }
}

const styles = StyleSheet.create({
  anchor: { position: 'absolute', top: 0, left: 0, width: 1, height: 1 },
});
