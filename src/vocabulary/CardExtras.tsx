import { useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { LibraryIcon } from '../decks/library-controls';
import { useTranslation } from '../i18n/use-translation';
import WordImage from '../media/WordImage';
import { colors, fontSize, radius, spacing } from '../theme';
import type { CardMaterials } from './card-materials';
import type { ManualRow } from './drafts/draft';
import Examples, { emptyExample } from './Examples';

type Section = 'details' | 'examples' | 'image';
type Props = {
  row: ManualRow;
  saved?: CardMaterials;
  language: string;
  target: string;
  disabled: boolean;
  checkpoint?: () => void;
  change: (patch: Partial<ManualRow>) => void;
};

export default function CardExtras({ row, saved, language, target, disabled, checkpoint, change }: Props) {
  const t = useTranslation();
  const [section, setSection] = useState<Section | undefined>(row.expanded ? 'details' : undefined);
  const examples = row.examples ?? saved?.examples ?? [];
  const image = row.image === undefined ? saved?.image ?? null : row.image;
  const count = examples.filter(item => item.text.trim()).length;

  function toggle(key: Section) {
    const next = section === key ? undefined : key;
    setSection(next);
    if (next === 'examples' && !examples.length) change({ examples: [emptyExample()] });
    if (row.expanded !== (next === 'details')) change({ expanded: next === 'details' });
  }

  function control(key: Section, title: string, filled = false) {
    const active = section === key;
    const color = active || filled ? colors.primaryDark : colors.muted;
    return <Pressable accessibilityRole="button" accessibilityState={{ expanded: active }}
      disabled={disabled} onPress={() => toggle(key)}
      style={({ pressed }) => [styles.control, pressed && styles.pressed]}>
      <Text style={[styles.label, { color }, (active || filled) && styles.emphasis]}>{title}</Text>
      <LibraryIcon name={active ? 'chevron.up' : 'chevron.down'} size={11} color={color} />
    </Pressable>;
  }

  return <View>
    <View style={styles.controls}>
      {control('details', t('More details'), !!(row.reading || row.meaningNote || row.alternatives))}
      {control('examples', count ? t('Examples ({count})', { count }) : t('Examples'), count > 0)}
      {control('image', t('Image'), !!image)}
    </View>
    {section === 'details' && <View style={styles.fields}>
      <Text style={styles.label}>{t('Reading')}</Text>
      <TextInput onBlur={checkpoint} accessibilityLabel={t('Reading')} style={styles.input}
        value={row.reading} onChangeText={reading => change({ reading })} editable={!disabled} />
      <Text style={styles.label}>{t('Note')}</Text>
      <TextInput onBlur={checkpoint} accessibilityLabel={t('Note')} style={styles.input} multiline scrollEnabled={false}
        value={row.meaningNote} onChangeText={meaningNote => change({ meaningNote })} editable={!disabled} />
      <Text style={styles.label}>{t('Other accepted answers')}</Text>
      <TextInput onBlur={checkpoint} accessibilityLabel={t('Other accepted answers')} style={styles.input}
        placeholderTextColor={colors.muted} placeholder={t('One per line')} value={row.alternatives}
        onChangeText={alternatives => change({ alternatives })} editable={!disabled} multiline scrollEnabled={false} />
      <Text style={styles.label}>{t('Other ways to say or write the word in the language you’re learning. The reading also counts.')}</Text>
    </View>}
    {section === 'examples' && <Examples word={row.text} meaning={row.translation} language={language} target={target}
      examples={examples} disabled={disabled} checkpoint={checkpoint} onChange={examples => change({ examples })} />}
    {section === 'image' && <WordImage image={image} disabled={disabled} onChange={image => change({ image })} />}
  </View>;
}

const styles = StyleSheet.create({
  controls: { flexDirection: 'row', flexWrap: 'wrap', columnGap: spacing.md },
  control: { flexDirection: 'row', alignItems: 'center', gap: spacing.xxs, minHeight: 44, maxWidth: '100%' },
  pressed: { opacity: 0.6 },
  fields: { gap: spacing.xs, paddingBottom: spacing.sm },
  label: { flexShrink: 1, fontSize: fontSize.caption, color: colors.muted },
  emphasis: { fontWeight: '600' },
  input: { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, borderRadius: radius.input,
    minHeight: 48, padding: spacing.sm, fontSize: fontSize.body, color: colors.text },
});
