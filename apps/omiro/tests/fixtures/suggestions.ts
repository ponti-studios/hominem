import type {
  SuggestionAction,
  SuggestionsOverview,
} from '~/services/proactivity/proactivity-schema';

export const TRIGGER_ID = 'scheduled-2027-01-01';

export const suggestionAction = (overrides: Partial<SuggestionAction> = {}): SuggestionAction => ({
  id: 'action-1',
  triggerId: TRIGGER_ID,
  goalId: 'goal-budget',
  kind: 'task.create',
  status: 'applied',
  taskId: 'task-1',
  until: null,
  appliedAt: '2027-01-01T10:00:00.000Z',
  undoneAt: null,
  ...overrides,
});

const goal = (id: string, title: string, domains: string[]) => ({
  id,
  title,
  domains,
  status: 'active' as const,
});

/** Two suggestions, one goal waiting for news and one on track. */
export const overview: SuggestionsOverview = {
  goals: [
    goal('goal-budget', 'Stay inside the monthly plan', ['finance']),
    goal('goal-role', 'Find a better role', ['career']),
    goal('goal-runway', 'Keep six months of runway', ['finance']),
    goal('goal-skills', 'Learn to sail', ['career']),
  ],
  lastRun: {
    triggerId: TRIGGER_ID,
    processedAt: '2027-01-01T09:00:00.000Z',
    evaluations: [
      {
        goalId: 'goal-budget',
        decision: {
          kind: 'propose',
          summary: 'You are £957 short this month',
          reason: 'More has gone out than came in.',
          nextStep: 'Cancel one subscription',
        },
      },
      {
        goalId: 'goal-role',
        decision: {
          kind: 'propose',
          summary: 'No applications in two weeks',
          reason: 'The last one was on 18 December.',
          nextStep: 'Apply to three roles',
        },
      },
      {
        goalId: 'goal-runway',
        decision: {
          kind: 'defer',
          reason: 'December is not complete yet.',
          reevaluateAt: '2027-01-08T09:00:00.000Z',
        },
      },
      { goalId: 'goal-skills', decision: { kind: 'quiet', reason: 'Two lessons booked.' } },
    ],
  },
  actions: [],
  preparedCharges: [
    { merchant: 'Scan', amount: 698.48, charges: 1 },
    { merchant: 'Amazon', amount: 403.67, charges: 6 },
  ],
};
