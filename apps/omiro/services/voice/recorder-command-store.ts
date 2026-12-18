let stopRequest = 0;
const listeners = new Set<(value: number) => void>();

function emit() {
  for (const listener of listeners) {
    listener(stopRequest);
  }
}

export function getPhoneRecordingStopRequest(): number {
  return stopRequest;
}

export function subscribePhoneRecordingStopRequests(listener: (value: number) => void) {
  listeners.add(listener);
  listener(stopRequest);
  return () => {
    listeners.delete(listener);
  };
}

export function requestPhoneRecordingStop() {
  stopRequest += 1;
  emit();
}

export function resetPhoneRecordingStopRequestsForTests() {
  stopRequest = 0;
  emit();
}
