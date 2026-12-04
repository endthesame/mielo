import { useLayoutEffect } from 'react';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { Easing, interpolate, Extrapolation, ReduceMotion, useAnimatedStyle, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { Host, Icon } from '@expo/ui';
import { colors } from '../theme';
import type { RecallChoice } from './review-flow';
import PronunciationButton from './PronunciationButton';

type Props = { cue: string; image?: string; revealed: boolean; answer: string; language: string; reading: string | null; note: string | null; example: string | null; onReveal: () => void; onRecall: (choice: RecallChoice) => void };

const flipTiming = { duration: 240, easing: Easing.bezier(0.65, 0, 0.35, 1), reduceMotion: ReduceMotion.System };

export default function SwipeCard({ cue, image, revealed, answer, language, reading, note, example, onReveal, onRecall }: Props) {
  const x = useSharedValue(0);
  const flip = useSharedValue(revealed ? 1 : 0);

  useLayoutEffect(() => {
    flip.set(revealed ? withTiming(1, flipTiming) : 0);
    if (!revealed) x.set(0);
  }, [revealed, flip, x]);

  const pan = Gesture.Pan().enabled(!revealed).activeOffsetX([-12, 12]).failOffsetY([-12, 12])
    .onUpdate((event) => { x.set(event.translationX); })
    .onEnd((event) => {
      const projected = event.translationX + event.velocityX * 0.15;
      if (Math.abs(projected) > 95) scheduleOnRN(onRecall, projected < 0 ? 'remembered' : 'not-remembered');
      x.set(withSpring(0, { duration: 400, dampingRatio: 0.8, velocity: event.velocityX, reduceMotion: ReduceMotion.System }));
    })
    .onFinalize((_event, success) => {
      if (!success && x.get() !== 0) {
        x.set(withSpring(0, { duration: 400, dampingRatio: 0.8, reduceMotion: ReduceMotion.System }));
      }
    });
  const movement = useAnimatedStyle(() => ({ transform: [{ translateX: x.get() }, { rotate: `${x.get() / 35}deg` }] }));
  const left = useAnimatedStyle(() => ({ opacity: interpolate(x.get(), [-90, -10, 0], [1, 0.2, 0], Extrapolation.CLAMP) }));
  const right = useAnimatedStyle(() => ({ opacity: interpolate(x.get(), [0, 10, 90], [0, 0.2, 1], Extrapolation.CLAMP) }));
  const front = useAnimatedStyle(() => {
    const progress = revealed ? flip.get() : 0;
    return {
      opacity: progress < 0.5 ? 1 : 0,
      transform: [{ perspective: 1000 }, { rotateY: `${progress * 180}deg` }],
    };
  });
  const back = useAnimatedStyle(() => {
    const progress = flip.get();
    return {
      opacity: progress >= 0.5 ? 1 : 0,
      transform: [{ perspective: 1000 }, { rotateY: `${(progress - 1) * 180}deg` }],
    };
  });
  const prompt = <>
    {image && <Image source={{ uri: image }} style={styles.image} resizeMode="contain" />}
    <Text style={styles.cue}>{cue}</Text>
  </>;

  return <View>
    <GestureDetector gesture={pan}><Animated.View style={[styles.frame, movement]}>
      <Animated.View style={[styles.face, revealed && styles.outgoing, front]}
        pointerEvents={revealed ? 'none' : 'auto'} accessibilityElementsHidden={revealed}
        importantForAccessibility={revealed ? 'no-hide-descendants' : 'auto'}>
        {!revealed && <>
          <Animated.View pointerEvents="none" style={[styles.overlay, styles.known, left]}><Text style={styles.knownText}>ВСПОМНИЛ</Text></Animated.View>
          <Animated.View pointerEvents="none" style={[styles.overlay, styles.unknown, right]}><Text style={styles.unknownText}>НЕ ВСПОМНИЛ</Text></Animated.View>
        </>}
        <Pressable style={styles.content} onPress={onReveal} disabled={revealed} accessibilityRole="button"
          accessibilityLabel={`Подсказка: ${cue}. Показать ответ`}>
          <View style={styles.mark} /><Text style={styles.label}>ВСПОМНИТЕ СЛОВО</Text>
          {prompt}
          <Text style={styles.hint}>Нажмите, чтобы увидеть ответ</Text>
        </Pressable>
      </Animated.View>
      {revealed && <Animated.View style={[styles.face, styles.content, back]}>
        <View style={styles.mark} /><Text style={styles.label}>ОТВЕТ</Text>
        {prompt}
        <PronunciationButton text={answer} language={language} />
        {reading && <Text style={styles.detail}>{reading}</Text>}
        {note && <Text style={styles.detail}>{note}</Text>}
        {example && <Text style={styles.detail}>Пример: {example}</Text>}
      </Animated.View>}
    </Animated.View></GestureDetector>
    {!revealed && <View style={styles.actions}>
      <Pressable accessibilityRole="button" accessibilityLabel="Вспомнил" onPress={() => onRecall('remembered')} style={({ pressed }) => [styles.action, pressed && styles.pressed]}><Host matchContents pointerEvents="none"><Icon name="checkmark" size={20} color={colors.primaryDark} /></Host></Pressable>
      <Text style={styles.actionText}>← Вспомнил   ·   Не вспомнил →</Text>
      <Pressable accessibilityRole="button" accessibilityLabel="Не вспомнил" onPress={() => onRecall('not-remembered')} style={({ pressed }) => [styles.action, { backgroundColor: colors.peach }, pressed && styles.pressed]}><Host matchContents pointerEvents="none"><Icon name="xmark" size={20} color="#88310D" /></Host></Pressable>
    </View>}
  </View>;
}
const styles = StyleSheet.create({
  frame: { marginVertical: 12 },
  face: { backgroundColor: colors.surface, borderRadius: 24, overflow: 'hidden', backfaceVisibility: 'hidden', borderBottomWidth: 4, borderBottomColor: colors.border },
  outgoing: { position: 'absolute', top: 0, left: 0, right: 0 },
  content: { padding: 24, flexGrow: 1, justifyContent: 'center', minHeight: 210 }, mark: { width: 30, height: 4, borderRadius: 2, backgroundColor: colors.orange, marginBottom: 16 },
  label: { color: colors.primaryDark, fontSize: 11, letterSpacing: 1.2, fontWeight: '700' }, cue: { color: colors.text, fontSize: 30, fontWeight: '700', marginVertical: 24 }, hint: { color: colors.muted, fontSize: 14 }, image: { width: '100%', height: 150, marginVertical: 8 },
  detail: { color: colors.muted, fontSize: 16, lineHeight: 22, marginTop: 8 },
  overlay: { position: 'absolute', top: 0, bottom: 0, left: 0, right: 0, zIndex: 1, justifyContent: 'flex-start', alignItems: 'flex-end', padding: 22 }, known: { backgroundColor: '#E0E7FF' }, unknown: { backgroundColor: '#FFEDD5' }, knownText: { color: colors.primaryDark, fontWeight: '800' }, unknownText: { color: '#88310D', fontWeight: '800' },
  actions: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 }, action: { width: 48, height: 48, borderRadius: 24, backgroundColor: colors.softBlue, justifyContent: 'center', alignItems: 'center' }, actionText: { color: colors.muted, fontSize: 13, flexShrink: 1, textAlign: 'center' },
  pressed: { opacity: 0.7 },
});
