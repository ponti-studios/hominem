import * as FileSystem from 'expo-file-system/legacy';
import * as Sharing from 'expo-sharing';
import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  chatToMarkdown,
  chatsToMarkdown,
  exportChat,
  exportChats,
  exportFileName,
  type ExportableChat,
} from '~/services/chat/export-chat';

vi.mock('expo-file-system/legacy', () => ({
  cacheDirectory: '/cache/',
  EncodingType: { UTF8: 'utf8' },
  deleteAsync: vi.fn(),
  makeDirectoryAsync: vi.fn(),
  writeAsStringAsync: vi.fn(),
}));
vi.mock('expo-sharing', () => ({ shareAsync: vi.fn() }));

const createdAt = new Date(2026, 9, 5, 15, 12).toISOString();

const chat: ExportableChat = {
  title: 'River chat',
  createdAt,
  updatedAt: createdAt,
  messages: [
    { role: 'system', message: 'be brief' },
    { role: 'user', message: ' Can I ask for sixty days? ' },
    { role: 'assistant', message: 'Yes, lead with what you want to keep.' },
  ],
};

afterEach(() => {
  vi.clearAllMocks();
});

describe('chat markdown', () => {
  it('writes the title, date and exact words under You and Omiro', () => {
    const markdown = chatToMarkdown(chat);
    expect(markdown).toContain('# River chat');
    expect(markdown).toContain('**You**\n\nCan I ask for sixty days?');
    expect(markdown).toContain('**Omiro**\n\nYes, lead with what you want to keep.');
    expect(markdown).not.toContain('be brief');
  });

  it('skips empty turns and leaves an empty chat with just its title', () => {
    expect(
      chatToMarkdown({
        ...chat,
        messages: [
          { role: 'user', message: '   ' },
          { role: 'assistant', message: 'hello' },
        ],
      }),
    ).not.toContain('**You**');
    expect(chatToMarkdown({ ...chat, messages: [] })).toContain('# River chat');
  });

  it('puts several chats in one file, newest first, separated by rules', () => {
    const older = {
      ...chat,
      title: 'Older',
      updatedAt: new Date(2026, 8, 1).toISOString(),
    };
    const newer = {
      ...chat,
      title: 'Newer',
      updatedAt: new Date(2026, 9, 6).toISOString(),
    };
    const markdown = chatsToMarkdown([older, newer]);
    expect(markdown.indexOf('# Newer')).toBeLessThan(markdown.indexOf('# Older'));
    expect(markdown).toContain('\n---\n\n');
  });
});

describe('export file names', () => {
  it('drops characters a file path cannot hold, collapses spaces and caps the title', () => {
    expect(exportFileName('Q3: plan / budget?', createdAt)).toBe('Q3 plan budget 2026-10-05.md');
    expect(exportFileName('a'.repeat(200), createdAt)).toBe(`${'a'.repeat(60)} 2026-10-05.md`);
  });

  it('falls back to Omiro chat when nothing usable is left', () => {
    expect(exportFileName(' /// ', createdAt)).toBe('Omiro chat 2026-10-05.md');
    expect(exportFileName('', createdAt)).toBe('Omiro chat 2026-10-05.md');
  });
});

describe('sharing an export', () => {
  it('writes one chat as a Markdown file and opens the share sheet', async () => {
    vi.mocked(FileSystem.deleteAsync).mockResolvedValue();
    vi.mocked(FileSystem.makeDirectoryAsync).mockResolvedValue();
    vi.mocked(FileSystem.writeAsStringAsync).mockResolvedValue();
    vi.mocked(Sharing.shareAsync).mockResolvedValue();

    await exportChat(chat);

    expect(FileSystem.deleteAsync).toHaveBeenCalledWith('/cache/omiro-export', {
      idempotent: true,
    });
    expect(FileSystem.makeDirectoryAsync).toHaveBeenCalledWith('/cache/omiro-export', {
      intermediates: true,
    });
    expect(FileSystem.writeAsStringAsync).toHaveBeenCalledWith(
      '/cache/omiro-export/River chat 2026-10-05.md',
      expect.stringContaining('# River chat'),
      { encoding: 'utf8' },
    );
    expect(Sharing.shareAsync).toHaveBeenCalledWith(
      '/cache/omiro-export/River chat 2026-10-05.md',
      { mimeType: 'text/markdown', UTI: 'net.daringfireball.markdown' },
    );
  });

  it('writes several chats into one dated Markdown file', async () => {
    vi.mocked(FileSystem.deleteAsync).mockResolvedValue();
    vi.mocked(FileSystem.makeDirectoryAsync).mockResolvedValue();
    vi.mocked(FileSystem.writeAsStringAsync).mockResolvedValue();
    vi.mocked(Sharing.shareAsync).mockResolvedValue();

    await exportChats([chat]);

    expect(FileSystem.writeAsStringAsync).toHaveBeenCalledWith(
      expect.stringMatching(/^\/cache\/omiro-export\/Omiro chats \d{4}-\d{2}-\d{2}\.md$/),
      expect.stringContaining('# River chat'),
      { encoding: 'utf8' },
    );
  });
});
