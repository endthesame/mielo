import { useRouter } from 'expo-router';
import { useTranslation } from '../i18n/use-translation';
import { RouteStatus } from '../navigation/RouteStatus';

export default function StudyUnavailable({ loading, error, onRetry }: {
  loading?: boolean; error?: boolean; onRetry?: () => void;
}) {
  const t = useTranslation();
  const router = useRouter();
  const message = loading ? t("Preparing study…") : error ? t("Couldn’t load the study options.") : t("No decks available");
  return <RouteStatus message={message} loading={loading} onRetry={error ? onRetry : undefined}
    action={router.canGoBack() ? { title: t('Back'), onPress: () => router.back() } : undefined} />;
}
