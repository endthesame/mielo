import { useAi } from '../../../ai/connection';
import type { TranslationPair } from '../../../translation/engine';
import ExtractCards from './ExtractCards';
import type { PhotoReview } from './candidates';
import PaperFan from '../../../components/PaperFan';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ActivityIndicator, Linking, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Host, Icon } from '@expo/ui';
import * as ImagePicker from 'expo-image-picker';
import Button from '../../../components/Button';
import { useTranslation } from '../../../i18n/use-translation';
import { colors, fontSize, radius, spacing } from '../../../theme';
import { koreanOCR, type ImageRegion, type TextObservation } from './ocr';
import { releasePickerFile } from './picker-file';
import type { checkPhotoFragment } from './draft';
import PhotoPreview from './PhotoPreview';
import PhotoSelectionSheet from './PhotoSelectionSheet';
import PhotoImportStep from './PhotoImportStep';
import { photoImportStyle as layout } from './photo-import-style';

type Props = {
  deckName: string;
  local: boolean;
  pair: TranslationPair;
  onExtract: (result: PhotoReview) => void;
  topActions: ReactNode;
  onClose: () => void;
  draftCount: number;
  onAddFragment: (text: string) => ReturnType<typeof checkPhotoFragment>;
  onOpenDraft: () => void;
  onResult: (lines: TextObservation[]) => void;
};

export default function PhotoImport({ local, pair, onExtract, deckName, topActions, onClose, onResult, draftCount, onAddFragment, onOpenDraft }: Props) {
  const t = useTranslation();
  const ai = useAi();
  const [extract, setExtract] = useState<{ uri: string; region: ImageRegion | null }>();
  const { height, fontScale } = useWindowDimensions();
  const [photo, setPhoto] = useState<ImagePicker.ImagePickerAsset>();
  const [region, setRegion] = useState<ImageRegion | null>(null);
  const [empty, setEmpty] = useState(false);
  const [choosing, setChoosing] = useState(true);
  const [picking, setPicking] = useState(false);
  const [processing, setProcessing] = useState(false);
  const [error, setError] = useState('');
  const [settings, setSettings] = useState(false);
  const [composerAvailable, setComposerAvailable] = useState(false);
  const [photoSelection, setPhotoSelection] = useState<'open' | 'dismiss' | 'list' | 'draft' | null>(null);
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
    void koreanOCR?.canBuildPhotoPhrases?.().then(available => {
      if (active.current) setComposerAvailable(available);
    }).catch(() => { /* Keep the list available if the photo composer is unavailable. */ });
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
        if (koreanOCR && !await koreanOCR.canTakePhoto()) {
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

  if (extract) return <ScrollView contentInsetAdjustmentBehavior="automatic" contentContainerStyle={layout.content} automaticallyAdjustKeyboardInsets keyboardShouldPersistTaps="handled">
    <ExtractCards pair={pair} photo={extract} close={() => setExtract(undefined)} onResult={result => {
      setExtract(undefined);
      onExtract(result);
    }} />
  </ScrollView>;
  const preview = !choosing && photo;
  return <SafeAreaView edges={['bottom', 'left', 'right']} style={layout.screen}>
    <ScrollView key={preview ? 'preview' : 'source'} style={layout.screen}
      contentInsetAdjustmentBehavior="automatic" contentContainerStyle={layout.content}>
      {topActions}
      <PhotoImportStep step={1} />
      {preview ? <>
        <Text accessibilityRole="header" style={layout.title}>{t("Photo preview")}</Text>
        <Text style={layout.hint}>{t(region ? "Only text inside the frame will be recognized."
          : "Use the whole photo or select the area you want to scan.")}</Text>
        <PhotoPreview photo={preview} processing={processing} region={region}
          onReplace={() => { setChoosing(true); setError(''); }} onChange={next => {
            setRegion(next);
            setError('');
            setEmpty(false);
          }} />
        {empty && <View style={styles.notice} accessible accessibilityRole="alert">
          <Text style={styles.noticeTitle}>{t("No text found")}</Text>
          <Text style={layout.hint}>{t("No text found. Select one column or take a closer photo.")}</Text>
        </View>}
      </> : <>
        {height >= 700 && fontScale < 1.5 && <PaperFan />}
        <Text accessibilityRole="header" style={layout.title}>{t("Words from a photo")}</Text>
        <Text style={layout.hint}>{t(local ? "Photograph a Korean textbook page or choose an existing photo." : 'Choose a page or photograph it to create cards.')}</Text>
        <View style={styles.deck}>
          <Host matchContents accessibilityElementsHidden><Icon name="rectangle.stack" size={17} color={colors.primaryDark} /></Host>
          <Text style={styles.deckName}>{deckName}</Text>
        </View>
        <Button title={t("Take a photo")} disabled={picking} onPress={() => pick(true)} />
        <Button title={t("Photo library")} variant="secondary" disabled={picking} onPress={() => pick(false)} />
        {settings && <Button title={t("Open settings")} variant="text"
          onPress={() => Linking.openSettings().catch(() => setError(t("Couldn’t open Settings.")))} />}
        {photo && <Button title={t("Cancel")} variant="text" disabled={picking}
          onPress={() => { setChoosing(false); setError(''); }} />}
        <Text style={styles.privacy}>{t(ai?.images ? 'You can select an area before sending the photo.' : "Text recognition runs on your device.")}</Text>
      </>}
      {!!error && <View style={styles.notice}>
        <Text accessibilityRole="alert" style={styles.error}>{error}</Text>
      </View>}
      {!preview && <Button title={t("Close import")} variant="text" onPress={onClose} disabled={picking} />}
    </ScrollView>
    {preview && <View style={layout.footer}>
      {processing && <View style={styles.processing}>
        <ActivityIndicator color={colors.primary} accessible={false} />
        <Text style={styles.privacy}>{t("Text recognition runs on your device.")}</Text>
      </View>}
      {ai?.images && <Button title={t('Extract from photo')} variant={local ? 'secondary' : 'primary'} disabled={processing}
        onPress={() => setExtract({ uri: preview.uri, region })} />}
      {local && (composerAvailable ? <>
        <Button title={t("Build a phrase from photo")} disabled={processing} onPress={() => setPhotoSelection('open')} />
        <Button title={t(processing ? "Recognizing text…" : "View word list")} variant="text"
          busy={processing} onPress={recognize} />
      </> : <Button title={t(processing ? "Recognizing text…" : error ? "Try again" : "Recognize text")}
        busy={processing} onPress={recognize} />)}
    </View>}
    {preview && photoSelection && <PhotoSelectionSheet uri={preview.uri} region={region}
      visible={photoSelection === 'open'} draftCount={draftCount} onAdd={onAddFragment}
      onClose={() => setPhotoSelection('dismiss')} onReviewList={() => setPhotoSelection('list')}
      onOpenDraft={() => setPhotoSelection('draft')} onDismiss={() => {
        setPhotoSelection(null);
        if (photoSelection === 'list') void recognize();
        if (photoSelection === 'draft') onOpenDraft();
      }} />}
  </SafeAreaView>;
}

const styles = StyleSheet.create({
  deck: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, padding: spacing.sm,
    borderWidth: 1, borderColor: colors.border, borderRadius: radius.input, backgroundColor: colors.surface },
  deckName: { flex: 1, color: colors.text, fontSize: fontSize.caption, fontWeight: '700' },
  privacy: { color: colors.muted, fontSize: fontSize.caption, textAlign: 'center', flexShrink: 1 },
  notice: { padding: spacing.sm, gap: spacing.xxs, borderRadius: radius.input, backgroundColor: colors.surface },
  noticeTitle: { color: colors.text, fontSize: fontSize.body, fontWeight: '700' },
  processing: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: spacing.xs },
  error: { color: colors.danger, fontSize: fontSize.body },
});
