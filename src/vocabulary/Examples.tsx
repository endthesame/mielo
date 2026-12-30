import { SuggestExample } from './AiExamples';
import { useTranslation } from '../i18n/use-translation';
import { useMemo, useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { createGapMatcher, splitGap, type ClozeGap } from '../cloze/cloze-gap';
import GapSentence from '../cloze/gap-sentence';
import { LibraryIcon } from '../decks/library-controls';
import Button from '../components/Button';
import { randomUUID } from 'expo-crypto';
import { ExampleSentence, ExampleSource } from '../korean-examples/example-sentence';
import { changeSentence } from './card-materials';
import { colors, fontSize, radius, spacing } from '../theme';
import type { Example } from './example';

export type ExampleDraft = { ai?: boolean; text: string; translation: string };

type Props = {
  word: string;
  language: string;
  meaning: string;
  target: string;
  examples: Example[];
  disabled: boolean;
  onChange: (examples: Example[]) => void;
  checkpoint?: () => void;
};

export function emptyExample(): Example {
  return { id: randomUUID(), text: '', translation: null, gap: null };
}

export default function Examples({ word, language, meaning, target, examples, disabled, onChange, checkpoint }: Props) {
  const t = useTranslation();
  const [active, setActive] = useState(() => examples.find(e => !e.text.trim())?.id);
  const matcher = useMemo(() => createGapMatcher(language), [language]);
  function append() {
    const next = emptyExample();
    onChange([...examples, next]);
    setActive(next.id);
  }
  function remove(example: Example) {
    const discard = () => onChange(examples.filter(item => item.id !== example.id));
    if (!example.text && !example.translation) return discard();
    Alert.alert(t('Delete example?'), example.text, [
      { text: t('Cancel'), style: 'cancel' },
      { text: t('Delete'), style: 'destructive', onPress: discard },
    ]);
  }
  return <View style={styles.container}>
    {examples.map(example => {
      const expanded = active === example.id;
      const update = (next: Example) => onChange(examples.map(item => item.id === next.id ? next : item));
      return <View key={example.id} style={styles.example}>
        {expanded ? <>
          <View style={styles.line}>
            <Text style={styles.label}>{t('Example sentence')}</Text>
            <Pressable accessibilityRole="button" accessibilityLabel={t('Delete example')} disabled={disabled}
              style={({ pressed }) => [styles.icon, pressed && { opacity: 0.6 }]} onPress={() => remove(example)}>
              <LibraryIcon name="trash" color={colors.danger} size={16} />
            </Pressable>
          </View>
          <TextInput accessibilityLabel={t('Example sentence')} style={styles.input} value={example.text}
            placeholder={t('Example sentence')} placeholderTextColor={colors.muted} multiline editable={!disabled}
            onBlur={checkpoint} onChangeText={text => update(changeSentence(example, text))} />
          <TextInput accessibilityLabel={t('Example translation')} style={styles.input} value={example.translation ?? ''}
            placeholder={t('Example translation (optional)')} placeholderTextColor={colors.muted} multiline editable={!disabled}
            onBlur={checkpoint} onChangeText={translation => update({ ...example, translation })} />
          <ExampleSource example={example} style={styles.hint} />
          {word.trim() && meaning.trim() && !example.corpus && !disabled ?
            <SuggestExample key={JSON.stringify([word, meaning])} pair={{ source: language, target }}
              word={{ id: example.id, text: word, translation: meaning }}
              draft={{ text: example.text, translation: example.translation ?? '' }}
              change={draft => update({ ...example, ...draft, gap: null })} /> : null}
          <BlankEditor key={example.text} example={example} matcher={matcher} word={word}
            disabled={disabled} onChange={gap => update({ ...example, gap })} />
        </> : <Pressable accessibilityRole="button" accessibilityState={{ expanded }}
          accessibilityHint={t('Edit example')} disabled={disabled} onPress={() => setActive(example.id)}
          style={({ pressed }) => [styles.summary, pressed && { opacity: 0.6 }]}>
          <View style={styles.line}>
            <View style={{ flex: 1 }}><ExampleSentence example={example} style={styles.sentence} /></View>
            <LibraryIcon name="square.and.pencil" size={16} color={colors.muted} />
          </View>
          {!example.text.trim() && <Text style={styles.hint}>{t('Enter an example sentence.')}</Text>}
          {!!example.translation && <Text style={styles.hint}>{example.translation}</Text>}
          <ExampleSource example={example} style={styles.hint} />
        </Pressable>}
      </View>;
    })}
    {!examples.some(item => item.id === active && !item.text.trim()) && <Button title={t('Add example')} variant="text" align="start" disabled={disabled}
      onPress={() => {
        const blank = examples.find(item => !item.text.trim());
        if (blank) setActive(blank.id);
        else append();
      }} />}
  </View>;
}

function BlankEditor({ example, matcher, word, disabled, onChange }: {
  example: Example; matcher: ReturnType<typeof createGapMatcher>; word: string;
  disabled: boolean; onChange: (gap: ClozeGap | null) => void;
}) {
  const t = useTranslation();
  const [fragment, setFragment] = useState<string>();
  const text = example.text.trim();
  if (!text || !word.trim()) return null;
  const saved = example.corpus && !example.gap ? null : matcher.resolve(text, word, example.gap);
  function apply(gap: ClozeGap | null) {
    onChange(gap);
    setFragment(undefined);
  }
  if (fragment === undefined) return <>
    {saved && <Preview text={text} gap={saved} />}
    <Button title={saved ? t('Edit blank') : t('Mark blank')} variant="text" align="start" disabled={disabled}
      onPress={() => setFragment(saved ? splitGap(text, saved).answer : '')} />
  </>;
  const candidate = matcher.find(text, fragment, 'manual');
  const next = candidate && matcher.resolve(text, word, candidate);
  return <>
    <Text style={styles.label}>{t('Text to hide')}</Text>
    <TextInput accessibilityLabel={t('Text to hide')} style={styles.input} value={fragment} editable={!disabled}
      autoCorrect={false} autoCapitalize="none" onChangeText={setFragment} />
    {next ? <Preview text={text} gap={next} /> : <Text style={styles.hint}>{candidate
      ? t('The answer is still visible in the sentence. Choose a different passage.')
      : t('Enter or paste a passage that appears only once in the sentence.')}</Text>}
    <Button title={t('Save blank')} variant="secondary" disabled={disabled || !next} onPress={() => apply(next)} />
    <View style={styles.actions}>
      <Button title={t('Cancel')} variant="text" disabled={disabled} onPress={() => setFragment(undefined)} />
      {example.gap && !example.corpus && <Button title={t('Detect automatically')} variant="text" disabled={disabled} onPress={() => apply(null)} />}
    </View>
  </>;
}

function Preview({ text, gap }: { text: string; gap: ClozeGap }) {
  const t = useTranslation();
  const { before, after } = splitGap(text, gap);
  return <View style={styles.previewBlock}>
    <Text style={styles.hint}>{t("In the exercise")}</Text>
    <GapSentence before={before} after={after} style={styles.preview} />
  </View>;
}

const styles = StyleSheet.create({
  container: { gap: spacing.xs },
  summary: { minHeight: 44, justifyContent: 'center', gap: spacing.xxs },
  input: {
    minHeight: 44, borderWidth: 1, borderColor: colors.border, borderRadius: radius.input,
    padding: spacing.sm, color: colors.text, backgroundColor: colors.surface, fontSize: fontSize.body,
  },
  example: { gap: spacing.xs, paddingVertical: spacing.xs, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
  actions: { flexDirection: 'row', flexWrap: 'wrap' },
  sentence: { color: colors.text, fontSize: fontSize.body, writingDirection: 'auto' },
  previewBlock: { gap: spacing.xs, paddingVertical: spacing.xs },
  preview: { color: colors.muted, fontSize: fontSize.body, writingDirection: 'auto' },
  label: { color: colors.text, fontSize: fontSize.caption, fontWeight: '600' },
  hint: { color: colors.muted, fontSize: fontSize.caption },
  line: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm },
  icon: { width: 44, height: 44, marginRight: -spacing.sm, justifyContent: 'center', alignItems: 'center' },
});
