import { useTranslation } from '../../i18n/use-translation';
import { Image, Platform, Pressable, StyleSheet, Text } from 'react-native';
import { Link } from 'expo-router';
import DecksScreen from '../../decks/DecksScreen';
import { deckRepository } from '../../database/deck-repository';
import { colors, fontSize } from '../../theme';

export default function DecksRoute() {
  return <DecksScreen repository={deckRepository} rootAccessory={<SettingsLink />} />;
}

function SettingsLink() {
  const t = useTranslation();
  return <Link href="/settings" asChild>
    <Pressable accessibilityRole="button" accessibilityLabel={t("Settings")}
      style={({ pressed }) => [styles.settings, pressed && styles.pressed]}>
      {Platform.OS === 'ios' ? (
        <Image source={require('../../../assets/settings-gear.png')} style={styles.gear} accessible={false} />
      ) : <Text style={styles.label} maxFontSizeMultiplier={1.5}>{t("Settings")}</Text>}
    </Pressable>
  </Link>;
}

const styles = StyleSheet.create({
  settings: { minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 4 },
  gear: { width: 22, height: 22, tintColor: colors.primaryDark },
  pressed: { opacity: 0.6 },
  label: { color: colors.primaryDark, fontSize: fontSize.body, fontWeight: '600' },
});
