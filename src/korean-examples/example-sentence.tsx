import { useTranslation } from '../i18n/use-translation';
import { Text, type StyleProp, type TextStyle } from 'react-native';
import { splitGap } from '../cloze/cloze-gap';
import { colors } from '../theme';
import type { Example } from '../vocabulary/example';

export function ExampleSentence({ example, style }: { example: Example; style?: StyleProp<TextStyle> }) {
  const highlight = example.corpus?.highlight;
  if (!highlight) return <Text selectable style={style}>{example.text}</Text>;
  const { before, answer, after } = splitGap(example.text, highlight);
  return <Text selectable style={style}>{before}<Text style={{ color: colors.primaryDark, fontWeight: '700' }}>{answer}</Text>{after}</Text>;
}

export function ExampleSource({ example, style }: { example: Example; style?: StyleProp<TextStyle> }) {
  const t = useTranslation();
  if (!example.corpus) return null;
  return <Text style={style}>Korean Learning Sentences · {example.corpus.source}
    {example.corpus.translationOriginal === false ? t(" · Machine translation") : ''}</Text>;
}
