import {
  VoiceOrb as WaveformVoiceOrb,
  CPS,
  FFT_N,
  NB,
  SR,
  Transport,
  type Analysis,
} from '@thecharlesponti/waveform-react';
import { useEffect, useMemo, useRef, useState } from 'react';

export type VoiceOrbState = 'idle' | 'listening' | 'thinking' | 'speaking';

const RING_COLUMNS = 1000;
const DISPLAY_FLOOR = -66;
const PLAYHEAD_LEAD = (FFT_N / 2 / SR) * CPS - 1;
const BAND_COUNT = NB;

function mod(value: number, length: number) {
  return ((value % length) + length) % length;
}

function clamp01(value: number) {
  return value < 0 ? 0 : value > 1 ? 1 : value;
}

function toDisplay(value: number) {
  return clamp01((20 * Math.log10(Math.max(value, 1e-9)) - DISPLAY_FLOOR) / -DISPLAY_FLOOR);
}

function createAnalysis(): Analysis {
  return {
    name: 'voice',
    sig: new Float32Array(0),
    n: RING_COLUMNS,
    rms: new Float32Array(RING_COLUMNS),
    level: new Float32Array(RING_COLUMNS),
    lvl: new Float32Array(RING_COLUMNS),
    pk: new Float32Array(RING_COLUMNS),
    spec: new Float32Array(RING_COLUMNS * BAND_COUNT),
  };
}

function clearAnalysis(analysis: Analysis) {
  analysis.spec.fill(0);
  analysis.lvl.fill(0);
}

function writeBands(analysis: Analysis, column: number, bands: ArrayLike<number>) {
  const offset = mod(column, RING_COLUMNS) * BAND_COUNT;
  for (let band = 0; band < BAND_COUNT; band += 1) {
    analysis.spec[offset + band] = bands[band] ?? 0;
  }
}

function writeAmbientColumn(analysis: Analysis, column: number, kind: 'thinking' | 'speaking') {
  const offset = mod(column, RING_COLUMNS) * BAND_COUNT;
  const t = column;
  for (let band = 0; band < BAND_COUNT; band += 1) {
    const b = band / (BAND_COUNT - 1);
    let value: number;
    if (kind === 'speaking') {
      const syllable = 0.5 + 0.5 * Math.sin(t * 0.42);
      const phrase = 0.35 + 0.65 * (0.5 + 0.5 * Math.sin(t * 0.06));
      const colour = 0.55 + 0.45 * Math.sin(t * 0.13 + b * 5.0) * Math.sin(t * 0.07 + b * 2.3);
      value = Math.max(0.0005, 0.008 + 0.08 * syllable * phrase * Math.abs(colour));
    } else {
      const wave = 0.5 + 0.5 * Math.sin(t * 0.16 + b * 4.0);
      const breathing = 0.7 + 0.3 * Math.sin(t * 0.045);
      value = Math.max(0.0005, 0.004 + 0.012 * wave * breathing);
    }
    analysis.spec[offset + band] = toDisplay(value);
  }
}

function readAnalyserBands(
  analyser: AnalyserNode,
  sampleRate: number,
  frequencyData: Float32Array<ArrayBuffer>,
  out: Float32Array,
) {
  analyser.getFloatFrequencyData(frequencyData);
  const nyquist = sampleRate / 2;
  const low = 80;
  const high = Math.min(8000, nyquist);
  const ratio = high / low;
  const binScale = analyser.fftSize / sampleRate;
  for (let band = 0; band < BAND_COUNT; band += 1) {
    const f0 = low * ratio ** (band / BAND_COUNT);
    const f1 = low * ratio ** ((band + 1) / BAND_COUNT);
    const centre = Math.sqrt(f0 * f1);
    const start = Math.max(1, Math.floor(f0 * binScale));
    const end = Math.max(start + 1, Math.min(frequencyData.length, Math.ceil(f1 * binScale)));
    let power = 0;
    let count = 0;
    for (let bin = start; bin < end; bin += 1) {
      const db = frequencyData[bin] ?? -Infinity;
      if (Number.isFinite(db)) {
        power += 10 ** (db / 10);
        count += 1;
      }
    }
    const level = count > 0 && power > 0 ? 10 * Math.log10(power / count) : -Infinity;
    const tilt = 3 * Math.log2(centre / 1000);
    out[band] = Number.isFinite(level)
      ? clamp01((level + tilt - DISPLAY_FLOOR) / -DISPLAY_FLOOR)
      : 0;
  }
}

function useReducedMotion() {
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    const query = window.matchMedia?.('(prefers-reduced-motion: reduce)');
    if (!query) return;
    setReduced(query.matches);
    const update = (event: MediaQueryListEvent) => setReduced(event.matches);
    query.addEventListener('change', update);
    return () => query.removeEventListener('change', update);
  }, []);
  return reduced;
}

export function ChatVoiceOrb({
  state,
  input = 'none',
  size = 64,
  tint = '#2f5d50',
  paused = false,
  onError,
}: {
  state: VoiceOrbState;
  input?: 'none' | 'microphone';
  size?: number;
  tint?: string;
  paused?: boolean;
  onError?: (message: string) => void;
}) {
  const transport = useMemo(() => new Transport(), []);
  const analysis = useMemo(createAnalysis, []);
  const errorRef = useRef(onError);
  const reducedMotion = useReducedMotion();

  useEffect(() => {
    errorRef.current = onError;
  }, [onError]);

  useEffect(() => {
    clearAnalysis(analysis);
    if (paused || state === 'idle') return;
    let cancelled = false;
    let stream: MediaStream | undefined;
    let context: AudioContext | undefined;
    let analyser: AnalyserNode | null = null;
    let ambient: 'thinking' | 'speaking' | null =
      input === 'none'
        ? state === 'speaking'
          ? 'speaking'
          : state === 'thinking' || state === 'listening'
            ? 'thinking'
            : null
        : null;
    let bands = new Float32Array(BAND_COUNT);
    let bins: Float32Array<ArrayBuffer> | null = null;
    let frame = 0;
    let nextColumn: number | null = null;

    const cleanupAudio = () => {
      for (const track of stream?.getTracks() ?? []) track.stop();
      stream = undefined;
      analyser = null;
      if (context) {
        void context.close().catch(() => undefined);
        context = undefined;
      }
    };

    const startMicrophone = async () => {
      try {
        const media = navigator.mediaDevices;
        if (!media?.getUserMedia) {
          throw new Error('Microphone capture is unavailable in this browser.');
        }
        const nextStream = await media.getUserMedia({ audio: true });
        if (cancelled) {
          for (const track of nextStream.getTracks()) track.stop();
          return;
        }
        stream = nextStream;
        const Ctor: typeof AudioContext | undefined =
          window.AudioContext ?? Reflect.get(window, 'webkitAudioContext');
        if (!Ctor) throw new Error('Audio analysis is unavailable in this browser.');
        context = new Ctor();
        const source = context.createMediaStreamSource(nextStream);
        const node = context.createAnalyser();
        node.fftSize = 2048;
        node.smoothingTimeConstant = 0;
        node.minDecibels = -120;
        node.maxDecibels = 0;
        const mute = context.createGain();
        mute.gain.value = 0;
        source.connect(node);
        node.connect(mute);
        mute.connect(context.destination);
        if (context.state === 'suspended') void context.resume().catch(() => undefined);
        analyser = node;
        bins = new Float32Array(new ArrayBuffer(node.frequencyBinCount * 4));
      } catch (error) {
        if (cancelled) return;
        errorRef.current?.(
          error instanceof Error ? error.message : 'Microphone visualization failed.',
        );
        ambient = 'thinking';
      }
    };

    if (input === 'microphone' && state === 'listening') void startMicrophone();

    const draw = () => {
      if (cancelled) return;
      const target = Math.floor(transport.t() * CPS + PLAYHEAD_LEAD);
      if (nextColumn === null) {
        nextColumn = ambient ? target - 24 : target;
      }
      if (ambient) {
        while (nextColumn <= target) {
          writeAmbientColumn(analysis, nextColumn, ambient);
          nextColumn += 1;
        }
      } else if (analyser && bins) {
        readAnalyserBands(analyser, context?.sampleRate ?? 48000, bins, bands);
        while (nextColumn <= target) {
          writeBands(analysis, nextColumn, bands);
          nextColumn += 1;
        }
      } else {
        nextColumn = Math.max(nextColumn, target);
      }
      frame = requestAnimationFrame(draw);
    };
    frame = requestAnimationFrame(draw);

    return () => {
      cancelled = true;
      cancelAnimationFrame(frame);
      cleanupAudio();
    };
  }, [analysis, input, paused, state, transport]);

  return (
    <span
      aria-hidden="true"
      className="inline-flex shrink-0 items-center justify-center"
      style={{ width: size, height: size }}
    >
      <WaveformVoiceOrb
        aria-label={`Voice orb: ${state}`}
        dots={120}
        dotScale={5}
        gain={0.31}
        history={0.6}
        signal={analysis}
        spin={0.08}
        style={{ width: size, height: size }}
        tint={tint}
        transport={transport}
        turning={!paused && !reducedMotion}
      />
    </span>
  );
}
