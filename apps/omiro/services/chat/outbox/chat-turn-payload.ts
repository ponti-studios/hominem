import { z } from 'zod';

export const chatTurnTargetSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('chat'), chatId: z.string().min(1) }),
  z.object({ kind: z.literal('new-chat') }),
]);
