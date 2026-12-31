import { useRef, useState } from 'react';
import { Image, Modal, Pressable, StyleSheet, Text, View, useWindowDimensions, type GestureResponderEvent } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { ImagePickerAsset } from 'expo-image-picker';
import Button from '../../../components/Button';
import { useTranslation } from '../../../i18n/use-translation';
import { colors, fontSize, radius, spacing } from '../../../theme';
import type { ImageRegion } from './ocr';
import { cornerPosition, cropCorners, fitPhoto, startCropDrag, updateCropDrag } from './photo-geometry';

type Props = {
  photo: ImagePickerAsset;
  processing: boolean;
  region: ImageRegion | null;
  onChange: (region: ImageRegion | null) => void;
  onReplace: () => void;
};

function PhotoFrame({ photo, region, editing = false }: Pick<Props, 'photo' | 'region'> & { editing?: boolean }) {
  return <View style={StyleSheet.absoluteFill} pointerEvents="none">
    <Image source={{ uri: photo.uri }} style={StyleSheet.absoluteFill} resizeMode="contain" accessible={false} />
    {region && <>
      {editing && <>
        <View style={[styles.shade, { left: 0, right: 0, top: 0, height: `${region.y * 100}%` }]} />
        <View style={[styles.shade, { left: 0, right: 0, bottom: 0, height: `${(1 - region.y - region.height) * 100}%` }]} />
        <View style={[styles.shade, { left: 0, width: `${region.x * 100}%`,
          top: `${region.y * 100}%`, height: `${region.height * 100}%` }]} />
        <View style={[styles.shade, { right: 0, width: `${(1 - region.x - region.width) * 100}%`,
          top: `${region.y * 100}%`, height: `${region.height * 100}%` }]} />
      </>}
      <View style={[styles.selection, editing && styles.editSelection, {
        left: `${region.x * 100}%`, top: `${region.y * 100}%`,
        width: `${region.width * 100}%`, height: `${region.height * 100}%`,
      }]} />
      {editing && cropCorners.map(corner => {
        const { x, y } = cornerPosition(region, corner);
        return <View key={corner} style={[styles.handle, { left: `${x * 100}%`, top: `${y * 100}%` }]} />;
      })}
    </>}
  </View>;
}

export default function PhotoPreview({ photo, processing, region, onChange, onReplace }: Props) {
  const t = useTranslation();
  const { height } = useWindowDimensions();
  const [previewWidth, setPreviewWidth] = useState(0);
  const [editing, setEditing] = useState(false);
  const previewSize = fitPhoto(photo, { width: Math.max(0, previewWidth - spacing.md), height: Math.min(260, height * 0.3) });

  return <>
    <Pressable accessibilityRole="button" disabled={processing} accessibilityLabel={t(region ? "Change area" : "Select area")}
      onPress={() => setEditing(true)} style={styles.preview} onLayout={event => setPreviewWidth(event.nativeEvent.layout.width)}>
      <View style={[styles.thumbnail, previewSize]}>
        <PhotoFrame photo={photo} region={region} />
      </View>
    </Pressable>
    <View style={styles.previewActions}>
      <Button disabled={processing} title={region ? t("Change area") : t("Select area")} variant="secondary"
        style={styles.previewAction} onPress={() => setEditing(true)} />
      <Button disabled={processing} title={t("Choose another photo")} variant="text" style={styles.previewAction} onPress={onReplace} />
    </View>
    {region && <Button title={t("Clear area selection")} variant="text"
      disabled={processing} onPress={() => onChange(null)} />}
    {editing && <RegionEditor photo={photo} region={region} onClose={() => setEditing(false)}
      onApply={next => { onChange(next); setEditing(false); }} />}
  </>;
}

function RegionEditor({ photo, region, onClose, onApply }: Pick<Props, 'photo' | 'region'> & {
  onClose: () => void;
  onApply: (region: ImageRegion | null) => void;
}) {
  const t = useTranslation();
  const [draft, setDraft] = useState(region);
  const [canvas, setCanvas] = useState({ width: 0, height: 0 });
  const drag = useRef<ReturnType<typeof startCropDrag> | null>(null);
  const imageSize = fitPhoto(photo, canvas);

  function point({ nativeEvent }: GestureResponderEvent) {
    return { x: nativeEvent.locationX, y: nativeEvent.locationY };
  }

  return <Modal animationType="slide" onRequestClose={onClose}>
    <SafeAreaView style={styles.editor}>
      <Text style={styles.title} accessibilityRole="header">{t("Select area")}</Text>
      <Text style={styles.caption}>{t("Draw a frame around the text. Drag the frame or its corners to adjust it.")}</Text>
      <View style={styles.canvas} onLayout={event => setCanvas(event.nativeEvent.layout)}>
        {imageSize.width > 0 && <View style={imageSize}
          onStartShouldSetResponder={() => true}
          onResponderGrant={event => { drag.current = startCropDrag(point(event), imageSize, draft); }}
          onResponderMove={event => {
            if (drag.current) setDraft(updateCropDrag(drag.current, point(event), imageSize));
          }}
          onResponderRelease={event => {
            if (drag.current) setDraft(updateCropDrag(drag.current, point(event), imageSize));
            drag.current = null;
          }}
          onResponderTerminate={() => {
            if (drag.current) setDraft(drag.current.region);
            drag.current = null;
          }}>
          <PhotoFrame photo={photo} region={draft} editing />
        </View>}
      </View>
      <Button title={t("Clear area selection")} variant="secondary" disabled={!draft}
        style={styles.reset} onPress={() => setDraft(null)} />
      <View style={styles.actions}>
        <Button title={t("Cancel")} variant="secondary" style={styles.editorAction} onPress={onClose} />
        <Button title={t("Done")} style={styles.editorAction} onPress={() => onApply(draft)} />
      </View>
    </SafeAreaView>
  </Modal>;
}

const styles = StyleSheet.create({
  preview: { alignItems: 'center', backgroundColor: colors.progressTrack, borderColor: colors.border,
    borderWidth: 1, borderRadius: radius.input, padding: spacing.xs },
  previewActions: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs },
  previewAction: { flexGrow: 1, flexBasis: 148 },
  thumbnail: { overflow: 'hidden', borderRadius: radius.input },
  selection: { position: 'absolute', borderColor: colors.primary, borderWidth: 2, backgroundColor: 'rgba(49,87,69,0.10)' },
  shade: { position: 'absolute', backgroundColor: 'rgba(34,47,41,0.65)' },
  editSelection: { borderColor: '#B2F2CE', backgroundColor: 'transparent' },
  handle: { position: 'absolute', width: 12, height: 12, marginLeft: -6, marginTop: -6,
    borderRadius: radius.round, borderColor: colors.surface, borderWidth: 2, backgroundColor: colors.primary },
  editor: { flex: 1, backgroundColor: colors.text, padding: spacing.screen, gap: spacing.sm },
  title: { color: colors.surface, fontSize: fontSize.heading, fontWeight: '800' },
  caption: { color: colors.coverText, fontSize: fontSize.body },
  canvas: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  reset: { alignSelf: 'center' },
  actions: { flexDirection: 'row', gap: spacing.xs },
  editorAction: { flex: 1 },
});
