import { db } from '@hominem/db/core';
import { NotFoundError } from '@hominem/db/errors';
import { NoteRepository, type NoteRecord } from '@hominem/db/notes';
import { VectorDocumentRepository } from '@hominem/db/vector';
import { embeddingQueue } from '@hominem/queues';

import { NoteService } from './notes.service';

// Memories are just notes with kind = 'memory'. The MCP `remember` tool and POST /api/memory
// are thin adapters over this one operation.

interface RememberInput {
  content: string;
  title?: string | undefined;
}

export async function rememberMemory(userId: string, input: RememberInput) {
  const result = await NoteRepository.createMemoryIfAbsent(db, {
    userId,
    title: input.title ?? null,
    content: input.content,
    excerpt: input.content.slice(0, 200),
  });

  // Enqueue on every call, not only on create: the jobId makes it idempotent, and a retry after a
  // failed enqueue (the row is already saved) repairs the missing embedding instead of skipping it.
  const jobId = `note-${result.record.id}`;
  await embeddingQueue.add(
    'generate-embedding',
    { jobId, userId, entityType: 'note' as const, entityId: result.record.id },
    { jobId, removeOnComplete: true, removeOnFail: false },
  );

  return result;
}

const MEMORY_KIND = 'memory' as const;
const noteService = new NoteService();

export function toMemoryDto(note: {
  id: string;
  title: string | null;
  content: string;
  excerpt: string | null;
  createdAt: string;
  updatedAt: string;
}) {
  return {
    id: note.id,
    title: note.title,
    content: note.content,
    excerpt: note.excerpt,
    createdAt: note.createdAt,
    updatedAt: note.updatedAt,
  };
}

async function assertOwnedMemory(id: string, userId: string) {
  const note = await NoteRepository.getOwnedOrThrow(db, id, userId);
  if (note.kind !== MEMORY_KIND) {
    throw new NotFoundError('Memory', { id });
  }
}

export async function updateMemory(
  userId: string,
  id: string,
  input: { title?: string | null | undefined; content?: string | undefined },
) {
  await assertOwnedMemory(id, userId);
  const note = await noteService.updateNote(id, userId, {
    ...(input.title !== undefined ? { title: input.title } : {}),
    ...(input.content !== undefined ? { content: input.content } : {}),
  });
  // assertOwnedMemory just confirmed the row exists; null here means a concurrent delete.
  if (!note) throw new NotFoundError('Memory', { id });
  return toMemoryDto(note);
}

export async function deleteMemory(userId: string, id: string) {
  await assertOwnedMemory(id, userId);
  const note = await NoteRepository.load(db, id, userId);
  await NoteRepository.hardDelete(db, { noteId: id, userId });
  await VectorDocumentRepository.deleteForEntity(db, 'note', id);
  return toMemoryDto(note);
}

export async function listMemories(userId: string, input: { limit?: number | undefined }) {
  return NoteRepository.list(db, {
    userId,
    kind: MEMORY_KIND,
    sortBy: 'createdAt',
    sortOrder: 'desc',
    limit: input.limit ?? 20,
  });
}

export async function searchMemories(
  userId: string,
  input: { query: string; limit?: number | undefined },
): Promise<NoteRecord[]> {
  const limit = input.limit ?? 20;
  const notes = await NoteRepository.list(db, {
    userId,
    kind: MEMORY_KIND,
    query: input.query,
    limit,
  });
  // Search is just a substring match, so "food allergies" won't find a memory
  // saved as "allergic to peanuts". If nothing matches, fall back to the full
  // recent list so the model can reason over the actual content instead of
  // just saying "nothing found" — cheap enough at this scale.
  if (notes.length > 0) return notes;
  return NoteRepository.list(db, { userId, kind: MEMORY_KIND, limit });
}

export async function getOwnedMemory(userId: string, id: string) {
  const note = await NoteRepository.getOwned(db, id, userId);
  return note && note.kind === MEMORY_KIND ? note : null;
}

export async function forgetMemory(userId: string, id: string): Promise<boolean> {
  const note = await getOwnedMemory(userId, id);
  if (!note) return false;
  await NoteRepository.hardDelete(db, { noteId: id, userId });
  await VectorDocumentRepository.deleteForEntity(db, 'note', id);
  return true;
}

interface ListInput {
  limit?: number | undefined;
  before?: string | undefined;
  since?: string | undefined;
}

/** One page of a person's memories, newest first, for an app that keeps its own copy. */
export async function listMemoriesPage(userId: string, input: ListInput) {
  const page = await NoteRepository.listPage(db, {
    userId,
    kind: MEMORY_KIND,
    limit: input.limit ?? 50,
    before: input.before,
    since: input.since,
  });
  return { memories: page.notes, next: page.next, serverTime: page.asOf };
}

/**
 * Memory ids with their update times, so an app can drop the copies deleted elsewhere. Drop nothing
 * until every page is in, and use the first page's `serverTime` as the next `since`.
 */
export async function listMemoryStamps(
  userId: string,
  input: { limit?: number | undefined; cursor?: string | undefined } = {},
) {
  // Read the clock first: anything that changes after it is found by the next `since`.
  const serverTime = await NoteRepository.databaseTime(db);
  const page = await NoteRepository.listStamps(db, {
    userId,
    kind: MEMORY_KIND,
    limit: input.limit ?? 1000,
    cursor: input.cursor,
  });
  return { memories: page.items, next: page.next, serverTime };
}
