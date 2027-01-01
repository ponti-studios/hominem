import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  AccessibilityInfo,
  Animated,
  FlatList,
  LayoutAnimation,
  PanResponder,
  Pressable,
  Text,
  View,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from 'react-native';

import {
  HEAD_H,
  ROW_H,
  itemAtOffset,
  monthOfItem,
  needsRail,
  railItem,
  railPosition,
  type River,
  type RiverItem,
} from '../../domain/river';
import type { MemoryController } from '../../hooks/useMemory';
import { useMemoryRiver, type RiverFact } from '../../hooks/useMemoryRiver';
import { NativeMemory } from '../../platform/NativeMemory';
import { swallow } from '../../services/track';
import { FormMessage, useMessageMotion } from '../conversation/FormMessage';
import { useStyles } from '../primitives/useStyles';
import { countLine } from './MemoryRiver';
import { LoadingFirst, NothingKept, SearchField } from './RiverParts';
import { FactRow } from './RiverRows';
import {
  COLLAPSE_MS,
  FADE_AFTER_MS,
  OPEN_EXTRA_GUESS,
  RAIL_PAD,
  THUMB_H,
  makeStyles,
} from './riverStyles';

export const clamp = (value: number, low: number, high: number) =>
  Math.min(Math.max(value, low), high);

/** The list of everything kept, with a rail to move through time. */
export function RiverList({
  memory,
  onRemoved,
}: {
  memory: MemoryController;
  onRemoved: (ids: string[]) => void;
}) {
  const styles = useStyles(makeStyles);
  const [query, setQuery] = useState('');
  const searching = query.trim().length > 0;
  const { river, matches, rowAt, ensure, idsAt } = useMemoryRiver(
    memory.count,
    memory.syncing,
    query,
  );
  // An opened row belongs to the list it was opened in: when the list changes (a delete, a sync,
  // a search) it is closed, with no effect needed.
  const [opened, setOpened] = useState<{ river: River; at: number } | null>(null);
  const openAt = opened && opened.river === river ? opened.at : null;
  // The row whose Delete action is showing, tied to the list as the opened row is.
  const [shown, setShown] = useState<{ river: River; at: number } | null>(null);
  const revealedAt = shown && shown.river === river ? shown.at : null;
  // Facts chosen to delete (null when not choosing), and the row the choosing last touched, which
  // says which month "Select all" means.
  const [selected, setSelected] = useState<string[] | null>(null);
  const [anchor, setAnchor] = useState(0);
  const chosen = useMemo(() => new Set(selected ?? []), [selected]);
  const [openExtra, setOpenExtra] = useState(OPEN_EXTRA_GUESS);
  const [label, setLabel] = useState('');
  const [reduceMotion, setReduceMotion] = useState(false);
  const list = useRef<FlatList<RiverItem>>(null);
  const riverRef = useRef<River>(river);
  riverRef.current = river;
  const ensureRef = useRef(ensure);
  ensureRef.current = ensure;
  const headerH = useRef(0);
  const viewH = useRef(600);
  const [railH, setRailH] = useState(600);
  const thumb = useRef(new Animated.Value(0)).current;
  const thumbShown = useRef(new Animated.Value(0)).current;
  const pillShown = useRef(new Animated.Value(0)).current;
  const scrubbing = useRef(false);
  const reduceMotionRef = useRef(false);
  reduceMotionRef.current = reduceMotion;
  const railIn = useRef(new Animated.Value(0)).current;
  const savedOffset = useRef<number | null>(null);
  const scrollY = useRef(0);
  const lastMonth = useRef(-1);
  const fadeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const usable = Math.max(1, railH - THUMB_H - 2 * RAIL_PAD);
  const usableRef = useRef(usable);
  usableRef.current = usable;

  useEffect(() => {
    AccessibilityInfo.isReduceMotionEnabled().then(setReduceMotion).catch(swallow('MemoryRiver.1'));
  }, []);

  // The list and the rail fade in together, so no row shows before the ones above it. The fade
  // waits for the list to exist: a first sync can take longer than the fade itself.
  const hasList = memory.count > 0 || searching;
  useEffect(() => {
    if (!hasList) return;
    Animated.timing(railIn, { toValue: 1, duration: 400, useNativeDriver: true }).start();
  }, [hasList, railIn]);

  // A search, a delete or an Undo changes the list while it is on screen: the rows that leave
  // collapse, and the ones below slide to close the gap (or open it again for Undo). A sync that is
  // still arriving, and a scrub, are not animated.
  const shownRiver = useRef(river);
  useLayoutEffect(() => {
    const before = shownRiver.current;
    shownRiver.current = river;
    if (before === river || reduceMotion || memory.syncing || scrubbing.current) return;
    LayoutAnimation.configureNext(LayoutAnimation.create(COLLAPSE_MS, 'easeInEaseOut', 'opacity'));
  }, [river, reduceMotion, memory.syncing]);

  // Clearing a search puts the list back where it was before the search began.
  useEffect(() => {
    if (searching || savedOffset.current === null) return;
    const back = savedOffset.current;
    savedOffset.current = null;
    const timer = setTimeout(
      () => list.current?.scrollToOffset({ offset: back, animated: false }),
      250,
    );
    return () => clearTimeout(timer);
  }, [searching]);

  const showThumb = useCallback(() => {
    if (fadeTimer.current) clearTimeout(fadeTimer.current);
    Animated.timing(thumbShown, { toValue: 1, duration: 100, useNativeDriver: true }).start();
    fadeTimer.current = setTimeout(() => {
      if (!scrubbing.current)
        Animated.timing(thumbShown, { toValue: 0, duration: 250, useNativeDriver: true }).start();
    }, FADE_AFTER_MS);
  }, [thumbShown]);

  useEffect(
    () => () => {
      if (fadeTimer.current) clearTimeout(fadeTimer.current);
    },
    [],
  );

  const onScroll = (event: NativeSyntheticEvent<NativeScrollEvent>) => {
    if (scrubbing.current) return;
    scrollY.current = event.nativeEvent.contentOffset.y;
    const y = Math.max(0, event.nativeEvent.contentOffset.y - headerH.current);
    const current = riverRef.current;
    const item = itemAtOffset(current.offsets, y);
    thumb.setValue(railPosition(current, item) * usableRef.current);
    showThumb();
  };

  const monthTitle = (item: number): string => {
    const current = riverRef.current;
    const head = current.items[current.heads[monthOfItem(current.heads, item)]];
    return head?.kind === 'head' ? head.title : '';
  };

  const jumpTo = (item: number) => {
    const current = riverRef.current;
    const maxOffset = Math.max(
      0,
      current.offsets[current.items.length] + headerH.current - viewH.current,
    );
    // The very top is the top of the list, with the count and search field, not the first month.
    const offset = item === 0 ? 0 : Math.min(headerH.current + current.offsets[item], maxOffset);
    list.current?.scrollToOffset({ offset, animated: false });
  };

  const scrubTo = (touchY: number) => {
    const y = clamp(touchY - RAIL_PAD - THUMB_H / 2, 0, usableRef.current);
    const item = railItem(riverRef.current, y / usableRef.current);
    thumb.setValue(y);
    // Ask for the rows under the finger and the windows either side before the list gets there.
    const target = riverRef.current.items[item];
    if (target?.kind === 'row') {
      for (const step of [0, -100, 100]) ensureRef.current(Math.max(0, target.index + step));
    }
    jumpTo(item);
    const month = monthOfItem(riverRef.current.heads, item);
    if (month !== lastMonth.current) {
      if (lastMonth.current !== -1) NativeMemory().haptic('selection');
      lastMonth.current = month;
      setLabel(monthTitle(item));
    }
  };

  const grabY = useRef(0);
  const endScrub = () => {
    scrubbing.current = false;
    NativeMemory().haptic('soft');
    Animated.timing(pillShown, {
      toValue: 0,
      duration: reduceMotionRef.current ? 0 : 200,
      useNativeDriver: true,
    }).start();
    showThumb();
  };
  // The finger is on the rail itself, so its place in the rail is where it landed plus how far it moved.
  const responder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: (event) => {
        scrubbing.current = true;
        lastMonth.current = -1;
        grabY.current = event.nativeEvent.locationY;
        setOpened(null);
        NativeMemory().haptic('prepare');
        NativeMemory().haptic('soft');
        if (fadeTimer.current) clearTimeout(fadeTimer.current);
        thumbShown.setValue(1);
        Animated.timing(pillShown, {
          toValue: 1,
          duration: reduceMotionRef.current ? 0 : 120,
          useNativeDriver: true,
        }).start();
        scrubTo(grabY.current);
      },
      onPanResponderMove: (_event, gesture) => scrubTo(grabY.current + gesture.dy),
      onPanResponderRelease: () => endScrub(),
      onPanResponderTerminate: () => endScrub(),
    }),
  ).current;

  const getItemLayout = useCallback(
    (_data: ArrayLike<RiverItem> | null | undefined, index: number) => {
      const item = river.items[index];
      const base = item?.kind === 'head' ? HEAD_H : ROW_H;
      const after = openAt !== null && index > openAt ? openExtra : 0;
      const own = openAt === index ? openExtra : 0;
      return { length: base + own, offset: river.offsets[index] + after, index };
    },
    [river, openAt, openExtra],
  );

  const removeAll = useCallback(
    (ids: string[]) => {
      setOpened(null);
      setShown(null);
      setSelected(null);
      // One after another, so the phone's copy changes in the order the person chose.
      ids
        .reduce(
          (done, id) => done.then(() => memory.remove(id)),
          Promise.resolve<unknown>(undefined),
        )
        .catch(swallow('MemoryRiver.2'));
      onRemoved(ids);
    },
    [memory, onRemoved],
  );
  const remove = useCallback((fact: RiverFact) => removeAll([fact.id]), [removeAll]);

  const startChoosing = (fact: RiverFact, at: number) => {
    NativeMemory().haptic('selection');
    setOpened(null);
    setShown(null);
    setAnchor(at);
    setSelected([fact.id]);
  };
  const toggle = (fact: RiverFact, at: number) => {
    NativeMemory().haptic('selection');
    setAnchor(at);
    setSelected((now) => {
      const ids = now ?? [];
      return ids.includes(fact.id) ? ids.filter((id) => id !== fact.id) : [...ids, fact.id];
    });
  };
  // Every fact in the month of the row last touched.
  const monthRange = () => {
    const current = riverRef.current;
    const head = current.heads[monthOfItem(current.heads, anchor)];
    const end = current.heads.find((at) => at > head) ?? current.items.length;
    const first = current.items[head + 1];
    return first?.kind === 'row' ? { start: first.index, count: end - head - 1 } : null;
  };
  const chooseMonth = () => {
    const range = monthRange();
    if (!range) return;
    NativeMemory().haptic('selection');
    idsAt(range.start, range.count)
      .then((ids) => setSelected((now) => [...new Set([...(now ?? []), ...ids])]))
      .catch(swallow('MemoryRiver.3'));
  };

  const renderItem = ({ item, index }: { item: RiverItem; index: number }) => {
    if (item.kind === 'head') {
      return (
        <View style={styles.head}>
          <Text accessibilityRole="header" style={styles.headText}>
            {item.title}
          </Text>
        </View>
      );
    }
    const fact = rowAt(item.index);
    if (!fact) ensure(item.index);
    return (
      <FactRow
        fact={fact}
        first={item.first}
        last={item.last}
        open={openAt === index}
        selecting={selected !== null}
        selected={chosen.has(fact?.id ?? '')}
        revealed={revealedAt === index}
        query={searching ? query : ''}
        still={reduceMotion}
        onPress={() => setOpened(openAt === index ? null : { river, at: index })}
        onLongPress={(picked) => startChoosing(picked, index)}
        onToggle={(picked) => toggle(picked, index)}
        onReveal={(on) => setShown(on ? { river, at: index } : null)}
        onDelete={remove}
        onMeasured={(height) => setOpenExtra(Math.max(0, Math.round(height) - ROW_H))}
      />
    );
  };

  // The place in the list is kept when a search starts, to come back to when it is cleared.
  const changeQuery = (next: string) => {
    if (query.trim().length === 0 && next.trim().length > 0) savedOffset.current = scrollY.current;
    setQuery(next);
  };

  const problem = memory.problem && !memory.problemCalm ? memory.problem : null;
  const motion = useMessageMotion(problem, false);
  const corner = countLine({
    count: memory.count,
    matches,
    searching,
    syncing: memory.syncing,
  });

  const top = (
    <View
      style={styles.top}
      onLayout={(event) => (headerH.current = event.nativeEvent.layout.height)}
    >
      <Text style={styles.corner}>{selected ? '' : corner}</Text>
      <SearchField count={memory.count} query={query} onChange={changeQuery} />
      <FormMessage motion={motion} />
    </View>
  );

  let footer: React.ReactElement | undefined;
  if (searching && matches === 0)
    footer = <Text style={styles.quiet}>{`Nothing matches “${query.trim()}”.`}</Text>;

  // The list header counts as item zero for the sticky indices, so every month header is one later.
  const sticky = useMemo(
    () => (searching ? undefined : river.heads.map((at) => at + 1)),
    [river, searching],
  );

  const showRail = !searching && needsRail(memory.count, railH);
  const ticks = useMemo(() => {
    const heads = river.heads;
    return heads.map((at, n) => {
      const item = river.items[at];
      const year = item?.kind === 'head' ? item.key.slice(0, 4) : '';
      const before = n > 0 ? river.items[heads[n - 1]] : undefined;
      const newYear = n === 0 || (before?.kind === 'head' && before.key.slice(0, 4) !== year);
      return {
        key: item?.kind === 'head' ? item.key : String(n),
        top: RAIL_PAD + THUMB_H / 2 + (n / heads.length) * usable,
        long: newYear,
      };
    });
  }, [river, usable]);

  const thumbMove = { transform: [{ translateY: thumb }] };
  const thumbVisible = { opacity: thumbShown };
  const railVisible = { opacity: railIn };
  const pillVisible = { opacity: pillShown };

  // Nothing here yet: either the first sync is running or there is nothing to show.
  if (memory.count === 0 && !searching) {
    return memory.syncing ? (
      <LoadingFirst />
    ) : (
      <NothingKept note={memory.problemCalm ? null : memory.problem} />
    );
  }

  return (
    <View
      style={styles.list}
      onLayout={(event) => {
        viewH.current = event.nativeEvent.layout.height;
        setRailH(viewH.current);
      }}
    >
      {selected ? (
        // Pinned above the list, so Select all and the count stay in reach wherever the list is.
        <View style={styles.selectHead}>
          <Pressable accessibilityRole="button" onPress={chooseMonth}>
            <Text style={styles.selectAll}>{`Select all in ${monthTitle(anchor)}`}</Text>
          </Pressable>
          <Text style={styles.selectCount}>{`${selected.length} selected`}</Text>
        </View>
      ) : null}
      <Animated.View style={[styles.listWrap, railVisible]}>
        <FlatList
          ref={list}
          data={river.items}
          keyExtractor={(item, index) =>
            item.kind === 'head' ? `h:${item.key}` : `r:${item.index}:${index}`
          }
          renderItem={renderItem}
          getItemLayout={getItemLayout}
          stickyHeaderIndices={sticky}
          ListHeaderComponent={top}
          ListFooterComponent={footer}
          initialNumToRender={12}
          // Rows are a fixed height, so drawing many at once is cheap; small batches would leave
          // blank space after a jump with the rail.
          windowSize={9}
          maxToRenderPerBatch={30}
          updateCellsBatchingPeriod={10}
          scrollEventThrottle={16}
          onScroll={onScroll}
          onScrollBeginDrag={() => setShown(null)}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          extraData={`${openAt}:${revealedAt}:${query}:${memory.count}:${selected?.join(',') ?? '-'}`}
        />
      </Animated.View>
      {showRail ? (
        <View
          style={styles.rail}
          accessible
          accessibilityRole="adjustable"
          accessibilityLabel="Timeline"
          accessibilityValue={{ text: label || monthTitle(0) }}
          accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
          onAccessibilityAction={(event) => {
            const current = riverRef.current;
            const month = monthOfItem(current.heads, itemAtOffset(current.offsets, 0));
            const next = clamp(
              month + (event.nativeEvent.actionName === 'increment' ? 1 : -1),
              0,
              current.heads.length - 1,
            );
            jumpTo(current.heads[next]);
          }}
          {...responder.panHandlers}
        >
          <Animated.View pointerEvents="none" style={[styles.ticks, railVisible]}>
            {ticks.map((tick) => {
              const place = { top: tick.top, width: tick.long ? 14 : 8 };
              return <View key={tick.key} style={[styles.tick, place]} />;
            })}
          </Animated.View>
          <Animated.View pointerEvents="none" style={[styles.thumbFade, thumbVisible]}>
            <Animated.View style={thumbMove}>
              <View style={styles.thumb} />
              <Animated.View style={[styles.pillBox, pillVisible]}>
                <View style={styles.pill}>
                  <Text numberOfLines={1} style={styles.pillText}>
                    {label}
                  </Text>
                </View>
              </Animated.View>
            </Animated.View>
          </Animated.View>
        </View>
      ) : null}
      {selected ? (
        <View style={styles.selectBar}>
          <Text style={styles.selectBarText}>{`${selected.length} selected`}</Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Cancel"
            onPress={() => setSelected(null)}
            style={[styles.selectPill, styles.selectPillCancel]}
          >
            <Text style={styles.selectCancelText}>Cancel</Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Delete ${selected.length}`}
            disabled={selected.length === 0}
            onPress={() => removeAll(selected)}
            style={[
              styles.selectPill,
              styles.selectPillDelete,
              selected.length === 0 && styles.selectPillOff,
            ]}
          >
            <Text style={styles.selectDeleteText}>{`Delete ${selected.length}`}</Text>
          </Pressable>
        </View>
      ) : null}
    </View>
  );
}
