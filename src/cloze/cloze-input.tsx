import { useRef, useState, type ComponentRef } from 'react';
import { Keyboard, StyleSheet, TextInput, View } from 'react-native';
import Button from '../components/Button';
import { useTranslation } from '../i18n/use-translation';
import { colors, fontSize, radius, spacing } from '../theme';

export default function ClozeInput({ busy, onCheck, onHint, onReveal }: {
  busy: boolean; onCheck: (text: string) => void; onHint?: () => void; onReveal: () => void;
}) {
  const t = useTranslation();
  const field = useRef<ComponentRef<typeof TextInput>>(null);
  const pending = useRef(false);
  const [text, setText] = useState('');

  function check() {
    // Let the keyboard commit the last composed syllable before reading the native text.
    if (field.current?.isFocused()) {
      pending.current = true;
      field.current.blur();
    } else if (text.trim()) onCheck(text);
  }

  return <>
    <TextInput ref={field} style={styles.input} placeholder={t('Enter your answer')}
      placeholderTextColor={colors.muted} selectionColor={colors.primary} accessibilityLabel={t('Your answer')}
      autoCapitalize="none" autoCorrect={false} spellCheck={false} editable={!busy} returnKeyType="done"
      onChangeText={setText} submitBehavior="blurAndSubmit"
      onSubmitEditing={({ nativeEvent }) => {
        pending.current = false;
        if (nativeEvent.text.trim()) onCheck(nativeEvent.text);
      }}
      onEndEditing={({ nativeEvent }) => {
        setText(nativeEvent.text);
        if (pending.current && nativeEvent.text.trim()) onCheck(nativeEvent.text);
        pending.current = false;
      }} />
    <Button title={busy ? t('Checking…') : t('Check')} busy={busy} disabled={!text.trim()} onPress={check} />
    <View style={styles.actions}>
      {onHint && <Button variant="text" title={t('Show choices')} disabled={busy}
        onPress={() => { Keyboard.dismiss(); onHint(); }} />}
      <Button variant="text" title={t('Show answer')} disabled={busy}
        onPress={() => { Keyboard.dismiss(); onReveal(); }} />
    </View>
  </>;
}

const styles = StyleSheet.create({
  input: { minHeight: 50, color: colors.text, backgroundColor: colors.surface, borderRadius: radius.input,
    borderColor: colors.border, borderWidth: 1, paddingHorizontal: spacing.md, paddingVertical: spacing.sm,
    fontSize: fontSize.body, writingDirection: 'auto' },
  actions: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-evenly', columnGap: spacing.xxs },
});
