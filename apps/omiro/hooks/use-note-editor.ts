import { useApiClient } from '@hominem/rpc/react';
import type { Note } from '@hominem/rpc/types';
import { logger } from '@hominem/telemetry';
import { useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Alert, AppState } from 'react-native';

import { useLatch } from '~/hooks/use-latch';
import { patchInboxEntity } from '~/services/inbox/inbox-entities';
import { invalidateInboxQueries } from '~/services/inbox/inbox-refresh';
import { noteKeys } from '~/services/notes/query-keys';
import t from '~/translations';

import { createDebouncedNoteSaver, type NoteSavePayload } from './debounced-note-saver';

const NOTE_SAVE_DEBOUNCE_MS = 600;

function isNotFound(error: unknown) {
  return error instanceof Error && 'status' in error && error.status === 404;
}

export type NoteSaveStatus = 'saving' | 'saved' | 'error';

/** The id the editor uses for a note that has not been created yet. */
export const NEW_NOTE_ID = 'new';

/** A value that outlives renders and can be changed from callbacks without re-rendering. */
export function createHolder<T>(initial: T) {
  let value = initial;
  return {
    get: () => value,
    set: (next: T) => {
      value = next;
    },
  };
}

// `noteId` may be NEW_NOTE_ID: the note is then created by the first save that has a body (the server
// refuses an empty note), and every save after that updates it. `onCreated` hears about the new id.
export function useNoteEditor(initialNoteId: string, onCreated?: (noteId: string) => void) {
  const [createdId] = useState(() => createHolder<string | null>(null));
  const [onCreatedHolder] = useState(() => createHolder(onCreated));
  useEffect(() => {
    onCreatedHolder.set(onCreated);
  });
  const client = useApiClient();
  const queryClient = useQueryClient();
  const saveErrorShown = useLatch();
  const [saveStatus, setSaveStatus] = useState<NoteSaveStatus>('saved');

  const commitServerResponse = useCallback(
    (updatedNote: Note) => {
      saveErrorShown.release();
      setSaveStatus('saved');
      queryClient.setQueryData<Note>(noteKeys.detail(updatedNote.id), updatedNote);
      patchInboxEntity(
        queryClient,
        { kind: 'note', entityId: updatedNote.id },
        {
          preview: updatedNote.excerpt,
          title: updatedNote.title,
          updatedAt: updatedNote.updatedAt,
        },
      );
      void invalidateInboxQueries(queryClient);
    },
    [queryClient, saveErrorShown],
  );

  const persistSave = useCallback(
    async ({ content, fileIds, title }: NoteSavePayload) => {
      const existingId = createdId.get() ?? (initialNoteId === NEW_NOTE_ID ? null : initialNoteId);
      if (existingId === null) {
        const res = await client.api.notes.$post({
          json: {
            content: content.trim(),
            ...(title ? { title } : {}),
            ...(fileIds.length > 0 ? { fileIds } : {}),
          },
        });
        const created: Note = await res.json();
        createdId.set(created.id);
        onCreatedHolder.get()?.(created.id);
        return created;
      }
      const res = await client.api.notes[':id'].$patch({
        param: { id: existingId },
        json: { title: title || null, content, fileIds },
      });
      return res.json();
    },
    [initialNoteId, client],
  );

  const handleSaveError = useCallback(
    (error: unknown) => {
      // A note deleted somewhere else cannot be saved; the detail query refetch shows it is gone.
      if (isNotFound(error)) {
        setSaveStatus('saved');
        void queryClient.invalidateQueries({
          queryKey: noteKeys.detail(createdId.get() ?? initialNoteId),
        });
        return;
      }
      logger.error(
        '[note-editor] save failed',
        error instanceof Error ? error : new Error(String(error)),
      );
      setSaveStatus('error');
      void queryClient.invalidateQueries({
        queryKey: noteKeys.detail(createdId.get() ?? initialNoteId),
      });
      if (saveErrorShown.isLatched()) {
        return;
      }

      saveErrorShown.latch();
      Alert.alert(t.notes.editor.saveErrorTitle, t.notes.editor.saveErrorMessage);
    },
    [initialNoteId, queryClient, saveErrorShown],
  );

  const saver = useMemo(
    () =>
      createDebouncedNoteSaver({
        commit: commitServerResponse,
        delayMs: NOTE_SAVE_DEBOUNCE_MS,
        onError: handleSaveError,
        // An empty note is not sent (the server refuses it); the draft stays on screen.
        onSkip: () => setSaveStatus('saved'),
        persist: persistSave,
      }),
    [commitServerResponse, handleSaveError, persistSave],
  );

  useEffect(() => () => saver.flush(), [saver]);

  // Send a waiting edit before the app is suspended, not 600 ms later.
  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => {
      if (state !== 'active') {
        saver.flush();
      }
    });
    return () => subscription.remove();
  }, [saver]);

  const save = useCallback(
    (title: string | null, content: string, fileIds: string[]) => {
      setSaveStatus('saving');
      saver.schedule({ title: title || null, content, fileIds });
    },
    [saver],
  );

  const flushSave = useCallback(
    (title: string, content: string, fileIds: string[]) => {
      setSaveStatus('saving');
      return saver.persistNow({ title: title || null, content, fileIds });
    },
    [saver],
  );

  const updateCache = useCallback(
    (patch: Partial<Note>) => {
      queryClient.setQueryData<Note>(noteKeys.detail(createdId.get() ?? initialNoteId), (prev) =>
        prev
          ? (() => {
              const nextNote = { ...prev, ...patch };
              patchInboxEntity(
                queryClient,
                { kind: 'note', entityId: createdId.get() ?? initialNoteId },
                {
                  title: nextNote.title,
                },
              );
              return nextNote;
            })()
          : prev,
      );
    },
    [queryClient, initialNoteId],
  );

  const detachFile = useCallback(
    async (fileId: string, currentFiles: Note['files'], title: string | null, content: string) => {
      const nextFiles = currentFiles.filter((f) => f.id !== fileId);
      updateCache({ files: nextFiles });
      await saver
        .persistNow({
          title: title || null,
          content,
          fileIds: nextFiles.map((f) => f.id),
        })
        .catch(() => undefined);
    },
    [saver, updateCache],
  );

  return { save, flushSave, updateCache, detachFile, saveStatus };
}
