import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const order: string[] = [];
const players: FakePlayer[] = [];

class FakePlayer {
  volume = 0;
  removed = false;
  // Like the native player: only pause() silences it. remove() just drops the handle, and the
  // sound carries on until the handle is garbage collected.
  playing = false;
  pausedBeforeRemove = false;
  listener: ((status: Record<string, unknown>) => void) | null = null;
  constructor(readonly source: { uri: string }) {
    order.push('createAudioPlayer');
    players.push(this);
  }
  addListener(_event: string, listener: (status: Record<string, unknown>) => void) {
    this.listener = listener;
  }
  play() {
    order.push('play');
    this.playing = true;
  }
  pause() {
    this.playing = false;
  }
  remove() {
    this.pausedBeforeRemove = !this.playing;
    this.removed = true;
  }
  emit(status: Record<string, unknown>) {
    this.listener?.(status);
  }
}

const setAudioModeAsync = vi.fn(async () => {
  order.push('setAudioModeAsync');
});

vi.mock('expo-audio', () => ({
  setAudioModeAsync,
  createAudioPlayer: (source: { uri: string }) => new FakePlayer(source),
}));
const deletedFiles: string[] = [];
vi.mock('expo-file-system', () => ({
  Paths: { cache: 'file:///cache' },
  File: class {
    uri: string;
    constructor(...parts: string[]) {
      this.uri = parts.join('/');
    }
    create() {}
    async write() {}
    delete() {
      deletedFiles.push(this.uri);
    }
  },
}));
vi.mock('@hominem/telemetry', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}));

const {
  getPlaybackSnapshot,
  hasStreamedSpeech,
  playAudioReply,
  playSpeechChunk,
  restartSpeechForGeneration,
  setSpeechEndedHandler,
  stopAudioReply,
  stopSpeechForGeneration,
  toggleAudioPause,
} = await import('~/components/media/audio-playback.service');

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

describe('audio playback', () => {
  beforeEach(() => {
    stopAudioReply();
    order.length = 0;
    players.length = 0;
    setAudioModeAsync.mockClear();
  });

  it('sets the session for playback, and waits for it, before the player starts', async () => {
    playAudioReply('m1', 'http://x/a.mp3', true);
    await flush();

    expect(setAudioModeAsync).toHaveBeenCalledWith({
      allowsRecording: false,
      playsInSilentMode: true,
    });
    expect(order).toEqual(['setAudioModeAsync', 'createAudioPlayer', 'play']);
    expect(players[0]?.source.uri).toBe('http://x/a.mp3');
    expect(players[0]?.volume).toBe(1);
  });

  it('sets the session again for every reply, since recording changes it in between', async () => {
    playAudioReply('m1', 'http://x/a.mp3', true);
    await flush();
    stopAudioReply();
    playAudioReply('m2', 'http://x/b.mp3', true);
    await flush();

    expect(setAudioModeAsync).toHaveBeenCalledTimes(2);
  });

  it('does not stop a reply that starts by itself when it is asked for a second time', async () => {
    playAudioReply('m1', 'http://x/a.mp3', true);
    await flush();
    playAudioReply('m1', 'http://x/a.mp3', true);
    await flush();

    expect(players).toHaveLength(1);
    expect(players[0]?.removed).toBe(false);
    expect(getPlaybackSnapshot()).toMatchObject({ activeMessageId: 'm1', playing: true });
  });

  it('stops a playing reply when its speaker button is tapped', async () => {
    playAudioReply('m1', 'http://x/a.mp3', true);
    await flush();
    playAudioReply('m1', 'http://x/a.mp3');
    await flush();

    expect(players[0]?.removed).toBe(true);
    expect(getPlaybackSnapshot()).toMatchObject({ activeMessageId: null, playing: false });
  });

  it('gives up on a reply that was stopped while the session was being set', async () => {
    playAudioReply('m1', 'http://x/a.mp3', true);
    stopAudioReply();
    await flush();

    expect(players).toHaveLength(0);
  });

  it('ends playback when the audio finishes or the player reports an error', async () => {
    playAudioReply('m1', 'http://x/a.mp3', true);
    await flush();
    players[0]?.emit({ playing: true, duration: 4 });
    expect(getPlaybackSnapshot().playing).toBe(true);
    players[0]?.emit({ didJustFinish: true });
    expect(getPlaybackSnapshot()).toMatchObject({ activeMessageId: null, playing: false });

    playAudioReply('m2', 'http://x/b.mp3', true);
    await flush();
    players[1]?.emit({ error: 'could not load' });
    expect(getPlaybackSnapshot()).toMatchObject({ activeMessageId: null, playing: false });
  });

  it('pauses and resumes a stored reply without clearing it', async () => {
    playAudioReply('m1', 'http://x/a.mp3', true);
    await flush();

    toggleAudioPause();
    expect(players[0]?.playing).toBe(false);
    expect(getPlaybackSnapshot()).toMatchObject({
      activeMessageId: 'm1',
      playing: true,
      paused: true,
    });

    toggleAudioPause();
    expect(players[0]?.playing).toBe(true);
    expect(getPlaybackSnapshot()).toEqual({
      activeMessageId: 'm1',
      playing: true,
      auto: true,
    });
  });

  it('does nothing when toggling pause without an active reply', () => {
    toggleAudioPause();
    expect(getPlaybackSnapshot()).toMatchObject({ activeMessageId: null, playing: false });
  });
});

// Each test speaks a reply of its own: a stopped reply's id stays stopped, as it should.
let currentGeneration = 'g0';
let generationCount = 0;
const clip = (index: number, generationId = currentGeneration) => ({
  generationId,
  index,
  mimeType: 'audio/mpeg',
  data: 'AAEC',
  final: false,
});
const closing = (index: number, generationId = currentGeneration) => ({
  generationId,
  index,
  mimeType: '',
  data: '',
  final: true,
});

describe('streamed speech', () => {
  beforeEach(() => {
    stopAudioReply();
    currentGeneration = `g${(generationCount += 1)}`;
    order.length = 0;
    players.length = 0;
    deletedFiles.length = 0;
    setAudioModeAsync.mockClear();
  });

  it('starts speaking at the first clip, with the session set for playback', async () => {
    playSpeechChunk(clip(0));
    await flush();

    expect(setAudioModeAsync).toHaveBeenCalledOnce();
    expect(order).toEqual(['setAudioModeAsync', 'createAudioPlayer', 'play']);
    expect(getPlaybackSnapshot()).toEqual({
      activeMessageId: `speech:${currentGeneration}`,
      playing: true,
      auto: true,
    });
    expect(hasStreamedSpeech(currentGeneration)).toBe(true);
  });

  it('loads the next clip while the current one plays, then plays it the moment that ends', async () => {
    playSpeechChunk(clip(0));
    playSpeechChunk(clip(1));
    await flush();

    // Both players exist already; only the first is playing.
    expect(players).toHaveLength(2);
    expect(order.filter((step) => step === 'play')).toHaveLength(1);

    players[0]?.emit({ didJustFinish: true });
    expect(order.filter((step) => step === 'play')).toHaveLength(2);
    expect(players[0]?.removed).toBe(true);
    expect(deletedFiles).toHaveLength(1);
  });

  it('keeps saying it is speaking while it waits for the next clip, and ends after the last', async () => {
    playSpeechChunk(clip(0));
    await flush();
    players[0]?.emit({ didJustFinish: true });
    // Nothing left but more may come, so it has not ended.
    expect(getPlaybackSnapshot().playing).toBe(true);

    playSpeechChunk(clip(1));
    await flush();
    expect(order.filter((step) => step === 'play')).toHaveLength(2);

    playSpeechChunk(closing(2));
    await flush();
    players[1]?.emit({ didJustFinish: true });
    expect(getPlaybackSnapshot()).toEqual({ activeMessageId: null, playing: false, auto: false });
  });

  it('ends right away when the closing event comes after everything has already played', async () => {
    playSpeechChunk(clip(0));
    await flush();
    players[0]?.emit({ didJustFinish: true });
    playSpeechChunk(closing(1));
    await flush();

    expect(getPlaybackSnapshot().playing).toBe(false);
  });

  it('skips a clip that fails and carries on with the next', async () => {
    playSpeechChunk(clip(0));
    playSpeechChunk(clip(1));
    await flush();
    players[0]?.emit({ error: 'bad audio' });

    expect(order.filter((step) => step === 'play')).toHaveLength(2);
    expect(getPlaybackSnapshot().playing).toBe(true);
  });

  it('stops everything when the listener stops, and drops clips that arrive after', async () => {
    playSpeechChunk(clip(0));
    playSpeechChunk(clip(1));
    await flush();
    stopAudioReply();

    expect(players.every((player) => player.removed)).toBe(true);
    expect(getPlaybackSnapshot().playing).toBe(false);

    const created = players.length;
    playSpeechChunk(clip(2));
    await flush();
    expect(players).toHaveLength(created);
    expect(getPlaybackSnapshot().playing).toBe(false);
  });

  it('a new spoken reply replaces the one playing', async () => {
    playSpeechChunk(clip(0));
    await flush();
    playSpeechChunk(clip(0, 'another-reply'));
    await flush();

    expect(players[0]?.removed).toBe(true);
    expect(getPlaybackSnapshot().activeMessageId).toBe('speech:another-reply');
  });

  describe('stopping', () => {
    const clip = (index: number, final = false) => ({
      generationId: 'stop-gen',
      index,
      mimeType: 'audio/mpeg',
      data: 'AAAA',
      final,
    });
    const silent = () => players.every((player) => !player.playing);

    it('silences the clip that is playing right away, not whenever the handle is collected', async () => {
      playSpeechChunk(clip(0));
      playSpeechChunk(clip(1));
      await flush();
      expect(players.some((player) => player.playing)).toBe(true);

      stopAudioReply();

      expect(silent()).toBe(true);
      expect(players.every((player) => player.removed && player.pausedBeforeRemove)).toBe(true);
    });

    it('silences a reply played from its stored file, too', async () => {
      playAudioReply('m-stop', 'http://x/a.mp3', true);
      await flush();
      expect(players[0]?.playing).toBe(true);

      stopAudioReply();

      expect(silent()).toBe(true);
      expect(players[0]?.pausedBeforeRemove).toBe(true);
    });

    it('silences the old reply when a new one replaces it', async () => {
      playAudioReply('m-old', 'http://x/old.mp3', true);
      await flush();
      const old = players[0];

      playAudioReply('m-new', 'http://x/new.mp3', true);
      await flush();

      expect(old?.playing).toBe(false);
    });
  });

  describe('when the reply being spoken ends or changes', () => {
    const speak = (generationId: string, index = 0) =>
      playSpeechChunk({
        generationId,
        index,
        mimeType: 'audio/mpeg',
        data: 'AAAA',
        final: false,
      });

    it('stops a live reply when a stored message is chosen, and its last clip does not cut that one off', async () => {
      speak('live-a');
      await flush();
      const liveClip = players[0];
      expect(liveClip?.playing).toBe(true);

      playAudioReply('m-stored', 'http://x/stored.mp3');
      await flush();

      expect(liveClip?.playing).toBe(false);
      expect(liveClip?.removed).toBe(true);
      const stored = players.at(-1);
      expect(stored?.source.uri).toBe('http://x/stored.mp3');
      expect(stored?.playing).toBe(true);

      // The old reply's clip reporting that it finished must not end the new one.
      liveClip?.emit({ didJustFinish: true });
      expect(getPlaybackSnapshot()).toMatchObject({ activeMessageId: 'm-stored', playing: true });
      expect(stored?.playing).toBe(true);
    });

    it('drops the rest of a live reply once the stored message took over', async () => {
      speak('live-b');
      await flush();
      playAudioReply('m-stored-2', 'http://x/stored2.mp3');
      await flush();
      const before = players.length;

      speak('live-b', 1);
      await flush();

      expect(players.length).toBe(before);
    });

    it('goes quiet and idle when the run fails or is cancelled, even though no closing clip comes', async () => {
      speak('run-fails');
      await flush();
      expect(getPlaybackSnapshot().playing).toBe(true);

      stopSpeechForGeneration('run-fails', 'failed');

      expect(players.every((player) => !player.playing)).toBe(true);
      expect(getPlaybackSnapshot()).toEqual({ activeMessageId: null, playing: false, auto: false });
      // A clip still on its way for that run is ignored.
      const before = players.length;
      speak('run-fails', 1);
      await flush();
      expect(players.length).toBe(before);
    });

    it('leaves another reply alone when a different run is cancelled', async () => {
      speak('keeps-going');
      await flush();

      stopSpeechForGeneration('some-other-run', 'failed');

      expect(getPlaybackSnapshot()).toMatchObject({ playing: true });
      expect(players[0]?.playing).toBe(true);
    });

    it('drops what was spoken when the provider turn is retried, then speaks the retry', async () => {
      speak('retried');
      await flush();
      const abandoned = players[0];

      restartSpeechForGeneration('retried');
      expect(abandoned?.playing).toBe(false);
      expect(getPlaybackSnapshot().playing).toBe(false);

      speak('retried');
      await flush();
      const retry = players.at(-1);
      expect(retry).not.toBe(abandoned);
      expect(retry?.playing).toBe(true);
      expect(getPlaybackSnapshot()).toMatchObject({
        activeMessageId: 'speech:retried',
        playing: true,
      });
    });
  });

  describe('telling the server what was heard', () => {
    type EndedEvent = {
      generationId: string;
      chatId: string;
      report: { generatedClips: number; heardClips: number; heardToEnd: boolean; reason: string };
    };
    const ended: EndedEvent[] = [];
    let removeHandler: () => void = () => undefined;

    beforeEach(() => {
      ended.length = 0;
      removeHandler = setSpeechEndedHandler((event) => ended.push(event));
    });
    afterEach(() => removeHandler());

    const clipOf = (generationId: string, index: number, final = false) => ({
      generationId,
      chatId: 'chat-1',
      index,
      mimeType: final ? '' : 'audio/mpeg',
      data: final ? '' : 'AAAA',
      final,
    });
    // The clip that is playing reports that it reached its end.
    const finishCurrent = () =>
      players
        .filter((player) => player.playing)
        .at(-1)
        ?.emit({ didJustFinish: true });

    it('says the whole reply was heard once every clip played and the closing clip came', async () => {
      playSpeechChunk(clipOf('heard-all', 0));
      playSpeechChunk(clipOf('heard-all', 1));
      playSpeechChunk(clipOf('heard-all', 2, true));
      await flush();
      finishCurrent();
      await flush();
      finishCurrent();
      await flush();

      expect(ended).toEqual([
        {
          generationId: 'heard-all',
          chatId: 'chat-1',
          report: { generatedClips: 2, heardClips: 2, heardToEnd: true, reason: 'finished' },
        },
      ]);
    });

    it('says how much was heard when the listener stops partway', async () => {
      playSpeechChunk(clipOf('stopped-early', 0));
      playSpeechChunk(clipOf('stopped-early', 1));
      playSpeechChunk(clipOf('stopped-early', 2));
      await flush();
      finishCurrent();
      await flush();

      stopAudioReply();

      expect(ended).toEqual([
        {
          generationId: 'stopped-early',
          chatId: 'chat-1',
          report: { generatedClips: 3, heardClips: 1, heardToEnd: false, reason: 'stopped' },
        },
      ]);
    });

    it('never says the whole reply was heard when the closing clip has not come', async () => {
      playSpeechChunk(clipOf('still-writing', 0));
      await flush();
      finishCurrent();
      await flush();

      stopAudioReply();

      expect(ended[0]?.report).toMatchObject({ heardClips: 1, heardToEnd: false });
    });

    it('does not count a clip that failed to play as heard', async () => {
      playSpeechChunk(clipOf('one-failed', 0));
      playSpeechChunk(clipOf('one-failed', 1));
      playSpeechChunk(clipOf('one-failed', 2, true));
      await flush();
      players
        .filter((player) => player.playing)
        .at(-1)
        ?.emit({ error: 'decode failed' });
      await flush();
      finishCurrent();
      await flush();

      expect(ended[0]?.report).toMatchObject({
        generatedClips: 2,
        heardClips: 1,
        heardToEnd: false,
        reason: 'finished',
      });
    });

    it('reports a reply that was replaced by a stored message, and one replaced by a newer reply', async () => {
      playSpeechChunk(clipOf('replaced-a', 0));
      await flush();
      playAudioReply('m-stored', 'http://x/stored.mp3');
      await flush();

      playSpeechChunk(clipOf('replaced-b', 0));
      await flush();
      playSpeechChunk(clipOf('replaced-c', 0));
      await flush();

      expect(ended.map((event) => [event.generationId, event.report.reason])).toEqual([
        ['replaced-a', 'replaced'],
        ['replaced-b', 'replaced'],
      ]);
      expect(ended.every((event) => !event.report.heardToEnd)).toBe(true);
    });

    it('reports a run that failed or was cancelled', async () => {
      playSpeechChunk(clipOf('run-failed', 0));
      await flush();
      stopSpeechForGeneration('run-failed', 'failed');

      playSpeechChunk(clipOf('run-cancelled', 0));
      await flush();
      stopSpeechForGeneration('run-cancelled', 'cancelled');

      expect(ended.map((event) => [event.generationId, event.report.reason])).toEqual([
        ['run-failed', 'failed'],
        ['run-cancelled', 'cancelled'],
      ]);
    });

    it('does not report the attempt that was dropped when the provider retried', async () => {
      playSpeechChunk(clipOf('retry-me', 0));
      await flush();

      restartSpeechForGeneration('retry-me');

      expect(ended).toEqual([]);
      // The retry is a fresh count: its own clips, its own ending.
      playSpeechChunk(clipOf('retry-me', 0));
      playSpeechChunk(clipOf('retry-me', 1, true));
      await flush();
      finishCurrent();
      await flush();
      expect(ended).toEqual([
        {
          generationId: 'retry-me',
          chatId: 'chat-1',
          report: { generatedClips: 1, heardClips: 1, heardToEnd: true, reason: 'finished' },
        },
      ]);
    });

    it('reports a reply once, not again when it is stopped after it ended', async () => {
      playSpeechChunk(clipOf('only-once', 0));
      playSpeechChunk(clipOf('only-once', 1, true));
      await flush();
      finishCurrent();
      await flush();

      stopAudioReply();
      stopSpeechForGeneration('only-once', 'cancelled');

      expect(ended).toHaveLength(1);
    });

    it('stays quiet about a reply whose chat is not known, rather than guess', async () => {
      playSpeechChunk({ ...clipOf('no-chat', 0), chatId: undefined });
      await flush();
      stopAudioReply();
      expect(ended).toEqual([]);
    });

    it('does not break playback when the report handler throws', async () => {
      removeHandler();
      removeHandler = setSpeechEndedHandler(() => {
        throw new Error('network is down');
      });
      playSpeechChunk(clipOf('handler-throws', 0));
      await flush();

      expect(() => stopAudioReply()).not.toThrow();
      expect(getPlaybackSnapshot()).toEqual({ activeMessageId: null, playing: false, auto: false });
    });
  });
});

describe('streamed speech pause', () => {
  beforeEach(() => {
    stopAudioReply();
    currentGeneration = `gp${(generationCount += 1)}`;
    order.length = 0;
    players.length = 0;
    deletedFiles.length = 0;
  });

  it('pauses the current clip and resumes where it left off', async () => {
    playSpeechChunk(clip(0, currentGeneration));
    await flush();
    expect(players[0]?.playing).toBe(true);

    toggleAudioPause();
    expect(players[0]?.playing).toBe(false);
    expect(getPlaybackSnapshot()).toMatchObject({ playing: true, paused: true });

    toggleAudioPause();
    expect(players[0]?.playing).toBe(true);
    expect(getPlaybackSnapshot()).toMatchObject({ playing: true });
    expect(getPlaybackSnapshot().paused).toBeUndefined();
  });

  it('holds the next clip until resumed', async () => {
    playSpeechChunk(clip(0, currentGeneration));
    playSpeechChunk(clip(1, currentGeneration));
    await flush();
    toggleAudioPause();
    players[0]?.emit({ didJustFinish: true });
    expect(order.filter((step) => step === 'play')).toHaveLength(1);

    toggleAudioPause();
    expect(order.filter((step) => step === 'play')).toHaveLength(2);
    expect(players[1]?.playing).toBe(true);
  });
});
