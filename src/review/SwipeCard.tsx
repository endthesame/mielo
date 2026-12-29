import { useTranslation } from '../i18n/use-translation';
import { useLayoutEffect, useState, type ReactNode } from 'react';
import { Image, Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { Easing, interpolate, Extrapolation, ReduceMotion, useAnimatedStyle, useSharedValue, withDelay, withSequence, withSpring, withTiming } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { colors, fontSize, radius, spacing, studyCard } from '../theme';
import { cardLayout, nextCard } from '../practice/card-motion';
import SuccessMark from '../practice/success-mark';
import type { RecallChoice } from './review-flow';
import ExampleCarousel from './ExampleCarousel';
import type { ReviewExamples } from './use-review-examples';
import CardHeadline from './CardHeadline';
import PronunciationButton from './PronunciationButton';

type Props = { advancing: boolean; cue: string; image?: string; revealed: boolean; answer: string; language: string; reading: string | null; note: string | null; examples: ReviewExamples | null; frontAccessory?: ReactNode; tone?: 'success' | 'miss'; onPronounce?: () => void; onReveal: () => void; onRecall: (choice: RecallChoice) => void };

const flipTiming = { duration: 240, easing: Easing.bezier(0.65, 0, 0.35, 1), reduceMotion: ReduceMotion.System };

export default function SwipeCard({ advancing, cue, image, revealed, answer, language, reading, note, examples, frontAccessory, tone, onPronounce, onReveal, onRecall }: Props) {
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
        withTiming(0.986, { duration: 0 }),
        withTiming(1.006, { duration: 150, easing, reduceMotion: ReduceMotion.System }),
        withTiming(1, { duration: 140, easing, reduceMotion: ReduceMotion.System }),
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
    <Animated.View layout={cardLayout} pointerEvents="none" style={[styles.sheet, styles.bottom]} />
    <Animated.View layout={cardLayout} pointerEvents="none" style={styles.sheet} />
    <GestureDetector gesture={pan}><Animated.View style={[styles.frame, movement]}>
      <Animated.View style={[styles.face, revealed && styles.outgoing, front]}
        pointerEvents={revealed ? 'none' : 'auto'} accessibilityElementsHidden={revealed}
        importantForAccessibility={revealed ? 'no-hide-descendants' : 'auto'}>
        {!revealed && <>
          <Animated.View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={[styles.overlay, styles.known, left]}><Text style={styles.knownText}>{t("REMEMBERED")}</Text></Animated.View>
          <Animated.View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={[styles.overlay, styles.unknown, right]}><Text style={styles.unknownText}>{t("FORGOT")}</Text></Animated.View>
        </>}
        <View style={styles.content}>
          <CardPrompt cue={cue} image={image} hasSlots={!!frontAccessory} />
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
      {revealed && <Animated.View layout={cardLayout} style={[styles.face, styles.content, styles.answerFace, tone === 'success' && styles.success,
        tone === 'miss' && styles.miss, back]}>
        {tone === 'success' && <View style={styles.status} accessible accessibilityLabel={t("Correct answer")}><SuccessMark onCardBack /></View>}
        <PronunciationButton text={answer} language={language} onPlay={onPronounce} />
        <Text style={styles.translation}>{cue}</Text>
        {reading && <Text style={styles.detail}>{reading}</Text>}
        {note && <CardNote text={note} />}
        {examples && <ExampleCarousel examples={examples} word={answer} language={language} onPlay={onPronounce} />}
      </Animated.View>}
    </Animated.View></GestureDetector>
  </Animated.View>;
}

function CardPrompt({ cue, image, hasSlots }: { cue: string; image?: string; hasSlots: boolean }) {
  const t = useTranslation();
  const { height } = useWindowDimensions();
  const [aspectRatio, setAspectRatio] = useState(1);
  const [cueHeight, setCueHeight] = useState(0);
  const [width, setWidth] = useState<number>();
  const available = height * 0.24 - Math.max(0, cueHeight - 40) - (hasSlots ? 40 : 0);
  const imageHeight = Math.min(170, Math.max(110, available), width ? width / aspectRatio : 170);
  return <View pointerEvents="none" style={styles.prompt} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
    <Text style={styles.label}>{t("Translation cue")}</Text>
    {image && <Image source={{ uri: image }} resizeMode="contain" style={{ height: imageHeight, aspectRatio, borderRadius: radius.input }}
      onLoad={({ nativeEvent: { source } }) => {
        if (source.width && source.height) setAspectRatio(source.width / source.height);
      }} />}
    <View style={styles.headline} onLayout={image ? ({ nativeEvent: { layout } }) => {
      setWidth(layout.width);
      setCueHeight(layout.height);
    } : undefined}>
      <CardHeadline cue text={cue} />
    </View>
  </View>;
}

function CardNote({ text }: { text: string }) {
  const t = useTranslation();
  const [long, setLong] = useState(false);
  const [expanded, setExpanded] = useState(false);
  return <View style={styles.note}>
    <Text style={styles.detail} numberOfLines={long && !expanded ? 2 : undefined}
      onTextLayout={long ? undefined : event => setLong(event.nativeEvent.lines.length > 2)}>{text}</Text>
    {long && <Pressable accessibilityRole="button" accessibilityState={{ expanded }}
      onPress={() => setExpanded(value => !value)} style={({ pressed }) => [styles.toggle, pressed && styles.pressedFace]}>
      <Text style={styles.toggleText}>{t(expanded ? 'Collapse note' : 'Show full note')}</Text>
    </Pressable>}
  </View>;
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
  headline: { width: '100%' },
  answerFace: { paddingVertical: 36 },
  translation: { color: colors.muted, fontSize: fontSize.body, textAlign: 'center' },
  note: { marginTop: spacing.xs, alignItems: 'center' },
  toggle: { justifyContent: 'center', minHeight: 44, paddingHorizontal: spacing.sm },
  toggleText: { color: colors.primaryDark, fontWeight: '600', fontSize: fontSize.caption },
  detail: { color: colors.muted, fontSize: fontSize.caption, textAlign: 'center' },
  success: { backgroundColor: colors.successCard, borderColor: colors.successBorder },
  miss: { backgroundColor: colors.missCard, borderColor: colors.missBorder },
  status: { position: 'absolute', top: spacing.xs, right: spacing.md, backgroundColor: colors.successSoft, padding: spacing.xxs, borderRadius: 14 },
  overlay: { ...StyleSheet.absoluteFill, zIndex: 1, borderRadius: studyCard.borderRadius, justifyContent: 'flex-start', alignItems: 'flex-end', padding: spacing.lg },
  known: { backgroundColor: colors.successSoft },
  unknown: { backgroundColor: colors.peach },
  knownText: { color: colors.success, fontWeight: '800' },
  unknownText: { color: colors.caution, fontWeight: '800' },
  pressedFace: { backgroundColor: colors.background, opacity: 0.2, borderRadius: studyCard.borderRadius },
});
