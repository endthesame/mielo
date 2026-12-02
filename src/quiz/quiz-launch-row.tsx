import { useFocusEffect } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Button from '../components/Button';
import { colors, fontSize, radius, spacing } from '../theme';
import type { QuizMode } from './quiz';
import QuizDirectionMenu from './quiz-direction-menu';
import { defaultQuizMode, getQuizMode, setQuizMode } from './quiz-preferences';

type Props = { deckId: string; onStart: () => void; disabled?: boolean };

export default function QuizLaunchRow({ deckId, onStart, disabled }: Props) {
  const [mode, setMode] = useState<QuizMode>(defaultQuizMode);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const writePending = useRef(false);

  useFocusEffect(useCallback(() => {
    let active = true;
    setLoading(true);
    setError(null);
    getQuizMode(deckId).then((value) => {
      if (active) setMode(value);
    }).catch((err) => {
      console.error('Failed to load quiz direction:', err);
      if (active) setError('Не удалось загрузить направление.');
    }).finally(() => {
      if (active) setLoading(false);
    });
    return () => { active = false; };
  }, [deckId]));

  async function changeDirection(value: QuizMode) {
    if (writePending.current || value === mode) return;
    writePending.current = true;
    setSaving(true);
    setError(null);
    try {
      await setQuizMode(deckId, value);
      setMode(value);
    } catch (err) {
      console.error('Failed to save quiz direction:', err);
      setError('Не удалось сохранить направление. Попробуйте ещё раз.');
    } finally {
      writePending.current = false;
      setSaving(false);
    }
  }

  const inactive = disabled || loading || saving;
  return (
    <View style={styles.container}>
      <View style={[styles.row, inactive && styles.inactive]}>
        <Button title="Выбор ответа" variant="secondary" disabled={inactive} style={styles.launch} onPress={onStart} />
        <View style={styles.direction}>
          <View pointerEvents="none" style={styles.divider} />
          <QuizDirectionMenu compact value={mode} disabled={inactive}
            onChange={(value) => { void changeDirection(value); }} />
        </View>
      </View>
      {error && <Text style={styles.error} accessibilityRole="alert">{error}</Text>}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { marginTop: spacing.sm, gap: spacing.xs },
  row: { flexDirection: 'row', borderRadius: radius.button, backgroundColor: colors.surface },
  launch: { flex: 1, backgroundColor: 'transparent' },
  direction: { width: 52, justifyContent: 'center' },
  divider: { position: 'absolute', top: spacing.xs, bottom: spacing.xs, left: 0, width: StyleSheet.hairlineWidth, backgroundColor: colors.border },
  inactive: { opacity: 0.65 },
  error: { color: colors.danger, fontSize: fontSize.caption },
});
