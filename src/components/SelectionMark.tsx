import { StyleSheet, View } from 'react-native';
import { colors, radius } from '../theme';
import { AppIcon } from './AppIcon';

export function SelectionMark({ checked, radio }: { checked: boolean | 'mixed'; radio?: boolean }) {
  return <View style={[styles.check, radio && styles.radio, checked !== false && styles.checked]}>
    {checked && <AppIcon name={checked === 'mixed' ? 'minus' : 'checkmark'} size={13} color={colors.surface} />}
  </View>;
}

const styles = StyleSheet.create({
  check: { width: 24, height: 24, flexShrink: 0, borderRadius: 6, borderWidth: 1.5, borderColor: colors.muted, alignItems: 'center', justifyContent: 'center' },
  radio: { borderRadius: radius.round },
  checked: { backgroundColor: colors.primaryDark, borderColor: colors.primaryDark },
});
