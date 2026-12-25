import { Check, Copy } from 'lucide-react';
import { useEffect, useState } from 'react';

import { cn } from '~/lib/utils';

/** Copies one message's text, with the same feedback as the code-block copy button. */
export function ChatMessageCopy({ text }: { text: string }) {
  const [status, setStatus] = useState<'idle' | 'copied' | 'failed'>('idle');

  useEffect(() => {
    if (status === 'idle') return;
    const timeout = setTimeout(() => setStatus('idle'), 2000);
    return () => clearTimeout(timeout);
  }, [status]);

  if (!text.trim()) return null;

  async function copyMessage() {
    try {
      await navigator.clipboard.writeText(text);
      setStatus('copied');
    } catch {
      setStatus('failed');
    }
  }

  return (
    <button
      aria-label="Copy message"
      className={cn(
        'inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] font-medium text-muted-foreground transition-opacity hover:bg-muted hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground',
        status === 'idle'
          ? 'opacity-100 md:opacity-0 md:group-focus-within:opacity-100 md:group-hover:opacity-100'
          : 'opacity-100',
      )}
      onClick={() => {
        void copyMessage();
      }}
      title="Copy message"
      type="button"
    >
      {status === 'copied' ? (
        <Check aria-hidden="true" size={12} />
      ) : (
        <Copy aria-hidden="true" size={12} />
      )}
      <span aria-live="polite">
        {status === 'copied' ? 'Copied' : status === 'failed' ? 'Copy failed' : 'Copy'}
      </span>
    </button>
  );
}
