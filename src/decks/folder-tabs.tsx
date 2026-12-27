import { useCallback, useEffect, useRef, type ComponentRef } from 'react';
import { Pressable, ScrollView, StyleSheet } from 'react-native';
import Animated, { useReducedMotion } from 'react-native-reanimated';
import type { Folder } from '../folders/folder';
import { useTranslation } from '../i18n/use-translation';
import { colors, fontSize, spacing } from '../theme';

type Props = {
  folders: Folder[];
  active: string | null;
  onSelect: (id: string | null) => void;
};

function FolderTab({ name, selected, onPress, onMeasure, reduced }: {
  name: string; selected: boolean; onPress: () => void; onMeasure: (center: number) => void;
  reduced: boolean;
}) {
  const transition = { transitionDuration: reduced ? 0 : 170, transitionTimingFunction: 'ease-out' } as const;
  const paper = [styles.paper, selected && styles.selected, transition];
  return <Pressable accessibilityRole="tab" accessibilityLabel={name}
    accessibilityState={{ selected }} onPress={onPress}
    onLayout={({ nativeEvent: { layout } }) => onMeasure(layout.x + layout.width / 2)}
    style={({ pressed }) => [styles.hit, pressed && styles.pressed]}>
    <Animated.View pointerEvents="none" style={[styles.folder, transition,
      { transform: [{ translateY: selected && !reduced ? 4 : 0 }] }]}>
      <Animated.View style={[styles.tab, paper]} />
      <Animated.View style={[styles.face, paper]}>
        <Animated.Text numberOfLines={1} style={[styles.label, selected && styles.active, transition]}>{name}</Animated.Text>
      </Animated.View>
    </Animated.View>
  </Pressable>;
}

export default function FolderTabs({ folders, active, onSelect }: Props) {
  const t = useTranslation();
  const reduced = useReducedMotion();
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  const centers = useRef(new Map<string | null, number>());
  const width = useRef(0);
  const content = useRef(0);
  const center = useCallback((id: string | null, animated: boolean) => {
    const x = centers.current.get(id);
    const viewport = width.current;
    if (x === undefined || !viewport) return;
    const maxOffset = Math.max(0, content.current - viewport);
    const offset = Math.min(maxOffset, Math.max(0, x - viewport / 2));
    scroll.current?.scrollTo({ x: offset, animated });
  }, []);

  useEffect(() => { center(active, !reduced); }, [active, reduced, center]);

  return <ScrollView horizontal ref={scroll} showsHorizontalScrollIndicator={false}
    style={styles.strip} contentContainerStyle={styles.tabs}
    onLayout={event => {
      const next = event.nativeEvent.layout.width;
      if (width.current !== next) {
        width.current = next;
        center(active, false);
      }
    }}
    onContentSizeChange={size => {
      content.current = size;
      center(active, false);
    }}>
    {[{ id: null, name: t("All decks") }, ...folders].map(({ id, name }) =>
      <FolderTab key={id ?? 'all'} name={name} selected={id === active} reduced={reduced}
        onPress={() => onSelect(id)} onMeasure={x => {
          centers.current.set(id, x);
          if (id === active) center(id, false);
        }} />)}
  </ScrollView>;
}

const styles = StyleSheet.create({
  strip: { marginHorizontal: -spacing.screen },
  tabs: { flexGrow: 1, paddingHorizontal: spacing.sm, paddingVertical: 6, gap: 6, justifyContent: 'center' },
  hit: { maxWidth: 188, minWidth: 58, minHeight: 44 },
  folder: { flex: 1, paddingTop: 5 },
  paper: { backgroundColor: '#EAE8DC' },
  tab: { position: 'absolute', top: 0, left: 0, width: '46%', maxWidth: 42, height: 15,
    borderTopLeftRadius: 7, borderTopRightRadius: 10 },
  face: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 10, paddingVertical: 8,
    borderRadius: 10, borderTopLeftRadius: 0 },
  selected: { backgroundColor: colors.primary },
  label: { fontSize: fontSize.caption, fontWeight: '600', color: colors.muted },
  active: { color: colors.card },
  pressed: { opacity: 0.75 },
});
