import { useCallback, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import SelectField from '../components/SelectField';
import Button from '../components/Button';
import { useTranslation } from '../i18n/use-translation';
import type { Message } from '../i18n/messages';
import { colors, fontSize, radius, spacing } from '../theme';
import { AiError, recipient } from './providers';
import { useAi, type Profile } from './connection';

export function useOperation(context: string) {
  const profile = useAi();
  const active = useRef<AbortController | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<Message>();
  const [delay, setDelay] = useState<number>();
  const stop = useCallback(() => {
    active.current?.abort();
    active.current = null;
    setBusy(false);
  }, []);
  useLayoutEffect(() => {
    setError(undefined);
    setBusy(false);
    return () => { active.current?.abort(); active.current = null; };
  }, [context, profile]);
  async function run(work: (config: Profile, signal: AbortSignal) => Promise<void>) {
    if (!profile || active.current) return;
    const controller = new AbortController();
    active.current = controller;
    setBusy(true);
    setDelay(undefined);
    setError(undefined);
    try {
      await work(profile, controller.signal);
    } catch (reason) {
      if (!controller.signal.aborted && reason instanceof AiError) setDelay(reason.retryAfter);
      if (!controller.signal.aborted) setError(reason instanceof AiError ? reason.label : 'AI is unavailable. Try again later.');
    } finally {
      if (active.current === controller) stop();
    }
  }
  return { profile, busy, error, delay, setError, run, stop };
}

export function Toggle({ label, value, onChange }: { label: string; value: boolean; onChange: (value: boolean) => void }) {
  return <View style={ui.line}>
    <Text style={ui.label}>{label}</Text>
    <Switch accessibilityLabel={label} value={value} onValueChange={onChange} trackColor={{ true: colors.primary }} />
  </View>;
}

export function Customize({ hint, onChange, children }: { hint: string; onChange: (value: string) => void; children?: ReactNode }) {
  const t = useTranslation();
  const [open, setOpen] = useState(false);
  return <>
    <Button title={t('Customize')} expanded={open} variant="text" align="start" onPress={() => setOpen(!open)} />
    {open && <View style={ui.group}>
      {children}
      <TextInput style={ui.input} multiline maxLength={300} value={hint} onChangeText={onChange}
        accessibilityLabel={t('Optional instructions')} placeholder={t('Optional instructions')} placeholderTextColor={colors.muted} />
    </View>}
  </>;
}

export function Send({ operation, count, onSend, title, disabled, secondary }: {
  operation: ReturnType<typeof useOperation>; count: number; onSend: () => void; title?: string; disabled?: boolean; secondary?: boolean;
}) {
  const t = useTranslation();
  const { profile, busy, error, stop } = operation;
  if (!profile) return null;
  return <View style={ui.group}>
    <Text style={ui.note}>{recipient(profile)} · {t('Requests: {count}. API charges may apply.', { count })}</Text>
    {error && <Text accessibilityRole="alert" style={ui.error}>{t(error)}{operation.delay ? ' ' + t('Retry in {seconds} s.', { seconds: operation.delay }) : ''}</Text>}
    {busy && <Text style={ui.note} accessibilityLiveRegion="polite">{t('Sending…')}</Text>}
    {busy ? <Button title={t('Stop')} variant="secondary" onPress={stop} /> :
      <Button variant={secondary ? 'secondary' : 'primary'} title={title ?? t('Send to {name}', { name: recipient(profile) })} disabled={disabled || !count} onPress={onSend} />}
  </View>;
}

export const ui = StyleSheet.create({
  group: { gap: spacing.sm },
  page: { padding: spacing.screen, gap: spacing.md, width: '100%', maxWidth: 640, alignSelf: 'center' },
  line: { flexDirection: 'row', gap: spacing.sm, alignItems: 'center', justifyContent: 'space-between', minHeight: 44 },
  title: { color: colors.text, fontSize: fontSize.heading, fontWeight: '700' },
  label: { color: colors.text, fontSize: fontSize.body, fontWeight: '600', flexShrink: 1 },
  note: { color: colors.muted, fontSize: fontSize.caption },
  error: { color: colors.danger, fontSize: fontSize.caption },
  input: { padding: spacing.sm, backgroundColor: colors.surface, borderRadius: radius.input, borderWidth: 1,
    borderColor: colors.border, minHeight: 48, color: colors.text, fontSize: fontSize.body },
});

export function LevelPicker({ level, change }: { level: string; change: (next: string) => void }) {
  const t = useTranslation();
  return <SelectField label={t('Level')} value={level} onChange={change} options={[
    { value: 'any', label: t('Any level') }, { value: 'beginner', label: t('Beginner') },
    { value: 'intermediate', label: t('Intermediate') }, { value: 'advanced', label: t('Advanced') },
  ]} />;
}

export function SelectionPicker({ value, change }: { value: string; change: (next: string) => void }) {
  const t = useTranslation();
  return <SelectField label={t('Selection')} value={value} onChange={change} options={[
    { value: 'both', label: t('Words and expressions') }, { value: 'words', label: t('Words only') },
    { value: 'expressions', label: t('Expressions only') },
  ]} />;
}
