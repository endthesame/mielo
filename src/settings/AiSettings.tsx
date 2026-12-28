import { useState, type ComponentProps } from 'react';
import { Alert, Linking, ScrollView, StyleSheet, Text, TextInput, View, useWindowDimensions } from 'react-native';
import { send } from '../ai/client';
import { getKey, saveConnection, useConnection, type Profile } from '../ai/connection';
import { ui } from '../ai/controls';
import { AiError, endpoint, models, provider, recipient, type Settings } from '../ai/providers';
import { probe, probeFormat } from '../ai/tasks';
import Button from '../components/Button';
import { Sheet } from '../components/Sheet';
import SelectField from '../components/SelectField';
import { useTranslation } from '../i18n/use-translation';
import { colors } from '../theme';
import SettingsAction from './SettingsAction';
import SettingsToggle from './SettingsToggle';
import { settingsStyles } from './settings-styles';

export default function AiSettings({ disabled }: { disabled: boolean }) {
  const profile = useConnection();
  const t = useTranslation();
  const [open, setOpen] = useState(false);
  const status = !profile ? t('Not connected') : profile.enabled ? recipient(profile) + ' · ' + profile.model : t('Off');
  return <>
    <SelectField label={t('AI')} selected={status} inset disabled={disabled || profile === undefined} onPress={() => setOpen(true)} />
    {open && <ConnectionForm saved={profile} close={() => setOpen(false)} />}
  </>;
}

function ConnectionForm({ saved, close }: { saved?: Profile | null; close: () => void }) {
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
        close();
      }
    } catch (reason) {
      setError(reason instanceof AiError ? t(reason.label) : t(action === 'test' ? 'AI is unavailable. Try again later.' : 'Could not update secure storage. Try again.'));
    } finally { setBusy(false); setTesting(false); }
  }

  return <Sheet title={t('AI')} busy={busy} dirty={dirty} onClose={close}>
    <ScrollView contentContainerStyle={settingsStyles.container} automaticallyAdjustKeyboardInsets
      keyboardShouldPersistTaps="handled" keyboardDismissMode="interactive">
      <View style={settingsStyles.card}>
        <SettingsToggle label={t('Enable AI')} stacked={largeText} disabled={busy}
          value={config.enabled} onValueChange={enabled => change({ enabled })} />
      </View>
      <View style={settingsStyles.section}>
        <Text style={settingsStyles.heading} accessibilityRole="header">{t('Provider')}</Text>
        <View style={settingsStyles.card}>
          <SelectField label={t('Provider')} inset disabled={busy} value={config.provider} options={[
            { value: 'gemini', label: 'Google Gemini' }, { value: 'claude', label: 'Anthropic Claude' },
            { value: 'custom', label: t('OpenAI-compatible') },
          ]} onChange={value => {
            const next = provider.parse(value);
            setManual(false);
            change({ provider: next, model: models[next], base: '', images: next !== 'custom', strict: next !== 'custom' });
          }} />
          {custom && <>
            <Text style={settingsStyles.label}>{t('Base URL')}</Text>
            <TextInput style={[ui.input, styles.input]} value={config.base} editable={!busy} placeholder="https://example.org/v1" placeholderTextColor={colors.muted}
              accessibilityLabel={t('Base URL')} autoCorrect={false} autoCapitalize="none" keyboardType="url" onChangeText={base => change({ base })} />
            {!!url && <Text style={settingsStyles.caption}>{url}</Text>}
          </>}
          <Text style={settingsStyles.label}>{t('Model ID')}</Text>
          {!custom && <SelectField label={t('Model ID')} inset disabled={busy} value={manual ? 'other' : 'preset'} options={[
            { value: 'preset', label: models[config.provider] }, { value: 'other', label: t('Use own model') },
          ]} onChange={value => {
            setManual(value === 'other');
            change({ model: value === 'other' ? '' : models[config.provider], images: value === 'preset' });
          }} />}
          {(custom || manual) && <TextInput style={[ui.input, styles.input]} value={config.model} editable={!busy} accessibilityLabel={t('Model ID')} autoCapitalize="none" autoCorrect={false}
            onChangeText={model => change({ model, images: model === models[config.provider] && !custom })} />}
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
          {custom && <AiToggle label="JSON Schema"
            detail={t('Enable if the API can return responses in a specified JSON format.')}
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
    </ScrollView>
  </Sheet>;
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
