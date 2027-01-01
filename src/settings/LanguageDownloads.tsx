import { useEffect, useRef, useState } from 'react';
import { Alert, Pressable, Text, View } from 'react-native';
import { AppIcon } from '../components/AppIcon';
import { IconMenu } from '../components/IconMenu';
import { asDownloadError } from '../downloads/errors';
import { useTranslation } from '../i18n/use-translation';
import { languageName } from '../languages/languages';
import type { PackInfo, StudyPack } from '../languages/study-packs';
import { downloadSizeLabel, installedSizeLabel } from '../utils/download-size';
import LanguagePackSheet from './LanguagePackSheet';
import { packStyles as local } from './pack-styles';
import SettingsAction from './SettingsAction';
import type { SettingsProps } from './SettingsPage';
import { settingsStyles as styles } from './settings-styles';

type Props = SettingsProps & {
  packs: StudyPack[];
  title: string;
  description: string;
  removalHint: string;
  disabled: boolean;
};

async function inspect(pack: StudyPack): Promise<PackInfo> {
  try { return await pack.info(); }
  catch { return { complete: false, downloadSize: null }; }
}

export default function LanguageDownloads({ packs, title, description, removalHint, disabled, onBusyChange }: Props) {
  const t = useTranslation();
  const [inventory, setInventory] = useState<Map<StudyPack, PackInfo>>();
  const [choosing, setChoosing] = useState(false);
  const [pending, setPending] = useState<{ pack: StudyPack; action: 'download' | 'delete' }>();
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');
  const controller = useRef<AbortController | null>(null);

  useEffect(() => {
    let active = true;
    void Promise.all(packs.map(async pack => [pack, await inspect(pack)] as const)).then(entries => {
      if (active) setInventory(new Map(entries));
    });
    return () => { active = false; controller.current?.abort(); };
  }, [packs]);

  async function run(pack: StudyPack, action: 'download' | 'delete') {
    if (controller.current || disabled) return;
    const task = new AbortController();
    controller.current = task;
    setChoosing(false);
    setPending({ pack, action });
    onBusyChange(true);
    setError('');
    setStatus(t('Refreshing downloads…'));
    try {
      if (action === 'delete') await pack.remove();
      else await pack.install(percent => {
        if (!task.signal.aborted) setStatus(percent === null ? t('Checking downloaded data…')
          : t('Downloading data… {value}', { value: percent }) + '%');
      }, task.signal);
    } catch (reason) {
      if (!task.signal.aborted) setError(languageName(pack.code) + ' · ' +
        (action === 'delete' ? t('Couldn’t delete the download.') : asDownloadError(reason).message));
    } finally {
      const info = await inspect(pack);
      setInventory(current => new Map(current).set(pack, info));
      controller.current = null;
      setPending(undefined);
      onBusyChange(false);
    }
  }

  function confirm(pack: StudyPack, action: 'download' | 'delete') {
    const remove = action === 'delete';
    if (!remove && !pack.bytes) return;
    Alert.alert(remove ? t('Delete language pack?') : t('Download language pack'),
      title + ' · ' + languageName(pack.code) + '\n' + (pack.bytes && !remove ? downloadSizeLabel(pack.bytes) : removalHint), [
        { text: t('Cancel'), style: 'cancel' },
        { text: remove ? t('Delete') : t('Download'), style: remove ? 'destructive' : 'default',
          onPress: () => void run(pack, action) },
      ]);
  }

  const rows = packs.filter(pack => inventory?.get(pack) || pending?.pack === pack);
  const options = packs.flatMap(pack => pack.bytes && inventory?.get(pack) === null && pending?.pack !== pack
    ? [{ code: pack.code, bytes: pack.bytes, pack }] : []);
  const single = options.length === 1 ? options[0] : undefined;
  return <View style={styles.section}>
    <Text style={styles.heading} accessibilityRole="header">{title}</Text>
    <Text style={styles.caption}>{description}</Text>
    <View style={[styles.card, local.group]}>
      {rows.map((pack, index) => {
        const name = languageName(pack.code);
        const info = inventory?.get(pack);
        const working = pending?.pack === pack;
        return <View key={pack.code} style={[local.row, index > 0 && local.divider]}>
          <View style={local.details}>
            <Text style={[styles.label, local.title]}>{name}</Text>
            <Text style={styles.caption} accessibilityLiveRegion="polite">{working ? status : info?.complete
              ? installedSizeLabel(info.downloadSize) : t('The download is incomplete. Download the pack again.')}</Text>
          </View>
          {working && pending.action === 'download'
            ? <SettingsAction title={t('Cancel')} onPress={() => {
              controller.current?.abort();
              setStatus(t('Cancelling…'));
            }} />
            : <IconMenu icon="ellipsis" disabled={disabled} label={t('Actions for {name}', { name: title + ', ' + name })}
              actions={[{ label: t('Delete language pack'), destructive: true, run: () => confirm(pack, 'delete') }]} />}
        </View>;
      })}
      {options.length > 0 ? <Pressable accessibilityRole="button" disabled={disabled}
        accessibilityLabel={[title, t('Add language'), single && languageName(single.code),
          single && downloadSizeLabel(single.bytes)].filter(Boolean).join(', ')} accessibilityState={{ disabled }}
        onPress={() => single ? confirm(single.pack, 'download') : setChoosing(true)}
        style={({ pressed }) => [local.row, rows.length > 0 && local.divider, (pressed || disabled) && local.dimmed]}>
        <AppIcon name="plus" size={18} />
        <View style={local.details}>
          <Text style={[styles.label, local.addTitle]}>{single ? languageName(single.code) : t('Add language')}</Text>
          {single && <Text style={styles.caption}>{downloadSizeLabel(single.bytes)}</Text>}
        </View>
      </Pressable> : !rows.length && <Text style={[styles.caption, local.empty]}>
        {inventory ? t('Downloads are currently unavailable.') : t('Checking…')}
      </Text>}
    </View>
    {!!error && <Text accessibilityRole="alert" style={styles.error}>{error}</Text>}
    {choosing && <LanguagePackSheet title={title} options={options} onClose={() => setChoosing(false)}
      onSelect={({ pack }) => confirm(pack, 'download')} />}
  </View>;
}
