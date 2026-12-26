import { useRef, useState } from 'react';
import { Image, Modal, StyleSheet, Text, View, useWindowDimensions, type GestureResponderEvent } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { ImagePickerAsset } from 'expo-image-picker';
import Button from '../../../components/Button';
import { useTranslation } from '../../../i18n/use-translation';
import { colors, fontSize, radius, spacing } from '../../../theme';
import type { ImageRegion } from './ocr';
import { fitPhoto, selectionFromDrag } from './photo-geometry';

type Props = {
  photo: ImagePickerAsset;
  processing: boolean;
  region: ImageRegion | null;
  onChange: (region: ImageRegion | null) => void;
  onReplace: () => void;
};

function PhotoFrame({ photo, region }: Pick<Props, 'photo' | 'region'>) {
  return <View style={StyleSheet.absoluteFill} pointerEvents="none">
    <Image source={{ uri: photo.uri }} style={StyleSheet.absoluteFill} resizeMode="contain" accessible={false} />
    {region && <View style={[styles.selection, {
      left: `${region.x * 100}%`, top: `${region.y * 100}%`,
      width: `${region.width * 100}%`, height: `${region.height * 100}%`,
    }]} />}
  </View>;
}

export default function PhotoPreview({ photo, processing, region, onChange, onReplace }: Props) {
  const t = useTranslation();
  const { height } = useWindowDimensions();
  const [previewWidth, setPreviewWidth] = useState(0);
  const [editing, setEditing] = useState(false);
  const previewSize = fitPhoto(photo, { width: previewWidth, height: Math.min(260, height * 0.3) });

  return <>
    <View style={styles.preview} onLayout={event => setPreviewWidth(event.nativeEvent.layout.width)}>
      <View style={[styles.thumbnail, previewSize]}>
        <PhotoFrame photo={photo} region={region} />
      </View>
    </View>
    <View style={styles.previewActions}>
      <Button disabled={processing} title={region ? t("Change area") : t("Select area")} variant="secondary"
        style={styles.previewAction} onPress={() => setEditing(true)} />
      <Button title={t("Choose another photo")} variant="text" style={styles.previewAction} onPress={onReplace} />
    </View>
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
  const drag = useRef<{ start: { x: number; y: number }; previous: ImageRegion | null } | null>(null);
  const imageSize = fitPhoto(photo, canvas);

  function point({ nativeEvent }: GestureResponderEvent) {
    return { x: nativeEvent.locationX, y: nativeEvent.locationY };
  }

  return <Modal animationType="slide" onRequestClose={onClose}>
    <SafeAreaView style={styles.editor}>
      <Text style={styles.caption}>{t("Drag diagonally across the words or column to recognize.")}</Text>
      <View style={styles.canvas} onLayout={event => setCanvas(event.nativeEvent.layout)}>
        {imageSize.width > 0 && <View style={imageSize}
          onStartShouldSetResponder={() => true}
          onResponderGrant={event => { drag.current = { start: point(event), previous: draft }; }}
          onResponderMove={event => {
            if (drag.current) setDraft(selectionFromDrag(drag.current.start, point(event), imageSize) ?? drag.current.previous);
          }}
          onResponderRelease={event => {
            if (drag.current) setDraft(selectionFromDrag(drag.current.start, point(event), imageSize) ?? drag.current.previous);
            drag.current = null;
          }}
          onResponderTerminate={() => {
            if (drag.current) setDraft(drag.current.previous);
            drag.current = null;
          }}>
          <PhotoFrame photo={photo} region={draft} />
        </View>}
      </View>
      <View style={styles.actions}>
        <Button title={t("Cancel")} variant="text" onPress={onClose} />
        <Button title={t("Full photo")} variant="text" disabled={!draft} onPress={() => setDraft(null)} />
        <Button title={t("Done")} onPress={() => onApply(draft)} />
      </View>
    </SafeAreaView>
  </Modal>;
}

const styles = StyleSheet.create({
  preview: { alignItems: 'center' },
  previewActions: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs },
  previewAction: { flexGrow: 1, flexBasis: 148 },
  thumbnail: { overflow: 'hidden', borderRadius: radius.input },
  selection: { position: 'absolute', borderColor: colors.primary, borderWidth: 2, backgroundColor: 'rgba(43,68,255,0.10)' },
  editor: { flex: 1, backgroundColor: colors.background, padding: spacing.md, gap: spacing.sm },
  caption: { color: colors.text, fontSize: fontSize.body },
  canvas: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  actions: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between' },
});
