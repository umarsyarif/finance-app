import { useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { ArrowLeftRight, Search, X } from 'lucide-react';
import { FilterChips } from './filter-chips';
import { MonthSwitcher } from './month-switcher';
import { PillButton } from '@/components/page-header';
import { cn } from '@/lib/utils';
import { useAppNavigate } from '@/hooks/use-app-navigate';
import { useTransactions } from '@/hooks/use-transactions';
import { formatAmount } from '@/lib/format-utils';
import { CategoryIcon } from './category-icon';
import { DayListSkeleton, Loading } from '@/components/skeletons';

export interface Transaction {
  id: string;
  userId?: string; // whose it is; missing on rows cached before this field existed
  description: string | null; // the title: the API's name for it
  note?: string | null; // missing on rows cached before notes existed
  date: string;
  amount: number;
  type: 'INCOME' | 'EXPENSE';
  walletId: string;
  categoryId: string;
  wallet?: {
    id: string;
    name: string;
    currency: string;
  };
  category?: {
    id: string;
    name: string;
    icon?: string | null;
  };
  transferId?: string | null;
  transfer?: {
    id: string;
    note: string | null;
    transactions: { id: string; amount: number; wallet: { id: string; name: string; currency: string } }[];
  } | null;
}

// The other side of a transfer row (undefined for ordinary rows)
export const counterpart = (t: Transaction) => t.transfer?.transactions.find((x) => x.id !== t.id);

export type TypeFilter = 'ALL' | 'INCOME' | 'EXPENSE';

const time = (iso: string) => new Date(iso).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
const shortDate = (iso: string) => new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });

export const transactionTitle = (t: Transaction) => t.description || t.category?.name || '';

export function TransactionTile({ transaction, className }: { transaction: Transaction; className?: string }) {
  return (
    <span aria-hidden className={cn('flex size-12 shrink-0 items-center justify-center rounded-[14px] bg-muted text-base font-semibold', className)}>
      {transaction.transferId ? <ArrowLeftRight className="size-5" /> : <CategoryIcon icon={transaction.category?.icon} name={transaction.category?.name} />}
    </span>
  );
}

// Row from DESIGN.md "Transaction Row": tile, title + meta, signed amount
export function TransactionRow({ transaction, onClick, showDate = false }: {
  transaction: Transaction;
  onClick: () => void;
  showDate?: boolean;
}) {
  const income = transaction.type === 'INCOME';
  const isTransfer = Boolean(transaction.transferId);
  const when = showDate ? `${shortDate(transaction.date)}, ${time(transaction.date)}` : time(transaction.date);
  return (
    <button
      type="button"
      onClick={onClick}
      data-press="row"
      className="flex w-full active:shadow-[-12px_0_0_var(--secondary),12px_0_0_var(--secondary)] items-center gap-3 py-3 text-left transition-colors hover:bg-muted/40 focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-ring"
    >
      <TransactionTile transaction={transaction} />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[15px] font-semibold">{transactionTitle(transaction)}</span>
        <span className="block truncate text-xs text-muted-foreground">{isTransfer ? 'Transfer' : transaction.category?.name} · {when}</span>
      </span>
      <span className={cn('shrink-0 text-[15px] font-bold tabular-nums', isTransfer ? 'text-foreground' : income ? 'text-income' : 'text-expense')}>
        {formatAmount(transaction.amount, transaction.type, transaction.wallet?.currency)}
      </span>
    </button>
  );
}

// A card of rows separated by inset hairlines; never nested in another card
export function RowsCard({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <div className={cn('rounded-[24px] bg-card px-5 py-1 shadow-resting [&>*+*]:border-t [&>*+*]:border-border', className)}>
      {children}
    </div>
  );
}

export function typeCounts(transactions: Transaction[]) {
  const plain = transactions.filter((t) => !t.transferId);
  const income = plain.filter((t) => t.type === 'INCOME').length;
  return { ALL: transactions.length, INCOME: income, EXPENSE: plain.length - income };
}

// Income minus expense, without transfers; null when there is nothing else
export function dayTotal(rows: Transaction[]): number | null {
  const plain = rows.filter((t) => !t.transferId);
  return plain.length === 0 ? null : plain.reduce((sum, t) => sum + (t.type === 'INCOME' ? t.amount : -t.amount), 0);
}

export const typeOptions = (counts: Record<TypeFilter, number>) => [
  { value: 'ALL' as const, label: 'All', count: counts.ALL },
  { value: 'INCOME' as const, label: 'Income', count: counts.INCOME },
  { value: 'EXPENSE' as const, label: 'Expense', count: counts.EXPENSE },
];

interface TransactionsListProps {
  walletId?: string;
  month: number;
  year: number;
  currentDate: Date;
  onMonthChange: (date: Date) => void;
  limit?: number;
  refreshKey?: number;
}

// The Transactions page body: month switcher, search, type chips, rows grouped by day
export function TransactionsList({ walletId, month, year, currentDate, onMonthChange, limit = 100, refreshKey }: TransactionsListProps) {
  const { go } = useAppNavigate();
  const { transactions, loading, error, refetch, loadMore, loadingMore, hasMore } = useTransactions({ limit, month, year, refreshKey, walletId });
  // A refresh keeps the list on screen; another wallet or month is different data, so it gets the skeleton
  const listKey = `${walletId}-${year}-${month}`;
  const shownKey = useRef<string | null>(null);
  if (!loading) shownKey.current = error && transactions.length === 0 ? null : listKey; // after an error, Try again shows it too
  const [query, setQuery] = useState('');
  const [type, setType] = useState<TypeFilter>('ALL');
  const [searching, setSearching] = useState(false);
  const searchField = useRef<HTMLInputElement>(null);
  const searchIcon = useRef<HTMLButtonElement>(null);
  // Focus inside the tap: iOS opens the keyboard for nothing later
  const openSearch = () => {
    flushSync(() => setSearching(true));
    searchField.current?.focus();
  };
  const closeSearch = () => {
    flushSync(() => { setQuery(''); setSearching(false); });
    searchIcon.current?.focus();
  };

  const searched = useMemo(() => {
    const q = query.trim().toLowerCase();
    return q
      ? transactions.filter((t) => `${t.description ?? ''} ${t.note ?? ''} ${t.category?.name ?? ''}`.toLowerCase().includes(q))
      : transactions;
  }, [transactions, query]);
  const visible = type === 'ALL' ? searched : searched.filter((t) => t.type === type && !t.transferId);

  // Group by local calendar day, newest first (API order)
  const days = useMemo(() => {
    const groups = new Map<string, Transaction[]>();
    for (const t of visible) {
      const key = new Date(t.date).toDateString();
      groups.set(key, [...(groups.get(key) ?? []), t]);
    }
    return [...groups.entries()];
  }, [visible]);

  // More of this day's rows may still be to load, so its total is not known
  const partialDay = hasMore && transactions.length > 0 ? new Date(transactions[transactions.length - 1].date).toDateString() : null;
  const totalLabel = (key: string, rows: Transaction[]) => {
    const total = key === partialDay ? null : dayTotal(rows);
    return total === null ? null : formatAmount(total, total > 0 ? 'INCOME' : total < 0 ? 'EXPENSE' : null, rows[0].wallet?.currency);
  };

  const dayLabel = (key: string) => {
    const d = new Date(key);
    const today = new Date();
    const yesterday = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 1);
    const label = d.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });
    if (d.toDateString() === today.toDateString()) return `Today, ${shortDate(key)}`;
    if (d.toDateString() === yesterday.toDateString()) return `Yesterday, ${shortDate(key)}`;
    return label;
  };

  return (
    <div className="space-y-6">
      {searching ? (
        <div className="flex h-[52px] items-center rounded-[20px] bg-card pr-1 shadow-resting focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-ring">
          <label className="flex h-full min-w-0 flex-1 items-center gap-3 pl-[18px]">
            <Search aria-hidden className="size-[18px] shrink-0 text-muted-foreground" />
            <input
              ref={searchField}
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Escape') { e.preventDefault(); closeSearch(); } }}
              placeholder="Search this month"
              aria-label="Search this month"
              className="h-full min-w-0 flex-1 bg-transparent text-[15px] outline-none placeholder:text-muted-foreground [&::-webkit-search-cancel-button]:hidden"
            />
          </label>
          <button type="button" aria-label="Close search" onClick={closeSearch} className="flex size-11 shrink-0 items-center justify-center rounded-full hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring">
            <X className="size-5" />
          </button>
        </div>
      ) : (
        <div className="flex items-center gap-3">
          <div className="min-w-0 flex-1"><MonthSwitcher date={currentDate} onChange={onMonthChange} /></div>
          <button ref={searchIcon} type="button" aria-label="Search this month" onClick={openSearch} className="flex size-[52px] shrink-0 items-center justify-center rounded-full bg-card shadow-resting hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring">
            <Search className="size-5" />
          </button>
        </div>
      )}

      <FilterChips label="Transaction type" options={typeOptions(typeCounts(searched))} value={type} onChange={setType} />

      {loading && shownKey.current !== listKey ? (
        <Loading><DayListSkeleton /></Loading>
      ) : error && transactions.length === 0 ? (
        <div className="space-y-4 py-8 text-center">
          <p className="text-expense">{error}</p>
          <PillButton onClick={refetch}>Try again</PillButton>
        </div>
      ) : (
        <div className="space-y-6">
          {days.length === 0 && (
            <p className="py-12 text-center text-muted-foreground">
              {transactions.length === 0 ? 'No transactions this month.' : 'Nothing matches.'}
            </p>
          )}
          {days.map(([key, rows]) => {
            const total = totalLabel(key, rows);
            return (
              <section key={key}>
                <div className="sticky top-0 z-10 -mx-6 flex justify-between bg-background px-7 pt-1 pb-2 text-xs font-medium text-muted-foreground">
                  <h2 className="uppercase tracking-wide">{dayLabel(key)}</h2>
                  {total && <span className="tabular-nums">{total}</span>}
                </div>
                <RowsCard>
                  {rows.map((t) => <TransactionRow key={t.id} transaction={t} onClick={() => go(`/transactions/${t.id}`, { transaction: t })} />)}
                </RowsCard>
              </section>
            );
          })}
          {hasMore && (
            <PillButton className="w-full justify-center" onClick={loadMore} disabled={loadingMore}>
              {loadingMore ? 'Loading…' : 'Load more'}
            </PillButton>
          )}
          {error && <p className="text-center text-sm text-muted-foreground">{error}</p>}
        </div>
      )}
    </div>
  );
}
