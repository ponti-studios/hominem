export const queryKeys = {
  inbox: {
    all: ['inbox'] as const,
    pages: () => ['inbox', 'pages'] as const,
    page: (options: Record<string, unknown>) => ['inbox', 'pages', options] as const,
    sidebar: () => ['inbox', 'sidebar'] as const,
  },

  notes: {
    all: ['notes'] as const,
    detail: (id: string) => ['notes', 'detail', id] as const,
    search: (query: string) => ['notes', 'search', query] as const,
  },

  chats: {
    all: ['chats'] as const,
    list: ['chats', 'list'] as const,
    page: (options: { cursor?: string | null; includeArchived?: boolean; limit: number }) =>
      ['chats', 'list', 'page', options] as const,
    detail: (chatId: string) => ['chats', 'detail', chatId] as const,
    messages: (chatId: string, limit = 50) => ['chats', 'messages', { chatId, limit }] as const,
    messageSearch: (chatId: string, query: string) =>
      ['chats', 'messages', 'search', { chatId, query }] as const,
    usage: (chatId: string) => ['chats', 'usage', chatId] as const,
    sessions: ['chats', 'sessions'] as const,
    archived: ['chats', 'archived'] as const,
  },

  files: {
    all: ['files'] as const,
    list: ['files', 'list'] as const,
    detail: (fileId: string) => ['files', 'detail', fileId] as const,
  },

  tasks: {
    all: ['tasks'] as const,
    detail: (id: string) => ['tasks', 'detail', id] as const,
  },

  usage: {
    report: ['usage', 'report'] as const,
    monthly: ['usage', 'monthly'] as const,
  },
} as const;

export type QueryKeys = typeof queryKeys;
