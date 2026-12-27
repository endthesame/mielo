import { useTranslation } from '../i18n/use-translation';
import { useEffect, useRef, useState } from 'react';
import { Alert, StyleSheet, Text, View } from 'react-native';
import SettingsAction from '../settings/SettingsAction';
import { colors, fontSize, radius, spacing } from '../theme';
import { downloadSizeLabel } from '../utils/download-size';
import { deleteCorpus, remoteCorpus, getCorpusInfo } from './corpus';
import { deleteKiwiModel, getKiwiModelInfo, kiwiDownloadSize } from './kiwi-model';

export default function KoreanDownloadSettings({ disabled, onBusyChange }: { disabled: boolean; onBusyChange: (busy: boolean) => void }) {
  const t = useTranslation();
  const [corpus, setCorpus] = useState<Awaited<ReturnType<typeof getCorpusInfo>>>();
  const [corpusError, setCorpusError] = useState(false);
  const [model, setModel] = useState(getKiwiModelInfo);
  const [error, setError] = useState('');
  const pending = useRef(false);

  useEffect(() => {
    let active = true;
    void getCorpusInfo().then((info) => { if (active) setCorpus(info); }).catch((reason) => {
      console.error(reason);
      if (active) setCorpusError(true);
    });
    return () => { active = false; };
  }, []);

  function run(action: () => Promise<void>, errorMessage: string) {
    if (pending.current) return;
    pending.current = true;
    onBusyChange(true);
    setError('');
    void action().catch((reason) => {
      console.error(reason);
      setError(errorMessage);
    }).finally(() => { pending.current = false; onBusyChange(false); });
  }

  function confirmDelete(type: 'corpus' | 'kiwi') {
    const isCorpus = type === 'corpus';
    Alert.alert(isCorpus ? t("Delete example data?") : t("Delete the Kiwi model?"),
      isCorpus ? t("Saved examples will stay in your decks.") : t("You can download the model again to search by dictionary form."), [
        { text: t("Cancel"), style: 'cancel' },
        { text: t("Delete"), style: 'destructive', onPress: () => run(async () => {
          if (isCorpus) {
            deleteCorpus();
            setCorpus(null);
            setCorpusError(false);
          } else {
            await deleteKiwiModel();
            setModel(null);
          }
        }, t("Couldn’t delete the download.")) },
      ]);
  }

  return <View style={styles.section}>
    <Text style={styles.heading} accessibilityRole="header" maxFontSizeMultiplier={2}>{t("Korean examples")}</Text>
    <View style={styles.card}>
      <Text style={styles.label}>{t("Example data")}</Text>
      <Text style={styles.caption}>{corpusError ? t("Couldn’t open the downloaded data.") : corpus === undefined ? t("Checking…")
        : remoteCorpus ? downloadSizeLabel(remoteCorpus.size) : corpus ? t("Installed") : t("Downloads are currently unavailable.")}</Text>
      {corpus === null && remoteCorpus && <Text style={styles.caption}>{t("Downloaded the first time you find examples for a deck.")}</Text>}
      {(corpus || corpusError) && <SettingsAction title={t("Delete data")} variant="destructive" disabled={disabled}
        onPress={() => confirmDelete('corpus')} />}
    </View>
    <View style={styles.card}>
      <Text style={styles.label}>{t("Kiwi · Dictionary form search")}</Text>
      <Text style={styles.caption}>{kiwiDownloadSize ? downloadSizeLabel(kiwiDownloadSize)
        : model ? t("Installed") : t("Model download is unavailable in this build.")}</Text>
      {model && !model.complete &&
        <Text style={styles.error}>{t("The model is incomplete. Download it again.")}</Text>}
      {model === null && kiwiDownloadSize && <Text style={styles.caption}>{t("The Kiwi model downloads when you first search by dictionary form.")}</Text>}
      {model !== null && <SettingsAction title={t("Delete Kiwi model")} variant="destructive" disabled={disabled} onPress={() => confirmDelete('kiwi')} />}
    </View>
    {disabled && pending.current && <Text style={styles.caption} accessibilityLiveRegion="polite">{t("Refreshing downloads…")}</Text>}
    {error ? <Text style={styles.error} accessibilityRole="alert">{error}</Text> : null}
  </View>;
}

const styles = StyleSheet.create({
  section: { gap: spacing.xs },
  heading: { color: colors.text, fontSize: 18, letterSpacing: -0.3, fontWeight: '700' },
  card: { padding: spacing.md, borderRadius: radius.button, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, gap: spacing.xs },
  label: { color: colors.text, fontSize: fontSize.body, fontWeight: '700' },
  caption: { color: colors.muted, fontSize: fontSize.caption },
  error: { color: colors.danger, fontSize: fontSize.caption },
});
