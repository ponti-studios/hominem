import { Dialog, DialogContent, DialogHeader, DialogTitle } from '~/components/ui/dialog';

type ActionDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  children: React.ReactNode;
};

/** The shell for a small focused job: one title, then stacked sections that scroll if they must. */
export function ActionDialog({ open, onOpenChange, title, children }: ActionDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[85dvh] grid-cols-1 gap-0 overflow-y-auto rounded-3xl p-5 sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
        </DialogHeader>
        {children}
      </DialogContent>
    </Dialog>
  );
}
