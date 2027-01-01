import { widgetsAvailable } from '../widgets/publisher';
import type { ComponentProps } from 'react';
import { useRouter } from 'expo-router';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useConnection } from '../ai/connection';
import { recipient } from '../ai/providers';
import { AppIcon } from '@/components/AppIcon';
import { useTranslation } from '../i18n/use-translation';
import { availableEngines } from '../speech';
import { colors, fontSize, radius, spacing } from '../theme';
import { settingsStyles } from './settings-styles';

function Category({ icon, title, detail, onPress, disabled, last }: {
  icon: ComponentProps<typeof AppIcon>['name'];
  title: string; detail?: string; onPress: () => void; disabled?: boolean; last?: boolean;
}) {
  return <Pressable accessibilityRole="button" disabled={disabled} accessibilityState={{ disabled }}
    accessibilityLabel={detail ? title + '. ' + detail : title} onPress={onPress}
    style={({ pressed }) => [styles.row, pressed && styles.pressed, disabled && styles.disabled]}>
    <View style={styles.icon}><AppIcon name={icon} size={19} /></View>
    <View style={[styles.content, !last && styles.divider]}>
      <View style={styles.copy}>
        <Text style={styles.title}>{title}</Text>
        {!!detail && <Text style={settingsStyles.caption}>{detail}</Text>}
      </View>
      <AppIcon name="chevron.right" size={13} color={colors.muted} />
    </View>
  </Pressable>;
}

export default function SettingsScreen() {
  const t = useTranslation();
  const router = useRouter();
  const profile = useConnection();
  const aiStatus = profile === undefined ? t('Loading…') : !profile ? t('Not connected')
    : profile.enabled ? recipient(profile) + ' · ' + profile.model : t('Off');

  return <ScrollView contentInsetAdjustmentBehavior="automatic" contentContainerStyle={settingsStyles.container}>
    <View style={styles.group}>
      <Category icon="slider.horizontal.3" title={t('General')} detail={t('Language and haptics')}
        onPress={() => router.push('/settings/general')} />
      <Category icon="rectangle.stack" title={t('Learning')} detail={t('Daily limit and translation language')}
        onPress={() => router.push('/settings/study')} />
      {widgetsAvailable && <Category icon="rectangle.on.rectangle" title={t('Widgets')}
        detail={t('Home Screen and Lock Screen')} onPress={() => router.push('/settings/widgets')} />}
      {availableEngines.length > 0 && <Category icon="mic" title={t('Voice and pronunciation')} detail={t('Voice answers and recognition')}
        onPress={() => router.push('/settings/voice')} />}
      <Category icon="sparkles" title={t('Artificial intelligence')} detail={aiStatus}
        last={process.env.EXPO_OS !== 'ios'} disabled={profile === undefined} onPress={() => router.push('/settings/ai')} />
      {process.env.EXPO_OS === 'ios' && <Category icon="arrow.down.circle" title={t('Downloads')} last
        detail={t('Voice answers, word forms and examples')}
        onPress={() => router.push('/settings/downloads')} />}
    </View>
    {__DEV__ && <View style={settingsStyles.section}>
      <Text style={settingsStyles.heading} accessibilityRole="header">{t('Debug')}</Text>
      <View style={styles.group}>
        {availableEngines.length > 0 && <Category icon="waveform" title={t('Test speech recognition')} onPress={() => router.push('/debug/speech')} />}
        <Category icon="text.viewfinder" title={t('Test Korean text recognition')} onPress={() => router.push('/debug/ocr')} last={process.env.EXPO_OS !== 'ios'} />
        {process.env.EXPO_OS === 'ios' && <Category icon="globe" title={t('Test system translation')}
          last onPress={() => router.push('/debug/translation')} />}
      </View>
    </View>}
  </ScrollView>;
}

const styles = StyleSheet.create({
  group: { backgroundColor: colors.surface, borderRadius: radius.button, borderWidth: 1, borderColor: colors.border, overflow: 'hidden' },
  row: { flexDirection: 'row', alignItems: 'center', paddingLeft: spacing.md, gap: spacing.sm },
  icon: { width: 38, height: 38, backgroundColor: colors.primarySoft, borderRadius: radius.input, alignItems: 'center', justifyContent: 'center' },
  content: { flex: 1, minHeight: 58, flexDirection: 'row', alignItems: 'center', paddingVertical: spacing.sm, paddingRight: spacing.md, gap: spacing.xs },
  divider: { borderBottomWidth: StyleSheet.hairlineWidth, borderColor: colors.border },
  copy: { flex: 1, gap: spacing.xxs },
  title: { color: colors.text, fontSize: fontSize.body, fontWeight: '600' },
  pressed: { backgroundColor: colors.primarySoft },
  disabled: { opacity: 0.55 },
});
