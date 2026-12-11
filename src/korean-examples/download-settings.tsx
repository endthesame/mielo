import { useTranslation } from '../i18n/use-translation';
import { useEffect, useRef, useState } from 'react';
import { Alert, StyleSheet, Text, View } from 'react-native';
import SettingsAction from '../settings/SettingsAction';
import { colors, fontSize, radius, spacing } from '../theme';
import { deleteCorpus, formatMegabytes, getCorpusInfo } from './corpus';
import { deleteKiwiModel, getKiwiModelSize } from './kiwi-model';

export default function KoreanDownloadSettings({ disabled, onBusyChange }: { disabled: boolean; onBusyChange: (busy: boolean) => void }) {
  const t = useTranslation();
  const [corpus, setCorpus] = useState<Awaited<ReturnType<typeof getCorpusInfo>>>();
  const [corpusError, setCorpusError] = useState(false);
  const [model, setModel] = useState(getKiwiModelSize);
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
      <Text style={styles.caption}>{corpusError ? t("Couldn’t open the downloaded data.") : corpus === undefined ? t("Checking…") : corpus
        ? t("Downloaded · {size}", { size: formatMegabytes(corpus.size) }) : t("Downloaded the first time you find examples for a deck.")}</Text>
      {(corpus || corpusError) && <SettingsAction title={t("Delete data")} variant="destructive" disabled={disabled}
        onPress={() => confirmDelete('corpus')} />}
    </View>
    <View style={styles.card}>
      <Text style={styles.label}>{t("Dictionary form search")}</Text>
      <Text style={styles.caption}>{model !== null ? t("Kiwi model downloaded · {model}", { model: formatMegabytes(model) }) : t("The Kiwi model downloads when you first search by dictionary form.")}</Text>
      {model !== null && <SettingsAction title={t("Delete Kiwi model")} variant="destructive" disabled={disabled} onPress={() => confirmDelete('kiwi')} />}
    </View>
    {disabled && pending.current && <Text style={styles.caption} accessibilityLiveRegion="polite">{t("Refreshing downloads…")}</Text>}
    {error ? <Text style={styles.error} accessibilityRole="alert">{error}</Text> : null}
  </View>;
}

const styles = StyleSheet.create({
  section: { gap: spacing.sm },
  heading: { color: colors.text, fontSize: fontSize.heading, fontWeight: '700' },
  card: { padding: spacing.md, borderRadius: radius.card, backgroundColor: colors.surface, gap: spacing.xs },
  label: { color: colors.text, fontSize: fontSize.body, fontWeight: '700' },
  caption: { color: colors.muted, fontSize: fontSize.caption },
  error: { color: colors.danger, fontSize: fontSize.caption },
});
