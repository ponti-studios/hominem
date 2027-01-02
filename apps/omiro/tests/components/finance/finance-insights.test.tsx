// @vitest-environment jsdom
import { HonoProvider } from '@hominem/rpc/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import type { ReactElement, ReactNode } from 'react';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  accountList,
  affordabilityContext,
  budgetList,
  runwayForecast,
  seriesPoint,
} from '../../fixtures/finance';
import { financeHandlers, seriesFailure, spendingSeries } from '../../mocks/finance-api';
import { API, get, requests, server } from '../../mocks/places-api';
import { LAYOUT_WIDTH } from '../../mocks/react-native';

const mocks = vi.hoisted(() => {
  const params: Record<string, string> = {};
  return {
    alert: vi.fn(),
    back: vi.fn(),
    params: { current: params },
    prompt: vi.fn(),
    push: vi.fn(),
    sheet: vi.fn(),
  };
});

vi.mock('expo-router', () => ({
  Stack: {
    Screen: ({ options }: { options: { headerRight?: () => ReactNode; title?: string } }) => (
      <header>
        {options.title}
        {options.headerRight?.()}
      </header>
    ),
  },
  useLocalSearchParams: () => mocks.params.current,
  useRouter: () => ({ back: mocks.back, push: mocks.push }),
}));
vi.mock('react-native', async () =>
  (await import('../../mocks/react-native')).reactNativeSystemMock(mocks),
);
vi.mock(
  'react-native-gesture-handler',
  async () => (await import('../../mocks/react-native')).gestureHandlerMock,
);
vi.mock('react-native-svg', async () => (await import('../../mocks/react-native')).svgMock);
vi.mock('expo-haptics', () => ({ selectionAsync: vi.fn() }));
vi.mock('@expo/ui/community/datetime-picker', () => ({
  default: ({
    onValueChange,
    testID,
  }: {
    onValueChange: (event: null, day: Date) => void;
    testID: string;
  }) => (
    <input
      data-testid={testID}
      onChange={(event) => onValueChange(null, new Date(`${event.target.value}T00:00:00`))}
      type="date"
    />
  ),
}));
vi.mock('~/components/theme', async () => (await import('../../mocks/theme')).themeModuleMock);
vi.mock('~/components/ui/icon', () => ({ default: () => null }));
vi.mock(
  '~/components/ui/text-field',
  async () => (await import('../../mocks/react-native')).textFieldMock,
);
vi.mock(
  '~/components/ui/bottom-sheet',
  async () => (await import('../../mocks/react-native')).bottomSheetMock,
);
vi.mock('~/components/ui/EmptyState', () => ({
  EmptyState: ({
    action,
    title,
  }: {
    action?: { label: string; onPress: () => void };
    title: string;
  }) => (
    <div>
      {title}
      {action ? <button onClick={action.onPress}>{action.label}</button> : null}
    </div>
  ),
}));
vi.mock('~/components/ui/button', async () => ({
  Button: (await import('../../mocks/react-native')).pressMock,
}));
vi.mock('~/components/ui/chip', async () => ({
  Chip: (await import('../../mocks/react-native')).pressMock,
}));
vi.mock('~/components/ui/icon-button', async () => ({
  IconButton: (await import('../../mocks/react-native')).pressMock,
}));
vi.mock('~/components/ui/pressable-row', async () => ({
  PressableRow: (await import('../../mocks/react-native')).pressMock,
}));
vi.mock('~/services/storage/mmkv', async () => (await import('../../mocks/mmkv')).mockMmkvModule());

const { AnalyticsScreen } = await import('~/components/finance/insights/AnalyticsScreen');
const { BudgetsScreen } = await import('~/components/finance/insights/BudgetsScreen');
const { FinanceOverviewScreen } =
  await import('~/components/finance/insights/FinanceOverviewScreen');
const { MonthScreen } = await import('~/components/finance/insights/MonthScreen');
const { PlanItemScreen } = await import('~/components/finance/insights/PlanItemScreen');
const { PlannerScreen } = await import('~/components/finance/insights/PlannerScreen');
const { RunwayScreen } = await import('~/components/finance/insights/RunwayScreen');
const { clearSavedPlans } = await import('~/services/finance/use-plan');

beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));

beforeEach(() => {
  vi.useFakeTimers({ now: new Date(2026, 11, 9, 12), toFake: ['Date'] });
  requests.length = 0;
  mocks.params.current = {};
  server.use(...financeHandlers);
});

afterEach(async () => {
  cleanup();
  server.resetHandlers();
  vi.clearAllMocks();
  vi.useRealTimers();
  await clearSavedPlans();
});

afterAll(() => server.close());

function show(element: ReactElement) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <HonoProvider config={{ baseUrl: API }} queryClient={queryClient}>
        {element}
      </HonoProvider>
    </QueryClientProvider>,
  );
}

const sent = (call: string) =>
  waitFor(() => {
    const request = requests.find((candidate) => candidate.call === call);
    expect(request).toBeDefined();
    return request?.body;
  });

const text = async (testID: string) => (await screen.findByTestId(testID)).textContent;
const type = (testID: string, value: string) =>
  fireEvent.change(screen.getByTestId(testID), { target: { value } });

/** Chooses a row of the action sheet on screen. */
function choose(option: string) {
  const [{ options }, onChoose] = mocks.sheet.mock.calls.at(-1) ?? [{ options: [] }];
  act(() => onChoose(options.indexOf(option)));
}

const failTo = (path: string, message: string) =>
  http.post(`${API}${path}`, () => HttpResponse.json({ message }, { status: 500 }));

describe('overview', () => {
  it('leads with net worth in the main currency and never adds another to it', async () => {
    show(<FinanceOverviewScreen />);
    expect(await text('finance-net-worth')).toBe('Net worth$12,000.00£300.00');
    expect(await text('finance-accounts-credit-cards')).toContain('-$500.00');
    expect(screen.getByTestId('finance-accounts-cash').textContent).toContain(
      '$12,500.00 · £300.00',
    );
  });

  it('leaves out accounts that do not count, and turns red below zero', async () => {
    const [cash, card] = accountList.accounts;
    server.use(
      get('/api/finance/accounts/list', {
        ...accountList,
        accounts: [{ ...cash, includeInNetWorth: false }, card],
      }),
    );
    show(<FinanceOverviewScreen />);
    expect(await text('finance-net-worth')).toBe('Net worth-$500.00');
  });

  it('compares this month with the same day of the last one, and reads a day off the chart', async () => {
    let query = new URLSearchParams();
    server.use(
      spendingSeries(
        {
          USD: [
            seriesPoint('2026-11-03', 40),
            seriesPoint('2026-11-20', 500),
            seriesPoint('2026-12-01', 100, 3200),
            seriesPoint('2026-12-08', 25),
          ],
        },
        (next) => (query = next),
      ),
    );
    show(<FinanceOverviewScreen />);
    expect(await text('finance-pace-spent')).toBe('December$125.00');
    expect(await text('finance-pace-previous')).toBe('Nov 9$40.00');
    expect(query.get('from')).toBe('2026-11-01');
    expect(query.get('to')).toBe('2026-12-09');
    expect(Number(query.get('limit'))).toBeGreaterThan(61);
    expect(screen.getByTestId('finance-open-month').textContent).toContain('$3,075.00');

    const column = LAYOUT_WIDTH / 31;
    fireEvent.mouseMove(screen.getByTestId('gesture'), { clientX: column * 1.5 });
    expect(await text('finance-pace-spent')).toBe('Dec 2$100.00');
    fireEvent.mouseMove(screen.getByTestId('gesture'), { clientX: column * 20.5 });
    expect(await text('finance-pace-spent')).toBe('Dec 21—');
    expect(await text('finance-pace-previous')).toBe('Nov 21$540.00');
    fireEvent.mouseUp(screen.getByTestId('gesture'));
    expect(await text('finance-pace-spent')).toBe('December$125.00');
  });

  it('shows one currency at a time', async () => {
    server.use(
      spendingSeries({
        USD: [seriesPoint('2026-12-01', 100)],
        GBP: [seriesPoint('2026-12-01', 7)],
      }),
    );
    show(<FinanceOverviewScreen />);
    expect(await text('finance-pace-spent')).toBe('December$100.00');
    fireEvent.click(screen.getByTestId('finance-currency'));
    choose('GBP');
    await waitFor(async () => expect(await text('finance-pace-spent')).toBe('December£7.00'));
  });

  it('opens everything it links to', async () => {
    show(<FinanceOverviewScreen />);
    await screen.findByTestId('finance-recent-tx-1');
    await screen.findByTestId('finance-open-month');
    for (const id of [
      'finance-open-analytics',
      'finance-open-runway',
      'finance-open-planner',
      'finance-open-budgets',
      'finance-open-transactions',
      'finance-open-month',
      'finance-accounts-cash',
      'finance-recent-tx-1',
    ]) {
      fireEvent.click(screen.getByTestId(id));
    }
    expect(mocks.push.mock.calls.flat()).toEqual([
      '/(protected)/finance/analytics',
      '/(protected)/finance/runway',
      '/(protected)/finance/planner',
      '/(protected)/finance/budgets',
      '/(protected)/finance/transactions',
      '/(protected)/finance/analytics/2026-12',
      '/(protected)/finance/accounts',
      '/(protected)/finance/transactions/tx-1',
    ]);
    await waitFor(() =>
      expect(screen.getByTestId('finance-open-runway').textContent).toContain('12 mo'),
    );
    expect(screen.getByTestId('finance-budget-budget-2').textContent).toContain('$25.00 over');
  });

  it('retries the part that failed without losing the rest', async () => {
    server.use(seriesFailure(), get('/api/finance/transactions/list', {}, 500));
    show(<FinanceOverviewScreen />);
    fireEvent.click(await screen.findByTestId('finance-recent-retry'));
    await screen.findByTestId('finance-net-worth');
    server.use(spendingSeries({ USD: [seriesPoint('2026-12-01', 100)] }));
    fireEvent.click(await screen.findByTestId('finance-pace-retry'));
    expect(await text('finance-pace-spent')).toBe('December$100.00');
  });

  it('offers a retry when nothing loads, and says when there is nothing', async () => {
    server.use(get('/api/finance/accounts/list', {}, 500));
    show(<FinanceOverviewScreen />);
    await screen.findByText('Finance unavailable');
    server.use(get('/api/finance/accounts/list', { accounts: [], count: 0, totalCount: 0 }));
    fireEvent.click(screen.getByText('Try again'));
    expect(await screen.findByText('No accounts yet')).toBeTruthy();
  });

  it('refuses an answer that is not the shape it expects', async () => {
    server.use(get('/api/finance/accounts/list', { accounts: [{ id: 'acct-1' }] }));
    show(<FinanceOverviewScreen />);
    expect(await screen.findByText('Finance unavailable')).toBeTruthy();
  });
});

describe('analytics', () => {
  it('opens on this month by day and counts quiet days in the average', async () => {
    show(<AnalyticsScreen />);
    expect(await text('finance-spent')).toBe('Spent$100.00');
    expect(screen.getByText('$11.11')).toBeTruthy();
    expect(screen.getByText('$3,100.00')).toBeTruthy();
    expect(await text('finance-tag-Food')).toContain('1 transaction');
    expect(screen.queryByTestId('finance-tag-(untagged)')).toBeNull();
    expect(await text('finance-merchant-Green Grocer')).toContain('$320.00');

    fireEvent.click(screen.getByTestId('gesture'), { clientX: LAYOUT_WIDTH / 18 });
    expect(await text('finance-spent')).toBe('Dec 1$100.00');
    fireEvent.click(screen.getByTestId('gesture'), { clientX: LAYOUT_WIDTH / 18 });
    expect(await text('finance-spent')).toBe('Spent$100.00');
  });

  it('lets VoiceOver hear the chart and step through it', async () => {
    show(<AnalyticsScreen />);
    const chart = await screen.findByTestId('finance-spending-chart');
    expect(chart.getAttribute('aria-label')).toBe('Spending per day, $100.00 in all');
    fireEvent.keyDown(chart, { key: 'ArrowUp' });
    expect(chart.getAttribute('aria-valuetext')).toBe('Dec 1, $100.00');
    fireEvent.keyDown(chart, { key: 'ArrowUp' });
    expect(chart.getAttribute('aria-valuetext')).toBe('Dec 2, $0.00');
    fireEvent.keyDown(chart, { key: 'ArrowDown' });
    fireEvent.keyDown(chart, { key: 'ArrowDown' });
    expect(chart.getAttribute('aria-valuetext')).toBe('Dec 1, $100.00');
  });

  it('asks for a longer range by month, finds the biggest change and opens a month', async () => {
    let query = new URLSearchParams();
    server.use(
      spendingSeries(
        {
          USD: [
            seriesPoint('2026-10', 1000),
            seriesPoint('2026-11', 1320),
            seriesPoint('2026-12', 10),
          ],
        },
        (next) => (query = next),
      ),
    );
    show(<AnalyticsScreen />);
    fireEvent.click(screen.getByTestId('finance-range-3m'));
    await waitFor(() => expect(query.get('from')).toBe('2026-10-01'));
    expect(query.get('groupBy')).toBe('month');
    expect(await text('finance-biggest-change')).toBe('Biggest changeOct 2026 to Nov 2026+$320.00');
    fireEvent.click(screen.getByTestId('finance-period-2026-11'));
    expect(mocks.push).toHaveBeenCalledWith('/(protected)/finance/analytics/2026-11');
  });

  it('filters by account and tag, shows what is on, and clears it', async () => {
    let query = new URLSearchParams();
    server.use(spendingSeries({ USD: [seriesPoint('2026-12-01', 100)] }, (next) => (query = next)));
    show(<AnalyticsScreen />);
    await screen.findByTestId('finance-tag-Food');
    fireEvent.click(screen.getByTestId('finance-filters'));
    fireEvent.click(screen.getByTestId('finance-filter-account'));
    choose('Visa');
    await waitFor(() => expect(query.get('account')).toBe('acct-2'));
    fireEvent.click(screen.getByTestId('finance-filter-tag'));
    choose('Food');
    await waitFor(() => expect(query.get('tag')).toBe('tag-1'));
    // Ranking tags inside one tag says nothing.
    expect(screen.queryByTestId('finance-tag-Food')).toBeNull();

    fireEvent.click(screen.getByTestId('finance-clear-account'));
    await waitFor(() => expect(query.get('account')).toBeNull());
    fireEvent.click(screen.getByTestId('finance-filter-reset'));
    await waitFor(() => expect(screen.queryByTestId('finance-clear-tag')).toBeNull());
  });

  it('takes its own dates and grouping', async () => {
    let query = new URLSearchParams();
    server.use(spendingSeries({ USD: [seriesPoint('2026-11-30', 100)] }, (next) => (query = next)));
    show(<AnalyticsScreen />);
    fireEvent.click(screen.getByTestId('finance-filters'));
    type('finance-filter-from', '2026-11-16');
    fireEvent.click(screen.getByTestId('finance-group-week'));
    await waitFor(() => expect(query.get('groupBy')).toBe('week'));
    expect(query.get('from')).toBe('2026-11-16');
    expect(await screen.findByTestId('finance-period-2026-11-30')).toBeTruthy();
  });

  it('reveals a long breakdown a page at a time', async () => {
    const days = Array.from({ length: 9 }, (_, day) => seriesPoint(`2026-12-0${day + 1}`, 5));
    server.use(spendingSeries({ USD: days }));
    show(<AnalyticsScreen />);
    await screen.findByTestId('finance-period-2026-12-09');
    expect(screen.queryByTestId('finance-period-2026-12-01')).toBeNull();
    fireEvent.click(screen.getByTestId('finance-breakdown-more'));
    expect(screen.getByTestId('finance-period-2026-12-01')).toBeTruthy();
    expect(screen.queryByTestId('finance-breakdown-more')).toBeNull();
  });

  it('says when a range is empty, and retries a failure', async () => {
    server.use(seriesFailure());
    show(<AnalyticsScreen />);
    const retry = await screen.findByTestId('finance-analytics-retry');
    server.use(spendingSeries({}));
    fireEvent.click(retry);
    expect(await screen.findByText('Nothing in this range')).toBeTruthy();
  });
});

describe('month', () => {
  it('leads with what was left over in the busiest currency, and switches', async () => {
    mocks.params.current = { month: '2026-11' };
    show(<MonthScreen />);
    expect(await text('finance-month-net')).toBe('Net$2,400.009 transactions');
    expect(screen.getByText('Nov 2026')).toBeTruthy();
    const tags = within(screen.getByTestId('finance-month-tags')).getAllByTestId(
      /^finance-month-tag-/,
    );
    expect(tags.map((tag) => tag.textContent)).toEqual(['Food$600.0075%', 'Travel$200.0025%']);
    fireEvent.click(screen.getByTestId('finance-currency'));
    choose('GBP');
    expect(await text('finance-month-net')).toBe('Net-£40.002 transactions');
  });

  it('copes with an empty month, a failure and a month that is not one', async () => {
    mocks.params.current = { month: '2026-11' };
    server.use(get('/api/finance/analyze/monthly-stats', {}, 500));
    show(<MonthScreen />);
    await screen.findByText('Month unavailable');
    server.use(get('/api/finance/analyze/monthly-stats', { currencyBreakdown: [] }));
    fireEvent.click(screen.getByText('Try again'));
    expect(await screen.findByText('Nothing this month')).toBeTruthy();
    cleanup();
    mocks.params.current = { month: '2026-13' };
    show(<MonthScreen />);
    expect(screen.getByText('No such month')).toBeTruthy();
  });
});

describe('runway', () => {
  const runway = (over: Partial<typeof runwayForecast.runway>) =>
    get('/api/finance/ledger/runway', {
      ...runwayForecast,
      runway: { ...runwayForecast.runway, ...over },
    });

  it('answers in months and shortens as a purchase is typed', async () => {
    show(<RunwayScreen />);
    expect(await text('finance-runway-months')).toBe('Months left12Dec 2027');
    expect(screen.getByTestId('finance-runway-burn').textContent).toBe('Burn$1,500.00');
    expect(screen.getByTestId('finance-runway-cash').textContent).toContain('Without GBP');
    fireEvent.click(screen.getByTestId('finance-adjust'));
    type('finance-adjust-spend', '3000');
    expect(await text('finance-adjust-months')).toBe('Months left10Oct 2027 · −2 mo');
    fireEvent.click(screen.getByTestId('finance-adjust-10000'));
    expect(await text('finance-adjust-months')).toContain('5');
    expect(screen.getByTestId('finance-runway-spend').textContent).toContain('-$10,000.00');
  });

  it('has no end when nothing is spent, and none left when the cash is gone', async () => {
    server.use(runway({ weeklyRecurringOutflow: 0, weeklyVariableAllowance: 0 }));
    show(<RunwayScreen />);
    expect(await text('finance-runway-months')).toBe('Months left∞');
    expect(screen.getByTestId('finance-runway-months').getAttribute('aria-label')).toBe(
      'Months left, no end in sight',
    );
    cleanup();
    server.use(runway({ startingCash: -40 }));
    show(<RunwayScreen />);
    expect(await text('finance-runway-months')).toContain('Months left0');
  });

  it('asks for a currency before claiming anything', async () => {
    server.use(
      get('/api/finance/ledger/runway', {
        runway: { ...runwayForecast.runway, currencyCode: null },
        settings: { ...runwayForecast.settings, currencyCode: null },
      }),
    );
    show(<RunwayScreen />);
    expect(await text('finance-runway-months')).toBe('Months left—');
    fireEvent.click(screen.getByTestId('finance-forecast-currency'));
    choose('USD');
    expect(await sent('POST /api/finance/runway/settings/currency')).toEqual({
      currencyCode: 'USD',
    });
  });

  it('says why a currency did not save', async () => {
    server.use(failTo('/api/finance/runway/settings/currency', 'Choose another'));
    show(<RunwayScreen />);
    fireEvent.click(await screen.findByTestId('finance-adjust'));
    fireEvent.click(screen.getByTestId('finance-forecast-currency'));
    choose('GBP');
    await waitFor(() =>
      expect(mocks.alert).toHaveBeenCalledWith('Could not change the currency', 'Choose another'),
    );
  });
});

describe('budgets', () => {
  const answerPrompt = (typed: string) =>
    act(() => mocks.prompt.mock.calls.at(-1)?.[2][1].onPress(typed));

  it('totals the caps against the month, in their own currency', async () => {
    show(<BudgetsScreen />);
    await waitFor(async () =>
      expect(await text('finance-caps-total')).toBe('Over budget$500.00$800.00 of $300.00'),
    );
    expect(screen.queryByTestId('finance-cap-cap-2')).toBeNull();
    expect(await text('finance-budget-budget-2')).toContain('3 in other currencies');
  });

  it('changes a cap by tapping it, asking again for anything that is not an amount', async () => {
    show(<BudgetsScreen />);
    fireEvent.click(await screen.findByTestId('finance-cap-cap-1'));
    expect(mocks.prompt.mock.calls[0]?.[4]).toBe('300');
    answerPrompt('lots');
    expect(mocks.prompt.mock.calls[1]?.[4]).toBe('lots');
    answerPrompt('350,50');
    expect(await sent('POST /api/finance/runway/settings/budget')).toEqual({
      amount: 350.5,
      categoryId: 'cat-1',
      currencyCode: 'USD',
    });
  });

  it('adds a cap for a category that has none, and keeps the amount when it fails', async () => {
    server.use(failTo('/api/finance/runway/settings/budget', 'down'));
    show(<BudgetsScreen />);
    fireEvent.click(await screen.findByTestId('finance-cap-add'));
    expect(screen.queryByTestId('finance-category-cat-1')).toBeNull();
    fireEvent.click(screen.getByTestId('finance-category-cat-2'));
    answerPrompt('120');
    await waitFor(() => expect(mocks.alert).toHaveBeenCalled());
    requests.length = 0;
    act(() => mocks.alert.mock.calls[0]?.[2][1].onPress());
    expect(await sent('POST /api/finance/runway/settings/budget')).toEqual({
      amount: 120,
      categoryId: 'cat-2',
      currencyCode: 'USD',
    });
  });

  it('removes a cap only after asking', async () => {
    show(<BudgetsScreen />);
    fireEvent.click(await screen.findByTestId('finance-cap-remove-cap-1'));
    expect(requests.some(({ call }) => call.startsWith('POST'))).toBe(false);
    act(() => mocks.alert.mock.calls[0]?.[2][1].onPress());
    expect(await sent('POST /api/finance/runway/settings/budget/delete')).toEqual({
      budgetId: 'cap-1',
    });
  });

  it('says when there are none', async () => {
    server.use(
      get('/api/finance/budget/list', { ...budgetList, budgets: [] }),
      get('/api/finance/ledger/runway', {
        ...runwayForecast,
        settings: { ...runwayForecast.settings, budgets: [] },
      }),
    );
    show(<BudgetsScreen />);
    fireEvent.click(await screen.findByText('Add cap'));
    expect(screen.getByTestId('finance-category-cat-2')).toBeTruthy();
  });
});

describe('planner', () => {
  it('starts from usual income and spending and names the lowest day', async () => {
    show(<PlannerScreen />);
    expect(await text('finance-plan-low')).toBe('Lowest on Dec 30$21,137.92');
    expect(screen.getByTestId('finance-plan-item-plan-income').textContent).toContain('Monthly');
    fireEvent.click(screen.getByTestId('finance-plan-item-plan-spending'));
    expect(mocks.push).toHaveBeenCalledWith('/(protected)/finance/planner/item?id=plan-spending');
    fireEvent.mouseMove(screen.getByTestId('gesture'), { clientX: 0 });
    expect(await text('finance-plan-low')).toBe('Dec 9$21,830.23');
  });

  it('answers while an amount is typed, then saves it into the plan', async () => {
    show(<PlanItemScreen />);
    expect(await text('finance-plan-item-low')).toBe('Lowest on Dec 30$21,137.92');
    const save = screen.getByTestId('finance-plan-save');
    expect(save.hasAttribute('disabled')).toBe(true);
    type('finance-plan-amount', '30000');
    expect(await text('finance-plan-item-low')).toBe('Lowest on Dec 30-$8,862.08');
    type('finance-plan-name', 'Car');
    fireEvent.click(save);
    expect(mocks.back).toHaveBeenCalledOnce();
    cleanup();

    show(<PlannerScreen />);
    expect(await text('finance-plan-low')).toBe('Lowest on Dec 30-$8,862.08');
    expect(screen.getByText('Car')).toBeTruthy();
  });

  it('edits an item in place, and deletes it only after asking', async () => {
    mocks.params.current = { id: 'plan-income' };
    show(<PlanItemScreen />);
    fireEvent.click(await screen.findByTestId('finance-plan-weekly'));
    fireEvent.click(screen.getByTestId('finance-plan-save'));
    cleanup();
    show(<PlannerScreen />);
    // Repeating more often restarts it today, so the first one can't land weeks late.
    expect((await screen.findByTestId('finance-plan-item-plan-income')).textContent).toContain(
      'Dec 9 · Weekly',
    );
    cleanup();

    show(<PlanItemScreen />);
    fireEvent.click(await screen.findByTestId('finance-plan-delete'));
    act(() => mocks.alert.mock.calls[0]?.[2][1].onPress());
    cleanup();
    show(<PlannerScreen />);
    await screen.findByTestId('finance-plan-item-plan-spending');
    expect(screen.queryByTestId('finance-plan-item-plan-income')).toBeNull();
  });

  it('answers beside the assumptions, and starts over when asked', async () => {
    show(<PlannerScreen />);
    fireEvent.click(await screen.findByTestId('finance-plan-assumptions'));
    type('finance-plan-cash', '500');
    expect(await text('finance-assumptions-low')).toBe('Lowest on Dec 30-$423.08');
    type('finance-plan-cash', '');
    expect(await text('finance-assumptions-low')).toBe('Lowest on Dec 30$21,137.92');
    type('finance-plan-cash', '1000');
    fireEvent.click(screen.getByTestId('finance-plan-reset'));
    act(() => mocks.alert.mock.calls[0]?.[2][1].onPress());
    expect(await text('finance-plan-low')).toBe('Lowest on Dec 30$21,137.92');
    expect(screen.queryByTestId('finance-assumptions-sheet')).toBeNull();
  });

  it('keeps a plan for each currency', async () => {
    mocks.params.current = { id: 'plan-income' };
    show(<PlanItemScreen />);
    fireEvent.click(await screen.findByTestId('finance-plan-delete'));
    act(() => mocks.alert.mock.calls[0]?.[2][1].onPress());
    cleanup();
    server.use(
      get('/api/finance/affordability/context', { ...affordabilityContext, currencyCode: 'GBP' }),
    );
    show(<PlannerScreen />);
    expect((await screen.findByTestId('finance-plan-item-plan-income')).textContent).toContain(
      '£6,700.00',
    );
  });

  it('asks for what it cannot know, and retries a failure', async () => {
    server.use(get('/api/finance/affordability/context', {}, 500));
    show(<PlannerScreen />);
    await screen.findByText('Planner unavailable');
    server.use(
      get('/api/finance/affordability/context', { ...affordabilityContext, startingCash: null }),
    );
    fireEvent.click(screen.getByText('Try again'));
    fireEvent.click(await screen.findByTestId('finance-plan-set-cash'));
    type('finance-plan-cash', '900');
    expect(await screen.findByTestId('finance-plan-low')).toBeTruthy();
    cleanup();

    server.use(
      get('/api/finance/affordability/context', { ...affordabilityContext, currencyCode: null }),
    );
    show(<PlannerScreen />);
    fireEvent.click(await screen.findByTestId('finance-forecast-currency'));
    choose('GBP');
    expect(await sent('POST /api/finance/runway/settings/currency')).toEqual({
      currencyCode: 'GBP',
    });
  });
});
