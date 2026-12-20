import { useTranslation } from '../i18n/use-translation';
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
  const t = useTranslation();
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
      if (active) setError(t("Couldn’t load the practice direction."));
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
      setError(t("Couldn’t save the direction. Try again."));
    } finally {
      writePending.current = false;
      setSaving(false);
    }
  }

  return (
    <View style={styles.container}>
      <QuizLaunchControls mode={mode} disabled={disabled || loading || saving}
        onStart={onStart} onChange={(value) => { void changeDirection(value); }} />
      {error && <Text style={styles.error} accessibilityRole="alert">{error}</Text>}
    </View>
  );
}

export function QuizLaunchControls({ mode, disabled, onStart, onChange, allowsMode }: {
  mode: QuizMode; disabled?: boolean; onStart: () => void; onChange: (mode: QuizMode) => void;
  allowsMode?: (mode: QuizMode) => boolean;
}) {
  const t = useTranslation();
  return <View style={styles.row}>
    <Button title={t("Multiple choice")} variant="secondary" align="start" disabled={disabled || allowsMode?.(mode) === false}
      style={styles.launch} onPress={onStart} />
    <View style={styles.direction}>
      <View pointerEvents="none" style={styles.divider} />
      <QuizDirectionMenu compact value={mode} disabled={disabled} onChange={onChange} allowsMode={allowsMode} />
    </View>
  </View>;
}

const styles = StyleSheet.create({
  container: { gap: spacing.xs },
  row: { flexDirection: 'row', borderRadius: radius.button, backgroundColor: colors.surface },
  launch: { flex: 1, minWidth: 0, backgroundColor: 'transparent' },
  direction: { width: 52, justifyContent: 'center' },
  divider: { position: 'absolute', top: spacing.xs, bottom: spacing.xs, start: 0, width: StyleSheet.hairlineWidth, backgroundColor: colors.border },
  error: { color: colors.danger, fontSize: fontSize.caption },
});
