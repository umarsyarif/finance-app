import { beforeEach, expect, it, vi } from 'vitest';
import { toast } from 'sonner';
import axios from '@/lib/axios';
import { clearOfflineStorage, queuePendingChange, setQueueOwner, syncPendingChanges } from '@/hooks/use-offline';

vi.mock('@/lib/axios', () => ({ default: { get: vi.fn(), post: vi.fn() } }));
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() } }));

const KEY = 'finance-app-pending-changes';
let answerPost: (ok: boolean) => void;

const add = (description: string) => queuePendingChange({ type: 'CREATE_TRANSACTION', payload: { description }, id: crypto.randomUUID() });
const queue = () => JSON.parse(localStorage.getItem(KEY) ?? '[]') as { id: string; userId: string; payload: { description: string } }[];
const titles = () => queue().map((c) => c.payload.description);
const posted = () => vi.mocked(axios.post).mock.calls.map(([, body]) => body as { id: string; description: string });
// Answers the request that is waiting, and lets the queue go on to the next one
const answer = async (ok: boolean) => { answerPost(ok); await new Promise((r) => setTimeout(r)); };
const sync = async (ok: boolean) => { const run = syncPendingChanges(); await answer(ok); return run; };

beforeEach(() => {
  const store = new Map<string, string>(); // Node 25's own localStorage shadows jsdom's
  vi.stubGlobal('localStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) });
  vi.clearAllMocks();
  vi.mocked(axios.post).mockImplementation(async () => {
    if (!(await new Promise<boolean>((r) => { answerPost = r; }))) throw new Error('failed');
    return {};
  });
  setQueueOwner('u1');
});

it('a change stays in the queue until the server has it', async () => {
  add('Coffee'); add('Bus');
  const run = syncPendingChanges();
  expect(titles()).toEqual(['Coffee', 'Bus']); // the app may be closed now
  await answer(true);
  expect(titles()).toEqual(['Bus']);
  await answer(true);
  expect(await run).toBe(true);
  expect(localStorage.getItem(KEY)).toBeNull();
  expect(toast.success).toHaveBeenCalledWith('All changes synced successfully!');
});

it('a change that failed is sent again with the same id', async () => {
  add('Coffee');
  expect(await sync(false)).toBe(false);
  expect(toast.error).toHaveBeenCalledWith('Failed to sync 1 change(s). Will retry later.');
  expect(await sync(true)).toBe(true);
  const ids = posted().map((body) => body.id);
  expect(ids[0]).toMatch(/^[0-9a-f-]{36}$/);
  expect(ids).toEqual([ids[0], ids[0]]);
});

it('a failed change is tried once per run and does not hold up the next', async () => {
  add('Coffee'); add('Bus');
  const run = syncPendingChanges();
  await answer(false);
  await answer(true);
  expect(await run).toBe(true);
  expect(titles()).toEqual(['Coffee']);
  expect(axios.post).toHaveBeenCalledTimes(2);
  expect(toast.error).toHaveBeenCalledWith('Failed to sync 1 change(s). Will retry later.');
});

it('signing out while sending: nothing comes back, nothing more is sent, no message', async () => {
  add('Coffee'); add('Bus');
  const run = syncPendingChanges();
  clearOfflineStorage(); setQueueOwner(null);
  await answer(false);
  await run;
  expect(queue()).toEqual([]);
  expect(axios.post).toHaveBeenCalledTimes(1);
  expect(toast.error).not.toHaveBeenCalled();
  expect(toast.success).not.toHaveBeenCalled();
});

it("another user's changes are neither sent nor removed, not even when that user signs out", async () => {
  add('Coffee');
  setQueueOwner('u2');
  expect(await syncPendingChanges()).toBe(false);
  expect(axios.post).not.toHaveBeenCalled();
  add('Bus');
  clearOfflineStorage(); setQueueOwner(null);
  expect(titles()).toEqual(['Coffee']);
  setQueueOwner('u1');
  await sync(true);
  expect(posted().map((body) => body.description)).toEqual(['Coffee']);
});

it('a change queued by v1.2.0 goes to the user who is signed in', async () => {
  localStorage.setItem(KEY, JSON.stringify([{ type: 'CREATE_TRANSACTION', payload: { description: 'Coffee' } }]));
  setQueueOwner('u1');
  await sync(false);
  await sync(true);
  const sent = posted();
  expect(sent[0]).toMatchObject({ description: 'Coffee', id: expect.stringMatching(/^[0-9a-f-]{36}$/) });
  expect(sent[1].id).toBe(sent[0].id);
  expect(queue()).toEqual([]);
});

it('a change added while sending is sent in the same run', async () => {
  add('Coffee');
  const run = syncPendingChanges();
  add('Bus');
  await answer(true);
  await answer(true);
  await run;
  expect(posted().map((body) => body.description)).toEqual(['Coffee', 'Bus']);
  expect(queue()).toEqual([]);
});

it('an unreadable queue does not break the app', async () => {
  localStorage.setItem(KEY, '{');
  setQueueOwner('u1');
  expect(await syncPendingChanges()).toBe(false);
  add('Coffee');
  expect(titles()).toEqual(['Coffee']);
});
