import { useCallback, useEffect, useRef, useState } from 'react';
import { AxiosError } from 'axios';
import axios from '@/lib/axios';

export interface AppNotification {
  id: string;
  kind: 'NUDGE' | 'BILL' | 'SHORTCUT_SAVED' | 'MONTHLY_SUMMARY';
  title: string;
  body: string;
  url: string;
  readAt: string | null;
  createdAt: string;
}

type Page = { notifications: AppNotification[]; nextCursor: string | null; unreadCount: number };

// refreshKey: change to refetch the newest page (older loaded pages stay)
export function useNotifications(refreshKey = 0) {
  const [{ items, cursor }, setList] = useState<{ items: AppNotification[]; cursor: string | null }>({ items: [], cursor: null });
  const [unreadCount, setUnreadCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const latestRefresh = useRef(0);

  const fail = (err: unknown) => setError((err instanceof AxiosError && err.response?.data?.message) || "Couldn't load notifications");

  const refresh = async () => {
    // Only the newest refresh may write state, so a slow older one can't bring back outdated rows
    const request = ++latestRefresh.current;
    const stale = () => request !== latestRefresh.current;
    try {
      const { data } = await axios.get('/api/notifications');
      if (stale()) return;
      const { notifications, nextCursor, unreadCount: unread }: Page = data.data;
      const received = new Set(notifications.map((i) => i.id));
      setList((prev) => {
        // Keep the loaded rows below the last one received. Nothing in common means rows in between may be
        // missing, and no next page means nothing older exists: both start over from this page.
        const lastShared = nextCursor ? prev.items.map((i) => received.has(i.id)).lastIndexOf(true) : -1;
        const older = lastShared < 0 ? [] : prev.items.slice(lastShared + 1);
        return { items: [...notifications, ...older], cursor: older.length > 0 ? prev.cursor : nextCursor };
      });
      setUnreadCount(unread);
      setError(null);
    } catch (err) {
      if (!stale()) fail(err);
    } finally {
      if (!stale()) setLoading(false);
    }
  };

  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { refresh(); }, [refreshKey]);

  const loadingMore = useRef(false);
  const loadMore = useCallback(async () => {
    if (!cursor || loadingMore.current) return;
    loadingMore.current = true;
    try {
      const { data } = await axios.get('/api/notifications', { params: { cursor } });
      const { notifications, nextCursor, unreadCount: unread }: Page = data.data;
      // Dropped when a refresh started the list over meanwhile: this page no longer follows the last row
      setList((prev) => (prev.cursor === cursor ? { items: [...prev.items, ...notifications], cursor: nextCursor } : prev));
      setUnreadCount(unread);
      setError(null);
    } catch (err) {
      fail(err);
    } finally {
      loadingMore.current = false;
    }
  }, [cursor]);

  const markRead = useCallback(async (ids: string[] | 'all') => {
    const { data } = await axios.post('/api/notifications/read', ids === 'all' ? { all: true } : { ids });
    const now = new Date().toISOString();
    setList((prev) => ({ ...prev, items: prev.items.map((i) => (ids === 'all' || ids.includes(i.id)) && !i.readAt ? { ...i, readAt: now } : i) }));
    setUnreadCount(data.data.unreadCount);
  }, []);

  return { items, unreadCount, loading, error, hasMore: cursor !== null, loadMore, markRead };
}
