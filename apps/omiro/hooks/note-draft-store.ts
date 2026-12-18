import { useSyncExternalStore } from 'react';

export interface NoteDraft {
  title: string;
  content: string;
}

export interface NoteDraftSummary {
  length: number;
  readMinutes: number;
  wordCount: number;
}

const SUMMARY_THROTTLE_MS = 250;

function summarize(content: string): NoteDraftSummary {
  const trimmed = content.trim();
  const wordCount = trimmed.length > 0 ? trimmed.split(/\s+/).length : 0;
  return { length: content.length, readMinutes: Math.round(wordCount / 200), wordCount };
}

export function createNoteDraftStore(initial: NoteDraft) {
  let draft = initial;
  let summary = summarize(initial.content);
  let timer: ReturnType<typeof setTimeout> | null = null;
  const listeners = new Set<() => void>();

  const refreshSummary = () => {
    timer = null;
    const next = summarize(draft.content);
    if (
      next.length === summary.length &&
      next.wordCount === summary.wordCount &&
      next.readMinutes === summary.readMinutes
    ) {
      return;
    }
    summary = next;
    listeners.forEach((listener) => listener());
  };

  return {
    get: () => draft,
    set(next: NoteDraft) {
      draft = next;
      if (timer === null) {
        timer = setTimeout(refreshSummary, SUMMARY_THROTTLE_MS);
      }
    },
    getSummary: () => summary,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    dispose() {
      if (timer !== null) {
        clearTimeout(timer);
        timer = null;
      }
      listeners.clear();
    },
  };
}

export type NoteDraftStore = ReturnType<typeof createNoteDraftStore>;

export function useNoteDraftSummary(store: NoteDraftStore): NoteDraftSummary {
  return useSyncExternalStore(store.subscribe, store.getSummary, store.getSummary);
}
