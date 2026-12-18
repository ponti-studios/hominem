interface ComposerInboxProps {
  mode: 'inbox';
  initialMessage?: string;
  onDraftChange?: (msg: string) => void;
  onClearDraft?: () => void;
  entryMode: 'note' | 'chat';
  onComplete?: () => void;
  onSent?: () => void;
  onStartChatAccepted?: (chatId: string) => void;
  presentation?: 'inbox' | 'new-chat';
  onPlan?: (message: string, restore: (message: string) => void) => void;
  isPlanning?: boolean;
  testID?: string;
}

interface ComposerChatSend {
  sendChatMessage: (input: {
    message: string;
    fileIds?: string[];
    responseModality?: 'text' | 'audio';
  }) => Promise<void>;
  isChatSending: boolean;
}

interface ComposerChatProps {
  mode: 'chat';
  chatId: string;
  testID?: string;
  chatSend: ComposerChatSend;
  generationFailed?: boolean;
  generation?: { id?: string; error?: string; isStopping: boolean; onCancel: () => void };
  isAwaitingApproval?: boolean;
  onSent?: () => void;
}

export type ComposerProps = ComposerInboxProps | ComposerChatProps;

export type ComposerSubmitKind = 'note' | 'start-chat' | 'message';
