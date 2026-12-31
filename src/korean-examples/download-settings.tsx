import { useEffect, useRef, useState } from 'react';
import { Alert, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { asDownloadError } from '../downloads/errors';
import { useTranslation } from '../i18n/use-translation';
import SettingsAction from '../settings/SettingsAction';
import type { SettingsProps } from '../settings/SettingsPage';
import { settingsStyles as styles } from '../settings/settings-styles';
import { colors, spacing } from '../theme';
import { downloadSizeLabel, installedSizeLabel } from '../utils/download-size';
import { deleteCorpus, remoteCorpus, getCorpusInfo, installCorpus } from './corpus';
import { deleteKiwiModel, getKiwiModelInfo, kiwiDownloadSize, prepareKiwiModel } from '../languages/korean/kiwi-model';

type Props = SettingsProps & { disabled: boolean };
type Resource = 'corpus' | 'kiwi';
type Installation = 'checking' | 'missing' | 'broken' | { size: number | null };
type Operation = 'delete' | 'cancel' | 'verify' | number;

async function inspect(resource: Resource): Promise<Installation> {
  if (resource === 'corpus') {
    return await getCorpusInfo() ? { size: remoteCorpus?.size ?? null } : 'missing';
  }
  const model = getKiwiModelInfo();
  if (!model) return 'missing';
  return model.complete ? { size: model.downloadSize } : 'broken';
}

export default function KoreanDownloadSettings(props: Props) {
  const t = useTranslation();
  return <View style={styles.section}>
    <Text style={styles.heading} accessibilityRole="header">{t('Korean study tools')}</Text>
    <View style={[styles.card, local.group]}>
      <DownloadRow resource="corpus" {...props} />
      <DownloadRow resource="kiwi" {...props} />
    </View>
  </View>;
}

function DownloadRow({ resource, disabled, onBusyChange }: Props & { resource: Resource }) {
  const t = useTranslation();
  const { width, fontScale } = useWindowDimensions();
  const stacked = width < 360 || fontScale > 1.3;
  const corpus = resource === 'corpus';
  const name = corpus ? t('Example library') : t('Word forms');
  const bytes = corpus ? remoteCorpus?.size : kiwiDownloadSize;
  const [installation, setInstallation] = useState<Installation>('checking');
  const [operation, setOperation] = useState<Operation>();
  const [error, setError] = useState('');
  const pending = useRef<AbortController | null>(null);

  useEffect(() => {
    let active = true;
    void inspect(resource).catch(() => 'broken' as const).then(result => {
      if (active) setInstallation(result);
    });
    return () => { active = false; pending.current?.abort(); };
  }, [resource]);

  async function run(action: 'download' | 'delete') {
    if (pending.current || disabled) return;
    const task = new AbortController();
    pending.current = task;
    onBusyChange(true);
    setError('');
    try {
      if (action === 'delete') {
        setOperation('delete');
        if (corpus) deleteCorpus();
        else await deleteKiwiModel();
        setInstallation('missing');
      } else {
        const install = corpus ? installCorpus : prepareKiwiModel;
        setOperation(0);
        await install(percent => {
          if (!task.signal.aborted) setOperation(percent ?? 'verify');
        }, task.signal);
        setInstallation({ size: bytes ?? null });
      }
    } catch (reason) {
      if (!task.signal.aborted) {
        setError(action === 'delete' ? t('Couldn’t delete the download.') : asDownloadError(reason).message);
      }
    } finally {
      pending.current = null;
      setOperation(undefined);
      onBusyChange(false);
    }
  }

  function confirmDelete() {
    Alert.alert(corpus ? t('Delete the example library?') : t('Remove word form analysis?'),
      corpus ? t('Saved examples will stay in your decks.') : t('Exact matches will still work. You can download the pack again anytime.'), [
        { text: t('Cancel'), style: 'cancel' },
        { text: t('Delete'), style: 'destructive', onPress: () => void run('delete') },
      ]);
  }

  function caption() {
    if (typeof operation === 'number') return t('Downloading data… {value}', { value: operation }) + '%';
    if (operation === 'verify') return corpus ? t('Checking downloaded data…') : t('Setting up word form analysis…');
    if (operation === 'cancel') return t('Cancelling…');
    if (operation === 'delete') return t('Refreshing downloads…');
    if (installation === 'checking') return t('Checking…');
    if (installation === 'broken') return corpus ? t('Couldn’t open the downloaded data.') : t('The download is incomplete. Download the pack again.');
    if (installation === 'missing') return bytes ? downloadSizeLabel(bytes) : t('Downloads are currently unavailable.');
    return installedSizeLabel(installation.size);
  }

  function action() {
    const label = (title: string) => ({ title, accessibilityLabel: title + ', ' + name });
    if (typeof operation === 'number' || operation === 'verify') {
      return <SettingsAction {...label(t('Cancel'))} onPress={() => {
        setOperation('cancel');
        pending.current?.abort();
      }} />;
    }
    if (operation || installation === 'checking') return null;
    if (installation === 'missing') return bytes ? <SettingsAction {...label(error ? t('Try again') : t('Download'))}
      disabled={disabled} onPress={() => void run('download')} /> : null;
    return <SettingsAction {...label(t('Delete'))} variant="destructive" disabled={disabled} onPress={confirmDelete} />;
  }

  return <View style={[local.item, !corpus && local.divider]}>
    <View style={!stacked && local.row}>
      <View style={[local.details, !stacked && local.flex]}>
        <Text style={[styles.label, local.title]}>{name}</Text>
        <Text style={installation === 'broken' && operation === undefined ? styles.error : styles.caption}>{caption()}</Text>
        {typeof operation === 'number' && <View style={local.track} accessibilityRole="progressbar"
          accessibilityLabel={name} accessibilityValue={{ min: 0, max: 100, now: operation }}>
          <View style={[local.fill, { width: `${operation}%` }]} />
        </View>}
      </View>
      {action()}
    </View>
    <Text style={styles.caption}>{corpus
      ? t('Find example sentences with translations offline.')
      : t('Kiwi finds different forms of a word in examples and helps check answers in fill-in-the-blank exercises.')}</Text>
    {!!error && <Text style={styles.error} accessibilityRole="alert">{error}</Text>}
  </View>;
}

const local = StyleSheet.create({
  group: { paddingVertical: 0, gap: 0 },
  item: { paddingVertical: spacing.sm, gap: spacing.xs },
  divider: { borderTopWidth: StyleSheet.hairlineWidth, borderColor: colors.border },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  details: { gap: spacing.xxs },
  flex: { flex: 1 },
  title: { fontWeight: '600' },
  track: { height: 4, borderRadius: 2, overflow: 'hidden', backgroundColor: colors.progressTrack },
  fill: { height: '100%', backgroundColor: colors.primary },
});
