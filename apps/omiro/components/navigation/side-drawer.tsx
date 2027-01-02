import { Drawer } from '@ponti-studios/ui/native';
import { router, usePathname } from 'expo-router';
import { useCallback, type ReactNode } from 'react';
import { ActionSheetIOS, Pressable, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { setSideDrawerOpen, useSideDrawerOpen } from '~/components/navigation/side-drawer-store';
import { useAppTheme, useStyles, withAlpha } from '~/components/theme';
import { borderRadii } from '~/components/theme/tokens';
import { AppText } from '~/components/ui/app-text';
import AppIcon from '~/components/ui/icon';
import { Row, Column } from '~/components/ui/layout';
import { PressableRow } from '~/components/ui/pressable-row';
import { usePin, useSidebar, type SidebarItem } from '~/services/inbox/use-sidebar';
import {
  CHAT_ROUTE,
  getContentRoute,
  HEALTH_ROUTE,
  NEW_CHAT_ROUTE,
  NEW_NOTE_ROUTE,
  NOTES_ROUTE,
  PLACES_ROUTE,
  SETTINGS_ROUTE,
  TASKS_ROUTE,
} from '~/services/navigation/routes';
import t from '~/translations';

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
  const hasPinnedChats = sidebar.pinned.some((item) => item.kind === 'chat');
  const hasPinnedNotes = sidebar.pinned.some((item) => item.kind === 'note');
  const styles = useStyles((theme) => ({
    search: {
      alignItems: 'center',
      backgroundColor: theme.colors.secondary,
      borderRadius: borderRadii.md,
      flexDirection: 'row',
      gap: 10,
      height: 44,
      paddingHorizontal: 14,
    },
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
    actionText: { fontWeight: '600' },
    list: { flex: 1, marginTop: 14 },
    listContent: { gap: 12, paddingBottom: 24, paddingHorizontal: 8 },
    label: { fontWeight: '600', height: 28, paddingHorizontal: 12 },
    row: {
      alignItems: 'center',
      borderRadius: borderRadii.md,
      flexDirection: 'row',
      gap: 12,
      height: 40,
      paddingHorizontal: 12,
    },
    rowActive: { backgroundColor: theme.colors.secondary },
    seeAll: { paddingLeft: 42 },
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
        <PressableRow
          key={`${item.kind}-${item.id}`}
          accessibilityLabel={title}
          accessibilityState={{ selected: active }}
          onLongPress={() => showItemMenu(item, isPinned)}
          onPress={() => openItem(item)}
          style={[styles.row, active && styles.rowActive]}
          testID={`side-drawer-${item.kind}-${item.id}`}
        >
          <AppIcon
            name={item.kind === 'chat' ? 'bubble.left' : 'note.text'}
            size={18}
            tintColor={mutedForeground}
          />
          <AppText fill variant="body" numberOfLines={1}>
            {title}
          </AppText>
        </PressableRow>
      );
    });

  const seeAll = (label: string, route: typeof CHAT_ROUTE | typeof NOTES_ROUTE, testID: string) => (
    <PressableRow
      onPress={() => {
        setSideDrawerOpen(false);
        router.push(route);
      }}
      style={[styles.row, styles.seeAll]}
      testID={testID}
    >
      <AppText fill variant="callout" tone="mutedForeground">
        {label}
      </AppText>
      <AppIcon name="chevron.right" size={14} tintColor={mutedForeground} />
    </PressableRow>
  );

  return (
    <Column fill paddingTop={insets.top + 12}>
      <Column gap={10} paddingHorizontal={16}>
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
          <AppText variant="body" tone="mutedForeground">
            {t.sidebar.search}
          </AppText>
        </Pressable>
        <Row gap={8}>
          <Pressable
            accessibilityRole="button"
            onPress={() => go(pathname, NEW_CHAT_ROUTE)}
            style={styles.action}
            testID="side-drawer-new-chat"
          >
            <AppIcon name="plus" size={16} tintColor={foreground} />
            <AppText variant="callout" style={styles.actionText}>
              {t.sidebar.newChat}
            </AppText>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            onPress={() => go(pathname, NEW_NOTE_ROUTE)}
            style={styles.action}
            testID="side-drawer-new-note"
          >
            <AppIcon name="plus" size={16} tintColor={foreground} />
            <AppText variant="callout" style={styles.actionText}>
              {t.sidebar.newNote}
            </AppText>
          </Pressable>
        </Row>
      </Column>

      <ScrollView
        contentContainerStyle={styles.listContent}
        showsVerticalScrollIndicator={false}
        style={styles.list}
        testID="side-drawer-list"
      >
        {sidebar.pinned.length > 0 ? (
          <View>
            <AppText variant="caption1" tone="mutedForeground" style={styles.label}>
              {t.sidebar.pinned}
            </AppText>
            {renderRows(sidebar.pinned, true)}
          </View>
        ) : null}
        {sidebar.chats.length > 0 || hasPinnedChats ? (
          <View>
            <AppText variant="caption1" tone="mutedForeground" style={styles.label}>
              {t.sidebar.chats}
            </AppText>
            {renderRows(sidebar.chats, false)}
            {seeAll(t.sidebar.seeAllChats, CHAT_ROUTE, 'side-drawer-see-all-chats')}
          </View>
        ) : null}
        {sidebar.notes.length > 0 || hasPinnedNotes ? (
          <View>
            <AppText variant="caption1" tone="mutedForeground" style={styles.label}>
              {t.sidebar.notes}
            </AppText>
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
          <AppText variant="callout">{t.sidebar.settings}</AppText>
        </Pressable>
        <Pressable
          accessibilityLabel="Places"
          accessibilityRole="button"
          onPress={() => {
            setSideDrawerOpen(false);
            router.push(PLACES_ROUTE);
          }}
          style={styles.tasks}
          testID="side-drawer-places"
        >
          <AppIcon name="mappin.and.ellipse" size={22} tintColor={foreground} />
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
    </Column>
  );
}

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
