const chatDetail = (chatId: string) => ['chats', 'detail', chatId] as const;

const chatActive = (chatId: string | null) =>
  chatId === null ? (['chats', 'detail', null] as const) : chatDetail(chatId);

interface FinanceTransactionListKeyOptions {
  filters: unknown;
  cursor?: string | undefined;
  limit: number;
}

interface FinanceTagBreakdownKeyOptions {
  from?: string | undefined;
  to?: string | undefined;
  account?: string | undefined;
  tag?: string | undefined;
  limit: number;
  currency?: string | undefined;
}

interface FinanceTopMerchantsKeyOptions {
  from?: string | undefined;
  to?: string | undefined;
  account?: string | undefined;
  tag?: string | undefined;
  limit?: number | undefined;
  currency?: string | undefined;
}

interface FinanceTimeSeriesKeyOptions {
  dateFrom?: string | undefined;
  dateTo?: string | undefined;
  account?: string | undefined;
  tag?: string | undefined;
  includeStats: boolean;
  compareToPrevious: boolean;
  groupBy: 'month' | 'week' | 'day';
  currency?: string | undefined;
}

export const queryKeys = {
  inbox: {
    all: ['inbox'] as const,
    pages: () => ['inbox', 'pages'] as const,
    page: (options: Record<string, unknown>) => ['inbox', 'pages', options] as const,
    sidebar: () => ['inbox', 'sidebar'] as const,
    entities: ['inbox', 'entities'] as const,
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
    detail: chatDetail,
    details: ['chats', 'detail'] as const,
    active: chatActive,
    messages: (chatId: string, limit = 50) => ['chats', 'messages', { chatId, limit }] as const,
    /** Whether a chat has messages older than its latest page. */
    hasEarlier: (chatId: string) => ['chats', 'has-earlier', chatId] as const,
    messageSearch: (chatId: string, query: string) =>
      ['chats', 'messages', 'search', { chatId, query }] as const,
    sources: (chatId: string) => ['chats', 'sources', chatId] as const,
    usage: (chatId: string, revision?: number) =>
      revision === undefined
        ? (['chats', 'usage', chatId] as const)
        : (['chats', 'usage', chatId, revision] as const),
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

  collections: {
    all: ['collections'] as const,
    detail: (id: string) => ['collections', id] as const,
    pages: ['collections', 'pages'] as const,
    membership: ['collections', 'membership'] as const,
  },

  collaborationInvites: {
    all: ['collaboration-invites'] as const,
    collections: ['collaboration-invites', 'collections'] as const,
  },

  capture: {
    detail: (captureId: string) => ['capture', captureId] as const,
  },

  proactivity: {
    overview: ['proactivity', 'overview'] as const,
  },

  health: {
    all: ['health'] as const,
    symptoms: () => ['health', 'symptoms'] as const,
    appointments: () => ['health', 'appointments'] as const,
    kitchen: () => ['health', 'kitchen'] as const,
    weights: () => ['health', 'weights'] as const,
    workouts: () => ['health', 'workouts'] as const,
    healthKitStatus: () => ['health', 'healthkit-status'] as const,
  },

  finance: {
    all: ['finance'] as const,
    accounts: {
      all: ['finance', 'accounts'] as const,
      list: ['finance', 'accounts', 'list'] as const,
      full: ['finance', 'accounts', 'all'] as const,
      detail: (id: string) => ['finance', 'accounts', 'get', id] as const,
      ledger: (id: string) => ['finance', 'accounts', 'ledger', id] as const,
    },
    categories: {
      all: ['finance', 'categories'] as const,
    },
    transactions: {
      all: ['finance', 'transactions'] as const,
      options: ['finance', 'transactions', 'options'] as const,
      list: (options: FinanceTransactionListKeyOptions) =>
        ['finance', 'transactions', 'list', options] as const,
      pages: ['finance', 'transactions', 'pages'] as const,
      paged: (query: Record<string, unknown>) =>
        ['finance', 'transactions', 'pages', query] as const,
      detail: (id: string) => ['finance', 'transactions', 'get', id] as const,
      paletteSearch: (query: string) =>
        ['finance', 'transactions', 'palette-search', query] as const,
    },
    budget: {
      list: ['finance', 'budget', 'list'] as const,
    },
    tags: {
      list: ['finance', 'tags', 'list'] as const,
    },
    rulings: {
      current: ['finance', 'rulings', 'current'] as const,
    },
    analyze: {
      tagBreakdown: (options: FinanceTagBreakdownKeyOptions) =>
        ['finance', 'analyze', 'tag-breakdown', options] as const,
      topMerchants: (options: FinanceTopMerchantsKeyOptions) =>
        ['finance', 'analyze', 'top-merchants', options] as const,
      monthlyStats: (month: string | null | undefined) =>
        ['finance', 'analyze', 'monthly-stats', month] as const,
      spendingTimeSeries: (options: FinanceTimeSeriesKeyOptions) =>
        ['finance', 'analyze', 'spending-time-series', options] as const,
    },
    runway: {
      forecast: ['finance', 'runway-forecast'] as const,
      settings: ['finance', 'runway-settings'] as const,
    },
    affordability: {
      context: ['finance', 'affordability', 'context'] as const,
    },
    transferPairs: ['finance', 'transfer-pairs'] as const,
  },

  places: {
    all: ['places'] as const,
    list: ['places', 'list'] as const,
    lists: ['places', 'lists'] as const,
    detail: (id: string) => ['places', 'detail', id] as const,
    /** Every visits query, so a change to one visit refreshes its place and the history. */
    allVisits: ['places', 'visits'] as const,
    visitHistory: ['places', 'visits', 'history'] as const,
    visits: (id: string) => ['places', 'visits', id] as const,
    receivedInvites: ['places', 'invites', 'received'] as const,
    listInvites: (listId: string) => ['places', 'invites', 'list', listId] as const,
  },

  career: {
    all: ['career'] as const,
    profile: ['career', 'profile'] as const,
    socialLinks: ['career', 'social-links'] as const,
    engagements: {
      list: ['career', 'engagements', 'list'] as const,
      detail: (id: string) => ['career', 'engagements', 'detail', id] as const,
    },
    projects: {
      all: ['career', 'projects'] as const,
      list: ['career', 'projects', 'list'] as const,
      detail: (id: string) => ['career', 'projects', 'detail', id] as const,
    },
    skills: ['career', 'skills'] as const,
    testimonials: ['career', 'testimonials'] as const,
    education: ['career', 'education'] as const,
    certifications: ['career', 'certifications'] as const,
    applications: {
      all: ['career', 'applications'] as const,
      lists: ['career', 'applications', 'list'] as const,
      list: (status: string | null) => ['career', 'applications', 'list', status] as const,
      detail: (id: string) => ['career', 'applications', 'detail', id] as const,
      notes: (id: string) => ['career', 'applications', 'notes', id] as const,
      files: (id: string) => ['career', 'applications', 'files', id] as const,
    },
    resume: {
      documents: ['career', 'resume', 'documents'] as const,
      job: ['career', 'resume', 'job'] as const,
      analysis: (jobId: string | null) => ['career', 'resume', 'analysis', jobId] as const,
    },
  },

  telegram: {
    connection: ['telegram', 'connection'] as const,
  },

  speechModel: {
    status: ['speech-model-status'] as const,
  },

  replyModelPrices: ['reply-model-prices'] as const,
} as const;

export type QueryKeys = typeof queryKeys;
