import type { BrainDumpCommitInput } from '@hominem/rpc/types';

import type { BrainDumpProposalDraft } from '~/hooks/use-brain-dump';

export type TaskDraft = {
  id: string;
  kind: 'task';
  selected: boolean;
  title: string;
  description: string;
  priority?: 'low' | 'medium' | 'high';
  dueAt?: string;
};

export type NoteDraft = {
  id: string;
  kind: 'note';
  selected: boolean;
  title: string;
  content: string;
};

export type DraftItem = TaskDraft | NoteDraft;
export type BrainDumpPhase = 'compose' | 'review' | 'saved';

export function buildDraftItems(
  proposal: BrainDumpProposalDraft,
  createId: () => string,
): DraftItem[] {
  return [
    ...proposal.tasks.map((task): TaskDraft => ({
      id: createId(),
      kind: 'task',
      selected: true,
      title: task.title,
      description: task.description ?? '',
      ...(task.priority ? { priority: task.priority } : {}),
      ...(task.dueAt ? { dueAt: task.dueAt } : {}),
    })),
    ...proposal.notes.map((note): NoteDraft => ({
      id: createId(),
      kind: 'note',
      selected: true,
      title: note.title ?? '',
      content: note.content,
    })),
  ];
}

export function buildCommitInput(
  items: readonly DraftItem[],
): { input: BrainDumpCommitInput } | { error: string } {
  const selected = items.filter((item) => item.selected);
  if (selected.length === 0) return { error: 'Pick at least one item to save.' };

  const invalid = selected.some((item) =>
    item.kind === 'task' ? !item.title.trim() : !item.content.trim(),
  );
  if (invalid) {
    return { error: 'Give every selected task a title and every selected note some content.' };
  }

  const tasks = selected.flatMap((item) => {
    if (item.kind !== 'task') return [];
    const title = item.title.trim();
    const description = item.description.trim();
    return [
      {
        title,
        ...(description ? { description } : {}),
        ...(item.priority ? { priority: item.priority } : {}),
        ...(item.dueAt ? { dueAt: item.dueAt } : {}),
      },
    ];
  });

  const notes = selected.flatMap((item) => {
    if (item.kind !== 'note') return [];
    const title = item.title.trim();
    return [{ ...(title ? { title } : {}), content: item.content.trim() }];
  });

  return {
    input: {
      ...(tasks.length > 0 ? { tasks } : {}),
      ...(notes.length > 0 ? { notes } : {}),
    },
  };
}
