import { queryKeys, useApiClient } from '@hominem/rpc/react';
import { useQueryClient } from '@tanstack/react-query';
import { CircleDollarSign, Ellipsis, LoaderCircle, Trash2 } from 'lucide-react';
import { useState } from 'react';

import { Button } from '~/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '~/components/ui/dropdown-menu';
import { throwIfFailed } from '~/hooks/use-tasks';

import { ChatCostDialog } from './chat-cost-breakdown';
import { useChatShell } from './chat-shell-context';

export function ChatConversationMenu({
  chatId,
  revision = 0,
}: {
  chatId?: string;
  revision?: number;
}) {
  const client = useApiClient();
  const queryClient = useQueryClient();
  const shell = useChatShell();
  const [costOpen, setCostOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const hasConversation = Boolean(chatId);

  const deleteConversation = async () => {
    if (!chatId || !window.confirm('Delete this conversation?')) return;
    setDeleting(true);
    setError(null);
    try {
      const response = await client.api.chats[':id'].archive.$post({
        param: { id: chatId },
      });
      await throwIfFailed(response, 'Could not delete conversation.');
      shell?.onDeleted(chatId);
      await queryClient.invalidateQueries({ queryKey: queryKeys.inbox.sidebar() });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not delete conversation.');
    } finally {
      setDeleting(false);
    }
  };

  return (
    <>
      <div className="flex items-center gap-2">
        {error ? (
          <span className="text-xs text-destructive-text" role="alert">
            {error}
          </span>
        ) : null}
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              aria-label="Conversation actions"
              className="rounded-full bg-card shadow-sm"
              disabled={deleting}
              size="icon"
              title="Conversation actions"
              variant="outline"
            >
              {deleting ? (
                <LoaderCircle aria-hidden="true" className="animate-spin" />
              ) : (
                <Ellipsis aria-hidden="true" />
              )}
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-44" sideOffset={6}>
            <DropdownMenuItem
              disabled={!hasConversation}
              onSelect={() => {
                if (hasConversation) setCostOpen(true);
              }}
            >
              <CircleDollarSign aria-hidden="true" />
              Cost
            </DropdownMenuItem>
            <DropdownMenuItem
              disabled={!hasConversation || deleting}
              onSelect={() => {
                void deleteConversation();
              }}
              variant="destructive"
            >
              <Trash2 aria-hidden="true" />
              Delete
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
      {chatId ? (
        <ChatCostDialog
          chatId={chatId}
          onOpenChange={setCostOpen}
          open={costOpen}
          revision={revision}
        />
      ) : null}
    </>
  );
}
