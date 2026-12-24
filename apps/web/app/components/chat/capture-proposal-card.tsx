import type { CaptureBlock } from '@hominem/chat';
import { format } from 'date-fns';
import { Check, ChevronRight, LoaderCircle } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';

import { Button } from '~/components/ui/button';
import {
  useCaptureProposal,
  useCommitBrainDump,
  type BrainDumpProposalDraft,
} from '~/hooks/use-brain-dump';

import { BrainDumpDialog } from './brain-dump-dialog';
import {
  buildCommitInput,
  type DraftItem,
  type NoteDraft,
  type TaskDraft,
} from './brain-dump-dialog-model';

type CaptureBlockData = CaptureBlock['data'];

function formatDueDate(value: string) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : format(date, 'd MMM yyyy, HH:mm');
}

function errorMessage(error: unknown, fallback: string) {
  return error instanceof Error && error.message ? error.message : fallback;
}

function countLabel(tasks: number, notes: number) {
  return [
    tasks > 0 ? `${tasks} task${tasks === 1 ? '' : 's'}` : null,
    notes > 0 ? `${notes} note${notes === 1 ? '' : 's'}` : null,
  ]
    .filter(Boolean)
    .join(' · ');
}

function toProposal(data: CaptureBlockData): BrainDumpProposalDraft {
  return {
    tasks: data.tasks.map((task) => ({
      title: task.title,
      ...(task.description ? { description: task.description } : {}),
      ...(task.priority ? { priority: task.priority } : {}),
      ...(task.dueAt ? { dueAt: task.dueAt } : {}),
    })),
    notes: data.notes.map((note) => ({
      ...(note.title ? { title: note.title } : {}),
      content: note.content,
    })),
    ...(data.question ? { question: data.question } : {}),
  };
}

function initialItems(data: CaptureBlockData): DraftItem[] {
  return [
    ...data.tasks.map((task): DraftItem => ({
      id: task.id,
      kind: 'task',
      selected: true,
      title: task.title,
      description: task.description ?? '',
      ...(task.priority ? { priority: task.priority } : {}),
      ...(task.dueAt ? { dueAt: task.dueAt } : {}),
    })),
    ...data.notes.map((note): DraftItem => ({
      id: note.id,
      kind: 'note',
      selected: true,
      title: note.title ?? '',
      content: note.content,
    })),
  ];
}

function SavedReceipt({ title, tasks, notes }: { title: string; tasks: number; notes: number }) {
  return (
    <section
      aria-label={title}
      className="w-full max-w-2xl overflow-hidden rounded-3xl border border-border bg-card"
    >
      <div className="flex items-center gap-3 px-4 py-4 sm:px-5">
        <div className="flex size-9 shrink-0 items-center justify-center rounded-full bg-foreground text-background">
          <Check aria-hidden="true" className="size-4" />
        </div>
        <div className="min-w-0">
          <h3 className="text-[15px] font-semibold text-foreground">Saved.</h3>
          <p className="mt-0.5 text-sm text-muted-foreground">{countLabel(tasks, notes)} added.</p>
        </div>
      </div>
      {tasks > 0 ? (
        <div className="border-t border-border px-4 py-2.5 sm:px-5">
          <Link
            to="/tasks"
            className="inline-flex items-center gap-0.5 text-sm font-medium text-foreground hover:underline"
          >
            View tasks
            <ChevronRight aria-hidden="true" className="size-4" />
          </Link>
        </div>
      ) : null}
    </section>
  );
}

export function CaptureProposalCard(data: CaptureBlockData) {
  const [items, setItems] = useState<DraftItem[]>(() => initialItems(data));
  const [reviewOpen, setReviewOpen] = useState(false);
  const [localSaved, setLocalSaved] = useState<{ tasks: number; notes: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const captureState = useCaptureProposal(data.captureId);
  const commit = useCommitBrainDump();

  const savedCounts =
    localSaved ??
    (captureState.data?.status === 'saved' && captureState.data.result
      ? {
          tasks: captureState.data.result.tasks.length,
          notes: captureState.data.result.notes.length,
        }
      : null);

  if (savedCounts) {
    return <SavedReceipt title={data.title} tasks={savedCounts.tasks} notes={savedCounts.notes} />;
  }

  const selected = items.filter((item) => item.selected);

  const toggle = (id: string, checked: boolean) => {
    setItems((current) =>
      current.map((item) => (item.id === id ? { ...item, selected: checked } : item)),
    );
  };

  const handleSave = async () => {
    if (commit.isPending) return;
    setError(null);
    const built = buildCommitInput(items);
    if ('error' in built) {
      setError(built.error);
      return;
    }

    try {
      const result = await commit.mutateAsync({ ...built.input, captureId: data.captureId });
      setLocalSaved({ tasks: result.tasks.length, notes: result.notes.length });
    } catch (err) {
      setError(errorMessage(err, 'Could not save those items right now. Try again.'));
    }
  };

  return (
    <>
      <section
        aria-label={data.title}
        className="w-full max-w-2xl overflow-hidden rounded-3xl border border-border bg-card"
      >
        <header className="flex items-start justify-between gap-4 px-4 py-3.5 sm:px-5">
          <div className="min-w-0">
            <h3 className="text-[15px] font-semibold text-foreground">{data.title}</h3>
            <p className="mt-0.5 text-[13px] text-muted-foreground">
              {countLabel(data.tasks.length, data.notes.length)}
            </p>
          </div>
        </header>

        {data.question ? (
          <div className="border-t border-border bg-muted/50 px-4 py-3 text-sm sm:px-5">
            <span className="font-medium">One thing I wasn&apos;t sure about:</span> {data.question}
          </div>
        ) : null}

        <div className="max-h-72 overflow-y-auto border-t border-border">
          {data.tasks.length > 0 ? (
            <div>
              <p className="bg-muted/30 px-4 py-1.5 text-[11px] font-medium tracking-wide text-muted-foreground uppercase sm:px-5">
                Tasks
              </p>
              <ul className="divide-y divide-border">
                {items
                  .filter((item): item is TaskDraft => item.kind === 'task')
                  .map((item) => (
                    <li key={item.id}>
                      <label className="flex cursor-pointer items-start gap-3 px-4 py-2.5 hover:bg-muted/30 sm:px-5">
                        <input
                          type="checkbox"
                          checked={item.selected}
                          onChange={(event) => toggle(item.id, event.target.checked)}
                          aria-label={`Include task ${item.title}`}
                          className="mt-1 size-4 shrink-0 accent-foreground"
                        />
                        <span className="min-w-0 flex-1">
                          <span className="block text-sm font-medium text-foreground">
                            {item.title}
                          </span>
                          {item.description ? (
                            <span className="mt-0.5 block truncate text-xs text-muted-foreground">
                              {item.description}
                            </span>
                          ) : null}
                          {item.priority || item.dueAt ? (
                            <span className="mt-1 flex flex-wrap items-center gap-1.5">
                              {item.priority ? (
                                <span className="rounded-full bg-muted px-2 py-0.5 text-[11px] text-muted-foreground">
                                  {item.priority} priority
                                </span>
                              ) : null}
                              {item.dueAt ? (
                                <span className="rounded-full bg-muted px-2 py-0.5 text-[11px] text-muted-foreground">
                                  Due {formatDueDate(item.dueAt)}
                                </span>
                              ) : null}
                            </span>
                          ) : null}
                        </span>
                      </label>
                    </li>
                  ))}
              </ul>
            </div>
          ) : null}

          {data.notes.length > 0 ? (
            <div>
              <p className="bg-muted/30 px-4 py-1.5 text-[11px] font-medium tracking-wide text-muted-foreground uppercase sm:px-5">
                Notes
              </p>
              <ul className="divide-y divide-border">
                {items
                  .filter((item): item is NoteDraft => item.kind === 'note')
                  .map((item) => (
                    <li key={item.id}>
                      <label className="flex cursor-pointer items-start gap-3 px-4 py-2.5 hover:bg-muted/30 sm:px-5">
                        <input
                          type="checkbox"
                          checked={item.selected}
                          onChange={(event) => toggle(item.id, event.target.checked)}
                          aria-label={`Include note ${item.title.trim() || 'note'}`}
                          className="mt-1 size-4 shrink-0 accent-foreground"
                        />
                        <span className="min-w-0 flex-1">
                          {item.title.trim() ? (
                            <span className="block text-sm font-medium text-foreground">
                              {item.title}
                            </span>
                          ) : null}
                          <span className="block text-xs leading-5 whitespace-pre-wrap text-muted-foreground">
                            {item.content}
                          </span>
                        </span>
                      </label>
                    </li>
                  ))}
              </ul>
            </div>
          ) : null}
        </div>

        {error ? (
          <p
            role="alert"
            className="border-t border-border bg-muted/30 px-4 py-2.5 text-sm sm:px-5"
          >
            {error}
          </p>
        ) : null}

        <footer className="flex flex-col-reverse gap-2 border-t border-border bg-muted/30 px-4 py-3 sm:flex-row sm:items-center sm:justify-between sm:px-5">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => setReviewOpen(true)}
            disabled={commit.isPending}
          >
            Review &amp; edit
          </Button>
          <Button
            type="button"
            size="sm"
            onClick={handleSave}
            disabled={selected.length === 0 || commit.isPending}
          >
            {commit.isPending ? <LoaderCircle aria-hidden="true" className="animate-spin" /> : null}
            Save {selected.length} item{selected.length === 1 ? '' : 's'}
          </Button>
        </footer>
      </section>

      <BrainDumpDialog
        open={reviewOpen}
        onOpenChange={setReviewOpen}
        initialProposal={toProposal(data)}
        captureId={data.captureId}
      />
    </>
  );
}
