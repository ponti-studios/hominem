import { Plus, Search } from 'lucide-react';

import { ChatStateArt } from '~/components/chat/chat-state';

import { useChatShell } from './chat-shell-context';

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

/** Searchable, date-grouped conversation list shared by the desktop rail and mobile sheet. */
export function ChatConversationList({ onNavigate }: { onNavigate?: () => void }) {
  const shell = useChatShell();
  if (!shell) return null;
  const { list, loadingList, listError, selected, createdId, query, setQuery } = shell;
  const normalizedQuery = query.trim().toLowerCase();
  const visibleChats = list.filter(
    (chat) => !normalizedQuery || chat.title.toLowerCase().includes(normalizedQuery),
  );
  const conversationGroups = CONVERSATION_GROUPS.flatMap((label) => {
    const chats = visibleChats.filter((chat) => conversationGroup(chat.updatedAt) === label);
    return chats.length > 0 ? [{ label, chats }] : [];
  });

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
        {!loadingList && !listError && list.length === 0 && (
          <p className="px-2 text-sm text-muted-foreground">No conversations yet.</p>
        )}
        {!loadingList && !listError && list.length > 0 && conversationGroups.length === 0 && (
          <p className="px-2 text-sm text-muted-foreground">No conversations match.</p>
        )}
        {conversationGroups.map((group) => (
          <div key={group.label}>
            <p className="px-2 pb-1 font-mono text-[10px] tracking-[0.14em] text-muted-foreground uppercase">
              {group.label}
            </p>
            <div className="space-y-0.5">
              {group.chats.map((chat) => (
                <button
                  key={chat.id}
                  type="button"
                  aria-current={(selected ?? createdId) === chat.id ? 'page' : undefined}
                  onClick={() => {
                    shell.selectChat(chat.id);
                    onNavigate?.();
                  }}
                  className={`w-full truncate rounded-lg px-3 py-2 text-left text-sm transition-colors ${
                    (selected ?? createdId) === chat.id
                      ? 'bg-secondary font-medium text-foreground'
                      : 'text-muted-foreground hover:bg-secondary/50 hover:text-foreground'
                  }`}
                >
                  {chat.title}
                </button>
              ))}
            </div>
          </div>
        ))}
      </div>
    </>
  );
}
