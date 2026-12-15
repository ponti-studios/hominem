// Keyed by `mode` because the composer's whole behavior forks on it: inbox
// mode saves notes/starts chats and takes its draft from the caller, chat
// mode sends messages and manages its own draft (see useComposerSubmission).
interface ComposerInboxProps {
  mode: 'inbox';
  initialMessage?: string;
  onDraftChange?: (msg: string) => void;
  onClearDraft?: () => void;
  // What this composer makes. The screen it sits on decides; there is no switch.
  entryMode: 'note' | 'chat';
  onComplete?: () => void;
  // Called as a message, note, or chat is sent, so the screen can fold the composer away.
  onSent?: () => void;
  onStartChatAccepted?: (chatId: string) => void;
  presentation?: 'inbox' | 'new-chat';
  // Shows a "plan" action that hands the text to a natural-language planner
  // (tasks, events, schedule questions). `restore` puts the text back if the
  // request fails or is cancelled.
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
  // Owned by ChatScreen and shared with the message list's retry action, so
  // sending and retrying a failed message share one in-flight mutation
  // instead of racing two separate streams.
  chatSend: ComposerChatSend;
  // Set while a reply is generating: the trailing send/mic action becomes a
  // stop button (disabled once the stop is in flight).
  generationFailed?: boolean;
  generation?: { id?: string; error?: string; isStopping: boolean; onCancel: () => void };
  // A tool call is waiting on a yes/no, so nothing new can be sent yet.
  isAwaitingApproval?: boolean;
  // Called as a message is sent, so the screen can fold the composer away.
  onSent?: () => void;
}

export type ComposerProps = ComposerInboxProps | ComposerChatProps;

export type ComposerSubmitKind = 'note' | 'start-chat' | 'message';
