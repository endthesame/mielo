import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  Easing, FadeIn, FadeOut, ReduceMotion, useAnimatedStyle, useReducedMotion,
  useSharedValue, withSpring, withTiming,
} from 'react-native-reanimated';
import { scheduleOnRN, scheduleOnUI } from 'react-native-worklets';
import { useTranslation } from '../i18n/use-translation';
import { colors, fontSize, spacing } from '../theme';
import { cardLayout } from '../practice/card-motion';
import { exampleParts } from './example-selection';
import PronunciationButton from './PronunciationButton';
import type { ReviewExamples } from './use-review-examples';

const ease = Easing.bezier(0.23, 1, 0.32, 1);
const timing = { duration: 180, easing: ease, reduceMotion: ReduceMotion.System };
const show = FadeIn.duration(150).reduceMotion(ReduceMotion.System);
const hide = FadeOut.duration(100).reduceMotion(ReduceMotion.System);

type Props = { examples: ReviewExamples; word: string; language: string; onPlay?: () => void };

export default function ExampleCarousel({ examples, word, language, onPlay }: Props) {
  const t = useTranslation();
  const { index, items, select } = examples;
  const count = items.length;
  const current = items[index];
  const parts = useMemo(() => exampleParts(current, word, language), [current, word, language]);
  const [translated, setTranslated] = useState(false);
  const reduced = useReducedMotion();
  const drag = useSharedValue(0);
  const direction = useRef(0);

  function move(step: number) {
    direction.current = step;
    setTranslated(false);
    select((index + step + count) % count);
  }

  useLayoutEffect(() => {
    if (!direction.current) return;
    drag.set(reduced ? 0 : direction.current * 52);
    drag.set(withTiming(0, { ...timing, duration: 140 }));
    direction.current = 0;
  }, [index, drag, reduced]);

  function turn(step: number) {
    'worklet';
    if (reduced) {
      scheduleOnRN(move, step);
      return;
    }
    drag.set(withTiming(-step * 75, { ...timing, duration: 70 }, finished => {
      if (finished) scheduleOnRN(move, step);
    }));
  }

  const pan = Gesture.Pan().enabled(count > 1).activeOffsetX([-12, 12]).failOffsetY([-10, 10])
    .onUpdate(event => {
      if (!reduced) drag.set(Math.max(-60, Math.min(60, event.translationX * 0.65)));
    })
    .onEnd(event => {
      const travel = event.translationX + event.velocityX * 0.1;
      if (Math.abs(travel) >= 48) {
        turn(travel < 0 ? 1 : -1);
      } else {
        drag.set(withSpring(0, { duration: 400, dampingRatio: 0.8, velocity: event.velocityX, reduceMotion: ReduceMotion.System }));
      }
    })
    .onFinalize((_, success) => {
      if (!success) drag.set(withTiming(0, timing));
    });
  const slide = useAnimatedStyle(() => ({
    transform: [{ translateX: drag.get() }],
    opacity: 1 - Math.abs(drag.get()) / 75,
  }));

  const text = <Text lineBreakStrategyIOS="hangul-word" style={styles.sentence}>{parts
    ? <>{parts.before}<Text style={styles.highlight}>{parts.answer}</Text>{parts.after}</>
    : current.text}</Text>;
  return <Animated.View layout={cardLayout} style={styles.container}>
    <GestureDetector gesture={pan}>
      <Animated.View style={[styles.page, slide]} collapsable={false}>
        <PronunciationButton key={current.id} text={current.text} language={language} onPlay={onPlay}>
          {current.translation ? <Pressable accessibilityRole="button" accessibilityState={{ expanded: translated }}
            accessibilityLabel={current.text} accessibilityHint={t(translated ? 'Hide translation' : 'Show translation')}
            onPress={() => setTranslated(value => !value)}
            style={({ pressed }) => [styles.target, pressed && styles.pressed]}>
            {text}
            <View style={[styles.chevron, translated && styles.open]} />
          </Pressable> : text}
        </PronunciationButton>
        {translated && current.translation && <Animated.Text lineBreakStrategyIOS="hangul-word" entering={show} exiting={hide} style={styles.translation}>
          {current.translation}
        </Animated.Text>}
      </Animated.View>
    </GestureDetector>
    {count > 1 && <Animated.View layout={cardLayout} style={styles.controls}>
      <Pressable accessibilityRole="button" accessibilityLabel={t('Example {number} of {total}', { number: index + 1, total: count })}
        accessibilityHint={t('Next example')} onPress={() => scheduleOnUI(turn, 1)}
        accessibilityActions={[{ name: 'previous', label: t('Previous example') }]}
        onAccessibilityAction={event => { if (event.nativeEvent.actionName === 'previous') move(-1); }}
        style={({ pressed }) => [styles.indicator, pressed && styles.pressed]}>
        {count > 5 ? <Text style={styles.counter}>{index + 1} / {count}</Text>
          : items.map((item, i) => <Animated.View key={item.id} layout={cardLayout}
            style={[styles.dot, i === index && styles.active]} />)}
      </Pressable>
    </Animated.View>}
  </Animated.View>;
}

const styles = StyleSheet.create({
  container: { marginTop: spacing.xs, paddingHorizontal: spacing.sm, marginHorizontal: -spacing.sm, alignSelf: 'stretch', overflow: 'hidden' },
  page: { minHeight: 44, justifyContent: 'center' },
  target: { minHeight: 44, flexDirection: 'row', justifyContent: 'center', alignItems: 'center', paddingLeft: 12, gap: 5 },
  chevron: { width: 7, height: 7, borderColor: colors.muted, borderRightWidth: 1.5, borderBottomWidth: 1.5,
    marginBottom: 4, transform: [{ rotate: '45deg' }] },
  open: { marginBottom: -4, transform: [{ rotate: '225deg' }] },
  sentence: { flexShrink: 1, color: colors.text, fontSize: fontSize.body, lineHeight: 24, textAlign: 'center' },
  highlight: { fontWeight: '700', color: colors.primaryDark },
  translation: { color: colors.muted, fontSize: fontSize.caption, lineHeight: 20, textAlign: 'center' },
  controls: { alignItems: 'center' },
  indicator: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', minWidth: 44, minHeight: 44, gap: 5 },
  dot: { height: 6, width: 6, borderRadius: 3, backgroundColor: colors.muted, opacity: 0.42 },
  active: { width: 16, backgroundColor: colors.primary, opacity: 1 },
  counter: { fontSize: fontSize.caption, fontVariant: ['tabular-nums'], color: colors.muted },
  pressed: { opacity: 0.55 },
});
