import type { ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { colors } from '../theme';

export default function PaperFan({ children }: { children?: ReactNode }) {
  return <View style={styles.art} pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
    <View style={[styles.page, styles.left]} />
    <View style={[styles.page, styles.right]} />
    <View style={[styles.page, styles.front]}>
      {children ?? <Text style={styles.letter} allowFontScaling={false}>한</Text>}
    </View>
  </View>;
}

const styles = StyleSheet.create({
  art: { alignItems: 'center', justifyContent: 'center', height: 116 },
  page: { position: 'absolute', width: 68, height: 84, borderRadius: 12, borderWidth: 1,
    alignItems: 'center', justifyContent: 'center', borderColor: colors.border },
  left: { backgroundColor: colors.peach, transform: [{ translateX: -26 }, { translateY: 6 }, { rotate: '-22deg' }] },
  right: { backgroundColor: colors.primarySoft, transform: [{ translateX: 26 }, { translateY: 6 }, { rotate: '22deg' }] },
  front: { backgroundColor: colors.card, transform: [{ rotate: '-5deg' }], shadowColor: colors.text,
    shadowOffset: { width: 0, height: 3 }, shadowRadius: 6, shadowOpacity: 0.1 },
  letter: { color: colors.primaryDark, fontSize: 36, fontWeight: '700' },
});
