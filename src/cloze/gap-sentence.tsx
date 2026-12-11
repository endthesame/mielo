import { useTranslation } from '../i18n/use-translation';
import { StyleSheet, Text, type StyleProp, type TextStyle } from 'react-native';
import { colors } from '../theme';

type Props = { before: string; after: string; answer?: string; style?: StyleProp<TextStyle>; heading?: boolean };

export default function GapSentence({ before, after, answer, style, heading }: Props) {
  const t = useTranslation();
  return (
    <Text style={style} accessibilityRole={heading ? 'header' : undefined}
      accessibilityLabel={answer === undefined ? t("{before} blank {after}", { before, after }) : `${before}${answer}${after}`}>
      {before}<Text style={styles.gap}>{answer ?? '____'}</Text>{after}
    </Text>
  );
}

const styles = StyleSheet.create({
  gap: { fontWeight: '800', color: colors.primaryDark },
});
