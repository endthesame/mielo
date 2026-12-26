import { useRef, useState } from 'react';
import { Image, Modal, StyleSheet, Text, View, type GestureResponderEvent } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { ImagePickerAsset } from 'expo-image-picker';
import Button from '../../../components/Button';
import { useTranslation } from '../../../i18n/use-translation';
import { colors, fontSize, spacing } from '../../../theme';
import type { ImageRegion } from './ocr';

type Props = {
  photo: ImagePickerAsset;
  processing: boolean;
  region: ImageRegion | null;
  onChange: (region: ImageRegion | null) => void;
};

function Frame({ region }: { region: ImageRegion }) {
  return <View pointerEvents="none" style={[styles.frame, {
    left: `${region.x * 100}%`, top: `${region.y * 100}%`,
    width: `${region.width * 100}%`, height: `${region.height * 100}%`,
  }]} />;
}

export default function PhotoPreview({ photo, processing, region, onChange }: Props) {
  const t = useTranslation();
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(region);
  const [size, setSize] = useState({ width: 0, height: 0 });
  const start = useRef({ x: 0, y: 0 });
  const ratio = photo.width / photo.height;
  const width = Math.min(size.width, size.height * ratio);
  const height = width / ratio;

  function point({ nativeEvent }: GestureResponderEvent) {
    return {
      x: Math.max(0, Math.min(1, nativeEvent.locationX / width)),
      y: Math.max(0, Math.min(1, nativeEvent.locationY / height)),
    };
  }

  function draw(event: GestureResponderEvent) {
    const end = point(event);
    const x = Math.min(start.current.x, end.x);
    const y = Math.min(start.current.y, end.y);
    const w = Math.abs(start.current.x - end.x);
    const h = Math.abs(start.current.y - end.y);
    if (w * width >= 12 && h * height >= 12) setDraft({ x, y, width: w, height: h });
  }

  return <>
    <View style={{ width: '100%', maxWidth: 320 * ratio, aspectRatio: ratio, alignSelf: 'center' }}>
      <Image source={{ uri: photo.uri }} style={StyleSheet.absoluteFill} resizeMode="contain" />
      {region && <Frame region={region} />}
    </View>
    <Button disabled={processing} title={region ? t("Change area") : t("Select area")} variant="secondary"
      onPress={() => { setDraft(region); setEditing(true); }} />
    {editing && <Modal animationType="slide" onRequestClose={() => setEditing(false)}>
      <SafeAreaView style={styles.editor}>
        <Text style={styles.caption}>{t("Drag diagonally across the words or column to recognize.")}</Text>
        <View style={styles.canvas} onLayout={({ nativeEvent }) => setSize(nativeEvent.layout)}>
          {width > 0 && <View style={{ width, height }} onStartShouldSetResponder={() => true}
            onResponderGrant={event => { start.current = point(event); }}
            onResponderMove={draw} onResponderRelease={draw}>
            <Image pointerEvents="none" source={{ uri: photo.uri }} style={StyleSheet.absoluteFill} resizeMode="contain" />
            {draft && <Frame region={draft} />}
          </View>}
        </View>
        <View style={styles.actions}>
          <Button title={t("Cancel")} variant="text" onPress={() => setEditing(false)} />
          <Button title={t("Full photo")} variant="text" onPress={() => setDraft(null)} />
          <Button title={t("Done")} onPress={() => { onChange(draft); setEditing(false); }} />
        </View>
      </SafeAreaView>
    </Modal>}
  </>;
}

const styles = StyleSheet.create({
  frame: { position: 'absolute', borderColor: colors.primary, borderWidth: 3, backgroundColor: 'rgba(43,68,255,0.10)' },
  editor: { flex: 1, backgroundColor: colors.background, padding: spacing.md, gap: spacing.sm },
  caption: { color: colors.text, fontSize: fontSize.body },
  canvas: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  actions: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between' },
});
