import type { CodeHeaderProps } from '@assistant-ui/react-markdown';
import { Check, Copy } from 'lucide-react';
import { useEffect, useState } from 'react';

export function CodeHeader({ language, code }: CodeHeaderProps) {
  const [status, setStatus] = useState<'idle' | 'copied' | 'failed'>('idle');

  useEffect(() => {
    if (status === 'idle') return;
    const timeout = setTimeout(() => setStatus('idle'), 2000);
    return () => clearTimeout(timeout);
  }, [status]);

  async function copyCode() {
    try {
      await navigator.clipboard.writeText(code);
      setStatus('copied');
    } catch {
      setStatus('failed');
    }
  }

  return (
    <div className="chat-code-header">
      <span>{language || 'text'}</span>
      <button
        aria-label="Copy code"
        className="inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-muted-foreground hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground"
        onClick={copyCode}
        type="button"
      >
        {status === 'copied' ? (
          <Check aria-hidden="true" size={14} />
        ) : (
          <Copy aria-hidden="true" size={14} />
        )}
        <span aria-live="polite">
          {status === 'copied' ? 'Copied' : status === 'failed' ? 'Copy failed' : 'Copy'}
        </span>
      </button>
    </div>
  );
}
