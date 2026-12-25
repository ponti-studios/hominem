import { queryKeys, useApiClient } from '@hominem/rpc/react';
import { useQueryClient } from '@tanstack/react-query';
import { CircleDollarSign, Ellipsis, LoaderCircle, Pencil, Trash2 } from 'lucide-react';
import { useState, type FormEvent } from 'react';

import { Button } from '~/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '~/components/ui/dialog';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '~/components/ui/dropdown-menu';
import { Input } from '~/components/ui/input';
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
  const [renameOpen, setRenameOpen] = useState(false);
  const [renameTitle, setRenameTitle] = useState('');
  const [renameError, setRenameError] = useState<string | null>(null);
  const [renaming, setRenaming] = useState(false);

  const hasConversation = Boolean(chatId);
  const currentChat = shell?.list.find((chat) => chat.id === chatId);

  const renameConversation = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!chatId) return;
    const title = renameTitle.trim();
    if (!title) {
      setRenameError('Enter a conversation title.');
      return;
    }
    setRenaming(true);
    setRenameError(null);
    try {
      const response = await client.api.chats[':id'].$patch({
        param: { id: chatId },
        json: { title },
      });
      await throwIfFailed(response, 'Could not rename conversation.');
      shell?.onRenamed(chatId, title);
      setRenameOpen(false);
    } catch (cause) {
      setRenameError(cause instanceof Error ? cause.message : 'Could not rename conversation.');
    } finally {
      setRenaming(false);
    }
  };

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
              disabled={!currentChat}
              onSelect={() => {
                if (!currentChat) return;
                setRenameTitle(currentChat.title);
                setRenameError(null);
                setRenameOpen(true);
              }}
            >
              <Pencil aria-hidden="true" />
              Rename
            </DropdownMenuItem>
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
      <Dialog
        onOpenChange={(open) => {
          if (!renaming) setRenameOpen(open);
        }}
        open={renameOpen}
      >
        <DialogContent className="gap-4">
          <form className="grid gap-4" onSubmit={renameConversation}>
            <DialogHeader>
              <DialogTitle>Rename conversation</DialogTitle>
              <DialogDescription>Give this conversation a clearer title.</DialogDescription>
            </DialogHeader>
            <div className="grid gap-2">
              <Input
                aria-label="Conversation title"
                autoFocus
                maxLength={120}
                onChange={(event) => {
                  setRenameTitle(event.target.value);
                  setRenameError(null);
                }}
                value={renameTitle}
              />
              {renameError ? (
                <p className="text-xs text-destructive-text" role="alert">
                  {renameError}
                </p>
              ) : null}
            </div>
            <DialogFooter>
              <Button
                disabled={renaming}
                onClick={() => setRenameOpen(false)}
                type="button"
                variant="outline"
              >
                Cancel
              </Button>
              <Button disabled={renaming || !renameTitle.trim()} type="submit">
                {renaming ? 'Saving…' : 'Save'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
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
