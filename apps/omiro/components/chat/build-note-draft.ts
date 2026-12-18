import type { ChatMessageItem } from '@hominem/chat';
import { buildArtifactProposal } from '@hominem/chat/ui';

export const NOTE_TRANSCRIPT_MAX_CHARS = 20000;
const TRUNCATION_MARKER = '[Earlier messages omitted]\n\n';

export const CHAT_NOTE_INSTRUCTION = 'Write this as a short, tight summary of the key points.';

export interface NoteDraft {
  transcript: string;
  title: string;
  isTruncated: boolean;
}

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
