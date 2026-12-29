import { Easing, Keyframe, LinearTransition, ReduceMotion } from 'react-native-reanimated';

// The new prompt starts on the paper just behind the current card.
export const nextCard = new Keyframe({
  0: { opacity: 0.78, transform: [{ translateY: 7 }, { scale: 0.984 }] },
  100: { opacity: 1, transform: [{ translateY: 0 }, { scale: 1 }], easing: Easing.bezier(0.23, 1, 0.32, 1) },
}).duration(140).reduceMotion(ReduceMotion.System);

// Keep the paper layers and the controls below the card in sync as its content changes.
export const cardLayout = LinearTransition.duration(180)
  .easing(Easing.bezier(0.23, 1, 0.32, 1)).reduceMotion(ReduceMotion.System);
