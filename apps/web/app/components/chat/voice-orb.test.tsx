import { act, cleanup, render, waitFor } from '@testing-library/react';
import { createRef } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('@thecharlesponti/waveform-react', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@thecharlesponti/waveform-react')>()),
  VoiceOrb: () => <span />,
}));

import { ChatVoiceOrb } from './voice-orb';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function playbackHarness(initialLevel: number) {
  const input = { level: initialLevel };
  const stopTrack = vi.fn();
  const read = vi.fn((data: Float32Array) => data.fill(input.level));
  class FakeStream {
    track = { stop: stopTrack, readyState: 'live' };
    getAudioTracks() {
      return [this.track];
    }
    getTracks() {
      return [this.track];
    }
  }
  class FakeContext {
    state = 'running';
    sampleRate = 48000;
    destination = {};
    close = vi.fn().mockResolvedValue(undefined);
    resume = vi.fn().mockResolvedValue(undefined);
    createMediaStreamSource() {
      return { connect: vi.fn() };
    }
    createAnalyser() {
      return {
        fftSize: 2048,
        frequencyBinCount: 1024,
        connect: vi.fn(),
        getFloatFrequencyData: read,
      };
    }
    createGain() {
      return { gain: { value: 1 }, connect: vi.fn() };
    }
  }
  vi.stubGlobal('MediaStream', FakeStream);
  vi.stubGlobal('AudioContext', FakeContext);
  const audio = document.createElement('audio');
  const capture = vi.fn(() => new FakeStream());
  Reflect.set(audio, 'captureStream', capture);
  const ref = createRef<HTMLAudioElement>();
  Reflect.set(ref, 'current', audio);
  return { input, stopTrack, read, audio, capture, ref };
}

function haloScale(container: HTMLElement) {
  const halo = container.querySelector<HTMLElement>('.voice-orb-halo');
  return Number(halo?.style.transform.match(/scale\(([^)]+)\)/)?.[1] ?? 0);
}

describe('voice orb playback', () => {
  it('uses the actual playback stream for its visual signal and releases it', async () => {
    const { input, stopTrack, read, audio, capture, ref } = playbackHarness(-110);
    const { container, unmount } = render(
      <ChatVoiceOrb state="speaking" input="playback" audioRef={ref} />,
    );
    act(() => audio.dispatchEvent(new Event('playing')));
    await waitFor(() => expect(read).toHaveBeenCalled());
    expect(capture).toHaveBeenCalledOnce();
    const silence = haloScale(container);
    input.level = -30;
    await waitFor(() => expect(haloScale(container)).toBeGreaterThan(silence + 0.02));
    const speech = haloScale(container);
    input.level = -110;
    await waitFor(() => expect(haloScale(container)).toBeLessThan(speech - 0.01));
    const previous = capture.mock.results[0]?.value;
    if (!previous) throw new Error('No captured stream');
    previous.track.readyState = 'ended';
    act(() => audio.dispatchEvent(new Event('playing')));
    expect(capture).toHaveBeenCalledTimes(2);
    expect(stopTrack).toHaveBeenCalled();
    unmount();
    expect(stopTrack).toHaveBeenCalledTimes(2);
  });

  it('clears the halo response when paused and stops the captured stream', async () => {
    const { stopTrack, read, audio, ref } = playbackHarness(-30);
    const { container, rerender, unmount } = render(
      <ChatVoiceOrb state="speaking" input="playback" audioRef={ref} />,
    );
    act(() => audio.dispatchEvent(new Event('playing')));
    await waitFor(() => expect(read).toHaveBeenCalled());
    await waitFor(() => expect(haloScale(container)).toBeGreaterThan(1));
    rerender(<ChatVoiceOrb state="speaking" input="playback" audioRef={ref} paused />);
    expect(container.querySelector<HTMLElement>('.voice-orb-halo')?.style.transform).toBe('');
    expect(stopTrack).toHaveBeenCalledOnce();
    unmount();
    expect(stopTrack).toHaveBeenCalledOnce();
  });
});
