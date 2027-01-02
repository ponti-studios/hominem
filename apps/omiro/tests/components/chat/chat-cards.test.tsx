// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

const setStringAsync = vi.hoisted(() => vi.fn());

vi.mock('expo-clipboard', () => ({ setStringAsync }));
vi.mock('expo-haptics', () => ({ ImpactFeedbackStyle: {}, impactAsync: vi.fn() }));
vi.mock('~/components/theme', async () => (await import('../../mocks/theme')).themeModuleMock);
vi.mock('~/components/ui/icon', () => ({ default: () => null }));
vi.mock('~/components/ui/icon-button', () => ({
  IconButton: ({
    accessibilityLabel,
    onPress,
  }: {
    accessibilityLabel: string;
    onPress: () => void;
  }) => <button onClick={onPress}>{accessibilityLabel}</button>,
}));

const { ChatCodeBlock } = await import('~/components/chat/chat-code-block');
const { ToolApprovalCard } = await import('~/components/chat/chat-tool-approval');
const { ToolApprovalContext } = await import('~/components/chat/chat-tool-approval-context');

afterEach(cleanup);

describe('ChatCodeBlock', () => {
  it('copies the code alone, and says it did', async () => {
    setStringAsync.mockResolvedValue(true);
    render(<ChatCodeBlock code="pnpm dev" language="bash" />);
    expect(screen.getByText('bash')).toBeTruthy();
    fireEvent.click(screen.getByText('Copy code'));
    expect(await screen.findByText('Copied')).toBeTruthy();
    expect(setStringAsync).toHaveBeenCalledWith('pnpm dev');
  });
});

describe('ToolApprovalCard', () => {
  const toolCall = {
    type: 'tool-call',
    toolCallId: 'call-1',
    toolName: 'places_delete_place',
    args: { placeId: '0190' },
    confirmationStatus: 'pending',
  } as const;

  it('shows what will change rather than the ids it was asked with', () => {
    const respond = vi.fn();
    render(
      <ToolApprovalContext value={{ disabled: false, respond, toolCallId: 'call-1' }}>
        <ToolApprovalCard
          toolCall={{ ...toolCall, preview: { name: 'Borough Market', lists: 2 } }}
        />
      </ToolApprovalContext>,
    );
    expect(screen.getByText('Borough Market')).toBeTruthy();
    expect(screen.queryByText('0190')).toBeNull();
    fireEvent.click(screen.getByTestId('tool-confirm-approve'));
    expect(respond).toHaveBeenCalledWith(true);
  });

  it('falls back to the arguments without a preview', () => {
    render(<ToolApprovalCard toolCall={toolCall} />);
    expect(screen.getByText('0190')).toBeTruthy();
  });
});
