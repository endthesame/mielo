import { useRouter } from 'expo-router';
import { StyleSheet, Text, View } from 'react-native';
import Button from '../components/Button';
import { useTranslation } from '../i18n/use-translation';
import { colors, fontSize, spacing } from '../theme';

export default function StudyUnavailable({ expired, loading, error, onRetry }: {
  expired?: boolean; loading?: boolean; error?: boolean; onRetry?: () => void;
}) {
  const t = useTranslation();
  const router = useRouter();
  const message = loading ? t("Preparing study…") : error ? t("Couldn’t load the study options.") :
    expired ? t("Start a new session from My decks.") : t("No decks available");
  return <View style={styles.container}>
    <Text accessibilityRole={error ? 'alert' : undefined} style={styles.text}>{message}</Text>
    {error && onRetry && <Button title={t("Try again")} onPress={onRetry} />}
    {!loading && <Button title={router.canGoBack() ? t("Back") : t("My decks")} variant="secondary"
      onPress={() => { if (router.canGoBack()) router.back(); else router.replace('/decks'); }} />}
  </View>;
}

const styles = StyleSheet.create({
  container: { width: '100%', maxWidth: 560, alignSelf: 'center', padding: spacing.screen, gap: spacing.sm },
  text: { color: colors.text, fontSize: fontSize.body },
});
