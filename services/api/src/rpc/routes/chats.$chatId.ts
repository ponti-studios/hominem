import { Hono } from 'hono';

import { archiveChat, getChat, updateChatTitle } from '../../application/chats.service';
import { ChatsUpdateSchema } from '../../schemas/chats.schema';
import type { AppContext } from '../middleware/auth';
import { zValidator } from '../validator';
import { getChatId } from './chats.route-helpers';

export const chatResourceRoutes = new Hono<AppContext>()
  .get('/', async (c) => {
    return c.json(await getChat(c.get('auth')!.userId, getChatId(c)));
  })
  .patch('/', zValidator('json', ChatsUpdateSchema), async (c) => {
    await updateChatTitle(c.get('auth')!.userId, getChatId(c), c.req.valid('json'));
    return c.json({ success: true });
  })
  .post('/archive', async (c) => {
    return c.json(await archiveChat(c.get('auth')!.userId, getChatId(c)));
  });
