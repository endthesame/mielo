import { useTranslation } from '../i18n/use-translation';
import { Text, type StyleProp, type TextStyle } from 'react-native';
import { exampleParts, type Example } from '../vocabulary/example';
import { colors } from '../theme';

export function ExampleSentence({ example, style, word = '', language = 'ko' }: { example: Example; word?: string; language?: string; style?: StyleProp<TextStyle> }) {
  const highlight = exampleParts(example, word, language);
  if (!highlight) return <Text selectable style={style}>{example.text}</Text>;
  const { before, answer, after } = highlight;
  return <Text selectable style={style}>{before}<Text style={{ color: colors.primaryDark, fontWeight: '700' }}>{answer}</Text>{after}</Text>;
}

export function ExampleSource({ example, style, word = '', language = 'ko' }: { example: Example; word?: string; language?: string; style?: StyleProp<TextStyle> }) {
  const t = useTranslation();
  if (example.ai) return <Text style={style}>{t('AI-generated example')}</Text>;
  if (!example.corpus) return null;
  return <Text style={style}>Korean Learning Sentences · {example.corpus.source}</Text>;
}
