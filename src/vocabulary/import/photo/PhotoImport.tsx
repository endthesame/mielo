import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Linking, StyleSheet, Text, View } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import Button from '../../../components/Button';
import { useTranslation } from '../../../i18n/use-translation';
import { colors, fontSize, spacing } from '../../../theme';
import { koreanOCR, type ImageRegion, type TextObservation } from './ocr';
import { releasePickerFile } from './picker-file';
import PhotoPreview from './PhotoPreview';

export default function PhotoImport({ onResult }: { onResult: (lines: TextObservation[]) => void }) {
  const t = useTranslation();
  const [photo, setPhoto] = useState<ImagePicker.ImagePickerAsset>();
  const [region, setRegion] = useState<ImageRegion | null>(null);
  const [empty, setEmpty] = useState(false);
  const [choosing, setChoosing] = useState(true);
  const [picking, setPicking] = useState(false);
  const [processing, setProcessing] = useState(false);
  const [error, setError] = useState('');
  const [settings, setSettings] = useState(false);
  const active = useRef(true);
  const pickerOpen = useRef(false);
  const currentPhoto = useRef<string | undefined>(undefined);
  const pending = useRef<Promise<TextObservation[]> | null>(null);

  // A native Vision request can finish after the user replaces the image.
  function releasePhoto() {
    const uri = currentPhoto.current;
    const request = pending.current;
    currentPhoto.current = undefined;
    pending.current = null;
    if (!uri) return;
    if (request) void request.then(() => releasePickerFile(uri), () => releasePickerFile(uri));
    else releasePickerFile(uri);
  }

  useEffect(() => {
    active.current = true;
    return () => { active.current = false; releasePhoto(); };
  }, []);

  async function pick(camera: boolean) {
    if (pickerOpen.current) return;
    pickerOpen.current = true;
    setPicking(true);
    setError('');
    setSettings(false);
    try {
      if (camera) {
        if (!await koreanOCR?.canTakePhoto()) {
          if (active.current) setError(t("Camera unavailable. Choose a photo from your library."));
          return;
        }
        if (!active.current) return;
        const permission = await ImagePicker.requestCameraPermissionsAsync();
        if (!active.current) return;
        if (!permission.granted) {
          setSettings(!permission.canAskAgain);
          setError(t("Allow camera access or choose a photo from your library."));
          return;
        }
      }
      const launch = camera ? ImagePicker.launchCameraAsync : ImagePicker.launchImageLibraryAsync;
      const result = await launch({ mediaTypes: ['images'], quality: 1 });
      if (result.canceled) return;
      const image = result.assets[0];
      if (!active.current || !image.width || !image.height) {
        releasePickerFile(image.uri);
        if (active.current) setError(t("Couldn’t read this photo. Try another one."));
        return;
      }
      releasePhoto();
      currentPhoto.current = image.uri;
      setPhoto(image);
      setRegion(null);
      setEmpty(false);
      setProcessing(false);
      setChoosing(false);
    } catch {
      if (active.current) setError(camera ? t("Camera unavailable. Choose a photo from your library.")
        : t("Couldn’t open the photo. Check that it’s downloaded from iCloud."));
    } finally {
      pickerOpen.current = false;
      if (active.current) setPicking(false);
    }
  }

  async function recognize() {
    if (!photo || !koreanOCR || pending.current) return;
    setProcessing(true);
    setError('');
    setEmpty(false);
    const request = koreanOCR.recognize(photo.uri, region);
    pending.current = request;
    try {
      const result = await request;
      if (pending.current !== request) return;
      if (result.some(line => line.text.trim())) onResult(result);
      else setEmpty(true);
    } catch {
      if (pending.current === request) setError(t("Couldn’t read this photo. Try another one."));
    } finally {
      if (pending.current === request) {
        pending.current = null;
        setProcessing(false);
      }
    }
  }

  return <View style={styles.container}>
    {choosing ? <>
      <Text style={styles.hint}>{t("Photograph one page of Korean vocabulary. Recognition runs on your device.")}</Text>
      <Button title={t("Take a photo")} disabled={picking} onPress={() => pick(true)} />
      <Button title={t("Photo library")} variant="secondary" disabled={picking} onPress={() => pick(false)} />
      {settings && <Button title={t("Open settings")} variant="text"
        onPress={() => Linking.openSettings().catch(() => setError(t("Couldn’t open Settings.")))} />}
      {photo && <Button title={t("Cancel")} variant="text" disabled={picking}
        onPress={() => { setChoosing(false); setError(''); }} />}
    </> : photo && <>
      <PhotoPreview photo={photo} processing={processing} region={region} onChange={next => {
        setRegion(next);
        setError('');
        setEmpty(false);
      }} />
      {processing ? <ActivityIndicator accessibilityLabel={t("Processing…")} color={colors.primary} />
        : <Button title={t("Recognize text")} onPress={recognize} />}
      <Button title={t("Choose another photo")} variant="text" onPress={() => { setChoosing(true); setError(''); }} />
      {empty && <Text style={styles.hint}>{t("No text found. Select one column or take a closer photo.")}</Text>}
    </>}
    {error && <Text accessibilityRole="alert" style={styles.error}>{error}</Text>}
  </View>;
}

const styles = StyleSheet.create({
  container: { gap: spacing.sm },
  hint: { color: colors.muted, fontSize: fontSize.body },
  error: { color: colors.danger, fontSize: fontSize.body },
});
