import { Pressable, StyleSheet, Text, View } from 'react-native';
import SelectField from '../components/SelectField';
import { colors, fontSize, radius, spacing } from '../theme';

export default function SettingsPicker({ label, value, options, expanded, disabled, onChange }: {
  label: string; value: string; options: { value: string; label: string }[];
  expanded: boolean; disabled: boolean; onChange: (value: string) => void;
}) {
  if (!expanded) return <SelectField label={label} value={value} options={options} disabled={disabled} onChange={onChange} inset />;

  return <View style={styles.choices} accessibilityRole="radiogroup" accessibilityLabel={label}>
    {options.map((option) => {
      const selected = value === option.value;
      return <Pressable key={option.value} accessibilityRole="radio" accessibilityState={{ checked: selected, disabled }}
        disabled={disabled} onPress={() => onChange(option.value)}
        style={({ pressed }) => [styles.choice, selected && styles.selectedChoice, pressed && styles.pressed, disabled && styles.disabled]}>
        <View style={[styles.radio, selected && styles.selectedRadio]} />
        <Text style={styles.choiceText}>{option.label}</Text>
      </Pressable>;
    })}
  </View>;
}

const styles = StyleSheet.create({
  choices: { backgroundColor: colors.surface, borderRadius: radius.button, padding: spacing.xxs },
  choice: { flexDirection: 'row', minHeight: 44, alignItems: 'center', padding: spacing.xs, gap: spacing.xs, borderRadius: radius.input },
  selectedChoice: { backgroundColor: colors.primarySoft },
  choiceText: { flex: 1, color: colors.text, fontSize: fontSize.body },
  radio: { width: 18, height: 18, borderRadius: 9, borderWidth: 2, borderColor: colors.muted },
  selectedRadio: { borderWidth: 5, borderColor: colors.primary },
  pressed: { opacity: 0.7 },
  disabled: { opacity: 0.55 },
});
