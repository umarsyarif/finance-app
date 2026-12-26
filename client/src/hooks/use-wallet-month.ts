import { useEffect, useState } from 'react';
import axios from '@/lib/axios';
import { getStartOfMonth, getEndOfMonth } from '@/lib/date-utils';

export type MonthStats = { income: number; expense: number };
type ByWallet = Record<string, MonthStats | 'failed' | undefined>;

// One month's income and expense per wallet.
// undefined: not loaded yet. 'failed': could not be loaded, and nothing older for this month is known.
export function useWalletMonth(wallets: { id: string }[], period: Date): ByWallet {
  const month = `${period.getFullYear()}-${period.getMonth()}`;
  const [loaded, setLoaded] = useState<{ month: string; stats: ByWallet }>({ month, stats: {} });

  useEffect(() => {
    let ignore = false;
    const params = {
      startDate: getStartOfMonth(period.getFullYear(), period.getMonth() + 1).toISOString(),
      endDate: getEndOfMonth(period.getFullYear(), period.getMonth() + 1).toISOString(),
      limit: 1000,
    };
    Promise.all(
      wallets.map(async (wallet) => {
        try {
          const { data } = await axios.get('/api/transactions', { params: { ...params, walletId: wallet.id } });
          const totals: MonthStats = { income: 0, expense: 0 };
          for (const t of data.data.transactions) {
            if (t.transferId) continue; // transfers are neither income nor expense
            if (t.category.type === 'INCOME') totals.income += t.amount;
            else totals.expense += t.amount;
          }
          return [wallet.id, totals] as const;
        } catch {
          return [wallet.id, undefined] as const;
        }
      })
    ).then((entries) => {
      if (ignore) return;
      setLoaded((last) => ({
        month,
        stats: Object.fromEntries(entries.map(([id, totals]) => [id, totals ?? (last.month === month ? last.stats[id] : undefined) ?? 'failed'])),
      }));
    });
    return () => { ignore = true; };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wallets, month]);

  return loaded.month === month ? loaded.stats : {};
}
