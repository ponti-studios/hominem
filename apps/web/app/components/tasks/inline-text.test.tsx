// @vitest-environment jsdom

import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { InlineText } from './inline-text';

afterEach(cleanup);

function setup(onSave = vi.fn(async () => true)) {
  render(<InlineText label="Title" onSave={onSave} required value="Dentist" />);
  return { onSave, field: screen.getByLabelText<HTMLTextAreaElement>('Title') };
}

describe('InlineText', () => {
  it('saves trimmed text when you leave the field', () => {
    const { onSave, field } = setup();
    fireEvent.change(field, { target: { value: '  Optician ' } });
    fireEvent.blur(field);
    expect(onSave).toHaveBeenCalledWith('Optician');
  });

  it('puts the saved text back on Escape or when a required field is emptied', () => {
    const { onSave, field } = setup();
    field.focus();
    fireEvent.change(field, { target: { value: 'Oops' } });
    fireEvent.keyDown(field, { key: 'Escape' });
    expect(field.value).toBe('Dentist');
    fireEvent.change(field, { target: { value: '   ' } });
    fireEvent.blur(field);
    expect(field.value).toBe('Dentist');
    expect(onSave).not.toHaveBeenCalled();
  });

  it('keeps what you typed when the save fails', async () => {
    const { onSave, field } = setup(vi.fn(async () => false));
    fireEvent.change(field, { target: { value: 'Optician' } });
    fireEvent.blur(field);
    await waitFor(() => expect(onSave).toHaveBeenCalled());
    expect(field.value).toBe('Optician');
  });

  it('keeps text typed while an earlier save is still on its way', async () => {
    let finish: (saved: boolean) => void = () => {};
    const { onSave, field } = setup(
      vi.fn(() => new Promise<boolean>((resolve) => (finish = resolve))),
    );
    fireEvent.change(field, { target: { value: 'Optician' } });
    fireEvent.blur(field);
    fireEvent.change(field, { target: { value: 'Optician at noon' } });
    await act(async () => finish(true));
    expect(field.value).toBe('Optician at noon');
    fireEvent.blur(field);
    expect(onSave).toHaveBeenLastCalledWith('Optician at noon');
  });
});
