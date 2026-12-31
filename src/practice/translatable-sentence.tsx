import { useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Animated, { FadeIn, FadeOut, ReduceMotion } from 'react-native-reanimated';
import { useTranslation } from '../i18n/use-translation';
import { colors, fontSize, spacing } from '../theme';
import { cardLayout } from './card-motion';

const show = FadeIn.duration(150).reduceMotion(ReduceMotion.System);
const hide = FadeOut.duration(100).reduceMotion(ReduceMotion.System);

type Props = {
  children: ReactNode;
  label: string;
  translation: string | null;
  revealed?: boolean;
  inline?: boolean;
  wrapSentence?: (sentence: ReactNode) => ReactNode;
};

export default function TranslatableSentence({ children, label, translation, revealed, inline, wrapSentence }: Props) {
  const t = useTranslation();
  const [expanded, setExpanded] = useState(false);
  const text = translation?.trim();
  const sentence = !text || revealed ? children : (
    <Pressable accessibilityRole="button" accessibilityState={{ expanded }}
      accessibilityLabel={label} accessibilityHint={t(expanded ? 'Hide translation' : 'Show translation')}
      onPress={() => setExpanded(value => !value)}
      style={({ pressed }) => [styles.target, inline ? styles.inline : styles.stacked, pressed && styles.pressed]}>
      {children}
      <View style={[styles.chevron, expanded && styles.open]} />
    </Pressable>
  );

  return <>
    {wrapSentence ? wrapSentence(sentence) : sentence}
    {!!text && (revealed || expanded) && <Animated.Text lineBreakStrategyIOS="hangul-word"
      entering={show} exiting={hide} layout={cardLayout} style={[styles.translation, inline && styles.caption]}>
      {text}
    </Animated.Text>}
  </>;
}

const styles = StyleSheet.create({
  target: { minHeight: 44, justifyContent: 'center', alignItems: 'center' },
  inline: { flexDirection: 'row', paddingLeft: 12, gap: 5 },
  stacked: { alignSelf: 'stretch', gap: spacing.xs, paddingVertical: spacing.xxs },
  chevron: { width: 7, height: 7, borderColor: colors.muted, borderRightWidth: 1.5, borderBottomWidth: 1.5,
    marginBottom: 4, transform: [{ rotate: '45deg' }] },
  open: { transform: [{ rotate: '225deg' }] },
  translation: { color: colors.muted, fontSize: fontSize.body, textAlign: 'center', writingDirection: 'auto' },
  caption: { fontSize: fontSize.caption, lineHeight: 20 },
  pressed: { opacity: 0.55 },
});
