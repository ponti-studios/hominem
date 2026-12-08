import { Button } from '~/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '~/components/ui/dialog';

type ConfirmProps = {
  title: string;
  description: string;
  confirmLabel: string;
  busy: boolean;
  error?: string;
  onConfirm: () => void;
  /** What the other button says, and does. */
  cancelLabel?: string;
  onCancel: () => void;
};

/** "Are you sure?" for the changes that can't be taken back, inside a dialog that's already up. */
export function ConfirmStep({
  title,
  description,
  confirmLabel,
  busy,
  error,
  onConfirm,
  cancelLabel = 'Cancel',
  onCancel,
}: ConfirmProps) {
  return (
    <>
      <DialogHeader>
        <DialogTitle>{title}</DialogTitle>
        <DialogDescription>{description}</DialogDescription>
      </DialogHeader>
      {error ? (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : null}
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onCancel}>
          {cancelLabel}
        </Button>
        <Button type="button" disabled={busy} onClick={onConfirm}>
          {confirmLabel}
        </Button>
      </DialogFooter>
    </>
  );
}

/** The same question in a dialog of its own. */
export function ConfirmDialog(props: ConfirmProps) {
  return (
    <Dialog open onOpenChange={(open) => !open && props.onCancel()}>
      <DialogContent className="rounded-2xl">
        <ConfirmStep {...props} />
      </DialogContent>
    </Dialog>
  );
}
