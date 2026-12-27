import { StyleSheet, View } from 'react-native';
import Animated, { Keyframe, ReduceMotion } from 'react-native-reanimated';
import { colors } from '../theme';

const makePop = () => new Keyframe({
  0: { opacity: 0, transform: [{ scale: 0.85 }] },
  70: { opacity: 1, transform: [{ scale: 1.06 }] },
  100: { opacity: 1, transform: [{ scale: 1 }] },
}).duration(180).reduceMotion(ReduceMotion.System);

const pop = makePop();
const afterFlip = makePop().delay(140);

export default function SuccessMark({ animate = true, large = false, onCardBack = false }: {
  animate?: boolean; large?: boolean; onCardBack?: boolean;
}) {
  const entrance = onCardBack ? afterFlip : pop;
  return <Animated.View entering={animate ? entrance : undefined} style={[styles.mark, large && styles.large]}
    accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
    <View style={[styles.check, large && styles.largeCheck]} />
    {large && <><View style={[styles.stroke, styles.accent]} /><View style={[styles.stroke, styles.orange]} /></>}
  </Animated.View>;
}

const styles = StyleSheet.create({
  mark: { width: 20, height: 20, alignItems: 'center', justifyContent: 'center' },
  large: { width: 52, height: 52, borderRadius: 26, backgroundColor: colors.successSoft },
  check: { width: 11, height: 6, borderBottomWidth: 2, borderLeftWidth: 2,
    borderColor: colors.success, transform: [{ rotate: '-45deg' }], marginTop: -3 },
  largeCheck: { width: 18, height: 9, borderBottomWidth: 3, borderLeftWidth: 3 },
  stroke: { position: 'absolute', width: 3, height: 9, borderRadius: 2 },
  accent: { backgroundColor: colors.primary, top: 4, right: -3, transform: [{ rotate: '25deg' }] },
  orange: { backgroundColor: colors.orange, top: 13, right: -8, transform: [{ rotate: '60deg' }] },
});
