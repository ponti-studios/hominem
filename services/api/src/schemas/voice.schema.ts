import { z } from 'zod';

const VoiceCleanupSourceSchema = z.enum(['apple-on-device']);

export const VoiceCleanupInputSchema = z.object({
  rawText: z.string().min(1).max(8000),
  locale: z.string().min(2).max(32).optional(),
  source: VoiceCleanupSourceSchema,
});

const Base64AudioSchema = z
  .string()
  .min(1)
  .max(12_000_000)
  .regex(/^[A-Za-z0-9+/]+={0,2}$/, 'Audio must be base64 encoded');

export const VoiceTranscribeInputSchema = z.object({
  audio: Base64AudioSchema,
  format: z.enum(['mp3', 'wav', 'flac', 'm4a', 'ogg', 'webm', 'aac']),
  language: z
    .string()
    .regex(/^[a-z]{2,3}(?:-[A-Za-z0-9]{2,8})?$/)
    .optional(),
});

export const VoiceTranscribeOutputSchema = z.object({
  text: z.string(),
});
export type VoiceTranscribeInput = z.infer<typeof VoiceTranscribeInputSchema>;
export type VoiceTranscribeOutput = z.infer<typeof VoiceTranscribeOutputSchema>;

export const VoiceCleanupOutputSchema = z.object({
  rawText: z.string(),
  cleanedText: z.string(),
  changed: z.boolean(),
  mode: z.literal('constrained'),
});
export type VoiceCleanupInput = z.infer<typeof VoiceCleanupInputSchema>;
export type VoiceCleanupOutput = z.infer<typeof VoiceCleanupOutputSchema>;
