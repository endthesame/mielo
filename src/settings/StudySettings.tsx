import { useEffect, useRef, useState } from 'react';
import { Text, View, useWindowDimensions } from 'react-native';
import { useInterfaceLanguage, useTranslation } from '../i18n/use-translation';
import SettingsPicker from './SettingsPicker';
import type { SettingsProps } from './SettingsPage';
import { settingsStyles } from './settings-styles';
import { useLocales } from 'expo-localization';
import LanguagePicker from '../languages/LanguagePicker';
import { resolveTranslationLanguage, translationLanguageName } from '../languages/translation-preference';
import { dailyLimits, parseLimit, type DailyLimit } from '../review/study-load';
import { readDailyLimit, saveDailyLimit, readTranslationLanguagePreference, saveTranslationLanguagePreference } from './settings-repository';

export default function StudySettings({ onBusyChange }: SettingsProps) {
  const t = useTranslation();
  const locale = useInterfaceLanguage();
  const systemLanguage = resolveTranslationLanguage('system', useLocales()[0]?.languageTag);
  const largeText = useWindowDimensions().fontScale >= 1.4;
  const changingLanguage = useRef(false);
  const [languageBusy, setLanguageBusy] = useState(false);
  const [translationPreference, setTranslationPreference] = useState<string>();
  const [translationError, setTranslationError] = useState(false);
  const [limit, setLimit] = useState<DailyLimit>();
  const [limitBusy, setLimitBusy] = useState(false);
  const [limitError, setLimitError] = useState(false);
  async function changeLimit(value: string) {
    if (blocked) return;
    const next = parseLimit(value);
    setLimitBusy(true);
    onBusyChange(true);
    setLimitError(false);
    try {
      await saveDailyLimit(next);
      setLimit(next);
    } catch { setLimitError(true); }
    finally { setLimitBusy(false); onBusyChange(false); }
  }
  const blocked = limitBusy || languageBusy;
  useEffect(() => {
    let active = true;
    readDailyLimit().then(value => { if (active) setLimit(value); })
      .catch(() => { if (active) setLimitError(true); });
    readTranslationLanguagePreference().then(value => {
      if (active) setTranslationPreference(value);
    }).catch(() => { if (active) setTranslationError(true); });
    return () => { active = false; };
  }, []);
  async function changeTranslationLanguage(value: string) {
    if (blocked || changingLanguage.current || value === translationPreference) return;
    changingLanguage.current = true;
    setLanguageBusy(true);
    onBusyChange(true);
    setTranslationError(false);
    try {
      await saveTranslationLanguagePreference(value);
      setTranslationPreference(value);
    } catch { setTranslationError(true); }
    finally {
      changingLanguage.current = false;
      setLanguageBusy(false);
      onBusyChange(false);
    }
  }
  return <>
    <View style={settingsStyles.section}>
      <Text style={settingsStyles.heading} accessibilityRole="header">{t('New cards per day')}</Text>
      <View style={settingsStyles.card}>
        <SettingsPicker label={t('New cards per day')} value={String(limit ?? '')}
          options={dailyLimits.map(value => ({ value: String(value), label: value === 'unlimited' ? t('Unlimited') : String(value) }))}
          expanded={largeText} disabled={blocked || (limit === undefined && !limitError)} onChange={changeLimit} />
        <Text style={settingsStyles.caption}>{t('Shared across all decks. Reviews are always available.')}</Text>
        {limitError && <Text style={settingsStyles.error} accessibilityRole="alert">{t('Couldn’t load or save the daily limit.')}</Text>}
      </View>
    </View>
    <View style={settingsStyles.section}>
      <Text style={settingsStyles.heading} accessibilityRole="header">{t('Translation language')}</Text>
      <View style={settingsStyles.card}>
        <LanguagePicker value={translationPreference ?? ''}
          systemLabel={systemLanguage ? t('Device language ({language})', { language: translationLanguageName(systemLanguage, locale) }) : t('Use device language')}
          disabled={blocked || (translationPreference === undefined && !translationError)}
          onChange={value => { void changeTranslationLanguage(value); }} />
        <Text style={settingsStyles.caption}>{t('Default for new decks. You can change the language for each deck.')}</Text>
        {translationError && <Text style={settingsStyles.error} accessibilityRole="alert">{t('Couldn’t load or save the translation language. Choose it again.')}</Text>}
      </View>
    </View>
  </>;
}
