import '@testing-library/jest-dom/vitest';
import { Currency } from '@ponti-studios/ui/data-display';
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
describe('Currency', () => {
  it('keeps the symbol next to its amount, with pence and tabular digits', () => {
    render(
      <>
        <Currency amount={-225.7} currencyCode="USD" />
        <Currency amount={-225.7} currencyCode="GBP" />
        <Currency amount={0.11} currencyCode="EUR" />
      </>,
    );

    for (const value of ['-$225.70', '-£225.70', '€0.11']) {
      expect(screen.getByText(value)).toHaveClass('tabular-nums');
    }
  });
});
