import { useTranslation } from '../i18n/use-translation';
import { Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import Button from '../components/Button';

export default function NotFound() {
  const t = useTranslation();
  const router = useRouter();
  return <View style={{ padding: 24 }}><Text>{t("Screen not found.")}</Text><Button title={t("My decks")} variant="text" onPress={() => router.replace('/decks')} /></View>;
}
