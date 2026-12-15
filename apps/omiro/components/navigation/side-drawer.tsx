import { Drawer } from '@ponti-studios/ui/native';
import { router, usePathname } from 'expo-router';
import { useCallback, type ReactNode } from 'react';
import { ActionSheetIOS, Pressable, ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { setSideDrawerOpen, useSideDrawerOpen } from '~/components/navigation/side-drawer-store';
import { useAppTheme, useStyles, withAlpha } from '~/components/theme';
import { borderRadii } from '~/components/theme/tokens';
import AppIcon from '~/components/ui/icon';
import { usePin, useSidebar, type SidebarItem } from '~/services/inbox/use-sidebar';
import {
  CHAT_ROUTE,
  getContentRoute,
  HEALTH_ROUTE,
  NEW_CHAT_ROUTE,
  NEW_NOTE_ROUTE,
  NOTES_ROUTE,
  SETTINGS_ROUTE,
  TASKS_ROUTE,
} from '~/services/navigation/routes';
import t from '~/translations';

// The thread screens are the app's main screens. Moving between them swaps the screen instead of
// stacking another one on top.
const THREAD_PATH = /^\/(chats|notes)\/([^/]+)/;

function isThreadPath(pathname: string) {
  return THREAD_PATH.test(pathname) || pathname === '/new-chat';
}

function getOpenThread(pathname: string): { kind: 'chat' | 'note'; id: string } | null {
  const match = THREAD_PATH.exec(pathname);
  if (!match) {
    return null;
  }
  const id = decodeURIComponent(match[2] ?? '');
  // A note that has not been saved yet is not one of the drawer's rows.
  return match[1] === 'notes' && id === 'new'
    ? null
    : { kind: match[1] === 'chats' ? 'chat' : 'note', id };
}

function go(pathname: string, href: Parameters<typeof router.push>[0]) {
  setSideDrawerOpen(false);
  if (isThreadPath(pathname)) {
    router.replace(href);
  } else {
    router.push(href);
  }
}

function DrawerMenu() {
  const insets = useSafeAreaInsets();
  const { foreground, mutedForeground } = useAppTheme().colors;
  const pathname = usePathname();
  const open = useSideDrawerOpen();
  const sidebar = useSidebar({ enabled: open });
  const { mutate: pin } = usePin();
  const openThread = getOpenThread(pathname);
  // Pinned items leave the recent lists, so with everything pinned a list is empty but its full page
  // (and its search) must stay reachable.
  const hasPinnedChats = sidebar.pinned.some((item) => item.kind === 'chat');
  const hasPinnedNotes = sidebar.pinned.some((item) => item.kind === 'note');
  const styles = useStyles((theme) => ({
    menu: { flex: 1, paddingTop: insets.top + 12 },
    top: { gap: 10, paddingHorizontal: 16 },
    search: {
      alignItems: 'center',
      backgroundColor: theme.colors.secondary,
      borderRadius: borderRadii.md,
      flexDirection: 'row',
      gap: 10,
      height: 44,
      paddingHorizontal: 14,
    },
    searchText: { ...theme.textVariants.body, color: theme.colors.mutedForeground },
    actions: { flexDirection: 'row', gap: 8 },
    action: {
      alignItems: 'center',
      backgroundColor: theme.colors.card,
      borderColor: theme.colors.border,
      borderRadius: borderRadii.md,
      borderWidth: 1,
      flex: 1,
      flexDirection: 'row',
      gap: 8,
      height: 44,
      justifyContent: 'center',
    },
    actionText: {
      ...theme.textVariants.callout,
      color: theme.colors.foreground,
      fontWeight: '600',
    },
    list: { flex: 1, marginTop: 14 },
    listContent: { gap: 12, paddingBottom: 24, paddingHorizontal: 8 },
    label: {
      ...theme.textVariants.caption1,
      color: theme.colors.mutedForeground,
      fontWeight: '600',
      height: 28,
      lineHeight: 28,
      paddingHorizontal: 12,
    },
    row: {
      alignItems: 'center',
      borderRadius: borderRadii.md,
      flexDirection: 'row',
      gap: 12,
      height: 40,
      paddingHorizontal: 12,
    },
    rowActive: { backgroundColor: theme.colors.secondary },
    rowPressed: { backgroundColor: withAlpha(theme.colors.foreground, 0.08) },
    rowText: { ...theme.textVariants.body, color: theme.colors.foreground, flex: 1 },
    seeAll: { paddingLeft: 42 },
    seeAllText: { ...theme.textVariants.callout, color: theme.colors.mutedForeground, flex: 1 },
    footer: {
      alignItems: 'center',
      borderTopColor: theme.colors.border,
      borderTopWidth: 1,
      flexDirection: 'row',
      gap: 8,
      paddingBottom: Math.max(insets.bottom, 12),
      paddingHorizontal: 16,
      paddingTop: 12,
    },
    settings: {
      alignItems: 'center',
      borderRadius: borderRadii.md,
      flex: 1,
      flexDirection: 'row',
      gap: 10,
      height: 44,
      paddingHorizontal: 12,
    },
    settingsText: { ...theme.textVariants.callout, color: theme.colors.foreground },
    tasks: {
      alignItems: 'center',
      borderRadius: borderRadii.md,
      height: 44,
      justifyContent: 'center',
      width: 44,
    },
  }));

  const openItem = useCallback(
    (item: SidebarItem) => go(pathname, getContentRoute(item.kind, item.id)),
    [pathname],
  );

  const showItemMenu = useCallback(
    (item: SidebarItem, isPinned: boolean) => {
      const pinLabel = isPinned ? t.sidebar.unpin : t.sidebar.pin;
      ActionSheetIOS.showActionSheetWithOptions(
        { options: [pinLabel, t.sidebar.cancel], cancelButtonIndex: 1 },
        (index) => {
          if (index === 0) {
            pin({ kind: item.kind, id: item.id, pinned: !isPinned });
          }
        },
      );
    },
    [pin],
  );

  const renderRows = (items: SidebarItem[], isPinned: boolean) =>
    items.map((item) => {
      const active =
        openThread !== null && openThread.kind === item.kind && openThread.id === item.id;
      const title =
        item.title?.trim() ||
        (item.kind === 'chat' ? t.inbox.item.untitledChat : t.inbox.item.untitledNote);
      return (
        <Pressable
          key={`${item.kind}-${item.id}`}
          accessibilityLabel={title}
          accessibilityRole="button"
          accessibilityState={{ selected: active }}
          onLongPress={() => showItemMenu(item, isPinned)}
          onPress={() => openItem(item)}
          style={({ pressed }) => [
            styles.row,
            active && styles.rowActive,
            pressed && styles.rowPressed,
          ]}
          testID={`side-drawer-${item.kind}-${item.id}`}
        >
          <AppIcon
            name={item.kind === 'chat' ? 'bubble.left' : 'note.text'}
            size={18}
            tintColor={mutedForeground}
          />
          <Text numberOfLines={1} style={styles.rowText}>
            {title}
          </Text>
        </Pressable>
      );
    });

  const seeAll = (label: string, route: typeof CHAT_ROUTE | typeof NOTES_ROUTE, testID: string) => (
    <Pressable
      accessibilityRole="button"
      onPress={() => {
        setSideDrawerOpen(false);
        router.push(route);
      }}
      style={({ pressed }) => [styles.row, styles.seeAll, pressed && styles.rowPressed]}
      testID={testID}
    >
      <Text style={styles.seeAllText}>{label}</Text>
      <AppIcon name="chevron.right" size={14} tintColor={mutedForeground} />
    </Pressable>
  );

  return (
    <View style={styles.menu}>
      <View style={styles.top}>
        <Pressable
          accessibilityLabel={t.sidebar.search}
          accessibilityRole="search"
          onPress={() => {
            setSideDrawerOpen(false);
            router.push({ pathname: CHAT_ROUTE, params: { search: '1' } });
          }}
          style={styles.search}
          testID="side-drawer-search"
        >
          <AppIcon name="magnifyingglass" size={16} tintColor={mutedForeground} />
          <Text style={styles.searchText}>{t.sidebar.search}</Text>
        </Pressable>
        <View style={styles.actions}>
          <Pressable
            accessibilityRole="button"
            onPress={() => go(pathname, NEW_CHAT_ROUTE)}
            style={styles.action}
            testID="side-drawer-new-chat"
          >
            <AppIcon name="plus" size={16} tintColor={foreground} />
            <Text style={styles.actionText}>{t.sidebar.newChat}</Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            onPress={() => go(pathname, NEW_NOTE_ROUTE)}
            style={styles.action}
            testID="side-drawer-new-note"
          >
            <AppIcon name="plus" size={16} tintColor={foreground} />
            <Text style={styles.actionText}>{t.sidebar.newNote}</Text>
          </Pressable>
        </View>
      </View>

      <ScrollView
        contentContainerStyle={styles.listContent}
        showsVerticalScrollIndicator={false}
        style={styles.list}
        testID="side-drawer-list"
      >
        {sidebar.pinned.length > 0 ? (
          <View>
            <Text style={styles.label}>{t.sidebar.pinned}</Text>
            {renderRows(sidebar.pinned, true)}
          </View>
        ) : null}
        {sidebar.chats.length > 0 || hasPinnedChats ? (
          <View>
            <Text style={styles.label}>{t.sidebar.chats}</Text>
            {renderRows(sidebar.chats, false)}
            {seeAll(t.sidebar.seeAllChats, CHAT_ROUTE, 'side-drawer-see-all-chats')}
          </View>
        ) : null}
        {sidebar.notes.length > 0 || hasPinnedNotes ? (
          <View>
            <Text style={styles.label}>{t.sidebar.notes}</Text>
            {renderRows(sidebar.notes, false)}
            {seeAll(t.sidebar.seeAllNotes, NOTES_ROUTE, 'side-drawer-see-all-notes')}
          </View>
        ) : null}
      </ScrollView>

      <View style={styles.footer}>
        <Pressable
          accessibilityRole="button"
          onPress={() => {
            setSideDrawerOpen(false);
            router.push(SETTINGS_ROUTE);
          }}
          style={styles.settings}
          testID="side-drawer-settings"
        >
          <AppIcon name="gearshape" size={20} tintColor={foreground} />
          <Text style={styles.settingsText}>{t.sidebar.settings}</Text>
        </Pressable>
        <Pressable
          accessibilityLabel="Health"
          accessibilityRole="button"
          onPress={() => {
            setSideDrawerOpen(false);
            router.push(HEALTH_ROUTE);
          }}
          style={styles.tasks}
          testID="side-drawer-health"
        >
          <AppIcon name="heart" size={22} tintColor={foreground} />
        </Pressable>
        <Pressable
          accessibilityLabel={t.sidebar.tasks}
          accessibilityRole="button"
          onPress={() => {
            setSideDrawerOpen(false);
            router.push(TASKS_ROUTE);
          }}
          style={styles.tasks}
          testID="side-drawer-tasks"
        >
          <AppIcon name="checkmark.circle" size={22} tintColor={foreground} />
        </Pressable>
      </View>
    </View>
  );
}

// Wraps the whole app: the screen slides right to show the sidebar behind it.
export function SideDrawer({ children }: { children: ReactNode }) {
  const open = useSideDrawerOpen();
  const { background, foreground } = useAppTheme().colors;
  return (
    <Drawer
      open={open}
      onOpenChange={setSideDrawerOpen}
      drawer=<DrawerMenu />
      colors={{
        background,
        scrim: background,
        rim: withAlpha(foreground, 0.22),
      }}
      closeLabel="Close menu"
      testIDPrefix="side-drawer"
    >
      {children}
    </Drawer>
  );
}
