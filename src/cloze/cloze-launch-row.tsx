import { StyleSheet, Text } from 'react-native';
import { useTranslation } from '../i18n/use-translation';
import ModeMenu from '../practice/mode-menu';
import { useDeckPreference } from '../practice/use-deck-preference';
import ModeRow from '../study/mode-row';
import { colors, fontSize } from '../theme';
import { clozeModes, clozePreference } from './cloze-preferences';
import type { ClozeMode } from './cloze-round';

type Props = { onStart: () => void; disabled?: boolean };

export default function ClozeLaunchRow({ deckId, onStart, disabled }: Props & { deckId: string }) {
  const { mode, change, busy, error } = useDeckPreference(deckId, clozePreference, 'choice',
    'Couldn’t load the answer format.', 'Couldn’t save the answer format.');
  return <>
    <ClozeLaunchControls mode={mode} onChange={change} disabled={disabled || busy} onStart={onStart} />
    {error && <Text style={styles.error} accessibilityRole="alert">{error}</Text>}
  </>;
}

export function ClozeLaunchControls({ mode, onChange, disabled, onStart }: Props & {
  mode: ClozeMode; onChange: (mode: ClozeMode) => void;
}) {
  const t = useTranslation();
  return <ModeRow title={t("Fill in the blank")} icon="text.alignleft" onPress={onStart} disabled={disabled}>
    <ModeMenu inline title={t("Answer format")} value={mode} onChange={onChange} disabled={disabled}
      options={clozeModes.map(option => ({ ...option, label: t(option.label) }))} />
  </ModeRow>;
}

const styles = StyleSheet.create({
  error: { color: colors.danger, fontSize: fontSize.caption },
});
