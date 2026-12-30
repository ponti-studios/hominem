import { Hono } from 'hono';

import {
  acceptInvite,
  createInvite,
  createList,
  declineInvite,
  deleteInvite,
  deleteList,
  getInvitesByList,
  getListById,
  getPublicListById,
  getReceivedInvites,
  getSentInvites,
  listLists,
  listsContainingPlace,
  previewInvite,
  removeCollaborator,
  updateList,
} from '../../application/place-lists.service';
import {
  inviteAcceptSchema,
  inviteDeleteParamSchema,
  invitePreviewQuerySchema,
  invitePreviewSchema,
  invitesCreateSchema,
  invitesGetReceivedQuerySchema,
  placeListContainingOutputSchema,
  placeListContainingQuerySchema,
  placeListCreateSchema,
  placeListIdParamSchema,
  placeListSchema,
  placeListUpdateSchema,
  removeCollaboratorParamSchema,
} from '../../schemas/place-lists.schema';
import { NotFoundError } from '../errors';
import { authMiddleware, type AppContext } from '../middleware/auth';
import { zValidator } from '../validator';

// Anonymous by design: these are the share links a signed-out visitor opens.
export const placePublicRoutes = new Hono<AppContext>()
  .get('/lists/invite-preview', zValidator('query', invitePreviewQuerySchema), async (c) => {
    const preview = await previewInvite(c.req.valid('query').token);
    return c.json(invitePreviewSchema.parse(preview));
  })
  .get('/lists/public/:id', zValidator('param', placeListIdParamSchema), async (c) => {
    const list = await getPublicListById(c.req.valid('param').id);
    if (!list) throw new NotFoundError('List');
    return c.json(placeListSchema.parse(list));
  });

export const placeListsRoutes = new Hono<AppContext>()
  .use('*', authMiddleware)
  .get('/', async (c) => {
    const userId = c.get('auth')!.userId;
    return c.json(await listLists(userId));
  })
  .post('/', zValidator('json', placeListCreateSchema), async (c) => {
    const userId = c.get('auth')!.userId;
    return c.json(await createList(userId, c.req.valid('json')), 201);
  })
  .get('/containing', zValidator('query', placeListContainingQuerySchema), async (c) => {
    const userId = c.get('auth')!.userId;
    const result = await listsContainingPlace(userId, c.req.valid('query'));
    return c.json(placeListContainingOutputSchema.parse(result));
  })
  .get('/invites/sent', async (c) => {
    const userId = c.get('auth')!.userId;
    return c.json(await getSentInvites(userId));
  })
  .get('/invites/received', zValidator('query', invitesGetReceivedQuerySchema), async (c) => {
    const { userId, user } = c.get('auth')!;
    return c.json(await getReceivedInvites(userId, user.email, c.req.valid('query')));
  })
  .post('/invites/accept', zValidator('json', inviteAcceptSchema), async (c) => {
    const { userId, user } = c.get('auth')!;
    const invite = await acceptInvite(userId, user.email, c.req.valid('json'));
    if (!invite) throw new NotFoundError('Invite');
    return c.json(invite);
  })
  .post('/invites/decline', zValidator('json', inviteAcceptSchema), async (c) => {
    const { userId, user } = c.get('auth')!;
    const declined = await declineInvite(userId, user.email, c.req.valid('json'));
    if (!declined) throw new NotFoundError('Invite');
    return c.json({ success: true });
  })
  .get('/:id', zValidator('param', placeListIdParamSchema), async (c) => {
    const userId = c.get('auth')!.userId;
    const list = await getListById(userId, c.req.valid('param').id);
    if (!list) throw new NotFoundError('List');
    return c.json(list);
  })
  .patch(
    '/:id',
    zValidator('param', placeListIdParamSchema),
    zValidator('json', placeListUpdateSchema),
    async (c) => {
      const userId = c.get('auth')!.userId;
      const list = await updateList(userId, c.req.valid('param').id, c.req.valid('json'));
      if (!list) throw new NotFoundError('List');
      return c.json(list);
    },
  )
  .delete('/:id', zValidator('param', placeListIdParamSchema), async (c) => {
    const userId = c.get('auth')!.userId;
    const deleted = await deleteList(userId, c.req.valid('param').id);
    if (!deleted) throw new NotFoundError('List');
    return c.json({ success: true });
  })
  .delete(
    '/:id/collaborators/:userId',
    zValidator('param', removeCollaboratorParamSchema),
    async (c) => {
      const userId = c.get('auth')!.userId;
      const removed = await removeCollaborator(
        userId,
        c.req.valid('param').id,
        c.req.valid('param').userId,
      );
      if (!removed) throw new NotFoundError('Collaborator');
      return c.json({ success: true });
    },
  )
  .get('/:id/invites', zValidator('param', placeListIdParamSchema), async (c) => {
    const userId = c.get('auth')!.userId;
    const invites = await getInvitesByList(userId, c.req.valid('param').id);
    if (!invites) throw new NotFoundError('List');
    return c.json(invites);
  })
  .post(
    '/:id/invites',
    zValidator('param', placeListIdParamSchema),
    zValidator('json', invitesCreateSchema),
    async (c) => {
      const userId = c.get('auth')!.userId;
      const invite = await createInvite(
        userId,
        c.req.valid('param').id,
        c.req.valid('json').invitedUserEmail,
      );
      if (!invite) throw new NotFoundError('List');
      return c.json(invite, 201);
    },
  )
  .delete('/:id/invites/:inviteId', zValidator('param', inviteDeleteParamSchema), async (c) => {
    const userId = c.get('auth')!.userId;
    const deleted = await deleteInvite(
      userId,
      c.req.valid('param').id,
      c.req.valid('param').inviteId,
    );
    if (!deleted) throw new NotFoundError('Invite');
    return c.json({ success: true });
  });
