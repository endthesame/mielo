import { useEffect, useState, type ComponentProps } from 'react';
import { Alert, Linking, StyleSheet, Text, TextInput, View, useWindowDimensions } from 'react-native';
import { send } from '../ai/client';
import { getKey, saveConnection, useConnection, type Profile } from '../ai/connection';
import { ui } from '../ai/controls';
import { AiError, endpoint, models, provider, recipient, type Settings } from '../ai/providers';
import { probe, probeFormat } from '../ai/tasks';
import Button from '../components/Button';
import { useNavigation, useRouter } from 'expo-router';
import { usePreventRemove } from 'expo-router/react-navigation';
import type { SettingsProps } from './SettingsPage';
import SelectField from '../components/SelectField';
import { useTranslation } from '../i18n/use-translation';
import { colors } from '../theme';
import SettingsAction from './SettingsAction';
import SettingsToggle from './SettingsToggle';
import { settingsStyles } from './settings-styles';

export default function AiSettings({ onBusyChange }: SettingsProps) {
  const saved = useConnection();
  const t = useTranslation();
  if (saved === undefined) return <Text style={settingsStyles.caption}>{t('Loading…')}</Text>;
  return <ConnectionForm saved={saved} onBusyChange={onBusyChange} />;
}

function ConnectionForm({ saved, onBusyChange }: SettingsProps & { saved: Profile | null }) {
  const navigation = useNavigation();
  const router = useRouter();
  const [finished, setFinished] = useState(false);
  const t = useTranslation();
  const largeText = useWindowDimensions().fontScale >= 1.4;
  const [config, setConfig] = useState<Settings>(saved ?? {
    instant: false, provider: 'gemini', base: '', model: models.gemini, images: true, strict: true, enabled: true,
  });
  const [key, setKey] = useState('');
  const [dirty, setDirty] = useState(false);
  const [verified, setVerified] = useState(saved?.verified);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [testing, setTesting] = useState(false);
  const [manual, setManual] = useState(!!saved && saved.model !== models[saved.provider]);
  const custom = config.provider === 'custom';
  let url = '';
  try { url = endpoint(config); } catch { /* Validate again on save. */ }
  const reuse = saved && saved.provider === config.provider && endpoint(saved) === url;

  usePreventRemove(dirty && !busy, ({ data }) => {
    Alert.alert(t('Close editor?'), t('Unsaved changes will be lost.'), [
      { text: t('Keep editing'), style: 'cancel' },
      { text: t('Close'), style: 'destructive', onPress: () => navigation.dispatch(data.action) },
    ]);
  });

  // Wait for the save and navigation guards to clear before leaving the screen.
  useEffect(() => {
    if (!finished || busy) return;
    if (router.canGoBack()) router.back();
    else router.replace('/settings');
  }, [busy, finished, router]);

  function change(patch: Partial<Settings>) {
    setConfig({ ...config, ...patch, ...(patch.provider || patch.base !== undefined ? { instant: false } : {}) });
    if (patch.provider || patch.base !== undefined) setKey('');
    setDirty(true);
    setError('');
    if (patch.enabled === undefined && patch.instant === undefined) setVerified(false);
  }

  async function perform(action: 'test' | 'save' | 'delete') {
    if (busy) return;
    setBusy(true);
    onBusyChange(true);
    setError('');
    try {
      if (action === 'test') {
        setTesting(true);
        setVerified(false);
        const secret = await getKey(config, key);
        const result = await send(config, secret, probe(), new AbortController().signal);
        if (!probeFormat.safeParse(result).data?.ok) throw new AiError('Could not read the AI response. Try again.');
        setVerified(true);
      } else {
        await saveConnection(action === 'save' ? config : null, key, verified);
        setDirty(false);
        setFinished(true);
      }
    } catch (reason) {
      setError(reason instanceof AiError ? t(reason.label) : t(action === 'test' ? 'AI is unavailable. Try again later.' : 'Couldn’t update your AI connection. Try again.'));
    } finally { setBusy(false); onBusyChange(false); setTesting(false); }
  }

  return <>
    <View style={settingsStyles.card}>
      <SettingsToggle label={t('Enable AI')} stacked={largeText} disabled={busy}
        value={config.enabled} onValueChange={enabled => change({ enabled })} />
    </View>
    <View style={settingsStyles.section}>
      <Text style={settingsStyles.heading} accessibilityRole="header">{t('AI service')}</Text>
      <View style={settingsStyles.card}>
        <SelectField label={t('AI service')} inset disabled={busy} value={config.provider} options={[
          { value: 'gemini', label: 'Google Gemini' }, { value: 'claude', label: 'Anthropic Claude' },
          { value: 'custom', label: t('OpenAI-compatible') },
        ]} onChange={value => {
          const next = provider.parse(value);
          setManual(false);
          change({ provider: next, model: models[next], base: '', images: next !== 'custom', strict: next !== 'custom' });
        }} />
        {custom && <>
          <Text style={settingsStyles.label}>{t('Service address')}</Text>
          <TextInput style={[ui.input, styles.input]} value={config.base} editable={!busy} placeholder="https://example.org/v1" placeholderTextColor={colors.muted}
            accessibilityLabel={t('Service address')} autoCorrect={false} autoCapitalize="none" keyboardType="url" onChangeText={base => change({ base })} />
          {!!url && <Text style={settingsStyles.caption}>{url}</Text>}
        </>}
        <Text style={settingsStyles.label}>{t('Model name')}</Text>
        {!custom && <SelectField label={t('Model name')} inset disabled={busy} value={manual ? 'other' : 'preset'} options={[
          { value: 'preset', label: models[config.provider] }, { value: 'other', label: t('Use own model') },
        ]} onChange={value => {
          setManual(value === 'other');
          change({ model: value === 'other' ? '' : models[config.provider], images: value === 'preset' });
        }} />}
        {(custom || manual) && <TextInput style={[ui.input, styles.input]} value={config.model} editable={!busy} accessibilityLabel={t('Model name')} autoCapitalize="none" autoCorrect={false}
          onChangeText={model => change({ model, images: model === models[config.provider] && !custom })} />}
        {(custom || manual) && <Text style={settingsStyles.caption}>{t('Use the exact model ID from your service.')}</Text>}
        <Text style={settingsStyles.label}>{t('API key')}</Text>
        <TextInput style={[ui.input, styles.input]} value={key} editable={!busy} accessibilityLabel={t('API key')} secureTextEntry autoComplete="off"
          placeholder={reuse ? t('Key saved · Enter to replace') : undefined} placeholderTextColor={colors.muted}
          autoCapitalize="none" autoCorrect={false} onChangeText={value => { setKey(value); change({ instant: false }); }} />
        {!!url && <Text style={settingsStyles.caption}>{t('A test sends a sample to {name}. API charges may apply.', { name: recipient(config) })}</Text>}
        <View style={settingsStyles.actions}>
          {!custom && <SettingsAction title={t('Get an API key')} disabled={busy} onPress={() => {
            void Linking.openURL(config.provider === 'gemini' ? 'https://aistudio.google.com/apikey' : 'https://platform.claude.com/settings/keys').catch(() => setError(t('AI is unavailable. Try again later.')));
          }} />}
          <SettingsAction title={t(testing ? 'Checking connection…' : 'Test connection')} disabled={busy || !url}
            onPress={() => void perform('test')} />
        </View>
        <Text style={error ? settingsStyles.error : settingsStyles.caption} accessibilityLiveRegion="polite">{error || t(verified ? 'Connection verified' : 'Not verified')}</Text>
      </View>
    </View>
    {(custom || manual || !!url) && <View style={settingsStyles.section}>
      <Text style={settingsStyles.heading} accessibilityRole="header">{t('AI options')}</Text>
      <View style={settingsStyles.card}>
        {(custom || manual) && <AiToggle label={t('Image support')}
          detail={t('Enable if the model accepts photos as input.')}
          value={config.images} stacked={largeText} disabled={busy} onValueChange={images => change({ images })} />}
        {custom && <AiToggle label={t('Fixed response format')}
          detail={t('Enable if your service supports JSON Schema so Mielo can read the parts of each card separately.')}
          value={config.strict} stacked={largeText} disabled={busy} onValueChange={strict => change({ strict })} />}
        {!!url && <AiToggle label={t('Quick translation')}
          detail={t('Allow sending a single word or phrase to {name} when you choose AI translation, without another confirmation. API charges may apply.', { name: recipient(config) })}
          value={config.instant} stacked={largeText} disabled={busy} onValueChange={instant => change({ instant })} />}
      </View>
    </View>}
    <Button title={t('Save')} busy={busy} onPress={() => void perform('save')} />
    {saved && <SettingsAction title={t('Delete connection')} disabled={busy} variant="destructive" onPress={() => Alert.alert(t('Delete the key from this device?'), '', [
      { text: t('Cancel'), style: 'cancel' }, { text: t('Delete'), style: 'destructive', onPress: () => void perform('delete') },
    ])} />}
  </>;
}

function AiToggle({ detail, ...props }: ComponentProps<typeof SettingsToggle> & { detail: string }) {
  return <View style={settingsStyles.section}>
    <SettingsToggle {...props} hint={detail} />
    <Text style={settingsStyles.caption} accessibilityElementsHidden importantForAccessibility="no">{detail}</Text>
  </View>;
}

const styles = StyleSheet.create({
  input: { backgroundColor: colors.background },
});
