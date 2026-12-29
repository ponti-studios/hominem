import { Check, Copy, Link2 } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

import { Button } from '~/components/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '~/components/ui/dialog';
import { Input } from '~/components/ui/input';

function useShareOrigin() {
  const [origin, setOrigin] = useState('');
  useEffect(() => {
    setOrigin(window.location.origin);
  }, []);
  return origin;
}

function useCopyState() {
  const [copied, setCopied] = useState(false);
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );

  async function copy(path: string, origin: string): Promise<boolean> {
    const url = new URL(path, origin).toString();
    let ok = false;
    try {
      await navigator.clipboard.writeText(url);
      ok = true;
    } catch {
      const field = document.createElement('textarea');
      field.value = url;
      field.setAttribute('readonly', '');
      field.style.position = 'fixed';
      field.style.opacity = '0';
      document.body.appendChild(field);
      field.select();
      try {
        ok = document.execCommand('copy');
      } catch {
        ok = false;
      }
      field.remove();
    }
    if (!ok) {
      setFailedUrl(url);
      return false;
    }
    setCopied(true);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setCopied(false), 2000);
    return true;
  }

  return { copied, copy, failedUrl, clearFailedUrl: () => setFailedUrl(null) };
}

function ManualCopyDialog({ url, onClose }: { url: string | null; onClose: () => void }) {
  return (
    <Dialog onOpenChange={(open) => !open && onClose()} open={url !== null}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Link2 aria-hidden className="size-4" /> Copy link
          </DialogTitle>
        </DialogHeader>
        <p className="text-sm text-muted-foreground">
          Clipboard access was blocked. Select the link below and copy it manually.
        </p>
        <Input
          aria-label="Share link"
          autoFocus
          className="font-mono text-xs"
          onFocus={(event) => event.currentTarget.select()}
          readOnly
          value={url ?? ''}
        />
      </DialogContent>
    </Dialog>
  );
}

export function CopyLinkButton({
  path,
  label = 'Copy link',
  ariaLabel,
  iconOnly = false,
  variant = 'outline',
}: {
  path: string;
  label?: string;
  ariaLabel?: string;
  iconOnly?: boolean;
  variant?: 'outline' | 'ghost';
}) {
  const origin = useShareOrigin();
  const { copied, copy, failedUrl, clearFailedUrl } = useCopyState();
  const accessibleLabel = copied ? 'Copied' : (ariaLabel ?? label);
  return (
    <>
      <Button
        aria-label={accessibleLabel}
        disabled={!origin}
        onClick={() => {
          void copy(path, origin);
        }}
        size={iconOnly ? 'icon-sm' : 'xs'}
        title={accessibleLabel}
        type="button"
        variant={variant}
      >
        {copied ? (
          <Check aria-hidden className={iconOnly ? 'size-4' : 'size-3.5'} />
        ) : (
          <Copy aria-hidden className={iconOnly ? 'size-4' : 'size-3.5'} />
        )}
        {iconOnly ? null : copied ? 'Copied' : label}
      </Button>
      <ManualCopyDialog onClose={clearFailedUrl} url={failedUrl} />
    </>
  );
}
