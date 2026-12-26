import { useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';
import { WalletCards } from '@/components/finance/wallet-cards';
import { RowsCard, TransactionRow } from '@/components/finance/transactions-list';
import { MonthSwitcher } from '@/components/finance/month-switcher';
import { CurrencyToggle } from '@/components/finance/currency-toggle';
import { CurrencySummary } from '@/components/finance/currency-summary';
import { YearChart } from '@/components/finance/year-chart';
import { PageTitle, PillButton } from '@/components/page-header';
import { NotificationBell } from '@/components/notification-bell';
import { useAppShell } from '@/components/app-layout';
import { useAppNavigate } from '@/hooks/use-app-navigate';
import { useWallets } from '@/hooks/use-wallets';
import { useTransactions } from '@/hooks/use-transactions';
import { useStats } from '@/hooks/use-stats';
import { currenciesOf, resolveCurrency, resolveWalletId } from '@/lib/selection';
import { formatAmount } from '@/lib/format-utils';
import { formatDateForDateInput, getStartOfMonth, getEndOfMonth } from '@/lib/date-utils';
import { Bone, ChartSkeleton, Loading, RowsSkeleton, SummarySkeleton, TotalSkeleton, WalletCardSkeleton } from '@/components/skeletons';

const LATEST = 5;

// Home: one currency at a time (toggle), its wallets, newest activity, and the chosen month's summary
export default function Dashboard() {
  const { go } = useAppNavigate();
  const { selectedWalletId, setSelectedWalletId, selectedCurrency, setSelectedCurrency, dataVersion } = useAppShell();
  const { wallets, loading: walletsLoading, error: walletsError, refetch } = useWallets(dataVersion);
  // Notification deep link: ?month=yyyy-mm opens that month, then the param goes away
  const [searchParams, setSearchParams] = useSearchParams();
  const monthParam = searchParams.get('month');
  const [month, setMonth] = useState(() => new Date());
  useEffect(() => {
    if (monthParam === null) return;
    const m = /^(\d{4})-(0[1-9]|1[0-2])$/.exec(monthParam);
    if (m) setMonth(new Date(Number(m[1]), Number(m[2]) - 1, 1));
    const next = new URLSearchParams(searchParams);
    next.delete('month');
    setSearchParams(next, { replace: true });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [monthParam]);

  const currency = resolveCurrency(wallets, selectedCurrency);
  const inCurrency = wallets.filter((w) => w.currency === currency);
  const walletIds = inCurrency.map((w) => w.id);
  const ready = walletIds.length > 0;
  const total = inCurrency.reduce((sum, w) => sum + Number(w.balance), 0);

  const { transactions: latest, loading: latestLoading, error: latestError, refetch: refetchLatest } = useTransactions({ walletIds, limit: LATEST, refreshKey: dataVersion, enabled: ready });
  // A refresh keeps Latest on screen, also when it is empty; only another currency gets the skeleton
  const shownLatest = useRef<string | null>(null);
  if (!latestLoading) shownLatest.current = latestError && latest.length === 0 ? null : currency ?? null; // after an error, Try again shows it too

  const y = month.getFullYear();
  const m = month.getMonth() + 1;
  const filters = useMemo(() => ({
    startDate: formatDateForDateInput(getStartOfMonth(y, m)),
    endDate: formatDateForDateInput(getEndOfMonth(y, m)),
    walletIds,
    refreshKey: dataVersion,
    enabled: ready,
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }), [y, m, walletIds.join(','), dataVersion, ready]);
  const { monthlySummary, categoryBreakdown, incomeBreakdown, trendData, loading: statsLoading, error: statsError } = useStats(filters);
  const noStats = !monthlySummary && trendData.length === 0;
  // A refresh keeps the shown numbers; another month or currency is different data, so it gets the skeleton
  const statsKey = `${month.getFullYear()}-${month.getMonth()}-${currency}`;
  const shownStatsKey = useRef<string | null>(null);
  if (!statsLoading) shownStatsKey.current = statsKey;
  const monthLabel = month.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });

  const openWallet = (walletId: string) => {
    setSelectedWalletId(walletId);
    go('/transactions');
  };
  // Open a wallet of Home's currency: keep the shell's selection if it is one, else that currency's default
  const seeAll = () => openWallet(walletIds.includes(selectedWalletId ?? '') ? selectedWalletId! : resolveWalletId(inCurrency)!);

  return (
    <>
      <PageTitle eyebrow="Overview" title="Home" action={<NotificationBell refreshKey={dataVersion} />} />

      {wallets.length === 0 && walletsLoading ? (
        <Loading className="space-y-6">
          <div className="flex gap-2"><Bone className="h-11 w-20" /><Bone className="h-11 w-20" /></div>
          <TotalSkeleton />
          <WalletCardSkeleton />
          <RowsSkeleton rows={5} />
        </Loading>
      ) : walletsError && wallets.length === 0 ? (
        <div className="space-y-3 text-center">
          <p className="text-expense">{walletsError}</p>
          <PillButton onClick={refetch}>Try again</PillButton>
        </div>
      ) : wallets.length === 0 || !currency ? (
        <WalletCards onOpen={openWallet} refreshKey={dataVersion} />
      ) : (
        <div className="space-y-6">
          <CurrencyToggle currencies={currenciesOf(wallets)} value={currency} onChange={setSelectedCurrency} />

          <section aria-label="Total" className="rounded-[24px] bg-card p-5 shadow-resting">
            <p className="text-xs text-muted-foreground">Total</p>
            <p className="text-2xl font-bold tabular-nums">{formatAmount(total, null, currency)}</p>
            <p className="text-xs text-muted-foreground">{inCurrency.length} {inCurrency.length === 1 ? 'wallet' : 'wallets'}</p>
          </section>

          <WalletCards walletIds={walletIds} selectedWalletId={selectedWalletId} onOpen={openWallet} refreshKey={dataVersion} />

          <section className="space-y-2">
            <h2 className="px-1 text-[19px] font-bold">Latest</h2>
            {latestLoading && shownLatest.current !== currency ? (
              <Loading><RowsSkeleton rows={5} /></Loading>
            ) : latestError && latest.length === 0 ? (
              <div className="space-y-3 py-4 text-center">
                <p className="text-expense">{latestError}</p>
                <PillButton onClick={refetchLatest}>Try again</PillButton>
              </div>
            ) : latest.length === 0 ? (
              <p className="rounded-[24px] bg-card p-6 text-center text-muted-foreground shadow-resting">No transactions yet. Tap + to add one.</p>
            ) : (
              <RowsCard>
                {latest.map((t) => <TransactionRow key={t.id} transaction={t} showDate onClick={() => go(`/transactions/${t.id}`, { transaction: t })} />)}
              </RowsCard>
            )}
            <PillButton className="w-full justify-center" onClick={seeAll}>
              See all transactions <ArrowRight />
            </PillButton>
          </section>

          <MonthSwitcher date={month} onChange={setMonth} />
          {statsLoading && (noStats || shownStatsKey.current !== statsKey) ? (
            <Loading className="space-y-6"><SummarySkeleton /><ChartSkeleton /></Loading>
          ) : statsError && noStats ? (
            <p className="text-center text-expense">{statsError}</p>
          ) : (
            <>
              <CurrencySummary currency={currency} monthLabel={monthLabel} summary={monthlySummary} expenses={categoryBreakdown} incomes={incomeBreakdown} />
              <YearChart year={y} data={trendData} currency={currency} highlightMonth={m} />
            </>
          )}
        </div>
      )}
    </>
  );
}
