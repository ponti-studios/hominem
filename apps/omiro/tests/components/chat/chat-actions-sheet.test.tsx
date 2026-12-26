// @vitest-environment jsdom
import { act, fireEvent, render } from '@testing-library/react';
import { createRef, forwardRef, useImperativeHandle, type ReactNode } from 'react';
import { expect, it, vi } from 'vitest';

const sheet = vi.hoisted(() => ({ present: vi.fn(), dismiss: vi.fn() }));
vi.mock('@expo/ui/community/bottom-sheet', () => ({
  BottomSheetModal: forwardRef(function Modal(
    { children, onDismiss }: { children: ReactNode; onDismiss: () => void },
    ref,
  ) {
    useImperativeHandle(ref, () => sheet);
    return (
      <div>
        {children}
        <button onClick={onDismiss}>Finish dismissal</button>
      </div>
    );
  }),
  BottomSheetScrollView: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));
vi.mock('react-native', () => ({
  useWindowDimensions: () => ({ height: 800 }),
  View: ({ children }: { children: ReactNode }) => <div>{children}</div>,
  Text: ({ children }: { children: ReactNode }) => <span>{children}</span>,
  Pressable: ({
    children,
    onPress,
    disabled,
  }: {
    children: ReactNode;
    onPress: () => void;
    disabled: boolean;
  }) => (
    <button onClick={onPress} disabled={disabled}>
      {children}
    </button>
  ),
}));
vi.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ bottom: 0 }) }));
vi.mock('~/components/theme', () => ({
  withAlpha: (color: string) => color,
  useAppTheme: () => ({ colors: { background: '', border: '', destructive: '' } }),
  useStyles: (factory: (theme: object) => unknown) =>
    factory({
      textVariants: { overline: {} },
      colors: { foreground: '', mutedForeground: '', destructive: '', secondary: '' },
    }),
}));
vi.mock('~/components/ui/icon', () => ({ default: () => null }));
vi.mock('~/translations', () => ({
  default: {
    chat: {
      settings: { title: 'Chat settings' },
      sources: { title: 'Sources' },
      cost: { title: 'Conversation cost' },
    },
  },
}));
vi.mock('~/components/chat/chat-reply-prefs-section', () => ({}));
vi.mock('~/components/chat/chat-cost-breakdown', () => ({
  ChatCostBreakdown: () => <div>Cost page</div>,
}));
vi.mock('~/components/chat/chat-sheet-pages', () => ({
  ChatSheetHeader: ({ title, onBack }: { title: string; onBack: () => void }) => (
    <button onClick={onBack}>Back from {title}</button>
  ),
  ChatSettingsPage: () => <div>Settings page</div>,
  ChatPickerPage: () => <div>Picker page</div>,
  ChatSourcesPage: () => <div>Sources page</div>,
  useChatPickerTitle: () => 'Picker',
}));

const { ChatActionsSheet } = await import('~/components/chat/chat-actions-sheet');

it('presents the actions and dismisses before running the selected action', () => {
  const action = vi.fn();
  const ref = createRef<{ present: () => void }>();
  const { getByRole } = render(
    <ChatActionsSheet
      ref={ref}
      chatId="chat-1"
      sections={[
        {
          key: 'test',
          items: [{ key: 'search', label: 'Search', icon: 'magnifyingglass', onPress: action }],
        },
      ]}
    />,
  );
  act(() => ref.current?.present());
  expect(sheet.present).toHaveBeenCalled();
  fireEvent.click(getByRole('button', { name: 'Search' }));
  expect(sheet.dismiss).toHaveBeenCalled();
  expect(action).not.toHaveBeenCalled();
  fireEvent.click(getByRole('button', { name: 'Finish dismissal' }));
  expect(action).toHaveBeenCalledOnce();
});

it('opens a page inside the same sheet and goes back, without dismissing', () => {
  const action = vi.fn();
  sheet.dismiss.mockClear();
  const { getByRole, getByText, queryByText } = render(
    <ChatActionsSheet
      ref={createRef()}
      chatId="chat-1"
      sections={[
        {
          key: 'test',
          items: [
            {
              key: 'sources',
              label: 'Sources row',
              icon: 'doc.text',
              opens: 'sources',
              onPress: action,
            },
          ],
        },
      ]}
    />,
  );
  fireEvent.click(getByRole('button', { name: 'Sources row' }));
  expect(getByText('Sources page')).toBeTruthy();
  expect(queryByText('Sources row')).toBeNull();
  expect(sheet.dismiss).not.toHaveBeenCalled();
  fireEvent.click(getByRole('button', { name: 'Back from Sources' }));
  expect(getByRole('button', { name: 'Sources row' })).toBeTruthy();
  expect(action).not.toHaveBeenCalled();
});

it('opens the conversation cost page inside the sheet and goes back', () => {
  const { getByRole, getByText, queryByText } = render(
    <ChatActionsSheet
      ref={createRef()}
      chatId="chat-1"
      sections={[
        {
          key: 'test',
          items: [
            {
              key: 'cost',
              label: 'Conversation cost row',
              icon: 'dollarsign.circle',
              opens: 'cost',
              onPress: vi.fn(),
            },
          ],
        },
      ]}
    />,
  );
  fireEvent.click(getByRole('button', { name: 'Conversation cost row' }));
  expect(getByText('Cost page')).toBeTruthy();
  expect(queryByText('Conversation cost row')).toBeNull();
  fireEvent.click(getByRole('button', { name: 'Back from Conversation cost' }));
  expect(getByRole('button', { name: 'Conversation cost row' })).toBeTruthy();
});
