import { useRef, useState, type FormEvent } from 'react';

import {
  useCommitBrainDump,
  useExtractBrainDump,
  type BrainDumpProposalDraft,
  type BrainDumpSavedItems,
} from '~/hooks/use-brain-dump';

import {
  buildCommitInput,
  buildDraftItems,
  type BrainDumpPhase,
  type DraftItem,
  type NoteDraft,
  type TaskDraft,
} from './brain-dump-dialog-model';

export type BrainDumpInitialState = {
  captureId?: string;
  proposal?: BrainDumpProposalDraft;
};

function errorMessage(error: unknown, fallback: string) {
  return error instanceof Error && error.message ? error.message : fallback;
}

export function useBrainDumpFlow(initial?: BrainDumpInitialState) {
  const nextId = useRef(0);
  const createId = () => `brain-dump-${++nextId.current}`;

  const [phase, setPhase] = useState<BrainDumpPhase>(() =>
    initial?.proposal ? 'review' : 'compose',
  );
  const [text, setText] = useState('');
  const [captureId, setCaptureId] = useState<string | undefined>(initial?.captureId);
  const [items, setItems] = useState<DraftItem[]>(() =>
    initial?.proposal ? buildDraftItems(initial.proposal, createId) : [],
  );
  const [question, setQuestion] = useState<string | null>(initial?.proposal?.question ?? null);
  const [saved, setSaved] = useState<BrainDumpSavedItems | null>(null);
  const [error, setError] = useState<string | null>(null);
  const extract = useExtractBrainDump();
  const commit = useCommitBrainDump();

  const reset = () => {
    commit.reset();
    setError(null);
    setSaved(null);
    setText('');
    nextId.current = 0;

    if (initial?.proposal) {
      setPhase('review');
      setCaptureId(initial.captureId);
      setItems(buildDraftItems(initial.proposal, createId));
      setQuestion(initial.proposal.question ?? null);
      return;
    }

    setPhase('compose');
    setCaptureId(undefined);
    setItems([]);
    setQuestion(null);
  };

  const updateTask = (
    id: string,
    patch: Partial<Pick<TaskDraft, 'selected' | 'title' | 'description'>>,
  ) => {
    setItems((current) =>
      current.map((item) =>
        item.id === id && item.kind === 'task' ? { ...item, ...patch } : item,
      ),
    );
  };

  const updateNote = (
    id: string,
    patch: Partial<Pick<NoteDraft, 'selected' | 'title' | 'content'>>,
  ) => {
    setItems((current) =>
      current.map((item) =>
        item.id === id && item.kind === 'note' ? { ...item, ...patch } : item,
      ),
    );
  };

  const handleExtract = async (event: FormEvent) => {
    event.preventDefault();
    if (!text.trim() || extract.isPending) return;
    setError(null);

    try {
      const { captureId: newCaptureId, proposal } = await extract.extract({
        text: text.trim(),
        referenceDate: new Date().toISOString(),
        timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      });
      setCaptureId(newCaptureId);
      setItems(buildDraftItems(proposal, createId));
      setQuestion(proposal.question ?? null);
      setPhase('review');
    } catch (err) {
      setError(errorMessage(err, 'Could not organize that right now. Try again.'));
    }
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
      const result = await commit.mutateAsync({
        ...built.input,
        ...(captureId ? { captureId } : {}),
      });
      setSaved(result);
      setPhase('saved');
    } catch (err) {
      setError(errorMessage(err, 'Could not save those items right now. Try again.'));
    }
  };

  const editDump = () => {
    setError(null);
    setPhase('compose');
  };

  return {
    phase,
    text,
    setText,
    captureId,
    items,
    question,
    saved,
    error,
    extracting: extract.isPending,
    saving: commit.isPending,
    updateTask,
    updateNote,
    handleExtract,
    handleSave,
    editDump,
    reset,
  };
}
