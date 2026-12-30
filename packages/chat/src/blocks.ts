import { z } from 'zod';

// Blocks are the UI a reply can carry: the server sends typed data and the app decides how it
// looks. A block names a type and a version from a fixed catalog; anything a client can't draw
// shows its `fallback` text, so an older app still reads sensibly. Envelopes and data ignore
// unknown keys, so a newer server can add an optional field without breaking older apps.

export const MAX_LIST_ROWS = 50;
export const MAX_CHART_POINTS = 12;
export const MAX_STATS_FACTS = 4;
export const MAX_TIMELINE_ITEMS = 12;
export const MAX_CAPTURE_TASKS = 20;
export const MAX_CAPTURE_NOTES = 20;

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
  /** Optional heading the row sits under; consecutive rows sharing one are grouped. */
  group: z.string().min(1).optional(),
  title: z.string().min(1),
  subtitle: z.string().min(1).optional(),
  /** A calendar day, `YYYY-MM-DD`. */
  date: z.iso.date().optional(),
  value: blockValueSchema.optional(),
  /** Optional internal app path; rows with an href render as links. */
  href: z
    .string()
    .max(500)
    .regex(/^\/(?!\/)/, 'Expected an app path')
    .optional(),
});

export const listBlockDataSchema = z.object({
  /** What the card shows, when rows and title can't say: a later card of the same thing wins. */
  resource: z.string().min(1).optional(),
  title: z.string().min(1),
  subtitle: z.string().min(1).optional(),
  total: blockValueSchema.optional(),
  rows: z.array(listBlockRowSchema).max(MAX_LIST_ROWS),
  /** How many rows matched, when that is more than were sent. */
  totalRows: z.number().int().nonnegative().optional(),
});

/** What every number in a chart measures, so one chart never mixes currencies or units. */
export const chartUnitSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('money'), currency: z.string().regex(/^[A-Z]{3}$/) }),
  z.object({ kind: z.literal('number'), suffix: z.string().min(1).optional() }),
]);

export const chartPointSchema = z.object({ x: z.string().min(1), y: z.number().nonnegative() });

// A new mark or a second series is a shape an older app can't draw, so it fails to parse there and
// shows the fallback.
export const chartBlockDataSchema = z.object({
  title: z.string().min(1),
  subtitle: z.string().min(1).optional(),
  total: blockValueSchema.optional(),
  mark: z.literal('bar'),
  unit: chartUnitSchema,
  series: z.tuple([
    z.object({
      name: z.string().min(1),
      points: z.array(chartPointSchema).min(1).max(MAX_CHART_POINTS),
    }),
  ]),
});

/** A few headline figures, each a label and its value. */
export const statsBlockDataSchema = z.object({
  title: z.string().min(1),
  subtitle: z.string().min(1).optional(),
  facts: z
    .array(z.object({ label: z.string().min(1), value: blockValueSchema }))
    .min(1)
    .max(MAX_STATS_FACTS),
});

/** Things in order. With a `time` they read as a timeline, without one as numbered steps. */
export const timelineBlockDataSchema = z.object({
  title: z.string().min(1),
  subtitle: z.string().min(1).optional(),
  items: z
    .array(
      z.object({
        time: z.string().min(1).optional(),
        title: z.string().min(1),
        detail: z.string().min(1).optional(),
      }),
    )
    .min(1)
    .max(MAX_TIMELINE_ITEMS),
  /** How many items matched, when that is more than were sent. */
  totalItems: z.number().int().nonnegative().optional(),
});

/** A task or note from a brain dump proposal, awaiting the user's review and save. */
export const captureTaskSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  description: z.string().min(1).optional(),
  priority: z.enum(['low', 'medium', 'high']).optional(),
  dueAt: z.string().min(1).optional(),
});

export const captureNoteSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1).optional(),
  content: z.string().min(1),
});

export const captureBlockDataSchema = z.object({
  captureId: z.string().min(1),
  title: z.string().min(1),
  question: z.string().min(1).optional(),
  tasks: z.array(captureTaskSchema).max(MAX_CAPTURE_TASKS),
  notes: z.array(captureNoteSchema).max(MAX_CAPTURE_NOTES),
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

export const chartBlockSchema = z.object({
  ...blockEnvelope,
  type: z.literal('chart'),
  version: z.literal(1),
  data: chartBlockDataSchema,
});

export const statsBlockSchema = z.object({
  ...blockEnvelope,
  type: z.literal('stats'),
  version: z.literal(1),
  data: statsBlockDataSchema,
});

export const timelineBlockSchema = z.object({
  ...blockEnvelope,
  type: z.literal('timeline'),
  version: z.literal(1),
  data: timelineBlockDataSchema,
});

export const captureBlockSchema = z.object({
  ...blockEnvelope,
  type: z.literal('capture'),
  version: z.literal(1),
  data: captureBlockDataSchema,
});

export const blockSchema = z.discriminatedUnion('type', [
  listBlockSchema,
  chartBlockSchema,
  statsBlockSchema,
  timelineBlockSchema,
  captureBlockSchema,
]);

export type BlockValue = z.infer<typeof blockValueSchema>;
export type ListBlockRow = z.infer<typeof listBlockRowSchema>;
export type ListBlock = z.infer<typeof listBlockSchema>;
export type ChartUnit = z.infer<typeof chartUnitSchema>;
export type ChartBlock = z.infer<typeof chartBlockSchema>;
export type StatsBlock = z.infer<typeof statsBlockSchema>;
export type TimelineBlock = z.infer<typeof timelineBlockSchema>;
export type CaptureBlock = z.infer<typeof captureBlockSchema>;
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
