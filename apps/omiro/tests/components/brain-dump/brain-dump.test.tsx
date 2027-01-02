// @vitest-environment jsdom
import { captureBlockSchema } from '@hominem/chat';
import captureFixture from '@hominem/chat/fixtures/blocks/capture.json';
import { HonoProvider } from '@hominem/rpc/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import type { ReactElement, ReactNode } from 'react';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { API, get, requests, server } from '../../mocks/api-server';
import { CAPTURE_ID, captureHandlers, proposal, savedCapture } from '../../mocks/capture-api';

interface VoiceOptions {
  getMessage: () => string;
  setMessage: (message: string) => void;
}

const mocks = vi.hoisted(() => {
  const voice: { current: VoiceOptions | null } = { current: null };
  return { back: vi.fn(), push: vi.fn(), stored: { value: '' }, sync: vi.fn(), voice };
});

vi.mock('react-native', async () => (await import('../../mocks/react-native')).reactNativeMock());
vi.mock('react-native-keyboard-controller', async () => ({
  KeyboardAvoidingView: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));
vi.mock('expo-router', async () => ({
  Stack: { Screen: (await import('../../mocks/react-native')).StackScreenMock },
  useRouter: () => ({ back: mocks.back, push: mocks.push }),
}));
vi.mock('expo-haptics', () => ({
  NotificationFeedbackType: {},
  notificationAsync: async () => undefined,
}));
vi.mock(
  '@expo/ui/community/datetime-picker',
  async () => (await import('../../mocks/react-native')).dateTimePickerMock,
);
vi.mock('~/components/theme', async () => (await import('../../mocks/theme')).themeModuleMock);
vi.mock('~/components/ui/icon', () => ({ default: () => null }));
vi.mock(
  '~/components/ui/text-field',
  async () => (await import('../../mocks/react-native')).textFieldMock,
);
vi.mock('~/components/ui/EmptyState', () => ({ EmptyState: () => null }));
vi.mock('~/components/ui/bottom-sheet', () => ({
  BottomSheet: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));
vi.mock('~/components/ui/checkbox', () => ({
  Checkbox: ({
    accessibilityLabel,
    checked,
    onToggle,
    testID,
  }: {
    accessibilityLabel: string;
    checked: boolean;
    onToggle: () => void;
    testID: string;
  }) => (
    <input
      aria-label={accessibilityLabel}
      checked={checked}
      data-testid={testID}
      onChange={onToggle}
      type="checkbox"
    />
  ),
}));
vi.mock('~/components/composer/ComposerDock', () => ({
  ComposerDock: ({ children }: { children: ReactNode }) => <div>{children}</div>,
  useComposerDockMetrics: () => ({ restingInset: 0 }),
}));
vi.mock('~/components/voice/VoiceRecordingPanel', () => ({ VoiceRecordingPanel: () => null }));
vi.mock('~/components/composer/useVoiceComposerInput', () => ({
  useVoiceComposerInput: (options: VoiceOptions) => {
    mocks.voice.current = options;
    return { error: null, handleVoicePress: vi.fn(), isRecording: false };
  },
}));
vi.mock('~/services/navigation/launch-state', () => ({
  clearBrainDumpDraft: () => {
    mocks.stored.value = '';
  },
  readBrainDumpDraft: () => mocks.stored.value,
  writeBrainDumpDraft: (value: string) => {
    mocks.stored.value = value;
  },
}));
vi.mock('~/services/inbox/inbox-refresh', () => ({ invalidateInboxQueries: vi.fn() }));
vi.mock('~/services/tasks/notifications/reminder-access', () => ({ askForReminders: vi.fn() }));
vi.mock('~/services/tasks/task-service-instance', () => ({
  getTaskService: () => ({ sync: mocks.sync }),
}));

const { BrainDumpScreen } = await import('~/components/brain-dump/BrainDumpScreen');
const { CaptureBlockView } = await import('~/components/blocks/CaptureBlockView');

const captureBlock = captureBlockSchema.parse(captureFixture);

beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
beforeEach(() => {
  requests.length = 0;
  mocks.stored.value = '';
  server.use(...captureHandlers);
});
afterEach(() => {
  cleanup();
  server.resetHandlers();
  vi.clearAllMocks();
});
afterAll(() => server.close());

function show(element: ReactElement) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={queryClient}>
      <HonoProvider config={{ baseUrl: API }} queryClient={queryClient}>
        {element}
      </HonoProvider>
    </QueryClientProvider>,
  );
}

const sent = (call: string) =>
  waitFor(() => {
    const request = requests.find((candidate) => candidate.call === call);
    expect(request).toBeDefined();
    return request?.body;
  });

const type = (testID: string, value: string) =>
  fireEvent.change(screen.getByTestId(testID), { target: { value } });

async function organize() {
  show(<BrainDumpScreen />);
  type('brain-dump-text', 'dentist, Sam, parked on level 3');
  fireEvent.click(screen.getByTestId('brain-dump-organize'));
  await screen.findByTestId('brain-dump-review');
}

describe('BrainDumpScreen', () => {
  it('sorts a ramble into tasks and notes, then saves what was kept and edited', async () => {
    await organize();
    expect(await sent('POST /api/capture/extract')).toMatchObject({
      text: 'dentist, Sam, parked on level 3',
      timezone: expect.any(String),
    });
    expect(screen.getByText('2 tasks, 1 note')).toBeTruthy();
    expect(screen.getByText('Which Sam?')).toBeTruthy();

    fireEvent.click(screen.getByTestId('draft-keep-task-0'));
    fireEvent.click(screen.getByTestId('draft-edit-task-1'));
    type('draft-title', 'Email Sam Lee');
    type('draft-description', 'About the deck');
    fireEvent.click(screen.getByTestId('draft-done'));
    expect(screen.queryByTestId('draft-title')).toBeNull();
    fireEvent.click(screen.getByText('Save 2'));
    expect(await sent('POST /api/capture/commit')).toEqual({
      captureId: CAPTURE_ID,
      tasks: [{ title: 'Email Sam Lee', description: 'About the deck' }],
      notes: proposal.notes,
    });

    fireEvent.click(await screen.findByTestId('brain-dump-open-tasks'));
    expect(mocks.push).toHaveBeenCalledWith('/(protected)/(tabs)/tasks');
    expect(mocks.sync).toHaveBeenCalled();
    expect(mocks.stored.value).toBe('');
  });

  it('adds dictated words to what was typed, and keeps both when closed', () => {
    mocks.stored.value = 'Call the dentist';
    show(<BrainDumpScreen />);
    const voice = mocks.voice.current!;
    act(() => voice.setMessage(`${voice.getMessage()}\nand email Sam`));
    expect(screen.getByTestId('brain-dump-text')).toHaveProperty(
      'value',
      'Call the dentist\nand email Sam',
    );
    fireEvent.click(screen.getByTestId('brain-dump-close'));
    expect(mocks.back).toHaveBeenCalledOnce();
    expect(mocks.stored.value).toContain('and email Sam');
  });

  it('keeps the text when it cannot be sorted', async () => {
    server.use(
      http.post(`${API}/api/capture/extract`, () =>
        HttpResponse.json({ message: 'Monthly limit reached' }, { status: 429 }),
      ),
    );
    show(<BrainDumpScreen />);
    type('brain-dump-text', 'dentist');
    fireEvent.click(screen.getByTestId('brain-dump-organize'));
    expect(await screen.findByText('Monthly limit reached')).toBeTruthy();
    expect(screen.getByTestId('brain-dump-text')).toHaveProperty('value', 'dentist');
  });

  it('keeps the choices when saving fails or an item has no text', async () => {
    server.use(
      http.post(`${API}/api/capture/commit`, () =>
        HttpResponse.json({ message: 'Server busy' }, { status: 503 }),
      ),
    );
    await organize();
    fireEvent.click(screen.getByTestId('draft-edit-task-1'));
    type('draft-title', '');
    fireEvent.click(screen.getByTestId('brain-dump-save'));
    expect(screen.getByText('An item you kept has no text.')).toBeTruthy();
    expect(requests.some(({ call }) => call.endsWith('commit'))).toBe(false);

    fireEvent.click(screen.getByTestId('draft-keep-task-1'));
    fireEvent.click(screen.getByTestId('brain-dump-save'));
    expect(await screen.findByText('Server busy')).toBeTruthy();
    expect(screen.getByTestId('draft-keep-task-1')).toHaveProperty('checked', false);
  });

  it('goes back to the text when nothing was found', async () => {
    server.use(
      http.post(`${API}/api/capture/extract`, () =>
        HttpResponse.json({ captureId: CAPTURE_ID, proposal: { notes: [], tasks: [] } }),
      ),
    );
    await organize();
    expect(screen.getByText('Nothing to save')).toBeTruthy();
    fireEvent.click(screen.getByTestId('brain-dump-edit'));
    expect(screen.getByTestId('brain-dump-text')).toHaveProperty(
      'value',
      'dentist, Sam, parked on level 3',
    );
  });
});

describe('CaptureBlockView', () => {
  it('saves the chosen items against the proposal in the reply', async () => {
    show(<CaptureBlockView block={captureBlock} />);
    fireEvent.click(await screen.findByTestId('draft-keep-task-0'));
    await waitFor(() =>
      expect(screen.getByTestId('block-capture-save').getAttribute('aria-disabled')).not.toBe(
        'true',
      ),
    );
    fireEvent.click(screen.getByTestId('block-capture-save'));
    expect(await sent('POST /api/capture/commit')).toEqual({
      captureId: CAPTURE_ID,
      tasks: [{ title: 'Email Sam' }],
      notes: [{ title: 'Parking', content: 'Level 3, bay 14' }],
    });
    fireEvent.click(await screen.findByTestId('brain-dump-open-notes'));
    expect(mocks.push).toHaveBeenCalledWith('/(protected)/notes/note-1');
  });

  it('shows a proposal that was already saved as saved', async () => {
    server.use(get(`/api/capture/${CAPTURE_ID}`, savedCapture));
    show(<CaptureBlockView block={captureBlock} />);
    expect(await screen.findByTestId('block-capture-saved')).toBeTruthy();
    expect(screen.queryByTestId('block-capture-save')).toBeNull();
  });

  it('can still be saved when its state does not load, and folds a long list', async () => {
    server.use(get(`/api/capture/${CAPTURE_ID}`, {}, 500));
    const tasks = Array.from({ length: 7 }, (_, index) => ({
      id: `t${index}`,
      title: `T${index}`,
    }));
    show(
      <CaptureBlockView
        block={{ ...captureBlock, data: { ...captureBlock.data, notes: [], tasks } }}
      />,
    );
    expect(await screen.findByText('Save 7')).toBeTruthy();
    expect(screen.queryByText('T6')).toBeNull();
    fireEvent.click(screen.getByTestId('block-capture-toggle'));
    expect(screen.getByText('T6')).toBeTruthy();
  });
});
