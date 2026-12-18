import { requireNativeModule } from 'expo';

type WatchBridgePhoneLinkState = 'CONNECTED' | 'CONNECTING' | 'WAITING' | 'FAILED' | 'UNAVAILABLE';

export interface WatchBridgeCommandEvent {
  command: string;
}

export interface WatchBridgeRecordingEvent {
  path: string;
  /** A file URL the transcriber accepts. */
  uri: string;
  input: string;
  durationMs: number;
  turnId?: string;
  taskIdentifier?: string;
}

type OmiroWatchBridgeModuleType = {
  activate(): void;
  getLinkState(): WatchBridgePhoneLinkState;
  setStatus(status: Record<string, unknown>): void;
  sendCommandToWatch(command: string): Promise<void>;
  completeRecording(turnId: string): void;
  endProcessing(taskIdentifier: string): void;
  addListener(
    eventName: 'onCommand',
    listener: (event: WatchBridgeCommandEvent) => void,
  ): { remove: () => void };
  addListener(
    eventName: 'onRecording',
    listener: (event: WatchBridgeRecordingEvent) => void,
  ): { remove: () => void };
};

export default requireNativeModule<OmiroWatchBridgeModuleType>('OmiroWatchBridge');
