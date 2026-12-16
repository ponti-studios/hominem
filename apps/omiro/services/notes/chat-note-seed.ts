// What "Create note" hands to the note editor: the chat to write a note from. A module-level slot set
// right before navigating to a new note (same idea as active-enhance-session), so a transcript that can
// run to 20k characters does not have to travel through router params. The editor reads it when it opens
// and clears it as soon as it starts writing.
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
