import { useEffect, useState } from 'react';
import { Image, Text, TextInput, View } from 'react-native';
import type { File } from 'expo-file-system';
import { request } from '../../../ai/client';
import { Customize, SelectionPicker, Send, Toggle, ui, useOperation } from '../../../ai/controls';
import { extractionTask, readExtraction } from '../../../ai/extract';
import Button from '../../../components/Button';
import { useTranslation } from '../../../i18n/use-translation';
import type { TranslationPair } from '../../../translation/engine';
import { prepareImage } from './ai-image';
import type { PhotoReview } from './candidates';
import type { ImageRegion } from './ocr';

type Props = {
  pair: TranslationPair; text?: string; photo?: { uri: string; region: ImageRegion | null };
  onResult: (value: PhotoReview) => void; close: () => void;
};

export default function ExtractCards({ pair, text, photo, close, onResult }: Props) {
  const t = useTranslation();
  const operation = useOperation(JSON.stringify([pair, photo]));
  const [file, setFile] = useState<File>();
  const [failed, setFailed] = useState(false);
  const [source, setSource] = useState(text ?? '');
  const [hint, setHint] = useState('');
  const [selection, setSelection] = useState('both');
  const [translate, setTranslate] = useState(true);
  useEffect(() => {
    if (!photo) return;
    let active = true;
    const prepared = prepareImage(photo.uri, photo.region);
    void prepared.then(value => { if (active) setFile(value); }).catch(() => { if (active) setFailed(true); });
    return () => {
      active = false;
      void prepared.then(value => value.delete()).catch(() => {});
    };
  }, [photo]);

  function start() {
    void operation.run(async (profile, signal) => {
      const lines = photo ? [] : source.split(/\r?\n/).map(line => line.trim()).filter(Boolean);
      const image = photo ? await file?.base64() : undefined;
      if (signal.aborted || (photo && !image)) return;
      const task = extractionTask(pair, lines, image, selection, translate, hint);
      const output = await request(profile, task, signal);
      if (signal.aborted) return;
      const result = readExtraction(output, lines, translate);
      onResult({ ...result, source, ambiguous: false });
    });
  }

  return <View style={ui.group}>
    <Text style={ui.title}>{photo ? t(photo.region ? 'Selected area' : 'Whole photo') : t('Extract from text')}</Text>
    <Text style={ui.note}>{pair.source} → {pair.target} · {t(photo ? 'The image below will be sent for analysis.' : 'Only the text below will be sent.')}</Text>
    {photo ? file ? <Image source={{ uri: file.uri }} style={{ width: '100%', height: 240 }} resizeMode="contain" /> :
      <Text style={failed ? ui.error : ui.note}>{t(failed ? 'Choose a smaller area. The image could not be prepared.' : 'Preparing image…')}</Text> :
      <TextInput value={source} onChangeText={setSource} accessibilityLabel={t('Source text')} multiline editable={!operation.busy}
        style={[ui.input, { maxHeight: 210 }]} />}
    {source.length > 6000 && <Text style={ui.error}>{t('Select less text and try again.')}</Text>}
    {!operation.busy && <>
      <SelectionPicker value={selection} change={setSelection} />
      <Toggle label={t('Include translations')} value={translate} onChange={setTranslate} />
      <Customize hint={hint} onChange={setHint} />
    </>}
    <Send operation={operation} count={1} disabled={photo ? !file : !source.trim() || source.length > 6000} onSend={start} />
    {!operation.busy && <Button title={t('Back')} variant="text" onPress={close} />}
  </View>;
}
