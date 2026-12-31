import { useState } from 'react';
import { Alert, Image, StyleSheet, Text, View } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import Button from '../components/Button';
import { useTranslation } from '../i18n/use-translation';
import { colors, radius, spacing } from '../theme';
import type { CardImage } from '../vocabulary/card-materials';
import { releasePickerFile } from './picker-file';
import { imageUri, stageImage } from './media-store';

type Props = {
  image: CardImage | null;
  disabled: boolean;
  onChange: (image: CardImage | null) => void;
};

export default function WordImage({ image, disabled, onChange }: Props) {
  const t = useTranslation();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function choose() {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 1 });
      if (!result.canceled) {
        const asset = result.assets[0];
        try {
          onChange(stageImage(asset.uri, asset.mimeType));
        } finally {
          releasePickerFile(asset.uri);
        }
      }
    } catch { setError(t("Couldn’t save the image.")); }
    finally { setBusy(false); }
  }
  function remove() {
    Alert.alert(t("Delete image?"), '', [
      { text: t("Cancel"), style: 'cancel' },
      { text: t("Delete"), style: 'destructive', onPress: () => { setError(''); onChange(null); } },
    ]);
  }
  return <View style={styles.container}>
    {image && <Image source={{ uri: imageUri(image.name) }} style={styles.image} resizeMode="contain"
      onError={() => setError(t("Couldn’t load the image."))} />}
    <View style={styles.actions}>
      <Button variant="text" title={image ? t("Replace image") : t("Add image")} disabled={disabled || busy} onPress={choose} />
      {image && <Button variant="destructive" title={t("Delete image")} disabled={disabled || busy} onPress={remove} />}
    </View>
    {!!error && <Text accessibilityRole="alert" style={styles.error}>{error}</Text>}
  </View>;
}

const styles = StyleSheet.create({
  container: { gap: spacing.xs },
  image: { width: '100%', height: 160, borderRadius: radius.input },
  actions: { flexDirection: 'row', flexWrap: 'wrap' },
  error: { color: colors.danger },
});
