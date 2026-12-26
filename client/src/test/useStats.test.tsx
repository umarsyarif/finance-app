import { renderHook, waitFor, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import axios from '@/lib/axios';
import { useStats } from '@/hooks/use-stats';

vi.mock('@/lib/axios', () => ({ default: { get: vi.fn() } }));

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

describe('useStats', () => {
  beforeEach(() => {
    vi.stubGlobal('localStorage', createMemoryStorage());
    vi.mocked(axios.get).mockReset();
  });

  it('ignores an older query that resolves after a newer one', async () => {
    // Each wallet's requests resolve when its gate opens; the summary's income tags the wallet
    const gates: Record<string, () => void> = {};
    const opened: Record<string, Promise<void>> = {
      old: new Promise((r) => { gates.old = r; }),
      new: new Promise((r) => { gates.new = r; }),
    };
    vi.mocked(axios.get).mockImplementation(async (url: string) => {
      const wallet = url.includes('walletIds=old') ? 'old' : 'new';
      await opened[wallet];
      const income = wallet === 'old' ? 1 : 2;
      return { data: { data: url.includes('monthly-summary') ? { income, expense: 0, balance: income, month: 1, year: 2026 } : [] } };
    });

    const { result, rerender } = renderHook((p: { walletIds: string[] }) => useStats({ walletIds: p.walletIds }), {
      initialProps: { walletIds: ['old'] },
    });
    rerender({ walletIds: ['new'] });

    await act(async () => { gates.new(); });
    await waitFor(() => expect(result.current.loading).toBe(false));
    await act(async () => { gates.old(); await new Promise((r) => setTimeout(r, 20)); });

    expect(result.current.monthlySummary?.income).toBe(2);
    expect(result.current.loading).toBe(false);
  });

  // Answers with the start month in the query, once `gate` is open
  const byMonth = (gate: () => Promise<void> = async () => {}) => vi.mocked(axios.get).mockImplementation(async (url: string) => {
    await gate();
    const month = new Date(new URLSearchParams(url.split('?')[1]).get('startDate')!).getMonth() + 1;
    return { data: { data: url.includes('monthly-summary') ? { income: month, expense: 0, balance: month, month, year: 2026 } : [] } };
  });
  const october = { startDate: '2026-10-01', endDate: '2026-10-31' };

  it('is loading from the first render of another month', async () => {
    byMonth();
    const renders: ReturnType<typeof useStats>[] = [];
    const { rerender } = renderHook((p: Parameters<typeof useStats>[0]) => { const r = useStats(p); renders.push(r); return r; }, { initialProps: october });
    await waitFor(() => expect(renders.at(-1)).toMatchObject({ loading: false, monthlySummary: { income: 10 } }));
    renders.length = 0;
    rerender({ startDate: '2026-11-01', endDate: '2026-11-30' });
    expect(renders[0]).toMatchObject({ loading: true });
    await waitFor(() => expect(renders.at(-1)).toMatchObject({ loading: false, monthlySummary: { income: 11 } }));
    // Never the old numbers as if they were the new month's
    expect(renders.filter((r) => !r.loading && r.monthlySummary?.income === 10)).toEqual([]);
  });

  it('stops loading when another month fails', async () => {
    byMonth();
    const { result, rerender } = renderHook((p: Parameters<typeof useStats>[0]) => useStats(p), { initialProps: october });
    await waitFor(() => expect(result.current.loading).toBe(false));
    vi.mocked(axios.get).mockRejectedValue(new Error('down'));
    vi.spyOn(console, 'error').mockImplementationOnce(() => {});
    rerender({ startDate: '2026-11-01', endDate: '2026-11-30' });
    await waitFor(() => expect(result.current).toMatchObject({ loading: false, monthlySummary: null, error: 'Failed to fetch statistics' }));
  });

  it('a refresh of the same month keeps its numbers', async () => {
    byMonth();
    const { result, rerender } = renderHook((p: Parameters<typeof useStats>[0]) => useStats(p), { initialProps: { ...october, refreshKey: 0 } });
    await waitFor(() => expect(result.current.loading).toBe(false));
    byMonth(() => new Promise(() => {}));
    rerender({ ...october, refreshKey: 1 });
    expect(result.current.monthlySummary?.income).toBe(10);
  });
});
