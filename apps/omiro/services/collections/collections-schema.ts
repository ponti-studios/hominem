import type {
  CollectionItem,
  CollectionMember,
  CollectionSummary,
  NoteSearchResult,
  PendingCollectionInvite,
} from '@hominem/rpc/types';
import { z } from 'zod';

const nullableText = z.string().nullable();
const roleSchema = z.enum(['owner', 'editor', 'viewer']);

const summarySchema = z.object({
  id: z.string(),
  name: z.string(),
  description: nullableText,
  visibility: z.enum(['private', 'shared']),
  shared: z.boolean(),
  itemCount: z.number(),
  createdAt: z.string(),
  updatedAt: z.string(),
}) satisfies z.ZodType<CollectionSummary>;

export const collectionPageSchema = z.object({
  collections: z.array(summarySchema),
  nextCursor: nullableText,
});

export const savedCollectionSchema = z.object({ collection: summarySchema });

const itemSchema = z.object({
  id: z.string(),
  entityType: z.enum([
    'people',
    'places',
    'possessions',
    'notes',
    'travel_journeys',
    'travel_journey_segments',
    'travel_transport',
    'travel_stays',
    'travel_airports',
    'travel_ideas',
    'residence',
  ]),
  entityId: z.string(),
  entityName: nullableText,
  note: nullableText,
  sortOrder: z.number().nullable(),
  addedAt: z.string(),
}) satisfies z.ZodType<CollectionItem>;

const unknownItemSchema = z
  .object({ entityType: z.string() })
  .refine(({ entityType }) => !itemSchema.shape.entityType.safeParse(entityType).success)
  .transform(() => null);

const memberSchema = z.object({
  id: z.string(),
  userId: nullableText,
  userEmail: nullableText,
  invitedEmail: nullableText,
  role: roleSchema,
  invitedAt: z.string(),
  acceptedAt: nullableText,
}) satisfies z.ZodType<CollectionMember>;

export const collectionDetailSchema = z.object({
  collection: summarySchema.nullable(),
  // Collections take more kinds of things over time. One this version does not know is left out
  // rather than keeping the whole collection from opening.
  items: z
    .array(z.union([itemSchema, unknownItemSchema]))
    .transform((items) => items.filter((item) => item !== null)),
  members: z.array(memberSchema),
  viewerRole: roleSchema.nullable(),
});

export type CollectionDetail = z.infer<typeof collectionDetailSchema>;

export const collectionMembershipSchema = z.object({
  membership: z.array(
    z.object({ collectionId: z.string(), entityType: z.string(), entityId: z.string() }),
  ),
});

export const collectionInvitesSchema = z.object({
  invites: z.array(
    z.object({ collection: summarySchema, role: roleSchema, invitedAt: z.string() }),
  ) satisfies z.ZodType<PendingCollectionInvite[]>,
});

export const noteSearchPageSchema = z.object({
  notes: z.array(
    z.object({ id: z.string(), title: nullableText, excerpt: nullableText }),
  ) satisfies z.ZodType<NoteSearchResult[]>,
  nextCursor: nullableText,
});
