import { isObject } from '@hominem/utils';
// @vitest-environment jsdom
import { act } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { renderHookWithQueryClient } from '../../utils/render-hook';

interface RecorderOptions {
  onRecordingStopped: (fileUri: string) => Promise<void>;
  createPermissionDeniedError: () => unknown;
  createRecordingFailedError: () => unknown;
  onError?: (error: unknown) => void;
}

const { fakeRecorder } = vi.hoisted(() => {
  const fakeRecorder: {
    lastOptions: RecorderOptions | null;
    isRecording: boolean;
    isRecordingElsewhere: boolean;
  } = {
    lastOptions: null,
    isRecording: false,
    isRecordingElsewhere: false,
  };
  return { fakeRecorder };
});

const mockHandleMicPress = vi.fn().mockResolvedValue(undefined);
const mockCancelVoiceRecordingInternal = vi.fn().mockResolvedValue(undefined);
const mockClearRecorderError = vi.fn();
const mockTranscribeFile = vi.fn();
const mockCleanup = vi.fn();
const mockFileDelete = vi.fn();
const mockOnError = vi.fn();
let mockIsCleaningVoice = false;

vi.mock('~/hooks/useVoiceRecorder', () => ({
  getNativeErrorCode: (error: unknown) =>
    isObject(error) && 'code' in error ? Reflect.get(error, 'code') : undefined,
  useVoiceRecorder: (options: typeof fakeRecorder.lastOptions) => {
    fakeRecorder.lastOptions = options;
    return {
      error: null,
      clearError: mockClearRecorderError,
      handleMicPress: mockHandleMicPress,
      cancelVoiceRecording: mockCancelVoiceRecordingInternal,
      isRecording: fakeRecorder.isRecording,
      isRecordingElsewhere: fakeRecorder.isRecordingElsewhere,
      recordingStartedAt: null,
    };
  },
}));

vi.mock('~/modules/voice-transcriber', () => ({
  default: {
    transcribeFile: mockTranscribeFile,
    warmSpeechModel: () => Promise.resolve(),
  },
  VoiceTranscriberErrorCode: { MISSING_PERMISSION: 'MISSING_PERMISSION' },
}));

vi.mock('~/services/ai', () => ({
  useVoiceCleanup: () => ({ cleanup: mockCleanup, isCleaningVoice: mockIsCleaningVoice }),
}));

vi.mock('expo-file-system', () => ({
  File: class {
    constructor(public uri: string) {}
    delete() {
      mockFileDelete(this.uri);
    }
  },
}));

const { useVoiceComposerInput } = await import('~/components/composer/useVoiceComposerInput');

function setup(
  onTranscribed?: (message: string) => void,
  options: {
    captureRecording?: (fileUri: string, responseModality: 'text' | 'audio') => Promise<void>;
  } = {},
) {
  let message = '';
  const getMessage = vi.fn(() => message);
  const setMessage = vi.fn((next: string) => {
    message = next;
  });
  const rendered = renderHookWithQueryClient(() =>
    useVoiceComposerInput({
      getMessage,
      setMessage,
      onError: mockOnError,
      onTranscribed,
      ...options,
    }),
  );
  return { ...rendered, getMessage, setMessage };
}

describe('useVoiceComposerInput', () => {
  beforeEach(() => {
    fakeRecorder.isRecording = false;
    fakeRecorder.isRecordingElsewhere = false;
    fakeRecorder.lastOptions = null;
    mockIsCleaningVoice = false;
    mockCleanup.mockResolvedValue({ cleanedText: 'Cleaned text.', changed: true });
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  it('hands the transcript over to be sent and skips cleanup when asked to', async () => {
    mockTranscribeFile.mockResolvedValue({
      rawText: 'send these words',
      locale: 'en-US',
      isOnDevice: true,
    });
    const onTranscribed = vi.fn();
    const { setMessage } = setup(onTranscribed);

    await act(async () => {
      await fakeRecorder.lastOptions?.onRecordingStopped('file://recording.m4a');
    });

    expect(setMessage).toHaveBeenCalledWith('send these words');
    expect(onTranscribed).toHaveBeenCalledWith('send these words');
    expect(mockCleanup).not.toHaveBeenCalled();
  });

  it('hands the recording to the durable outbox instead of transcribing or deleting it', async () => {
    const captureRecording = vi.fn(async () => undefined);
    const onTranscribed = vi.fn();
    const { result } = setup(onTranscribed, { captureRecording });

    await act(async () => {
      await fakeRecorder.lastOptions?.onRecordingStopped('file://recording.m4a');
    });

    expect(captureRecording).toHaveBeenCalledWith('file://recording.m4a', 'audio');
    expect(mockTranscribeFile).not.toHaveBeenCalled();
    expect(onTranscribed).not.toHaveBeenCalled();
    expect(mockCleanup).not.toHaveBeenCalled();
    expect(mockFileDelete).not.toHaveBeenCalled();
    expect(result.current.isBusy).toBe(false);
  });

  it('captures a microphone turn as a text reply when started from the mic', async () => {
    const captureRecording = vi.fn(async () => undefined);
    const { result } = setup(undefined, { captureRecording });

    await act(async () => {
      await result.current.handleVoicePress('text');
    });
    await act(async () => {
      await fakeRecorder.lastOptions?.onRecordingStopped('file://recording.m4a');
    });

    expect(captureRecording).toHaveBeenCalledWith('file://recording.m4a', 'text');
    expect(mockTranscribeFile).not.toHaveBeenCalled();
    expect(mockOnError).not.toHaveBeenCalled();
  });

  it('keeps a waveform recording on the audio modality after a previous mic turn', async () => {
    const captureRecording = vi.fn(async () => undefined);
    const { result } = setup(undefined, { captureRecording });

    await act(async () => {
      await result.current.handleVoicePress('text');
      await fakeRecorder.lastOptions?.onRecordingStopped('file://first.m4a');
      await result.current.handleVoicePress('audio');
      await fakeRecorder.lastOptions?.onRecordingStopped('file://second.m4a');
    });

    expect(captureRecording).toHaveBeenNthCalledWith(1, 'file://first.m4a', 'text');
    expect(captureRecording).toHaveBeenNthCalledWith(2, 'file://second.m4a', 'audio');
  });

  it('reports a capture failure and deletes the orphaned temp recording', async () => {
    const captureRecording = vi.fn(async () => {
      throw new Error('disk full');
    });
    const { result } = setup(undefined, { captureRecording });

    await act(async () => {
      await fakeRecorder.lastOptions?.onRecordingStopped('file://recording.m4a');
    });

    expect(mockOnError).toHaveBeenCalledWith(expect.objectContaining({ code: 'recording-failed' }));
    expect(mockFileDelete).toHaveBeenCalledWith('file://recording.m4a');
    expect(result.current.error).toEqual(expect.objectContaining({ code: 'recording-failed' }));
  });

  it('tells the person when the recording had no words in it, and sends nothing', async () => {
    mockTranscribeFile.mockResolvedValue({ rawText: '   ', locale: 'en-US', isOnDevice: true });
    const onTranscribed = vi.fn();
    const { result, setMessage } = setup(onTranscribed);

    await act(async () => {
      await fakeRecorder.lastOptions?.onRecordingStopped('file://silence.m4a');
    });

    expect(onTranscribed).not.toHaveBeenCalled();
    expect(setMessage).not.toHaveBeenCalled();
    expect(mockOnError).toHaveBeenCalledWith({ code: 'no-speech' });
    expect(result.current.error).toEqual({ code: 'no-speech' });
    expect(result.current.voiceState).toBe('failed');
    expect(mockFileDelete).toHaveBeenCalledWith('file://silence.m4a');
  });

  it('merges the transcript into the draft and applies the cleaned result once cleanup resolves', async () => {
    mockTranscribeFile.mockResolvedValue({
      rawText: 'raw words',
      locale: 'en-US',
      isOnDevice: true,
    });
    const { result, setMessage } = setup();

    await act(async () => {
      await fakeRecorder.lastOptions?.onRecordingStopped('file://recording.m4a');
    });

    expect(setMessage).toHaveBeenCalledWith('raw words');
    expect(mockCleanup).toHaveBeenCalledWith({
      rawText: 'raw words',
      locale: 'en-US',
      source: 'apple-on-device',
    });
    expect(setMessage).toHaveBeenLastCalledWith('Cleaned text.');
    expect(result.current.isBusy).toBe(false);
  });

  it('ignores the cleanup result when the draft changed after transcript insertion', async () => {
    mockTranscribeFile.mockResolvedValue({
      rawText: 'raw words',
      locale: 'en-US',
      isOnDevice: true,
    });
    const { setMessage } = setup();

    let resolveCleanup: (value: { cleanedText: string; changed: boolean }) => void = () => {};
    mockCleanup.mockReturnValue(
      new Promise((resolve) => {
        resolveCleanup = resolve;
      }),
    );

    await act(async () => {
      await fakeRecorder.lastOptions?.onRecordingStopped('file://recording.m4a');
    });

    act(() => setMessage('Edited by user'));
    setMessage.mockClear();
    await act(async () => {
      resolveCleanup({ cleanedText: 'Cleaned text.', changed: true });
      await Promise.resolve();
    });

    expect(setMessage).toHaveBeenCalledWith('Edited by user');
    expect(setMessage).not.toHaveBeenCalledWith('Cleaned text.');
  });

  it('does not touch the draft when the transcript is empty', async () => {
    mockTranscribeFile.mockResolvedValue({ rawText: '   ', locale: 'en-US', isOnDevice: true });
    const { setMessage } = setup();

    await act(async () => {
      await fakeRecorder.lastOptions?.onRecordingStopped('file://recording.m4a');
    });

    expect(setMessage).not.toHaveBeenCalled();
    expect(mockCleanup).not.toHaveBeenCalled();
  });

  it('reports a transcription-failed error and deletes the orphaned file on generic failure', async () => {
    mockTranscribeFile.mockRejectedValue(new Error('boom'));
    const { result } = setup();

    await act(async () => {
      await fakeRecorder.lastOptions?.onRecordingStopped('file://recording.m4a');
    });

    expect(mockFileDelete).toHaveBeenCalledWith('file://recording.m4a');
    expect(mockOnError).toHaveBeenCalledWith(
      expect.objectContaining({ code: 'transcription-failed' }),
    );
    expect(result.current.error).toEqual(expect.objectContaining({ code: 'transcription-failed' }));
  });

  it('maps a missing-permission native error onto a permission-denied error', async () => {
    mockTranscribeFile.mockRejectedValue({ code: 'MISSING_PERMISSION' });
    const { result } = setup();

    await act(async () => {
      await fakeRecorder.lastOptions?.onRecordingStopped('file://recording.m4a');
    });

    expect(mockOnError).toHaveBeenCalledWith(
      expect.objectContaining({ code: 'permission-denied' }),
    );
    expect(result.current.error).toEqual(expect.objectContaining({ code: 'permission-denied' }));
  });

  it('clears both recorder and transcription errors on clearError', async () => {
    const { result } = setup();

    act(() => {
      result.current.clearError();
    });

    expect(mockClearRecorderError).toHaveBeenCalledTimes(1);
    expect(result.current.error).toBeNull();
  });

  it('clears any pending transcription error when a recording is cancelled', async () => {
    mockTranscribeFile.mockRejectedValue(new Error('boom'));
    const { result } = setup();

    await act(async () => {
      await fakeRecorder.lastOptions?.onRecordingStopped('file://recording.m4a');
    });
    expect(result.current.error).not.toBeNull();

    await act(async () => {
      await result.current.cancelVoiceRecording();
    });

    expect(mockCancelVoiceRecordingInternal).toHaveBeenCalled();
    expect(result.current.error).toBeNull();
  });

  it('derives isBusy from the recording state', () => {
    fakeRecorder.isRecording = true;
    const { result } = setup();
    expect(result.current.isBusy).toBe(true);
  });
});
