import type { ChatMessageItem } from '@hominem/chat';
import { useRouter } from 'expo-router';
import { Alert } from 'react-native';

import { buildNoteDraft } from '~/components/chat/build-note-draft';
import type { ChatActionsItem, ChatActionsSection } from '~/components/chat/chat-actions-sheet';
import { buildConversationActionsModel } from '~/components/chat/conversation-actions.model';
import { useChatArchiveAction } from '~/hooks/use-chat-archive-action';
import { NEW_NOTE_ROUTE } from '~/services/navigation/routes';
import { setChatNoteSeed } from '~/services/notes/chat-note-seed';
import t from '~/translations';

function getConversationActionIcon(kind: string, type?: string): ChatActionsItem['icon'] {
  if (kind === 'search') {
    return 'magnifyingglass';
  }
  if (kind === 'toggle-debug') {
    return 'ladybug';
  }
  if (kind === 'export') {
    return 'square.and.arrow.up';
  }
  if (kind === 'settings') {
    return 'slider.horizontal.3';
  }
  if (kind === 'sources') {
    return 'doc.text.magnifyingglass';
  }
  if (kind === 'archive') {
    return 'archivebox';
  }
  if (type === 'note') {
    return 'doc.text';
  }
  if (type === 'task') {
    return 'checkmark.circle';
  }
  return 'ellipsis.circle';
}

interface ChatActionsMenuInput {
  chatId: string;
  messages: ChatMessageItem[];
  isConversationGone: boolean;
  canTransform: boolean;
  showDebug: boolean;
  onChatArchive: () => void;
  onExportChat: () => void;
  onOpenSearch: () => void;
  onToggleDebug: () => void;
}

// Builds the sections the designed `ActionMenu` renders from the shared
// conversation-actions model.
export function useChatActionsMenu({
  chatId,
  messages,
  isConversationGone,
  canTransform,
  showDebug,
  onChatArchive,
  onExportChat,
  onOpenSearch,
  onToggleDebug,
}: ChatActionsMenuInput): ChatActionsSection[] {
  const router = useRouter();
  const { handleArchiveChat, isArchiving } = useChatArchiveAction({ chatId, onChatArchive });
  const conversationActions = buildConversationActionsModel({
    canTransform,
    isArchiving,
    showDebug,
  });

  const transformToNote = () => {
    const draft = buildNoteDraft(messages);
    if (draft.transcript.trim().length === 0) {
      Alert.alert(t.chat.noteDraft.emptyChat);
      return;
    }
    // The note editor writes the note from this chat; see use-chat-note-draft.
    setChatNoteSeed({ transcript: draft.transcript, title: draft.title });
    router.push(NEW_NOTE_ROUTE);
  };

  const sections = isConversationGone ? [] : conversationActions;
  return sections.map((section) => ({
    key: section.title,
    title: section.title,
    items: section.items.map((item): ChatActionsItem => {
      const key = item.type ? `${item.kind}:${item.type}` : item.kind;
      const icon = getConversationActionIcon(item.kind, item.type);
      const base = { key, label: item.label, icon };
      switch (item.kind) {
        case 'search':
          return { ...base, onPress: onOpenSearch };
        case 'toggle-debug':
          return { ...base, isOn: showDebug, onPress: onToggleDebug };
        case 'export':
          return { ...base, onPress: onExportChat };
        case 'settings':
          return { ...base, opens: 'settings', onPress: () => {} };
        case 'sources':
          return { ...base, opens: 'sources', onPress: () => {} };
        case 'transform':
          return {
            ...base,
            onPress: () => {
              if (item.type === 'note') {
                transformToNote();
              }
            },
          };
        default:
          return { ...base, destructive: true, disabled: isArchiving, onPress: handleArchiveChat };
      }
    }),
  }));
}
