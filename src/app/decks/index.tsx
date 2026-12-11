import { useTranslation } from '../../i18n/use-translation';
import { Host, Icon } from '@expo/ui';
import { Platform, Pressable, ScrollView, StyleSheet, Text } from 'react-native';
import { Link, Stack, useRouter } from 'expo-router';
import DecksScreen from '../../decks/DecksScreen';
import { deckRepository } from '../../database/deck-repository';
import { colors, fontSize } from '../../theme';

export default function DecksRoute() {
  const router = useRouter();
  return <>
    <Stack.Screen options={{ headerRight: () => <SettingsLink /> }} />
    <ScrollView contentInsetAdjustmentBehavior="automatic" automaticallyAdjustKeyboardInsets
      keyboardShouldPersistTaps="handled" keyboardDismissMode="interactive">
      <DecksScreen repository={deckRepository} onOpenDeck={(deck) => router.push({ pathname: '/decks/[id]', params: { id: deck.id } })} />
    </ScrollView>
  </>;
}

function SettingsLink() {
  const t = useTranslation();
  return <Link href="/settings" asChild>
    <Pressable accessibilityRole="button" accessibilityLabel={t("Settings")}
      style={({ pressed }) => [styles.settings, pressed && styles.pressed]}>
      {Platform.OS === 'ios' ? (
        <Host matchContents pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          <Icon name="gearshape" size={22} color={colors.primaryDark} />
        </Host>
      ) : <Text style={styles.label} maxFontSizeMultiplier={1.5}>{t("Settings")}</Text>}
    </Pressable>
  </Link>;
}

const styles = StyleSheet.create({
  settings: { minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 4 },
  pressed: { opacity: 0.6 },
  label: { color: colors.primaryDark, fontSize: fontSize.body, fontWeight: '600' },
});
