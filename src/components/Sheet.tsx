import type { ReactElement, ReactNode } from 'react';
import { Alert, Modal, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from '../i18n/use-translation';
import { colors, fontSize, spacing } from '../theme';
import Button from './Button';

type Props = {
  title: string;
  children: ReactNode;
  onClose: () => void;
  busy?: boolean;
  dirty?: boolean;
  closeLabel?: string;
  waitForClose?: boolean;
  headerAction?: ReactElement;
};

export function Sheet({ title, children, onClose, busy, dirty, closeLabel, waitForClose, headerAction }: Props) {
  const t = useTranslation();
  function requestClose() {
    if (busy) return;
    if (!dirty) return onClose();
    Alert.alert(t("Close editor?"), t("Unsaved changes will be lost."), [
      { text: t("Keep editing"), style: 'cancel' },
      { text: t("Close"), style: 'destructive', onPress: onClose },
    ]);
  }

  const cancel = <Button title={closeLabel ?? t("Cancel")} variant="text" disabled={busy} onPress={requestClose}
    style={headerAction ? undefined : styles.cancel} />;
  return <Modal animationType="slide" presentationStyle="pageSheet"
    allowSwipeDismissal={!busy && !dirty && !waitForClose} onRequestClose={requestClose}>
    <SafeAreaProvider style={styles.sheet}>
      <SafeAreaView style={styles.sheet} accessibilityViewIsModal>
        <View style={[styles.header, headerAction && styles.editorHeader]}>
          {headerAction ? <>
            <View style={styles.leading}>{cancel}</View>
            <Text accessibilityRole="header" style={[styles.title, styles.centered]}>{title}</Text>
            <View style={styles.trailing}>{headerAction}</View>
          </> : <>
            <Text accessibilityRole="header" style={styles.title}>{title}</Text>
            {cancel}
          </>}
        </View>
        {children}
      </SafeAreaView>
    </SafeAreaProvider>
  </Modal>;
}

export function EditorSheet({ children, ...props }: Props) {
  return <Sheet {...props}>
    <ScrollView automaticallyAdjustKeyboardInsets keyboardShouldPersistTaps="handled"
      keyboardDismissMode="interactive" contentContainerStyle={styles.form}>
      {children}
    </ScrollView>
  </Sheet>;
}

const styles = StyleSheet.create({
  sheet: { flex: 1, backgroundColor: colors.background },
  header: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, paddingStart: spacing.screen,
    paddingEnd: spacing.sm, paddingVertical: spacing.xs, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: colors.border },
  title: { flex: 1, color: colors.text, fontSize: fontSize.heading, fontWeight: '700' },
  editorHeader: { paddingStart: spacing.sm },
  leading: { flex: 1, alignItems: 'flex-start' },
  trailing: { flex: 1, alignItems: 'flex-end' },
  centered: { flex: 0, maxWidth: '44%', textAlign: 'center', fontSize: 17 },
  cancel: { maxWidth: '45%' },
  form: { width: '100%', maxWidth: 640, alignSelf: 'center', padding: spacing.screen },
});
