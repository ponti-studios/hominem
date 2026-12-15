import { useEffect, useState, useRef } from 'react';

function formatElapsed(ms: number): string {
  const totalSeconds = Math.max(0, Math.floor(ms / 1000));
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${minutes}:${seconds.toString().padStart(2, '0')}`;
}

// Ticks off a fixed `startedAt` timestamp instead of a local counter, so the
// elapsed time stays right even if the panel showing it remounts mid-recording.
export function useElapsedTimer(startedAt: number | null, paused = false): string {
  const offset = useRef(0);
  const [prevStartedAt, setPrevStartedAt] = useState(startedAt);
  const [elapsedMs, setElapsedMs] = useState(0);

  if (startedAt !== prevStartedAt) {
    setPrevStartedAt(startedAt);
    setElapsedMs(0);
  }

  useEffect(() => {
    if (startedAt === null) {
      offset.current = 0;
      return;
    }

    if (paused) {
      const at = Date.now();
      setElapsedMs(at - startedAt - offset.current);
      return () => {
        offset.current += Date.now() - at;
      };
    }
    const interval = setInterval(() => setElapsedMs(Date.now() - startedAt - offset.current), 250);
    return () => clearInterval(interval);
  }, [startedAt, paused]);

  if (startedAt === null) {
    return '0:00';
  }
  return formatElapsed(elapsedMs);
}
