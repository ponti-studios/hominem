import { Hono } from 'hono';

import { getChatAIUsageBreakdown } from '../../application/ai-usage.service';
import { ChatUsageBreakdownSchema } from '../../schemas/chats.schema';
import type { AppContext } from '../middleware/auth';
import { getChatId } from './chats.route-helpers';

export const chatUsageRoutes = new Hono<AppContext>().get('/usage', async (c) => {
  const userId = c.get('auth')!.userId;
  const chatId = getChatId(c);
  return c.json(ChatUsageBreakdownSchema.parse(await getChatAIUsageBreakdown(userId, chatId)));
});
