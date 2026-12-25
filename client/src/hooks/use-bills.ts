import { useCallback, useEffect, useRef, useState } from 'react';
import { isAxiosError } from 'axios';
import axios from '@/lib/axios';

export interface Bill {
  id: string;
  name: string;
  amount: number;
  currency: 'KRW' | 'IDR';
  walletId: string | null;
  categoryId: string | null;
  dayOfMonth: number;
  remindDaysBefore: 0 | 1 | 3;
  active: boolean;
  createdAt: string;
  wallet: { id: string; name: string } | null;
  category: { id: string; name: string } | null;
}

// refreshKey: change to refetch; the bills already loaded stay meanwhile
export function useBills(refreshKey = 0) {
  const [bills, setBills] = useState<Bill[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const latestRequest = useRef(0);

  const refetch = useCallback(async () => {
    // Only the newest request may write state
    const request = ++latestRequest.current;
    const stale = () => request !== latestRequest.current;
    try {
      const res = await axios.get('/api/bills');
      if (stale()) return;
      setBills(res.data.data.bills);
      setError(null);
    } catch (err) {
      if (!stale()) setError((isAxiosError(err) && err.response?.data?.message) || "Couldn't load bills");
    } finally {
      if (!stale()) setLoading(false);
    }
  }, []);

  useEffect(() => { refetch(); }, [refetch, refreshKey]);

  return { bills, loading, error, refetch };
}
