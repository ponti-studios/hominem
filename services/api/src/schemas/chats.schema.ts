import { isReplyModelId } from '@hominem/ai/reply-models';
import {
  DEFAULT_REPLY_LENGTH,
  normalizeReplyLength,
  REPLY_LENGTH_IDS,
} from '@hominem/ai/reply-profile';
import { MAX_LOCATION_LENGTH } from '@hominem/chat';
import { speechHeardReportSchema } from '@hominem/chat/schemas';
import { z } from 'zod';

// Current ids, plus the legacy short/medium/long that older apps still send. Always resolves to a
// current id, so nothing downstream sees the legacy names.
const replyLengthSchema = z
  .enum([...REPLY_LENGTH_IDS, 'short', 'medium', 'long'])
  .transform((value) => normalizeReplyLength(value) ?? DEFAULT_REPLY_LENGTH);

export const ChatsSendSchema = z
  .object({
    generationId: z.uuid(),
    message: z.string(),
    fileIds: z.array(z.uuid()).max(5).optional(),
    responseModality: z.enum(['text', 'audio']).optional(),
    responseLength: replyLengthSchema.optional(),
    replyStyle: z.enum(['partner', 'friend', 'straight']).optional(),
    replyModel: z.string().refine(isReplyModelId, 'Unknown reply model').optional(),
    canShareLocation: z.boolean().optional(),
  })
  .superRefine((value, ctx) => {
    if (value.message.trim().length === 0 && (!value.fileIds || value.fileIds.length === 0)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'message or fileIds is required',
        path: ['message'],
      });
    }
  });

export const ChatsCreateSchema = z.object({
  title: z.string().trim().min(1).max(120),
});

export const ChatsListQuerySchema = z.object({
  cursor: z.string().min(1).max(512).optional(),
  includeArchived: z.enum(['true', 'false']).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
});

export const ChatsStartStreamSchema = ChatsCreateSchema.extend({
  generationId: z.uuid(),
  message: z.string(),
  fileIds: z.array(z.uuid()).max(5).optional(),
  responseModality: z.enum(['text', 'audio']).optional(),
  responseLength: replyLengthSchema.optional(),
  replyStyle: z.enum(['partner', 'friend', 'straight']).optional(),
  replyModel: z.string().refine(isReplyModelId, 'Unknown reply model').optional(),
  canShareLocation: z.boolean().optional(),
}).superRefine((value, ctx) => {
  if (value.message.trim().length === 0 && (!value.fileIds || value.fileIds.length === 0)) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: 'message or fileIds is required',
      path: ['message'],
    });
  }
});

export const ChatsUpdateSchema = z.object({
  title: z.string().trim().min(1).max(120),
});

export const ChatsEditMessageSchema = z.object({
  content: z.string().trim().min(1).max(20_000),
});

export const ChatsRegenerateMessageSchema = z.object({
  generationId: z.uuid(),
  responseLength: replyLengthSchema.optional(),
  replyStyle: z.enum(['partner', 'friend', 'straight']).optional(),
  replyModel: z.string().refine(isReplyModelId, 'Unknown reply model').optional(),
  canShareLocation: z.boolean().optional(),
});

export const ChatsRetryGenerationSchema = z.object({
  generationId: z.uuid(),
  responseLength: replyLengthSchema.optional(),
  replyStyle: z.enum(['partner', 'friend', 'straight']).optional(),
  replyModel: z.string().refine(isReplyModelId, 'Unknown reply model').optional(),
  canShareLocation: z.boolean().optional(),
});

export const ChatsSpeechHeardSchema = speechHeardReportSchema;

export const ChatsToolCallRespondSchema = z.strictObject({
  approved: z.boolean(),
  location: z.string().trim().min(1).max(MAX_LOCATION_LENGTH).optional(),
  responseLength: replyLengthSchema.optional(),
  replyStyle: z.enum(['partner', 'friend', 'straight']).optional(),
  replyModel: z.string().refine(isReplyModelId, 'Unknown reply model').optional(),
  canShareLocation: z.boolean().optional(),
});

export const ChatsMessagesQuerySchema = z.object({
  limit: z.string().optional(),
  offset: z.string().optional(),
});

export const ChatsSearchMessagesQuerySchema = z.object({
  query: z.string().trim().min(1).max(200),
  limit: z.coerce.number().int().min(1).max(100).default(50),
});

export const ChatsAddSourceSchema = z.object({
  noteId: z.uuid(),
});

const ChatUsageModelBreakdownSchema = z.object({
  model: z.string().nullable(),
  requestCount: z.number().int().nonnegative(),
  promptTokens: z.number().int().nonnegative(),
  outputTokens: z.number().int().nonnegative(),
  totalTokens: z.number().int().nonnegative(),
  totalCostUsd: z.number().nonnegative(),
});

export const ChatUsageBreakdownSchema = z.object({
  chatId: z.uuid(),
  requestCount: z.number().int().nonnegative(),
  succeededCount: z.number().int().nonnegative(),
  failedCount: z.number().int().nonnegative(),
  usageAvailableCount: z.number().int().nonnegative(),
  promptTokens: z.number().int().nonnegative(),
  outputTokens: z.number().int().nonnegative(),
  totalTokens: z.number().int().nonnegative(),
  totalCostUsd: z.number().nonnegative(),
  lastUsedAt: z.string().nullable(),
  byModel: z.array(ChatUsageModelBreakdownSchema),
});
