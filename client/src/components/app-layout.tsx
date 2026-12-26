import { createContext, useContext, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Route, Routes, useLocation, useSearchParams } from 'react-router-dom';
import { toast } from 'sonner';
import axios from '@/lib/axios';
import type { Bill } from '@/hooks/use-bills';
import type { TransactionDraft } from '@/hooks/use-transaction-form';
import { AppFooter } from './app-footer';
import { AddTransactionSheet } from './finance/add-transaction-sheet';
import { RefreshCw } from 'lucide-react';
import { secureStorage } from '@/services/secure-storage.service';
import { parentOf, PUSHED_TITLE, useAppNavigate, type Background } from '@/hooks/use-app-navigate';
import { useAppLock } from '@/contexts/app-lock';
import { CHANGES_SYNCED, syncPendingChanges } from '@/hooks/use-offline';
import { PULL_THRESHOLD, usePullToRefresh } from '@/hooks/use-pull-to-refresh';
import { checkForAppUpdate } from '@/lib/app-update';
import { pageCommitted } from '@/lib/page-transition';
import { isSheetOpen } from '@/lib/sheet-history';
import { cn } from '@/lib/utils';

export interface AppShellContext {
  // Wallet shown on Transactions (raw; resolve with resolveWalletId). The Add sheet defaults to it.
  selectedWalletId?: string;
  setSelectedWalletId: (walletId: string) => void;
  // Currency shown on Home (raw; resolve with resolveCurrency)
  selectedCurrency?: string;
  setSelectedCurrency: (currency: string) => void;
  // Bumped after anything is saved (Add sheet, Wallets, Bills, ...) and after a reconnect, so every mounted page refetches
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

const pageWidth = 'w-full max-w-[480px] mx-auto px-6 flex flex-grow flex-col pb-12';

// Both props are <Route> elements. A pushed page covers the tab page it was opened from, which stays mounted.
export function AppLayout({ tabs, pushed }: { tabs: React.ReactNode; pushed: React.ReactNode }) {
  const location = useLocation();
  const covered = parentOf(location.pathname) !== undefined;
  const pushedPath = covered ? location.pathname : null;
  // null: a pushed page opened by a direct link has nothing underneath
  const tabLocation: Background | null = covered ? location.state?.background ?? null : location;
  // Pages scroll inside this element, not the document: iOS WebKit kept stranding a position:fixed
  // bottom nav mid-screen, so the nav is a plain flex child below the scroller instead
  const scroller = useRef<HTMLDivElement>(null);
  // A new page starts at the top (the router keeps the previous page's scroll otherwise);
  // a #hash link is left to the page, whose own scrollIntoView runs before this effect
  useEffect(() => { if (!tabLocation?.hash) scroller.current?.scrollTo?.(0, 0); }, [tabLocation?.pathname]); // eslint-disable-line react-hooks/exhaustive-deps
  // Focus moves to a pushed page when it opens and returns to what had it when it closes, or, if that is gone
  // (the row of a deleted transaction), to the page itself
  const pushedPage = useRef<HTMLDivElement>(null);
  const opener = useRef<HTMLElement | null>(null);
  const tabPage = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    if (pushedPath) {
      opener.current ??= document.activeElement as HTMLElement | null;
      pushedPage.current?.focus({ preventScroll: true });
    } else {
      if (opener.current) (opener.current.isConnected ? opener.current : tabPage.current)?.focus({ preventScroll: true });
      opener.current = null;
    }
  }, [pushedPath]);
  // Lets the page transition start, now that the new page is in place
  useLayoutEffect(() => pageCommitted(), [location.key]);
  const [isAddOpen, setIsAddOpen] = useState(false);
  const [searchParams, setSearchParams] = useSearchParams();
  const [draft, setDraft] = useState<TransactionDraft | undefined>();
  const add = searchParams.get('add');
  // Notification deep link: ?add=new or ?add=bill:<id> opens the Add sheet (prefilled from the bill)
  useEffect(() => {
    if (!add) return;
    const next = new URLSearchParams(searchParams);
    next.delete('add');
    // A re-render or Back must not reopen it. This comes first: the open sheet puts a history entry of its own on top.
    setSearchParams(next, { replace: true, state: location.state });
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
  // The link of a tapped notification, from the service worker (public/push-sw.js)
  const { go } = useAppNavigate();
  const latestGo = useRef(go);
  latestGo.current = go;
  useEffect(() => {
    const worker = navigator.serviceWorker as ServiceWorkerContainer | undefined; // none without https
    const onMessage = ({ data }: MessageEvent) => {
      if (data?.type !== 'open-url' || !/^\/(?!\/)/.test(data.url)) return;
      if (isSheetOpen()) toast.info('Finish or close this form first. The reminder is in Notifications.');
      else latestGo.current(data.url);
    };
    worker?.addEventListener('message', onMessage);
    return () => worker?.removeEventListener('message', onMessage);
  }, []);
  const [selectedWalletId, setSelectedWalletId] = usePersisted('selected_wallet');
  const [selectedCurrency, setSelectedCurrency] = usePersisted('selected_currency');
  const [dataVersion, setDataVersion] = useState(0);
  const notifyDataChanged = () => setDataVersion((v) => v + 1);
  // Mounted pages refetch after a reconnect, but not before what was added offline has been sent
  useEffect(() => {
    const reconnected = () => { syncPendingChanges().catch(() => false).then((synced) => { if (!synced) notifyDataChanged(); }); };
    window.addEventListener('online', reconnected);
    window.addEventListener(CHANGES_SYNCED, notifyDataChanged);
    return () => {
      window.removeEventListener('online', reconnected);
      window.removeEventListener(CHANGES_SYNCED, notifyDataChanged);
    };
  }, []);
  // The app stays mounted behind the Face ID lock, so its pages may be old by the time it is unlocked
  const locked = useAppLock()?.locked;
  useEffect(() => (locked ? notifyDataChanged : undefined), [locked]);
  // Pull down at the top of any page: refetch everything and pick up a newly deployed version
  const { pull, refreshing } = usePullToRefresh(async () => {
    notifyDataChanged();
    await Promise.all([checkForAppUpdate(), new Promise((r) => setTimeout(r, 600))]);
  }, covered ? pushedPage : scroller);

  return (
    <ShellContext.Provider value={{ selectedWalletId, setSelectedWalletId, selectedCurrency, setSelectedCurrency, dataVersion, notifyDataChanged }}>
      <div className="relative h-dvh flex flex-col w-full overflow-hidden">
        {(pull > 0 || refreshing) && (
          <div
            role="status"
            aria-label={refreshing ? 'Refreshing' : 'Pull to refresh'}
            // Overlay, not in the page flow: the page must not move during a pull. Above a pushed page (z-45)
            className="pointer-events-none fixed inset-x-0 top-[env(safe-area-inset-top)] z-[46] flex items-end justify-center overflow-hidden text-muted-foreground"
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
        {/* Same place in the tree whether covered or not, or the tab page would remount and lose its state */}
        {tabLocation && (
          <div inert={covered} className="flex min-h-0 flex-1 flex-col">
            <div ref={scroller} data-testid="app-scroll" className="flex flex-1 flex-col overflow-y-auto overscroll-y-contain">
              <main ref={tabPage} tabIndex={-1} className={cn(pageWidth, 'pt-6 outline-none')}>
                <Routes location={tabLocation}>{tabs}</Routes>
              </main>
            </div>
            {/* In Routes so that its active tab is the covered page, not the pushed one */}
            <Routes location={tabLocation}>
              <Route path="*" element={<AppFooter onAdd={() => { setDraft(undefined); setIsAddOpen(true); }} />} />
            </Routes>
          </div>
        )}
        {covered && (
          <div
            key={pushedPath}
            ref={pushedPage}
            data-testid="pushed-page"
            role="region"
            aria-labelledby={PUSHED_TITLE}
            tabIndex={-1}
            className="absolute inset-0 z-[45] flex flex-col overflow-y-auto overscroll-y-contain bg-background outline-none"
          >
            <main className={pageWidth}>
              <Routes>{pushed}</Routes>
            </main>
          </div>
        )}
        <AddTransactionSheet
          open={isAddOpen}
          onOpenChange={(o) => { setIsAddOpen(o); if (!o) setDraft(undefined); }}
          initialDraft={draft}
          defaultWalletId={selectedWalletId}
          onTransactionChange={notifyDataChanged}
        />
      </div>
    </ShellContext.Provider>
  );
}
