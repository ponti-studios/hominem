import type { ChatMessageItem } from '@hominem/chat';
import type { Chat } from '@hominem/rpc/types';
import * as FileSystem from 'expo-file-system/legacy';
import * as Sharing from 'expo-sharing';

export type ExportableChat = Pick<Chat, 'title' | 'createdAt' | 'updatedAt'> & {
  messages: Pick<ChatMessageItem, 'role' | 'message'>[];
};

const EXPORT_DIRECTORY = 'omiro-export';
const EXPORT_FALLBACK_TITLE = 'Omiro chat';
const EXPORT_ALL_FALLBACK_TITLE = 'Omiro chats';

function formatDate(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return '';
  }
  return date.toLocaleString([], {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

function spokenTurns(chat: ExportableChat): string[] {
  return chat.messages
    .filter((message) => message.role !== 'system' && message.message.trim().length > 0)
    .map(
      (message) => `**${message.role === 'user' ? 'You' : 'Omiro'}**\n\n${message.message.trim()}`,
    );
}

/** One chat as Markdown: the title, when it started, then each turn. */
export function chatToMarkdown(chat: ExportableChat): string {
  const title = chat.title.trim() || 'Untitled chat';
  const when = formatDate(chat.createdAt);
  const header = [`# ${title}`, ...(when ? [`_${when}_`] : [])];
  return [...header, ...spokenTurns(chat)].join('\n\n') + '\n';
}

/** Several chats in one Markdown file, newest first, separated by rules. */
export function chatsToMarkdown(chats: ExportableChat[]): string {
  return [...chats]
    .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime())
    .map(chatToMarkdown)
    .join('\n---\n\n');
}

/** A file name that is safe on any file system: no slashes or reserved characters, trimmed in length. */
export function exportFileName(
  title: string,
  time: string | number,
  fallback = EXPORT_FALLBACK_TITLE,
): string {
  const printable = Array.from(title)
    .filter((character) => character.charCodeAt(0) >= 32)
    .join('');
  const safe = printable
    .replace(/[\\/:*?"<>|]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 60)
    .trim();
  const date = new Date(time);
  const day = Number.isNaN(date.getTime())
    ? new Date().toISOString().slice(0, 10)
    : `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
  return `${safe || fallback} ${day}.md`;
}

async function shareMarkdownFile(fileName: string, content: string): Promise<void> {
  const cache = FileSystem.cacheDirectory;
  if (!cache) {
    throw new Error('No cache directory is available for the export.');
  }
  const directory = `${cache}${EXPORT_DIRECTORY}`;
  await FileSystem.deleteAsync(directory, { idempotent: true });
  await FileSystem.makeDirectoryAsync(directory, { intermediates: true });
  const path = `${directory}/${fileName}`;
  await FileSystem.writeAsStringAsync(path, content, { encoding: FileSystem.EncodingType.UTF8 });
  await Sharing.shareAsync(path, {
    mimeType: 'text/markdown',
    UTI: 'net.daringfireball.markdown',
  });
}

export function exportChat(chat: ExportableChat): Promise<void> {
  return shareMarkdownFile(exportFileName(chat.title, chat.createdAt), chatToMarkdown(chat));
}

export function exportChats(chats: ExportableChat[]): Promise<void> {
  return shareMarkdownFile(
    exportFileName(EXPORT_ALL_FALLBACK_TITLE, Date.now()),
    chatsToMarkdown(chats),
  );
}
