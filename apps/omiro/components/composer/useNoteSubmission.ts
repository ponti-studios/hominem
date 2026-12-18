import { logger } from '@hominem/telemetry';
import { useCallback } from 'react';

import { donateAddNoteIntent } from '~/services/intent-donation';
import { useCreateNote } from '~/services/notes/use-create-note';

interface NoteSubmissionInput {
  clearComposer: () => void;
  fileIds: string[];
  message: string;
  restoreMessage: (message: string) => void;
}

export function useNoteSubmission() {
  const { mutateAsync: createNote } = useCreateNote();

  const submitNote = useCallback(
    async ({ clearComposer, fileIds, message, restoreMessage }: NoteSubmissionInput) => {
      const text = message.trim();
      const pending = createNote({ text, fileIds });
      clearComposer();

      try {
        await pending;
        donateAddNoteIntent();
      } catch (error) {
        restoreMessage(message);
        logger.warn('[useNoteSubmission] createNote failed', { error });
      }
    },
    [createNote],
  );

  return { submitNote };
}
