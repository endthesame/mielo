import { Redirect } from 'expo-router';
import { releasePickerFile } from '../../vocabulary/import/photo/picker-file';
import * as ImagePicker from 'expo-image-picker';
import { useEffect, useRef, useState } from 'react';
import { ScrollView, StyleSheet, Text } from 'react-native';
import Button from '../../components/Button';
import { useTranslation } from '../../i18n/use-translation';
import { colors, fontSize, spacing } from '../../theme';
import { koreanOCR, type TextObservation } from '../../vocabulary/import/photo/ocr';

export default function OCRRoute() {
  return __DEV__ ? <OCRTest /> : <Redirect href="/" />;
}

function OCRTest() {
  const t = useTranslation();
  const active = useRef(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState<{ lines: TextObservation[]; ms: number }>();

  useEffect(() => {
    active.current = true;
    return () => { active.current = false; };
  }, []);

  async function testPhoto() {
    if (busy) return;
    setBusy(true);
    setError('');
    let temporaryFile: string | undefined;
    try {
      if (!koreanOCR || !await koreanOCR.isSupported()) {
        setError(t("Korean OCR is unavailable in this build or on this device."));
        return;
      }
      if (!active.current) return;
      const photo = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 1 });
      if (photo.canceled) return;
      const uri = photo.assets[0].uri;
      temporaryFile = uri;
      if (!active.current) return;
      setResult(undefined);
      const start = performance.now();
      const lines = await koreanOCR.recognize(uri, null);
      if (active.current) setResult({ lines, ms: Math.round(performance.now() - start) });
    } catch {
      if (active.current) setError(t("Couldn’t read this photo. Try another one."));
    } finally {
      if (active.current) setBusy(false);
      if (temporaryFile) releasePickerFile(temporaryFile);
    }
  }

  return <ScrollView contentInsetAdjustmentBehavior="automatic" contentContainerStyle={styles.container}>
    <Button title={busy ? t("Processing…") : t("Choose a photo")} onPress={testPhoto} busy={busy} />
    {error ? <Text style={styles.error}>{error}</Text> : null}
    {result && <>
      <Text style={styles.summary}>{t("Text regions: {count} · {ms} ms", { count: result.lines.length, ms: result.ms })}</Text>
      <Text selectable style={styles.text}>{result.lines.map(line => line.text).join('\n') || t("No text detected.")}</Text>
    </>}
  </ScrollView>;
}

const styles = StyleSheet.create({
  container: { padding: spacing.screen, gap: spacing.md },
  summary: { color: colors.muted, fontSize: fontSize.caption },
  text: { color: colors.text, fontSize: fontSize.body },
  error: { color: colors.danger, fontSize: fontSize.body },
});
