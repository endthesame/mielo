import { useState } from 'react';
import { Alert, Linking, Text, TextInput, View } from 'react-native';
import { send } from '../ai/client';
import { getKey, saveConnection, useConnection, type Profile } from '../ai/connection';
import { Toggle, ui } from '../ai/controls';
import { AiError, endpoint, models, provider, recipient, type Settings } from '../ai/providers';
import { probe, probeFormat } from '../ai/tasks';
import Button from '../components/Button';
import { EditorSheet } from '../components/Sheet';
import SelectField from '../components/SelectField';
import { useTranslation } from '../i18n/use-translation';
import { colors } from '../theme';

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

  return <EditorSheet title={t('AI')} busy={busy} dirty={dirty} onClose={close}>
    <View style={ui.group} pointerEvents={busy ? 'none' : 'auto'}>
      <Toggle label={t('Enable AI')} value={config.enabled} onChange={enabled => change({ enabled })} />
      <Text style={ui.label}>{t('Provider')}</Text>
      <SelectField label={t('Provider')} value={config.provider} options={[
        { value: 'gemini', label: 'Google Gemini' }, { value: 'claude', label: 'Anthropic Claude' },
        { value: 'custom', label: t('OpenAI-compatible') },
      ]} onChange={value => {
        const next = provider.parse(value);
        setManual(false);
        change({ provider: next, model: models[next], base: '', images: next !== 'custom', strict: next !== 'custom' });
      }} />
      {custom && <>
        <Text style={ui.label}>{t('Base URL')}</Text>
        <TextInput style={ui.input} value={config.base} editable={!busy} placeholder="https://example.org/v1" placeholderTextColor={colors.muted}
          accessibilityLabel={t('Base URL')} autoCorrect={false} autoCapitalize="none" keyboardType="url" onChangeText={base => change({ base })} />
        {!!url && <Text style={ui.note}>{url}</Text>}
      </>}
      <Text style={ui.label}>{t('Model ID')}</Text>
      {!custom && <SelectField label={t('Model ID')} value={manual ? 'other' : 'preset'} options={[
        { value: 'preset', label: models[config.provider] }, { value: 'other', label: t('Use own model') },
      ]} onChange={value => {
        setManual(value === 'other');
        change({ model: value === 'other' ? '' : models[config.provider], images: value === 'preset' });
      }} />}
      {(custom || manual) && <TextInput style={ui.input} value={config.model} editable={!busy} accessibilityLabel={t('Model ID')} autoCapitalize="none" autoCorrect={false}
        onChangeText={model => change({ model, images: model === models[config.provider] && !custom })} />}
      {(custom || manual) && <Toggle label={t('Image support')} value={config.images} onChange={images => change({ images })} />}
      {custom && <Toggle label="JSON Schema" value={config.strict} onChange={strict => change({ strict })} />}
      <Text style={ui.label}>{t('API key')}</Text>
      <TextInput style={ui.input} value={key} editable={!busy} accessibilityLabel={t('API key')} secureTextEntry autoComplete="off"
        placeholder={reuse ? t('Key saved · Enter to replace') : undefined} placeholderTextColor={colors.muted}
        autoCapitalize="none" autoCorrect={false} onChangeText={value => { setKey(value); change({ instant: false }); }} />
      {!custom && <Button title={t('Get an API key')} variant="text" align="start" onPress={() => {
        void Linking.openURL(config.provider === 'gemini' ? 'https://aistudio.google.com/apikey' : 'https://platform.claude.com/settings/keys').catch(() => setError(t('AI is unavailable. Try again later.')));
      }} />}
      {!!url && <Text style={ui.note}>{t('A test sends a sample to {name}. API charges may apply.', { name: recipient(config) })}</Text>}
      <Button title={t(testing ? 'Checking connection…' : 'Test connection')} variant="secondary" disabled={busy || !url} onPress={() => void perform('test')} />
      <Text style={error ? ui.error : ui.note} accessibilityLiveRegion="polite">{error || t(verified ? 'Connection verified' : 'Not verified')}</Text>
      {!!url && <>
        <Toggle label={t('Quick translation')} value={config.instant} onChange={instant => change({ instant })} />
        <Text style={ui.note}>{t('Allow sending a single word or phrase to {name} when you choose AI translation, without another confirmation. API charges may apply.', { name: recipient(config) })}</Text>
      </>}
      <Button title={t('Save')} busy={busy} onPress={() => void perform('save')} />
      {saved && <Button title={t('Delete connection')} variant="destructive" onPress={() => Alert.alert(t('Delete the key from this device?'), '', [
        { text: t('Cancel'), style: 'cancel' }, { text: t('Delete'), style: 'destructive', onPress: () => void perform('delete') },
      ])} />}
    </View>
  </EditorSheet>;
}
