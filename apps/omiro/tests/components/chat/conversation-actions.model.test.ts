import { describe, expect, it } from 'vitest';

import { buildConversationActionsModel } from '~/components/chat/conversation-actions.model';
import t from '~/translations';

describe('conversation actions model', () => {
  it('offers chat export alongside the conversation actions', () => {
    const sections = buildConversationActionsModel({
      canTransform: true,
      isArchiving: false,
      showDebug: false,
    });
    const actions = sections.flatMap((section) => section.items);

    expect(actions).toContainEqual({ kind: 'export', label: t.chat.actions.exportChat });
  });

  it('keeps export available even when there is nothing to transform', () => {
    const sections = buildConversationActionsModel({
      canTransform: false,
      isArchiving: false,
      showDebug: true,
    });
    const actions = sections.flatMap((section) => section.items);

    expect(actions.map((action) => action.kind)).toEqual([
      'search',
      'toggle-debug',
      'export',
      'settings',
      'sources',
      'cost',
      'archive',
    ]);
  });
});
