import { Hono } from 'hono';

import {
  deleteChatMessage,
  editChatMessage,
  listChatMessages,
  searchChatMessages,
} from '../../application/chats.service';
import {
  ChatSpeechMessageNotFoundError,
  ChatSpeechUnavailableError,
  streamMessageSpeech,
} from '../../chat/chat-speech.service';
import {
  ChatsEditMessageSchema,
  ChatsMessagesQuerySchema,
  ChatsSearchMessagesQuerySchema,
} from '../../schemas/chats.schema';
import { NotFoundError, UnavailableError } from '../errors';
import type { AppContext } from '../middleware/auth';
import { rateLimitMiddleware } from '../middleware/rate-limit';
import { zValidator } from '../validator';
import { getChatId, getMessageId } from './chats.route-helpers';

export const chatMessageRoutes = new Hono<AppContext>()
  .get('/messages', zValidator('query', ChatsMessagesQuerySchema), async (c) => {
    return c.json(
      await listChatMessages(c.get('auth')!.userId, getChatId(c), c.req.valid('query')),
    );
  })
  .get('/messages/search', zValidator('query', ChatsSearchMessagesQuerySchema), async (c) => {
    const { query, limit } = c.req.valid('query');
    return c.json(await searchChatMessages(c.get('auth')!.userId, getChatId(c), query, limit));
  })
  .patch('/messages/:messageId', zValidator('json', ChatsEditMessageSchema), async (c) => {
    return c.json(
      await editChatMessage(
        c.get('auth')!.userId,
        getChatId(c),
        getMessageId(c),
        c.req.valid('json').content,
      ),
    );
  })
  .delete('/messages/:messageId', async (c) => {
    return c.json(await deleteChatMessage(c.get('auth')!.userId, getChatId(c), getMessageId(c)));
  })
  .use(
    '/messages/:messageId/speech',
    rateLimitMiddleware({ bucket: 'chat-speech', windowSec: 60, max: 20 }),
  )
  .get('/messages/:messageId/speech', async (c) => {
    const userId = c.get('auth')!.userId;
    const chatId = getChatId(c);
    const messageId = getMessageId(c);

    let result;
    try {
      result = await streamMessageSpeech({
        chatId,
        messageId,
        ownerUserId: userId,
      });
    } catch (error) {
      if (error instanceof ChatSpeechMessageNotFoundError) {
        throw new NotFoundError(error.message);
      }
      if (error instanceof ChatSpeechUnavailableError) {
        throw new UnavailableError(error.message);
      }
      throw error;
    }

    return new Response(result.stream, {
      headers: {
        'Cache-Control': 'no-store',
        'Content-Type': result.mimeType,
        'X-Content-Type-Options': 'nosniff',
        'Server-Timing': `speech-provider;dur=${result.providerReadyDurationMs}`,
      },
    });
  });
