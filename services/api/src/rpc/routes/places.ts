import { Hono } from 'hono';

import {
  addPlaceToLists,
  createPlace,
  deletePlace,
  deleteVisit,
  getMyVisits,
  getPlaceByGoogleMapsId,
  getPlaceById,
  getPlaceVisits,
  getVisitStats,
  listPlaces,
  logVisit,
  removePlaceFromList,
  updatePlace,
  updateVisit,
} from '../../application/saved-places.service';
import {
  placeCreateSchema,
  placeGoogleIdParamSchema,
  placeIdParamSchema,
  placeUpdateSchema,
  placeAddToListsSchema,
  placeLogVisitSchema,
  placeMyVisitsQuerySchema,
  placeRemoveFromListParamSchema,
  placeUpdateVisitSchema,
  visitParamSchema,
} from '../../schemas/places.schema';
import { NotFoundError } from '../errors';
import { authMiddleware, type AppContext } from '../middleware/auth';
import { zValidator } from '../validator';

export const placesRoutes = new Hono<AppContext>()
  .use('*', authMiddleware)
  .get('/', async (c) => {
    const userId = c.get('auth')!.userId;
    return c.json(await listPlaces(userId));
  })
  .post('/', zValidator('json', placeCreateSchema), async (c) => {
    const userId = c.get('auth')!.userId;
    return c.json(await createPlace(userId, c.req.valid('json')), 201);
  })
  .get('/visits', zValidator('query', placeMyVisitsQuerySchema), async (c) => {
    const userId = c.get('auth')!.userId;
    return c.json(await getMyVisits(userId, c.req.valid('query')));
  })
  .patch(
    '/visits/:visitId',
    zValidator('param', visitParamSchema),
    zValidator('json', placeUpdateVisitSchema),
    async (c) => {
      const userId = c.get('auth')!.userId;
      const visit = await updateVisit(userId, c.req.valid('param').visitId, c.req.valid('json'));
      if (!visit) throw new NotFoundError('Visit');
      return c.json(visit);
    },
  )
  .delete('/visits/:visitId', zValidator('param', visitParamSchema), async (c) => {
    const userId = c.get('auth')!.userId;
    const deleted = await deleteVisit(userId, c.req.valid('param').visitId);
    if (!deleted) throw new NotFoundError('Visit');
    return c.json({ success: true });
  })
  .get('/by-google/:googleMapsId', zValidator('param', placeGoogleIdParamSchema), async (c) => {
    const userId = c.get('auth')!.userId;
    const place = await getPlaceByGoogleMapsId(userId, c.req.valid('param').googleMapsId);
    if (!place) throw new NotFoundError('Place');
    return c.json(place);
  })
  .get('/:id', zValidator('param', placeIdParamSchema), async (c) => {
    const userId = c.get('auth')!.userId;
    const place = await getPlaceById(userId, c.req.valid('param').id);
    if (!place) throw new NotFoundError('Place');
    return c.json(place);
  })
  .patch(
    '/:id',
    zValidator('param', placeIdParamSchema),
    zValidator('json', placeUpdateSchema),
    async (c) => {
      const userId = c.get('auth')!.userId;
      const place = await updatePlace(userId, c.req.valid('param').id, c.req.valid('json'));
      if (!place) throw new NotFoundError('Place');
      return c.json(place);
    },
  )
  .delete('/:id', zValidator('param', placeIdParamSchema), async (c) => {
    const userId = c.get('auth')!.userId;
    const deleted = await deletePlace(userId, c.req.valid('param').id);
    if (!deleted) throw new NotFoundError('Place');
    return c.json({ success: true });
  })
  .post(
    '/:id/lists',
    zValidator('param', placeIdParamSchema),
    zValidator('json', placeAddToListsSchema),
    async (c) => {
      const userId = c.get('auth')!.userId;
      const result = await addPlaceToLists(
        userId,
        c.req.valid('param').id,
        c.req.valid('json').listIds,
      );
      if (!result) throw new NotFoundError('Place or list');
      return c.json(result);
    },
  )
  .delete('/:id/lists/:listId', zValidator('param', placeRemoveFromListParamSchema), async (c) => {
    const userId = c.get('auth')!.userId;
    const { id, listId } = c.req.valid('param');
    const removed = await removePlaceFromList(userId, id, listId);
    if (!removed) throw new NotFoundError('List item');
    return c.json({ success: true });
  })
  .get('/:id/visits', zValidator('param', placeIdParamSchema), async (c) => {
    const userId = c.get('auth')!.userId;
    const place = await getPlaceById(userId, c.req.valid('param').id);
    if (!place) throw new NotFoundError('Place');
    return c.json(await getPlaceVisits(userId, place.id));
  })
  .post(
    '/:id/visits',
    zValidator('param', placeIdParamSchema),
    zValidator('json', placeLogVisitSchema),
    async (c) => {
      const userId = c.get('auth')!.userId;
      const visit = await logVisit(userId, c.req.valid('param').id, c.req.valid('json'));
      if (!visit) throw new NotFoundError('Place');
      return c.json(visit, 201);
    },
  )
  .get('/:id/visit-stats', zValidator('param', placeIdParamSchema), async (c) => {
    const userId = c.get('auth')!.userId;
    const place = await getPlaceById(userId, c.req.valid('param').id);
    if (!place) throw new NotFoundError('Place');
    return c.json(await getVisitStats(userId, place.id));
  });
