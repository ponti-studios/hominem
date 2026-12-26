import type { SpeechHeardReport } from '@hominem/chat/schemas';
import { logger } from '@hominem/telemetry';
import * as Audio from 'expo-audio';
import { createAudioPlayer, type AudioPlayer } from 'expo-audio';
import { File, Paths } from 'expo-file-system';

import { toError } from '~/services/to-error';
import { markVoiceTiming } from '~/services/voice-timing';

import { createStore, type Listener } from './create-store';

export type SpeechChunk = {
  generationId: string;
  chatId?: string;
  index: number;
  mimeType: string;
  data: string;
  final: boolean;
};

export type SpeechEnded = {
  generationId: string;
  chatId: string;
  report: SpeechHeardReport;
};

type SpeechEndedHandler = (ended: SpeechEnded) => void;

type PlaybackSnapshot = {
  activeMessageId: string | null;
  playing: boolean;
  auto: boolean;
  paused?: boolean;
};

function createPlaybackController() {
  const store = createStore<PlaybackSnapshot>({
    activeMessageId: null,
    playing: false,
    auto: false,
  });
  let player: AudioPlayer | null = null;
  let paused = false;
  let generation = 0;

  const publish = (base: { activeMessageId: string | null; playing: boolean; auto: boolean }) => {
    store.setSnapshot(paused ? { ...base, paused: true } : base);
  };

  type SpeechClip = { player: AudioPlayer; file: File };
  type SpeechStream = {
    generationId: string;
    chatId: string | null;
    generated: number;
    heard: number;
    pending: File[];
    current: SpeechClip | null;
    next: SpeechClip | null;
    final: boolean;
    started: boolean;
  };
  let speech: SpeechStream | null = null;
  const spokenGenerations = new Set<string>();
  const stoppedGenerations = new Set<string>();
  let speechQueue: Promise<void> = Promise.resolve();

  const silenceAndRemove = (target: AudioPlayer) => {
    try {
      target.pause();
    } catch (error) {
      logger.error('[audio-playback] pause failed', toError(error));
    }
    target.remove();
  };

  const discardClip = (clip: SpeechClip | File | null) => {
    if (!clip) {
      return;
    }
    const file = clip instanceof File ? clip : clip.file;
    try {
      if (!(clip instanceof File)) {
        silenceAndRemove(clip.player);
      }
      file.delete();
    } catch (error) {
      logger.error('[audio-playback] clip cleanup failed', toError(error));
    }
  };

  let speechEndedHandler: SpeechEndedHandler | null = null;

  const concludeSpeech = (reason: SpeechHeardReport['reason']) => {
    const ending = speech;
    if (!ending) {
      return;
    }
    if (ending.chatId && speechEndedHandler) {
      const heardToEnd = reason === 'finished' && ending.final && ending.heard === ending.generated;
      try {
        speechEndedHandler({
          generationId: ending.generationId,
          chatId: ending.chatId,
          report: {
            generatedClips: ending.generated,
            heardClips: ending.heard,
            heardToEnd,
            reason,
          },
        });
      } catch (error) {
        logger.error('[audio-playback] could not report what was heard', toError(error));
      }
    }
    endSpeech();
  };

  const endSpeech = () => {
    if (!speech) {
      return;
    }
    const ending = speech;
    speech = null;
    discardClip(ending.current);
    discardClip(ending.next);
    for (const file of ending.pending) {
      discardClip(file);
    }
  };

  const teardownPlayer = () => {
    if (!player) {
      return;
    }
    try {
      silenceAndRemove(player);
    } catch (error) {
      logger.error('[audio-playback] player teardown failed', toError(error));
    }
    player = null;
  };

  const stop = (reason: SpeechHeardReport['reason'] = 'stopped') => {
    generation += 1;
    paused = false;
    if (speech) {
      stoppedGenerations.add(speech.generationId);
      concludeSpeech(reason);
    }
    teardownPlayer();
    publish({ activeMessageId: null, playing: false, auto: false });
  };

  const stopSpeechFor = (generationId: string, reason: 'failed' | 'cancelled') => {
    stoppedGenerations.add(generationId);
    if (speech?.generationId !== generationId) {
      return;
    }
    concludeSpeech(reason);
    paused = false;
    publish({ activeMessageId: null, playing: false, auto: false });
  };

  const restartSpeechFor = (generationId: string) => {
    if (speech?.generationId !== generationId) {
      return;
    }
    endSpeech();
    paused = false;
    publish({ activeMessageId: null, playing: false, auto: false });
  };

  const play = async (messageId: string, url: string, auto: boolean) => {
    const current = store.getSnapshot();
    if (current.activeMessageId === messageId && current.playing) {
      if (!auto) {
        stop();
      }
      return;
    }

    if (speech) {
      stoppedGenerations.add(speech.generationId);
      concludeSpeech('replaced');
    }
    teardownPlayer();
    generation += 1;
    const mine = generation;
    paused = false;
    publish({ activeMessageId: messageId, playing: true, auto });

    try {
      await Audio.setAudioModeAsync({
        allowsRecording: false,
        playsInSilentMode: true,
        shouldPlayInBackground: true,
      });
    } catch (error) {
      logger.error('[audio-playback] set audio mode failed', toError(error));
    }
    if (mine !== generation) {
      return;
    }

    try {
      const nextPlayer = createAudioPlayer({ uri: url });
      player = nextPlayer;
      nextPlayer.volume = 1;
      let started = false;
      nextPlayer.addListener('playbackStatusUpdate', (status) => {
        if (mine !== generation) {
          return;
        }
        if (status.error) {
          logger.error(
            '[audio-playback] player error',
            toError(new Error(`player error: ${JSON.stringify(status)}`)),
          );
          stop();
          return;
        }
        if (status.playing && !started) {
          started = true;
          logger.info('[audio-playback] playing', { duration: status.duration });
          markVoiceTiming('playing');
        }
        if (status.didJustFinish) {
          stop();
        }
      });
      if (!paused) {
        nextPlayer.play();
      }
    } catch (error) {
      logger.error('[audio-playback] play failed', toError(error));
      stop();
    }
  };

  const togglePause = () => {
    const current = store.getSnapshot();
    if (!current.activeMessageId || !current.playing) {
      return;
    }
    if (paused) {
      paused = false;
      if (speech?.current) {
        speech.current.player.play();
      } else if (speech) {
        advanceSpeech(speech);
      } else {
        player?.play();
      }
      publish({ activeMessageId: current.activeMessageId, playing: true, auto: current.auto });
      return;
    }
    paused = true;
    if (speech?.current) {
      speech.current.player.pause();
    } else {
      player?.pause();
    }
    publish({ activeMessageId: current.activeMessageId, playing: true, auto: current.auto });
  };

  const makeClip = (file: File, owner: SpeechStream): SpeechClip => {
    const clipPlayer = createAudioPlayer({ uri: file.uri });
    clipPlayer.volume = 1;
    clipPlayer.addListener('playbackStatusUpdate', (status) => {
      if (speech !== owner || owner.current?.player !== clipPlayer) {
        return;
      }
      if (status.error || status.didJustFinish) {
        if (!status.error) {
          owner.heard += 1;
        }
        if (status.error) {
          logger.error(
            '[audio-playback] clip error',
            toError(new Error(`clip error: ${JSON.stringify(status)}`)),
          );
        }
        const finished = owner.current;
        owner.current = null;
        discardClip(finished);
        advanceSpeech(owner);
        return;
      }
      if (status.playing && !owner.started) {
        owner.started = true;
        logger.info('[audio-playback] playing', { duration: status.duration, streamed: true });
        markVoiceTiming('playing');
      }
    });
    return { player: clipPlayer, file };
  };

  const preloadNext = (owner: SpeechStream) => {
    if (speech !== owner || !owner.current || owner.next) {
      return;
    }
    const upcoming = owner.pending.shift();
    if (upcoming) {
      owner.next = makeClip(upcoming, owner);
    }
  };

  const advanceSpeech = (owner: SpeechStream) => {
    if (speech !== owner || owner.current || paused) {
      return;
    }
    let clip = owner.next;
    owner.next = null;
    if (!clip) {
      const file = owner.pending.shift();
      clip = file ? makeClip(file, owner) : null;
    }
    if (!clip) {
      if (owner.final) {
        stop('finished');
      }
      return;
    }
    owner.current = clip;
    clip.player.play();
    preloadNext(owner);
  };

  const handleSpeechChunk = async (chunk: SpeechChunk) => {
    if (stoppedGenerations.has(chunk.generationId)) {
      return;
    }
    if (!speech || speech.generationId !== chunk.generationId) {
      if (speech) {
        concludeSpeech('replaced');
      }
      teardownPlayer();
      generation += 1;
      spokenGenerations.add(chunk.generationId);
      const owner: SpeechStream = {
        generationId: chunk.generationId,
        chatId: chunk.chatId ?? null,
        generated: 0,
        heard: 0,
        pending: [],
        current: null,
        next: null,
        final: false,
        started: false,
      };
      speech = owner;
      paused = false;
      publish({
        activeMessageId: `speech:${chunk.generationId}`,
        playing: true,
        auto: true,
      });
      try {
        await Audio.setAudioModeAsync({
          allowsRecording: false,
          playsInSilentMode: true,
          shouldPlayInBackground: true,
        });
      } catch (error) {
        logger.error('[audio-playback] set audio mode failed', toError(error));
      }
    }
    const owner = speech;
    if (!owner || owner.generationId !== chunk.generationId) {
      return;
    }
    if (chunk.chatId && !owner.chatId) {
      owner.chatId = chunk.chatId;
    }
    if (chunk.final) {
      owner.final = true;
      advanceSpeech(owner);
      return;
    }
    owner.generated += 1;
    try {
      const file = new File(Paths.cache, `speech-${chunk.generationId}-${chunk.index}.mp3`);
      file.create({ overwrite: true });
      await file.write(chunk.data, { encoding: 'base64' });
      if (speech !== owner) {
        discardClip(file);
        return;
      }
      owner.pending.push(file);
      advanceSpeech(owner);
      preloadNext(owner);
    } catch (error) {
      logger.error('[audio-playback] could not save a speech clip', toError(error));
    }
  };

  const playSpeechChunk = (chunk: SpeechChunk) => {
    speechQueue = speechQueue
      .then(() => handleSpeechChunk(chunk))
      .catch((error: unknown) => {
        logger.error('[audio-playback] speech clip failed', toError(error));
      });
  };

  return {
    getSnapshot: store.getSnapshot,
    subscribe: store.subscribe,
    play,
    stop,
    togglePause,
    setSpeechEndedHandler: (handler: SpeechEndedHandler | null) => {
      speechEndedHandler = handler;
      return () => {
        if (speechEndedHandler === handler) {
          speechEndedHandler = null;
        }
      };
    },
    stopSpeechFor,
    restartSpeechFor,
    playSpeechChunk,
    hasStreamedSpeech: (generationId: string) => spokenGenerations.has(generationId),
  };
}

const playback = createPlaybackController();

export function getPlaybackSnapshot() {
  return playback.getSnapshot();
}

export function subscribePlayback(listener: Listener<PlaybackSnapshot>) {
  return playback.subscribe(listener);
}

export function playAudioReply(messageId: string, url: string, auto = false) {
  void playback.play(messageId, url, auto);
}

export function stopAudioReply() {
  playback.stop();
}

export function toggleAudioPause() {
  playback.togglePause();
}

export function stopSpeechForGeneration(generationId: string, reason: 'failed' | 'cancelled') {
  playback.stopSpeechFor(generationId, reason);
}

export function setSpeechEndedHandler(handler: ((ended: SpeechEnded) => void) | null) {
  return playback.setSpeechEndedHandler(handler);
}

export function restartSpeechForGeneration(generationId: string) {
  playback.restartSpeechFor(generationId);
}

export function playSpeechChunk(chunk: SpeechChunk) {
  playback.playSpeechChunk(chunk);
}

export function hasStreamedSpeech(generationId: string) {
  return playback.hasStreamedSpeech(generationId);
}
