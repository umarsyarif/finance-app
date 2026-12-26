/**
 * Integration scenarios for the optional note on transactions.
 * Real Postgres + Redis. Run: npm run test:int
 */
process.env.TZ = 'Asia/Seoul';
jest.setTimeout(30000);

import request from 'supertest';
import app, { ready } from '../src/app';
import prisma from '../src/middleware/prismaMiddleware';
import redisClient from '../src/utils/connectRedis';
import { deleteAllSessions } from '../src/services/user.service';

const run = Date.now();
const emails: string[] = [];
type Agent = ReturnType<typeof request.agent>;

async function newUser(tag: string): Promise<Agent> {
  const email = `note-${tag}-${run}@example.test`;
  emails.push(email);
  const agent = request.agent(app);
  const res = await agent
    .post('/api/auth/register')
    .send({ name: tag, email, password: 'password123', passwordConfirm: 'password123' });
  expect(res.status).toBe(201);
  return agent;
}

const when = '2026-10-05T03:00:00.000Z';

let u: Agent;
let walletId: string;
let categoryId: string;

const post = (extra: object) =>
  u.post('/api/transactions').send({ walletId, categoryId, amount: 1, date: when, description: 'x', ...extra });
const create = async (extra: object) => {
  const res = await post(extra);
  expect(res.status).toBe(201);
  return res.body.data.transaction;
};
const patch = (id: string, body: object) => u.patch(`/api/transactions/${id}`).send(body);
const read = async (id: string) => (await u.get(`/api/transactions/${id}`)).body.data.transaction;
const list = async () => (await u.get(`/api/transactions?walletId=${walletId}`)).body.data.transactions;
const wallet = async (name: string) =>
  (await u.post('/api/wallets').send({ name, currency: 'KRW', balance: 0 })).body.data.wallet.id as string;
const transferRows = async (extra: object) => {
  const toWalletId = await wallet('Savings');
  const res = await u
    .post('/api/transfers')
    .send({ fromWalletId: walletId, toWalletId, amountSent: 1, date: when, ...extra });
  expect(res.status).toBe(201);
  return (await u.get(`/api/transactions?walletId=${toWalletId}`)).body.data.transactions;
};

beforeAll(async () => {
  await ready;
});

afterAll(async () => {
  const users = await prisma.user.findMany({ where: { email: { in: emails } }, select: { id: true } });
  const ids = users.map((u) => u.id);
  await prisma.transaction.deleteMany({ where: { wallet: { userId: { in: ids } } } });
  await prisma.transfer.deleteMany({ where: { userId: { in: ids } } });
  await prisma.wallet.deleteMany({ where: { userId: { in: ids } } });
  await prisma.category.deleteMany({ where: { userId: { in: ids } } });
  await prisma.user.deleteMany({ where: { id: { in: ids } } });
  await Promise.all(ids.map((id) => deleteAllSessions(id)));
  await prisma.$disconnect();
  await redisClient.quit();
});

describe('transaction note', () => {
  beforeAll(async () => {
    u = await newUser('note');
    walletId = await wallet('Won');
    categoryId = (await u.post('/api/categories').send({ name: 'Food', type: 'EXPENSE' })).body.data.category.id;
  });

  it('stores a trimmed note and returns it from create, read and list', async () => {
    const t = await create({ note: '  Near Sinchon  ' });
    expect(t.note).toBe('Near Sinchon');
    expect((await read(t.id)).note).toBe('Near Sinchon');
    expect((await list())[0].note).toBe('Near Sinchon');
  });

  it('a request without note behaves as before', async () => {
    const t = await create({});
    expect(t).toMatchObject({ note: null, description: 'x' });
  });

  it('a blank note is stored as null', async () => {
    const t = await create({ note: '   ' });
    expect(t.note).toBeNull();
    expect((await read(t.id)).note).toBeNull();
  });

  it('update: omitted keeps, blank and null clear', async () => {
    const t = await create({ note: 'keep' });
    expect((await patch(t.id, { amount: 5 })).body.data.transaction.note).toBe('keep');
    expect((await patch(t.id, { note: '   ' })).body.data.transaction.note).toBeNull();
    expect((await patch(t.id, { note: 'again' })).body.data.transaction.note).toBe('again');
    const cleared = await patch(t.id, { note: null });
    expect(cleared.status).toBe(200);
    expect(cleared.body.data.transaction.note).toBeNull();
  });

  it('rejects 1001 characters, accepts 1000', async () => {
    const t = await create({ note: 'a'.repeat(1000) });
    expect(t.note).toHaveLength(1000);
    expect((await patch(t.id, { note: 'a'.repeat(1001) })).status).toBe(400);
    expect((await post({ note: 'a'.repeat(1001) })).status).toBe(400);
  });

  it('transfer rows have a null note and keep the transfer note', async () => {
    const [row] = await transferRows({ note: 'rent' });
    expect(row.note).toBeNull();
    expect(row.transfer.note).toBe('rent');
  });
});
