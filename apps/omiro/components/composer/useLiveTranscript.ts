import { useEffect, useState, useRef } from 'react';

import VoiceTranscriberModule from '~/modules/voice-transcriber';

export function useLiveTranscript(startedAt: number | null, paused = false) {
  const latest = useRef({ startedAt: 0, text: '' });
  const [live, setLive] = useState({ startedAt: 0, text: '' });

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
    void VoiceTranscriberModule.startLiveTranscription().catch(() => undefined);
    return () => {
      subscription.remove();
      void VoiceTranscriberModule.stopLiveTranscription().catch(() => undefined);
    };
  }, [startedAt, paused]);

  const isFromAnEarlierRecording = startedAt !== null && live.startedAt !== startedAt;
  return isFromAnEarlierRecording ? '' : live.text;
}
