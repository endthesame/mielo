import type { ComponentPropsWithRef } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { LibraryIcon } from '../decks/library-controls';
import { colors, fontSize, spacing } from '../theme';

type Props = ComponentPropsWithRef<typeof TextInput> & {
  action?: { label: string; busy: boolean; disabled: boolean; run: () => void };
  feedback?: string;
};

export default function TranslationField({ action, feedback, style, value, ...input }: Props) {
  const showAction = !!action && !value?.trim();
  return <>
    <View>
      <TextInput {...input} value={value} style={[style, showAction && styles.withAction]} />
      {showAction && <Pressable accessibilityRole="button" accessibilityLabel={action.label}
        accessibilityState={{ busy: action.busy, disabled: action.disabled || action.busy }}
        disabled={action.disabled || action.busy} onPress={action.run}
        style={({ pressed }) => [styles.action, (pressed || action.disabled) && styles.dimmed]}>
        {action.busy ? <ActivityIndicator size="small" color={colors.primaryDark} />
          : <LibraryIcon name="translate" size={19} />}
      </Pressable>}
    </View>
    {!!feedback && <Text accessibilityLiveRegion="polite" style={styles.feedback}>{feedback}</Text>}
  </>;
}

const styles = StyleSheet.create({
  withAction: { paddingRight: 48, minHeight: 44 },
  action: { position: 'absolute', top: 0, bottom: 0, right: 1, width: 44, alignItems: 'center', justifyContent: 'center' },
  dimmed: { opacity: 0.45 },
  feedback: { color: colors.muted, fontSize: fontSize.caption, marginBottom: spacing.sm },
});
