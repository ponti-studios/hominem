import type {
  MyVisitsOutput,
  PlaceDetailOutput,
  PlacesListOutput,
  PlaceVisitsOutput,
} from '@hominem/rpc/types';
import { z } from 'zod';

const nullableText = z.string().nullable();
const nullableNumber = z.number().nullable();
const strings = z.array(z.string()).nullable();

export const placeSchema = z.object({
  id: z.string(),
  userId: z.string(),
  name: z.string(),
  description: nullableText,
  address: nullableText,
  latitude: nullableNumber,
  longitude: nullableNumber,
  imageUrl: nullableText,
  googleMapsId: z.string(),
  rating: nullableNumber,
  priceLevel: nullableNumber,
  photos: strings,
  types: strings,
  websiteUri: nullableText,
  phoneNumber: nullableText,
  businessStatus: nullableText,
  openingHours: nullableText,
  createdAt: z.string(),
  updatedAt: z.string(),
}) satisfies z.ZodType<PlaceDetailOutput>;

export const placesSchema = z.array(placeSchema) satisfies z.ZodType<PlacesListOutput>;

const userSchema = z.object({
  id: z.string(),
  email: nullableText,
  name: z.string(),
  image: nullableText,
});

const listSchema = z.object({
  id: z.string(),
  name: z.string(),
  description: nullableText,
  ownerId: z.string(),
  isPublic: z.boolean(),
  createdAt: z.string(),
  updatedAt: z.string(),
  createdBy: userSchema.nullable(),
  isOwnList: z.boolean(),
  hasAccess: z.boolean(),
  places: z.array(
    z.object({
      id: z.string(),
      placeId: z.string(),
      description: nullableText,
      itemAddedAt: z.string(),
      googleMapsId: nullableText,
      name: z.string(),
      imageUrl: nullableText,
      photos: strings,
      types: strings,
      type: z.literal('PLACE'),
      latitude: nullableNumber,
      longitude: nullableNumber,
      rating: nullableNumber,
      address: nullableText,
      addedBy: userSchema,
    }),
  ),
  users: z.array(userSchema),
});

export const placeListsSchema = z.array(listSchema);

// The API types a collaborator's email as text, but it is null for someone outside a public list,
// so lists are typed from what is actually checked.
export type PlaceLists = z.infer<typeof placeListsSchema>;
export type PlaceListItem = PlaceLists[number]['places'][number];

const visitSchema = z.object({
  id: z.string(),
  placeId: z.string(),
  title: nullableText,
  description: nullableText,
  date: z.string(),
  visitNotes: nullableText,
  visitRating: nullableNumber,
  visitReview: nullableText,
  tags: z.array(z.string()),
  people: z.array(z.string()),
  createdAt: z.string(),
  updatedAt: z.string(),
});

export const placeVisitsSchema = z.array(visitSchema) satisfies z.ZodType<PlaceVisitsOutput>;

export const visitHistorySchema = z.array(
  visitSchema.extend({
    place: z
      .object({
        id: z.string(),
        name: z.string(),
        address: nullableText,
        latitude: nullableNumber,
        longitude: nullableNumber,
        imageUrl: nullableText,
      })
      .optional(),
  }),
) satisfies z.ZodType<MyVisitsOutput>;

export const placeInviteSchema = z.object({
  id: z.string(),
  listId: z.string(),
  invitedUserEmail: nullableText,
  token: z.string(),
  status: z.string(),
  list: z.object({ name: z.string() }).optional(),
  invitingUser: z.object({ email: nullableText, name: nullableText.optional() }).optional(),
});

export const placeInvitesSchema = z.array(placeInviteSchema);

export type PlaceInvite = z.infer<typeof placeInviteSchema>;
