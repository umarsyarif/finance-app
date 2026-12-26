import { act, renderHook, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import axios from '@/lib/axios';
import { deletedIds, savedRows, toTransaction, useTransactions, type ApiTransaction } from '@/hooks/use-transactions';

vi.mock('@/lib/axios', () => ({
  default: { get: vi.fn() },
}));

vi.mock('sonner', () => ({
  toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() },
}));

// Node 25 ships a global localStorage that shadows jsdom's; use an in-memory one
function createMemoryStorage(): Storage {
  const store = new Map<string, string>();
  return {
    get length() { return store.size; },
    clear: () => store.clear(),
    getItem: (key) => store.get(key) ?? null,
    key: (i) => Array.from(store.keys())[i] ?? null,
    removeItem: (key) => { store.delete(key); },
    setItem: (key, value) => { store.set(key, String(value)); },
  };
}

describe('useTransactions', () => {
  beforeEach(() => {
    vi.stubGlobal('localStorage', createMemoryStorage());
    vi.mocked(axios.get).mockReset();
    vi.mocked(axios.get).mockResolvedValue({
      data: {
        data: {
          transactions: [
            {
              id: 't1',
              walletId: 'w1',
              categoryId: 'c1',
              amount: 1500,
              description: 'Lunch',
              date: '2026-10-01T03:00:00.000Z',
              createdAt: '2026-10-01T03:00:00.000Z',
              wallet: { id: 'w1', userId: 'u1', name: 'Main', currency: 'KRW', balance: 0, createdAt: '' },
              category: { id: 'c1', userId: 'u1', name: 'Food', type: 'EXPENSE', createdAt: '' },
            },
          ],
          pagination: { total: 1 },
        },
      },
    });
  });

  it('fetches once and does not refetch after caching offline data', async () => {
    const { result } = renderHook(() => useTransactions({ walletId: 'w1' }));

    await waitFor(() => expect(result.current.loading).toBe(false));
    // Give any re-render driven refetch a chance to happen
    await new Promise((resolve) => setTimeout(resolve, 50));

    expect(axios.get).toHaveBeenCalledTimes(1);
    expect(result.current.transactions).toHaveLength(1);
  });

  describe('refresh and Load more', () => {
    const row = (id: string) => ({
      id, walletId: 'w1', categoryId: 'c1', amount: 1, description: id, date: '2026-10-01T03:00:00.000Z', createdAt: '',
      wallet: { id: 'w1', userId: 'u1', name: 'Main', currency: 'KRW', balance: 0, createdAt: '' },
      category: { id: 'c1', userId: 'u1', name: 'Food', type: 'EXPENSE', createdAt: '' },
      ...(id === 't3' && { transferId: 'x3', transfer: { id: 'x3', note: null, transactions: [id, 't3-other'].map((side) => ({ id: side, amount: 1, wallet: { id: 'w1', name: 'Main', currency: 'KRW' } })) } }),
    });
    // What the server holds; a request answers with the page it asked for
    let server: string[];
    const answer = (url: string) => {
      const q = new URL(url, 'http://x').searchParams;
      const [limit, page] = [Number(q.get('limit')), Number(q.get('page'))];
      return { data: { data: { transactions: server.slice((page - 1) * limit, page * limit).map(row), pagination: { total: server.length } } } };
    };
    // Hold the next request; release() answers it with the server's rows at the time it was sent
    const holdNext = () => {
      let release: () => void = () => {};
      vi.mocked(axios.get).mockImplementationOnce((url) => {
        const response = answer(url);
        return new Promise((r) => { release = () => r(response as never); });
      });
      return () => act(async () => release());
    };
    const lastUrl = () => vi.mocked(axios.get).mock.lastCall![0];
    type Hook = { current: ReturnType<typeof useTransactions> };
    const ids = (r: Hook) => r.current.transactions.map((t) => t.id);
    const names = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => `t${from + i}`);

    const render = () =>
      renderHook(({ k, month }) => useTransactions({ walletId: 'w1', limit: 10, refreshKey: k, month, year: 2026 }), { initialProps: { k: 0, month: 10 } });
    const renderTwoPages = async () => {
      const view = render();
      await waitFor(() => expect(view.result.current.transactions).toHaveLength(10));
      act(() => view.result.current.loadMore());
      await waitFor(() => expect(view.result.current.transactions).toHaveLength(20));
      return view;
    };

    beforeEach(() => {
      deletedIds.clear();
      server = names(1, 25);
      vi.mocked(axios.get).mockImplementation(async (url) => answer(url) as never);
    });
    it('leaves out a deleted row before its refresh is answered, and without a connection', async () => {
      const { result, rerender } = render();
      await waitFor(() => expect(result.current.transactions).toHaveLength(10));
      const release = holdNext();
      deletedIds.add('t3');
      server.splice(2, 1);
      rerender({ k: 1, month: 10 });
      expect(ids(result)).toEqual(names(1, 10).filter((id) => id !== 't3'));
      await release();
      expect(ids(result)).toEqual(names(1, 11).filter((id) => id !== 't3'));

      deletedIds.add('t5');
      failNext();
      const other = render(); // reads what was cached before the delete
      await waitFor(() => expect(other.result.current.transactions).toHaveLength(9));
      expect(ids(other.result)).not.toContain('t5');
    });
    it('shows a deleted row again once a request made after the delete finds it: its Undo was saved, but the answer got lost', async () => {
      const { result, rerender } = render();
      await waitFor(() => expect(result.current.transactions).toHaveLength(10));
      const release = holdNext(); // asked before the delete, answered after it
      rerender({ k: 1, month: 10 });
      deletedIds.add('t4');
      await release();
      expect(ids(result)).not.toContain('t4');

      rerender({ k: 2, month: 10 });
      await waitFor(() => expect(ids(result)).toEqual(names(1, 10)));
      expect(deletedIds.size).toBe(0);
    });
    it('a saved version stops counting once a list has loaded the row again, or the transfer it belongs to, not when that fails', async () => {
      const saved = toTransaction(row('t3') as unknown as ApiTransaction);
      savedRows.set('t3', saved);
      savedRows.set('t3-other', { ...saved, id: 't3-other' });
      failNext();
      const { result, rerender } = render();
      await waitFor(() => expect(result.current.loading).toBe(false));
      expect([...savedRows.keys()]).toEqual(['t3', 't3-other']);
      rerender({ k: 1, month: 10 });
      await waitFor(() => expect(result.current.transactions).toHaveLength(10));
      expect(savedRows.size).toBe(0);
    });
    // The hook logs a failed fetch
    const failNext = () => {
      vi.spyOn(console, 'error').mockImplementationOnce(() => {});
      vi.mocked(axios.get).mockRejectedValueOnce(new Error('down'));
    };

    it('a refresh keeps the rows loaded with Load more', async () => {
      const { result, rerender } = await renderTwoPages();
      server = ['t0', ...server];
      rerender({ k: 1, month: 10 });
      await waitFor(() => expect(lastUrl()).toMatch(/limit=20&.*page=1$/));
      expect(result.current.transactions).toHaveLength(20); // still on screen while it loads
      await waitFor(() => expect(ids(result)).toEqual(names(0, 19)));
      expect(result.current.hasMore).toBe(true);

      act(() => result.current.loadMore());
      await waitFor(() => expect(ids(result)).toEqual(names(0, 25)));
      expect(lastUrl()).toMatch(/limit=10&.*page=3$/);
      expect(result.current.hasMore).toBe(false);
    });

    it('refetch keeps the loaded rows too', async () => {
      const { result } = await renderTwoPages();
      server = server.filter((id) => id !== 't5');
      act(() => result.current.refetch());
      await waitFor(() => expect(ids(result)).toEqual(names(1, 21).filter((id) => id !== 't5')));
      expect(lastUrl()).toMatch(/limit=20&.*page=1$/);
    });

    it('another month starts again at the first page', async () => {
      const { result, rerender } = await renderTwoPages();
      rerender({ k: 0, month: 9 });
      await waitFor(() => expect(result.current.transactions).toHaveLength(10));
      expect(lastUrl()).toMatch(/limit=10&.*page=1$/);
      expect(new URL(lastUrl(), 'http://x').searchParams.get('endDate')).toMatch(/^2026-09-30|^2026-10-01/);
    });

    it('never asks for more than the server allows, and Load more continues without a gap', async () => {
      server = names(1, 1300);
      const { result, rerender } = renderHook(({ k }) => useTransactions({ limit: 400, refreshKey: k }), { initialProps: { k: 0 } });
      for (const n of [400, 800, 1200]) {
        await waitFor(() => expect(result.current.transactions).toHaveLength(n));
        if (n < 1200) act(() => result.current.loadMore());
      }
      rerender({ k: 1 });
      await waitFor(() => expect(result.current.transactions).toHaveLength(800));
      expect(lastUrl()).toMatch(/limit=800&page=1$/);
      act(() => result.current.loadMore());
      await waitFor(() => expect(ids(result)).toEqual(names(1, 1200)));
    });

    it('a failed refresh keeps the rows on screen and says so', async () => {
      const { result, rerender } = await renderTwoPages();
      failNext();
      rerender({ k: 1, month: 10 });
      await waitFor(() => expect(result.current.error).toBe('Failed to fetch transactions'));
      expect(ids(result)).toEqual(names(1, 20));
      expect(result.current.hasMore).toBe(true);
      expect(result.current.loading).toBe(false);

      rerender({ k: 2, month: 10 });
      await waitFor(() => expect(result.current.error).toBeNull());
      expect(lastUrl()).toMatch(/limit=20&.*page=1$/);
    });

    it('Load more after a failed refresh reloads from the top, so shifted rows are not skipped or repeated', async () => {
      const { result, rerender } = render();
      await waitFor(() => expect(result.current.transactions).toHaveLength(10));
      server = server.filter((id) => id !== 't3');
      failNext();
      rerender({ k: 1, month: 10 });
      await waitFor(() => expect(result.current.error).toBe('Failed to fetch transactions'));
      act(() => result.current.loadMore());
      await waitFor(() => expect(ids(result)).toEqual(names(1, 21).filter((id) => id !== 't3')));
      act(() => result.current.loadMore()); // back to appending
      await waitFor(() => expect(ids(result)).toEqual(names(1, 25).filter((id) => id !== 't3')));
      expect(lastUrl()).toMatch(/limit=10&.*page=3$/);
    });

    it('is loading from the first render of another query', async () => {
      const seen: boolean[] = [];
      const { result, rerender } = renderHook(({ month }) => {
        const value = useTransactions({ limit: 10, month, year: 2026 });
        if (month === 9) seen.push(value.loading);
        return value;
      }, { initialProps: { month: 10 } });
      await waitFor(() => expect(result.current.loading).toBe(false));
      rerender({ month: 9 });
      expect(seen[0]).toBe(true);
      await waitFor(() => expect(result.current.loading).toBe(false));
    });

    it('a failed load of another month does not keep the old rows', async () => {
      const { result, rerender } = await renderTwoPages();
      failNext();
      rerender({ k: 0, month: 9 });
      await waitFor(() => expect(result.current.error).toBe('Failed to fetch transactions'));
      expect(ids(result)).toEqual([]);
    });

    it('an offline refresh keeps the rows; the cache holds only the first page', async () => {
      const { result, rerender } = await renderTwoPages();
      rerender({ k: 1, month: 10 });
      await waitFor(() => expect(result.current.loading).toBe(false));
      const cache = JSON.parse(localStorage.getItem('finance-app-offline-data')!);
      const keys = Object.keys(cache).filter((k) => k.startsWith('transactions?'));
      expect(keys).toHaveLength(1);
      expect(keys[0]).toContain('limit=10&');
      expect(cache[keys[0]]).toHaveLength(10);

      act(() => { window.dispatchEvent(new Event('offline')); });
      rerender({ k: 2, month: 10 });
      await waitFor(() => expect(result.current.loading).toBe(false));
      expect(ids(result)).toEqual(names(1, 20));
      expect(result.current.hasMore).toBe(true);
    });

    it('a refresh during Load more brings the extra page along', async () => {
      const { result, rerender } = render();
      await waitFor(() => expect(result.current.transactions).toHaveLength(10));
      const releaseMore = holdNext();
      act(() => result.current.loadMore());
      expect(result.current.loadingMore).toBe(true);
      server = ['t0', ...server];
      rerender({ k: 1, month: 10 });
      await waitFor(() => expect(ids(result)).toEqual(names(0, 19)));
      expect(result.current.loadingMore).toBe(false);
      await releaseMore();
      expect(ids(result)).toEqual(names(0, 19));
      expect(result.current.loadingMore).toBe(false);
    });

    it('Load more during a refresh does not drop the refresh', async () => {
      const { result, rerender } = render();
      await waitFor(() => expect(result.current.transactions).toHaveLength(10));
      server = server.filter((id) => id !== 't3');
      const releaseRefresh = holdNext();
      rerender({ k: 1, month: 10 });
      expect(result.current.loading).toBe(true);
      act(() => result.current.loadMore());
      await waitFor(() => expect(ids(result)).toEqual(names(1, 21).filter((id) => id !== 't3')));
      await releaseRefresh();
      expect(ids(result)).toEqual(names(1, 21).filter((id) => id !== 't3'));
      expect(result.current.loading).toBe(false);
      expect(result.current.loadingMore).toBe(false);
    });

    it('changing month during Load more leaves nothing stuck', async () => {
      const { result, rerender } = render();
      await waitFor(() => expect(result.current.transactions).toHaveLength(10));
      const releaseMore = holdNext();
      act(() => result.current.loadMore());
      rerender({ k: 0, month: 9 });
      await waitFor(() => expect(result.current.loading).toBe(false));
      await releaseMore();
      expect(result.current.transactions).toHaveLength(10);
      expect(result.current.loadingMore).toBe(false);
    });
  });
});
