import { StyleSheet } from 'react-native';

import { HEAD_H, ROW_H } from '../../domain/river';
import { fonts, type ThamesTheme } from '../primitives/theme';

export const THUMB_H = 44;

// As wide as the margin beside the rows, so the rail never covers a row (a swipe on a row must not start in it).
const RAIL_W = 24;

export const RAIL_PAD = 12;

/** What an opened row is taller than a closed one, until the real height has been measured. */
export const OPEN_EXTRA_GUESS = 120;

export const UNDO_MS = 5000;

export const FADE_AFTER_MS = 1500;

export const SWIPE_OUT_MS = 180;

/** Swipe a row left this far to show Delete, and past this share of its width to delete at once. */
export const REVEAL_W = 104;

export const SWIPE_ALL = 0.55;

export const SWIPE_SNAP_MS = 160;

export const COLLAPSE_MS = 220;

/** A swipe that starts in this strip on the left edge goes back, as on any pushed iOS screen. */
const EDGE_W = 24;

export const PUSH_MS = 260;

/** Back is taken past this share of the width, or with a quick flick. */
export const BACK_SHARE = 0.35;

export const makeStyles = ({ colors }: ThamesTheme) =>
  ({
    screen: { flex: 1, backgroundColor: colors.background },
    header: { paddingHorizontal: 24, paddingTop: 58, paddingBottom: 10, gap: 8 },
    headerBack: { marginLeft: -10 },
    // Starts below the back button, so a tap on it is never taken as a swipe.
    edge: { position: 'absolute', left: 0, top: 110, bottom: 0, width: EDGE_W },
    dim: { ...StyleSheet.absoluteFill, backgroundColor: '#191724' },
    title: {
      color: colors['text-primary'],
      fontFamily: fonts.serif,
      fontSize: 28,
      fontWeight: '600',
      letterSpacing: -0.3,
    },
    list: { flex: 1 },
    listWrap: { flex: 1 },
    top: { paddingHorizontal: 24, paddingBottom: 6 },
    corner: {
      alignSelf: 'flex-end',
      height: 16,
      color: colors.tertiary,
      fontSize: 12,
      fontWeight: '500',
      letterSpacing: 0.1,
    },
    center: { flex: 1, paddingHorizontal: 24 },
    centerBlock: { alignItems: 'center', gap: 8, paddingTop: 110 },
    centerLoading: { alignItems: 'center', gap: 10, paddingTop: 34, paddingBottom: 26 },
    centerTitle: { color: colors['text-primary'], fontSize: 17, fontWeight: '600', marginTop: 8 },
    centerLoadingTitle: { color: colors['text-primary'], fontSize: 16, fontWeight: '600' },
    centerSub: {
      color: colors.tertiary,
      fontSize: 13.5,
      lineHeight: 19,
      textAlign: 'center',
      maxWidth: 260,
    },
    centerNote: {
      marginTop: 10,
      color: colors['text-secondary'],
      fontSize: 13.5,
      textAlign: 'center',
    },
    emptyMark: {
      width: 64,
      height: 64,
      borderRadius: 32,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.card,
      borderWidth: 1,
      borderColor: colors['border-default'],
    },
    skeletonCard: {
      borderRadius: 20,
      borderWidth: 1,
      borderColor: colors['border-default'],
      backgroundColor: colors.card,
      overflow: 'hidden',
    },
    skeletonLine: {
      height: ROW_H,
      justifyContent: 'center',
      gap: 8,
      paddingHorizontal: 16,
      borderBottomWidth: 1,
      borderBottomColor: colors['border-default'],
    },
    skeletonSaved: { height: 10, width: '22%', borderRadius: 5, backgroundColor: colors.muted },
    search: {
      marginTop: 12,
      height: 44,
      borderRadius: 22,
      borderWidth: 1,
      borderColor: colors['border-default'],
      backgroundColor: colors.card,
      paddingHorizontal: 16,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
    },
    searchFocused: { borderColor: colors['text-accent'] },
    searchInput: {
      flex: 1,
      height: 44,
      padding: 0,
      color: colors['text-primary'],
      fontSize: 16,
    },
    head: {
      height: HEAD_H,
      paddingHorizontal: 24,
      justifyContent: 'flex-end',
      paddingBottom: 8,
      backgroundColor: colors.background,
    },
    headText: {
      color: colors.tertiary,
      fontSize: 11,
      fontWeight: '600',
      letterSpacing: 1.1,
      textTransform: 'uppercase',
    },
    row: {
      height: ROW_H,
      marginHorizontal: 24,
      paddingHorizontal: 16,
      justifyContent: 'center',
      backgroundColor: colors.card,
      borderLeftWidth: 1,
      borderRightWidth: 1,
      borderColor: colors['border-default'],
    },
    rowOpen: {
      height: undefined,
      paddingVertical: 14,
      justifyContent: 'flex-start',
      backgroundColor: colors.secondary,
    },
    rowFirst: {
      borderTopWidth: 1,
      borderTopLeftRadius: 20,
      borderTopRightRadius: 20,
    },
    rowLast: {
      borderBottomWidth: 1,
      borderBottomLeftRadius: 20,
      borderBottomRightRadius: 20,
    },
    rowLine: { borderBottomWidth: 1, borderBottomColor: colors['border-default'] },
    factText: { color: colors['text-primary'], fontSize: 15, lineHeight: 20 },
    factTextOpen: { lineHeight: 22 },
    hit: { color: colors['text-accent'], fontWeight: '600' },
    factSaved: { marginTop: 3, color: colors.tertiary, fontSize: 12 },
    swipe: { marginHorizontal: 24, overflow: 'hidden' },
    swipeFirst: { borderTopLeftRadius: 20, borderTopRightRadius: 20 },
    swipeLast: { borderBottomLeftRadius: 20, borderBottomRightRadius: 20 },
    swipeAction: {
      position: 'absolute',
      top: 0,
      right: 0,
      bottom: 0,
      width: REVEAL_W,
      alignItems: 'center',
      justifyContent: 'center',
      gap: 4,
      backgroundColor: `${colors['text-destructive']}33`,
    },
    swipeAway: { opacity: 0 },
    swipeActionText: { color: colors['text-destructive'], fontSize: 12, fontWeight: '600' },
    rowInSwipe: { marginHorizontal: 0 },
    rowSelect: { flexDirection: 'row', alignItems: 'center', gap: 14 },
    rowSelected: { backgroundColor: colors.secondary },
    selectText: { flex: 1 },
    dot: {
      width: 22,
      height: 22,
      borderRadius: 11,
      borderWidth: 1.6,
      borderColor: colors.tertiary,
      alignItems: 'center',
      justifyContent: 'center',
    },
    dotOn: { backgroundColor: colors['text-accent'], borderColor: colors['text-accent'] },
    selectHead: {
      height: 28,
      paddingHorizontal: 24,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
    },
    selectAll: { color: colors['text-accent'], fontSize: 12, fontWeight: '600' },
    selectCount: { color: colors.tertiary, fontSize: 12, fontWeight: '500' },
    selectBar: {
      position: 'absolute',
      left: 20,
      right: 20,
      bottom: 24,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      borderRadius: 24,
      paddingVertical: 12,
      paddingHorizontal: 14,
      backgroundColor: colors.card,
      borderWidth: 1,
      borderColor: colors['border-default'],
    },
    selectBarText: { flex: 1, color: colors['text-primary'], fontSize: 14, fontWeight: '600' },
    selectPill: { borderRadius: 18, paddingVertical: 9, paddingHorizontal: 16 },
    selectPillCancel: { backgroundColor: colors.secondary },
    selectPillDelete: { backgroundColor: `${colors['text-destructive']}33` },
    selectPillOff: { opacity: 0.4 },
    selectCancelText: { color: colors['text-secondary'], fontSize: 14, fontWeight: '600' },
    selectDeleteText: { color: colors['text-destructive'], fontSize: 14, fontWeight: '600' },
    openSaved: { color: colors.tertiary, fontSize: 12 },
    skeleton: {
      height: 14,
      width: '70%',
      borderRadius: 7,
      backgroundColor: colors['border-default'],
    },
    skeletonRow: { height: ROW_H, justifyContent: 'center' },
    quiet: { paddingHorizontal: 24, marginTop: 22, color: colors.tertiary, fontSize: 13 },
    note: {
      paddingHorizontal: 24,
      marginTop: 18,
      marginBottom: 40,
      color: colors.tertiary,
      fontSize: 12.5,
      lineHeight: 18,
    },
    rail: { position: 'absolute', right: 0, top: 0, bottom: 0, width: RAIL_W },
    ticks: { position: 'absolute', top: 0, bottom: 0, left: 0, right: 0 },
    tick: {
      position: 'absolute',
      right: 8,
      height: 2,
      borderRadius: 1,
      backgroundColor: colors['border-default'],
    },
    thumbFade: { position: 'absolute', right: 0, top: 0, width: RAIL_W },
    thumb: {
      width: 6,
      height: THUMB_H,
      borderRadius: 3,
      backgroundColor: colors['text-accent'],
      alignSelf: 'flex-end',
      marginRight: 6,
      shadowColor: colors['text-accent'],
      shadowOpacity: 0.5,
      shadowRadius: 7,
      shadowOffset: { width: 0, height: 0 },
    },
    // The pill's box is wide so the month never wraps; the pill itself is as wide as its text.
    pillBox: { position: 'absolute', right: 20, top: 3, width: 220, alignItems: 'flex-end' },
    pill: {
      height: 38,
      borderRadius: 19,
      paddingHorizontal: 16,
      justifyContent: 'center',
      backgroundColor: colors.card,
      borderWidth: 1,
      borderColor: colors['text-accent'],
    },
    pillText: {
      color: colors['text-primary'],
      fontFamily: fonts.serif,
      fontSize: 20,
      fontWeight: '600',
    },
    toast: {
      position: 'absolute',
      left: 20,
      right: 20,
      bottom: 40,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
      borderRadius: 22,
      borderWidth: 1,
      borderColor: colors['border-default'],
      backgroundColor: colors.card,
      paddingHorizontal: 16,
      paddingVertical: 14,
    },
    toastText: { flex: 1, color: colors['text-primary'], fontSize: 14, fontWeight: '600' },
    toastUndo: { color: colors['text-accent'], fontSize: 14, fontWeight: '600' },
  }) as const;
