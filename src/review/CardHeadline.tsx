import { useState } from 'react';
import { StyleSheet, Text, useWindowDimensions } from 'react-native';
import { colors, fontSize } from '../theme';

type Props = { text: string; cue?: boolean };

// Measure once at full size. Re-evaluating after shrinking could alternate between sizes.
export default function CardHeadline(props: Props) {
  const { width, fontScale } = useWindowDimensions();
  return <MeasuredHeadline key={JSON.stringify([props.text, width, fontScale])} {...props} />;
}

function MeasuredHeadline({ text, cue }: Props) {
  const [lines, setLines] = useState<number>();
  const base = cue ? fontSize.title : fontSize.display;
  const size = !lines || lines === 1 ? base : lines === 2 ? 30 : lines === 3 ? 27 : 24;
  return <Text lineBreakStrategyIOS="hangul-word" style={[styles.text, cue ? styles.cue : styles.answer, { fontSize: size }]}
    onTextLayout={lines ? undefined : event => setLines(event.nativeEvent.lines.length)}>
    {text}
  </Text>;
}

const styles = StyleSheet.create({
  text: { width: '100%', color: colors.text, textAlign: 'center' },
  answer: { fontWeight: '800' },
  cue: { fontWeight: '700', letterSpacing: -0.75 },
});
