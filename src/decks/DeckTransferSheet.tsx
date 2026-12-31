import { useState } from 'react';
import { FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { Sheet } from '../components/Sheet';
import { SelectionMark } from '../components/SelectionMark';
import Button from '../components/Button';
import type { Folder } from '../folders/folder';
import { useTranslation } from '../i18n/use-translation';
import { colors, fontSize, radius, spacing } from '../theme';
import type { Deck } from './deck';

type Transfer = { type: 'move'; ids: string[] } | { type: 'add'; folder: Folder };

export function DeckTransferSheet({ transfer, decks, folders, onClose, onMove, busy, error }: {
  transfer: Transfer; decks: Deck[]; folders: Folder[]; onClose: () => void;
  onMove: (ids: string[], folderId: string | null) => Promise<void>; busy: boolean; error: string | null;
}) {
  const t = useTranslation();
  const [selected, setSelected] = useState<string[]>([]);
  const [destination, setDestination] = useState<string | null | undefined>();
  const addFolder = transfer.type === 'add' ? transfer.folder : null;
  const items = addFolder ? decks.filter((deck) => deck.folderId !== addFolder.id) :
    [{ id: null, name: t("No folder") }, ...folders];
  const canSubmit = transfer.type === 'add' ? selected.length > 0 : destination !== undefined;
  return <Sheet title={addFolder ? t("Add existing decks") : t("Move decks")} onClose={onClose} busy={busy}>
    <FlatList data={items} keyExtractor={(item) => item.id ?? 'root'} contentContainerStyle={styles.sheetList}
      ListEmptyComponent={<Text style={styles.hint}>{t("There are no other decks to add.")}</Text>}
      renderItem={({ item }) => {
        const checked = addFolder ? selected.includes(item.id!) : destination === item.id;
        return <Pressable accessibilityRole={addFolder ? 'checkbox' : 'radio'} accessibilityState={{ checked, disabled: busy }}
          disabled={busy} onPress={() => {
            if (addFolder && item.id !== null) {
              const id = item.id;
              setSelected((current) => checked ? current.filter((value) => value !== id) : [...current, id]);
            } else setDestination(item.id);
          }} style={({ pressed }) => [styles.sheetRow, pressed && styles.pressed]}>
          <SelectionMark checked={checked} radio={!addFolder} />
          <Text style={styles.rowTitle}>{item.name}</Text>
        </Pressable>;
      }} />
    <View style={styles.sheetFooter}>
      {error && <Text style={styles.error} accessibilityRole="alert">{error}</Text>}
      <Button title={busy ? t("Saving…") : t("Move here")} busy={busy} disabled={!canSubmit} onPress={() => {
        if (transfer.type === 'add') void onMove(selected, transfer.folder.id);
        else if (destination !== undefined) void onMove(transfer.ids, destination);
      }} />
    </View>
  </Sheet>;
}

const styles = StyleSheet.create({
  pressed: { opacity: 0.6 },
  sheetList: { paddingHorizontal: spacing.screen, paddingVertical: spacing.sm, gap: spacing.xs },
  sheetRow: { minHeight: 52, borderRadius: radius.input, padding: spacing.sm, backgroundColor: colors.surface, flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  rowTitle: { flex: 1, color: colors.text, fontSize: fontSize.body },
  sheetFooter: { padding: spacing.screen, gap: spacing.xs },
  hint: { color: colors.muted, fontSize: fontSize.body },
  error: { color: colors.danger, fontSize: fontSize.body },
});
