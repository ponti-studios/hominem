import { z } from 'zod';

export const listUserSchema = z.object({
  id: z.string(),
  email: z.string().nullable(),
  name: z.string().nullable(),
  image: z.string().nullable().optional(),
});

export const listPlaceSchema = z.object({
  id: z.string(),
  placeId: z.string(),
  description: z.string().nullable(),
  itemAddedAt: z.string(),
  googleMapsId: z.string().nullable(),
  name: z.string(),
  imageUrl: z.string().nullable(),
  photos: z.array(z.string()).nullable(),
  types: z.array(z.string()).nullable(),
  type: z.literal('PLACE'),
  latitude: z.number().nullable(),
  longitude: z.number().nullable(),
  rating: z.number().nullable(),
  address: z.string().nullable(),
  addedBy: listUserSchema,
});

export const placeListSchema = z.object({
  id: z.string(),
  name: z.string(),
  description: z.string().nullable(),
  ownerId: z.string(),
  isPublic: z.boolean(),
  createdAt: z.string(),
  updatedAt: z.string(),
  createdBy: listUserSchema.nullable(),
  isOwnList: z.boolean().optional(),
  hasAccess: z.boolean().optional(),
  places: z.array(listPlaceSchema),
  users: z.array(listUserSchema).default([]),
});

export const placeListCreateSchema = z.object({
  name: z.string().trim().min(1).max(200),
  description: z.string().trim().max(2000).optional(),
  isPublic: z.boolean().optional(),
});

export const placeListUpdateSchema = z
  .object({
    name: z.string().trim().min(1).max(200).optional(),
    description: z.string().trim().max(2000).nullable().optional(),
    isPublic: z.boolean().optional(),
  })
  .refine((value) => Object.values(value).some((item) => item !== undefined), {
    message: 'At least one field must be provided',
  });

export const placeListIdParamSchema = z.object({ id: z.string().uuid() });

export const placeListContainingQuerySchema = z
  .object({
    placeId: z.string().uuid().optional(),
    googleMapsId: z.string().min(1).optional(),
    limit: z.coerce.number().int().min(1).max(100).default(100),
  })
  .refine((value) => Boolean(value.placeId || value.googleMapsId), {
    message: 'placeId or googleMapsId is required',
  });

export const placeListContainingOutputSchema = z.array(
  z.object({
    id: z.string(),
    name: z.string(),
    isOwner: z.boolean(),
    itemCount: z.number().int(),
    imageUrl: z.string().nullable(),
  }),
);

export const removeCollaboratorParamSchema = z.object({
  id: z.string().uuid(),
  userId: z.string().min(1),
});

// ── Invites ─────────────────────────────────────────────────────────

export const inviteSchema = z.object({
  id: z.string(),
  listId: z.string(),
  invitingUserId: z.string(),
  invitedUserId: z.string().nullable(),
  invitedUserEmail: z.string().nullable(),
  token: z.string(),
  status: z.string(),
  createdAt: z.string(),
  updatedAt: z.string(),
  list: z
    .object({
      id: z.string(),
      name: z.string(),
      ownerId: z.string().optional(),
    })
    .optional(),
  invitingUser: z
    .object({
      id: z.string(),
      email: z.string().nullable(),
      name: z.string().nullable().optional(),
    })
    .optional(),
  belongsToAnotherUser: z.boolean().optional(),
});

export const invitesGetReceivedQuerySchema = z.object({
  token: z.string().min(1).optional(),
});

export const invitesCreateSchema = z.object({
  invitedUserEmail: z.string().trim().toLowerCase().pipe(z.email()),
});

export const inviteAcceptSchema = z.object({
  listId: z.string().uuid(),
  token: z.string().min(1),
});

export const inviteDeleteParamSchema = z.object({
  id: z.string().uuid(),
  inviteId: z.string().uuid(),
});

export const invitePreviewQuerySchema = z.object({
  token: z.string().min(1),
});

export const invitePreviewSchema = z
  .object({
    listId: z.string(),
    listName: z.string(),
    coverPhoto: z.string().nullable(),
    firstItemName: z.string().nullable(),
    invitedUserEmail: z.string().nullable(),
  })
  .nullable();
