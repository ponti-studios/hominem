// Chat entry point for brain-dump capture. Compose -> editable review -> save; the server only
// writes when the user approves the selection from the review step.
import { format } from 'date-fns';
import { Brain, Check, ChevronLeft, LoaderCircle, Sparkles } from 'lucide-react';
import type { FormEvent } from 'react';
import { Link } from 'react-router';

import { Button } from '~/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '~/components/ui/dialog';
import { Input } from '~/components/ui/input';
import type { BrainDumpProposalDraft, BrainDumpSavedItems } from '~/hooks/use-brain-dump';

import type { DraftItem, NoteDraft, TaskDraft } from './brain-dump-dialog-model';
import { useBrainDumpFlow } from './use-brain-dump-dialog';

function formatDueDate(value: string) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : format(date, 'd MMM yyyy, HH:mm');
}

function DraftCard({
  item,
  onTaskChange,
  onNoteChange,
}: {
  item: DraftItem;
  onTaskChange: (
    id: string,
    patch: Partial<Pick<TaskDraft, 'selected' | 'title' | 'description'>>,
  ) => void;
  onNoteChange: (
    id: string,
    patch: Partial<Pick<NoteDraft, 'selected' | 'title' | 'content'>>,
  ) => void;
}) {
  const label = item.kind === 'task' ? 'Task' : 'Note';
  const name = item.title.trim() || label.toLowerCase();

  return (
    <div
      className={`rounded-2xl border p-3.5 transition-opacity ${
        item.selected ? 'border-border bg-background' : 'border-border/60 bg-muted/30 opacity-65'
      }`}
    >
      <div className="flex items-start gap-3">
        <input
          id={`${item.id}-include`}
          type="checkbox"
          checked={item.selected}
          aria-label={`Include ${label.toLowerCase()} ${name}`}
          onChange={(event) => {
            const selected = event.target.checked;
            if (item.kind === 'task') onTaskChange(item.id, { selected });
            else onNoteChange(item.id, { selected });
          }}
          className="mt-1.5 size-4 shrink-0 accent-foreground"
        />
        <div className="min-w-0 flex-1 space-y-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="rounded-full bg-muted px-2 py-0.5 text-[11px] font-medium tracking-wide text-muted-foreground uppercase">
              {label}
            </span>
            {item.kind === 'task' && item.priority ? (
              <span className="rounded-full bg-muted px-2 py-0.5 text-[11px] text-muted-foreground">
                {item.priority} priority
              </span>
            ) : null}
            {item.kind === 'task' && item.dueAt ? (
              <span className="rounded-full bg-muted px-2 py-0.5 text-[11px] text-muted-foreground">
                Due {formatDueDate(item.dueAt)}
              </span>
            ) : null}
          </div>
          <Input
            aria-label={`${label} title`}
            value={item.title}
            placeholder={item.kind === 'task' ? 'Task title' : 'Note title (optional)'}
            onChange={(event) => {
              const title = event.target.value;
              if (item.kind === 'task') onTaskChange(item.id, { title });
              else onNoteChange(item.id, { title });
            }}
            className="h-9 bg-background"
          />
          {item.kind === 'task' ? (
            <textarea
              aria-label="Task details"
              rows={2}
              value={item.description}
              placeholder="Details (optional)"
              onChange={(event) => onTaskChange(item.id, { description: event.target.value })}
              className="w-full resize-y rounded-xl border border-border bg-background px-3 py-2 text-sm leading-5 outline-none placeholder:text-muted-foreground focus-visible:border-foreground/40 focus-visible:ring-3 focus-visible:ring-ring/30"
            />
          ) : (
            <textarea
              aria-label="Note content"
              rows={4}
              value={item.content}
              placeholder="What should I remember?"
              onChange={(event) => onNoteChange(item.id, { content: event.target.value })}
              className="w-full resize-y rounded-xl border border-border bg-background px-3 py-2 text-sm leading-5 outline-none placeholder:text-muted-foreground focus-visible:border-foreground/40 focus-visible:ring-3 focus-visible:ring-ring/30"
            />
          )}
        </div>
      </div>
    </div>
  );
}

function ErrorMessage({ error }: { error: string | null }) {
  if (!error) return null;
  return (
    <p role="alert" className="rounded-xl border border-border bg-muted px-3 py-2 text-sm">
      {error}
    </p>
  );
}

function ComposeForm({
  text,
  onTextChange,
  onSubmit,
  error,
  extracting,
  onCancel,
}: {
  text: string;
  onTextChange: (text: string) => void;
  onSubmit: (event: FormEvent) => void;
  error: string | null;
  extracting: boolean;
  onCancel: () => void;
}) {
  return (
    <form onSubmit={onSubmit} className="space-y-3">
      <label htmlFor="brain-dump-text" className="block text-sm font-medium">
        What&apos;s on your mind?
      </label>
      <textarea
        id="brain-dump-text"
        rows={8}
        value={text}
        onChange={(event) => onTextChange(event.target.value)}
        placeholder="Call the dentist tomorrow, email Sam about the deck by Friday, and remember I parked on level 3…"
        className="min-h-44 w-full resize-y rounded-2xl border border-border bg-background px-3.5 py-3 text-[15px] leading-6 outline-none placeholder:text-muted-foreground focus-visible:border-foreground/40 focus-visible:ring-3 focus-visible:ring-ring/30"
      />
      <p className="text-xs text-muted-foreground">
        Tasks get dates and priorities when you mention them. Everything else worth keeping becomes
        a note.
      </p>
      <ErrorMessage error={error} />
      <div className="flex justify-end gap-2 pt-1">
        <Button type="button" variant="ghost" onClick={onCancel}>
          Cancel
        </Button>
        <Button type="submit" disabled={!text.trim() || extracting}>
          {extracting ? (
            <LoaderCircle aria-hidden="true" className="animate-spin" />
          ) : (
            <Sparkles aria-hidden="true" />
          )}
          Organize
        </Button>
      </div>
    </form>
  );
}

function DraftSection({
  title,
  items,
  onTaskChange,
  onNoteChange,
}: {
  title: string;
  items: DraftItem[];
  onTaskChange: (
    id: string,
    patch: Partial<Pick<TaskDraft, 'selected' | 'title' | 'description'>>,
  ) => void;
  onNoteChange: (
    id: string,
    patch: Partial<Pick<NoteDraft, 'selected' | 'title' | 'content'>>,
  ) => void;
}) {
  return (
    <section aria-label={title} className="space-y-2">
      <h3 className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
        {title} · {items.length}
      </h3>
      {items.map((item) => (
        <DraftCard
          key={item.id}
          item={item}
          onTaskChange={onTaskChange}
          onNoteChange={onNoteChange}
        />
      ))}
    </section>
  );
}

function ReviewBody({
  items,
  question,
  error,
  onTaskChange,
  onNoteChange,
  onEdit,
}: {
  items: DraftItem[];
  question: string | null;
  error: string | null;
  onTaskChange: (
    id: string,
    patch: Partial<Pick<TaskDraft, 'selected' | 'title' | 'description'>>,
  ) => void;
  onNoteChange: (
    id: string,
    patch: Partial<Pick<NoteDraft, 'selected' | 'title' | 'content'>>,
  ) => void;
  onEdit?: () => void;
}) {
  const tasks = items.filter((item) => item.kind === 'task');
  const notes = items.filter((item) => item.kind === 'note');

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm font-medium">
          {items.length === 0
            ? 'Nothing to save yet.'
            : `${items.length} item${items.length === 1 ? '' : 's'} found`}
        </p>
        {onEdit ? (
          <button
            type="button"
            onClick={onEdit}
            className="text-sm font-medium text-muted-foreground hover:text-foreground"
          >
            Edit dump
          </button>
        ) : null}
      </div>
      {question ? (
        <div className="flex gap-2 rounded-2xl border border-border bg-muted/50 px-3.5 py-3 text-sm">
          <Sparkles aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
          <p>
            <span className="font-medium">One thing I wasn&apos;t sure about:</span> {question}
          </p>
        </div>
      ) : null}
      {items.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-border px-4 py-6 text-center text-sm text-muted-foreground">
          Try adding a task or a detail to remember.
        </p>
      ) : (
        <>
          {tasks.length > 0 ? (
            <DraftSection
              title="Tasks"
              items={tasks}
              onTaskChange={onTaskChange}
              onNoteChange={onNoteChange}
            />
          ) : null}
          {notes.length > 0 ? (
            <DraftSection
              title="Notes"
              items={notes}
              onTaskChange={onTaskChange}
              onNoteChange={onNoteChange}
            />
          ) : null}
        </>
      )}
      <ErrorMessage error={error} />
    </div>
  );
}

function ReviewFooter({
  selectedCount,
  saving,
  onBack,
  onSave,
}: {
  selectedCount: number;
  saving: boolean;
  onBack?: () => void;
  onSave: () => void;
}) {
  return (
    <div
      className={`flex items-center gap-2 border-t border-border bg-muted/30 px-5 py-3.5 ${
        onBack ? 'justify-between' : 'justify-end'
      }`}
    >
      {onBack ? (
        <Button type="button" variant="ghost" onClick={onBack}>
          <ChevronLeft aria-hidden="true" />
          Back
        </Button>
      ) : null}
      <Button type="button" onClick={onSave} disabled={selectedCount === 0 || saving}>
        {saving ? <LoaderCircle aria-hidden="true" className="animate-spin" /> : null}
        Save {selectedCount} item{selectedCount === 1 ? '' : 's'}
      </Button>
    </div>
  );
}

function SavedPanel({ saved }: { saved: BrainDumpSavedItems }) {
  return (
    <div className="flex flex-col items-center gap-4 py-8 text-center">
      <div className="flex size-12 items-center justify-center rounded-full bg-foreground text-background">
        <Check aria-hidden="true" className="size-5" />
      </div>
      <div className="space-y-1">
        <h3 className="text-lg font-semibold">Saved.</h3>
        <p className="text-sm text-muted-foreground">
          {[
            saved.tasks.length > 0
              ? `${saved.tasks.length} task${saved.tasks.length === 1 ? '' : 's'}`
              : null,
            saved.notes.length > 0
              ? `${saved.notes.length} note${saved.notes.length === 1 ? '' : 's'}`
              : null,
          ]
            .filter(Boolean)
            .join(' and ')}{' '}
          added.
        </p>
      </div>
    </div>
  );
}

function SavedFooter({ saved, onDone }: { saved: BrainDumpSavedItems; onDone: () => void }) {
  return (
    <div className="flex flex-col-reverse gap-2 border-t border-border bg-muted/30 px-5 py-3.5 sm:flex-row sm:justify-end">
      {saved.tasks.length > 0 ? (
        <Button variant="outline" asChild>
          <Link to="/tasks" onClick={onDone}>
            View tasks
          </Link>
        </Button>
      ) : null}
      <Button onClick={onDone}>Done</Button>
    </div>
  );
}

export function BrainDumpDialog({
  open,
  onOpenChange,
  initialProposal,
  captureId,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  initialProposal?: BrainDumpProposalDraft;
  captureId?: string;
}) {
  const flow = useBrainDumpFlow({
    ...(captureId ? { captureId } : {}),
    ...(initialProposal ? { proposal: initialProposal } : {}),
  });
  const handleOpenChange = (nextOpen: boolean) => {
    if (!nextOpen) flow.reset();
    onOpenChange(nextOpen);
  };
  const selectedCount = flow.items.filter((item) => item.selected).length;
  const canEditDump = !initialProposal;

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="flex max-h-[90dvh] flex-col gap-0 overflow-hidden rounded-3xl p-0 sm:max-w-2xl">
        <DialogHeader className="border-b border-border px-5 py-4 pr-12">
          <DialogTitle className="flex items-center gap-2 text-base">
            <Brain aria-hidden="true" className="size-4" />
            Brain dump
          </DialogTitle>
          <DialogDescription>
            Drop everything on your mind. I&apos;ll sort it into tasks and notes, and nothing is
            saved until you approve.
          </DialogDescription>
        </DialogHeader>
        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">
          {flow.phase === 'compose' ? (
            <ComposeForm
              text={flow.text}
              onTextChange={flow.setText}
              onSubmit={flow.handleExtract}
              error={flow.error}
              extracting={flow.extracting}
              onCancel={() => handleOpenChange(false)}
            />
          ) : null}
          {flow.phase === 'review' ? (
            <ReviewBody
              items={flow.items}
              question={flow.question}
              error={flow.error}
              onTaskChange={flow.updateTask}
              onNoteChange={flow.updateNote}
              onEdit={canEditDump ? flow.editDump : undefined}
            />
          ) : null}
          {flow.phase === 'saved' && flow.saved ? <SavedPanel saved={flow.saved} /> : null}
        </div>
        {flow.phase === 'review' ? (
          <ReviewFooter
            selectedCount={selectedCount}
            saving={flow.saving}
            onBack={canEditDump ? flow.editDump : undefined}
            onSave={flow.handleSave}
          />
        ) : null}
        {flow.phase === 'saved' && flow.saved ? (
          <SavedFooter saved={flow.saved} onDone={() => handleOpenChange(false)} />
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
