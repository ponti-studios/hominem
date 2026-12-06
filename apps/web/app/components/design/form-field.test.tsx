import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { SelectField, SheetSelectField } from './form-field';
import { TextAreaInput, TextInput } from './forms';

describe('form field styling', () => {
  it('uses the same attached label style for selects and text inputs', () => {
    render(
      <>
        <TextInput label="Merchant" name="merchant" />
        <TextAreaInput label="Notes" name="notes" defaultValue="" />
        <SelectField
          label="Account"
          name="account"
          options={[{ value: 'checking', label: 'Checking' }]}
        />
      </>,
    );

    const textLabel = screen.getByText('Merchant');
    const selectLabel = screen.getByText('Account');
    expect(selectLabel.className).toBe(textLabel.className);
    expect(selectLabel.parentElement).toHaveClass('flex', 'flex-col');
    expect(screen.getByRole('combobox', { name: 'Account' })).toHaveClass('rounded-tl-none');
    expect(screen.getByLabelText('Merchant')).toHaveClass('focus-visible:ring-inset');
    expect(screen.getByRole('combobox', { name: 'Account' })).toHaveClass(
      'focus-visible:ring-inset',
    );
    expect(screen.getByLabelText('Merchant')).toHaveClass('focus-visible:ring-1');
    expect(screen.getByRole('combobox', { name: 'Account' })).toHaveClass('focus-visible:ring-1');
    expect(screen.getByLabelText('Merchant')).toHaveClass('focus-visible:ring-sky-400');
    expect(screen.getByLabelText('Merchant')).toHaveClass('field-value');
    expect(screen.getByLabelText('Notes')).toHaveClass('field-value');
    expect(screen.getByRole('combobox', { name: 'Account' })).toHaveClass(
      'focus-visible:ring-sky-400',
    );
    expect(screen.getByRole('combobox', { name: 'Account' })).toHaveClass('field-value');
    expect(screen.getByText('Notes').className).toBe(textLabel.className);
    expect(screen.getByLabelText('Notes')).toHaveClass('focus-visible:ring-inset');
  });
});

describe('SheetSelectField', () => {
  afterEach(cleanup);

  const options = [
    { value: 'a', label: 'Groceries' },
    { value: 'b', label: 'Rent' },
  ];

  it('opens a bottom sheet, picks an option, and submits it via a hidden input', async () => {
    const onChange = vi.fn();
    const { container } = render(
      <SheetSelectField
        label="Category"
        name="category"
        value=""
        onChange={onChange}
        placeholder="Uncategorized"
        clearLabel="Uncategorized"
        options={options}
      />,
    );
    const trigger = screen.getByRole('button', { name: 'Category' });
    expect(trigger).toHaveTextContent('Uncategorized');
    expect(container.querySelector('input[name="category"]')).toHaveValue('');

    await userEvent.click(trigger);
    expect(await screen.findByRole('listbox', { name: 'Category' })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('option', { name: 'Rent' }));
    expect(onChange).toHaveBeenCalledWith('b');
  });

  it('shows the placeholder, not the raw id, when the value matches no option', () => {
    render(
      <SheetSelectField
        label="Category"
        name="category"
        value="f1000002-0000-4000-8000-000000000089"
        placeholder="Uncategorized"
        options={options}
      />,
    );
    const trigger = screen.getByRole('button', { name: 'Category' });
    expect(trigger).toHaveTextContent('Uncategorized');
    expect(trigger).not.toHaveTextContent('f1000002');
  });
});
