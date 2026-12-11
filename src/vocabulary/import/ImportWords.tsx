import { useEffect, useRef, useState } from 'react';
import { Keyboard, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { File } from 'expo-file-system';
import * as DocumentPicker from 'expo-document-picker';
import { Buffer } from 'buffer';
import type { VocabularyRepository } from '../vocabulary';
import { colors, spacing, radius, fontSize } from '../../theme';
import Button from '../../components/Button';
import { MAX_IMPORT_BYTES, parseImport, type ImportDelimiter, type ImportPreview } from './parse-import';

type Props = {
  deckId: string;
  existingWords: string[];
  repository: VocabularyRepository;
  onComplete: () => Promise<void>;
  onClose: () => void;
  onBusyChange: (busy: boolean) => void;
  onDraftChange: (hasDraft: boolean) => void;
};

const delimiters: { value: ImportDelimiter; label: string }[] = [
  { value: ';', label: 'Точка с запятой' },
  { value: ',', label: 'Запятая' },
  { value: '\t', label: 'Табуляция' },
];

export default function ImportWords({ deckId, existingWords, repository, onComplete, onClose, onBusyChange, onDraftChange }: Props) {
  const [text, setText] = useState('');
  const [delimiter, setDelimiter] = useState<ImportDelimiter>(';');
  const [preview, setPreview] = useState<ImportPreview | null>(null);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => { onBusyChange(busy); }, [busy, onBusyChange]);
  useEffect(() => { onDraftChange(text.length > 0); }, [text.length, onDraftChange]);
  const [completed, setCompleted] = useState(false);
  const locked = useRef(false);

  async function chooseFile() {
    if (locked.current) return;
    locked.current = true; setBusy(true);
    try {
      const result = await DocumentPicker.getDocumentAsync({ type: '*/*', copyToCacheDirectory: true });
      if (result.canceled) return;
      const asset = result.assets[0];
      if (!/\.(csv|txt|tsv)$/i.test(asset.name)) throw new Error('Выберите файл CSV, TXT или TSV.');
      if (asset.size != null && asset.size > MAX_IMPORT_BYTES) throw new Error('Файл больше 5 МиБ.');
      const file = new File(asset.uri);
      if (!file.exists || file.size == null) throw new Error('Не удалось прочитать файл.');
      if (file.size > MAX_IMPORT_BYTES) throw new Error('Файл больше 5 МиБ.');
      const value = await file.text();
      if (value.includes('\uFFFD')) throw new Error('Файл должен быть в кодировке UTF-8.');
      setPreview(null);
      setText(value);
      setCompleted(false);
      setMessage(`Файл «${asset.name}» загружен. Проверьте разделитель.`);
    } catch (error) {
      console.error('Failed to read import file:', error);
      setMessage(error instanceof Error ? error.message : 'Не удалось открыть файл.');
    } finally { locked.current = false; setBusy(false); }
  }

  function check() {
    if (locked.current) return;
    Keyboard.dismiss();
    try {
      const result = parseImport(text, delimiter, existingWords);
      setPreview(result); setMessage('');
    } catch (error) {
      setPreview(null);
      setMessage(error instanceof Error ? error.message : 'Не удалось разобрать текст.');
    }
  }

  async function apply() {
    if (locked.current || !preview || preview.errors.length > 0 || preview.rows.length === 0) return;
    locked.current = true; setBusy(true); setMessage('Добавляем слова…');
    try {
      const result = await repository.importBatch(deckId, preview.rows);
      setPreview(null); setText(''); setCompleted(true);
      setMessage(`Добавлено: ${result.added}. Пропущено дубликатов: ${preview.duplicateCount + result.skipped}.`);
      try { await onComplete(); }
      catch (error) { console.error('Failed to refresh vocabulary:', error); setMessage(`Добавлено: ${result.added}. Не удалось обновить список — откройте колоду заново.`); }
    } catch (error) {
      console.error('Failed to import words:', error);
      setMessage('Не удалось сохранить импорт. Изменения не применены.');
    } finally { locked.current = false; setBusy(false); }
  }

  if (completed) return <View style={styles.container}>
    <Text style={styles.label} accessibilityRole="header">Импорт завершён</Text>
    <Text style={styles.message} accessibilityLiveRegion="polite">{message}</Text>
    <Button title="Готово" onPress={onClose} disabled={busy} />
  </View>;

  return <View style={styles.container}>
    <Text style={styles.hint}>Первая строка сразу содержит данные. Укажите слово и перевод, затем при необходимости чтение и комментарий. Лимит: 5000 записей и 5 МиБ, кодировка UTF-8.</Text>
    <Text style={styles.example}>{['食べる', 'есть', 'たべる', 'о приёме пищи'].join(delimiter)}{'\n'}{['猫', 'кошка', 'ねこ'].join(delimiter)}</Text>
    <Button title="Выбрать CSV, TXT или TSV" variant="secondary" onPress={chooseFile} disabled={busy} style={styles.buttonSpacing} />
    <Text style={styles.label}>Разделитель</Text>
    <View style={styles.delimiters}>{delimiters.map((item) => <Pressable style={({ pressed }) => ({ opacity: busy ? 0.45 : pressed ? 0.7 : 1 })} key={item.value} disabled={busy} accessibilityRole="button"
      accessibilityState={{ selected: delimiter === item.value }} onPress={() => { setDelimiter(item.value); setPreview(null); setMessage(''); }}>
      <Text style={[styles.choice, delimiter === item.value && styles.selected]}>{item.label}</Text>
    </Pressable>)}</View>
    <Text style={styles.label}>Текст для импорта</Text><TextInput accessibilityLabel="Текст для импорта" style={styles.input} multiline textAlignVertical="top" placeholder="Вставьте текст здесь" placeholderTextColor={colors.muted} value={text} editable={!busy}
      onChangeText={(value) => {
        setPreview(null); setCompleted(false);
        if (Buffer.byteLength(value, 'utf8') > MAX_IMPORT_BYTES) { setMessage('Текст больше 5 МиБ.'); return; }
        setText(value); setMessage('');
      }} />
    {!preview && <Button title="Проверить записи" onPress={check} disabled={busy || !text.trim()} style={styles.buttonSpacing} />}
    {message ? <Text style={styles.message} accessibilityLiveRegion="polite">{message}</Text> : null}
    {preview && <View>
      <Text style={styles.label} accessibilityRole="header">Проверено записей: {preview.totalRows}</Text>
      <Text>К добавлению: {preview.rows.length} · Дубликаты: {preview.duplicateCount} · Ошибки: {preview.errors.length}</Text>
      <Text style={styles.hint}>Дубликаты по написанию в этой колоде и в тексте пропускаются.</Text>
      {preview.duplicates.slice(0, 5).map((duplicate) => <Text key={`duplicate-${duplicate.line}`} style={styles.hint}>Дубликат, строка {duplicate.line}: {duplicate.text}</Text>)}
      {preview.duplicates.length > 5 && <Text style={styles.hint}>Показаны первые 5 из {preview.duplicates.length} дубликатов.</Text>}
      {preview.errors.slice(0, 20).map((error, index) => <Text key={`${error.line}-${index}`} style={styles.error}>Строка {error.line}: {error.message}</Text>)}
      {preview.errors.length > 20 && <Text style={styles.error}>Показаны первые 20 ошибок из {preview.errors.length}.</Text>}
      {preview.rows.slice(0, 5).map((row) => <Text key={row.line} style={styles.example}>Строка {row.line}: {row.text} — {row.translation}{row.reading ? ` (${row.reading})` : ''}</Text>)}
      {preview.rows.length > 5 && <Text style={styles.hint}>Показаны первые 5 из {preview.rows.length} записей.</Text>}
      {preview.errors.length > 0 && <Text style={styles.error}>Исправьте все ошибки и проверьте текст ещё раз.</Text>}
      {preview.errors.length === 0 && preview.rows.length > 0 && <Button title={busy ? 'Добавляем…' : 'Добавить в колоду'} onPress={apply} busy={busy} style={styles.buttonSpacing} />}
    </View>}
    <Button title="Закрыть импорт" variant="text" onPress={onClose} disabled={busy} />
  </View>;
}
const styles = StyleSheet.create({
  container: { width: '100%', maxWidth: 640, alignSelf: 'center', padding: spacing.screen },
  label: { color: colors.text, fontSize: 16, fontWeight: '700', marginVertical: 10 }, hint: { color: colors.muted, marginVertical: 8, lineHeight: 21 },
  example: { marginVertical: 4, color: colors.muted },
  input: { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, borderRadius: radius.button, padding: 14, minHeight: 140, marginVertical: 12, fontSize: fontSize.body },
  delimiters: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 }, choice: { minHeight: 44, paddingVertical: 12, paddingHorizontal: 12, color: colors.muted, backgroundColor: colors.surface, borderRadius: 12 },
  selected: { fontWeight: '700', color: colors.primaryDark, backgroundColor: colors.softBlue },
  buttonSpacing: { marginVertical: spacing.sm }, message: { color: colors.muted, marginVertical: 10 }, error: { color: colors.danger, marginVertical: 4 },
});
