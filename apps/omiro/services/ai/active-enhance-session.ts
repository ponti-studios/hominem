export interface ActiveEnhanceSession {
  getMessage: () => string;
  setMessage: (text: string) => void;
}

let activeSession: ActiveEnhanceSession | null = null;

export function setActiveEnhanceSession(session: ActiveEnhanceSession) {
  activeSession = session;
}

export function consumeActiveEnhanceSession(): ActiveEnhanceSession {
  if (!activeSession) {
    throw new Error('Enhance sheet opened without an active composer session');
  }
  return activeSession;
}
