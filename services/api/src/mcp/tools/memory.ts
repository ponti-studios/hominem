import {
  forgetMemory,
  getOwnedMemory,
  listMemories,
  rememberMemory,
  searchMemories,
} from '../../application/memory.service';
import {
  forgetMemoryInputSchema,
  forgetMemoryOutputSchema,
  listMemoriesInputSchema,
  listMemoriesOutputSchema,
  rememberInputSchema,
  rememberOutputSchema,
  searchMemoriesInputSchema,
} from '../../schemas/memory.schema';
import { registerTool } from '../tool-registry';

// Memories are just notes with kind = 'memory', so they show up anywhere notes already do.
function toMemorySummary(note: {
  id: string;
  title: string | null;
  excerpt: string | null;
  createdAt: string;
}) {
  return { id: note.id, title: note.title, excerpt: note.excerpt, createdAt: note.createdAt };
}

registerTool(
  {
    standaloneWrite: true,
    name: 'remember',
    title: 'Remember something about the user',
    description:
      'Saves a durable fact, preference, or piece of personal context as a memory. Call this ' +
      'immediately when the user asks to be remembered something, or when a lasting fact about ' +
      'them surfaces naturally in conversation — no confirmation needed before saving. ' +
      'Each call saves exactly one distinct fact: if the user mentions several facts, make one ' +
      'call per fact. Never save the same fact more than once or under multiple titles — an ' +
      'identical fact already in memory is returned as-is instead of being saved again.',
    inputSchema: rememberInputSchema,
    outputSchema: rememberOutputSchema,
    readOnly: false,
    scopes: ['memory:write'],
    resultCap: 1,
    destructive: false,
    // An identical fact already saved is returned as-is rather than duplicated
    // (see rememberMemory), so repeat calls converge.
    idempotent: true,
    guidance: {
      whenToUse: 'The user explicitly asks to remember something or states a durable preference.',
      whenNotToUse:
        "Do not save transient instructions or one-off plans. A fact the user states about someone in their life, like a sister's birthday, is fine to save when they ask you to remember it. Things the user needs to do, deadlines, appointments and reminders are tasks: use task_create.",
      produces: ['memory id', 'saved memory content'],
    },
  },
  async (ownerUserId, input) => {
    const result = await rememberMemory(ownerUserId, input);
    return toMemorySummary(result.record);
  },
);

registerTool(
  {
    name: 'list_memories',
    title: 'List remembered facts',
    description: 'Lists the most recently saved memories about the user, newest first.',
    inputSchema: listMemoriesInputSchema,
    outputSchema: listMemoriesOutputSchema,
    readOnly: true,
    scopes: ['memory:read'],
    resultCap: 50,
    guidance: {
      whenToUse: 'A broad recent-memory review is requested or keyword search is not useful.',
      whenNotToUse: 'Do not use as a substitute for current domain data such as trips or finances.',
      produces: ['memory ids', 'memory content'],
    },
  },
  async (ownerUserId, input) => {
    const notes = await listMemories(ownerUserId, { limit: input.limit ?? 20 });
    return { memories: notes.map(toMemorySummary) };
  },
);

registerTool(
  {
    name: 'search_memories',
    title: 'Search remembered facts',
    description:
      'Searches saved memories by keyword. Call this before answering questions that plausibly ' +
      'depend on remembered personal context, rather than assuming none exists. If no keyword ' +
      'match is found, returns the full recent memory list instead so nothing is missed.',
    inputSchema: searchMemoriesInputSchema,
    outputSchema: listMemoriesOutputSchema,
    readOnly: true,
    scopes: ['memory:read'],
    resultCap: 50,
    guidance: {
      examples: ['what do you remember about someone', 'recall a fact I shared earlier'],
      whenToUse:
        'A response depends on remembered personal context and a keyword search is appropriate.',
      whenNotToUse: 'Do not use as a substitute for current domain data such as trips or finances.',
      produces: ['memory ids', 'memory content'],
    },
  },
  async (ownerUserId, input) => {
    const notes = await searchMemories(ownerUserId, {
      query: input.query,
      limit: input.limit ?? 20,
    });
    return { memories: notes.map(toMemorySummary) };
  },
);

registerTool(
  {
    name: 'forget_memory',
    title: 'Forget a remembered fact',
    description: 'Permanently deletes a saved memory.',
    inputSchema: forgetMemoryInputSchema,
    outputSchema: forgetMemoryOutputSchema,
    readOnly: false,
    scopes: ['memory:write'],
    resultCap: 1,
    destructive: true,
    idempotent: true,
    requiresConfirmation: true,
    preview: async (ownerUserId, input) => {
      const parsed = forgetMemoryInputSchema.safeParse(input);
      if (!parsed.success) return null;
      const note = await getOwnedMemory(ownerUserId, parsed.data.id);
      if (!note) return null;
      return {
        title: note.title ?? '(untitled)',
        excerpt: note.excerpt ?? note.content.slice(0, 200),
      };
    },
  },
  async (ownerUserId, input) => {
    return { removed: await forgetMemory(ownerUserId, input.id) };
  },
);
