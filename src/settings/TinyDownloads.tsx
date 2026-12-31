import { asDownloadError } from '../downloads/errors';
import { useEffect, useRef, useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';
import { useTranslation } from '../i18n/use-translation';
import { languageName } from '../languages/languages';
import { cleanTinyStaging, deleteTinyPack, prepareTinyPack } from '../speech/tinyasr/engine';
import { packs, type Pack } from '../speech/tinyasr/models';
import { packInfo, sharedSize, verifiedPaths } from '../speech/tinyasr/storage';
import { downloadSizeLabel, formatMegabytes } from '../utils/download-size';
import { AppIcon } from '@/components/AppIcon';
import { IconMenu } from '@/components/IconMenu';
import { colors, spacing } from '../theme';
import TinyLanguageSheet from './TinyLanguageSheet';
import { languageOptions } from './tiny-language-options';
import SettingsAction from './SettingsAction';
import type { SettingsProps } from './SettingsPage';
import { settingsStyles as styles } from './settings-styles';

function snapshot() {
  return { shared: sharedSize(), items: packs.map(pack => ({ pack, info: packInfo(pack) })) };
}

export default function TinyDownloads({ disabled, onBusyChange }: SettingsProps & { disabled: boolean }) {
  const t = useTranslation();
  const controller = useRef<AbortController | null>(null);
  const [choosing, setChoosing] = useState(false);
  const [active, setActive] = useState<Pack>();
  const [operation, setOperation] = useState<'download' | 'delete' | 'verify'>();
  const busy = !!operation;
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
    setOperation(action);
    onBusyChange(true);
    setError('');
    setStatus('');
    try {
      if (action === 'delete') {
        await deleteTinyPack(pack);
        setStatus(t('Language pack deleted.'));
      } else {
        setStatus(t('Checking language pack…'));
        if (action === 'verify') {
          if (!await verifiedPaths(pack)) {
            setError(t('The download is incomplete. Download the pack again.'));
            setStatus('');
            return;
          }
        } else await prepareTinyPack(pack, setStatus, task.signal);
        setStatus(t('Language pack ready.'));
      }
    } catch (reason) {
      setStatus('');
      if (!task.signal.aborted) {
        setError(action === 'delete' ? t('Couldn’t delete the language pack.')
          : action === 'verify' ? t('Couldn’t verify the language pack. Try again.')
          : asDownloadError(reason).message);
      }
    } finally {
      setSnapshot(snapshot());
      controller.current = null;
      setOperation(undefined);
      onBusyChange(false);
    }
  }

  function confirmDownload(pack: Pack, bytes: number) {
    Alert.alert(t('Download language pack'), packTitle(pack) + '\n' + downloadSizeLabel(bytes), [
      { text: t('Cancel'), style: 'cancel' },
      { text: t('Download'), onPress: () => {
        setChoosing(false);
        void run(pack, 'download');
      } },
    ]);
  }

  const total = items.reduce((sum, item) => sum + item.info.installed, shared);
  const options = languageOptions(items);
  const rows = items.filter(({ info }) => info.installed);
  const pending = items.find(({ pack, info }) => operation === 'download' && active === pack && !info.installed);
  if (pending) rows.push(pending);
  const blocked = disabled || busy;
  return <View style={styles.section}>
    <View style={local.header}>
      <Text style={[styles.heading, local.heading]} accessibilityRole="header">{t('Voice answer packs')}</Text>
      {total > 0 && <Text style={styles.caption}>{formatMegabytes(total)}</Text>}
    </View>
    <Text style={styles.caption}>{t('Mielo uses these packs for offline recognition with TinyASR. iOS manages system packs separately.')}</Text>
    <View style={[styles.card, local.group]}>
      {rows.map(({ pack, info }, index) => {
        const name = packTitle(pack);
        const working = busy && active === pack;
        const bytes = info.download;
        return <View style={[local.row, index > 0 && local.divider]} key={pack.id}>
          <View style={local.details}>
            <Text style={[styles.label, local.title]}>{name}</Text>
            {working ? <Text style={styles.caption} accessibilityLiveRegion="polite">{status}</Text>
              : <Text style={styles.caption}>{formatMegabytes(info.installed)}</Text>}
            {!working && !info.ready && !(active === pack && error) && <Text style={styles.caption}>{bytes === null
              ? t('This pack is unavailable for download.') : t('The download is incomplete. Download the pack again.')}</Text>}
          </View>
          {working && operation === 'download'
            ? <SettingsAction title={t('Cancel')} onPress={() => controller.current?.abort()} />
            : <IconMenu icon="ellipsis" label={t('Actions for {name}', { name })} disabled={blocked}
              actions={[
                ...(info.ready ? [{ label: t('Verify'), run: () => void run(pack, 'verify') }]
                  : bytes ? [{ label: t('Download language pack'), run: () => confirmDownload(pack, bytes) }] : []),
                { label: t('Delete language pack'), destructive: true, run: () =>
                  Alert.alert(t('Delete language pack?'), name, [
                    { text: t('Cancel'), style: 'cancel' },
                    { text: t('Delete'), style: 'destructive', onPress: () => void run(pack, 'delete') },
                  ]) },
              ]} />}
        </View>;
      })}
      {options.length > 0 ? <Pressable accessibilityRole="button" disabled={blocked}
        accessibilityState={{ disabled: blocked }} onPress={() => setChoosing(true)}
        style={({ pressed }) => [local.row, rows.length > 0 && local.divider, (blocked || pressed) && local.dimmed]}>
        <AppIcon name="plus" size={18} />
        <Text style={[styles.label, local.add]}>{t('Add language')}</Text>
      </Pressable> : !rows.length && <Text style={[styles.caption, local.empty]}>{t('This pack is unavailable for download.')}</Text>}
    </View>
    {!busy && !!status && <Text style={styles.caption} accessibilityLiveRegion="polite">{status}</Text>}
    {!!error && <Text style={styles.error} accessibilityRole="alert">{error}</Text>}
    {choosing && <TinyLanguageSheet options={options} onClose={() => setChoosing(false)}
      onSelect={({ pack, bytes }) => confirmDownload(pack, bytes)} />}
  </View>;
}

function packTitle(pack: Pack) {
  return pack.languages.map(code => languageName(code)).join(' · ');
}

const local = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  heading: { flex: 1 },
  group: { paddingVertical: 0, gap: 0 },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, minHeight: 52, paddingVertical: spacing.xs },
  divider: { borderTopWidth: StyleSheet.hairlineWidth, borderColor: colors.border },
  details: { flex: 1, gap: spacing.xxs },
  title: { fontWeight: '600' },
  add: { color: colors.primaryDark, flex: 1, fontWeight: '600' },
  dimmed: { opacity: 0.5 },
  empty: { paddingVertical: spacing.md },
});
