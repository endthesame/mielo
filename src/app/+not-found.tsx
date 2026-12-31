import { Stack } from 'expo-router';
import { useTranslation } from '../i18n/use-translation';
import { RouteStatus } from '../navigation/RouteStatus';

export default function NotFound() {
  const t = useTranslation();
  return <>
    <Stack.Screen options={{ title: 'Mielo' }} />
    <RouteStatus message={t('Screen not found.')} />
  </>;
}
