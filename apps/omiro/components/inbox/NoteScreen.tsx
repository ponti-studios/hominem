import { parseInboxTimestamp } from '@hominem/chat';
import type { Note } from '@hominem/rpc/types';
import { Image } from 'expo-image';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Alert,
  FlatList,
  Keyboard,
  Pressable,
  RefreshControl,
  ScrollView,
  Text,
  View,
} from 'react-native';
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
import { AppText } from '~/components/ui/app-text';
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
import { type SaveIndicator, useSaveIndicator } from '~/hooks/use-save-indicator';
import { useRetrySaveOnReconnect } from '~/hooks/use-save-retry';
import { useInlineEnhance } from '~/services/ai';
import { isNotFoundError } from '~/services/api/is-not-found-error';
import { normalizeChatTitle, useAddChatSource, useStartChat } from '~/services/chat';
import { isOfflineUnavailable } from '~/services/chat/chat-errors';
import { useIsPinned, usePin } from '~/services/inbox/use-sidebar';
import {
  clearLastThread,
  clearResumeTarget,
  writeResumeTarget,
} from '~/services/navigation/launch-state';
import {
  getAddNoteToCollectionRoute,
  getContentRoute,
  NEW_CHAT_ROUTE,
} from '~/services/navigation/routes';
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
    divider: { height: 1, backgroundColor: theme.colors.border, marginBottom: 20 },
    undoRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 12 },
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
  noteId: string;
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

export function NoteScreen() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const router = useRouter();
  const noteId = String(id ?? '');
  const [session, setSession] = useState(() => startSession(noteId));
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

  const leaveNote = useCallback(() => {
    clearLastThread(noteId);
    router.replace(NEW_CHAT_ROUTE);
  }, [noteId, router]);

  const handleDeleteNote = useCallback(() => {
    Alert.alert(t.inbox.item.deleteNote.title, t.inbox.item.deleteNote.message, [
      { text: t.inbox.item.deleteNote.cancel, style: 'cancel' },
      {
        text: t.inbox.item.deleteNote.confirm,
        style: 'destructive',
        onPress: () => {
          deleteNote(undefined, {
            onSuccess: leaveNote,
          });
        },
      },
    ]);
  }, [deleteNote, leaveNote]);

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
            // The app opens on the last note, so one that is gone must not be opened again.
            action={
              isNotFoundError(error)
                ? { label: t.chat.goBack, onPress: leaveNote }
                : {
                    label: t.notes.editor.loadErrorRetry,
                    onPress: () => {
                      void refetch();
                    },
                  }
            }
            icon="arrow.clockwise.circle"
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

type NoteScreenStyles = ReturnType<typeof useNoteScreenStyles>;
type ChatNoteDraft = ReturnType<typeof useChatNoteDraft>;

function resolveSaveIndicatorLabel(indicator: SaveIndicator) {
  if (indicator === 'saving') {
    return t.notes.editor.statusSaving;
  }
  if (indicator === 'saved') {
    return t.notes.editor.statusSaved;
  }
  if (indicator === 'offline') {
    return t.notes.editor.statusOffline;
  }
  if (indicator === 'error') {
    return t.notes.editor.statusNotSaved;
  }
  return undefined;
}

function useNoteStartChat({
  closeEnhance,
  fileIds,
  flushSave,
  noteId,
  router,
  store,
}: {
  closeEnhance: () => void;
  fileIds: string[];
  flushSave: ReturnType<typeof useNoteEditor>['flushSave'];
  noteId: string;
  router: ReturnType<typeof useRouter>;
  store: ReturnType<typeof createNoteDraftStore>;
}) {
  const { startChat, isStartingChat } = useStartChat();
  const { mutateAsync: addChatSource } = useAddChatSource();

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
        onAccepted: (event) => router.push(getContentRoute('chat', event.payload.chatId)),
      });
      await addChatSource({ chatId, noteId });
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
    noteId,
    router,
    startChat,
    store,
  ]);

  return { handleStartChat, isStartingChat };
}

function NoteActionsMenu({
  isPinned,
  isStartingChat,
  onClose,
  onCollect,
  onDeleteNote,
  onExportPdf,
  onStartChat,
  onToggleEnhance,
  onTogglePin,
  visible,
}: {
  isPinned: boolean;
  isStartingChat: boolean;
  onClose: () => void;
  onCollect: () => void;
  onDeleteNote: () => void;
  onExportPdf: () => void;
  onStartChat: () => void;
  onToggleEnhance: () => void;
  onTogglePin: () => void;
  visible: boolean;
}) {
  return (
    <ActionMenu
      onClose={onClose}
      sections={[
        {
          key: 'note',
          items: [
            {
              key: 'pin',
              icon: isPinned ? 'pin.slash' : 'pin',
              label: isPinned ? t.sidebar.unpin : t.sidebar.pin,
              onPress: onTogglePin,
            },
            {
              key: 'enhance',
              icon: 'sparkles',
              label: t.enhance.confirm,
              onPress: onToggleEnhance,
            },
            {
              key: 'start-chat',
              disabled: isStartingChat,
              icon: 'bubble.left',
              label: t.notes.editor.startChat,
              onPress: onStartChat,
            },
            {
              key: 'collect',
              icon: 'square.stack',
              label: t.notes.editor.addToCollection,
              onPress: onCollect,
            },
            {
              key: 'export-pdf',
              icon: 'square.and.arrow.up',
              label: t.notes.editor.exportPdf,
              onPress: onExportPdf,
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
      visible={visible}
    />
  );
}

function NoteEditorHeader({
  actionsOpen,
  hasSavedNote,
  isPinned,
  isPreviewing,
  isStartingChat,
  onCloseActions,
  onCollect,
  onDeleteNote,
  onExportPdf,
  onOpenActions,
  onStartChat,
  onToggleEnhance,
  onTogglePreview,
  onTogglePin,
  saveIndicator,
  saveIndicatorLabel,
}: {
  actionsOpen: boolean;
  hasSavedNote: boolean;
  isPinned: boolean;
  isPreviewing: boolean;
  isStartingChat: boolean;
  onCloseActions: () => void;
  onCollect: () => void;
  onDeleteNote: () => void;
  onExportPdf: () => void;
  onOpenActions: () => void;
  onStartChat: () => void;
  onToggleEnhance: () => void;
  onTogglePreview: () => void;
  onTogglePin: () => void;
  saveIndicator: SaveIndicator;
  saveIndicatorLabel?: string;
}) {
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
                onPress={onTogglePreview}
                testID="note-preview-toggle"
                variant="plain"
              >
                <AppIcon name={isPreviewing ? 'pencil' : 'eye'} size={20} />
              </IconButton>
              {hasSavedNote ? (
                <IconButton
                  accessibilityLabel={t.notes.editor.actionsLabel}
                  onPress={onOpenActions}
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
      <NoteActionsMenu
        isPinned={isPinned}
        isStartingChat={isStartingChat}
        onClose={onCloseActions}
        onCollect={onCollect}
        onDeleteNote={onDeleteNote}
        onExportPdf={onExportPdf}
        onStartChat={onStartChat}
        onToggleEnhance={onToggleEnhance}
        onTogglePin={onTogglePin}
        visible={actionsOpen}
      />
    </>
  );
}

function AttachmentThumb({
  file,
  onDetach,
}: {
  file: Note['files'][number];
  onDetach: (fileId: string) => void;
}) {
  const styles = useNoteScreenStyles();
  const { foreground, mutedForeground: textSecondary, scrimForeground } = useAppTheme().colors;
  const isImage = file.mimetype.startsWith('image/');
  const extension = file.originalName.split('.').pop()?.toUpperCase() ?? '';

  return (
    <View style={styles.attachmentThumb}>
      {isImage ? (
        <Image source={{ uri: file.url }} style={styles.attachmentThumbImage} contentFit="cover" />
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
        onPress={() => onDetach(file.id)}
        style={styles.attachmentThumbRemove}
      >
        <AppIcon name="xmark" size={10} tintColor={scrimForeground ?? foreground} />
      </Pressable>
    </View>
  );
}

function NoteAttachments({
  files,
  onDetach,
}: {
  files: Note['files'];
  onDetach: (fileId: string) => void;
}) {
  const styles = useNoteScreenStyles();
  const renderItem = useCallback(
    ({ item }: { item: Note['files'][number] }) => (
      <AttachmentThumb file={item} onDetach={onDetach} />
    ),
    [onDetach],
  );
  if (files.length === 0) {
    return null;
  }
  return (
    <View style={styles.attachmentsSection}>
      <Text style={styles.attachmentsHeader}>{t.notes.editor.attachments}</Text>
      <FlatList
        horizontal
        data={files}
        keyExtractor={(file) => file.id}
        renderItem={renderItem}
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.attachmentsStrip}
      />
    </View>
  );
}

function NoteWritingPlaceholder({ styles }: { styles: NoteScreenStyles }) {
  return (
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
  );
}

function NoteUndoAction({ onUndo, styles }: { onUndo: () => void; styles: NoteScreenStyles }) {
  return (
    <View style={styles.undoRow}>
      <Pressable
        accessibilityLabel={t.notes.editor.undoEnhance}
        accessibilityRole="button"
        hitSlop={8}
        onPress={onUndo}
        testID="note-undo-enhance"
      >
        <AppText variant="caption1" tone="primaryText">
          {t.notes.editor.undoEnhance}
        </AppText>
      </Pressable>
    </View>
  );
}

function NoteChatDraftError({
  message,
  onRetry,
  styles,
}: {
  message: string;
  onRetry: () => void;
  styles: NoteScreenStyles;
}) {
  return (
    <View style={styles.undoRow}>
      <Text style={styles.saveMessageError}>{message}</Text>
      <Pressable
        accessibilityLabel={t.chat.noteDraft.retry}
        accessibilityRole="button"
        hitSlop={8}
        onPress={onRetry}
        testID="note-draft-retry"
      >
        <AppText variant="caption1" tone="primaryText">
          {t.chat.noteDraft.retry}
        </AppText>
      </Pressable>
    </View>
  );
}

function NotePreviewContent({
  content,
  markdownColors,
  styles,
}: {
  content: string;
  markdownColors: Record<string, string>;
  styles: NoteScreenStyles;
}) {
  if (content.trim().length === 0) {
    return <Text style={styles.previewEmptyText}>{t.notes.editor.previewEmpty}</Text>;
  }
  return <Markdown style={markdownStyles(markdownColors, borderRadii.lg)}>{content}</Markdown>;
}

function NoteBodyArea({
  bodyInputStyle,
  chatDraft,
  contentInputRef,
  contentSeed,
  formatting,
  handleContentBlur,
  handleContentChange,
  handleContentFocus,
  handleDetach,
  isPreviewing,
  liveMarkdownStyle,
  markdownColors,
  note,
  onUndoEnhance,
  previewContent,
  primaryColor,
  styles,
  undoContent,
}: {
  bodyInputStyle: object;
  chatDraft: ChatNoteDraft;
  contentInputRef: React.RefObject<NoteBodyInputHandle | null>;
  contentSeed: string;
  formatting: ReturnType<typeof useNoteFormatting>;
  handleContentBlur: () => void;
  handleContentChange: (value: string) => void;
  handleContentFocus: () => void;
  handleDetach: (fileId: string) => void;
  isPreviewing: boolean;
  liveMarkdownStyle: object;
  markdownColors: Record<string, string>;
  note: Note;
  onUndoEnhance: () => void;
  previewContent: string;
  primaryColor: string;
  styles: NoteScreenStyles;
  undoContent: string | null;
}) {
  return (
    <>
      {undoContent !== null ? <NoteUndoAction onUndo={onUndoEnhance} styles={styles} /> : null}
      {chatDraft.phase === 'error' ? (
        <NoteChatDraftError
          message={chatDraft.error ?? ''}
          onRetry={() => {
            void chatDraft.retry();
          }}
          styles={styles}
        />
      ) : null}
      {chatDraft.phase === 'writing' ? (
        <NoteWritingPlaceholder styles={styles} />
      ) : isPreviewing ? (
        <NotePreviewContent
          content={previewContent}
          markdownColors={markdownColors}
          styles={styles}
        />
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
      <NoteAttachments files={note.files} onDetach={handleDetach} />
    </>
  );
}

function NoteTitleField({
  onBlur,
  onChangeText,
  onFocus,
  primaryColor,
  titleInputRef,
  titleSeed,
}: {
  onBlur: () => void;
  onChangeText: (value: string) => void;
  onFocus: () => void;
  primaryColor: string;
  titleInputRef: React.RefObject<NoteTitleInputHandle | null>;
  titleSeed: string;
}) {
  return (
    <NoteTitleInput
      ref={titleInputRef}
      multiline
      focusBorder={false}
      initialText={titleSeed}
      onBlur={onBlur}
      onFocus={onFocus}
      onChangeText={onChangeText}
      placeholder={t.notes.editor.titlePlaceholder}
      scrollEnabled={false}
      selectionColor={primaryColor}
      style={{
        alignSelf: 'stretch',
        color: useAppTheme().colors.foreground,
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
  );
}

function NoteEnhanceTray({
  enhanceError,
  enhanceInstruction,
  isEnhancing,
  onCancel,
  onConfirm,
  onPresetSelect,
  onInstructionChange,
  styles,
}: {
  enhanceError: string | null;
  enhanceInstruction: string;
  isEnhancing: boolean;
  onCancel: () => void;
  onConfirm: () => void;
  onPresetSelect: (instruction: string) => void;
  onInstructionChange: (value: string) => void;
  styles: NoteScreenStyles;
}) {
  return (
    <KeyboardStickyView style={styles.enhanceTray}>
      <InlineEnhanceTray
        instruction={enhanceInstruction}
        onInstructionChange={onInstructionChange}
        onPresetSelect={onPresetSelect}
        onCancel={onCancel}
        onConfirm={onConfirm}
        isEnhancing={isEnhancing}
        error={enhanceError}
      />
    </KeyboardStickyView>
  );
}

function useNoteEditorDraft({
  note,
  save,
  saveStatus,
}: {
  note: Note;
  save: ReturnType<typeof useNoteEditor>['save'];
  saveStatus: ReturnType<typeof useNoteEditor>['saveStatus'];
}) {
  const contentInputRef = useRef<NoteBodyInputHandle>(null);
  const [contentSeed, setContentSeed] = useState(note.content);
  const titleInputRef = useRef<NoteTitleInputHandle>(null);
  const [chatSeed] = useState(() => (note.id === '' ? readChatNoteSeed() : null));
  const [titleSeed] = useState(chatSeed?.title ?? note.title ?? '');
  const hasSavedNote = note.id !== '';
  const [startedEmpty] = useState(!hasSavedNote);
  const [store] = useState(() => createNoteDraftStore({ title: titleSeed, content: note.content }));
  useEffect(() => () => store.dispose(), [store]);
  const [undoContent, setUndoContent] = useState<string | null>(null);

  const serverText = `${note.title ?? ''}\u0000${note.content}`;
  const [seenServerText, setSeenServerText] = useState(serverText);
  const [adoptedServerRev, setAdoptedServerRev] = useState(0);
  if (seenServerText !== serverText) {
    setSeenServerText(serverText);
    const isOurOwnSave =
      note.content.trimEnd() === store.get().content.trimEnd() &&
      (note.title ?? '').trimEnd() === store.get().title.trimEnd();
    if (saveStatus === 'saved' && !isOurOwnSave) {
      store.set({ title: note.title ?? '', content: note.content });
      setAdoptedServerRev((rev) => rev + 1);
    }
  }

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

  useEffect(() => () => clearResumeTarget(), []);

  const fileIds = useMemo(() => note.files.map((file) => file.id), [note.files]);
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
  const handleContentChange = useCallback(
    (value: string) => commitDraft({ title: store.get().title, content: value }),
    [commitDraft, store],
  );

  return {
    chatDraft,
    commitDraft,
    contentInputRef,
    contentSeed,
    fileIds,
    handleContentChange,
    handleTitleChange,
    hasSavedNote,
    setContentSeed,
    setUndoContent,
    store,
    titleInputRef,
    titleSeed,
    undoContent,
  };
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
  const {
    chatDraft,
    commitDraft,
    contentInputRef,
    contentSeed,
    fileIds,
    handleContentChange,
    handleTitleChange,
    hasSavedNote,
    setContentSeed,
    setUndoContent,
    store,
    titleInputRef,
    titleSeed,
    undoContent,
  } = useNoteEditorDraft({ note, save, saveStatus });
  const [isPreviewing, setIsPreviewing] = useState(false);
  const [previewContent, setPreviewContent] = useState('');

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

  const {
    primary: primaryColor,
    foreground: textPrimary,
    mutedForeground: textSecondary,
    border: borderDefault,
    popover,
  } = useAppTheme().colors;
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
  const markdownColors: Record<string, string> = {
    primary: primaryColor,
    foreground: textPrimary,
    'muted-foreground': textSecondary,
    border: borderDefault,
    popover,
  };

  const [isBodyFocused, setIsBodyFocused] = useState(false);
  const handleContentFocus = useCallback(() => {
    setIsBodyFocused(true);
    formatting.onFocus(store.get().content);
  }, [formatting.onFocus, store]);
  const handleContentBlur = useCallback(() => setIsBodyFocused(false), []);
  const [isTitleFocused, setIsTitleFocused] = useState(false);
  const handleTitleFocus = useCallback(() => setIsTitleFocused(true), []);
  const handleTitleBlur = useCallback(() => setIsTitleFocused(false), []);
  const handleDetach = useCallback(
    (fileId: string) => detachFile(fileId, note.files, store.get().title, store.get().content),
    [detachFile, note.files, store],
  );

  const handleToggleEnhance = useCallback(() => {
    if (isEnhanceOpen) {
      closeEnhance();
      requestAnimationFrame(() => contentInputRef.current?.focus());
      return;
    }
    Keyboard.dismiss();
    toggleEnhance();
  }, [closeEnhance, contentInputRef, isEnhanceOpen, toggleEnhance]);

  const handleEnhanced = useCallback(
    (enhanced: string) => {
      setUndoContent(store.get().content);
      commitDraft(
        { title: store.get().title, content: enhanced.slice(0, NOTE_CONTENT_LIMIT) },
        { pushToInput: true },
      );
      requestAnimationFrame(() => contentInputRef.current?.focus());
    },
    [commitDraft, contentInputRef, setUndoContent, store],
  );

  const handleUndoEnhance = useCallback(() => {
    if (undoContent === null) {
      return;
    }
    commitDraft({ title: store.get().title, content: undoContent }, { pushToInput: true });
    setUndoContent(null);
  }, [commitDraft, setUndoContent, store, undoContent]);

  const { handleStartChat, isStartingChat } = useNoteStartChat({
    closeEnhance,
    fileIds,
    flushSave,
    noteId: note.id,
    router,
    store,
  });

  const [showActionsMenu, setShowActionsMenu] = useState(false);
  const isPinned = useIsPinned('note', note.id);
  const { mutate: pin } = usePin();
  const dateline = formatNoteDateline(note);
  const { isOnline } = useNetworkStatus();
  const saveIndicator = useSaveIndicator(saveStatus, isOnline);
  const saveIndicatorLabel = resolveSaveIndicatorLabel(saveIndicator);

  const retrySave = useCallback(() => {
    void flushSave(store.get().title, store.get().content, fileIds).catch(() => undefined);
  }, [fileIds, flushSave, store]);

  useRetrySaveOnReconnect(saveStatus, isOnline, retrySave);

  return (
    <>
      <NoteEditorHeader
        actionsOpen={showActionsMenu}
        hasSavedNote={hasSavedNote}
        isPinned={isPinned}
        isPreviewing={isPreviewing}
        isStartingChat={isStartingChat}
        onCloseActions={() => setShowActionsMenu(false)}
        onCollect={() => router.push(getAddNoteToCollectionRoute(note.id))}
        onDeleteNote={onDeleteNote}
        onExportPdf={() => {
          shareNoteAsPdf(store.get().title, store.get().content).catch(() =>
            Alert.alert(t.notes.editor.exportPdfFailed),
          );
        }}
        onOpenActions={() => setShowActionsMenu(true)}
        onStartChat={() => {
          void handleStartChat();
        }}
        onToggleEnhance={handleToggleEnhance}
        onTogglePin={() => pin({ kind: 'note', id: note.id, pinned: !isPinned })}
        onTogglePreview={() => {
          setContentSeed(store.get().content);
          setPreviewContent(store.get().content);
          setIsPreviewing((current) => !current);
        }}
        saveIndicator={saveIndicator}
        saveIndicatorLabel={saveIndicatorLabel}
      />

      <KeyboardAwareScrollView
        style={styles.editorContainer}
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
        <NoteTitleField
          onBlur={handleTitleBlur}
          onChangeText={handleTitleChange}
          onFocus={handleTitleFocus}
          primaryColor={primaryColor}
          titleInputRef={titleInputRef}
          titleSeed={titleSeed}
        />

        <NoteMeta
          dateline={dateline}
          onRetry={retrySave}
          saveIndicator={saveIndicator}
          store={store}
        />

        <View style={styles.divider} />

        <NoteBodyArea
          bodyInputStyle={bodyInputStyle}
          chatDraft={chatDraft}
          contentInputRef={contentInputRef}
          contentSeed={contentSeed}
          formatting={formatting}
          handleContentBlur={handleContentBlur}
          handleContentChange={handleContentChange}
          handleContentFocus={handleContentFocus}
          handleDetach={handleDetach}
          isPreviewing={isPreviewing}
          liveMarkdownStyle={liveMarkdownStyle}
          markdownColors={markdownColors}
          note={note}
          onUndoEnhance={handleUndoEnhance}
          previewContent={previewContent}
          primaryColor={primaryColor}
          styles={styles}
          undoContent={undoContent}
        />
      </KeyboardAwareScrollView>

      {isEnhanceOpen ? (
        <NoteEnhanceTray
          enhanceError={enhanceError}
          enhanceInstruction={enhanceInstruction}
          isEnhancing={isEnhancing}
          onCancel={handleToggleEnhance}
          onConfirm={() => {
            void runEnhance({ text: store.get().content, onEnhanced: handleEnhanced });
          }}
          onInstructionChange={setEnhanceInstruction}
          onPresetSelect={(instruction) => {
            void runEnhance({
              instruction,
              text: store.get().content,
              onEnhanced: handleEnhanced,
            });
          }}
          styles={styles}
        />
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
        <AppText variant="overline" tone="tertiary">
          {dateline}
        </AppText>
        {wordCount > 0 ? (
          <>
            <AppText variant="overline" tone="border">
              ·
            </AppText>
            <AppText variant="overline" tone="tertiary">
              {t.notes.editor.wordCount(wordCount)}
            </AppText>
            <AppText variant="overline" tone="border">
              ·
            </AppText>
            <AppText variant="overline" tone="tertiary">
              {t.notes.editor.readTime(readMinutes)}
            </AppText>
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
        <AppText variant="overline" tone="tertiary">
          {t.notes.editor.charactersLeft(NOTE_CONTENT_LIMIT - length)}
        </AppText>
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
