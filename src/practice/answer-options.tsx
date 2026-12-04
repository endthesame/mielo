import { Pressable, StyleSheet, Text, View } from 'react-native';
import { colors, fontSize, radius, spacing } from '../theme';

type Props = {
  options: readonly { key: string; label: string }[];
  answerKey: string;
  selected: string | undefined;
  onChoose: (key: string) => void;
};

export default function AnswerOptions({ options, answerKey, selected, onChoose }: Props) {
  const answered = selected !== undefined;
  return (
    <View style={styles.options}>
      {options.map(({ key, label }) => {
        const correct = answered && key === answerKey;
        const wrong = selected === key && !correct;
        return (
          <Pressable key={key} accessibilityRole="button"
            accessibilityState={{ disabled: answered, selected: selected === key }}
            disabled={answered} onPress={() => onChoose(key)}
            style={({ pressed }) => [styles.option, correct && styles.correct, wrong && styles.wrong, pressed && styles.pressed]}>
            <Text style={styles.label}>{label}</Text>
            {correct && <Text style={styles.correctLabel}>Правильный ответ</Text>}
            {wrong && <Text style={styles.wrongLabel}>Ваш ответ</Text>}
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  options: { gap: spacing.xs },
  option: {
    minHeight: 52, padding: spacing.md, borderRadius: radius.button, borderWidth: 1,
    borderColor: colors.border, backgroundColor: colors.surface, justifyContent: 'center', gap: spacing.xs,
  },
  label: { color: colors.text, fontSize: fontSize.body, fontWeight: '600' },
  pressed: { opacity: 0.7 },
  correct: { backgroundColor: colors.softBlue, borderColor: colors.primary },
  wrong: { backgroundColor: colors.peach, borderColor: colors.danger },
  correctLabel: { color: colors.primaryDark, fontSize: fontSize.caption, fontWeight: '700' },
  wrongLabel: { color: colors.danger, fontSize: fontSize.caption, fontWeight: '700' },
});
