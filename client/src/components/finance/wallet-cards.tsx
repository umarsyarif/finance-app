import { useEffect, useMemo, useRef } from 'react';
import { ArrowUpRight } from 'lucide-react';
import { Link } from 'react-router-dom';
import { toast } from 'sonner';
import { useAppNavigate } from '@/hooks/use-app-navigate';
import { useWallets } from '@/hooks/use-wallets';
import { useWalletMonth } from '@/hooks/use-wallet-month';
import { useAppShell } from '@/components/app-layout';
import { formatAmount, walletCaption } from '@/lib/format-utils';
import { cn } from '@/lib/utils';
import { PillButton } from '@/components/page-header';
import { WalletTile } from '@/components/finance/wallet-icon';
import { Loading, WalletCardSkeleton } from '@/components/skeletons';

interface WalletCardsProps {
  selectedWalletId?: string;
  onSelect?: (walletId: string) => void; // swipe selects (Transactions). Omitted on Home: swiping only browses.
  onOpen?: (walletId: string) => void; // tap a card (Home). Omitted: cards are not tappable.
  walletIds?: string[]; // show only these wallets
  month?: Date; // in/out period; defaults to the current month
  refreshKey?: number;
  compact?: boolean; // one line per wallet, without the arrow to Wallets (Transactions)
}

const LONG_PRESS_MS = 500;
const SETTLE_MS = 120; // longer than the pause between two scroll events of a gliding row

// Horizontal snap row of wallet cards (DESIGN.md "Wallet Card"); the card in view is the selected wallet
export function WalletCards({ selectedWalletId, onSelect, onOpen, walletIds, month, refreshKey, compact }: WalletCardsProps) {
  const { wallets: allWallets, loading, error, refetch, setMainWallet } = useWallets(refreshKey);
  const { notifyDataChanged } = useAppShell();
  const manage = useAppNavigate().linkTo('/wallets');
  const wallets = useMemo(
    () => (walletIds ? allWallets.filter((w) => walletIds.includes(w.id)) : allWallets),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [allWallets, walletIds?.join(',')]
  );
  const period = month ?? new Date();
  const periodKey = `${period.getFullYear()}-${period.getMonth()}`;
  const today = new Date();
  const isThisMonth = periodKey === `${today.getFullYear()}-${today.getMonth()}`;
  const monthName = isThisMonth ? 'this month' : period.toLocaleDateString('en-US', { month: 'long' });
  const periodText = isThisMonth ? monthName : `in ${monthName}`;
  const stats = useWalletMonth(wallets, period);
  const scroller = useRef<HTMLDivElement>(null);
  const pressTimer = useRef<number>(undefined);

  // What the row was last placed for. A refresh with the same wallets must not undo a swipe.
  const placedFor = useRef('');
  const placeKey = (selected: string) => [selected, ...wallets.map((w) => w.id)].join(',');

  // Default selection: the main wallet (or the first one). The row moves to the selected card.
  useEffect(() => {
    const placed = placedFor.current;
    placedFor.current = '';
    if (wallets.length === 0) return;
    const current = wallets.find((w) => w.id === selectedWalletId) ?? (onSelect ? wallets.find((w) => w.isMain) ?? wallets[0] : undefined);
    if (!current) return;
    if (onSelect && current.id !== selectedWalletId) onSelect(current.id);
    placedFor.current = placeKey(current.id);
    if (placed === placedFor.current) return;
    const index = wallets.indexOf(current);
    const el = scroller.current?.children[index] as HTMLElement | undefined;
    if (el && scroller.current) scroller.current.scrollLeft = el.offsetLeft - scroller.current.offsetLeft - 24;
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wallets, selectedWalletId]);

  // Selects once the finger is up and the row has stopped: it changes the whole page, and iOS ends a swipe when that
  // happens under it. Safari has no `scrollend` before 26.2, hence the timer.
  const touching = useRef(false);
  const settleTimer = useRef<number>(undefined);
  useEffect(() => () => window.clearTimeout(settleTimer.current), []);
  const settle = () => {
    window.clearTimeout(settleTimer.current);
    if (onSelect && !touching.current) settleTimer.current = window.setTimeout(selectInView, SETTLE_MS);
  };
  const touch = (down: boolean) => { touching.current = down; settle(); };

  const selectInView = () => {
    const el = scroller.current;
    if (!el || el.children.length === 0 || !onSelect) return;
    const step = (el.children[0] as HTMLElement).offsetWidth + 12;
    const wallet = wallets[Math.min(wallets.length - 1, Math.round(el.scrollLeft / step))];
    if (!wallet || wallet.id === selectedWalletId) return;
    placedFor.current = placeKey(wallet.id); // the swipe itself puts the card in place
    onSelect(wallet.id);
  };

  const makeMain = async (walletId: string) => {
    if (wallets.find((w) => w.id === walletId)?.isMain) return;
    try {
      await setMainWallet(walletId);
      notifyDataChanged();
    } catch (err) {
      toast.error((err as Error).message);
    }
  };
  const longPressed = useRef(false);
  const startPress = (walletId: string) => {
    longPressed.current = false;
    pressTimer.current = window.setTimeout(() => { longPressed.current = true; makeMain(walletId); }, LONG_PRESS_MS);
  };
  const open = (walletId: string) => {
    if (longPressed.current) { longPressed.current = false; return; }
    onOpen?.(walletId);
  };
  const cancelPress = () => window.clearTimeout(pressTimer.current);

  if (loading && wallets.length === 0) {
    return <Loading><WalletCardSkeleton compact={compact} /></Loading>;
  }
  if (error && wallets.length === 0) {
    return (
      <div className="space-y-4 rounded-[24px] bg-card p-6 text-center">
        <p className="text-expense">{error}</p>
        <PillButton onCard onClick={refetch}>Try again</PillButton>
      </div>
    );
  }
  if (wallets.length === 0) {
    return (
      <div className="space-y-4 rounded-[24px] bg-card p-6 text-center shadow-resting">
        <p className="text-muted-foreground">No wallets found. Create your first wallet to get started!</p>
        <Link {...manage}><PillButton onCard>Add a wallet</PillButton></Link>
      </div>
    );
  }

  return (
    <div
      ref={scroller}
      onScroll={settle}
      onTouchStart={() => touch(true)}
      onTouchEnd={() => touch(false)}
      onTouchCancel={() => touch(false)}
      className="-mx-6 flex snap-x snap-mandatory gap-3 overflow-x-auto scroll-px-6 px-6 pb-2 [scrollbar-width:none]"
    >
      {wallets.map((wallet) => {
        const known = stats[wallet.id];
        const s = known === 'failed' ? undefined : known;
        const pct = s && s.income > 0 ? Math.round((s.expense / s.income) * 100) : null;
        const over = pct !== null ? pct > 100 : !!s && s.expense > 0;
        const caption =
          known === 'failed' ? `Couldn't load ${monthName}`
          : !s ? '\u00a0' // keeps the line's height, so nothing jumps
          : pct !== null ? (over ? 'Spent more than earned' : `${pct}% of income spent`)
          : s.expense > 0 ? 'No income ' + periodText : 'No activity ' + periodText;
        const main = wallet.isMain && <span className="shrink-0 rounded-full bg-lime-soft px-2 py-0.5 text-xs font-semibold">Main</span>;
        const balance = formatAmount(wallet.balance, null, wallet.currency);
        return (
          <article
            key={wallet.id}
            aria-label={wallet.name}
            aria-current={wallet.id === selectedWalletId}
            onPointerDown={() => startPress(wallet.id)}
            onPointerUp={cancelPress}
            onPointerLeave={cancelPress}
            onPointerCancel={cancelPress}
            onDoubleClick={() => makeMain(wallet.id)}
            {...(onOpen && {
              role: 'button',
              tabIndex: 0,
              onClick: () => open(wallet.id),
              onKeyDown: (e: React.KeyboardEvent) => { if (e.target !== e.currentTarget) return; if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onOpen(wallet.id); } },
            })}
            className={cn('w-[calc(100%-24px)] shrink-0 snap-start select-none rounded-[24px] bg-card shadow-resting', compact ? 'space-y-3 p-4' : 'space-y-4 p-5', onOpen && 'cursor-pointer')}
          >
            {compact ? (
              <div className="flex items-center gap-2">
                <WalletTile icon={wallet.icon} color={wallet.color} className="size-10 rounded-[12px] [&_svg]:size-5" />
                {/* One line high: a tag that does not fit beside 64px of the name wraps out of sight */}
                <div className="flex h-6 min-w-0 flex-1 flex-wrap items-center gap-x-2 overflow-hidden">
                  <h3 className="min-w-0 max-w-max shrink grow basis-16 truncate text-[17px]/6 font-bold">{wallet.name}</h3>
                  {main}
                </div>
                <p className="shrink-0 text-[17px] font-bold tabular-nums">{balance}</p>
              </div>
            ) : (
              <>
                <div className="flex items-center gap-3">
                  <WalletTile icon={wallet.icon} color={wallet.color} />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <h3 className="truncate text-[19px] font-bold">{wallet.name}</h3>
                      {main}
                    </div>
                    <p className="text-xs text-muted-foreground">
                      {walletCaption(wallet)}
                    </p>
                  </div>
                  <Link
                    {...manage}
                    aria-label={`Manage ${wallet.name}`}
                    onClick={(e) => { e.stopPropagation(); manage.onClick(e); }}
                    onPointerDown={(e) => e.stopPropagation()}
                    className="relative flex size-9 shrink-0 items-center justify-center rounded-full bg-muted hover:bg-border focus-visible:outline-2 focus-visible:outline-ring after:absolute after:-inset-1"
                  >
                    <ArrowUpRight className="size-[18px]" />
                  </Link>
                </div>

                <div>
                  <p className="text-xs text-muted-foreground">Balance</p>
                  <p className="text-2xl font-bold tabular-nums">{balance}</p>
                </div>
              </>
            )}

            <div className="space-y-2">
              <div
                role="progressbar"
                aria-label={`Share of income spent ${periodText}`}
                aria-valuenow={s && (pct ?? 0)}
                aria-valuemin={0}
                aria-valuemax={100}
                className="h-2 overflow-hidden rounded-full bg-muted"
              >
                <div
                  className={cn('h-full rounded-full transition-[width] duration-300', over ? 'bg-expense' : 'bg-lime')}
                  style={{ width: `${over ? 100 : pct ?? 0}%` }}
                />
              </div>
              <div className="flex flex-wrap items-baseline justify-between gap-x-3 text-xs">
                <span className="text-muted-foreground">{caption}</span>
                {s && (
                  <span className="tabular-nums">
                    <span className="text-income">{formatAmount(s.income, 'INCOME', wallet.currency)}</span>
                    <span className="text-muted-foreground"> / </span>
                    <span className="text-expense">{formatAmount(s.expense, 'EXPENSE', wallet.currency)}</span>
                  </span>
                )}
              </div>
            </div>
          </article>
        );
      })}
    </div>
  );
}
