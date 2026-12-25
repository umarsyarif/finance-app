import { createContext, useContext, useEffect, useRef, useState } from 'react';
import { Outlet, useLocation, useSearchParams } from 'react-router-dom';
import { toast } from 'sonner';
import axios from '@/lib/axios';
import type { Bill } from '@/hooks/use-bills';
import type { TransactionDraft } from '@/hooks/use-transaction-form';
import { AppHeader } from './app-header';
import { AppFooter } from './app-footer';
import { AddTransactionSheet } from './finance/add-transaction-sheet';
import { RefreshCw } from 'lucide-react';
import { secureStorage } from '@/services/secure-storage.service';
import { PULL_THRESHOLD, usePullToRefresh } from '@/hooks/use-pull-to-refresh';
import { checkForAppUpdate } from '@/lib/app-update';
import { cn } from '@/lib/utils';

export interface AppShellContext {
  // Wallet shown on Transactions (raw; resolve with resolveWalletId). The Add sheet defaults to it.
  selectedWalletId?: string;
  setSelectedWalletId: (walletId: string) => void;
  // Currency shown on Home (raw; resolve with resolveCurrency)
  selectedCurrency?: string;
  setSelectedCurrency: (currency: string) => void;
  // Bumped after anything is saved (Add sheet, Wallets, Bills, ...), so every mounted page refetches
  dataVersion: number;
  notifyDataChanged: () => void;
}

// The default lets a page render outside the shell (tests)
const ShellContext = createContext<AppShellContext>({
  setSelectedWalletId: () => {},
  setSelectedCurrency: () => {},
  dataVersion: 0,
  notifyDataChanged: () => {},
});

export const useAppShell = () => useContext(ShellContext);

// State remembered across reloads in localStorage
function usePersisted(key: string) {
  const [value, setValue] = useState<string | undefined>(() => secureStorage.getItem(key) ?? undefined);
  const set = (next: string) => {
    setValue(next);
    secureStorage.setItem(key, next, true);
  };
  return [value, set] as const;
}

export function AppLayout() {
  const { pathname, hash } = useLocation();
  // Pages scroll inside this element, not the document: iOS WebKit kept stranding a position:fixed
  // bottom nav mid-screen, so the nav is a plain flex child below the scroller instead
  const scroller = useRef<HTMLDivElement>(null);
  // A new page starts at the top (the router keeps the previous page's scroll otherwise);
  // a #hash link is left to the page, whose own scrollIntoView runs before this effect
  useEffect(() => { if (!hash) scroller.current?.scrollTo?.(0, 0); }, [pathname]); // eslint-disable-line react-hooks/exhaustive-deps
  const [isAddOpen, setIsAddOpen] = useState(false);
  const [searchParams, setSearchParams] = useSearchParams();
  const [draft, setDraft] = useState<TransactionDraft | undefined>();
  const add = searchParams.get('add');
  // Notification deep link: ?add=new or ?add=bill:<id> opens the Add sheet (prefilled from the bill)
  useEffect(() => {
    if (!add) return;
    const next = new URLSearchParams(searchParams);
    next.delete('add');
    setSearchParams(next, { replace: true }); // a re-render or Back must not reopen it
    if (add === 'new') { setDraft(undefined); setIsAddOpen(true); return; }
    const billId = add.startsWith('bill:') ? add.slice(5) : null;
    if (!billId) return;
    axios.get('/api/bills').then(({ data }) => {
      const bill = (data.data.bills as Bill[]).find((b) => b.id === billId);
      if (!bill) toast.error('That bill no longer exists');
      setDraft(bill ? { type: 'EXPENSE', amount: bill.amount, description: bill.name, date: new Date().toISOString(), walletId: bill.walletId ?? '', categoryId: bill.categoryId ?? '' } : undefined);
      setIsAddOpen(true);
    }).catch(() => { toast.error("Couldn't load that bill"); setIsAddOpen(true); });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [add]);
  const [selectedWalletId, setSelectedWalletId] = usePersisted('selected_wallet');
  const [selectedCurrency, setSelectedCurrency] = usePersisted('selected_currency');
  const [dataVersion, setDataVersion] = useState(0);
  const notifyDataChanged = () => setDataVersion((v) => v + 1);
  // Pull down at the top of any page: refetch everything and pick up a newly deployed version
  const { pull, refreshing } = usePullToRefresh(async () => {
    notifyDataChanged();
    await Promise.all([checkForAppUpdate(), new Promise((r) => setTimeout(r, 600))]);
  }, scroller);

  return (
    <div className="h-dvh flex flex-col w-full overflow-hidden">
      {(pull > 0 || refreshing) && (
        <div
          role="status"
          aria-label={refreshing ? 'Refreshing' : 'Pull to refresh'}
          // Overlay, not in the page flow: the page must not move during a pull
          className="pointer-events-none fixed inset-x-0 top-[env(safe-area-inset-top)] z-30 flex items-end justify-center overflow-hidden text-muted-foreground"
          style={{ height: refreshing ? 48 : pull }}
        >
          <span className="mb-2 rounded-full bg-card p-2 shadow-resting" style={refreshing ? undefined : { opacity: Math.min(1, pull / PULL_THRESHOLD) }}>
            <RefreshCw
              className={refreshing ? 'size-5 animate-spin' : 'size-5'}
              style={refreshing ? undefined : { transform: `rotate(${(pull / PULL_THRESHOLD) * 270}deg)` }}
            />
          </span>
        </div>
      )}
      <div ref={scroller} data-testid="app-scroll" className="flex flex-1 flex-col overflow-y-auto overscroll-y-contain">
        {pathname === '/' && <AppHeader refreshKey={dataVersion} />}
        <main className={cn('w-full max-w-[480px] mx-auto px-6 flex flex-grow flex-col pb-12', pathname !== '/' && 'pt-6')}>
          <ShellContext.Provider value={{ selectedWalletId, setSelectedWalletId, selectedCurrency, setSelectedCurrency, dataVersion, notifyDataChanged }}>
            <Outlet />
          </ShellContext.Provider>
        </main>
      </div>
      <AppFooter onAdd={() => { setDraft(undefined); setIsAddOpen(true); }} />
      <AddTransactionSheet
        open={isAddOpen}
        onOpenChange={(o) => { setIsAddOpen(o); if (!o) setDraft(undefined); }}
        initialDraft={draft}
        defaultWalletId={selectedWalletId}
        onTransactionChange={notifyDataChanged}
      />
    </div>
  );
}
