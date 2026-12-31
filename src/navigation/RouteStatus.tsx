import { useRouter } from 'expo-router';
import { ScrollView, StyleSheet, Text } from 'react-native';
import Button from '../components/Button';
import { useTranslation } from '../i18n/use-translation';
import { colors, fontSize, spacing } from '../theme';

export function RouteStatus({ message, loading = false, action, onRetry }: {
  message: string; loading?: boolean; action?: { title: string; onPress: () => void } | null;
  onRetry?: () => void;
}) {
  const t = useTranslation();
  const router = useRouter();
  return <ScrollView contentInsetAdjustmentBehavior="automatic" contentContainerStyle={styles.container}>
    <Text accessibilityRole={loading ? undefined : 'alert'} style={styles.message}>{message}</Text>
    {!loading && onRetry && <Button title={t('Try again')} onPress={onRetry} />}
    {!loading && action !== null && <Button title={action?.title ?? t('My decks')} variant="secondary"
      onPress={action?.onPress ?? (() => router.replace('/decks'))} />}
  </ScrollView>;
}

export function DeckStatus({ loading, error }: { loading: boolean; error: boolean }) {
  const t = useTranslation();
  return <RouteStatus loading={loading} message={loading ? t('Loading deck…')
    : error ? t('Couldn’t load the deck.') : t('Deck not found.')} />;
}

const styles = StyleSheet.create({
  container: { width: '100%', maxWidth: 560, alignSelf: 'center', padding: spacing.screen, gap: spacing.sm },
  message: { color: colors.text, fontSize: fontSize.body },
});
