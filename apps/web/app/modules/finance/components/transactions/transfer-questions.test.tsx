import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => {
  const pairs: unknown[] = [];
  return { answer: vi.fn(), pairs };
});

vi.mock('~/modules/finance/hooks/use-transfer-pairs', () => ({
  useTransferPairs: () => ({ pairs: mocks.pairs }),
  useAnswerTransferPair: () => ({ answer: mocks.answer, isPending: false, error: null }),
}));

import { TransferQuestions } from './transfer-questions';

const leg = (transactionId: string, accountName: string) => ({
  transactionId,
  accountName,
  postedOn: '2026-12-03',
  description: null,
  currencyCode: 'USD',
});

describe('TransferQuestions', () => {
  afterEach(() => {
    cleanup();
    mocks.answer.mockClear();
  });

  it('stays out of the way when there is nothing to ask', () => {
    mocks.pairs = [];
    const { container } = render(<TransferQuestions />);
    expect(container.textContent).toBe('');
  });

  it('sends the answer for the pair that was asked about', () => {
    mocks.pairs = [{ absoluteAmount: 500, from: leg('a', 'Checking'), to: leg('b', 'Savings') }];
    render(<TransferQuestions />);
    fireEvent.click(screen.getByRole('button', { name: /^Transfers/ }));

    fireEvent.click(screen.getByRole('button', { name: /^Yes, I moved \$500/ }));
    expect(mocks.answer).toHaveBeenLastCalledWith(
      { ids: ['a', 'b'], moved: true },
      expect.any(Function),
    );

    fireEvent.click(screen.getByRole('button', { name: /^No, I didn’t move/ }));
    expect(mocks.answer).toHaveBeenLastCalledWith(
      { ids: ['a', 'b'], moved: false },
      expect.any(Function),
    );
  });

  it('can take the last answer back', () => {
    mocks.pairs = [{ absoluteAmount: 500, from: leg('a', 'Checking'), to: leg('b', 'Savings') }];
    mocks.answer.mockImplementation((_input: unknown, onSaved?: () => void) => onSaved?.());
    render(<TransferQuestions />);
    fireEvent.click(screen.getByRole('button', { name: /^Transfers/ }));
    fireEvent.click(screen.getByRole('button', { name: /^No, I didn’t move/ }));

    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    expect(mocks.answer).toHaveBeenLastCalledWith(
      { ids: ['a', 'b'], moved: false, keepAsTransfer: [], undo: true },
      expect.any(Function),
    );
  });
});
