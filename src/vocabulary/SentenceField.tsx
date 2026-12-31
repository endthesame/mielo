import { IconMenu } from '../components/IconMenu';
import { useEffect, useMemo, useRef, useState, type ComponentRef } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { AppIcon } from '../components/AppIcon';
import Button from '../components/Button';
import { analyzeBlank, canAnalyze, resolveBlank, selectionGap } from '../cloze/blank';
import { createGapMatcher, splitGap, type ClozeGap } from '../cloze/cloze-gap';
import GapSentence from '../cloze/gap-sentence';
import { useTranslation } from '../i18n/use-translation';
import { createFormSession } from '../languages/word-forms';
import { colors, fontSize, radius, spacing } from '../theme';
import { changeSentence } from './card-materials';
import type { Blank, Example } from './example';

type Props<T> = {
  example: T;
  language: string;
  word: string;
  disabled: boolean;
  onBlur?: () => void;
  change: (example: T) => void;
};

export default function SentenceField<T extends Partial<Example> & { text: string }>({
  example, language, word, disabled, onBlur, change,
}: Props<T>) {
  const t = useTranslation();
  const matcher = useMemo(() => createGapMatcher(language), [language]);
  const input = useRef<ComponentRef<typeof TextInput>>(null);
  const [editing, setEditing] = useState(false);
  const [focused, setFocused] = useState(false);
  const [selection, setSelection] = useState<ClozeGap>();
  const text = example.text.trim();
  const offset = example.text.length - example.text.trimStart().length;
  const visible = !!text && !!word.trim();
  const saved = visible ? resolveBlank(matcher, example, word) : null;
  const candidate = selection && selectionGap(matcher, text, word, {
    start: Math.max(0, selection.start - offset), end: selection.end - offset,
  });
  const choosing = editing || (focused && !!selection);
  const preview = choosing ? candidate : saved;
  const parts = preview && splitGap(text, preview);
  const latest = useRef({ example, change });
  latest.current = { example, change };

  useEffect(() => {
    if (disabled || focused || choosing || !canAnalyze(language, word, example, matcher)) return;
    let active = true;
    const session = createFormSession();
    const timer = setTimeout(async () => {
      const blank = await analyzeBlank(session, language, word, example);
      if (active && blank) latest.current.change({ ...latest.current.example, ...blank });
    }, 250);
    return () => {
      active = false;
      clearTimeout(timer);
      session.dispose();
    };
  }, [disabled, focused, choosing, language, word, example.text, example.gap, example.gapMode]);

  function finish(blank?: Blank) {
    input.current?.blur();
    setEditing(false);
    setSelection(undefined);
    if (blank) {
      const same = blank.gap && example.gap?.start === blank.gap.start && example.gap.end === blank.gap.end;
      change({ ...example, grammar: same ? example.grammar : null, ...blank });
    }
  }

  function edit() {
    setEditing(true);
    input.current?.focus();
    if (saved) {
      setSelection({ start: saved.start + offset, end: saved.end + offset });
      input.current?.setSelection(saved.start + offset, saved.end + offset);
    }
  }

  return <View style={styles.block}>
    <TextInput ref={input} accessibilityLabel={t('Example sentence')} style={styles.input} value={example.text}
      placeholder={t('Example sentence')} placeholderTextColor={colors.muted} multiline editable={!disabled}
      onFocus={() => setFocused(true)} onBlur={() => { setFocused(false); onBlur?.(); }}
      onSelectionChange={({ nativeEvent }) => {
        const range = nativeEvent.selection;
        setSelection(range.end > range.start ? range : undefined);
      }}
      onChangeText={value => {
        setSelection(undefined);
        change(changeSentence(example, value, word, language));
      }} />
    {visible && (choosing ? <>
      {parts ? <GapSentence before={parts.before} after={parts.after} style={styles.preview} /> :
        <Text style={styles.hint}>{selection ? t('Choose a unique passage that hides the answer and leaves some context.')
          : t('Select the word or phrase to hide in the sentence above.')}</Text>}
      <View style={styles.actions}>
        <Button title={t('Mark blank')} variant="text" disabled={disabled || !candidate}
          onPress={() => candidate && finish({ gap: candidate, gapMode: 'manual' })} />
        <Button title={t('Cancel')} variant="text" disabled={disabled} onPress={() => finish()} />
        <IconMenu label={t('Edit blank')} icon="ellipsis" disabled={disabled} actions={[
          { label: t('Detect automatically'), run: () => finish({ gap: null, gapMode: 'auto' }) },
          { label: t('For reading only'), run: () => finish({ gap: null, gapMode: 'reading' }) },
        ]} />
      </View>
    </> : <Pressable accessibilityRole="button" disabled={disabled} onPress={edit}
      accessibilityLabel={parts ? t('{before} blank {after}', parts) : t('Mark blank')}
      accessibilityHint={t('Edit blank')} style={({ pressed }) => [styles.row, pressed && { opacity: 0.6 }]}>
      {parts ? <View style={styles.summary}>
        <Text style={styles.hint}>{t('In the exercise')}</Text>
        <GapSentence before={parts.before} after={parts.after} style={styles.preview} />
      </View> : <Text style={styles.link}>{example.gapMode === 'reading' ? t('For reading only') : t('Mark blank')}</Text>}
      <AppIcon name="square.and.pencil" color={colors.muted} size={16} />
    </Pressable>)}
  </View>;
}

const styles = StyleSheet.create({
  block: { gap: spacing.xxs },
  input: { minHeight: 44, borderWidth: 1, borderColor: colors.border, borderRadius: radius.input,
    padding: spacing.sm, color: colors.text, backgroundColor: colors.surface, fontSize: fontSize.body },
  summary: { flex: 1, gap: spacing.xxs },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingHorizontal: spacing.xs, minHeight: 44 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center' },
  preview: { color: colors.muted, fontSize: fontSize.body, writingDirection: 'auto' },
  hint: { color: colors.muted, fontSize: fontSize.caption },
  link: { flex: 1, fontSize: fontSize.body, fontWeight: '600', color: colors.primary },
});
