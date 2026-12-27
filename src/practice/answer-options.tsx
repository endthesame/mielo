import { useEffect } from 'react';
import SuccessMark from './success-mark';
import { playSuccessHaptic } from '../utils/haptics';
import { useTranslation } from '../i18n/use-translation';
import { Host, Icon } from '@expo/ui';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { colors, fontSize, radius, spacing } from '../theme';

type Props = {
  options: readonly { key: string; label: string }[];
  answerKey: string;
  selected: string | undefined;
  onChoose: (key: string) => void;
};

export default function AnswerOptions({ options, answerKey, selected, onChoose }: Props) {
  const t = useTranslation();
  const answered = selected !== undefined;
  const nativeMarks = Platform.OS === 'ios';
  useEffect(() => {
    if (answered && selected === answerKey) void playSuccessHaptic();
  }, [answered, answerKey, selected]);
  return (
    <View style={styles.options}>
      {options.map(({ key, label }, index) => {
        const correct = answered && key === answerKey;
        const wrong = selected === key && !correct;
        const status = correct ? t("Correct answer") : wrong ? t("Your answer, incorrect") : '';
        return (
          <Pressable key={key} accessibilityRole="button"
            accessibilityLabel={status ? `${label}. ${status}` : label}
            accessibilityState={{ disabled: answered, selected: selected === key }}
            disabled={answered} onPress={() => onChoose(key)}
            style={({ pressed }) => [styles.option, nativeMarks && styles.inlineOption, correct && styles.correct, wrong && styles.wrong, pressed && styles.pressed]}>
            {nativeMarks && <Text style={[styles.marker, correct && styles.selectedMarker, wrong && styles.wrongMarker]}>
              {String.fromCharCode(65 + index)}
            </Text>}
            <Text style={[styles.label, nativeMarks && styles.inlineLabel]}>{label}</Text>
            {nativeMarks ? <View style={styles.mark} pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
              {correct ? <SuccessMark animate={selected === key} /> : wrong &&
                <Host matchContents pointerEvents="none"><Icon name="xmark" size={fontSize.body} color={colors.danger} /></Host>}
            </View> : status ? <Text style={[styles.status, wrong && styles.statusWrong]}>{status}</Text> : null}
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  options: { gap: spacing.xs },
  option: {
    minHeight: 56, padding: spacing.sm, borderRadius: radius.button, borderWidth: 1, justifyContent: 'center',
    borderColor: colors.border, backgroundColor: colors.surface, gap: spacing.xs,
  },
  marker: { color: colors.muted, fontSize: fontSize.caption, fontWeight: '600', minWidth: 28, textAlign: 'center',
    backgroundColor: colors.background, borderRadius: 8, overflow: 'hidden', padding: 5 },
  selectedMarker: { color: colors.card, backgroundColor: colors.success },
  wrongMarker: { color: colors.card, backgroundColor: colors.caution },
  inlineOption: { flexDirection: 'row', alignItems: 'center' },
  label: { color: colors.text, fontSize: fontSize.body, fontWeight: '600' },
  inlineLabel: { flex: 1, minWidth: 0 },
  mark: { width: fontSize.heading, alignItems: 'center' },
  pressed: { opacity: 0.7 },
  correct: { backgroundColor: colors.successCard, borderColor: colors.successBorder },
  wrong: { backgroundColor: colors.cautionSoft, borderColor: colors.caution },
  status: { color: colors.primaryDark, fontSize: fontSize.caption, fontWeight: '700' },
  statusWrong: { color: colors.danger },
});
