export type ArtifactType = 'note' | 'task' | 'task_list';

export const ENABLED_ARTIFACT_TYPES: ArtifactType[] = ['note', 'task', 'task_list'];

export function isArtifactTypeEnabled(type: ArtifactType): boolean {
  return ENABLED_ARTIFACT_TYPES.includes(type);
}

export type SessionSource =
  | { kind: 'capture'; preview: string }
  | { kind: 'artifact'; id: string; type: ArtifactType; title: string }
  | { kind: 'new' };

export type CaptureLifecycleState =
  | 'idle'
  | 'composing'
  | 'recording'
  | 'transcribing'
  | 'classifying'
  | 'reviewing_changes'
  | 'persisting'
  | 'recovering_error';

export interface ClassificationProposal {
  proposedType: ArtifactType;
  proposedTitle: string;
  proposedChanges: string[];
  previewContent: string;
}

export const CHAT_TITLE_MAX_LENGTH = 64;
