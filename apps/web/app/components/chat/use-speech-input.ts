import { useCallback, useEffect, useRef, useState } from 'react';
import { z } from 'zod';

type SpeechResult = { isFinal: boolean; 0: { transcript: string } };
type SpeechEvent = Event & { results: ArrayLike<SpeechResult> };
type SpeechError = Event & { error: string };
type Recognizer = {
  continuous: boolean;
  interimResults: boolean;
  onresult: ((event: SpeechEvent) => void) | null;
  onerror: ((event: SpeechError) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
};
const recognizerConstructor = z.custom<new () => Recognizer>(
  (value) => typeof value === 'function',
);

function speechErrorMessage(error: string): string {
  switch (error) {
    case 'not-allowed':
    case 'service-not-allowed':
      return 'Microphone or speech recognition permission was denied.';
    case 'audio-capture':
      return 'No microphone was found.';
    case 'no-speech':
      return 'No speech was recognized.';
    case 'network':
      return 'Your browser’s speech recognition service could not connect. Try voice input in Chrome.';
    default:
      return `Voice input failed: ${error}.`;
  }
}

export function useSpeechInput({
  getText,
  setText,
  send,
  onVoiceTurn,
  onStart,
  onEnd,
}: {
  getText: () => string;
  setText: (text: string) => void;
  send: () => void;
  onVoiceTurn: () => void;
  onStart: () => void;
  onEnd?: (sent: boolean) => void;
}) {
  const recognition = useRef<Recognizer | null>(null);
  const stoppingRef = useRef(false);
  const prefixRef = useRef('');
  const transcriptRef = useRef('');
  const failedRef = useRef(false);
  const startedAtRef = useRef<number | null>(null);
  const [listening, setListening] = useState(false);
  const [stopping, setStopping] = useState(false);
  const [transcript, setTranscript] = useState('');
  const [error, setError] = useState('');
  const [elapsed, setElapsed] = useState(0);

  const release = useCallback((instance: Recognizer) => {
    instance.onresult = null;
    instance.onerror = null;
    instance.onend = null;
    if (recognition.current === instance) recognition.current = null;
    stoppingRef.current = false;
    startedAtRef.current = null;
    setStopping(false);
    setListening(false);
  }, []);

  const abort = useCallback(() => {
    const active = recognition.current;
    if (!active) return;
    active.onresult = null;
    active.onerror = null;
    active.onend = null;
    release(active);
    try {
      active.abort();
    } catch {}
  }, [release]);

  useEffect(() => () => abort(), [abort]);

  useEffect(() => {
    if (!listening) {
      setElapsed(0);
      return;
    }
    const timer = window.setInterval(() => {
      if (startedAtRef.current !== null) {
        setElapsed(Math.floor((Date.now() - startedAtRef.current) / 1000));
      }
    }, 250);
    return () => window.clearInterval(timer);
  }, [listening]);

  const start = useCallback((): boolean => {
    if (recognition.current || stoppingRef.current) return false;
    const candidate: unknown =
      Reflect.get(window, 'SpeechRecognition') ?? Reflect.get(window, 'webkitSpeechRecognition');
    const parsed = recognizerConstructor.safeParse(candidate);
    if (!parsed.success) {
      setError('Voice input is unavailable in this browser.');
      return false;
    }
    let instance: Recognizer;
    try {
      instance = new parsed.data();
    } catch {
      setError('Voice input is unavailable in this browser.');
      return false;
    }
    setError('');
    setTranscript('');
    transcriptRef.current = '';
    prefixRef.current = getText().trim();
    failedRef.current = false;
    instance.continuous = true;
    instance.interimResults = true;
    instance.onresult = (event) => {
      const next = Array.from(event.results)
        .map((result) => result[0]?.transcript ?? '')
        .join('')
        .trim();
      transcriptRef.current = next;
      setTranscript(next);
      setText([prefixRef.current, next].filter(Boolean).join(' '));
    };
    instance.onerror = (event) => {
      if (event.error === 'aborted') return;
      failedRef.current = true;
      setError(speechErrorMessage(event.error));
    };
    instance.onend = () => {
      release(instance);
      if (!failedRef.current && transcriptRef.current) {
        onVoiceTurn();
        send();
        onEnd?.(true);
      } else if (!failedRef.current) {
        setError('No speech was recognized.');
        onEnd?.(false);
      } else {
        onEnd?.(false);
      }
    };
    try {
      instance.start();
    } catch {
      release(instance);
      setError('Could not start voice input.');
      return false;
    }
    recognition.current = instance;
    stoppingRef.current = false;
    startedAtRef.current = Date.now();
    setElapsed(0);
    setStopping(false);
    setListening(true);
    onStart();
    return true;
  }, [getText, onEnd, onStart, onVoiceTurn, release, send, setText]);

  const stop = useCallback(() => {
    const active = recognition.current;
    if (!active || stoppingRef.current) return;
    stoppingRef.current = true;
    setStopping(true);
    try {
      active.stop();
    } catch {
      release(active);
      try {
        active.abort();
      } catch {}
      setError('Could not stop voice input.');
      onEnd?.(false);
    }
  }, [onEnd, release]);

  const cancel = useCallback(() => {
    abort();
    setText(prefixRef.current);
    transcriptRef.current = '';
    setTranscript('');
    setError('');
    onEnd?.(false);
  }, [abort, onEnd, setText]);

  return {
    listening,
    stopping,
    transcript,
    error,
    elapsed,
    start,
    stop,
    cancel,
  };
}
