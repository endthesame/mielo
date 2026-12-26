import { Host, Icon } from '@expo/ui';
import { useState, type ReactNode } from 'react';
import { FlatList, Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import ActionMenu from '../components/ActionMenu';
import Button from '../components/Button';
import type { Folder } from '../folders/folder';
import { useTranslation } from '../i18n/use-translation';
import { colors, fontSize, radius, spacing } from '../theme';
import type { Deck } from './deck';

export const libraryAddButtonSize = 56;

export function LibraryIcon({ name, size = 20, color = colors.primaryDark }: {
  name: Parameters<typeof Icon>[0]['name']; size?: number; color?: string;
}) {
  return <Host matchContents pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
    <Icon name={name} size={size} color={color} />
  </Host>;
}

type Action = { label: string; run: () => void; destructive?: boolean; disabled?: boolean };

export function LibraryMenu({ label, icon, actions, disabled, prominent }: {
  label: string; icon: Parameters<typeof LibraryIcon>[0]['name']; actions: Action[]; disabled?: boolean; prominent?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const accessibility = { accessible: true, accessibilityRole: 'button' as const, accessibilityLabel: label };
  const glyph = <LibraryIcon name={icon} color={prominent ? colors.surface : undefined} size={prominent ? 24 : 20} />;
  if (disabled) return <View {...accessibility} accessibilityState={{ disabled: true }} style={[styles.iconButton, prominent && styles.prominent, styles.pressed]}>{glyph}</View>;
  if (process.env.EXPO_OS === 'web') return <>
    <Pressable {...accessibility} onPress={() => setOpen(true)} style={({ pressed }) => [styles.iconButton, prominent && styles.prominent, pressed && styles.pressed]}>{glyph}</Pressable>
    {open && <LibrarySheet title={label} onClose={() => setOpen(false)}>
      {actions.map((action) => <Button key={action.label} title={action.label} disabled={action.disabled}
        variant={action.destructive ? 'destructive' : 'secondary'} onPress={() => { setOpen(false); action.run(); }} />)}
    </LibrarySheet>}
  </>;
  return <ActionMenu label={label} items={actions.map((action, index) => ({
    id: String(index), title: action.label, attributes: { destructive: action.destructive, disabled: action.disabled },
  }))} onSelect={(id) => actions[Number(id)]?.run()}>
    <View {...accessibility} style={[styles.iconButton, prominent && styles.prominent]}>{glyph}</View>
  </ActionMenu>;
}

export function SelectionMark({ checked, radio }: { checked: boolean | 'mixed'; radio?: boolean }) {
  return <View style={[styles.check, radio && styles.radio, checked !== false && styles.checked]}>
    {checked && <LibraryIcon name={checked === 'mixed' ? 'minus' : 'checkmark'} size={13} color={colors.surface} />}
  </View>;
}

export function LibrarySheet({ title, children, onClose, busy }: {
  title: string; children: ReactNode; onClose: () => void; busy?: boolean;
}) {
  const t = useTranslation();
  return <Modal visible animationType="slide" presentationStyle="pageSheet" onRequestClose={() => { if (!busy) onClose(); }}>
    <SafeAreaView style={styles.sheet} accessibilityViewIsModal>
      <View style={styles.sheetHeader}>
        <Text accessibilityRole="header" style={styles.sheetTitle}>{title}</Text>
        <Button title={t("Cancel")} variant="text" disabled={busy} onPress={onClose} />
      </View>
      {children}
    </SafeAreaView>
  </Modal>;
}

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
  return <LibrarySheet title={addFolder ? t("Add existing decks") : t("Move decks")} onClose={onClose} busy={busy}>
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
  </LibrarySheet>;
}

const styles = StyleSheet.create({
  iconButton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  prominent: { width: libraryAddButtonSize, height: libraryAddButtonSize, borderRadius: radius.round, backgroundColor: colors.primary },
  pressed: { opacity: 0.6 },
  check: { width: 24, height: 24, flexShrink: 0, borderRadius: 6, borderWidth: 1.5, borderColor: colors.muted, alignItems: 'center', justifyContent: 'center' },
  radio: { borderRadius: radius.round },
  checked: { backgroundColor: colors.primaryDark, borderColor: colors.primaryDark },
  sheet: { flex: 1, backgroundColor: colors.background },
  sheetHeader: { paddingStart: spacing.screen, paddingEnd: spacing.xs, flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  sheetTitle: { flex: 1, color: colors.text, fontSize: fontSize.heading, fontWeight: '700' },
  sheetList: { paddingHorizontal: spacing.screen, paddingVertical: spacing.sm, gap: spacing.xs },
  sheetRow: { minHeight: 52, borderRadius: radius.input, padding: spacing.sm, backgroundColor: colors.surface, flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  rowTitle: { flex: 1, color: colors.text, fontSize: fontSize.body },
  sheetFooter: { padding: spacing.screen, gap: spacing.xs },
  hint: { color: colors.muted, fontSize: fontSize.body },
  error: { color: colors.danger, fontSize: fontSize.body },
});
