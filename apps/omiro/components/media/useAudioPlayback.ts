import { useCallback, useSyncExternalStore } from 'react';

import { getPlaybackSnapshot, playAudioReply, subscribePlayback } from './audio-playback.service';

export function useAudioPlayback(
  messageId: string,
  url: string | null | undefined,
  resolveUrl?: () => Promise<string | null>,
) {
  const snapshot = useSyncExternalStore(subscribePlayback, getPlaybackSnapshot);
  const isSpeaking = snapshot.activeMessageId === messageId && snapshot.playing;

  const toggle = useCallback(async () => {
    if (!url) {
      return;
    }
    if (isSpeaking || !resolveUrl) {
      playAudioReply(messageId, url);
      return;
    }
    let fresh: string | null = null;
    try {
      fresh = await resolveUrl();
    } catch {}
    playAudioReply(messageId, fresh ?? url);
  }, [messageId, url, isSpeaking, resolveUrl]);

  return { isSpeaking, toggle };
}
