import { Host, Picker } from '@expo/ui';
import { useLocales } from 'expo-localization';
import { useEffect, useMemo, useState } from 'react';
import { Alert, StyleSheet, Text, TextInput, View } from 'react-native';
import Button from '../components/Button';
import type { Folder } from '../folders/folder';
import { useInterfaceLanguage, useTranslation } from '../i18n/use-translation';
import { languageName, languages, normalizeLanguageCode } from '../languages/languages';
import { colors, fontSize, radius, spacing } from '../theme';
import type { Deck, NewDeck } from './deck';
import TranslationLanguagePicker from '../languages/TranslationLanguagePicker';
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
  const locale = useInterfaceLanguage();
  const deviceTag = useLocales()[0]?.languageTag;
  const deck = form.kind === 'deck' ? form.deck : undefined;
  const folder = form.kind === 'folder' ? form.folder : undefined;
  const [name, setName] = useState(deck?.name ?? folder?.name ?? '');
  const [language, setLanguage] = useState(deck?.targetLanguage ?? 'ko');
  const [customLanguage, setCustomLanguage] = useState('');
  const [folderId, setFolderId] = useState((deck ? deck.folderId : defaultFolder) ?? '');
  const [validation, setValidation] = useState<string | null>(null);
  const [pickedTranslation, setPickedTranslation] = useState<string>();
  const [translationPreference, setTranslationPreference] = useState<string>();
  const options = useMemo(() => languages.map(({ code }) => ({ code, name: languageName(code, locale) }))
    .sort((left, right) => left.name.localeCompare(right.name, locale)), [locale]);
  const isFolder = form.kind === 'folder';
  const label = isFolder ? t("Folder name") : t("Deck name");
  const translationLanguage = pickedTranslation ?? deck?.translationLanguage
    ?? (translationPreference && resolveTranslationLanguage(translationPreference, deviceTag));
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
    const save = () => { void onSaveDeck({ name: trimmed, folderId: folderId || null, targetLanguage, translationLanguage }, deck?.id); };
    if (deck && deckHasWords && deck.translationLanguage !== translationLanguage) {
      Alert.alert(t('Change the translation language?'), t('New translations will use this language. Check the cards you already added.'), [
        { text: t('Cancel'), style: 'cancel' },
        { text: t('Save changes'), onPress: save },
      ]);
    } else save();
  }

  return <View style={styles.form}>
    <Text accessibilityRole="header" style={styles.title}>
      {isFolder ? folder ? t("Rename folder") : t("New folder") : deck ? t("Edit deck") : t("New deck")}
    </Text>
    <Text style={styles.label}>{label}</Text>
    <TextInput accessibilityLabel={label} style={styles.input} value={name} onChangeText={setName}
      editable={!busy} returnKeyType={isFolder ? 'done' : 'default'} onSubmitEditing={isFolder ? submit : undefined} />
    {!isFolder && !deck && <>
      <Text style={styles.label}>{t("Language to learn")}</Text>
      <View style={styles.picker}><Host matchContents colorScheme="light"><Picker selectedValue={language} onValueChange={setLanguage} enabled={!busy}
        accessibilityLabel={t("Language to learn")}>
        {options.map((item) => <Picker.Item key={item.code} label={item.name} value={item.code} />)}
        <Picker.Item label={t("Other language (enter code)")} value="other" />
      </Picker></Host></View>
      {language === 'other' && <>
        <Text style={styles.label}>{t("Language code")}</Text>
        <Text style={styles.hint}>{t("Enter the two-letter ISO 639-1 code or, if unavailable, the three-letter ISO 639-3 code.")}</Text>
        <TextInput accessibilityLabel={t("Language code")} style={styles.input} value={customLanguage} onChangeText={setCustomLanguage}
          autoCapitalize="none" autoCorrect={false} placeholder={t("For example, sco")} maxLength={3} editable={!busy} />
      </>}
    </>}
    {!isFolder && <>
      <Text style={styles.label}>{t('Translation language')}</Text>
      <TranslationLanguagePicker value={translationLanguage ?? ''} disabled={busy}
        onChange={value => { setPickedTranslation(value); setValidation(null); }} />
      {sameLanguage && <Text style={styles.hint}>{t('Automatic translation requires two different languages.')}</Text>}
    </>}
    {!isFolder && folders.length > 0 && <>
      <Text style={styles.label}>{t("Folder")}</Text>
      <View style={styles.picker}><Host matchContents colorScheme="light"><Picker selectedValue={folderId} onValueChange={setFolderId}
        enabled={!busy} accessibilityLabel={t("Folder")}>
        <Picker.Item label={t("No folder")} value="" />
        {folders.map((item) => <Picker.Item key={item.id} label={item.name} value={item.id} />)}
      </Picker></Host></View>
    </>}
    {(validation || error) && <Text accessibilityRole="alert" style={styles.error}>{validation ?? error}</Text>}
    <Button title={busy ? t("Saving…") : isFolder ? folder ? t("Save name") : t("Create folder") : deck ? t("Save changes") : t("Create deck")}
      onPress={submit} busy={busy} />
    <Button title={t("Cancel")} variant="text" disabled={busy} onPress={onClose} />
  </View>;
}

const styles = StyleSheet.create({
  form: { backgroundColor: colors.surface, padding: spacing.lg, borderRadius: radius.card, gap: spacing.xs },
  title: { color: colors.text, fontSize: fontSize.heading, fontWeight: '700', marginBottom: spacing.xs },
  label: { color: colors.text, fontSize: fontSize.body, fontWeight: '600' },
  input: { minHeight: 48, backgroundColor: colors.background, borderWidth: 1, borderColor: colors.border, borderRadius: radius.input, padding: spacing.sm, fontSize: fontSize.body, color: colors.text, marginBottom: spacing.xs },
  picker: { backgroundColor: colors.background, borderRadius: radius.input, padding: spacing.xs, marginBottom: spacing.xs },
  hint: { color: colors.muted, fontSize: fontSize.caption },
  error: { color: colors.danger, fontSize: fontSize.caption },
});
