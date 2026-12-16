import { useCallback, useEffect, useRef, useState } from 'react';

import { CHAT_NOTE_INSTRUCTION } from '~/components/chat/build-note-draft';
import { clearChatNoteSeed, type ChatNoteSeed } from '~/services/notes/chat-note-seed';
import { useGenerateNote } from '~/services/notes/use-generate-note';
import t from '~/translations';

export type ChatNoteDraftPhase = 'idle' | 'writing' | 'error';

// Writes the note for a chat-seeded editor: starts as soon as the editor opens, hands the text to
// `onDraft`, and offers a retry if it fails. With no seed it does nothing, so every other note is
// unaffected. `onDraft` is not called if the editor was left before the text came back.
export function useChatNoteDraft(seed: ChatNoteSeed | null, onDraft: (text: string) => void) {
  const { generate } = useGenerateNote();
  const [phase, setPhase] = useState<ChatNoteDraftPhase>(seed ? 'writing' : 'idle');
  const [error, setError] = useState<string | null>(null);
  const onDraftRef = useRef(onDraft);
  const isMounted = useRef(true);
  const started = useRef(false);

  useEffect(() => {
    onDraftRef.current = onDraft;
  });
  useEffect(() => {
    isMounted.current = true;
    return () => {
      isMounted.current = false;
    };
  }, []);

  const run = useCallback(async () => {
    if (!seed) {
      return;
    }
    setError(null);
    setPhase('writing');
    try {
      const text = await generate({
        transcript: seed.transcript,
        instruction: CHAT_NOTE_INSTRUCTION,
      });
      if (isMounted.current) {
        onDraftRef.current(text);
        setPhase('idle');
      }
    } catch (caught) {
      if (isMounted.current) {
        setError(caught instanceof Error ? caught.message : t.chat.noteDraft.generateError);
        setPhase('error');
      }
    }
  }, [generate, seed]);

  useEffect(() => {
    if (!seed || started.current) {
      return;
    }
    started.current = true;
    clearChatNoteSeed();
    void run();
  }, [run, seed]);

  return { phase, error, retry: run };
}
