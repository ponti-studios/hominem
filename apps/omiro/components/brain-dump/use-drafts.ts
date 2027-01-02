import { useState } from 'react';

import type { Draft } from './brain-dump-model';

/** The proposed items while someone chooses among them, and the one open for editing. */
export function useDrafts(initial: () => Draft[]) {
  const [drafts, setDrafts] = useState(initial);
  const [editingId, setEditingId] = useState<string | null>(null);
  const change = (next: Draft) =>
    setDrafts((current) => current.map((draft) => (draft.id === next.id ? next : draft)));
  return {
    change,
    drafts,
    edit: setEditingId,
    editing: drafts.find((draft) => draft.id === editingId) ?? null,
    replace: setDrafts,
    selectedCount: drafts.filter((draft) => draft.selected).length,
  };
}
