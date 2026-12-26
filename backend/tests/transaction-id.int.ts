/**
 * Integration scenarios for transactions created with an id made by the client: an offline change may be sent again
 * when its answer was lost, and must be saved once.
 * Real Postgres + Redis. Run: npm run test:int
 */
process.env.TZ = 'Asia/Seoul';
jest.setTimeout(30000);

import { randomUUID } from 'crypto';
import request from 'supertest';
import app, { ready } from '../src/app';
import prisma from '../src/middleware/prismaMiddleware';
import redisClient from '../src/utils/connectRedis';
import { deleteAllSessions } from '../src/services/user.service';

const run = Date.now();
const emails: string[] = [];
// Kept open: supertest closes a server of its own after the first answer, and cuts off requests sent in parallel
const server = app.listen(0);
type Agent = ReturnType<typeof request.agent>;

async function newUser(tag: string) {
  const email = `txid-${tag}-${run}@example.test`;
  emails.push(email);
  const agent: Agent = request.agent(server);
  const res = await agent
    .post('/api/auth/register')
    .send({ name: tag, email, password: 'password123', passwordConfirm: 'password123' });
  expect(res.status).toBe(201);
  const categoryId = (await agent.post('/api/categories').send({ name: 'Food', type: 'EXPENSE' })).body.data.category.id;
  return { agent, categoryId };
}
type User = Awaited<ReturnType<typeof newUser>>;

let me: User;
let other: User;
let id: string;
let walletId: string; // a new one for every test

const wallet = async (user: User) =>
  (await user.agent.post('/api/wallets').send({ name: 'Won', currency: 'KRW', balance: 0 })).body.data.wallet.id as string;
const post = async (extra: object, user = me, into = walletId) =>
  user.agent.post('/api/transactions').send({ walletId: into, categoryId: user.categoryId, amount: 100, date: '2026-10-05T03:00:00.000Z', ...extra });
const count = async () => (await me.agent.get(`/api/transactions?walletId=${walletId}`)).body.data.pagination.total;
const balance = async () => (await me.agent.get(`/api/wallets/${walletId}`)).body.data.wallet.balance;

beforeAll(async () => {
  await ready;
  me = await newUser('me');
  other = await newUser('other');
});

beforeEach(async () => {
  id = randomUUID();
  walletId = await wallet(me);
});

afterAll(async () => {
  const users = await prisma.user.findMany({ where: { email: { in: emails } }, select: { id: true } });
  const ids = users.map((u) => u.id);
  await prisma.transaction.deleteMany({ where: { wallet: { userId: { in: ids } } } });
  await prisma.wallet.deleteMany({ where: { userId: { in: ids } } });
  await prisma.category.deleteMany({ where: { userId: { in: ids } } });
  await prisma.user.deleteMany({ where: { id: { in: ids } } });
  await Promise.all(ids.map((userId) => deleteAllSessions(userId)));
  await prisma.$disconnect();
  await redisClient.quit();
  server.close();
});

describe('a transaction with an id made by the client', () => {
  it('uses the id it is given', async () => {
    expect((await post({ id })).body.data.transaction.id).toBe(id);
  });

  it('a repeat returns the saved transaction and moves the balance once', async () => {
    await post({ id, description: 'Coffee' });
    await me.agent.patch(`/api/transactions/${id}`).send({ description: 'Coffee with Rina' });
    const again = await post({ id, description: 'Coffee' });
    expect(again.status).toBe(201);
    expect(again.body.data.transaction).toMatchObject({ id, description: 'Coffee with Rina' });
    expect(await count()).toBe(1);
    expect(await balance()).toBe(-100);
  });

  it('five at the same time save one', async () => {
    const all = await Promise.all(Array.from({ length: 5 }, () => post({ id })));
    expect(all.map((r) => r.status)).toEqual([201, 201, 201, 201, 201]);
    expect(await count()).toBe(1);
    expect(await balance()).toBe(-100);
  });

  it("another user's id is refused and reveals nothing", async () => {
    await post({ id });
    const res = await post({ id }, other, await wallet(other));
    expect(res.status).toBe(409);
    expect(res.body).not.toHaveProperty('data');
  });

  it('rejects an id that is not a UUID', async () => {
    expect((await post({ id: 'x' })).status).toBe(400);
  });

  it('works without an id', async () => {
    expect((await post({})).status).toBe(201);
  });
});
