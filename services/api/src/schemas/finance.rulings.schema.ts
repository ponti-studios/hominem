import { z } from 'zod';

const ruleText = z.string().trim().min(1).max(300);

export const rulingRulebookSchema = z
  .object({
    categories: z.array(ruleText).min(1).max(200),
    tags: z.array(ruleText).max(500),
    merchantRules: z
      .array(
        z.object({
          merchant: ruleText,
          category: ruleText,
          tags: z.array(ruleText).max(100),
        }),
      )
      .max(5000),
    categoryRules: z.array(z.object({ pattern: ruleText, category: ruleText })).max(5000),
    tagRules: z.array(z.object({ pattern: ruleText, tags: z.array(ruleText).max(100) })).max(5000),
    coffeePatterns: z.array(ruleText).max(1000),
  })
  .strict();

export const rulingRulebookImportInputSchema = z
  .object({
    fingerprint: z.string().trim().min(1).max(128),
    rulebook: rulingRulebookSchema,
  })
  .strict();
