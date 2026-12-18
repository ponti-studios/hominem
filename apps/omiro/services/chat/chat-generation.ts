import type { GenerationPhase } from '@hominem/chat';

export type ChatGenerationStage =
  | 'preparing'
  | 'running'
  | 'awaiting_confirmation'
  | 'stopping'
  | 'failed'
  | 'cancelled'
  | 'committed';

export interface ChatGenerationState {
  id: string;
  chatId: string;
  stage: ChatGenerationStage;
  lastDurableSequence: number;
  targetMessageId?: string;
  userMessageId?: string;
  retryInput?: {
    message: string;
    fileIds?: string[];
    responseModality?: 'text' | 'audio';
  };
  error?: string;
}

export function toGenerationStage(phase: GenerationPhase): ChatGenerationStage {
  if (phase === 'cancel_requested') {
    return 'stopping';
  }
  return phase === 'saving' ? 'running' : phase;
}
