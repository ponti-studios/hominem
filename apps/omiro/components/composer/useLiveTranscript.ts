import { useEffect, useState } from 'react';

import VoiceTranscriberModule from '~/modules/voice-transcriber';

// The words so far while a recording runs. `startedAt` is null when nothing is
// recording; the last words stay readable then, while the final transcript is made.
export function useLiveTranscript(startedAt: number | null) {
  const [live, setLive] = useState({ startedAt: 0, text: '' });

  useEffect(() => {
    if (startedAt === null) {
      return;
    }
    const subscription = VoiceTranscriberModule.addListener('onPartialTranscript', ({ text }) =>
      setLive({ startedAt, text }),
    );
    // The preview is a nicety: if it can't start, recording carries on without it.
    void VoiceTranscriberModule.startLiveTranscription().catch(() => undefined);
    return () => {
      subscription.remove();
      void VoiceTranscriberModule.stopLiveTranscription().catch(() => undefined);
    };
  }, [startedAt]);

  const isFromAnEarlierRecording = startedAt !== null && live.startedAt !== startedAt;
  return isFromAnEarlierRecording ? '' : live.text;
}
