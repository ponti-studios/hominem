import type { ChatMessageItem } from '@hominem/chat';
import { buildArtifactProposal } from '@hominem/chat/ui';

export const NOTE_TRANSCRIPT_MAX_CHARS = 20000;
const TRUNCATION_MARKER = '[Earlier messages omitted]\n\n';

// A full sentence, not a bare label -- the backend wraps this as `Instruction: <text>`, so just
// "Summary" would barely steer anything. The first draft is a summary; the editor's Enhance tray
// (Expand, Bullets, custom instructions) reshapes it from there.
export const CHAT_NOTE_INSTRUCTION = 'Write this as a short, tight summary of the key points.';

export interface NoteDraft {
  transcript: string;
  title: string;
  isTruncated: boolean;
}

// Keeps the tail of the transcript (the recent turns) instead of the head,
// since that's what the user actually just saw. Trims forward to the next
// paragraph break so we don't cut a turn mid-sentence -- only falls back to
// a hard slice if there's no boundary in the budget (e.g. one giant message).
function truncateTranscript(transcript: string): string {
  const budget = NOTE_TRANSCRIPT_MAX_CHARS - TRUNCATION_MARKER.length;
  const tail = transcript.slice(-budget);
  const boundary = tail.indexOf('\n\n');
  const trimmed = boundary === -1 ? tail : tail.slice(boundary + 2);
  return TRUNCATION_MARKER + (trimmed.trim().length > 0 ? trimmed : tail);
}

export function buildNoteDraft(messages: ChatMessageItem[]): NoteDraft {
  const proposalMessages = messages.map((message) => ({
    role: message.role,
    content: message.message,
  }));
  const proposal = buildArtifactProposal(proposalMessages, 'note');
  const isTruncated = proposal.previewContent.length > NOTE_TRANSCRIPT_MAX_CHARS;

  return {
    transcript: isTruncated ? truncateTranscript(proposal.previewContent) : proposal.previewContent,
    title: proposal.proposedTitle,
    isTruncated,
  };
}
