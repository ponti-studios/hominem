import type { ArtifactType } from '@hominem/rpc/types';

import t from '~/translations';

type ConversationActionType = ArtifactType;

type ConversationActionKind =
  | 'search'
  | 'toggle-debug'
  | 'export'
  | 'settings'
  | 'sources'
  | 'cost'
  | 'transform'
  | 'archive';

interface ConversationActionItem {
  kind: ConversationActionKind;
  label: string;
  type?: ConversationActionType;
}

export interface ConversationActionSection {
  title: string;
  items: ConversationActionItem[];
}

export interface ConversationActionsModelInput {
  canTransform: boolean;
  isArchiving: boolean;
  showDebug: boolean;
}

const TRANSFORM_ITEMS: { type: ConversationActionType; label: string }[] = [
  { type: 'note', label: t.chat.actions.transformToNote },
];

export function buildConversationActionsModel(
  input: ConversationActionsModelInput,
): ConversationActionSection[] {
  const sections: ConversationActionSection[] = [
    {
      title: t.chat.actions.sectionConversation,
      items: [
        { kind: 'search', label: t.chat.actions.searchMessages },
        {
          kind: 'toggle-debug',
          label: input.showDebug
            ? t.chat.actions.hideDebugMetadata
            : t.chat.actions.showDebugMetadata,
        },
        { kind: 'export', label: t.chat.actions.exportChat },
        { kind: 'settings', label: t.chat.actions.chatSettings },
        { kind: 'sources', label: t.chat.actions.sources },
        { kind: 'cost', label: t.chat.actions.conversationCost },
      ],
    },
  ];

  if (input.canTransform) {
    sections.push({
      title: t.chat.actions.sectionTransform,
      items: TRANSFORM_ITEMS.map(({ type, label }) => ({
        kind: 'transform',
        label,
        type,
      })),
    });
  }

  sections.push({
    title: t.chat.actions.sectionDanger,
    items: [
      {
        kind: 'archive',
        label: input.isArchiving ? t.chat.actions.archiving : t.chat.actions.archiveChat,
      },
    ],
  });

  return sections;
}
