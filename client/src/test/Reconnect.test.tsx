import { beforeEach, expect, it, vi } from 'vitest';
import { act, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import axios from '@/lib/axios';
import { AppLayout, useAppShell } from '@/components/app-layout';
import { queuePendingChange, setQueueOwner } from '@/hooks/use-offline';
import { useStats } from '@/hooks/use-stats';
import { useTransactions } from '@/hooks/use-transactions';

vi.mock('@/lib/axios', () => ({ default: { get: vi.fn(), post: vi.fn() } }));
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() } }));
vi.mock('@/services/secure-storage.service', () => ({ secureStorage: { getItem: () => null, setItem: vi.fn() } }));
vi.mock('@/components/finance/add-transaction-sheet', () => ({ AddTransactionSheet: () => null }));

let locked = false;
vi.mock('@/contexts/app-lock', () => ({ useAppLock: () => ({ locked }) }));

let rows: string[]; // what the server has
let calls: string[];
let answerPost: (ok: boolean) => void;

function Page() {
  const { dataVersion } = useAppShell();
  const { transactions } = useTransactions({ refreshKey: dataVersion });
  useStats({ refreshKey: dataVersion }); // as on Home: a second one that sends the queue
  return <ul>{transactions.map((t) => <li key={t.id}>{t.description}</li>)}</ul>;
}
// A new element each time, or a rerender would do nothing
const app = () => <MemoryRouter><Routes><Route path="*" element={<AppLayout tabs={<Route path="" element={<Page />} />} pushed={null} />} /></Routes></MemoryRouter>;
const online = (is: boolean) => act(async () => {
  vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(is);
  window.dispatchEvent(new Event(is ? 'online' : 'offline'));
});
const shown = () => screen.queryAllByRole('listitem').map((li) => li.textContent);
const add = (description: string) => queuePendingChange({ type: 'CREATE_TRANSACTION', payload: { description }, id: crypto.randomUUID() });

beforeEach(() => {
  const store = new Map<string, string>(); // Node 25's own localStorage shadows jsdom's
  vi.stubGlobal('localStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) });
  vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(true);
  setQueueOwner('u1');
  rows = ['Lunch'];
  calls = [];
  vi.mocked(axios.get).mockImplementation(async (url) => {
    if (!url.startsWith('/api/transactions')) return { data: { data: null } };
    calls.push('list');
    const wallet = { id: 'w1', userId: 'u1' };
    return { data: { data: { transactions: rows.map((r) => ({ id: r, description: r, wallet, category: {} })), pagination: { total: rows.length } } } };
  });
  vi.mocked(axios.post).mockImplementation(async (_, body) => {
    const { description } = body as { description: string };
    calls.push(`send ${description}`);
    if (!(await new Promise<boolean>((r) => { answerPost = r; }))) throw new Error('failed');
    rows = [description, ...rows];
    return {};
  });
});

it('after a reconnect the lists refetch once', async () => {
  render(app());
  await online(false);
  rows = ['From another phone', 'Lunch'];
  calls = [];
  await online(true);
  expect(calls).toEqual(['list']);
  expect(shown()).toEqual(['From another phone', 'Lunch']);
});

it('what was added offline is sent once, and only then do the lists refetch, once', async () => {
  render(app());
  await online(false);
  add('Coffee');
  calls = [];
  await online(true);
  expect(calls).toEqual(['send Coffee']);
  await act(async () => answerPost(true));
  expect(calls).toEqual(['send Coffee', 'list']);
  expect(shown()).toEqual(['Coffee', 'Lunch']);
  expect(localStorage.getItem('finance-app-pending-changes')).toBeNull();
});

it('when it cannot be sent, the lists refetch once and it stays in the queue', async () => {
  render(app());
  await online(false);
  add('Coffee');
  calls = [];
  await online(true);
  await act(async () => answerPost(false));
  expect(calls).toEqual(['send Coffee', 'list']);
  expect(localStorage.getItem('finance-app-pending-changes')).toContain('Coffee');
});

it('what is still in the queue when the app opens shows once it has been sent', async () => {
  add('Coffee');
  await act(async () => { render(app()); });
  expect(shown()).toEqual(['Lunch']);
  calls = [];
  await act(async () => answerPost(true));
  expect(calls).toEqual(['list']);
  expect(shown()).toEqual(['Coffee', 'Lunch']);
});

it('refetches nothing once signed out', async () => {
  const { unmount } = render(app()); // signing out removes the app shell
  await online(false);
  add('Coffee');
  calls = [];
  await online(true);
  unmount();
  await act(async () => answerPost(true));
  await online(true);
  expect(calls).toEqual(['send Coffee']);
});

it('after unlocking, the lists refetch once', async () => {
  const { rerender } = render(app());
  await act(async () => {});
  rows = ['From the iPhone shortcut', 'Lunch'];
  calls = [];
  locked = true;
  await act(async () => rerender(app()));
  locked = false;
  await act(async () => rerender(app()));
  expect(calls).toEqual(['list']);
  expect(shown()).toEqual(['From the iPhone shortcut', 'Lunch']);
});
