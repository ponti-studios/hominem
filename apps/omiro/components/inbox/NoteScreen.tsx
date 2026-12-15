import { parseInboxTimestamp } from '@hominem/chat';
import type { Note } from '@hominem/rpc/types';
import { Image } from 'expo-image';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Alert, Keyboard, Pressable, RefreshControl, ScrollView, Text, View } from 'react-native';
import { KeyboardAwareScrollView, KeyboardStickyView } from 'react-native-keyboard-controller';
import Markdown from 'react-native-markdown-display';

import { InlineEnhanceTray } from '~/components/ai/InlineEnhanceTray';
import { NativeMenuButton } from '~/components/navigation/native-menu-button';
import { NoteBodyInput, type NoteBodyInputHandle } from '~/components/notes/NoteBodyInput';
import { NoteTitleInput, type NoteTitleInputHandle } from '~/components/notes/NoteTitleInput';
import { NoteToolbar } from '~/components/notes/NoteToolbar';
import { SaveStatusDot } from '~/components/notes/SaveStatusDot';
import { fontFamilies, useAppTheme, useStyles, withAlpha } from '~/components/theme';
import { borderRadii } from '~/components/theme/tokens';
import { ActionMenu } from '~/components/ui/action-menu';
import { EmptyState } from '~/components/ui/EmptyState';
import AppIcon from '~/components/ui/icon';
import { IconButton } from '~/components/ui/icon-button';
import {
  createNoteDraftStore,
  useNoteDraftSummary,
  type NoteDraft,
  type NoteDraftStore,
} from '~/hooks/note-draft-store';
import { useChatNoteDraft } from '~/hooks/use-chat-note-draft';
import { useNetworkStatus } from '~/hooks/use-network-status';
import { createHolder, NEW_NOTE_ID, useNoteEditor } from '~/hooks/use-note-editor';
import { useNoteFormatting } from '~/hooks/use-note-formatting';
import { useSaveIndicator } from '~/hooks/use-save-indicator';
import { useRetrySaveOnReconnect } from '~/hooks/use-save-retry';
import { useInlineEnhance } from '~/services/ai';
import { normalizeChatTitle, useAddChatSource, useStartChat } from '~/services/chat';
import { isOfflineUnavailable } from '~/services/chat/chat-errors';
import { useIsPinned, usePin } from '~/services/inbox/use-sidebar';
import {
  clearLastThread,
  clearResumeTarget,
  writeResumeTarget,
} from '~/services/navigation/launch-state';
import { getContentRoute, NEW_CHAT_ROUTE } from '~/services/navigation/routes';
import { readChatNoteSeed } from '~/services/notes/chat-note-seed';
import { useNoteDelete } from '~/services/notes/use-note-delete';
import { useNoteQuery } from '~/services/notes/use-note-query';
import { shareNoteAsPdf } from '~/services/system/note-pdf';
import t from '~/translations';

function formatNoteDateline(
  note: { createdAt?: string | null; updatedAt?: string | null } | null,
): string {
  const timestamp = note?.updatedAt ?? note?.createdAt;
  if (!timestamp) {
    return '';
  }

  try {
    const date = parseInboxTimestamp(timestamp);
    return date.toLocaleDateString(undefined, {
      month: 'long',
      day: 'numeric',
      year: 'numeric',
    });
  } catch {
    return timestamp;
  }
}

/** The most the server accepts for a note body. */
const NOTE_CONTENT_LIMIT = 50_000;
const LIMIT_HINT_FROM = 45_000;
const UNDO_ENHANCE_MS = 8000;

function useNoteScreenStyles() {
  return useStyles((theme) => ({
    scrollContainer: { flex: 1 },
    placeholderTitle: {
      alignSelf: 'stretch',
      borderRadius: 2,
      height: 32,
      marginBottom: 12,
      width: '72%',
    },
    placeholderDateline: {
      backgroundColor: theme.colors.border,
      borderRadius: 2,
      height: 12,
      marginBottom: 14,
      width: '36%',
    },
    placeholderDivider: { height: 1, backgroundColor: theme.colors.border, marginBottom: 20 },
    placeholderLines: { gap: 14, paddingTop: 4 },
    errorContainer: { flex: 1 },
    editorContainer: { flex: 1 },
    metaRow: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      alignItems: 'center',
      gap: 6,
      marginBottom: 14,
    },
    metaText: { ...theme.textVariants.overline, color: theme.colors.tertiary },
    metaSeparator: { ...theme.textVariants.overline, color: theme.colors.border },
    divider: { height: 1, backgroundColor: theme.colors.border, marginBottom: 20 },
    undoRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 12 },
    undoText: { ...theme.textVariants.caption1, color: theme.colors.primaryText },
    previewEmptyText: { color: theme.colors.tertiary, fontStyle: 'italic', minHeight: 240 },
    saveMessage: { ...theme.textVariants.overline, color: theme.colors.tertiary },
    saveMessageOffline: { color: theme.colors.warningText },
    saveMessageError: { color: theme.colors.destructive },
    saveMessageUnderline: { textDecorationLine: 'underline' },
    attachmentsSection: { marginTop: 24, gap: 8 },
    attachmentsHeader: {
      ...theme.textVariants.overline,
      color: theme.colors.tertiary,
    },
    attachmentsStrip: { gap: 10, paddingBottom: 4 },
    attachmentThumb: {
      width: 72,
      height: 72,
      borderRadius: theme.borderRadii.xl,
      backgroundColor: theme.colors.muted,
      borderWidth: 1,
      borderColor: theme.colors.border,
      overflow: 'hidden',
      justifyContent: 'flex-end',
    },
    attachmentThumbImage: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 },
    attachmentThumbIcon: { flex: 1, alignItems: 'center', justifyContent: 'center' },
    attachmentThumbBadge: {
      backgroundColor: withAlpha(theme.colors.overlayScrim, 0.55),
      paddingHorizontal: 5,
      paddingVertical: 2,
      margin: 5,
      borderRadius: 4,
      alignSelf: 'flex-start',
    },
    attachmentThumbBadgeText: {
      ...theme.textVariants.caption2,
      color: theme.colors.scrimForeground,
      maxWidth: 52,
    },
    attachmentThumbRemove: {
      position: 'absolute',
      top: 4,
      right: 4,
      width: 18,
      height: 18,
      borderRadius: borderRadii.md,
      backgroundColor: withAlpha(theme.colors.overlayScrim, 0.55),
      alignItems: 'center',
      justifyContent: 'center',
    },
    enhanceTray: {
      backgroundColor: theme.colors.background,
      paddingTop: 16,
      paddingBottom: 48,
      paddingHorizontal: 16,
      borderTopWidth: 1,
      borderColor: withAlpha(theme.colors.mutedForeground, 0.1),
    },
    placeholderLine: { backgroundColor: theme.colors.border, borderRadius: 2, height: 16 },
    placeholderShort: { width: '58%' },
    placeholderFull: { width: '100%' },
  }));
}

function NoteDetailPlaceholder() {
  const styles = useNoteScreenStyles();
  return (
    <ScrollView
      style={styles.scrollContainer}
      contentContainerStyle={{ paddingHorizontal: 24, paddingTop: 16 }}
      keyboardDismissMode="interactive"
      showsVerticalScrollIndicator={false}
    >
      <View style={styles.placeholderTitle} />
      <View style={styles.placeholderDateline} />
      <View style={styles.placeholderDivider} />
      <View style={styles.placeholderLines}>
        {Array.from({ length: 6 }, (_, index) => (
          <View
            key={`note-placeholder-line-${index.toString()}`}
            style={[
              styles.placeholderLine,
              index === 5 ? styles.placeholderShort : styles.placeholderFull,
            ]}
          />
        ))}
      </View>
    </ScrollView>
  );
}

function NoteHeader() {
  return (
    <Stack.Screen
      options={{
        headerShown: true,
        headerTransparent: false,
        title: '',
        headerLeft: () => <NativeMenuButton testID="note-menu-button" />,
      }}
    />
  );
}

interface EditorSession {
  /** What the route says: a note id, or NEW_NOTE_ID. */
  noteId: string;
  /** Keeps the editor mounted; changes when a different note opens. */
  key: string;
}

let newSessionCount = 0;

function startSession(noteId: string): EditorSession {
  if (noteId === NEW_NOTE_ID) {
    newSessionCount += 1;
    return { noteId, key: `${NEW_NOTE_ID}-${newSessionCount}` };
  }
  return { noteId, key: noteId };
}

// One editor for every note, new or saved. A new note has no id until its first save, which swaps the
// route's id for the real one. The editor keeps its own session key across that swap so typing, the
// cursor and the keyboard are not reset by it.
export function NoteScreen() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const router = useRouter();
  const noteId = String(id ?? '');
  const [session, setSession] = useState(() => startSession(noteId));
  // The id a new note got on its first save. A ref, set before the route changes: the route can change
  // before React has seen any state update, and a state flag would then look like "a different note".
  const [created] = useState(() => createHolder<string | null>(null));

  if (session.noteId !== noteId) {
    const isOurOwnNote = noteId !== '' && created.get() === noteId;
    setSession(isOurOwnNote ? { ...session, noteId } : startSession(noteId));
    if (!isOurOwnNote) {
      created.set(null);
    }
  }

  const handleCreated = useCallback(
    (createdId: string) => {
      created.set(createdId);
      router.setParams({ id: createdId });
    },
    [created, router],
  );

  if (!noteId) {
    return null;
  }

  return <NoteDetailEditor key={session.key} noteId={noteId} onCreated={handleCreated} />;
}

function buildEmptyNote(): Note {
  const now = new Date().toISOString();
  return {
    id: '',
    kind: 'note',
    title: null,
    content: '',
    excerpt: null,
    files: [],
    userId: '',
    createdAt: now,
    updatedAt: now,
  };
}

function NoteDetailEditor({
  noteId,
  onCreated,
}: {
  noteId: string;
  onCreated: (noteId: string) => void;
}) {
  const router = useRouter();
  const styles = useNoteScreenStyles();

  const isNew = noteId === NEW_NOTE_ID;
  const [emptyNote] = useState(buildEmptyNote);
  const query = useNoteQuery({ noteId, enabled: !isNew });
  const { error, isRefreshing, refetch } = query;
  const isInitialLoading = !isNew && query.isInitialLoading;
  const note = isNew ? emptyNote : query.data;
  const { save, flushSave, detachFile, saveStatus } = useNoteEditor(noteId, onCreated);
  const { mutate: deleteNote } = useNoteDelete({ noteId });

  const handleDeleteNote = useCallback(() => {
    Alert.alert(t.inbox.item.deleteNote.title, t.inbox.item.deleteNote.message, [
      { text: t.inbox.item.deleteNote.cancel, style: 'cancel' },
      {
        text: t.inbox.item.deleteNote.confirm,
        style: 'destructive',
        onPress: () => {
          deleteNote(undefined, {
            onSuccess: () => {
              clearLastThread(noteId);
              router.replace(NEW_CHAT_ROUTE);
            },
          });
        },
      },
    ]);
  }, [deleteNote, router]);

  if (isInitialLoading) {
    return (
      <>
        <NoteHeader />
        <NoteDetailPlaceholder />
      </>
    );
  }

  if (!note) {
    return (
      <>
        <NoteHeader />
        <ScrollView
          style={styles.errorContainer}
          contentContainerStyle={{ paddingHorizontal: 24, paddingTop: 16 }}
          refreshControl=<RefreshControl
            refreshing={isRefreshing}
            onRefresh={() => {
              void refetch();
            }}
          />
          showsVerticalScrollIndicator={false}
        >
          <EmptyState
            action={{
              label: t.notes.editor.loadErrorRetry,
              onPress: () => {
                void refetch();
              },
            }}
            sfSymbol="arrow.clockwise.circle"
            title={error ? t.notes.editor.loadErrorTitle : t.notes.editor.missingNoteTitle}
          />
        </ScrollView>
      </>
    );
  }

  return (
    <NoteEditorBody
      note={note}
      isRefreshing={isRefreshing}
      refetch={refetch}
      save={save}
      flushSave={flushSave}
      detachFile={detachFile}
      saveStatus={saveStatus}
      onDeleteNote={handleDeleteNote}
    />
  );
}

interface NoteEditorBodyProps {
  note: Note;
  isRefreshing: boolean;
  refetch: () => void;
  save: ReturnType<typeof useNoteEditor>['save'];
  flushSave: ReturnType<typeof useNoteEditor>['flushSave'];
  detachFile: ReturnType<typeof useNoteEditor>['detachFile'];
  saveStatus: ReturnType<typeof useNoteEditor>['saveStatus'];
  onDeleteNote: () => void;
}

function NoteEditorBody({
  note,
  isRefreshing,
  refetch,
  save,
  flushSave,
  detachFile,
  saveStatus,
  onDeleteNote,
}: NoteEditorBodyProps) {
  const router = useRouter();
  const styles = useNoteScreenStyles();
  const contentInputRef = useRef<NoteBodyInputHandle>(null);
  const [contentSeed, setContentSeed] = useState(note.content);
  const titleInputRef = useRef<NoteTitleInputHandle>(null);
  // "Create note" in a chat opens a new note that is written from that chat: its title is there at once and
  // the body fills in when the draft lands.
  const [chatSeed] = useState(() => (note.id === '' ? readChatNoteSeed() : null));
  const [titleSeed] = useState(chatSeed?.title ?? note.title ?? '');
  // A note that has not been saved yet has no id, so there is nothing to pin, delete or share.
  const hasSavedNote = note.id !== '';
  const [startedEmpty] = useState(!hasSavedNote);
  const [isPreviewing, setIsPreviewing] = useState(false);
  const [previewContent, setPreviewContent] = useState('');
  // What is in the inputs right now. It is not React state: typing must not re-render this screen.
  // Everything that needs the text reads it from here when it runs.
  const [store] = useState(() => createNoteDraftStore({ title: titleSeed, content: note.content }));
  useEffect(() => () => store.dispose(), [store]);

  const [undoContent, setUndoContent] = useState<string | null>(null);

  // When every edit made here is saved and the note changes underneath (Thames kept a conversation
  // into it, a refetch brought a newer version), show the newer text. While a save is waiting or
  // failed, the text on screen wins, so typing is never overwritten.
  const serverText = `${note.title ?? ''}\u0000${note.content}`;
  const [seenServerText, setSeenServerText] = useState(serverText);
  const [adoptedServerRev, setAdoptedServerRev] = useState(0);
  if (seenServerText !== serverText) {
    setSeenServerText(serverText);
    // The server trims trailing whitespace, so a note we just saved comes back without the newline
    // being typed at its end; that is the same text, not a newer version, and must not eat it.
    const isOurOwnSave =
      note.content.trimEnd() === store.get().content.trimEnd() &&
      (note.title ?? '').trimEnd() === store.get().title.trimEnd();
    if (saveStatus === 'saved' && !isOurOwnSave) {
      store.set({ title: note.title ?? '', content: note.content });
      setAdoptedServerRev((rev) => rev + 1);
    }
  }

  // A new note opens with the title focused. Done after mount, so the keyboard's formatting bar is
  // already registered when the keyboard comes up.
  useEffect(() => {
    if (!startedEmpty || chatSeed) {
      return undefined;
    }
    const frame = requestAnimationFrame(() => titleInputRef.current?.focus());
    return () => cancelAnimationFrame(frame);
  }, [chatSeed, startedEmpty]);

  useEffect(() => {
    if (adoptedServerRev > 0) {
      contentInputRef.current?.setText(store.get().content);
      titleInputRef.current?.setText(store.get().title);
    }
  }, [adoptedServerRev, store]);

  useEffect(() => {
    if (undoContent === null) {
      return undefined;
    }
    const timer = setTimeout(() => setUndoContent(null), UNDO_ENHANCE_MS);
    return () => clearTimeout(timer);
  }, [undoContent]);

  const formatting = useNoteFormatting();
  const {
    isEnhanceOpen,
    enhanceInstruction,
    setEnhanceInstruction,
    enhanceError,
    isEnhancing,
    toggleEnhance,
    closeEnhance,
    runEnhance,
  } = useInlineEnhance();

  const { startChat, isStartingChat } = useStartChat();
  const { mutateAsync: addChatSource } = useAddChatSource();

  const {
    primary: primaryColor,
    foreground: textPrimary,
    mutedForeground: textSecondary,
    border: borderDefault,
    popover,
    scrimForeground,
  } = useAppTheme().colors;
  const { borderRadii } = useAppTheme();

  // What the live-markdown input can draw is fixed by the library: one colour for every marker, a heading
  // size, a code look and a quote bar. See note-markdown-parser.ts.
  const bodyInputStyle = useMemo(
    () => ({
      fontFamily: fontFamilies.sans,
      fontSize: 16.5,
      lineHeight: 27,
      letterSpacing: -0.1,
      color: textPrimary,
      paddingVertical: 0,
      paddingHorizontal: 0,
      minHeight: 120,
    }),
    [textPrimary],
  );

  const liveMarkdownStyle = useMemo(
    () => ({
      syntax: { color: textSecondary },
      h1: { fontSize: 24 },
      code: {
        fontFamily: fontFamilies.mono,
        fontSize: 15,
        color: textPrimary,
        backgroundColor: popover,
        borderColor: 'transparent',
        borderWidth: 0,
        borderRadius: 4,
        padding: 0,
      },
      blockquote: { borderColor: borderDefault, borderWidth: 3, marginLeft: 0, paddingLeft: 10 },
    }),
    [borderDefault, popover, textPrimary, textSecondary],
  );

  const mdColors: Record<string, string> = {
    primary: primaryColor,
    foreground: textPrimary,
    'muted-foreground': textSecondary,
    border: borderDefault,
    popover,
  };

  // The title only matters when the app is reopened, so it is saved once typing pauses.
  const resumeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const scheduleResumeTarget = useCallback(() => {
    if (resumeTimerRef.current !== null) {
      clearTimeout(resumeTimerRef.current);
    }
    resumeTimerRef.current = setTimeout(() => {
      resumeTimerRef.current = null;
      if (note.id === '') {
        return;
      }
      writeResumeTarget({
        kind: 'note',
        id: note.id,
        title: store.get().title.trim() || t.notes.editor.titleFallback,
        updatedAt: note.updatedAt ?? null,
      });
    }, 400);
  }, [note.id, note.updatedAt, store]);

  useEffect(() => {
    scheduleResumeTarget();
    return () => {
      if (resumeTimerRef.current !== null) {
        clearTimeout(resumeTimerRef.current);
      }
    };
  }, [scheduleResumeTarget]);

  useEffect(() => {
    return () => {
      clearResumeTarget();
    };
  }, []);

  const fileIds = note.files.map((file) => file.id);
  const fileIdsRef = useRef(fileIds);
  useEffect(() => {
    fileIdsRef.current = fileIds;
  });

  const commitDraft = useCallback(
    (next: NoteDraft, options?: { pushToInput?: boolean }) => {
      const titleChanged = next.title !== store.get().title;
      store.set(next);
      if (titleChanged) {
        scheduleResumeTarget();
      }
      if (options?.pushToInput) {
        contentInputRef.current?.setText(next.content);
      }
      save(next.title, next.content, fileIdsRef.current);
    },
    [save, scheduleResumeTarget, store],
  );

  const handleChatDraft = useCallback(
    (text: string) => {
      const content = text.slice(0, NOTE_CONTENT_LIMIT);
      setContentSeed(content);
      commitDraft({ title: store.get().title, content });
    },
    [commitDraft, store],
  );
  const chatDraft = useChatNoteDraft(chatSeed, handleChatDraft);

  const handleTitleChange = useCallback(
    (value: string) => commitDraft({ title: value, content: store.get().content }),
    [commitDraft, store],
  );

  // Stable, so the body input is not re-rendered by every keystroke's editor update.
  const handleContentChange = useCallback(
    (value: string) => commitDraft({ title: store.get().title, content: value }),
    [commitDraft, store],
  );
  const [isBodyFocused, setIsBodyFocused] = useState(false);
  const handleContentFocus = useCallback(() => {
    setIsBodyFocused(true);
    formatting.onFocus(store.get().content);
  }, [formatting.onFocus, store]);
  const handleContentBlur = useCallback(() => setIsBodyFocused(false), []);
  const [isTitleFocused, setIsTitleFocused] = useState(false);
  const handleTitleFocus = useCallback(() => setIsTitleFocused(true), []);
  const handleTitleBlur = useCallback(() => setIsTitleFocused(false), []);

  const handleDetach = (fileId: string) =>
    detachFile(fileId, note.files, store.get().title, store.get().content);

  const handleToggleEnhance = useCallback(() => {
    if (isEnhanceOpen) {
      closeEnhance();
      requestAnimationFrame(() => contentInputRef.current?.focus());
      return;
    }

    Keyboard.dismiss();
    toggleEnhance();
  }, [closeEnhance, isEnhanceOpen, toggleEnhance]);

  const handleEnhanced = useCallback(
    (enhanced: string) => {
      setUndoContent(store.get().content);
      commitDraft(
        { title: store.get().title, content: enhanced.slice(0, NOTE_CONTENT_LIMIT) },
        { pushToInput: true },
      );
      requestAnimationFrame(() => contentInputRef.current?.focus());
    },
    [commitDraft, store],
  );

  const handleUndoEnhance = useCallback(() => {
    if (undoContent === null) {
      return;
    }
    commitDraft({ title: store.get().title, content: undoContent }, { pushToInput: true });
    setUndoContent(null);
  }, [commitDraft, store, undoContent]);

  const handleStartChat = useCallback(async () => {
    if (isStartingChat) {
      return;
    }

    closeEnhance();

    try {
      const { title, content } = store.get();
      await flushSave(title, content, fileIds);
      const chatId = await startChat({
        title: normalizeChatTitle(title || content),
        message: t.notes.editor.startChatMessage,
        // Open the new chat as soon as the server accepts it; it picks up the generation in flight.
        onAccepted: (event) => router.push(getContentRoute('chat', event.payload.chatId)),
      });
      await addChatSource({ chatId, noteId: note.id });
    } catch (error) {
      const message = isOfflineUnavailable(error)
        ? t.notes.editor.startChatErrorOffline
        : t.notes.editor.startChatErrorGeneric;
      Alert.alert(t.notes.editor.startChatErrorTitle, message, [{ text: 'OK' }]);
    }
  }, [
    addChatSource,
    closeEnhance,
    fileIds,
    flushSave,
    isStartingChat,
    note.id,
    router,
    startChat,
    store,
  ]);

  const [showActionsMenu, setShowActionsMenu] = useState(false);
  const isPinned = useIsPinned('note', note.id);
  const { mutate: pin } = usePin();
  const dateline = formatNoteDateline(note);
  const { isOnline } = useNetworkStatus();
  const saveIndicator = useSaveIndicator(saveStatus, isOnline);
  const saveIndicatorLabel =
    saveIndicator === 'saving'
      ? t.notes.editor.statusSaving
      : saveIndicator === 'saved'
        ? t.notes.editor.statusSaved
        : saveIndicator === 'offline'
          ? t.notes.editor.statusOffline
          : saveIndicator === 'error'
            ? t.notes.editor.statusNotSaved
            : undefined;

  const retrySave = useCallback(() => {
    void flushSave(store.get().title, store.get().content, fileIds).catch(() => undefined);
  }, [fileIds, flushSave, store]);

  // Edits left waiting while offline go out on their own once the connection is back.
  useRetrySaveOnReconnect(saveStatus, isOnline, retrySave);

  return (
    <>
      <Stack.Screen
        options={{
          headerShown: true,
          headerTransparent: false,
          title: '',
          headerLeft: () => <NativeMenuButton testID="note-menu-button" />,
          headerRight: () => (
            <View style={{ flexDirection: 'row', alignItems: 'center' }}>
              <SaveStatusDot accessibilityLabel={saveIndicatorLabel} indicator={saveIndicator} />
              <IconButton
                accessibilityLabel={
                  isPreviewing ? t.notes.editor.editMode : t.notes.editor.previewMode
                }
                onPress={() => {
                  // The input remounts when preview closes; seed it with what is on screen.
                  setContentSeed(store.get().content);
                  setPreviewContent(store.get().content);
                  setIsPreviewing((current) => !current);
                }}
                testID="note-preview-toggle"
                variant="plain"
              >
                <AppIcon name={isPreviewing ? 'pencil' : 'eye'} size={20} />
              </IconButton>
              {hasSavedNote ? (
                <IconButton
                  accessibilityLabel={t.notes.editor.actionsLabel}
                  onPress={() => setShowActionsMenu(true)}
                  testID="note-actions-button"
                  variant="plain"
                >
                  <AppIcon name="ellipsis.circle" size={20} />
                </IconButton>
              ) : null}
            </View>
          ),
        }}
      />
      <ActionMenu
        onClose={() => setShowActionsMenu(false)}
        sections={[
          {
            key: 'note',
            items: [
              {
                key: 'pin',
                icon: isPinned ? 'pin.slash' : 'pin',
                label: isPinned ? t.sidebar.unpin : t.sidebar.pin,
                onPress: () => pin({ kind: 'note', id: note.id, pinned: !isPinned }),
              },
              {
                key: 'enhance',
                icon: 'sparkles',
                label: t.enhance.confirm,
                onPress: handleToggleEnhance,
              },
              {
                key: 'start-chat',
                disabled: isStartingChat,
                icon: 'bubble.left',
                label: t.notes.editor.startChat,
                onPress: () => {
                  void handleStartChat();
                },
              },
              {
                key: 'export-pdf',
                icon: 'square.and.arrow.up',
                label: t.notes.editor.exportPdf,
                onPress: () => {
                  shareNoteAsPdf(store.get().title, store.get().content).catch(() =>
                    Alert.alert(t.notes.editor.exportPdfFailed),
                  );
                },
              },
              {
                key: 'delete',
                destructive: true,
                icon: 'trash',
                label: t.inbox.item.deleteNote.title,
                onPress: onDeleteNote,
              },
            ],
          },
        ]}
        testID="note-actions-menu"
        visible={showActionsMenu}
      />

      <KeyboardAwareScrollView
        style={styles.editorContainer}
        // The bottom padding lets the last lines scroll up past the keyboard and the formatting toolbar; the
        // offset keeps the line being typed above the toolbar instead of behind it. `layout` mode is needed:
        // the default `insets` mode left the caret hidden behind the keyboard in a long note.
        contentContainerStyle={{ paddingHorizontal: 24, paddingTop: 16, paddingBottom: 120 }}
        bottomOffset={96}
        mode="layout"
        keyboardDismissMode="interactive"
        refreshControl=<RefreshControl
          refreshing={isRefreshing}
          onRefresh={() => {
            void refetch();
          }}
        />
        showsVerticalScrollIndicator={false}
      >
        <NoteTitleInput
          ref={titleInputRef}
          multiline
          focusBorder={false}
          initialText={titleSeed}
          onBlur={handleTitleBlur}
          onFocus={handleTitleFocus}
          onChangeText={handleTitleChange}
          placeholder={t.notes.editor.titlePlaceholder}
          scrollEnabled={false}
          selectionColor={primaryColor}
          style={{
            alignSelf: 'stretch',
            color: textPrimary,
            fontSize: 27,
            fontWeight: '600' as const,
            letterSpacing: -0.4,
            lineHeight: 34,
            marginBottom: 6,
            minHeight: 36,
            paddingHorizontal: 0,
            paddingVertical: 0,
          }}
          testID="note-title-input"
          textAlignVertical="top"
        />

        <NoteMeta
          dateline={dateline}
          onRetry={retrySave}
          saveIndicator={saveIndicator}
          store={store}
        />

        <View style={styles.divider} />

        {undoContent !== null ? (
          <View style={styles.undoRow}>
            <Pressable
              accessibilityLabel={t.notes.editor.undoEnhance}
              accessibilityRole="button"
              hitSlop={8}
              onPress={handleUndoEnhance}
              testID="note-undo-enhance"
            >
              <Text style={styles.undoText}>{t.notes.editor.undoEnhance}</Text>
            </Pressable>
          </View>
        ) : null}

        {chatDraft.phase === 'error' ? (
          <View style={styles.undoRow}>
            <Text style={styles.saveMessageError}>{chatDraft.error}</Text>
            <Pressable
              accessibilityLabel={t.chat.noteDraft.retry}
              accessibilityRole="button"
              hitSlop={8}
              onPress={() => {
                void chatDraft.retry();
              }}
              testID="note-draft-retry"
            >
              <Text style={styles.undoText}>{t.chat.noteDraft.retry}</Text>
            </Pressable>
          </View>
        ) : null}

        {chatDraft.phase === 'writing' ? (
          <View
            accessibilityLabel={t.notes.editor.writing}
            accessibilityLiveRegion="polite"
            style={styles.placeholderLines}
            testID="note-writing-placeholder"
          >
            {Array.from({ length: 6 }, (_, index) => (
              <View
                key={`note-writing-line-${index.toString()}`}
                style={[
                  styles.placeholderLine,
                  index === 5 ? styles.placeholderShort : styles.placeholderFull,
                ]}
              />
            ))}
          </View>
        ) : isPreviewing ? (
          previewContent.trim().length > 0 ? (
            <Markdown style={markdownStyles(mdColors, borderRadii.lg)}>{previewContent}</Markdown>
          ) : (
            <Text style={styles.previewEmptyText}>{t.notes.editor.previewEmpty}</Text>
          )
        ) : (
          <NoteBodyInput
            ref={contentInputRef}
            markdownStyle={liveMarkdownStyle}
            multiline
            initialText={contentSeed}
            maxLength={NOTE_CONTENT_LIMIT}
            selection={formatting.controlledSelection}
            onChangeText={handleContentChange}
            onSelectionChange={formatting.onSelectionChange}
            onFocus={handleContentFocus}
            onBlur={handleContentBlur}
            placeholder={t.notes.editor.contentPlaceholder}
            cursorColor={primaryColor}
            selectionColor={primaryColor}
            style={bodyInputStyle}
            textAlignVertical="top"
            scrollEnabled={false}
            accessibilityLabel={t.notes.editor.contentA11yLabel}
            testID="note-body-input"
          />
        )}

        {note.files.length > 0 ? (
          <View style={styles.attachmentsSection}>
            <Text style={styles.attachmentsHeader}>{t.notes.editor.attachments}</Text>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.attachmentsStrip}
            >
              {note.files.map((file) => {
                const isImage = file.mimetype.startsWith('image/');
                const extension = file.originalName.split('.').pop()?.toUpperCase() ?? '';

                return (
                  <View key={file.id} style={styles.attachmentThumb}>
                    {isImage ? (
                      <Image
                        source={{ uri: file.url }}
                        style={styles.attachmentThumbImage}
                        contentFit="cover"
                      />
                    ) : (
                      <View style={styles.attachmentThumbIcon}>
                        <AppIcon name="doc" size={20} tintColor={textSecondary} />
                      </View>
                    )}
                    <View style={styles.attachmentThumbBadge}>
                      <Text style={styles.attachmentThumbBadgeText} numberOfLines={1}>
                        {extension || file.originalName}
                      </Text>
                    </View>
                    <Pressable
                      accessibilityLabel={t.notes.editor.removeFile(file.originalName)}
                      accessibilityRole="button"
                      hitSlop={6}
                      onPress={() => {
                        void handleDetach(file.id);
                      }}
                      style={styles.attachmentThumbRemove}
                    >
                      <AppIcon name="xmark" size={10} tintColor={scrimForeground} />
                    </Pressable>
                  </View>
                );
              })}
            </ScrollView>
          </View>
        ) : null}
      </KeyboardAwareScrollView>

      {isEnhanceOpen ? (
        <KeyboardStickyView style={styles.enhanceTray}>
          <InlineEnhanceTray
            instruction={enhanceInstruction}
            onInstructionChange={setEnhanceInstruction}
            onPresetSelect={(instruction) => {
              void runEnhance({
                instruction,
                text: store.get().content,
                onEnhanced: handleEnhanced,
              });
            }}
            onCancel={handleToggleEnhance}
            onConfirm={() => {
              void runEnhance({ text: store.get().content, onEnhanced: handleEnhanced });
            }}
            isEnhancing={isEnhancing}
            error={enhanceError}
          />
        </KeyboardStickyView>
      ) : null}

      <NoteToolbar
        disabled={!isBodyFocused}
        visible={isBodyFocused || isTitleFocused}
        onAction={(command) =>
          commitDraft(
            {
              title: store.get().title,
              content: formatting.applyFormat(store.get().content, command),
            },
            { pushToInput: true },
          )
        }
      />
    </>
  );
}

interface NoteMetaProps {
  dateline: string;
  onRetry: () => void;
  saveIndicator: ReturnType<typeof useSaveIndicator>;
  store: NoteDraftStore;
}

// The line under the title. It is the only part of the editor that follows the text as it is typed,
// and it does so from a summary that refreshes a few times a second, not on every keystroke.
const NoteMeta = memo(function NoteMeta({
  dateline,
  onRetry,
  saveIndicator,
  store,
}: NoteMetaProps) {
  const styles = useNoteScreenStyles();
  const { length, readMinutes, wordCount } = useNoteDraftSummary(store);

  return (
    <>
      <View style={styles.metaRow}>
        <Text style={styles.metaText}>{dateline}</Text>
        {wordCount > 0 ? (
          <>
            <Text style={styles.metaSeparator}>·</Text>
            <Text style={styles.metaText}>{t.notes.editor.wordCount(wordCount)}</Text>
            <Text style={styles.metaSeparator}>·</Text>
            <Text style={styles.metaText}>{t.notes.editor.readTime(readMinutes)}</Text>
          </>
        ) : null}
        {saveIndicator === 'offline' ? (
          <Text style={[styles.saveMessage, styles.saveMessageOffline]}>
            {t.notes.editor.statusOffline}
          </Text>
        ) : null}
        {saveIndicator === 'error' ? (
          <>
            <Text style={[styles.saveMessage, styles.saveMessageError]}>
              {t.notes.editor.statusNotSaved}
            </Text>
            <Pressable
              accessibilityLabel={t.notes.editor.statusRetry}
              accessibilityRole="button"
              hitSlop={8}
              onPress={onRetry}
              testID="note-save-retry"
            >
              <Text style={[styles.saveMessage, styles.saveMessageUnderline]}>
                {t.notes.editor.statusRetry}
              </Text>
            </Pressable>
          </>
        ) : null}
      </View>

      {length >= LIMIT_HINT_FROM ? (
        <Text style={styles.metaText}>
          {t.notes.editor.charactersLeft(NOTE_CONTENT_LIMIT - length)}
        </Text>
      ) : null}
    </>
  );
});

function markdownStyles(mdColors: Record<string, string>, codeRadius: number) {
  return {
    body: { color: mdColors['foreground'], fontSize: 17, lineHeight: 28 },
    heading1: {
      color: mdColors['foreground'],
      fontSize: 24,
      fontWeight: '600' as const,
      marginTop: 12,
    },
    heading2: {
      color: mdColors['foreground'],
      fontSize: 20,
      fontWeight: '600' as const,
      marginTop: 10,
    },
    heading3: {
      color: mdColors['foreground'],
      fontSize: 18,
      fontWeight: '600' as const,
      marginTop: 8,
    },
    strong: { color: mdColors['foreground'], fontWeight: '600' as const },
    em: { color: mdColors['foreground'], fontStyle: 'italic' as const },
    link: { color: mdColors.primary, textDecorationLine: 'underline' as const },
    bullet_list: { marginVertical: 6 },
    ordered_list: { marginVertical: 6 },
    code_inline: {
      color: mdColors['foreground'],
      backgroundColor: mdColors['popover'],
      borderRadius: 4,
      fontFamily: fontFamilies.mono,
      paddingHorizontal: 4,
    },
    code_block: {
      color: mdColors['foreground'],
      backgroundColor: mdColors['popover'],
      borderRadius: codeRadius,
      fontFamily: fontFamilies.mono,
      padding: 12,
    },
    fence: {
      color: mdColors['foreground'],
      backgroundColor: mdColors['popover'],
      borderRadius: codeRadius,
      fontFamily: fontFamilies.mono,
      padding: 12,
    },
    blockquote: {
      color: mdColors['muted-foreground'],
      backgroundColor: 'transparent',
      borderColor: mdColors['border'],
      borderLeftWidth: 3,
      marginVertical: 6,
      paddingLeft: 12,
    },
    hr: { backgroundColor: mdColors['border'], height: 1, marginVertical: 12 },
  };
}
