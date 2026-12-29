import type { DraftSession } from '../drafts/session';
import { nextRowId } from '../drafts/draft';
import { useAi } from '../../ai/connection';
import type { Message } from '../../i18n/messages';
import { useTranslation } from '../../i18n/use-translation';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Alert, Keyboard, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { File } from 'expo-file-system';
import * as DocumentPicker from 'expo-document-picker';
import { Buffer } from 'buffer';
import type { VocabularyRepository } from '../vocabulary';
import { colors, spacing, radius, fontSize } from '../../theme';
import Button from '../../components/Button';
import { MAX_IMPORT_BYTES, parseImport, selectedImportRows, type ImportDelimiter, type ImportPreview } from './parse-import';
import TranslationConflict from './TranslationConflict';
import type { ImportRow, WordPair } from './import-row';
import GeneratedImport from './GeneratedImport';
import PhotoImport from './photo/PhotoImport';
import TranslationDraft from './photo/TranslationDraft';
import { appendWords, checkPhotoFragment, type DraftWord } from './photo/draft';
import { editDraftWord } from './photo/draft-translation';
import { koreanOCR, type TextObservation } from './photo/ocr';
import CandidateSheet from './photo/CandidateSheet';
import { preparePhotoReview, type PhotoReview } from './photo/candidates';

type Props = {
  session: DraftSession;
  generated?: boolean;
  targetLanguage: string;
  translationLanguage: string;
  deckId: string;
  deckName: string;
  onFinish: (message: string) => void;
  existingWords: WordPair[];
  repository: VocabularyRepository;
  onComplete: () => Promise<void>;
  onClose: () => void;
  onBusyChange: (busy: boolean) => void;
  onDraftChange: (hasDraft: boolean) => void;
};

const delimiters: { value: ImportDelimiter; label: Message }[] = [
  { value: ';', label: "Semicolon" },
  { value: ',', label: "Comma" },
  { value: '\t', label: "Tab" },
];

export default function ImportWords({ session, generated, targetLanguage, translationLanguage, deckId, deckName, existingWords, repository, onComplete, onClose, onBusyChange, onDraftChange, onFinish }: Props) {
  const t = useTranslation();
  const ai = useAi();
  const [localPhoto, setPhotoAvailable] = useState(false);
  const photoAvailable = localPhoto || (process.env.EXPO_OS === 'ios' && ai?.images);
  const [review, setReview] = useState<PhotoReview>();
  const [reviewOpen, setReviewOpen] = useState(false);
  const restored = session.initial?.source === 'photo' ? session.initial.rows : undefined;
  const [draft, setDraft] = useState<DraftWord[]>(restored ?? []);
  const nextDraftId = useRef(useMemo(() => nextRowId(restored ?? []), [restored]));
  useLayoutEffect(() => {
    if (!generated) session.change({ source: 'photo', rows: draft });
  }, [draft, generated, session]);
  const [addingPhoto, setAddingPhoto] = useState(false);
  const [photoMessage, setPhotoMessage] = useState('');
  const [source, setSource] = useState<'text' | 'photo' | 'generated'>(generated ? 'generated' : restored ? 'photo' : 'text');
  const fromPhoto = source === 'photo';
  useEffect(() => {
    if (process.env.EXPO_OS !== 'ios' || !koreanOCR || !['ko', 'kor'].includes(targetLanguage)) return;
    let active = true;
    koreanOCR.isSupported().then(supported => {
      if (active) setPhotoAvailable(supported);
    }).catch(() => { /* Keep file import available on unsupported builds. */ });
    return () => { active = false; };
  }, [targetLanguage]);
  const [text, setText] = useState('');
  const [delimiter, setDelimiter] = useState<ImportDelimiter>(';');
  const [preview, setPreview] = useState<ImportPreview | null>(null);
  const [page, setPage] = useState(0);
  const [confirmed, setConfirmed] = useState(() => new Set<number>());
  const selectedRows = useMemo(() => preview ? selectedImportRows(preview, confirmed) : [], [preview, confirmed]);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => { onBusyChange(busy); }, [busy, onBusyChange]);
  const hasDraft = text.length > 0 || !!review;
  useEffect(() => { onDraftChange(hasDraft); }, [hasDraft, onDraftChange]);
  const locked = useRef(false);

  const previousPair = useRef({ targetLanguage, translationLanguage });
  useLayoutEffect(() => {
    if (previousPair.current.targetLanguage === targetLanguage && previousPair.current.translationLanguage === translationLanguage) return;
    previousPair.current = { targetLanguage, translationLanguage };
    setDraft(current => current.some(row => row.translatedBy)
      ? current.map(row => row.translatedBy ? editDraftWord(row, { translation: '' }) : row)
      : current);
  }, [targetLanguage, translationLanguage]);

  function addPhotoFragment(text: string) {
    const issue = checkPhotoFragment(text, draft);
    if (issue) return issue;
    setAddingPhoto(true);
    setPhotoMessage('');
    const id = nextDraftId.current++;
    setDraft(current => checkPhotoFragment(text, current) ? current : appendWords(current, [text], id));
  }

  function reviewPhoto(lines: TextObservation[] | PhotoReview) {
    function open() {
      setReview(Array.isArray(lines) ? preparePhotoReview(lines) : lines);
      setReviewOpen(true);
    }
    if (!review) return open();
    Alert.alert(t("Replace the word list?"), t("This will discard your previous selection and edits."), [
      { text: t("Cancel"), style: 'cancel' },
      { text: t("Replace"), style: 'destructive', onPress: open },
    ]);
  }

  async function chooseFile() {
    if (locked.current) return;
    locked.current = true; setBusy(true);
    try {
      const result = await DocumentPicker.getDocumentAsync({ type: '*/*', copyToCacheDirectory: true });
      if (result.canceled) return;
      const asset = result.assets[0];
      if (!/\.(csv|txt|tsv)$/i.test(asset.name)) throw new Error(t("Choose a CSV, TXT or TSV file."));
      if (asset.size != null && asset.size > MAX_IMPORT_BYTES) throw new Error(t("File exceeds 5 MiB."));
      const file = new File(asset.uri);
      if (!file.exists || file.size == null) throw new Error(t("Couldn’t read the file."));
      if (file.size > MAX_IMPORT_BYTES) throw new Error(t("File exceeds 5 MiB."));
      const value = await file.text();
      if (value.includes('\uFFFD')) throw new Error(t("The file must use UTF-8 encoding."));
      setPreview(null);
      setText(value);
      setMessage(t("Loaded “{name}”. Check the delimiter.", { name: asset.name }));
    } catch (error) {
      console.error('Failed to read import file:', error);
      setMessage(error instanceof Error ? error.message : t("Couldn’t open the file."));
    } finally { locked.current = false; setBusy(false); }
  }

  function check() {
    if (locked.current) return;
    Keyboard.dismiss();
    try {
      const result = parseImport(text, delimiter, existingWords);
      setPage(0); setConfirmed(new Set());
      setPreview(result); setMessage('');
    } catch (error) {
      setPreview(null);
      setMessage(error instanceof Error ? error.message : t("Couldn’t parse the text."));
    }
  }

  async function save(rows: ImportRow[], duplicates: number, onSaved: () => void, onRefreshed?: (message: string) => void, remaining?: DraftWord[]) {
    if (locked.current || !rows.length) return;
    locked.current = true;
    Keyboard.dismiss();
    setBusy(true);
    const notify = fromPhoto ? setPhotoMessage : setMessage;
    notify('');
    try {
      const pair = { source: targetLanguage, target: translationLanguage };
      const result = remaining === undefined
        ? await repository.importBatch(deckId, rows, pair)
        : await session.commit({ source: generated ? 'generated' : 'photo', rows: remaining },
          rest => repository.importBatch(deckId, rows, pair, rest));
      onSaved();
      const summary = t("Added: {added}. Duplicates skipped: {skipped}.", {
        added: result.added, skipped: duplicates + result.skipped,
      });
      notify(summary);
      try {
        await onComplete();
        onRefreshed?.(summary);
      } catch {
        notify(t("Added: {added}. Couldn’t refresh the list. Reopen the deck.", { added: result.added }));
      }
    } catch {
      notify(t("Couldn’t save the import. No changes were applied."));
    } finally {
      locked.current = false;
      setBusy(false);
    }
  }

  function apply() {
    if (!preview || preview.errors.length) return;
    return save(selectedRows, preview.duplicateCount, () => {
      setPreview(null);
      setText('');
    }, !draft.length && !review ? onFinish : undefined);
  }

  if (source === 'generated') return <GeneratedImport session={session} key={JSON.stringify([targetLanguage, translationLanguage])}
    pair={{ source: targetLanguage, target: translationLanguage }} deckName={deckName} existingWords={existingWords}
    busy={busy} message={message} onDraftChange={onDraftChange} save={save} onFinish={onFinish} />;

  const scrollProps = {
    contentInsetAdjustmentBehavior: 'automatic', automaticallyAdjustKeyboardInsets: true,
    keyboardShouldPersistTaps: 'handled', keyboardDismissMode: 'interactive',
  } as const;

  const sources = photoAvailable && <View style={styles.sources}>
    {([false, true] as const).map(photo => <Pressable key={String(photo)} accessibilityRole="tab"
      accessibilityState={{ selected: photo === fromPhoto, disabled: busy }} disabled={busy}
      onPress={() => { Keyboard.dismiss(); setSource(photo ? 'photo' : 'text'); }}
      style={({ pressed }) => [styles.source, photo === fromPhoto && styles.activeSource, pressed && { opacity: 0.7 }]}>
      <Text style={styles.sourceLabel}>{photo ? t("From photo") : t("Text or file")}</Text>
    </Pressable>)}
  </View>;

  if (fromPhoto && draft.length > 0 && !addingPhoto) {
    return <TranslationDraft draft={draft} onBlur={session.checkpoint} existingWords={existingWords} deckName={deckName} sources={sources}
      pair={{ source: targetLanguage, target: translationLanguage }}
      busy={busy} message={photoMessage} onChange={words => {
        setDraft(words);
        setPhotoMessage('');
      }}
      onMore={photoAvailable ? () => { setPhotoMessage(''); setAddingPhoto(true); } : undefined}
      onSave={({ ready, remaining }) => save(ready, 0, () => setDraft(remaining),
        !remaining.length && !text && !review ? onFinish : undefined, remaining)} />;
  }

  if (fromPhoto) return <>
    <PhotoImport local={localPhoto} pair={{ source: targetLanguage, target: translationLanguage }} onExtract={reviewPhoto} deckName={deckName} onResult={reviewPhoto} onClose={onClose}
      draftCount={draft.length} onAddFragment={addPhotoFragment} onOpenDraft={() => setAddingPhoto(false)} topActions={<>
      {!draft.length && sources}
      {!!photoMessage && <Text style={styles.message} accessibilityLiveRegion="polite">{photoMessage}</Text>}
      {draft.length > 0 && <Button title={t("Back to translations")} variant="text"
        onPress={() => setAddingPhoto(false)} />}
      {review && <Button title={t("Review photo words")} variant="secondary" onPress={() => setReviewOpen(true)} />}
    </>} />
    {reviewOpen && review && <CandidateSheet pair={{ source: targetLanguage, target: translationLanguage }} review={review} existingWords={existingWords}
      draftWords={draft}
      onChange={rows => setReview({ ...review, rows })} onClose={() => setReviewOpen(false)}
      onConfirm={words => {
        const firstId = nextDraftId.current;
        nextDraftId.current += words.length;
        setDraft(current => current.concat(words.map((word, index) => ({
          id: firstId + index, text: word.text, translation: word.translation ?? '', selected: true,
          translatedBy: word.translation ? 'extraction' : undefined,
        }))));
        setPhotoMessage('');
        setAddingPhoto(false);
        setReviewOpen(false);
        setReview(undefined);
      }} />}
  </>;

  return <ScrollView {...scrollProps} contentContainerStyle={styles.container}>
    {sources}
    <Text style={styles.hint}>{t("Start with data in the first row. Enter a word and translation, then optionally a reading and note. Maximum 5,000 entries and 5 MiB. Use UTF-8 encoding.")}</Text>
    <Text style={styles.example}>{['食べる', t("to eat"), 'たべる', t("used for eating food")].join(delimiter)}{'\n'}{['猫', t("cat"), 'ねこ'].join(delimiter)}</Text>
    <Button title={t("Choose CSV, TXT or TSV")} variant="secondary" onPress={chooseFile} disabled={busy} style={styles.buttonSpacing} />
    <Text style={styles.label}>{t("Delimiter")}</Text>
    <View style={styles.delimiters}>{delimiters.map((item) => <Pressable style={({ pressed }) => ({ opacity: busy ? 0.45 : pressed ? 0.7 : 1 })} key={item.value} disabled={busy} accessibilityRole="button"
      accessibilityState={{ selected: delimiter === item.value }} onPress={() => { setDelimiter(item.value); setPreview(null); setMessage(''); }}>
      <View style={[styles.choice, delimiter === item.value && styles.selected]}><Text style={delimiter === item.value ? styles.selectedLabel : styles.choiceLabel}>{t(item.label)}</Text></View>
    </Pressable>)}</View>
    <Text style={styles.label}>{t("Text to import")}</Text><TextInput accessibilityLabel={t("Text to import")} style={styles.input} multiline textAlignVertical="top" placeholder={t("Paste text here")} placeholderTextColor={colors.muted} value={text} editable={!busy}
      onChangeText={(value) => {
        setPreview(null);
        if (Buffer.byteLength(value, 'utf8') > MAX_IMPORT_BYTES) { setMessage(t("Text exceeds 5 MiB.")); return; }
        setText(value); setMessage('');
      }} />
    {!preview && <Button title={t("Check entries")} onPress={check} disabled={busy || !text.trim()} style={styles.buttonSpacing} />}
    {message ? <Text style={styles.message} accessibilityLiveRegion="polite">{message}</Text> : null}
    {preview && <View>
      <Text style={styles.label} accessibilityRole="header">{t("Entries checked: {value}", { value: preview.totalRows })}</Text>
      <Text>{t("To add: {added} · Duplicates: {duplicates} · Errors: {errors}", { added: selectedRows.length, duplicates: preview.duplicateCount, errors: preview.errors.length })}</Text>
      {preview.conflicts.length > 0 && <>
        <Text style={styles.label}>{t('Different translations ({count})', { count: preview.conflicts.length })}</Text>
        {preview.conflicts.slice(page * 5, page * 5 + 5).map(({ row, previous }) =>
          <TranslationConflict key={row.line} row={row} previous={previous} disabled={busy}
            selected={confirmed.has(row.line)} onToggle={() => setConfirmed(current => {
              const next = new Set(current);
              if (!next.delete(row.line)) next.add(row.line);
              return next;
            })} />)}
        {preview.conflicts.length > 5 && <View style={styles.delimiters}>
          <Button variant="text" title={t('Back')} disabled={!page} onPress={() => setPage(page - 1)} />
          <Text style={styles.hint}>{page + 1} / {Math.ceil(preview.conflicts.length / 5)}</Text>
          <Button variant="text" title={t('Next')} disabled={(page + 1) * 5 >= preview.conflicts.length} onPress={() => setPage(page + 1)} />
        </View>}
      </>}
      {!!preview.duplicateCount && <Text style={styles.hint}>{t('Identical word and translation pairs are skipped.')}</Text>}
      {preview.duplicates.slice(0, 5).map((duplicate) => <Text key={`duplicate-${duplicate.line}`} style={styles.hint}>{t("Duplicate, row {value}", { value: duplicate.line })}: {duplicate.text}</Text>)}
      {preview.duplicates.length > 5 && <Text style={styles.hint}>{t("Duplicates shown: 5 of {count}.", { count: preview.duplicates.length })}</Text>}
      {preview.errors.slice(0, 20).map((error, index) => <Text key={`${error.line}-${index}`} style={styles.error}>{t("Row {value}", { value: error.line })}: {error.message}</Text>)}
      {preview.errors.length > 20 && <Text style={styles.error}>{t("Errors shown: 20 of {count}.", { count: preview.errors.length })}</Text>}
      {preview.rows.slice(0, 5).map((row) => <Text key={row.line} style={styles.example}>{t("Row {value}", { value: row.line })}: {row.text} — {row.translation}{row.reading ? ` (${row.reading})` : ''}</Text>)}
      {preview.rows.length > 5 && <Text style={styles.hint}>{t("Entries shown: 5 of {count}.", { count: preview.rows.length })}</Text>}
      {preview.errors.length > 0 && <Text style={styles.error}>{t("Fix all errors and check the text again.")}</Text>}
      {preview.errors.length === 0 && selectedRows.length > 0 && <Button title={busy ? t("Adding…") : t("Add to deck")} onPress={apply} busy={busy} style={styles.buttonSpacing} />}
    </View>}
    <Button title={t("Close import")} variant="text" onPress={onClose} disabled={busy} />
  </ScrollView>;
}
const styles = StyleSheet.create({
  sources: { flexDirection: 'row', backgroundColor: colors.progressTrack, borderRadius: radius.input, padding: spacing.xxs, marginBottom: spacing.xxs },
  source: { flex: 1, minHeight: 44, padding: spacing.xs, justifyContent: 'center', borderRadius: radius.input - spacing.xxs },
  activeSource: { backgroundColor: colors.surface },
  sourceLabel: { textAlign: 'center', fontSize: fontSize.body, fontWeight: '600', color: colors.text },
  container: { width: '100%', maxWidth: 640, alignSelf: 'center', padding: spacing.screen },
  label: { color: colors.text, fontSize: fontSize.body, fontWeight: '700', marginTop: spacing.md, marginBottom: spacing.xs }, hint: { color: colors.muted, marginVertical: 8, lineHeight: 21 },
  example: { marginVertical: 4, color: colors.muted },
  input: { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, borderRadius: radius.input, padding: spacing.sm, color: colors.text, minHeight: 140, marginBottom: spacing.xxs, fontSize: fontSize.body },
  delimiters: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 }, choice: { minHeight: 44, justifyContent: 'center', paddingVertical: spacing.xs, paddingHorizontal: spacing.sm, backgroundColor: colors.surface, borderRadius: radius.input, borderWidth: 1, borderColor: colors.border },
  choiceLabel: { color: colors.muted },
  selectedLabel: { color: colors.primaryDark, fontWeight: '700' },
  selected: { backgroundColor: colors.primarySoft },
  buttonSpacing: { marginVertical: spacing.sm }, message: { color: colors.muted, marginVertical: 10 }, error: { color: colors.danger, marginVertical: 4 },
});
