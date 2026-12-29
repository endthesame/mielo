import { useEffect, useRef, useState } from 'react';
import { Alert, Text, View } from 'react-native';
import { useTranslation } from '../i18n/use-translation';
import { languageName } from '../languages/languages';
import { cleanTinyStaging, deleteTinyPack, prepareTinyPack } from '../speech/tinyasr/engine';
import { packs, type Pack } from '../speech/tinyasr/models';
import { PackError, packInfo, sharedSize, verifiedPaths } from '../speech/tinyasr/storage';
import { downloadSizeLabel, formatMegabytes, installedSizeLabel } from '../utils/download-size';
import SettingsAction from './SettingsAction';
import type { SettingsProps } from './SettingsPage';
import { settingsStyles as styles } from './settings-styles';

function snapshot() {
  return { shared: sharedSize(), items: packs.map(pack => ({ pack, info: packInfo(pack) })) };
}

export default function TinyDownloads({ disabled, onBusyChange }: SettingsProps & { disabled: boolean }) {
  const t = useTranslation();
  const controller = useRef<AbortController | null>(null);
  const [active, setActive] = useState<Pack>();
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');
  const [{ shared, items }, setSnapshot] = useState(snapshot);
  useEffect(() => {
    void cleanTinyStaging().catch(console.warn);
    return () => controller.current?.abort();
  }, []);

  async function run(pack: Pack, action: 'download' | 'delete' | 'verify') {
    if (controller.current || disabled) return;
    const task = new AbortController();
    controller.current = task;
    setActive(pack);
    setBusy(true);
    onBusyChange(true);
    setError('');
    setStatus('');
    try {
      if (action === 'delete') {
        await deleteTinyPack(pack);
        setStatus(t('Model deleted.'));
      } else {
        setStatus(t('Checking model…'));
        if (action === 'verify') {
          if (!await verifiedPaths(pack)) {
            setError(t('The model is incomplete. Download it again.'));
            setStatus('');
            return;
          }
        } else await prepareTinyPack(pack, setStatus, task.signal);
        setStatus(t('Model ready.'));
      }
    } catch (reason) {
      setStatus('');
      if (!task.signal.aborted) {
        setError(action === 'delete' ? t('Couldn’t delete the model.')
          : reason instanceof PackError
            ? reason.message : t('Couldn’t prepare the model. Check your connection and try again.'));
      }
    } finally {
      setSnapshot(snapshot());
      controller.current = null;
      setBusy(false);
      onBusyChange(false);
    }
  }

  return <View style={styles.section}>
    <Text style={styles.heading} accessibilityRole="header">TinyASR</Text>
    <Text style={styles.caption}>{shared
      ? t('Shared voice detector · {size}', { size: formatMegabytes(shared) })
      : t('The first download includes the shared voice detector.')}</Text>
    {items.map(({ pack, info }) => {
      const title = pack.languages.map(code => languageName(code)).join(' · ');
      const { ready } = info;
      const working = busy && active === pack;
      return <View style={styles.card} key={pack.id}>
        <Text style={styles.label}>{title}</Text>
        {ready && <Text style={styles.caption}>{installedSizeLabel(info.installed)}</Text>}
        {!ready && <Text style={styles.caption}>{info.download === null ? t('Model download is unavailable in this build.')
          : downloadSizeLabel(info.download)}</Text>}
        <View style={styles.actions}>
          <SettingsAction title={ready ? t('Verify') : t('Download language pack')} busy={working}
            disabled={disabled || busy || info.download === null}
            onPress={() => void run(pack, ready ? 'verify' : 'download')} />
          {working && !ready && <SettingsAction title={t('Cancel')} onPress={() => controller.current?.abort()} />}
          {!!info.installed && <SettingsAction title={t('Delete model')} variant="destructive" disabled={busy || disabled}
            onPress={() => Alert.alert(t('Delete model?'), title, [
              { text: t('Cancel'), style: 'cancel' },
              { text: t('Delete'), style: 'destructive', onPress: () => void run(pack, 'delete') },
            ])} />}
        </View>
        {active === pack && !!status && <Text style={styles.caption} accessibilityLiveRegion="polite">{status}</Text>}
        {active === pack && !!error && <Text style={styles.error} accessibilityRole="alert">{error}</Text>}
      </View>;
    })}
  </View>;
}
