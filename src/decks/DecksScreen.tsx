import { t } from '../i18n/messages';
import { useInterfaceLanguage, useTranslation } from '../i18n/use-translation';
import { useCallback, useMemo, useRef, useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import type { Deck, DeckRepository } from './deck';
import { colors, spacing, radius, fontSize } from '../theme';
import Button from '../components/Button';
import { Host, Icon, Picker } from '@expo/ui';
import { languageName, languages, normalizeLanguageCode } from '../languages/languages';
import { loadDeckCounts, type DeckCounts } from './deck-counts';
import { useFocusEffect } from 'expo-router';

export default function DecksScreen({ repository, onOpenDeck }: { repository: DeckRepository; onOpenDeck: (deck: Deck) => void }) {
  const t = useTranslation();
  const locale = useInterfaceLanguage();
  const options = useMemo(() => languages.map(({ code }) => ({ code, name: languageName(code, locale) }))
    .sort((left, right) => left.name.localeCompare(right.name, locale)), [locale]);
  const [decks, setDecks] = useState<Deck[]>([]);
  const [counts, setCounts] = useState<Record<string, DeckCounts>>({});
  const [listError, setListError] = useState(false);
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [name, setName] = useState('');
  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [language, setLanguage] = useState('ko');
  const [customLanguage, setCustomLanguage] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const savingRef = useRef(false);

  useFocusEffect(useCallback(() => {
    let active = true;
    setListError(false);
    repository.list().then(async (items) => {
      if (!active) return;
      setDecks(items);
      setLoading(false);
      const loadedCounts = await loadDeckCounts(repository, items, new Date());
      if (active) setCounts((current) => ({ ...current, ...loadedCounts }));
    }).catch((err) => {
      console.error('Failed to load decks:', err);
      if (active) setListError(true);
    }).finally(() => {
      if (active) setLoading(false);
    });
    return () => { active = false; };
  }, [repository, loadAttempt]));

  async function createDeck() {
    if (savingRef.current || loading) return;
    if (!name.trim()) {
      setError(t("Enter a deck name."));
      return;
    }
    const targetLanguage = language === 'other' ? normalizeLanguageCode(customLanguage) : language;
    if (!editingId && !targetLanguage) {
      setError(t("Enter a two- or three-letter language code."));
      return;
    }
    savingRef.current = true;
    setSaving(true);
    setError(null);
    try {
      const deck = editingId ? await repository.rename(editingId, name) : await repository.create({ name, targetLanguage: targetLanguage!, translationLanguage: 'ru' });
      setDecks((current) => editingId ? current.map((previous) => previous.id === deck.id ? deck : previous) : [...current, deck]);
      if (!editingId) setCounts((current) => ({ ...current, [deck.id]: { due: 0, words: 0 } }));
      setName('');
      setEditingId(null);
      setFormOpen(false);
    } catch (err) {
      console.error('Failed to create deck:', err);
      setError(t("Couldn’t save the deck. Try again."));
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  }

  function confirmRemove(deck: Deck) {
    Alert.alert(t("Delete deck?"), t("“{name}” and all its words will be deleted.", { name: deck.name }), [
      { text: t("Cancel"), style: 'cancel' },
      { text: t("Delete"), style: 'destructive', onPress: async () => {
        if (savingRef.current) return;
        savingRef.current = true; setSaving(true);
        try {
          await repository.remove(deck.id);
          setDecks((current) => current.filter((item) => item.id !== deck.id));
          if (editingId === deck.id) { setEditingId(null); setName(''); }
          setError(null);
        } catch (err) { console.error('Failed to remove deck:', err); setError(t("Couldn’t delete the deck.")); }
        finally { savingRef.current = false; setSaving(false); }
      } },
    ]);
  }

  return (
    <View style={styles.container}>
      {!formOpen && <Button title={t("Create deck")} onPress={() => setFormOpen(true)} style={styles.createButton} />}
      {formOpen && <View style={styles.form}><Text style={styles.label}>{editingId ? t("Rename deck") : t("New deck")}</Text>
      <TextInput accessibilityLabel={t("Deck name")} style={styles.input} placeholder={t("Deck name")} value={name} onChangeText={setName} editable={!saving} />
      {!editingId && <><Text style={styles.label}>{t("Language to learn")}</Text>
      <View style={styles.picker}><Host matchContents colorScheme="light"><Picker selectedValue={language} onValueChange={setLanguage} enabled={!saving}>
        {options.map((item) => <Picker.Item key={item.code} label={item.name} value={item.code} />)}
        <Picker.Item label={t("Other language (enter code)")} value="other" />
      </Picker></Host></View>
      {language === 'other' && <><Text style={styles.label}>{t("Language code")}</Text><Text style={styles.hint}>{t("Enter the two-letter ISO 639-1 code or, if unavailable, the three-letter ISO 639-3 code.")}</Text><TextInput style={styles.input} value={customLanguage} onChangeText={setCustomLanguage} autoCapitalize="none" autoCorrect={false} placeholder={t("For example, sco")} maxLength={3} editable={!saving} /></>}
      <Text style={styles.hint}>{t("Translation language: Russian")}</Text></>}
      <Button title={saving ? t("Saving…") : editingId ? t("Save name") : t("Create deck")} onPress={createDeck} disabled={loading} busy={saving} style={styles.createButton} />
      <Pressable style={({ pressed }) => ({ opacity: saving ? 0.45 : pressed ? 0.7 : 1, minHeight: 44, justifyContent: 'center' })} accessibilityRole="button" onPress={() => { setEditingId(null); setName(''); setError(null); setFormOpen(false); }} disabled={saving}><Text style={styles.link}>{t("Cancel editing")}</Text></Pressable></View>}
      {error && <Text style={styles.error} accessibilityRole="alert">{error}</Text>}
      {listError && <><Text style={styles.error} accessibilityRole="alert">{t("Couldn’t load decks.")}</Text><Button title={t("Try again")} variant="text" onPress={() => setLoadAttempt((value) => value + 1)} /></>}
      {loading ? <Text style={styles.hint}>{t("Loading decks…")}</Text> : decks.length === 0 && !formOpen && !listError ? (
        <View style={styles.empty}><View style={styles.emptyMark}><Host matchContents pointerEvents="none"><Icon name="rectangle.stack" color={colors.primaryDark} size={27} /></Host></View><Text style={styles.emptyTitle}>{t("Your decks will appear here")}</Text><Text style={styles.hint}>{t("Create your first deck and add words to study.")}</Text></View>
      ) : !formOpen && decks.map((deck) => (
        <View key={deck.id} style={styles.deckCard}>
          <Pressable style={({ pressed }) => pressed && styles.pressed} onPress={() => onOpenDeck(deck)} accessibilityRole="button" accessibilityLabel={t("Open {name}. Total words: {words}. Due: {due}", { name: deck.name, words: countLabel(counts[deck.id]?.words), due: countLabel(counts[deck.id]?.due) })}>
            <View style={styles.deckHeader}><View style={styles.deckMark}><Host matchContents pointerEvents="none"><Icon name="rectangle.stack" size={19} color={colors.primaryDark} /></Host></View><Text style={styles.deckLanguage} maxFontSizeMultiplier={2}>{languageName(deck.targetLanguage, locale)}</Text></View>
            <Text style={styles.deck}>{deck.name}</Text>
            <View style={styles.stats}>
              <Text style={styles.dueText}>{t("Total words: {value}", { value: countLabel(counts[deck.id]?.words) })}</Text>
              <View style={styles.dueRow}>
                {(counts[deck.id]?.due ?? 0) > 0 && <View style={styles.dueDot} />}
                <Text style={[styles.dueText, styles.dueCount]}>{t("Due: {value}", { value: countLabel(counts[deck.id]?.due) })}</Text>
              </View>
            </View>
          </Pressable>
          <View style={styles.actions}>
            <Pressable style={({ pressed }) => [styles.iconButton, pressed && styles.pressed]} accessibilityRole="button" accessibilityLabel={t("Rename {name}", { name: deck.name })} disabled={saving} onPress={() => { setEditingId(deck.id); setFormOpen(true); setName(deck.name); setError(null); }}><Host matchContents pointerEvents="none"><Icon name="pencil" size={18} color={colors.muted} /></Host></Pressable>
            <Pressable style={({ pressed }) => [styles.iconButton, pressed && styles.pressed]} accessibilityRole="button" accessibilityLabel={t("Delete {name}", { name: deck.name })} disabled={saving} onPress={() => confirmRemove(deck)}><Host matchContents pointerEvents="none"><Icon name="trash" size={18} color={colors.muted} /></Host></Pressable>
          </View>
        </View>
      ))}
      {!loading && !listError && !formOpen && decks.some((deck) => counts[deck.id]?.due === null || counts[deck.id]?.words === null) &&
        <Button title={t("Refresh counts")} variant="text" onPress={() => setLoadAttempt((value) => value + 1)} />}
    </View>
  );
}

function countLabel(count: number | null | undefined): string {
  return count === undefined ? t("loading…") : count === null ? t("unavailable") : String(count);
}

const styles = StyleSheet.create({
  container: { width: '100%', maxWidth: 640, alignSelf: 'center', padding: spacing.screen },
  form: { backgroundColor: colors.surface, padding: 20, borderRadius: 20, marginBottom: 20 },
  label: { color: colors.text, fontSize: 16, fontWeight: '600', marginBottom: 8 },
  input: { backgroundColor: colors.background, borderWidth: 1, borderColor: colors.border, borderRadius: radius.input, padding: 14, marginBottom: 20, fontSize: fontSize.body, color: colors.text },
  picker: { backgroundColor: colors.background, borderRadius: 14, padding: 8 },
  hint: { color: colors.muted, marginVertical: 8, fontSize: 14 },
  createButton: { marginBottom: spacing.lg }, error: { color: colors.danger, marginVertical: 8 },
  deckCard: { backgroundColor: colors.surface, borderRadius: radius.card, padding: spacing.lg, marginBottom: 12, borderBottomWidth: 3, borderBottomColor: colors.border },
  deckHeader: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingRight: 96 }, deckMark: { backgroundColor: colors.softBlue, width: 36, height: 36, borderRadius: 12, justifyContent: 'center', alignItems: 'center' },
  deckLanguage: { color: colors.muted, fontSize: fontSize.caption, fontWeight: '600', flexShrink: 1 }, deck: { color: colors.text, fontSize: 21, fontWeight: '700', marginTop: 14 },
  stats: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: 20, rowGap: 8, marginTop: 10 },
  dueRow: { flexDirection: 'row', alignItems: 'center', gap: 8 }, dueDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: colors.orange }, dueText: { color: colors.muted, fontSize: 14 },
  dueCount: { flexShrink: 1 },
  actions: { position: 'absolute', right: 12, top: 12, flexDirection: 'row' }, iconButton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }, pressed: { opacity: 0.55 }, link: { color: colors.primaryDark, paddingVertical: 10, fontWeight: '600' },
  empty: { backgroundColor: colors.surface, borderRadius: 20, padding: 24, marginTop: 8 }, emptyMark: { width: 52, height: 52, backgroundColor: colors.peach, borderRadius: 16, justifyContent: 'center', alignItems: 'center', marginBottom: 16 }, emptyTitle: { color: colors.text, fontWeight: '700', fontSize: 19 },
});
