export interface ChatNoteSeed {
  transcript: string;
  title: string;
}

let seed: ChatNoteSeed | null = null;

export function setChatNoteSeed(next: ChatNoteSeed) {
  seed = next;
}

export function readChatNoteSeed(): ChatNoteSeed | null {
  return seed;
}

export function clearChatNoteSeed() {
  seed = null;
}
