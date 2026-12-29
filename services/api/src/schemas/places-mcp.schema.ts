import { z } from 'zod';

import {
  inviteAcceptSchema,
  invitePreviewSchema,
  invitesCreateSchema,
  inviteSchema,
  placeListContainingOutputSchema as placeListContainingRowsSchema,
  placeListContainingQuerySchema,
  placeListCreateSchema,
  placeListSchema,
  placeListUpdateSchema,
  removeCollaboratorParamSchema,
} from './place-lists.schema';
import {
  placeLogVisitSchema,
  placeMyVisitsQuerySchema,
  placeVisitOutputSchema,
  placeVisitStatsSchema,
  placeUpdateVisitSchema,
  placeCreateSchema,
  placeIdParamSchema,
  placeSchema,
  placeUpdateSchema,
} from './places.schema';

const limitSchema = z.number().int().min(1).max(100).default(50);
const uuid = z.string().uuid();

export const placeListInputSchema = z.object({
  listId: uuid.optional().describe('Only return saved places on this list.'),
  limit: limitSchema,
});

export const placeListOutputSchema = z.object({
  places: z.array(placeSchema),
  count: z.number().int().min(0),
});

export const placeGetInputSchema = z
  .object({
    id: uuid.optional(),
    googleMapsId: z.string().trim().min(1).optional(),
  })
  .refine((value) => Boolean(value.id || value.googleMapsId), {
    message: 'Provide an id or googleMapsId',
  });

export const placeGetOutputSchema = z.object({
  place: placeSchema.nullable(),
});

export const placeCreateInputSchema = placeCreateSchema.extend({
  googleMapsId: z
    .string()
    .trim()
    .min(1)
    .max(300)
    .optional()
    .describe('Google Maps place id when known. Omit to save a manual place by name and address.'),
});
export const placeCreateOutputSchema = z.object({ place: placeSchema });

export const placeUpdateInputSchema = z.object({ id: uuid }).and(placeUpdateSchema);
export const placeUpdateOutputSchema = z.object({
  place: placeSchema.nullable(),
});

export const placeDeleteInputSchema = placeIdParamSchema;
export const placeDeleteOutputSchema = z.object({ removed: z.boolean() });

export const placeAddToListsInputSchema = z.object({
  placeId: uuid,
  listIds: z.array(uuid).min(1).max(50),
});
export const placeAddToListsOutputSchema = z.object({
  success: z.boolean(),
  addedToLists: z.number().int().min(0),
});

export const placeRemoveFromListInputSchema = z.object({
  placeId: uuid,
  listId: uuid,
});
export const placeRemoveFromListOutputSchema = z.object({ removed: z.boolean() });

export const placeVisitsInputSchema = z.object({
  placeId: uuid,
  limit: limitSchema,
});
export const placeVisitsOutputSchema = z.object({
  visits: z.array(placeVisitOutputSchema),
  count: z.number().int().min(0),
});

export const visitLogInputSchema = placeLogVisitSchema.extend({ placeId: uuid });
export const visitLogOutputSchema = z.object({
  visit: placeVisitOutputSchema.nullable(),
});

export const visitUpdateInputSchema = z.object({ visitId: uuid }).and(placeUpdateVisitSchema);
export const visitUpdateOutputSchema = z.object({
  visit: placeVisitOutputSchema.nullable(),
});

export const visitDeleteInputSchema = z.object({ visitId: uuid });
export const visitDeleteOutputSchema = z.object({ removed: z.boolean() });

export const myVisitsInputSchema = placeMyVisitsQuerySchema;
export const myVisitsOutputSchema = z.object({
  visits: z.array(placeVisitOutputSchema),
  count: z.number().int().min(0),
});

export const placeVisitStatsInputSchema = z.object({ placeId: uuid });
export const placeVisitStatsOutputSchema = placeVisitStatsSchema;

export const placeListsInputSchema = z.object({ limit: limitSchema });
export const placeListsOutputSchema = z.object({
  lists: z.array(placeListSchema),
  count: z.number().int().min(0),
});

export const placeListCreateInputSchema = placeListCreateSchema;
export const placeListCreateOutputSchema = z.object({ list: placeListSchema });

export const placeListGetInputSchema = z.object({ id: uuid });
export const placeListGetOutputSchema = z.object({ list: placeListSchema.nullable() });

export const placeListUpdateInputSchema = z.object({ id: uuid }).and(placeListUpdateSchema);
export const placeListUpdateOutputSchema = z.object({ list: placeListSchema.nullable() });

export const placeListDeleteInputSchema = z.object({ id: uuid });
export const placeListDeleteOutputSchema = z.object({ removed: z.boolean() });

export const placeListContainingInputSchema = placeListContainingQuerySchema;
export const placeListContainingOutputSchema = z.object({
  lists: placeListContainingRowsSchema,
});

export const placeListRemoveCollaboratorInputSchema = removeCollaboratorParamSchema;
export const placeListRemoveCollaboratorOutputSchema = z.object({ removed: z.boolean() });

export const invitesListInputSchema = z.object({ limit: limitSchema });
export const receivedInvitesInputSchema = z.object({
  token: z.string().min(1).optional(),
  limit: limitSchema,
});
export const invitesListOutputSchema = z.object({
  invites: z.array(inviteSchema),
  count: z.number().int().min(0),
});

export const placeListCreateInviteInputSchema = invitesCreateSchema.extend({ listId: uuid });
export const placeListCreateInviteOutputSchema = z.object({
  invite: inviteSchema.nullable(),
});

export const placeListInvitesInputSchema = z.object({ listId: uuid, limit: limitSchema });
export const placeListInvitesOutputSchema = z.object({
  invites: z.array(inviteSchema).nullable(),
});

export const placeListDeleteInviteInputSchema = z.object({ listId: uuid, inviteId: uuid });
export const placeListDeleteInviteOutputSchema = z.object({ removed: z.boolean() });

export const placeListAcceptInviteInputSchema = inviteAcceptSchema;
export const placeListAcceptInviteOutputSchema = z.object({
  invite: inviteSchema.nullable(),
});

export const placeListDeclineInviteInputSchema = inviteAcceptSchema;
export const placeListDeclineInviteOutputSchema = z.object({ declined: z.boolean() });

export const invitePreviewInputSchema = z.object({ token: z.string().min(1) });
export const invitePreviewOutputSchema = z.object({ preview: invitePreviewSchema });
