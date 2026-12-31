import SelectField from '../components/SelectField';
import { useLocales } from 'expo-localization';
import { useEffect, useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, TextInput, useWindowDimensions, View } from 'react-native';
import { deckPaper, papers, type DeckColor } from './deck-palette';
import { AppIcon } from '@/components/AppIcon';
import { EditorSheet } from '../components/Sheet';
import Button from '../components/Button';
import type { Folder } from '../folders/folder';
import { useTranslation } from '../i18n/use-translation';
import { normalizeLanguageCode } from '../languages/languages';
import { colors, fontSize, radius, spacing } from '../theme';
import type { Deck, NewDeck } from './deck';
import LanguagePicker from '../languages/LanguagePicker';
import { canonicalLanguageTag, resolveTranslationLanguage } from '../languages/translation-preference';
import { readTranslationLanguagePreference } from '../settings/settings-repository';

export type LibraryFormState =
  | { kind: 'deck'; deck?: Deck }
  | { kind: 'folder'; folder?: Folder };

export default function LibraryForm({ form, folders, defaultFolder, deckHasWords, busy, error, onSaveDeck, onSaveFolder, onClose }: {
  form: LibraryFormState; folders: Folder[]; defaultFolder: string | null; busy: boolean; error: string | null;
  deckHasWords: boolean;
  onSaveDeck: (input: NewDeck, id?: string) => Promise<void>;
  onSaveFolder: (name: string, id?: string) => Promise<void>;
  onClose: () => void;
}) {
  const t = useTranslation();
  const { width } = useWindowDimensions();
  const deviceTag = useLocales()[0]?.languageTag;
  const deck = form.kind === 'deck' ? form.deck : undefined;
  const folder = form.kind === 'folder' ? form.folder : undefined;
  const [name, setName] = useState(deck?.name ?? folder?.name ?? '');
  const [initialColor] = useState<DeckColor>(() => deck
    ? deckPaper(deck.id, deck.color).id
    : papers[Math.floor(Math.random() * papers.length)].id);
  const [color, setColor] = useState(initialColor);
  const [language, setLanguage] = useState(deck?.targetLanguage ?? 'ko');
  const [customLanguage, setCustomLanguage] = useState('');
  const [folderId, setFolderId] = useState((deck ? deck.folderId : defaultFolder) ?? '');
  const [validation, setValidation] = useState<string | null>(null);
  const [pickedTranslation, setPickedTranslation] = useState<string>();
  const [translationPreference, setTranslationPreference] = useState<string>();
  const isFolder = form.kind === 'folder';
  const label = isFolder ? t("Folder name") : t("Deck name");
  const defaultTranslation = deck?.translationLanguage
    ?? (translationPreference && resolveTranslationLanguage(translationPreference, deviceTag));
  const translationLanguage = pickedTranslation ?? defaultTranslation;
  const learningLanguage = language === 'other' ? normalizeLanguageCode(customLanguage) : language;
  const translationBase = translationLanguage && canonicalLanguageTag(translationLanguage)?.split('-')[0];
  const sameLanguage = !!translationBase && !!learningLanguage
    && translationBase === canonicalLanguageTag(learningLanguage)?.split('-')[0];

  useEffect(() => {
    if (isFolder || deck) return;
    let active = true;
    readTranslationLanguagePreference().then(value => {
      if (active) setTranslationPreference(value);
    }).catch(() => { if (active) setTranslationPreference(''); });
    return () => { active = false; };
  }, [deck, isFolder]);

  function submit() {
    const trimmed = name.trim();
    if (!trimmed) return setValidation(isFolder ? t("Enter a folder name.") : t("Enter a deck name."));
    if (isFolder) {
      setValidation(null);
      void onSaveFolder(trimmed, folder?.id);
      return;
    }
    const targetLanguage = learningLanguage;
    if (!targetLanguage) return setValidation(t("Enter a two- or three-letter language code."));
    if (!translationLanguage) return setValidation(t('Choose a translation language.'));
    setValidation(null);
    const save = () => { void onSaveDeck({ name: trimmed, color, folderId: folderId || null, targetLanguage, translationLanguage }, deck?.id); };
    if (deck && deckHasWords && deck.translationLanguage !== translationLanguage) {
      Alert.alert(t('Change the translation language?'), t('New translations will use this language. Check the cards you already added.'), [
        { text: t('Cancel'), style: 'cancel' },
        { text: t('Save changes'), onPress: save },
      ]);
    } else save();
  }

  const dirty = name !== (deck?.name ?? folder?.name ?? '') || color !== initialColor ||
    language !== (deck?.targetLanguage ?? 'ko') || (language === 'other' && customLanguage !== '') ||
    folderId !== ((deck ? deck.folderId : defaultFolder) ?? '') ||
    (pickedTranslation !== undefined && pickedTranslation !== defaultTranslation);
  const title = isFolder ? folder ? t("Rename folder") : t("New folder") : deck ? t("Edit deck") : t("New deck");
  return <EditorSheet title={title} busy={busy} dirty={dirty} onClose={onClose}>
    <View style={styles.form}>
      <Text style={styles.firstLabel}>{label}</Text>
      <TextInput accessibilityLabel={label} style={styles.input} value={name} onChangeText={setName}
        editable={!busy} returnKeyType={isFolder ? 'done' : 'default'} onSubmitEditing={isFolder ? submit : undefined} />
      {!isFolder && <>
        <Text style={styles.label}>{t("Deck color")}</Text>
        <View style={styles.palette}>
          {papers.map(item => <Pressable key={item.id} accessibilityRole="radio" accessibilityLabel={t(item.name)}
            accessibilityState={{ checked: color === item.id, disabled: busy }} disabled={busy}
            onPress={() => setColor(item.id)} style={({ pressed }) => [styles.choice, width < 382 && styles.compactChoice, pressed && { opacity: 0.6 }]}>
            <View style={[styles.swatch, { backgroundColor: item.paper, borderColor: item.ink + '55' },
              color === item.id && { borderColor: item.ink, borderWidth: 2 }]}>
              {color === item.id && <AppIcon name="checkmark" size={16} color={item.ink} />}
            </View>
          </Pressable>)}
        </View>
      </>}
      {!isFolder && !deck && <>
        <Text style={styles.label}>{t("Language to learn")}</Text>
        <LanguagePicker learning value={language} onChange={setLanguage} disabled={busy} />
        {language === 'other' && <>
          <Text style={styles.label}>{t("Language code")}</Text>
          <Text style={styles.hint}>{t("Enter a two-letter language code, like ko for Korean. If there isn’t one, use the three-letter code.")}</Text>
          <TextInput accessibilityLabel={t("Language code")} style={styles.input} value={customLanguage} onChangeText={setCustomLanguage}
            autoCapitalize="none" autoCorrect={false} placeholder={t("For example, sco")} maxLength={3} editable={!busy} />
        </>}
      </>}
      {!isFolder && <>
        <Text style={styles.label}>{t('Translation language')}</Text>
        <LanguagePicker value={translationLanguage ?? ''} disabled={busy}
          onChange={value => { setPickedTranslation(value); setValidation(null); }} />
        {sameLanguage && <Text style={styles.hint}>{t('Automatic translation requires two different languages.')}</Text>}
      </>}
      {!isFolder && folders.length > 0 && <>
        <Text style={styles.label}>{t("Folder")}</Text>
        <SelectField label={t("Folder")} value={folderId} onChange={setFolderId} disabled={busy}
          options={[{ value: '', label: t("No folder") }, ...folders.map(item => ({ value: item.id, label: item.name }))]} />
      </>}
      {(validation || error) && <Text accessibilityRole="alert" style={styles.error}>{validation ?? error}</Text>}
      <Button title={busy ? t("Saving…") : isFolder ? folder ? t("Save name") : t("Create folder") : deck ? t("Save changes") : t("Create deck")}
        onPress={submit} busy={busy} style={styles.submit} />
    </View>
  </EditorSheet>;
}

const styles = StyleSheet.create({
  palette: { flexDirection: 'row', flexWrap: 'wrap', marginHorizontal: -5 },
  choice: { width: '12.5%', minWidth: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  compactChoice: { width: '25%' },
  swatch: { width: 34, height: 34, borderRadius: radius.round, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  submit: { marginTop: spacing.md },
  form: { gap: spacing.xs },
  firstLabel: { color: colors.muted, fontSize: fontSize.caption, fontWeight: '600' },
  label: { color: colors.muted, fontSize: fontSize.caption, fontWeight: '600', marginTop: spacing.xs },
  input: { minHeight: 48, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, borderRadius: radius.input, padding: spacing.sm, fontSize: fontSize.body, color: colors.text },
  hint: { color: colors.muted, fontSize: fontSize.caption },
  error: { color: colors.danger, fontSize: fontSize.caption },
});
