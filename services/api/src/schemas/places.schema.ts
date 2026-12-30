import { z } from 'zod';

function isIsoDate(value: string): boolean {
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(parsed.valueOf()) && parsed.toISOString().slice(0, 10) === value;
}

const isoDateSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Expected an ISO date (YYYY-MM-DD).')
  .refine(isIsoDate, 'Invalid ISO date.');

const limitSchema = z.number().int().min(1).max(50);

const nullableString = z.string().trim().nullable().optional();

// ── place_visit_history (travel / MCP) ──────────────────────────────

const placeVisitSchema = z.object({
  id: z.string(),
  placeName: z.string().nullable(),
  address: z.string().nullable(),
  visitedAt: z.string().nullable(),
  purpose: z.string().nullable(),
  notes: z.string().nullable(),
});

export const placeVisitHistoryInputSchema = z
  .object({
    from: isoDateSchema.optional(),
    to: isoDateSchema.optional(),
    limit: limitSchema.default(20),
  })
  .superRefine((value, context) => {
    if (value.from && value.to && value.from > value.to) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'from must be on or before to.',
        path: ['to'],
      });
    }
  });

export const placeVisitHistoryOutputSchema = z.object({
  visits: z.array(placeVisitSchema),
  count: z.number().int().min(0),
});

// ── Saved places ────────────────────────────────────────────────────

export const placeSchema = z.object({
  id: z.string(),
  userId: z.string(),
  name: z.string(),
  description: z.string().nullable(),
  address: z.string().nullable(),
  latitude: z.number().nullable(),
  longitude: z.number().nullable(),
  imageUrl: z.string().nullable(),
  googleMapsId: z.string(),
  rating: z.number().nullable(),
  priceLevel: z.number().nullable(),
  photos: z.array(z.string()).nullable(),
  types: z.array(z.string()).nullable(),
  websiteUri: z.string().nullable(),
  phoneNumber: z.string().nullable(),
  businessStatus: z.string().nullable(),
  openingHours: z.string().nullable(),
  createdAt: z.string(),
  updatedAt: z.string(),
});

const placeFieldsSchema = z.object({
  name: z.string().trim().min(1).max(300),
  description: nullableString,
  address: nullableString,
  latitude: z.number().min(-90).max(90).nullable().optional(),
  longitude: z.number().min(-180).max(180).nullable().optional(),
  imageUrl: nullableString,
  rating: z.number().min(0).max(5).nullable().optional(),
  priceLevel: z.number().int().min(0).max(4).nullable().optional(),
  photos: z.array(z.string().max(2048)).max(20).nullable().optional(),
  types: z.array(z.string().max(100)).max(50).nullable().optional(),
  websiteUri: nullableString,
  phoneNumber: nullableString,
  businessStatus: nullableString,
  openingHours: nullableString,
});

export const placeCreateSchema = placeFieldsSchema.extend({
  googleMapsId: z.string().trim().min(1).max(300),
  listIds: z.array(z.string().uuid()).max(50).optional(),
});

export const placeUpdateSchema = placeFieldsSchema
  .partial()
  .refine((value) => Object.values(value).some((item) => item !== undefined), {
    message: 'At least one field must be provided',
  });

export const placeIdParamSchema = z.object({ id: z.string().uuid() });
export const placeGoogleIdParamSchema = z.object({ googleMapsId: z.string().min(1) });

export const placeAddToListsSchema = z.object({
  listIds: z.array(z.string().uuid()).min(1).max(50),
});

export const placeAddToListsOutputSchema = z.object({
  success: z.boolean(),
  addedToLists: z.number().int().min(0),
});

export const placeRemoveFromListParamSchema = z.object({
  id: z.string().uuid(),
  listId: z.string().uuid(),
});

// ── Visits ──────────────────────────────────────────────────────────

const visitFieldsSchema = z.object({
  title: z.string().trim().min(1).max(200),
  description: nullableString,
  date: z.string().min(1),
  visitNotes: nullableString,
  visitRating: z.number().int().min(1).max(5).nullable().optional(),
  visitReview: nullableString,
  tags: z.array(z.string().trim().min(1).max(50)).max(20).optional(),
  people: z.array(z.string().trim().min(1).max(100)).max(50).optional(),
});

export const placeLogVisitSchema = visitFieldsSchema;
export const placeUpdateVisitSchema = visitFieldsSchema
  .partial()
  .refine((value) => Object.values(value).some((item) => item !== undefined), {
    message: 'At least one field must be provided',
  });

const visitPlaceSchema = z.object({
  id: z.string(),
  name: z.string(),
  address: z.string().nullable(),
  latitude: z.number().nullable(),
  longitude: z.number().nullable(),
  imageUrl: z.string().nullable(),
});

export const placeVisitOutputSchema = z.object({
  id: z.string(),
  placeId: z.string(),
  title: z.string().nullable(),
  description: z.string().nullable(),
  date: z.string(),
  visitNotes: z.string().nullable(),
  visitRating: z.number().nullable(),
  visitReview: z.string().nullable(),
  tags: z.array(z.string()),
  people: z.array(z.string()),
  createdAt: z.string(),
  updatedAt: z.string(),
  place: visitPlaceSchema.optional(),
});

export const placeVisitParamSchema = z.object({ id: z.string().uuid() });
export const visitParamSchema = z.object({ visitId: z.string().uuid() });

export const placeMyVisitsQuerySchema = z.object({
  placeId: z.string().uuid().optional().describe('Only return visits at this saved place UUID.'),
  placeName: z
    .string()
    .trim()
    .min(1)
    .max(200)
    .optional()
    .describe('Exact saved place name, case-insensitive, to filter visits.'),
  title: z
    .string()
    .trim()
    .min(1)
    .max(200)
    .optional()
    .describe('Case-insensitive text to match within the visit title.'),
  limit: z.coerce
    .number()
    .int()
    .min(1)
    .max(100)
    .default(50)
    .describe('Maximum visits to return. Use a small limit when locating one visit.'),
});

export const placeVisitStatsSchema = z.object({
  totalVisits: z.number().int().min(0),
  averageRating: z.number().nullable(),
  lastVisit: z.string().nullable(),
  firstVisit: z.string().nullable(),
  tags: z.array(z.object({ tag: z.string(), count: z.number().int() })),
  people: z.array(z.object({ person: z.string(), count: z.number().int() })),
});
