import { Pin, Plus, Search } from 'lucide-react';

import { ChatStateArt } from '~/components/chat/chat-state';
import { usePinChat, usePinnedChatIds } from '~/hooks/use-chat-pins';
import { cn } from '~/lib/utils';

import { useChatShell, type ChatSummary } from './chat-shell-context';

const CONVERSATION_GROUPS = ['Today', 'Yesterday', 'Previous 7 days', 'Older'] as const;

function conversationGroup(updatedAt: string | undefined) {
  if (!updatedAt) return 'Older';
  const date = new Date(updatedAt);
  if (Number.isNaN(date.getTime())) return 'Older';
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const day = new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
  const days = Math.round((today - day) / 86_400_000);
  if (days <= 0) return 'Today';
  if (days === 1) return 'Yesterday';
  if (days < 7) return 'Previous 7 days';
  return 'Older';
}

function ConversationRow({
  chat,
  active,
  pinned,
  pinPending,
  onSelect,
  onTogglePin,
}: {
  chat: ChatSummary;
  active: boolean;
  pinned: boolean;
  pinPending: boolean;
  onSelect: () => void;
  onTogglePin: () => void;
}) {
  return (
    <div
      className={cn(
        'group flex items-center rounded-lg transition-colors',
        active ? 'bg-secondary' : 'hover:bg-secondary/50',
      )}
    >
      <button
        type="button"
        aria-current={active ? 'page' : undefined}
        onClick={onSelect}
        className={cn(
          'min-w-0 flex-1 truncate rounded-lg px-3 py-2 text-left text-sm transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground',
          active
            ? 'font-medium text-foreground'
            : 'text-muted-foreground group-hover:text-foreground',
        )}
      >
        {chat.title}
      </button>
      <button
        type="button"
        aria-label={pinned ? `Unpin ${chat.title}` : `Pin ${chat.title}`}
        title={pinned ? 'Unpin conversation' : 'Pin conversation'}
        disabled={pinPending}
        onClick={onTogglePin}
        className={cn(
          'mr-1 flex size-8 shrink-0 items-center justify-center rounded-lg text-muted-foreground transition hover:bg-muted hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground disabled:opacity-50',
          pinned
            ? 'text-foreground'
            : 'opacity-100 md:opacity-0 md:group-hover:opacity-100 md:group-focus-within:opacity-100',
        )}
      >
        <Pin aria-hidden className={cn('size-3.5', pinned && 'fill-current')} />
      </button>
    </div>
  );
}

/** Searchable, date-grouped conversation list shared by the desktop rail and mobile sheet. */
export function ChatConversationList({ onNavigate }: { onNavigate?: () => void }) {
  const shell = useChatShell();
  const { pinnedIds } = usePinnedChatIds();
  const pinChat = usePinChat();
  if (!shell) return null;
  const { list, loadingList, listError, selected, createdId, query, setQuery } = shell;
  const activeChatId = selected ?? createdId;
  const normalizedQuery = query.trim().toLowerCase();
  const visibleChats = list.filter(
    (chat) => !normalizedQuery || chat.title.toLowerCase().includes(normalizedQuery),
  );
  const visibleById = new Map(visibleChats.map((chat) => [chat.id, chat]));
  const pinnedChats = pinnedIds.flatMap((id) => {
    const chat = visibleById.get(id);
    return chat ? [chat] : [];
  });
  const pinnedChatIds = new Set(pinnedChats.map((chat) => chat.id));
  const unpinnedChats = visibleChats.filter((chat) => !pinnedChatIds.has(chat.id));
  const conversationGroups = CONVERSATION_GROUPS.flatMap((label) => {
    const chats = unpinnedChats.filter((chat) => conversationGroup(chat.updatedAt) === label);
    return chats.length > 0 ? [{ label, chats }] : [];
  });
  const noMatches = pinnedChats.length === 0 && conversationGroups.length === 0;

  const togglePin = (chat: ChatSummary, pinned: boolean) => {
    pinChat.mutate({
      id: chat.id,
      title: chat.title,
      updatedAt: chat.updatedAt,
      pinned,
    });
  };

  const renderRow = (chat: ChatSummary, pinned: boolean) => (
    <ConversationRow
      key={chat.id}
      chat={chat}
      active={activeChatId === chat.id}
      pinned={pinned}
      pinPending={pinChat.isPending}
      onSelect={() => {
        shell.selectChat(chat.id);
        onNavigate?.();
      }}
      onTogglePin={() => togglePin(chat, !pinned)}
    />
  );

  return (
    <>
      <div className="mb-3 flex items-center justify-between gap-2">
        <h2 className="text-sm font-semibold">Conversations</h2>
        <button
          type="button"
          onClick={() => {
            shell.startNewChat();
            onNavigate?.();
          }}
          className="flex items-center gap-1 rounded-lg px-2 py-1 text-sm hover:bg-muted"
        >
          <Plus className="size-4" /> New
        </button>
      </div>
      <div className="relative mb-3">
        <Search
          aria-hidden
          className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground"
        />
        <input
          aria-label="Search conversations"
          className="h-9 w-full rounded-lg border border-border bg-background pr-2 pl-8 text-sm outline-none placeholder:text-muted-foreground focus:border-ring"
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Search conversations"
          value={query}
        />
      </div>
      <div className="conversation-scroll min-h-0 flex-1 space-y-3 overflow-y-auto overscroll-contain pr-1">
        {loadingList && (
          <div className="chat-state-enter flex items-center gap-1 px-2 text-sm text-muted-foreground">
            <ChatStateArt compact state="loading" />
            Loading conversations…
          </div>
        )}
        {listError && (
          <div className="px-2 text-sm" role="alert">
            Could not load conversations.{' '}
            <button type="button" className="underline" onClick={shell.retryList}>
              Retry
            </button>
          </div>
        )}
        {pinChat.isError && (
          <p className="px-2 text-sm" role="alert">
            Could not update pinned conversations.
          </p>
        )}
        {!loadingList && !listError && list.length === 0 && (
          <p className="px-2 text-sm text-muted-foreground">No conversations yet.</p>
        )}
        {!loadingList && !listError && list.length > 0 && noMatches && (
          <p className="px-2 text-sm text-muted-foreground">No conversations match.</p>
        )}
        {!loadingList && !listError && pinnedChats.length > 0 && (
          <div>
            <p className="px-2 pb-1 font-mono text-[10px] tracking-[0.14em] text-muted-foreground uppercase">
              Pinned
            </p>
            <div className="space-y-0.5">{pinnedChats.map((chat) => renderRow(chat, true))}</div>
          </div>
        )}
        {!loadingList &&
          !listError &&
          conversationGroups.map((group) => (
            <div key={group.label}>
              <p className="px-2 pb-1 font-mono text-[10px] tracking-[0.14em] text-muted-foreground uppercase">
                {group.label}
              </p>
              <div className="space-y-0.5">{group.chats.map((chat) => renderRow(chat, false))}</div>
            </div>
          ))}
      </div>
    </>
  );
}
