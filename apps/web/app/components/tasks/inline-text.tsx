import { useLayoutEffect, useRef, useState } from 'react';

import { cn } from '~/lib/utils';

function fitHeight(field: HTMLTextAreaElement) {
  field.style.height = 'auto';
  field.style.height = `${field.scrollHeight}px`;
}

/**
 * Text you edit where you read it. Saves on blur (and on Enter unless `multiline`),
 * Escape puts it back, and a failed save keeps what you typed.
 */
export function InlineText({
  label,
  value,
  onSave,
  multiline = false,
  required = false,
  maxLength,
  placeholder,
  className,
}: {
  label: string;
  value: string;
  onSave: (value: string) => Promise<boolean>;
  multiline?: boolean;
  required?: boolean;
  maxLength?: number;
  placeholder?: string;
  className?: string;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const reverting = useRef(false);
  const saving = useRef<string | null>(null);
  const ref = useRef<HTMLTextAreaElement>(null);
  const shown = draft ?? value;

  useLayoutEffect(() => {
    if (ref.current) fitHeight(ref.current);
  }, [shown]);

  // A narrower column rewraps the text without changing it.
  useLayoutEffect(() => {
    const field = ref.current;
    if (!field || typeof ResizeObserver === 'undefined') return;
    let width = field.clientWidth;
    const observer = new ResizeObserver(() => {
      if (field.clientWidth === width) return;
      width = field.clientWidth;
      fitHeight(field);
    });
    observer.observe(field);
    return () => observer.disconnect();
  }, []);

  async function commit() {
    const next = draft?.trim();
    if (reverting.current || next === undefined || (required && !next)) {
      reverting.current = false;
      setDraft(null);
      return;
    }
    // While a save is on its way, that text is what the field is about to hold.
    if (next === (saving.current ?? value)) {
      if (saving.current === null) setDraft(null);
      return;
    }
    saving.current = next;
    const saved = await onSave(next);
    if (saving.current === next) saving.current = null;
    // Anything typed since this save started stays put.
    if (saved) setDraft((current) => (current === draft ? null : current));
  }

  return (
    <textarea
      aria-label={label}
      className={cn(
        'block w-[calc(100%+1rem)] resize-none overflow-hidden rounded-md bg-transparent outline-none',
        'placeholder:text-muted-foreground/70 hover:bg-muted/40 focus:bg-muted/40',
        '-mx-2 px-2 py-0.5 transition-colors',
        className,
      )}
      maxLength={maxLength}
      onBlur={() => {
        void commit();
      }}
      onChange={(event) =>
        setDraft(multiline ? event.target.value : event.target.value.replace(/\n/g, ' '))
      }
      onKeyDown={(event) => {
        if (event.key === 'Escape') {
          reverting.current = true;
          event.currentTarget.blur();
        } else if (event.key === 'Enter' && !multiline) {
          event.preventDefault();
          event.currentTarget.blur();
        }
      }}
      placeholder={placeholder}
      ref={ref}
      rows={1}
      value={shown}
    />
  );
}
