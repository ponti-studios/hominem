import { z } from 'zod';

// Blocks are the UI a reply can carry: the server sends typed data and the app decides how it
// looks. A block names a type and a version from a fixed catalog; anything a client can't draw
// shows its `fallback` text, so an older app still reads sensibly. Envelopes and data ignore
// unknown keys, so a newer server can add an optional field without breaking older apps.

export const MAX_LIST_ROWS = 50;

export const blockValueSchema = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('money'),
    amount: z.number(),
    currency: z.string().regex(/^[A-Z]{3}$/),
  }),
  z.object({ kind: z.literal('text'), text: z.string().min(1) }),
]);

export const listBlockRowSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  subtitle: z.string().min(1).optional(),
  /** A calendar day, `YYYY-MM-DD`. */
  date: z.iso.date().optional(),
  value: blockValueSchema.optional(),
});

export const listBlockDataSchema = z.object({
  title: z.string().min(1),
  subtitle: z.string().min(1).optional(),
  total: blockValueSchema.optional(),
  rows: z.array(listBlockRowSchema).max(MAX_LIST_ROWS),
  /** How many rows matched, when that is more than were sent. */
  totalRows: z.number().int().nonnegative().optional(),
});

const blockEnvelope = {
  id: z.string().min(1),
  source: z.object({ toolCallId: z.string().min(1) }).optional(),
  fallback: z.string().min(1),
};

export const listBlockSchema = z.object({
  ...blockEnvelope,
  type: z.literal('list'),
  version: z.literal(1),
  data: listBlockDataSchema,
});

export const blockSchema = z.discriminatedUnion('type', [listBlockSchema]);

export type BlockValue = z.infer<typeof blockValueSchema>;
export type ListBlockRow = z.infer<typeof listBlockRowSchema>;
export type ListBlock = z.infer<typeof listBlockSchema>;
export type Block = z.infer<typeof blockSchema>;
/** A block before it is tied to the tool call that produced it. */
export type BlockDraft = Block extends infer B
  ? B extends Block
    ? Omit<B, 'id' | 'source'>
    : never
  : never;

export type ParsedBlock =
  | { status: 'ready'; block: Block }
  | { status: 'fallback'; fallback: string }
  | { status: 'invalid' };

const fallbackOnlySchema = z.object({ fallback: blockEnvelope.fallback });

/** Never throws: a block is data from the server, and a bad one must not take down the screen. */
export function parseBlock(input: unknown): ParsedBlock {
  const block = blockSchema.safeParse(input);
  if (block.success) {
    return { status: 'ready', block: block.data };
  }
  const fallback = fallbackOnlySchema.safeParse(input);
  return fallback.success
    ? { status: 'fallback', fallback: fallback.data.fallback }
    : { status: 'invalid' };
}
