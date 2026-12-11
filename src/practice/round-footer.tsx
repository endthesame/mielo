import { StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Button from '../components/Button';
import { colors, spacing } from '../theme';

export default function RoundFooter({ title, onPress }: { title: string; onPress: () => void }) {
  return <SafeAreaView edges={['bottom', 'left', 'right']} style={styles.footer}>
    <View style={styles.content}>
      <Button title={title} onPress={onPress} />
    </View>
  </SafeAreaView>;
}

const styles = StyleSheet.create({
  footer: { backgroundColor: colors.background, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  content: { width: '100%', maxWidth: 560, alignSelf: 'center', paddingHorizontal: spacing.screen, paddingVertical: spacing.sm },
});
