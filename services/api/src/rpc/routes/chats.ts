import { Hono } from 'hono';

import { createChat, listChats } from '../../application/chats.service';
import { ChatsCreateSchema, ChatsListQuerySchema } from '../../schemas/chats.schema';
import type { AppContext } from '../middleware/auth';
import { authMiddleware } from '../middleware/auth';
import { rateLimitMiddleware } from '../middleware/rate-limit';
import { zValidator } from '../validator';
import { chatResourceRoutes } from './chats.$chatId';
import { chatGenerationRoutes, chatStartGenerationRoute } from './chats.$chatId.generation';
import { chatMessageRoutes } from './chats.$chatId.message';
import { chatSourceRoutes } from './chats.$chatId.source';
import { chatUsageRoutes } from './chats.$chatId.usage';

const chatCollectionRoutes = new Hono<AppContext>()
  .get('/', zValidator('query', ChatsListQuerySchema), async (c) => {
    return c.json(await listChats(c.get('auth')!.userId, c.req.valid('query')));
  })
  .post('/', zValidator('json', ChatsCreateSchema), async (c) => {
    return c.json(await createChat(c.get('auth')!.userId, c.req.valid('json')), 201);
  });

const chatByIdRoutes = new Hono<AppContext>()
  .use('/stream', rateLimitMiddleware({ bucket: 'chat-stream', windowSec: 60, max: 30 }))
  .route('/', chatResourceRoutes)
  .route('/', chatMessageRoutes)
  .route('/', chatSourceRoutes)
  .route('/', chatUsageRoutes)
  .route('/', chatGenerationRoutes);

export const chatsRoutes = new Hono<AppContext>()
  .use('*', authMiddleware)
  .route('/', chatCollectionRoutes)
  .route('/start-stream', chatStartGenerationRoute)
  .route('/:id', chatByIdRoutes);
