import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

import { CreateNoteBoard } from './create-note-board';
import { HealthBoard } from './health-board';
import { HyperMinimalBoard } from './hyper-minimal-board';

afterEach(cleanup);

function requireElement(element: Element | null): HTMLElement {
  if (!(element instanceof HTMLElement)) throw new Error('Expected a rendered HTMLElement');
  return element;
}

describe('Omiro design boards', () => {
  it('renders the create-note board from Omiro tokens', () => {
    const { container } = render(<CreateNoteBoard />);
    const page = requireElement(container.firstElementChild);

    expect(screen.getByRole('heading', { level: 1, name: 'Create note' })).toBeDefined();
    expect(screen.getByRole('heading', { name: /B, with C's editable title/ })).toBeDefined();
    expect(page.style.getPropertyValue('--bg')).toBe('#f6f3ec');
    expect(page.style.getPropertyValue('--primary')).toBe('#2f5d50');
    expect(container.querySelector('iframe')).toBeNull();
  });

  it('renders the health board with the simulator screenshots and states', () => {
    const { container } = render(<HealthBoard />);

    expect(screen.getByRole('heading', { level: 1, name: 'Health, redesigned' })).toBeDefined();
    expect(screen.getByRole('img', { name: 'Current health dashboard' })).toBeDefined();
    expect(screen.getByRole('img', { name: 'Current kitchen screen' })).toBeDefined();
    expect(screen.getByText('What changes')).toBeDefined();
    expect(screen.getByText('Needs your OK · navigation')).toBeDefined();
    expect(container.querySelector('iframe')).toBeNull();
  });

  it('renders the hyper-minimal directions and toggles the live token theme', () => {
    const { container } = render(<HyperMinimalBoard />);
    const page = requireElement(container.firstElementChild);
    const dark = screen.getByRole('button', { name: 'Dark' });

    expect(screen.getByRole('heading', { level: 1, name: 'Omiro, hyper minimal' })).toBeDefined();
    expect(
      screen.getAllByRole('heading', { level: 2 }).map((heading) => heading.textContent),
    ).toEqual(['Paper', 'Ledger', 'One Thing']);
    expect(screen.getAllByText('Chat list')).toHaveLength(3);
    expect(page.getAttribute('data-theme')).toBe('light');
    expect(page.style.getPropertyValue('--primary')).toBe('#2f5d50');

    fireEvent.click(dark);

    expect(dark.getAttribute('aria-pressed')).toBe('true');
    expect(page.getAttribute('data-theme')).toBe('dark');
    expect(page.style.getPropertyValue('--bg')).toBe('#141310');
    expect(page.style.getPropertyValue('--primary')).toBe('#8fc1ae');
    expect(container.querySelector('iframe')).toBeNull();
  });
});
