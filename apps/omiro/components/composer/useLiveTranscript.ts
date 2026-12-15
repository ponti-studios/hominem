import { useEffect, useState, useRef } from 'react';

import VoiceTranscriberModule from '~/modules/voice-transcriber';

// The words so far while a recording runs. `startedAt` is null when nothing is
// recording; the last words stay readable then, while the final transcript is made.
export function useLiveTranscript(startedAt: number | null, paused = false) {
  const latest = useRef({ startedAt: 0, text: '' });
  const [live, setLive] = useState({ startedAt: 0, text: '' });

  // Load the model while the composer is on screen, so the first words don't wait for it.
  useEffect(() => {
    void VoiceTranscriberModule.warmSpeechModel().catch(() => undefined);
  }, []);

  useEffect(() => {
    if (startedAt === null || paused) {
      return;
    }
    const prefix = latest.current.startedAt === startedAt ? latest.current.text : '';
    const subscription = VoiceTranscriberModule.addListener('onPartialTranscript', ({ text }) => {
      latest.current = { startedAt, text: [prefix, text].filter(Boolean).join(' ') };
      setLive(latest.current);
    });
    // The preview is a nicety: if it can't start, recording carries on without it.
    void VoiceTranscriberModule.startLiveTranscription().catch(() => undefined);
    return () => {
      subscription.remove();
      void VoiceTranscriberModule.stopLiveTranscription().catch(() => undefined);
    };
  }, [startedAt, paused]);

  const isFromAnEarlierRecording = startedAt !== null && live.startedAt !== startedAt;
  return isFromAnEarlierRecording ? '' : live.text;
}
