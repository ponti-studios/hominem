import type {
  CareerApplicationDetailOutput,
  CareerApplicationFilesOutput,
  CareerApplicationNotesOutput,
  CareerApplicationUpdateOutput,
  CareerDocumentsOutput,
} from '@hominem/rpc/types';
import { z } from 'zod';

const nullableText = z.string().nullable();
const nullableNumber = z.number().nullable();

const statusSchema = z.enum([
  'WISHLIST',
  'APPLIED',
  'SCREENING',
  'OFFER',
  'ACCEPTED',
  'REJECTED',
  'WITHDRAWN',
]);

export type ApplicationStatus = z.infer<typeof statusSchema>;
export const APPLICATION_STATUSES = statusSchema.options;

const listItemSchema = z.object({
  id: z.string(),
  company: z.string(),
  title: z.string(),
  appliedAt: nullableText,
  status: statusSchema,
});

// Each row also carries its whole posting, which the list leaves out of memory.
export const applicationsPageSchema = z.object({
  applications: z.array(listItemSchema),
  next: nullableText,
});

export type ApplicationsPage = z.infer<typeof applicationsPageSchema>;
export type ApplicationListItem = ApplicationsPage['applications'][number];

/** What a write answers with: the fields the list and the detail both hold. */
export const savedApplicationSchema = listItemSchema.extend({
  location: nullableText,
  source: nullableText,
  currentStage: nullableText,
  jobPostingUrl: nullableText,
  postingText: nullableText,
  salaryMin: nullableNumber,
  salaryMax: nullableNumber,
  salaryCurrency: nullableText,
  salaryExpectation: nullableNumber,
  notes: nullableText,
}) satisfies z.ZodType<
  Omit<CareerApplicationUpdateOutput, 'externalId' | 'hasOffer' | 'postedAt' | 'stageCount'>
>;

const applicationSchema = savedApplicationSchema.extend({
  referredBy: nullableText,
  resumeUrl: nullableText,
  stages: z.array(
    z.object({
      id: z.string(),
      stage: z.string(),
      stageOrder: z.number(),
      enteredAt: nullableText,
      exitedAt: nullableText,
      notes: nullableText,
    }),
  ),
  offers: z.array(
    z.object({
      id: z.string(),
      baseSalary: nullableNumber,
      equity: nullableText,
      bonus: nullableNumber,
      signingBonus: nullableNumber,
      totalComp: nullableNumber,
      currency: nullableText,
      decision: z.enum(['PENDING', 'NEGOTIATING', 'ACCEPTED', 'DECLINED']),
    }),
  ),
}) satisfies z.ZodType<
  Pick<NonNullable<CareerApplicationDetailOutput['application']>, 'id' | 'resumeUrl' | 'referredBy'>
>;

export const applicationDetailSchema = z.object({ application: applicationSchema.nullable() });
export type Application = z.infer<typeof applicationSchema>;
export type ApplicationOffer = Application['offers'][number];

export const applicationNotesSchema = z.object({
  notes: z.array(z.object({ id: z.string(), content: z.string(), createdAt: z.string() })),
}) satisfies z.ZodType<CareerApplicationNotesOutput>;
export type ApplicationNote = z.infer<typeof applicationNotesSchema>['notes'][number];

export const applicationFilesSchema = z.object({
  files: z.array(
    z.object({
      id: z.string(),
      fileName: z.string(),
      fileUrl: z.string(),
      fileType: nullableText,
      createdAt: z.string(),
    }),
  ),
}) satisfies z.ZodType<CareerApplicationFilesOutput>;
export type ApplicationFile = z.infer<typeof applicationFilesSchema>['files'][number];

export const uploadedDocumentSchema = z.object({ document: z.object({ url: z.string() }) });

export const resumeDocumentsSchema = z.object({
  documents: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      displayName: z.string(),
      size: z.number(),
      lastModified: nullableText,
    }),
  ),
}) satisfies z.ZodType<CareerDocumentsOutput>;
export type ResumeDocument = z.infer<typeof resumeDocumentsSchema>['documents'][number];
