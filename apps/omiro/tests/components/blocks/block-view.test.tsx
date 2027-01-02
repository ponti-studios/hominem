// @vitest-environment jsdom
import type { CaptureBlock } from '@hominem/chat';
import capture from '@hominem/chat/fixtures/blocks/capture.json';
import empty from '@hominem/chat/fixtures/blocks/empty.json';
import groceries from '@hominem/chat/fixtures/blocks/groceries.json';
import longLabels from '@hominem/chat/fixtures/blocks/long-labels.json';
import monthlyStats from '@hominem/chat/fixtures/blocks/monthly-stats.json';
import spendingChart from '@hominem/chat/fixtures/blocks/spending-chart.json';
import steps from '@hominem/chat/fixtures/blocks/steps.json';
import timeline from '@hominem/chat/fixtures/blocks/travel-timeline.json';
import unknownType from '@hominem/chat/fixtures/blocks/unknown-type.json';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import type React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

let fontScale = 1;
const push = vi.hoisted(() => vi.fn());

vi.mock('expo-router', () => ({ useRouter: () => ({ push }) }));
vi.mock(
  '@ponti-studios/ui/native',
  async () => (await import('../../mocks/native')).nativeListModuleMock,
);
vi.mock('react-native', () => ({
  useColorScheme: () => 'light',
  useWindowDimensions: () => ({ fontScale }),
  Pressable: ({
    children,
    onPress,
    testID,
  }: {
    children: React.ReactNode;
    onPress?: () => void;
    testID?: string;
  }) => (
    <button data-testid={testID} onClick={onPress}>
      {children}
    </button>
  ),
  Text: ({ children, testID }: { children: React.ReactNode; testID?: string }) => (
    <span data-testid={testID}>{children}</span>
  ),
  View: ({
    accessibilityLabel,
    children,
    style,
    testID,
  }: {
    accessibilityLabel?: string;
    children: React.ReactNode;
    style?: unknown;
    testID?: string;
  }) => (
    <div aria-label={accessibilityLabel} data-style={JSON.stringify(style)} data-testid={testID}>
      {children}
    </div>
  ),
}));
vi.mock('~/components/blocks/CaptureBlockView', () => ({
  CaptureBlockView: ({ block }: { block: CaptureBlock }) => (
    <div data-testid="block-capture">{block.data.title}</div>
  ),
}));
vi.mock('~/components/theme', async () => (await import('../../mocks/theme')).themeModuleMock);

const { isFigure } = await import('~/components/blocks/format');
const { BlockView } = await import('~/components/blocks/BlockView');

const rows = () => screen.queryAllByTestId(/^block-row-/);

describe('BlockView', () => {
  afterEach(() => {
    cleanup();
    fontScale = 1;
    push.mockReset();
  });

  it.each([
    [1, false],
    [1.9, true],
  ])('at text scale %s stacks the amount under the name: %s', (scale, stacked) => {
    fontScale = scale;
    render(<BlockView input={groceries} />);

    expect(rows()[0].dataset.stacked).toBe(String(stacked));
  });

  it('shows the total and the newest five rows, then all of them', () => {
    render(<BlockView input={groceries} />);

    expect(screen.getByText('$412.08')).toBeTruthy();
    expect(rows()).toHaveLength(5);
    expect(rows()[0].getAttribute('aria-label')).toBe("Trader Joe's, Dec 21, $64.12");

    fireEvent.click(screen.getByText('Show all 7'));
    expect(rows()).toHaveLength(7);

    fireEvent.click(screen.getByText('Show less'));
    expect(rows()).toHaveLength(5);
  });

  it('draws each bar in proportion to the largest, with its label and amount', () => {
    render(<BlockView input={spendingChart} />);
    const bars = screen.getAllByTestId(/^block-bar-/);

    expect(bars.map((bar) => bar.getAttribute('aria-label'))).toEqual([
      'Rent, $1,450.00',
      'Groceries, $412.08',
      'Dining, $186.40',
      'Other, $92.15',
    ]);
    expect(bars[0].lastElementChild?.firstElementChild?.getAttribute('data-style')).toContain(
      '"width":"100%"',
    );
    expect(screen.getByText('$2,140.63')).toBeTruthy();
  });

  it('leaves the bar of a zero empty, and rounds a long number', () => {
    const points = [
      { x: 'Walks', y: 0 },
      { x: 'Runs', y: 1234.5678 },
    ];
    render(
      <BlockView
        input={{
          ...spendingChart,
          data: {
            ...spendingChart.data,
            series: [{ name: 'Distance', points }],
            unit: { kind: 'number', suffix: 'km' },
          },
        }}
      />,
    );
    expect(screen.getByTestId('block-bar-0').lastElementChild?.childElementCount).toBe(0);
    expect(screen.getByTestId('block-bar-1').getAttribute('aria-label')).toBe('Runs, 1,234.57 km');
  });

  it.each([
    ['42%', true],
    ['3.2 GB', true],
    ['12 min', true],
    ['Trader Joe’s', false],
    ['Mar 3', false],
  ])('reads %s as a figure: %s', (text, figure) => {
    expect(isFigure({ kind: 'text', text })).toBe(figure);
  });

  it('shows each headline figure with its label', () => {
    render(<BlockView input={monthlyStats} />);

    expect(screen.getByText('July 2026')).toBeTruthy();
    expect(screen.getByTestId('block-fact-0').textContent).toBe('Income$2,000.00');
    expect(screen.getByTestId('block-fact-2').textContent).toBe('Net$895.00');
  });

  it('shows a timeline in order and says how much was left out', () => {
    render(<BlockView input={timeline} />);

    expect(screen.getByTestId('block-event-0').textContent).toBe(
      'Mar 3 – Mar 7, 2026LisbonPortugal · 4 nights',
    );
    expect(screen.getByText('2 more not shown')).toBeTruthy();
  });

  it('numbers items that have no time', () => {
    render(<BlockView input={steps} />);

    expect(screen.getByTestId('block-event-1').textContent).toBe('2Fill in the form');
  });

  it('says how many matches were not sent', () => {
    render(<BlockView input={longLabels} />);

    expect(screen.getByText('38 more not shown')).toBeTruthy();
    expect(screen.queryByTestId('block-list-toggle')).toBeNull();
  });

  it('says so when nothing matched', () => {
    render(<BlockView input={empty} />);

    expect(screen.getByText('Nothing to show.')).toBeTruthy();
  });

  it('shows the fallback text for a type it cannot draw', () => {
    render(<BlockView input={unknownType} />);

    expect(screen.getByTestId('block-fallback').textContent).toBe(unknownType.fallback);
  });

  it('opens a capture proposal for review', () => {
    render(<BlockView input={capture} />);

    expect(screen.getByTestId('block-capture').textContent).toBe(capture.data.title);
    expect(screen.queryByTestId('block-fallback')).toBeNull();
  });

  it('opens linked rows through native routes and leaves unknown web paths inert', () => {
    render(
      <BlockView
        input={{
          type: 'list',
          version: 1,
          id: 'accounts',
          fallback: 'Accounts',
          data: {
            title: 'Accounts',
            subtitle: 'Balances now',
            rows: [
              { id: 'acct-1', title: 'Checking', href: '/finance/accounts/acct-1' },
              { id: 'acct-2', title: 'Unknown', href: '/places/place-1' },
            ],
          },
        }}
      />,
    );

    expect(screen.queryByText('Balances now')).toBeNull();
    const linked = screen.getByTestId('block-row-acct-1');
    expect(linked.getAttribute('role')).toBe('link');
    expect(linked.textContent).toContain('chevron');
    fireEvent.click(linked);
    expect(push).toHaveBeenCalledWith('/(protected)/finance/accounts/acct-1');

    const unknown = screen.getByTestId('block-row-acct-2');
    expect(unknown.getAttribute('role')).toBeNull();
    expect(unknown.textContent).not.toContain('chevron');
    fireEvent.click(unknown);
    expect(push).toHaveBeenCalledTimes(1);
  });

  it('draws nothing for something that is not a block', () => {
    const { container } = render(<BlockView input={{ type: 'list' }} />);

    expect(container.textContent).toBe('');
  });
});
