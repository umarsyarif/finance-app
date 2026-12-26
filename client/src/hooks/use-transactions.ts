import { useState, useEffect, useMemo, useRef } from 'react';
import axios from '@/lib/axios';
import { Transaction } from '@/components/finance/transactions-list';
import { useOffline } from '@/hooks/use-offline';
import { getStartOfMonth, getEndOfMonth } from '@/lib/date-utils';
import { toast } from 'sonner';

export interface ApiTransaction {
  id: string;
  walletId: string;
  categoryId: string;
  amount: number;
  description: string | null;
  note?: string | null;
  date: string;
  createdAt: string;
  wallet: {
    id: string;
    userId: string;
    name: string;
    currency: string;
    balance: number;
    createdAt: string;
  };
  category: {
    id: string;
    userId: string;
    name: string;
    type: 'INCOME' | 'EXPENSE';
    icon?: string | null;
    createdAt: string;
  };
  transferId: string | null;
  transfer: Transaction['transfer'];
}

// Deleted since the app opened. Lists leave these out at once, without waiting for their refresh (or a connection).
export const deletedIds = new Set<string>();

// This row and, for a transfer, both of its rows
export const sidesOf = (t: Transaction): string[] => [t.id, ...(t.transfer?.transactions ?? []).map((side) => side.id)];

// What the last saves returned, until a list has loaded the row again: a list whose refresh failed still holds the old one
export const savedRows = new Map<string, Transaction>();

const MAX_LIMIT = 1000; // the server's largest page

export function toTransaction(api: ApiTransaction): Transaction {
  return {
    id: api.id,
    userId: api.wallet.userId,
    description: api.description,
    note: api.note,
    date: api.date,
    amount: api.amount,
    type: api.category.type,
    walletId: api.walletId,
    categoryId: api.categoryId,
    wallet: { id: api.wallet.id, name: api.wallet.name, currency: api.wallet.currency },
    category: { id: api.category.id, name: api.category.name, icon: api.category.icon },
    transferId: api.transferId,
    transfer: api.transfer,
  };
}

// What PATCH /api/transfers/:id returns
export interface ApiTransfer {
  id: string;
  date: string;
  note: string | null;
  from: ApiTransferSide;
  to: ApiTransferSide;
}
interface ApiTransferSide { transactionId: string; amount: number; walletId: string; walletName: string; currency: string }

// A transfer's row after a save of the transfer, seen from the same side. The title follows transfer.service.ts.
export function savedTransferRow(row: Transaction, { id, date, note, from, to }: ApiTransfer): Transaction {
  const mine = row.id === from.transactionId ? from : to;
  const wallet = (side: ApiTransferSide) => ({ id: side.walletId, name: side.walletName, currency: side.currency });
  return {
    ...row,
    date,
    description: note ?? (mine === from ? `Transfer to ${to.walletName}` : `Transfer from ${from.walletName}`),
    amount: mine.amount,
    walletId: mine.walletId,
    wallet: wallet(mine),
    transfer: { id, note, transactions: [from, to].map((side) => ({ id: side.transactionId, amount: side.amount, wallet: wallet(side) })) },
  };
}

interface UseTransactionsOptions {
  limit?: number;
  walletId?: string;
  walletIds?: string[]; // sent as walletIds=a,b (ignored if walletId is also given)
  enabled?: boolean; // false = no request, loading stays true
  categoryId?: string;
  month?: number;
  year?: number;
  refreshKey?: number; // change to force a refetch (e.g. after the global Add sheet saves)
}

interface UseTransactionsReturn {
  transactions: Transaction[];
  loading: boolean;
  error: string | null;
  refetch: () => void;
  loadMore: () => void;
  loadingMore: boolean;
  hasMore: boolean;
  totalCount: number;
}

export function useTransactions(options: UseTransactionsOptions = {}): UseTransactionsReturn {
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [totalCount, setTotalCount] = useState(0);

  const { limit = 10, walletId, walletIds, enabled = true, categoryId, month, year, refreshKey } = options;
  const { isOnline, saveOfflineData, getOfflineData } = useOffline();
  const latestRequest = useRef(0);
  // The query whose result is in state and how many pages of it (0: it failed, no rows). outdated: a refresh of it failed
  const shown = useRef({ query: '', pages: 0, outdated: false });
  const inFlight = useRef({ refresh: false, more: false });

  const query = new URLSearchParams({ limit: limit.toString() });
  if (walletId) query.append('walletId', walletId);
  else if (walletIds && walletIds.length > 0) query.append('walletIds', walletIds.join(','));
  if (categoryId) query.append('categoryId', categoryId);
  if (month && year) {
    // Send the month as exact instants in the browser's timezone, so the server's timezone doesn't matter
    query.append('startDate', getStartOfMonth(year, month).toISOString());
    query.append('endDate', getEndOfMonth(year, month).toISOString());
  }
  const cacheKey = `transactions?${query.toString()}`;

  const fetchTransactions = async (more = false) => {
    const sameQuery = shown.current.query === cacheKey && shown.current.pages > 0;
    // A refresh and "Load more" that overlap become one refresh with the extra page, so neither gets lost.
    // Same after a failed refresh: the next page may have shifted against the outdated rows
    const append = more && sameQuery && !inFlight.current.refresh && !shown.current.outdated;
    const wantsMore = sameQuery && (more || inFlight.current.more);
    let pages = sameQuery ? shown.current.pages + (wantsMore ? 1 : 0) : 1;
    // ponytail: past 1000 rows a refresh shortens the list to 1000 (Load more gets the rest); fetch in chunks if a month ever has that many
    if (!append) pages = Math.max(1, Math.min(pages, Math.floor(MAX_LIMIT / limit)));
    // Only the newest request may write state, so a slow older query (e.g. a wallet swiped past) can't overwrite a newer one
    const request = ++latestRequest.current;
    const stale = () => request !== latestRequest.current;
    inFlight.current = { refresh: !append, more: wantsMore };
    const deletedBefore = [...deletedIds];
    try {
      setLoadingMore(wantsMore);
      if (!append) setLoading(true);
      setError(null);

      // Offline: keep the rows on screen, or show what was cached for this exact query (first page only)
      if (!isOnline && !append) {
        if (sameQuery) {
          shown.current.outdated = true;
          return;
        }
        const cachedTransactions = getOfflineData(cacheKey);
        if (cachedTransactions && cachedTransactions.length > 0) {
          setTransactions(cachedTransactions);
          setTotalCount(cachedTransactions.length);
          setHasMore(false);
          shown.current = { query: cacheKey, pages: 1, outdated: true };
          return;
        }
      }

      const params = new URLSearchParams(query);
      if (!append) params.set('limit', String(pages * limit));
      const response = await axios.get(`/api/transactions?${params.toString()}&page=${append ? pages : 1}`);
      if (stale()) return;
      const { data } = response.data;

      const transformedTransactions: Transaction[] = data.transactions.map(toTransaction);

      transformedTransactions.flatMap(sidesOf).forEach((id) => savedRows.delete(id));
      // Deleted before this request, and there again: an Undo was saved, but its answer got lost
      const loaded = new Set(transformedTransactions.map((t) => t.id));
      deletedBefore.filter((id) => loaded.has(id)).forEach((id) => deletedIds.delete(id));
      setTransactions((prev) => (append ? [...prev, ...transformedTransactions] : transformedTransactions));
      shown.current = { query: cacheKey, pages, outdated: false };
      setTotalCount(data.pagination?.total || 0);
      setHasMore(pages * limit < (data.pagination?.total || 0));

      if (!append) {
        saveOfflineData(cacheKey, transformedTransactions.slice(0, limit));
      }
    } catch (err: any) {
      if (stale()) return;
      console.error('Failed to fetch transactions:', err);
      if (append) {
        toast.error(err.response?.data?.message || 'Failed to load more transactions');
        return;
      }
      const message = err.response?.data?.message || 'Failed to fetch transactions';
      if (sameQuery && transactions.length > 0) {
        // A failed refresh keeps the rows already on screen
        shown.current.outdated = true;
        setError(message);
        return;
      }

      // Fall back to what was cached for this exact query
      const cachedTransactions = getOfflineData(cacheKey);
      if (cachedTransactions && cachedTransactions.length > 0) {
        setTransactions(cachedTransactions);
        setTotalCount(cachedTransactions.length);
        setHasMore(false);
        shown.current = { query: cacheKey, pages: 1, outdated: true };
        setError('Using cached data - some information may be outdated');
      } else {
        // Don't keep showing the previous query's rows (e.g. last month's) under this one
        setTransactions([]);
        setTotalCount(0);
        setHasMore(false);
        shown.current = { query: cacheKey, pages: 0, outdated: true };
        setError(message);
      }
    } finally {
      if (!stale()) {
        inFlight.current = { refresh: false, more: false };
        setLoading(false);
        setLoadingMore(false);
      }
    }
  };

  useEffect(() => {
    if (!enabled) return;
    fetchTransactions();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cacheKey, refreshKey, enabled]);

  const shownTransactions = useMemo(
    () => transactions.filter((t) => !deletedIds.has(t.id)),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- refreshKey: a delete changes it
    [transactions, refreshKey],
  );

  return {
    transactions: shownTransactions,
    // Also true in the render where the query just changed, before its request starts
    loading: loading || shown.current.query !== cacheKey,
    error,
    refetch: () => { fetchTransactions(); },
    loadMore: () => { fetchTransactions(true); },
    loadingMore,
    hasMore,
    totalCount,
  };
}
