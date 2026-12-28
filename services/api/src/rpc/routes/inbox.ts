import { Hono } from 'hono';

import { getInboxSidebar, listInbox, pinInboxItem } from '../../application/inbox.service';
import { InboxPinInputSchema, InboxQuerySchema } from '../../schemas/inbox.schema';
import { authMiddleware, type AppContext } from '../middleware/auth';
import { zValidator } from '../validator';

export const inboxRoutes = new Hono<AppContext>()
  .use('*', authMiddleware)
  // What the sidebar needs in one read: everything pinned, then the newest chats and notes
  // that are not pinned. A pinned item shows once, in Pinned.
  .get('/sidebar', async (c) => {
    return c.json(await getInboxSidebar(c.get('auth')!.userId));
  })
  // Pin or unpin one chat or note. Pinning twice or unpinning something unpinned is fine.
  .post('/pin', zValidator('json', InboxPinInputSchema), async (c) => {
    return c.json(await pinInboxItem(c.get('auth')!.userId, c.req.valid('json')));
  })
  .get('/', zValidator('query', InboxQuerySchema), async (c) => {
    return c.json(await listInbox(c.get('auth')!.userId, c.req.valid('query')));
  });
