import { useTranslation } from '../i18n/use-translation';
import { useDeckPreference } from '../practice/use-deck-preference';
import { StyleSheet, Text, View } from 'react-native';
import ModeRow from '../study/mode-row';
import { colors, fontSize, spacing } from '../theme';
import type { QuizMode } from './quiz';
import QuizDirectionMenu from './quiz-direction-menu';
import { defaultQuizMode, quizPreference } from './quiz-preferences';

type Props = { deckId: string; onStart: () => void; disabled?: boolean };

export default function QuizLaunchRow({ deckId, onStart, disabled }: Props) {
  const { mode, change, busy, error } = useDeckPreference(deckId, quizPreference, defaultQuizMode,
    'Couldn’t load the practice direction.', 'Couldn’t save the direction. Try again.');
  return (
    <View style={styles.container}>
      <QuizLaunchControls mode={mode} disabled={disabled || busy}
        onStart={onStart} onChange={change} />
      {error && <Text style={styles.error} accessibilityRole="alert">{error}</Text>}
    </View>
  );
}

export function QuizLaunchControls({ mode, disabled, onStart, onChange, allowsMode }: {
  mode: QuizMode; disabled?: boolean; onStart: () => void; onChange: (mode: QuizMode) => void;
  allowsMode?: (mode: QuizMode) => boolean;
}) {
  const t = useTranslation();
  return <ModeRow title={t("Multiple choice")} icon="square.grid.2x2" onPress={onStart}
    disabled={disabled || allowsMode?.(mode) === false}>
    <QuizDirectionMenu inline value={mode} disabled={disabled} onChange={onChange} allowsMode={allowsMode} />
  </ModeRow>;
}

const styles = StyleSheet.create({
  container: { gap: spacing.xs },
  error: { color: colors.danger, fontSize: fontSize.caption },
});
