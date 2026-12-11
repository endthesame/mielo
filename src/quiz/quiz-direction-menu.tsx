import { useTranslation } from '../i18n/use-translation';
import { Host, Icon, Picker } from '@expo/ui';
import { MenuView } from '@expo/ui/community/menu';
import { StyleSheet, Text, View } from 'react-native';
import { colors, fontSize, radius, spacing } from '../theme';
import type { QuizMode } from './quiz';
import { quizModes as directions } from './quiz-preferences';

type Props = {
  value: QuizMode;
  onChange: (mode: QuizMode) => void;
  disabled?: boolean;
  allowsMode?: (mode: QuizMode) => boolean;
  compact?: boolean;
};

export default function QuizDirectionMenu({ value, onChange, disabled, allowsMode, compact }: Props) {
  const t = useTranslation();
  const quizModes = directions.map((mode) => ({ ...mode, label: t(mode.label) }));
  const label = quizModes.find(({ key }) => key === value)?.label ?? t('Mixed');
  const accessibilityLabel = t("Practice direction: {label}", { label });
  const choices = quizModes.filter(({ key }) => !allowsMode || allowsMode(key));
  const chevron = (
    <View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Host matchContents pointerEvents="none">
        <Icon name="chevron.down" size={compact ? 14 : 12} color={colors.primaryDark} />
      </Host>
    </View>
  );

  if (process.env.EXPO_OS === 'web') {
    if (compact) {
      return (
        <View style={[styles.compactTrigger, disabled && styles.disabled]}>
          {chevron}
          <select aria-label={accessibilityLabel} disabled={disabled} value={value}
            onChange={(event) => {
              const mode = choices.find(({ key }) => key === event.currentTarget.value)?.key;
              if (mode) onChange(mode);
            }}
            style={{
              position: 'absolute', inset: 0, width: '100%', height: '100%', appearance: 'none',
              background: 'transparent', border: 0, borderRadius: radius.button, color: 'transparent',
            }}>
            {choices.map(({ key, label: title }) => <option key={key} value={key} style={{ color: colors.text }}>{title}</option>)}
          </select>
        </View>
      );
    }

    return (
      <Host matchContents={{ vertical: true }} style={styles.webTrigger}>
        <Picker selectedValue={value} onValueChange={onChange} enabled={!disabled}
          accessibilityLabel={accessibilityLabel}>
          {choices.map(({ key, label: title }) => <Picker.Item key={key} label={title} value={key} />)}
        </Picker>
      </Host>
    );
  }

  const trigger = (
    <View accessible accessibilityRole="button" accessibilityLabel={accessibilityLabel}
      accessibilityState={{ disabled }} style={[compact ? styles.compactTrigger : styles.trigger, disabled && styles.disabled]}>
      {!compact && <Text style={styles.label}>{label}</Text>}
      {chevron}
    </View>
  );

  if (disabled) return trigger;

  return (
    <MenuView title={t("Direction")} style={styles.menu}
      actions={quizModes.map(({ key, label: title }) => ({
        id: key,
        title,
        state: key === value ? 'on' : 'off',
        attributes: { disabled: allowsMode ? !allowsMode(key) : false },
      }))}
      onPressAction={({ nativeEvent }) => {
        const mode = quizModes.find(({ key }) => key === nativeEvent.event)?.key;
        if (mode && (!allowsMode || allowsMode(mode))) onChange(mode);
      }}>
      {trigger}
    </MenuView>
  );
}

const styles = StyleSheet.create({
  menu: { minHeight: 48, flex: 1 },
  compactTrigger: { minHeight: 48, minWidth: 48, flex: 1, alignItems: 'center', justifyContent: 'center' },
  trigger: {
    minHeight: 48, paddingVertical: spacing.xs, paddingHorizontal: spacing.sm,
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing.xs,
    backgroundColor: colors.surface, borderRadius: radius.button, borderWidth: 1, borderColor: colors.border,
  },
  webTrigger: { minHeight: 48, justifyContent: 'center' },
  label: { color: colors.primaryDark, fontSize: fontSize.caption, fontWeight: '700', flexShrink: 1 },
  disabled: { opacity: 0.45 },
});
