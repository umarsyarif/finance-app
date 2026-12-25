import { describe, it, expect, vi } from 'vitest';
import { renderHook, act, waitFor } from '@testing-library/react';
import axios from '@/lib/axios';
import { useNotifications } from '@/hooks/use-notifications';

vi.mock('@/lib/axios', () => ({ default: { get: vi.fn(), post: vi.fn() } }));

describe('useNotifications', () => {
  it('fetches one extra page when loadMore is called twice before it resolves', async () => {
    const page = (nextCursor: string | null) => ({ data: { data: { notifications: [], nextCursor, unreadCount: 0 } } });
    vi.mocked(axios.get).mockResolvedValueOnce(page('c1'));
    const { result } = renderHook(() => useNotifications());
    await waitFor(() => expect(result.current.hasMore).toBe(true));
    let release: (v: unknown) => void = () => {};
    vi.mocked(axios.get).mockReturnValueOnce(new Promise((r) => { release = r; }) as never);
    await act(async () => { result.current.loadMore(); result.current.loadMore(); });
    expect(axios.get).toHaveBeenCalledTimes(2);
    await act(async () => { release(page(null)); });
  });

  describe('refresh', () => {
    const page = (ids: string[], nextCursor: string | null) =>
      ({ data: { data: { notifications: ids.map((id) => ({ id, readAt: null })), nextCursor, unreadCount: 0 } } });
    const hold = () => {
      let settle: (v: unknown) => void = () => {};
      vi.mocked(axios.get).mockReturnValueOnce(new Promise((r) => { settle = r; }) as never);
      return (v: unknown) => act(async () => settle(v));
    };
    const render = async (first: ReturnType<typeof page>) => {
      vi.mocked(axios.get).mockReset().mockResolvedValueOnce(first);
      const view = renderHook(({ k }) => useNotifications(k), { initialProps: { k: 0 } });
      await waitFor(() => expect(view.result.current.loading).toBe(false));
      return { ...view, ids: () => view.result.current.items.map((i) => i.id) };
    };

    it('starts over when so many are new that a gap would be left', async () => {
      const { ids, rerender, result } = await render(page(['n5', 'n6'], 'n6'));
      vi.mocked(axios.get).mockResolvedValueOnce(page(['n1', 'n2'], 'n2')); // n3 and n4 exist too
      rerender({ k: 1 });
      await waitFor(() => expect(ids()).toEqual(['n1', 'n2']));
      vi.mocked(axios.get).mockResolvedValueOnce(page(['n3', 'n4'], 'n4'));
      await act(async () => result.current.loadMore());
      expect(axios.get).toHaveBeenLastCalledWith('/api/notifications', { params: { cursor: 'n2' } });
      expect(ids()).toEqual(['n1', 'n2', 'n3', 'n4']);
    });

    it('drops older rows the server no longer has', async () => {
      const { ids, rerender, result } = await render(page(['n1', 'n2', 'n3'], 'n3'));
      vi.mocked(axios.get).mockResolvedValueOnce(page(['n1', 'n2'], null));
      rerender({ k: 1 });
      await waitFor(() => expect(ids()).toEqual(['n1', 'n2']));
      expect(result.current.hasMore).toBe(false);
    });

    it('a failed refresh keeps the rows', async () => {
      const { ids, rerender, result } = await render(page(['n1', 'n2'], 'n2'));
      vi.mocked(axios.get).mockRejectedValueOnce(new Error('down'));
      rerender({ k: 1 });
      await waitFor(() => expect(result.current.error).toBe("Couldn't load notifications"));
      expect(ids()).toEqual(['n1', 'n2']);
      expect(result.current.hasMore).toBe(true);
    });

    it('overlapping refreshes and pages give no duplicate, missing or outdated rows', async () => {
      const { ids, rerender, result } = await render(page(['n3', 'n4'], 'n4'));
      const firstRefresh = hold();
      rerender({ k: 1 });
      const more = hold();
      act(() => { result.current.loadMore(); });
      const secondRefresh = hold();
      rerender({ k: 2 });
      await secondRefresh(page(['n2', 'n3'], 'n3'));
      await firstRefresh(page(['n3', 'n4'], 'n4'));
      await more(page(['n5'], null));
      expect(ids()).toEqual(['n2', 'n3', 'n4', 'n5']);
      expect(result.current.hasMore).toBe(false);
    });

    it('drops an older page that arrives after the list started over', async () => {
      const { ids, rerender, result } = await render(page(['n5', 'n6'], 'n6'));
      const more = hold();
      act(() => { result.current.loadMore(); });
      vi.mocked(axios.get).mockResolvedValueOnce(page(['n1', 'n2'], 'n2'));
      rerender({ k: 1 });
      await waitFor(() => expect(ids()).toEqual(['n1', 'n2']));
      await more(page(['n7'], null));
      expect(ids()).toEqual(['n1', 'n2']);
      expect(result.current.hasMore).toBe(true);
    });
  });
});
