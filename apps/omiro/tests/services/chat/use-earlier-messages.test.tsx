// @vitest-environment jsdom
import type { ChatMessageItem } from '@hominem/chat';
import { HonoProvider } from '@hominem/rpc/react';
import { QueryClient } from '@tanstack/react-query';
import { act, cleanup, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import type { ReactNode } from 'react';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';

import { joinEarlierMessages, useEarlierMessages } from '~/services/chat/use-earlier-messages';
import { useRenameChat } from '~/services/chat/use-rename-chat';
import { chatKeys } from '~/services/notes/query-keys';

import { API, requests, server } from '../../mocks/api-server';
import { renderHookWithQueryClient } from '../../utils/render-hook';

const PAGE = 50;
const createdAt = (index: number) => new Date(Date.UTC(2027, 0, 1) + index * 1000).toISOString();

const item = (index: number): ChatMessageItem => ({
  id: `m${index}`,
  renderKey: `m${index}`,
  role: 'user',
  message: `Message ${index}`,
  createdAt: createdAt(index),
  chatId: 'chat-1',
  toolCalls: null,
});
const range = (from: number, to: number) =>
  Array.from({ length: to - from }, (_, index) => item(from + index));
const ids = (messages: ChatMessageItem[]) => messages.map((message) => message.id);

beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
afterEach(() => {
  cleanup();
  requests.length = 0;
  server.resetHandlers();
});
afterAll(() => server.close());

function render<TResult, TProps>(hook: (props: TProps) => TResult, initialProps: TProps) {
  const queryClient = new QueryClient();
  queryClient.setQueryData(chatKeys.hasEarlier('chat-1'), true);
  const wrapper = ({ children }: { children: ReactNode }) => (
    <HonoProvider config={{ baseUrl: API }} queryClient={queryClient}>
      {children}
    </HonoProvider>
  );
  return renderHookWithQueryClient(hook, { initialProps, queryClient, wrapper });
}

describe('joinEarlierMessages', () => {
  it('puts history first and lets the latest messages win', () => {
    const edited = { ...item(3), message: 'Edited' };
    const joined = joinEarlierMessages(range(0, 6), [edited, item(4)]);
    expect(ids(joined)).toEqual(['m0', 'm1', 'm2', 'm3', 'm4']);
    expect(joined[3]?.message).toBe('Edited');
  });
});

describe('useEarlierMessages', () => {
  it('loads history a page at a time until there is none left', async () => {
    const history = range(0, 120);
    server.use(
      http.get(`${API}/api/chats/chat-1/messages`, ({ request }) => {
        const offset = Number(new URL(request.url).searchParams.get('offset'));
        const end = history.length - offset;
        return HttpResponse.json(
          history.slice(Math.max(0, end - PAGE), end).map((message) => ({
            ...message,
            content: message.message,
          })),
        );
      }),
    );
    const { rerender, result } = render(
      ({ latest }: { latest: ChatMessageItem[] }) => useEarlierMessages('chat-1', latest),
      { latest: history.slice(70) },
    );
    expect(result.current.hasMore).toBe(true);
    await act(() => result.current.load());
    await waitFor(() => expect(result.current.messages).toHaveLength(100));
    await act(() => result.current.load());
    await waitFor(() => expect(result.current.messages).toHaveLength(120));
    expect(result.current.hasMore).toBe(false);
    expect(result.current.messages[0]?.id).toBe('m0');

    // Two new messages push two others out of the latest page.
    rerender({ latest: [...history.slice(72), item(120), item(121)] });
    expect(ids(result.current.messages)).toEqual(ids(range(0, 122)));

    // A long conversation, reply by reply, until nothing of the first latest page is left in it.
    for (let count = 123; count <= 200; count += 1) {
      rerender({ latest: range(count - PAGE, count) });
    }
    expect(ids(result.current.messages)).toEqual(ids(range(0, 200)));

    // A reply that was written again does not bring the old one back later.
    rerender({ latest: [...range(150, 199), item(200)] });
    rerender({ latest: range(210, 260) });
    expect(ids(result.current.messages)).not.toContain('m199');
  });

  it('keeps what is shown when loading fails', async () => {
    server.use(
      http.get(`${API}/api/chats/chat-1/messages`, () => HttpResponse.json({}, { status: 500 })),
    );
    const latest = range(0, 2);
    const { result } = render(() => useEarlierMessages('chat-1', latest), undefined);
    await act(async () => {
      await expect(result.current.load()).rejects.toThrow();
    });
    expect(result.current.messages).toBe(latest);
    expect(result.current.hasMore).toBe(true);
  });
});

describe('useRenameChat', () => {
  it('sends a tidy title and shows it at once', async () => {
    server.use(http.patch(`${API}/api/chats/chat-1`, () => HttpResponse.json({})));
    const { queryClient, result } = render(() => useRenameChat('chat-1'), undefined);
    queryClient.setQueryData(chatKeys.activeChat('chat-1'), { id: 'chat-1', title: 'Old' });
    await act(() => result.current.mutateAsync('  Trip   to Rome '));
    expect(requests).toMatchObject([
      { body: { title: 'Trip to Rome' }, call: 'PATCH /api/chats/chat-1' },
    ]);
    expect(queryClient.getQueryData(chatKeys.activeChat('chat-1'))).toMatchObject({
      title: 'Trip to Rome',
    });
  });
});
