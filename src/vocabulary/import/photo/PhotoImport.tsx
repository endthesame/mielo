import { AppIcon } from '@/components/AppIcon';
import { useAi } from '../../../ai/connection';
import type { TranslationPair } from '../../../translation/engine';
import ExtractCards from './ExtractCards';
import { preparePhotoReview } from './candidates';
import type { PhotoController } from './use-photo-session';
import PaperFan from '../../../components/PaperFan';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { ActivityIndicator, Linking, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import * as ImagePicker from 'expo-image-picker';
import Button from '../../../components/Button';
import { useTranslation } from '../../../i18n/use-translation';
import { colors, fontSize, radius, spacing } from '../../../theme';
import { koreanOCR, type TextObservation } from './ocr';
import { releasePickerFile } from '@/media/picker-file';
import type { checkPhotoFragment } from './draft';
import PhotoPreview from './PhotoPreview';
import PhotoSelectionSheet from './PhotoSelectionSheet';
import PhotoImportStep from './PhotoImportStep';
import { photoImportStyle as layout } from './photo-import-style';

type Props = {
  deckName: string;
  local: boolean;
  pair: TranslationPair;
  controller: PhotoController;
  topActions: ReactNode;
  draftCount: number;
  onAddFragment: (text: string, sentence?: string) => ReturnType<typeof checkPhotoFragment>;
  onOpenDraft: () => void;
};

export default function PhotoImport({ local, pair, controller, deckName, topActions, draftCount, onAddFragment, onOpenDraft }: Props) {
  const t = useTranslation();
  const ai = useAi();
  const { state, dispatch, confirmReplacement } = controller;
  const { stage, photo, region, review } = state;
  const extractPhoto = useMemo(() => photo && { uri: photo.uri, region }, [photo, region]);
  const { height, fontScale } = useWindowDimensions();
  const [empty, setEmpty] = useState(false);
  const [picking, setPicking] = useState(false);
  const [processing, setProcessing] = useState(false);
  const [error, setError] = useState('');
  const [settings, setSettings] = useState(false);
  const [composerAvailable, setComposerAvailable] = useState(false);
  const [dismiss, setDismiss] = useState<'preview' | 'list' | 'cards'>();
  const active = useRef(true);
  const pickerOpen = useRef(false);
  const pending = useRef<Promise<TextObservation[]> | null>(null);
  useEffect(() => {
    pending.current = null;
    setProcessing(false);
    setEmpty(false);
    setError('');
  }, [stage, photo, region]);

  useEffect(() => {
    active.current = true;
    void koreanOCR?.canBuildPhotoPhrases?.().then(available => {
      if (active.current) setComposerAvailable(available);
    }).catch(() => { /* Keep the list available if the photo composer is unavailable. */ });
    return () => { active.current = false; pending.current = null; };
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
      confirmReplacement(() => {
        if (active.current) dispatch({ type: 'photo', photo: image });
        else releasePickerFile(image.uri);
      }, () => releasePickerFile(image.uri));
    } catch {
      if (active.current) setError(camera ? t("Camera unavailable. Choose a photo from your library.")
        : t("Couldn’t open the photo. Check that it’s downloaded from iCloud."));
    } finally {
      pickerOpen.current = false;
      if (active.current) setPicking(false);
    }
  }

  async function recognize(mode: 'list' | 'compose') {
    if (!photo || !koreanOCR || pending.current) return;
    if (mode === 'list' && review?.source) return dispatch({ type: 'open', stage: 'list' });
    setError('');
    setEmpty(false);
    const open = (lines: TextObservation[]) => {
      if (!lines.some(line => line.text.trim())) return setEmpty(true);
      if (mode === 'compose') return dispatch({ type: 'open', stage: 'compose' });
      const show = () => dispatch({ type: 'review', review: preparePhotoReview(lines, pair.target) });
      if (state.pendingReview) confirmReplacement(show);
      else show();
    };
    if (state.lines) return open(state.lines);
    setProcessing(true);
    const request = koreanOCR.recognize(photo.uri, region);
    pending.current = request;
    try {
      const result = await request;
      if (pending.current !== request) return;
      dispatch({ type: 'scan', lines: result });
      open(result);
    } catch {
      if (pending.current === request) setError(t("Couldn’t read this photo. Try another one."));
    } finally {
      if (pending.current === request) {
        pending.current = null;
        setProcessing(false);
      }
    }
  }

  if (stage === 'extract' && extractPhoto) return <ScrollView contentInsetAdjustmentBehavior="automatic" contentContainerStyle={layout.content} automaticallyAdjustKeyboardInsets keyboardShouldPersistTaps="handled">
    <ExtractCards pair={pair} photo={extractPhoto} close={() => dispatch({ type: 'back' })}
      onResult={result => dispatch({ type: 'review', review: result })} />
  </ScrollView>;
  const preview = (stage === 'preview' || stage === 'compose' || stage === 'list') && photo;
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
          onReplace={() => dispatch({ type: 'open', stage: 'replace' })} onChange={next => {
            if (next === region) return;
            confirmReplacement(() => dispatch({ type: 'region', region: next }));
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
          <AppIcon name="rectangle.stack" size={17} color={colors.primaryDark} />
          <Text style={styles.deckName}>{deckName}</Text>
        </View>
        <Button title={t("Take a photo")} disabled={picking} onPress={() => pick(true)} />
        <Button title={t("Photo library")} variant="secondary" disabled={picking} onPress={() => pick(false)} />
        {settings && <Button title={t("Open settings")} variant="text"
          onPress={() => Linking.openSettings().catch(() => setError(t("Couldn’t open Settings.")))} />}
        {photo && stage !== 'add' && <Button title={t("Back to photo")} variant="text" disabled={picking}
          onPress={() => dispatch({ type: 'open', stage: 'preview' })} />}
        <Text style={styles.privacy}>{t(ai?.images ? 'You can select an area before sending the photo.' : "Text recognition runs on your device.")}</Text>
      </>}
      {!!error && <View style={styles.notice}>
        <Text accessibilityRole="alert" style={styles.error}>{error}</Text>
      </View>}
    </ScrollView>
    {preview && <View style={layout.footer}>
      {processing && <View style={styles.processing}>
        <ActivityIndicator color={colors.primary} accessible={false} />
        <Text style={styles.privacy}>{t("Text recognition runs on your device.")}</Text>
      </View>}
      {local && <Button title={t(processing ? 'Recognizing text…' : review?.source ? 'Review word list' : 'Recognize word list')}
        busy={processing} onPress={() => void recognize('list')} />}
      {local && composerAvailable && <Button title={t('Select words on photo')} variant="secondary"
        disabled={processing} onPress={() => void recognize('compose')} />}
      {ai?.images && <Button title={t('Extract words with AI')} variant={local ? 'text' : 'primary'} disabled={processing}
        onPress={() => {
          const open = () => dispatch({ type: 'open', stage: 'extract' });
          if (state.pendingReview) confirmReplacement(open);
          else open();
        }} />}
    </View>}
    {preview && stage === 'compose' && <PhotoSelectionSheet uri={preview.uri} region={region}
      lines={state.lines ?? []} initialSelection={state.selection}
      onSelection={ids => dispatch({ type: 'selection', ids })}
      visible={!dismiss} draftCount={draftCount} onAdd={onAddFragment}
      onClose={() => setDismiss('preview')} onReviewList={() => setDismiss('list')}
      onOpenDraft={() => setDismiss('cards')} onDismiss={() => {
        setDismiss(undefined);
        if (dismiss === 'cards') onOpenDraft();
        else {
          dispatch({ type: 'back' });
          if (dismiss === 'list') void recognize('list');
        }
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
