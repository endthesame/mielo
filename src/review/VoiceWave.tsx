import { StyleSheet, View } from 'react-native';
import Animated, { Easing, type SharedValue, useAnimatedStyle, useReducedMotion, withTiming } from 'react-native-reanimated';
import { colors } from '../theme';

const heights = [26, 22, 24, 18, 16, 12, 8];
const easing = Easing.bezier(0.23, 1, 0.32, 1);

export class WaveHistory {
  private history: number[] = [];
  private samples = 0;
  private peak = 0;

  push(level: number, sampleCount: number, sampleRate: number) {
    this.peak = Math.max(this.peak, level);
    this.samples += sampleCount;
    if (this.samples < sampleRate * 0.05) return;

    this.history = [this.peak, ...this.history.slice(0, heights.length - 1)];
    this.samples = 0;
    this.peak = 0;
    return this.history;
  }
}

type Levels = SharedValue<number[]>;

function Bar({ levels, index, height }: { levels: Levels; index: number; height: number }) {
  const reduced = useReducedMotion();
  const style = useAnimatedStyle(() => {
    const level = levels.value[index] ?? 0;
    return {
      opacity: reduced ? 0.65 : 0.35 + level * 0.65,
      transform: [{ scaleY: reduced ? 0.45 : withTiming((3 + level * (height - 3)) / height, { duration: 100, easing }) }],
    };
  });
  return <Animated.View style={[styles.bar, { height }, style]} />;
}

export default function VoiceWave({ levels, left }: { levels: Levels; left?: boolean }) {
  return <View style={[styles.wave, left && styles.left]} pointerEvents="none" aria-hidden>
    {heights.map((height, index) => <Bar key={index} levels={levels} index={index} height={height} />)}
  </View>;
}

const styles = StyleSheet.create({
  wave: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  left: { flexDirection: 'row-reverse' },
  bar: { width: 3, borderRadius: 2, backgroundColor: colors.orange },
});
