import { Hono } from 'hono';

import type { AppContext } from './middleware/auth';
import { apiErrorHandler } from './middleware/error';
import { validationErrorMiddleware } from './middleware/validation';
import { captureRoutes } from './routes/capture';
import { careerRoutes } from './routes/career';
import { chatsRoutes } from './routes/chats';
import { collectionsRoutes } from './routes/collections';
import { credentialsRoutes } from './routes/credentials';
import { enhanceRoutes } from './routes/enhance';
import { filesRoutes } from './routes/files';
import { financeRoutes } from './routes/finance';
import { healthRoutes } from './routes/health';
import { inboxRoutes } from './routes/inbox';
import { invitesRoutes } from './routes/invites';
import { memoryRoutes } from './routes/memory';
import { notesRoutes } from './routes/notes';
import { peopleRoutes } from './routes/people';
import { personalRoutes } from './routes/personal';
import { placeListsRoutes, placePublicRoutes } from './routes/place-lists';
import { placesRoutes } from './routes/places';
import { possessionsRoutes } from './routes/possessions';
import { proactivityRoutes } from './routes/proactivity';
import { tasksRoutes } from './routes/tasks';
import { telegramRoutes } from './routes/telegram';
import { usageRoutes } from './routes/usage';
import { voiceRoutes } from './routes/voice';

export const rpcRoutes = new Hono<AppContext>()
  .route('/capture', captureRoutes)
  .route('/career', careerRoutes)
  .route('/chats', chatsRoutes)
  .route('/collections', collectionsRoutes)
  .route('/credentials', credentialsRoutes)
  .route('/enhance', enhanceRoutes)
  .route('/files', filesRoutes)
  .route('/finance', financeRoutes)
  .route('/health', healthRoutes)
  .route('/inbox', inboxRoutes)
  .route('/invites', invitesRoutes)
  .route('/memory', memoryRoutes)
  .route('/notes', notesRoutes)
  .route('/proactivity', proactivityRoutes)
  .route('/people', peopleRoutes)
  .route('/personal', personalRoutes)
  .route('/possessions', possessionsRoutes)
  .route('', placePublicRoutes)
  .route('/places', placesRoutes)
  .route('/lists', placeListsRoutes)
  .route('/tasks', tasksRoutes)
  .route('/telegram', telegramRoutes)
  .route('/usage', usageRoutes)
  .route('/voice', voiceRoutes);

export const rpcApp = new Hono<AppContext>()
  .onError(apiErrorHandler)
  .use(validationErrorMiddleware)
  .basePath('/api')
  .route('', rpcRoutes);

export type AppType = typeof rpcApp;
