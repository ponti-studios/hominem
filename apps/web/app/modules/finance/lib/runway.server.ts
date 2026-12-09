import { data } from 'react-router';

import { createFinanceServerClient } from '~/modules/finance/lib/server-client';

function getErrorMessage(body: unknown, fallback: string): string {
  if (typeof body !== 'object' || body === null) return fallback;
  if (!('error' in body)) return fallback;
  const error = Reflect.get(body, 'error');
  return typeof error === 'string' ? error : fallback;
}

/** The runway forecast and its settings. A failure leaves the card off, not the page down. */
export async function loadRunway(request: Request) {
  const response = await createFinanceServerClient(request).ledger.runway.$get();
  if (!response.ok) return { live: null, settings: null };
  const { settings, runway } = await response.json();
  return { live: runway, settings };
}

export async function saveRunwaySettings(request: Request) {
  const finance = createFinanceServerClient(request);
  const form = await request.formData();
  const actionName = String(form.get('intent') ?? '');

  if (actionName === 'currency') {
    const currencyCode = String(form.get('currencyCode') ?? '');
    if (!/^[A-Z]{3}$/.test(currencyCode)) {
      return data({ error: 'Choose a valid currency.' }, { status: 400 });
    }
    const response = await finance.runway.settings.currency.$post({ json: { currencyCode } });
    if (!response.ok) {
      const body: unknown = await response.json().catch(() => ({}));
      return data(
        { error: getErrorMessage(body, 'Unable to save currency.') },
        { status: response.status },
      );
    }
  } else if (actionName === 'budget') {
    const amount = Number(form.get('amount'));
    const categoryId = String(form.get('categoryId') ?? '');
    const currencyCode = String(form.get('currencyCode') ?? '');
    if (!Number.isFinite(amount) || amount < 0 || !/^[A-Z]{3}$/.test(currencyCode)) {
      return data({ error: 'Enter a valid amount and currency.' }, { status: 400 });
    }
    const response = await finance.runway.settings.budget.$post({
      json: { categoryId, amount, currencyCode },
    });
    if (!response.ok) {
      const body: unknown = await response.json().catch(() => ({}));
      return data(
        { error: getErrorMessage(body, 'Unable to save budget.') },
        { status: response.status },
      );
    }
  } else if (actionName === 'remove-budget') {
    const response = await finance.runway.settings.budget.delete.$post({
      json: { budgetId: String(form.get('budgetId') ?? '') },
    });
    if (!response.ok) {
      const body: unknown = await response.json().catch(() => ({}));
      return data(
        { error: getErrorMessage(body, 'Unable to remove budget.') },
        { status: response.status },
      );
    }
  }

  return data({ ok: true });
}
