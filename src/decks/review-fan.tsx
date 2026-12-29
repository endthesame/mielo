import { useRef, useState } from 'react';
import { FlatList, Pressable, StyleSheet, View, useWindowDimensions } from 'react-native';
import Animated, { FadeIn, ReduceMotion, useAnimatedScrollHandler, useAnimatedStyle, useReducedMotion, useSharedValue, type SharedValue } from 'react-native-reanimated';
import { useTranslation } from '../i18n/use-translation';
import { colors, radius, spacing } from '../theme';
import type { Deck } from './deck';
import DeckCover from './deck-cover';
import { deckPaper } from './deck-palette';

const entrance = FadeIn.duration(160).reduceMotion(ReduceMotion.System);

type Entry = { deck: Deck; size: number; fresh: number; progress?: number | null };
type Props = { entries: Entry[]; onReview: (deck: Deck) => void };

function ReviewPage({ entry, index, stride, scroll, onReview }: {
  entry: Entry; index: number; stride: number; scroll: SharedValue<number>; onReview: Props['onReview'];
}) {
  const t = useTranslation();
  const reduced = useReducedMotion();
  const { deck, size, fresh } = entry;
  const { ink, paper } = deckPaper(deck.id, deck.color);
  const motion = useAnimatedStyle(() => {
    const distance = Math.min(1, Math.max(-1, index - scroll.get() / stride));
    return { transform: reduced ? [] : [
      { translateY: Math.abs(distance) * 9 },
      { rotate: `${distance * 6}deg` },
      { scale: 1 - Math.abs(distance) * 0.06 },
    ] };
  });
  return <Animated.View style={[styles.page, { width: stride }, motion]}>
    <Pressable accessibilityRole="button"
      accessibilityLabel={`${deck.name}. ${t('Start {total} cards, including {new} new', { total: size, new: fresh })}`}
      onPress={() => onReview(deck)} style={({ pressed }) => [styles.link, pressed && styles.pressed]}>
      <View pointerEvents="none" style={[styles.sheet, styles.bottom, { backgroundColor: paper, borderColor: ink + '50' }]} />
      <View pointerEvents="none" style={[styles.sheet, styles.middle, { borderColor: ink + '40' }]} />
      <DeckCover title={deck.name} deckId={deck.id} color={deck.color} languageCode={deck.targetLanguage} roundSize={size} progress={entry.progress} />
    </Pressable>
  </Animated.View>;
}

export default function ReviewFan({ entries, onReview }: Props) {
  const [width, setWidth] = useState(0);
  const { fontScale } = useWindowDimensions();
  const fraction = fontScale > 1.3 ? 0.83 : 0.61;
  const stride = Math.round(Math.min(width, Math.max(218, width * fraction)));
  return <Animated.View entering={entrance} style={styles.viewport} onLayout={event => setWidth(event.nativeEvent.layout.width)}>
    {stride > 0 && entries.length > 0 && <Carousel key={stride + ':' + entries.length}
      width={width} stride={stride} entries={entries} onReview={onReview} />}
  </Animated.View>;
}

function Carousel({ entries, onReview, width, stride }: Props & { width: number; stride: number }) {
  const list = useRef<FlatList<Entry>>(null);
  const count = entries.length;
  // Keep neighbors visible while crossing a boundary, then silently return to the middle copy.
  const buffer = count === 1 ? 0 : 4;
  const pages = Array.from({ length: count + 2 * buffer }, (_, index) =>
    entries[((index - buffer) % count + count) % count]);
  const scroll = useSharedValue(buffer * stride);
  const onScroll = useAnimatedScrollHandler(event => { scroll.set(event.contentOffset.x); });

  function recenter(offset: number) {
    const index = Math.round(offset / stride);
    const relative = index - buffer;
    if (relative >= 0 && relative < count) return;
    const target = buffer + ((relative % count) + count) % count;
    list.current?.scrollToOffset({ offset: target * stride, animated: false });
  }

  return <Animated.FlatList ref={list} horizontal data={pages}
    keyExtractor={(item, index) => index + ':' + item.deck.id}
    initialScrollIndex={buffer} getItemLayout={(_, index) => ({ index, length: stride, offset: stride * index })}
    showsHorizontalScrollIndicator={false} snapToInterval={stride} decelerationRate="fast" disableIntervalMomentum
    contentContainerStyle={{ paddingHorizontal: (width - stride) / 2, paddingTop: 16, paddingBottom: 26 }}
    onScroll={onScroll} scrollEventThrottle={16} scrollEnabled={count > 1}
    onMomentumScrollEnd={event => recenter(event.nativeEvent.contentOffset.x)}
    renderItem={({ item, index }) => <ReviewPage entry={item} index={index} stride={stride} scroll={scroll} onReview={onReview} />} />;
}

const styles = StyleSheet.create({
  viewport: { marginHorizontal: -spacing.screen, minHeight: 216, overflow: 'hidden' },
  page: { paddingHorizontal: spacing.xs },
  sheet: { ...StyleSheet.absoluteFill, borderRadius: radius.card, borderWidth: 1 },
  bottom: { transform: [{ translateY: 7 }, { rotate: '-3deg' }], shadowColor: colors.text,
    shadowOffset: { width: 0, height: 3 }, shadowRadius: 4, shadowOpacity: 0.09 },
  middle: { backgroundColor: colors.card, transform: [{ translateY: 4 }, { rotate: '2deg' }] },
  link: { flex: 1 },
  pressed: { opacity: 0.75 },
});
