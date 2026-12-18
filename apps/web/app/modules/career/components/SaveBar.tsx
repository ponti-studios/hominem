import { Button } from '@ponti-studios/ui/primitives';
import { useState } from 'react';

import { cn } from '~/lib/utils';

// Sticks to the bottom via plain CSS `position: sticky` (no scroll listeners),
// and animates in/out as `dirty` changes.
export function SaveBar({
  dirty,
  isSaving,
  error,
  label = 'Save changes',
  savingLabel = 'Saving...',
}: {
  dirty: boolean;
  isSaving: boolean;
  error?: string | null;
  label?: string;
  savingLabel?: string;
}) {
  const [status, setStatus] = useState({ dirty, rendered: dirty, exiting: false });

  if (status.dirty !== dirty) {
    if (dirty) {
      setStatus({ dirty, rendered: true, exiting: false });
    } else if (status.rendered) {
      setStatus({ dirty, rendered: true, exiting: true });
    } else {
      setStatus({ dirty, rendered: false, exiting: false });
    }
  }

  const { rendered, exiting } = status;
  if (!rendered) return null;

  return (
    <div className="sticky bottom-4 z-40 flex justify-end pt-4" aria-live="polite">
      <div
        className={cn(
          'flex items-center gap-3 rounded-sm border border-border bg-card px-4 py-2',
          exiting ? 'animate-save-bar-out' : 'animate-save-bar-in',
        )}
        onAnimationEnd={() => {
          if (exiting) setStatus((current) => ({ ...current, rendered: false }));
        }}
      >
        {error ? (
          <p className="body-3 text-destructive">{error}</p>
        ) : (
          <p className="body-3 text-muted-foreground">You have unsaved changes</p>
        )}
        <Button
          type="submit"
          size="sm"
          disabled={isSaving}
          isLoading={isSaving}
          loadingLabel={savingLabel}
        >
          {label}
        </Button>
      </div>
    </div>
  );
}
