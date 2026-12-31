import { SuggestExample } from './AiExamples';
import { useTranslation } from '../i18n/use-translation';
import { useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { AppIcon } from '@/components/AppIcon';
import Button from '../components/Button';
import { randomUUID } from 'expo-crypto';
import { ExampleSentence, ExampleSource } from '../korean-examples/example-sentence';
import SentenceField from './SentenceField';
import { colors, fontSize, radius, spacing } from '../theme';
import type { Example } from './example';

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
              <AppIcon name="trash" color={colors.danger} size={16} />
            </Pressable>
          </View>
          <SentenceField example={example} word={word} language={language} disabled={disabled}
            onBlur={checkpoint} change={update} />
          <TextInput accessibilityLabel={t('Example translation')} style={styles.input} value={example.translation ?? ''}
            placeholder={t('Example translation (optional)')} placeholderTextColor={colors.muted} multiline editable={!disabled}
            onBlur={checkpoint} onChangeText={translation => update({ ...example, translation })} />
          <ExampleSource example={example} style={styles.hint} />
          {word.trim() && meaning.trim() && !example.corpus && !disabled ?
            <SuggestExample key={JSON.stringify([word, meaning])} pair={{ source: language, target }}
              word={{ id: example.id, text: word, translation: meaning }}
              draft={{ text: example.text, translation: example.translation ?? '' }}
              change={draft => update({ ...example, ...draft, gap: draft.gap ?? null, gapMode: draft.gapMode, grammar: draft.grammar })} /> : null}
        </> : <Pressable accessibilityRole="button" accessibilityState={{ expanded }}
          accessibilityHint={t('Edit example')} disabled={disabled} onPress={() => setActive(example.id)}
          style={({ pressed }) => [styles.summary, pressed && { opacity: 0.6 }]}>
          <View style={styles.line}>
            <View style={{ flex: 1 }}><ExampleSentence word={word} language={language} example={example} style={styles.sentence} /></View>
            <AppIcon name="square.and.pencil" size={16} color={colors.muted} />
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

const styles = StyleSheet.create({
  container: { gap: spacing.xs },
  summary: { minHeight: 44, justifyContent: 'center', gap: spacing.xxs },
  input: {
    minHeight: 44, borderWidth: 1, borderColor: colors.border, borderRadius: radius.input,
    padding: spacing.sm, color: colors.text, backgroundColor: colors.surface, fontSize: fontSize.body,
  },
  example: { gap: spacing.xs, paddingVertical: spacing.xs, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
  sentence: { color: colors.text, fontSize: fontSize.body, writingDirection: 'auto' },
  label: { color: colors.text, fontSize: fontSize.caption, fontWeight: '600' },
  hint: { color: colors.muted, fontSize: fontSize.caption },
  line: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm },
  icon: { width: 44, height: 44, marginRight: -spacing.sm, justifyContent: 'center', alignItems: 'center' },
});
