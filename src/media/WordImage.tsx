import { useTranslation } from '../i18n/use-translation';
import { colors } from '../theme';
import { useEffect, useState } from 'react';
import { Alert, Image, Pressable, StyleSheet, Text, View } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { getImage, removeImage, replaceImage } from './media-store';

export default function WordImage({ wordId, revision, onChanged }: { wordId: string; revision: number; onChanged: () => void }) {
  const t = useTranslation();
  const [uri, setUri] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    let active = true;
    getImage(wordId).then((result) => { if (active) setUri(result); }).catch((err) => { console.error(err); if (active) setError(t("Couldn’t load the image.")); });
    return () => { active = false; };
  }, [wordId, revision]);
  async function choose() {
    if (busy) return;
    setBusy(true); setError('');
    try {
      const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 1 });
      if (!result.canceled) { setUri(await replaceImage(wordId, result.assets[0].uri, result.assets[0].mimeType)); onChanged(); }
    } catch (err) { console.error(err); setError(t("Couldn’t save the image.")); }
    finally { setBusy(false); }
  }
  function confirmRemove() {
    Alert.alert(t("Delete image?"), '', [{ text: t("Cancel"), style: 'cancel' }, { text: t("Delete"), style: 'destructive', onPress: async () => {
      setBusy(true);
      try { await removeImage(wordId); setUri(null); setError(''); onChanged(); }
      catch (err) { console.error(err); setError(t("Couldn’t delete the image.")); }
      finally { setBusy(false); }
    } }]);
  }
  return <View style={styles.container}>
    {uri && <Image source={{ uri }} style={styles.image} resizeMode="contain" />}
    <Pressable style={({ pressed }) => ({ opacity: busy ? 0.45 : pressed ? 0.7 : 1, minHeight: 44, justifyContent: 'center' })} accessibilityRole="button" disabled={busy} onPress={choose}><Text style={styles.link}>{uri ? t("Replace image") : t("Add image")}</Text></Pressable>
    {uri && <Pressable style={({ pressed }) => ({ opacity: busy ? 0.45 : pressed ? 0.7 : 1, minHeight: 44, justifyContent: 'center' })} accessibilityRole="button" disabled={busy} onPress={confirmRemove}><Text style={styles.link}>{t("Delete image")}</Text></Pressable>}
    {error ? <Text style={styles.error}>{error}</Text> : null}
  </View>;
}
const styles = StyleSheet.create({ container: { marginVertical: 8 }, image: { width: 160, height: 120 }, link: { color: colors.primaryDark, paddingVertical: 8 }, error: { color: colors.danger } });
