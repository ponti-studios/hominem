import { Hono } from 'hono';

import { addChatSource, listChatSources, removeChatSource } from '../../application/chats.service';
import { ChatsAddSourceSchema } from '../../schemas/chats.schema';
import type { AppContext } from '../middleware/auth';
import { zValidator } from '../validator';
import { getChatId } from './chats.route-helpers';

export const chatSourceRoutes = new Hono<AppContext>()
  .get('/sources', async (c) => {
    return c.json(await listChatSources(c.get('auth')!.userId, getChatId(c)));
  })
  .post('/sources', zValidator('json', ChatsAddSourceSchema), async (c) => {
    const source = await addChatSource(
      c.get('auth')!.userId,
      getChatId(c),
      c.req.valid('json').noteId,
    );
    return c.json(source, 201);
  })
  .delete('/sources/:noteId', async (c) => {
    const removed = await removeChatSource(
      c.get('auth')!.userId,
      getChatId(c),
      c.req.param('noteId'),
    );
    return c.json({ removed });
  });
