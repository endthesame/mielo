import { requireNativeView } from 'expo';
import { useMemo, useRef, useState, type ComponentRef, type Ref } from 'react';
import { ActivityIndicator, Modal, Pressable, ScrollView, StyleSheet, Text, View, type ViewProps } from 'react-native';
import Animated, { FadeIn, ReduceMotion } from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';
import Button from '../../../components/Button';
import { AppIcon } from '@/components/AppIcon';
import { useTranslation } from '../../../i18n/use-translation';
import { colors, fontSize, radius, spacing } from '../../../theme';
import { cleanPhrase, selectableWords, selectedSentence } from './candidates';
import type { checkPhotoFragment } from './draft';
import type { ImageRegion, TextObservation, WordBox } from './ocr';
import PhotoImportStep from './PhotoImportStep';
import { photoImportStyle as layout } from './photo-import-style';
import { candidateIssues } from './WordField';

type AnalysisState = 'loading' | 'ready' | 'empty' | 'error' | 'unavailable';
type NativeEvent<T> = { nativeEvent: T };
type PhotoWord = { id: number; text: string };
type ZoomAvailability = { canZoomIn: boolean; canZoomOut: boolean };
type PhotoHandle = {
  clearSelection: () => Promise<void>;
  removeWord: (id: number) => Promise<void>;
  stepZoom: (increase: boolean) => Promise<void>;
};
type NativePhotoProps = ViewProps & {
  ref: Ref<PhotoHandle>;
  uri: string;
  region: ImageRegion | null;
  wordBoxes: WordBox[];
  initialSelection: number[];
  onAnalysis: (event: NativeEvent<{ state: AnalysisState }>) => void;
  onSelection: (event: NativeEvent<{ words: PhotoWord[] }>) => void;
  onZoom: (event: NativeEvent<ZoomAvailability>) => void;
};

// Resolve the view only after the native capability check, including on earlier builds.
let NativePhoto: ReturnType<typeof requireNativeView<NativePhotoProps>> | undefined;
const confirmation = FadeIn.duration(160).reduceMotion(ReduceMotion.System);

type Props = {
  uri: string;
  region: ImageRegion | null;
  lines: TextObservation[];
  initialSelection: number[];
  onSelection: (ids: number[]) => void;
  visible: boolean;
  draftCount: number;
  onAdd: (text: string, sentence?: string) => ReturnType<typeof checkPhotoFragment>;
  onClose: () => void;
  onDismiss: () => void;
  onReviewList: () => void;
  onOpenDraft: () => void;
};

export default function PhotoSelectionSheet({
  uri, region, lines, initialSelection, onSelection, visible, draftCount, onAdd, onClose, onDismiss, onReviewList, onOpenDraft,
}: Props) {
  const t = useTranslation();
  const boxes = useMemo(() => selectableWords(lines), [lines]);
  const initial = useRef(initialSelection);
  const wordBoxes = useMemo(() => boxes.map(({ text, x, y, width, height }) => ({ text, x, y, width, height })), [boxes]);
  const [state, setState] = useState<AnalysisState>('loading');
  const [words, setWords] = useState<PhotoWord[]>([]);
  const [zoom, setZoom] = useState<ZoomAvailability>({ canZoomIn: true, canZoomOut: false });
  const phrase = words.map(word => word.text).join(' ');
  const photo = useRef<PhotoHandle>(null);
  const phraseScroll = useRef<ComponentRef<typeof ScrollView>>(null);
  const phraseHeight = useRef(0);
  const [added, setAdded] = useState('');
  const [issue, setIssue] = useState<ReturnType<typeof checkPhotoFragment>>();
  NativePhoto ??= requireNativeView<NativePhotoProps>('MieloOcr');

  async function add() {
    if (!photo.current || !phrase || state !== 'ready') return;
    const rejected = onAdd(phrase, selectedSentence(boxes, words.map(word => word.id)));
    setIssue(rejected);
    if (rejected) return;
    onSelection([]);
    setAdded(phrase);
    setWords([]);
    await photo.current.clearSelection();
  }

  function changeZoom(increase: boolean) {
    void photo.current?.stepZoom(increase);
  }

  return <Modal visible={visible} presentationStyle="fullScreen" animationType="slide"
    onRequestClose={onClose} onDismiss={onDismiss}>
    <SafeAreaView style={layout.screen}>
      <View style={styles.header}>
        <View style={styles.titleRow}>
          <Pressable onPress={onClose} accessibilityRole="button" accessibilityLabel={t("Back")}
            style={({ pressed }) => [styles.back, pressed && styles.pressed]}>
            <AppIcon name="chevron.left" size={18} />
          </Pressable>
          <Text accessibilityRole="header" style={styles.title}>{t("Select words")}</Text>
        </View>
        <PhotoImportStep step={2} />
        <View style={styles.toolbar}>
          <Button title={t("Recognize as list")} variant="text" onPress={onReviewList} style={styles.listButton} align="start" />
          <View style={styles.zoomGroup}>
            {[false, true].map(increase => {
              const disabled = state !== 'ready' || !(increase ? zoom.canZoomIn : zoom.canZoomOut);
              return <Pressable key={String(increase)} accessibilityRole="button"
                accessibilityLabel={t(increase ? "Zoom in" : "Zoom out")} accessibilityState={{ disabled }}
                disabled={disabled} onPress={() => changeZoom(increase)}
                style={({ pressed }) => [styles.iconButton, (disabled || pressed) && styles.pressed]}>
                <AppIcon name={increase ? "plus" : "minus"} size={16} />
              </Pressable>;
            })}
          </View>
        </View>
      </View>
      <View style={styles.viewer}>
        <NativePhoto ref={photo} wordBoxes={wordBoxes} initialSelection={initial.current} uri={uri} region={region} style={StyleSheet.absoluteFill}
          onAnalysis={({ nativeEvent }) => setState(nativeEvent.state)}
          onZoom={({ nativeEvent }) => setZoom(nativeEvent)}
          onSelection={({ nativeEvent }) => {
            onSelection(nativeEvent.words.map(word => word.id));
            setWords(nativeEvent.words.map(word => ({ id: word.id, text: cleanPhrase(word.text) })));
            if (nativeEvent.words.length) setAdded('');
            setIssue(undefined);
          }} />
        {state !== 'ready' && <View style={styles.feedback}>
          {state === 'loading' && <ActivityIndicator color={colors.surface} />}
          <Text accessibilityLiveRegion="polite" style={styles.feedbackText}>{t(state === 'loading'
            ? "Recognizing text…" : state === 'empty' ? "No text found"
              : "Couldn’t find selectable words. Try the word list.")}</Text>
        </View>}
      </View>
      <View style={layout.footer}>
        <View style={styles.phraseHeader}>
          <View style={styles.selectionStatus}>
            {issue ? <Text style={styles.warning} accessibilityRole="alert">
              {t(issue === 'limit' ? "Import up to 5,000 entries at a time." : candidateIssues[issue])}
            </Text> : null}
            {phrase ? <ScrollView ref={phraseScroll} style={styles.phraseScroll} contentContainerStyle={styles.chips}
                onContentSizeChange={(_, height) => {
                  if (height > phraseHeight.current) phraseScroll.current?.scrollToEnd({ animated: false });
                  phraseHeight.current = height;
                }}>
                {words.map((word, index) => <Pressable key={word.id} accessibilityRole="button"
                  accessibilityLabel={t("Remove {word}, position {position}", { word: word.text, position: index + 1 })}
                  onPress={() => { void photo.current?.removeWord(word.id); }}
                  style={({ pressed }) => [styles.chip, pressed && styles.pressed]}>
                  <Text style={styles.chipPosition}>{index + 1}</Text>
                  <Text style={styles.chipWord}>{word.text}</Text>
                  <AppIcon name="xmark" size={12} />
                </Pressable>)}
              </ScrollView>
              : added ? <Animated.Text entering={confirmation} numberOfLines={1}
              accessibilityLiveRegion="polite" style={styles.added}>{t("Added to draft: {word}", { word: added })}</Animated.Text>
              : <Text style={styles.hint}>{t("Tap words on the photo in the order you want.")}</Text>}
          </View>
          {words.length > 1 && <Pressable accessibilityRole="button" accessibilityLabel={t("Clear selection")}
            onPress={() => { void photo.current?.clearSelection(); }}
            style={({ pressed }) => [styles.iconButton, pressed && styles.pressed]}>
            <AppIcon name="xmark" size={16} />
          </Pressable>}
        </View>
        <Button title={t("Add to draft")} disabled={state !== 'ready' || !phrase} onPress={() => { void add(); }} />
        {draftCount > 0 && <Button title={t("Go to cards ({count})", { count: draftCount })} variant="text" onPress={onOpenDraft} />}
      </View>
    </SafeAreaView>
  </Modal>;
}

const styles = StyleSheet.create({
  header: { paddingHorizontal: spacing.screen, gap: spacing.xxs },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.xxs },
  back: { width: 44, height: 44, marginLeft: -spacing.xs, justifyContent: 'center', alignItems: 'center' },
  pressed: { opacity: 0.6 },
  title: { flex: 1, color: colors.text, fontSize: fontSize.heading, fontWeight: '700' },
  toolbar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.xs },
  listButton: { flexShrink: 1, marginLeft: -spacing.xs },
  zoomGroup: { flexDirection: 'row', borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border,
    borderRadius: radius.input, backgroundColor: colors.surface },
  iconButton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  hint: { flexShrink: 1, color: colors.muted, fontSize: fontSize.caption },
  viewer: { flex: 1, marginHorizontal: spacing.sm, marginBottom: spacing.xs, backgroundColor: colors.progressTrack,
    borderRadius: radius.input, overflow: 'hidden' },
  feedback: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center', gap: spacing.xs,
    padding: spacing.md, backgroundColor: 'rgba(34,47,41,0.86)' },
  feedbackText: { color: colors.surface, fontSize: fontSize.body, textAlign: 'center' },
  phraseHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 44 },
  selectionStatus: { flex: 1, minHeight: 44, justifyContent: 'center' },
  phraseScroll: { flexGrow: 0, maxHeight: 104 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'flex-start', gap: spacing.xxs },
  chip: { flexDirection: 'row', alignItems: 'center', maxWidth: '100%', minHeight: 44, gap: spacing.xxs,
    backgroundColor: colors.primarySoft, borderRadius: radius.input, paddingHorizontal: spacing.xs, paddingVertical: spacing.xxs },
  chipPosition: { color: colors.primaryDark, fontSize: fontSize.caption, fontWeight: '700', fontVariant: ['tabular-nums'] },
  chipWord: { flexShrink: 1, color: colors.primaryDark, fontSize: fontSize.body, fontWeight: '700' },
  added: { color: colors.success, fontSize: fontSize.caption, fontWeight: '700' },
  warning: { color: colors.caution, fontSize: fontSize.caption },
});
