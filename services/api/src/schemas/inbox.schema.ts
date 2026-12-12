import { z } from 'zod';

export const InboxQuerySchema = z.object({
  limit: z.string().optional(),
  cursor: z.string().optional(),
});

export const InboxPinInputSchema = z.object({
  kind: z.enum(['chat', 'note']),
  id: z.string().uuid(),
  pinned: z.boolean(),
});
