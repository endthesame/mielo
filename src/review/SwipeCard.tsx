import { useTranslation } from '../i18n/use-translation';
import { useLayoutEffect, type ReactNode } from 'react';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { Easing, interpolate, Extrapolation, ReduceMotion, useAnimatedStyle, useSharedValue, withDelay, withSequence, withSpring, withTiming } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { colors, fontSize, spacing, studyCard } from '../theme';
import { nextCard } from '../practice/card-motion';
import SuccessMark from '../practice/success-mark';
import type { RecallChoice } from './review-flow';
import PronunciationButton from './PronunciationButton';

type Props = { advancing: boolean; cue: string; image?: string; revealed: boolean; answer: string; language: string; reading: string | null; note: string | null; example: string | null; frontAccessory?: ReactNode; tone?: 'success' | 'miss'; onPronounce?: () => void; onReveal: () => void; onRecall: (choice: RecallChoice) => void };

const flipTiming = { duration: 240, easing: Easing.bezier(0.65, 0, 0.35, 1), reduceMotion: ReduceMotion.System };

export default function SwipeCard({ advancing, cue, image, revealed, answer, language, reading, note, example, frontAccessory, tone, onPronounce, onReveal, onRecall }: Props) {
  const t = useTranslation();
  const x = useSharedValue(0);
  const bloom = useSharedValue(1);
  const flip = useSharedValue(revealed ? 1 : 0);

  useLayoutEffect(() => {
    flip.set(revealed ? withTiming(1, flipTiming) : 0);
    if (!revealed) x.set(0);
  }, [revealed, flip, x]);

  useLayoutEffect(() => {
    if (revealed && tone === 'success') {
      const easing = Easing.bezier(0.18, 0.8, 0.25, 1);
      bloom.set(withDelay(120, withSequence(
        withTiming(0.975, { duration: 0 }),
        withTiming(1.012, { duration: 258, easing, reduceMotion: ReduceMotion.System }),
        withTiming(1, { duration: 202, easing, reduceMotion: ReduceMotion.System }),
      ), ReduceMotion.System));
    } else bloom.set(1);
  }, [revealed, tone, bloom]);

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
      transform: [{ perspective: 1000 }, { rotateY: `${(progress - 1) * 180}deg` }, { scale: bloom.get() }],
    };
  });
  return <Animated.View entering={advancing ? nextCard : undefined}>
    <View pointerEvents="none" style={[styles.sheet, styles.bottom]} />
    <View pointerEvents="none" style={styles.sheet} />
    <GestureDetector gesture={pan}><Animated.View style={[styles.frame, movement]}>
      <Animated.View style={[styles.face, revealed && styles.outgoing, front]}
        pointerEvents={revealed ? 'none' : 'auto'} accessibilityElementsHidden={revealed}
        importantForAccessibility={revealed ? 'no-hide-descendants' : 'auto'}>
        {!revealed && <>
          <Animated.View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={[styles.overlay, styles.known, left]}><Text style={styles.knownText}>{t("REMEMBERED")}</Text></Animated.View>
          <Animated.View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={[styles.overlay, styles.unknown, right]}><Text style={styles.unknownText}>{t("FORGOT")}</Text></Animated.View>
        </>}
        <View style={styles.content}>
          <View pointerEvents="none" style={styles.prompt} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
            <Text style={styles.label}>{t("Translation cue")}</Text>
            {image && <Image source={{ uri: image }} style={styles.image} resizeMode="contain" />}
            <Text style={styles.cue}>{cue}</Text>
          </View>
          {frontAccessory}
          <Pressable style={({ pressed }) => [StyleSheet.absoluteFill, pressed && styles.pressedFace]}
            onPress={onReveal} disabled={revealed} accessibilityRole="button"
            accessibilityLabel={t("Prompt: {cue}. Show answer", { cue })}
            accessibilityActions={[{ name: 'remembered', label: t("Remembered") }, { name: 'forgot', label: t("Forgot") }]}
            onAccessibilityAction={({ nativeEvent }) => {
              if (nativeEvent.actionName === 'remembered') onRecall('remembered');
              if (nativeEvent.actionName === 'forgot') onRecall('not-remembered');
            }} />
        </View>
      </Animated.View>
      {revealed && <Animated.View style={[styles.face, styles.content, tone === 'success' && styles.success,
        tone === 'miss' && styles.miss, back]}>
        {tone === 'success' && <View style={styles.status} accessible accessibilityLabel={t("Correct answer")}><SuccessMark onCardBack /></View>}
        <PronunciationButton text={answer} language={language} onPlay={onPronounce} />
        <Text style={styles.detail}>{cue}</Text>
        {reading && <Text style={styles.detail}>{reading}</Text>}
        {note && <Text style={styles.detail}>{note}</Text>}
        {example && <Text style={[styles.detail, styles.example]}>{example}</Text>}
      </Animated.View>}
    </Animated.View></GestureDetector>
  </Animated.View>;
}
const styles = StyleSheet.create({
  frame: { marginTop: spacing.lg, marginBottom: 26 },
  sheet: { position: 'absolute', bottom: 21, height: 42, left: 6, right: 6, borderRadius: studyCard.borderRadius,
    backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border },
  bottom: { bottom: 16, left: 13, right: 13, backgroundColor: colors.primarySoft },
  face: { ...studyCard, backfaceVisibility: 'hidden' },
  outgoing: { position: 'absolute', top: 0, left: 0, right: 0 },
  content: { minHeight: 285, padding: spacing.lg, justifyContent: 'center', alignItems: 'center', gap: spacing.xs },
  prompt: { width: '100%', alignItems: 'center', gap: spacing.sm },
  label: { color: colors.muted, fontSize: fontSize.caption, fontWeight: '600', textAlign: 'center' },
  cue: { color: colors.text, fontSize: fontSize.title, fontWeight: '700', letterSpacing: -0.75, textAlign: 'center' },
  detail: { color: colors.muted, fontSize: fontSize.caption, textAlign: 'center' },
  example: { marginTop: spacing.sm },
  image: { width: '100%', height: 150 },
  success: { backgroundColor: colors.successCard, borderColor: colors.successBorder },
  miss: { backgroundColor: colors.missCard, borderColor: colors.missBorder },
  status: { alignSelf: 'center', backgroundColor: colors.successSoft, padding: spacing.xxs, borderRadius: 14 },
  overlay: { ...StyleSheet.absoluteFill, zIndex: 1, borderRadius: studyCard.borderRadius, justifyContent: 'flex-start', alignItems: 'flex-end', padding: spacing.lg },
  known: { backgroundColor: colors.successSoft },
  unknown: { backgroundColor: colors.peach },
  knownText: { color: colors.success, fontWeight: '800' },
  unknownText: { color: colors.caution, fontWeight: '800' },
  pressedFace: { backgroundColor: colors.background, opacity: 0.2, borderRadius: studyCard.borderRadius },
});
