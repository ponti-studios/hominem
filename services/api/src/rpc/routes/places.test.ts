import { pool } from '@hominem/db/core';
import { Hono } from 'hono';
import { beforeAll, describe, expect, it } from 'vitest';

import { requestIdMiddleware, type AppContext, type RpcUser } from '../middleware/auth';
import { apiErrorHandler } from '../middleware/error';
import { validationErrorMiddleware } from '../middleware/validation';
import { placeListsRoutes, placePublicRoutes } from './place-lists';
import { placesRoutes } from './places';

const ALICE_ID = 'c8000001-0000-4000-8000-000000000001';
const BOB_ID = 'c8000001-0000-4000-8000-000000000002';

function makeUser(id: string, email: string, name: string): RpcUser {
  return {
    id,
    email,
    name,
    emailVerified: true,
    image: null,
    isAdmin: false,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  };
}

const alice = makeUser(ALICE_ID, 'alice@test.dev', 'Alice');
const bob = makeUser(BOB_ID, 'bob@test.dev', 'Bob');

function createApp(user?: RpcUser) {
  const app = new Hono<AppContext>()
    .onError(apiErrorHandler)
    .use(requestIdMiddleware)
    .use(validationErrorMiddleware);
  if (user) {
    app.use('*', async (c, next) => {
      c.set('auth', { user, userId: user.id, credential: 'session', scopes: [] });
      await next();
    });
  }
  return app
    .route('', placePublicRoutes)
    .route('/places', placesRoutes)
    .route('/lists', placeListsRoutes);
}

const aliceApp = createApp(alice);
const bobApp = createApp(bob);
const anonApp = createApp();

beforeAll(async () => {
  await pool.query(`DELETE FROM "user" WHERE id = ANY($1::text[])`, [[ALICE_ID, BOB_ID]]);
  await pool.query(
    `INSERT INTO "user" (id, name, email, "emailVerified") VALUES ($1, $2, $3, true), ($4, $5, $6, true)`,
    [ALICE_ID, alice.name, alice.email, BOB_ID, bob.name, bob.email],
  );
});

async function json<T>(response: Response): Promise<T> {
  return response.json();
}

describe('places lists/visits', () => {
  let listId: string;
  let placeId: string;
  let visitId: string;
  let inviteToken: string;

  it('requires auth on the private endpoints', async () => {
    expect((await anonApp.request('/places')).status).toBe(401);
    expect((await anonApp.request('/lists')).status).toBe(401);
  });

  it('creates, lists and finds a place', async () => {
    const created = await aliceApp.request('/places', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        googleMapsId: 'google-place-1',
        name: 'Blue Bottle',
        address: '1 Main St',
        latitude: 37.77,
        longitude: -122.41,
        photos: ['https://example.com/photo.jpg'],
        types: ['cafe'],
        rating: 4.6,
        priceLevel: 2,
      }),
    });
    expect(created.status).toBe(201);
    const place = await json<{ id: string; name: string; rating: number }>(created);
    placeId = place.id;
    expect(place.name).toBe('Blue Bottle');
    expect(place.rating).toBe(4.6);

    const list = await json<Array<{ id: string }>>(await aliceApp.request('/places'));
    expect(list.map((item) => item.id)).toContain(placeId);

    const byGoogle = await aliceApp.request('/places/by-google/google-place-1');
    expect(byGoogle.status).toBe(200);
    expect((await json<{ id: string }>(byGoogle)).id).toBe(placeId);

    const updated = await aliceApp.request(`/places/${placeId}`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ name: 'Blue Bottle Coffee', description: 'Great pour over' }),
    });
    expect(updated.status).toBe(200);
    expect((await json<{ name: string; description: string }>(updated)).name).toBe(
      'Blue Bottle Coffee',
    );
  });

  it('creates a list and adds the place', async () => {
    const created = await aliceApp.request('/lists', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ name: 'Oakland Coffee', description: 'Weekend spots' }),
    });
    expect(created.status).toBe(201);
    const list = await json<{ id: string; places: unknown[] }>(created);
    listId = list.id;
    expect(list.places).toEqual([]);

    const added = await aliceApp.request(`/places/${placeId}/lists`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ listIds: [listId] }),
    });
    expect(added.status).toBe(200);
    expect(await json<{ addedToLists: number }>(added)).toMatchObject({ addedToLists: 1 });

    const detail = await json<{
      name: string;
      places: Array<{ placeId: string; name: string; addedBy: { id: string } }>;
      users: unknown[];
      isOwnList: boolean;
    }>(await aliceApp.request(`/lists/${listId}`));
    expect(detail.name).toBe('Oakland Coffee');
    expect(detail.places).toHaveLength(1);
    expect(detail.places[0]).toMatchObject({ placeId, name: 'Blue Bottle Coffee' });
    expect(detail.places[0]?.addedBy.id).toBe(ALICE_ID);
    expect(detail.users).toEqual([]);
    expect(detail.isOwnList).toBe(true);

    const containing = await json<Array<{ id: string; isOwner: boolean; itemCount: number }>>(
      await aliceApp.request(`/lists/containing?placeId=${placeId}`),
    );
    expect(containing).toEqual([
      expect.objectContaining({ id: listId, isOwner: true, itemCount: 1 }),
    ]);
  });

  it('invites a collaborator and grants access after accept', async () => {
    const invited = await aliceApp.request(`/lists/${listId}/invites`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ invitedUserEmail: 'BOB@test.dev' }),
    });
    expect(invited.status).toBe(201);
    const invite = await json<{
      id: string;
      token: string;
      status: string;
      invitedUserEmail: string;
    }>(invited);
    expect(invite.status).toBe('pending');
    expect(invite.invitedUserEmail).toBe('bob@test.dev');
    inviteToken = invite.token;

    const preview = await json<{ listName: string; invitedUserEmail: string }>(
      await anonApp.request(`/lists/invite-preview?token=${inviteToken}`),
    );
    expect(preview).toMatchObject({
      listName: 'Oakland Coffee',
      invitedUserEmail: 'bob@test.dev',
    });

    expect((await bobApp.request(`/lists/${listId}`)).status).toBe(404);

    const received = await json<Array<{ token: string; list: { name: string } }>>(
      await bobApp.request('/lists/invites/received'),
    );
    expect(received.map((item) => item.token)).toContain(inviteToken);

    const accepted = await bobApp.request('/lists/invites/accept', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ listId, token: inviteToken }),
    });
    expect(accepted.status).toBe(200);
    expect((await json<{ status: string }>(accepted)).status).toBe('accepted');

    const shared = await json<{
      places: unknown[];
      users: Array<{ id: string }>;
      isOwnList: boolean;
    }>(await bobApp.request(`/lists/${listId}`));
    expect(shared.places).toHaveLength(1);
    expect(shared.users.map((user) => user.id)).toEqual([BOB_ID]);
    expect(shared.isOwnList).toBe(false);

    // A collaborator can open a place on the shared list but cannot edit it.
    expect((await bobApp.request(`/places/${placeId}`)).status).toBe(200);
    expect(
      (
        await bobApp.request(`/places/${placeId}`, {
          method: 'PATCH',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ name: 'Hacked' }),
        })
      ).status,
    ).toBe(404);

    const sharedLists = await json<Array<{ id: string }>>(await bobApp.request('/lists'));
    expect(sharedLists.map((item) => item.id)).toContain(listId);

    const removed = await aliceApp.request(`/lists/${listId}/collaborators/${BOB_ID}`, {
      method: 'DELETE',
    });
    expect(removed.status).toBe(200);
    expect((await bobApp.request(`/lists/${listId}`)).status).toBe(404);
  });

  it('logs, updates and lists visits', async () => {
    const logged = await aliceApp.request(`/places/${placeId}/visits`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        title: 'Morning coffee',
        date: '2026-12-20',
        visitNotes: 'Sat by the window',
        visitRating: 5,
        tags: ['coffee', 'quiet'],
        people: ['Sam'],
      }),
    });
    expect(logged.status).toBe(201);
    const visit = await json<{ id: string; title: string; date: string; tags: string[] }>(logged);
    visitId = visit.id;
    expect(visit.title).toBe('Morning coffee');
    expect(visit.tags).toEqual(['coffee', 'quiet']);

    const updated = await aliceApp.request(`/places/visits/${visitId}`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ visitRating: 4, visitReview: 'Solid' }),
    });
    expect(updated.status).toBe(200);
    expect((await json<{ visitRating: number }>(updated)).visitRating).toBe(4);

    const visits = await json<Array<{ place: { name: string } }>>(
      await aliceApp.request('/places/visits'),
    );
    expect(visits).toHaveLength(1);
    expect(visits[0]?.place.name).toBe('Blue Bottle Coffee');

    const placeVisits = await json<Array<{ id: string }>>(
      await aliceApp.request(`/places/${placeId}/visits`),
    );
    expect(placeVisits.map((item) => item.id)).toEqual([visitId]);

    const stats = await json<{
      totalVisits: number;
      averageRating: number;
      tags: Array<{ tag: string; count: number }>;
      people: Array<{ person: string; count: number }>;
    }>(await aliceApp.request(`/places/${placeId}/visit-stats`));
    expect(stats).toMatchObject({
      totalVisits: 1,
      averageRating: 4,
      tags: [
        { tag: 'coffee', count: 1 },
        { tag: 'quiet', count: 1 },
      ],
      people: [{ person: 'Sam', count: 1 }],
    });

    expect((await aliceApp.request(`/places/visits/${visitId}`, { method: 'DELETE' })).status).toBe(
      200,
    );
    expect(
      (await json<unknown[]>(await aliceApp.request(`/places/${placeId}/visits`))).length,
    ).toBe(0);
  });

  it('hides emails from a public list viewer who is not a member', async () => {
    type Emails = {
      createdBy: { email: string | null };
      users: Array<{ email: string | null }>;
      places: Array<{ addedBy: { email: string | null } }>;
    };
    const emails = (list: Emails) => [
      list.createdBy.email,
      ...list.users.map((user) => user.email),
      ...list.places.map((place) => place.addedBy.email),
    ];
    const created = await json<{ id: string }>(
      await aliceApp.request('/lists', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ name: 'Open to all', isPublic: true }),
      }),
    );
    await aliceApp.request(`/places/${placeId}/lists`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ listIds: [created.id] }),
    });

    const stranger = await json<Emails>(await bobApp.request(`/lists/${created.id}`));
    expect(emails(stranger)).toEqual([null, null]);
    const owner = await json<Emails>(await aliceApp.request(`/lists/${created.id}`));
    expect(emails(owner)).toEqual(['alice@test.dev', 'alice@test.dev']);
  });

  it('refuses a visit to a place the viewer does not own', async () => {
    const response = await bobApp.request(`/places/${placeId}/visits`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ title: 'Not mine', date: '2026-01-01' }),
    });
    expect(response.status).toBe(404);
  });

  it('removes places, lists and updates list fields', async () => {
    const patched = await aliceApp.request(`/lists/${listId}`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ name: 'Oakland Favourites', isPublic: true }),
    });
    expect(patched.status).toBe(200);
    expect((await json<{ name: string; isPublic: boolean }>(patched)).name).toBe(
      'Oakland Favourites',
    );

    const anonymousPublic = await anonApp.request(`/lists/public/${listId}`);
    expect(anonymousPublic.status).toBe(200);
    const anonymousBody = await json<{
      name: string;
      isPublic: boolean;
      createdBy: { email: string | null } | null;
      users: Array<{ email: string | null }>;
      places: Array<{ addedBy: { email: string | null } }>;
    }>(anonymousPublic);
    expect(anonymousBody).toMatchObject({ name: 'Oakland Favourites', isPublic: true, users: [] });
    expect(anonymousBody.createdBy?.email).toBeNull();
    expect(anonymousBody.places[0]?.addedBy.email).toBeNull();

    const privatised = await aliceApp.request(`/lists/${listId}`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ isPublic: false }),
    });
    expect(privatised.status).toBe(200);
    expect((await anonApp.request(`/lists/public/${listId}`)).status).toBe(404);

    const removed = await aliceApp.request(`/places/${placeId}/lists/${listId}`, {
      method: 'DELETE',
    });
    expect(removed.status).toBe(200);

    const deleted = await aliceApp.request(`/lists/${listId}`, { method: 'DELETE' });
    expect(deleted.status).toBe(200);
    expect((await aliceApp.request(`/lists/${listId}`)).status).toBe(404);

    const deletedPlace = await aliceApp.request(`/places/${placeId}`, { method: 'DELETE' });
    expect(deletedPlace.status).toBe(200);
    expect((await aliceApp.request(`/places/${placeId}`)).status).toBe(404);
  });
});
