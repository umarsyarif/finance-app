import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, within } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router-dom';
import Dashboard from '@/pages/Dashboard';

const txOpts = vi.fn();
const statsOpts = vi.fn();
let wallets: unknown[] = [];
const walletsState = { loading: false, error: null as string | null };
const refetchWallets = vi.fn();
vi.mock('@/hooks/use-wallets', () => ({ useWallets: () => ({ wallets, ...walletsState, refetch: refetchWallets }) }));
vi.mock('@/hooks/use-transactions', () => ({
  useTransactions: (o: unknown) => { txOpts(o); return { transactions: [], loading: false, ...txState }; },
}));
let txState: Record<string, unknown> = {};
let statsState: Record<string, unknown> = {};
vi.mock('@/hooks/use-stats', () => ({
  useStats: (o: unknown) => { statsOpts(o); return { monthlySummary: null, categoryBreakdown: [], incomeBreakdown: [], trendData: [], loading: false, error: null, ...statsState }; },
}));
vi.mock('@/components/finance/wallet-cards', () => ({ WalletCards: () => <div data-testid="wallet-cards" /> }));
vi.mock('@/hooks/use-unread-count', () => ({ useUnreadCount: () => 2 }));
vi.mock('@/components/finance/year-chart', () => ({ YearChart: () => null }));
const shell = { selectedCurrency: 'IDR', setSelectedCurrency: vi.fn(), selectedWalletId: undefined as string | undefined, setSelectedWalletId: vi.fn(), dataVersion: 0, notifyDataChanged: vi.fn() };
vi.mock('@/components/app-layout', () => ({ useAppShell: () => shell }));

const renderHome = () => render(<MemoryRouter><Dashboard /></MemoryRouter>);

describe('Home', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    walletsState.loading = false;
    walletsState.error = null;
    statsState = {};
    txState = {};
    shell.selectedCurrency = 'IDR';
    shell.selectedWalletId = undefined;
  });

  const mixed = [
    { id: 'k1', currency: 'KRW', isMain: true, balance: 1000 },
    { id: 'i1', currency: 'IDR', isMain: false, balance: 1500 },
    { id: 'i2', currency: 'IDR', isMain: false, balance: 2500 },
  ];

  it('has the bell beside the title and no greeting, name or theme button', () => {
    wallets = mixed;
    renderHome();
    const titleBlock = screen.getByRole('heading', { level: 1, name: 'Home' }).closest('section')!;
    expect(within(titleBlock).getByRole('link', { name: 'Notifications, 2 unread' })).toHaveAttribute('href', '/notifications');
    expect(screen.queryByText(/Good (morning|afternoon|evening)/)).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Open profile' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /theme/i })).not.toBeInTheDocument();
  });

  it('has no small label above the title', () => {
    wallets = mixed;
    renderHome();
    expect(screen.getByRole('heading', { level: 1, name: 'Home' }).closest('section')).toHaveTextContent(/^Home$/);
  });

  it('switches the currency inside the Total card; one currency has no switch', () => {
    wallets = mixed;
    const { unmount } = renderHome();
    const total = within(screen.getByRole('region', { name: 'Total' }));
    fireEvent.click(within(total.getByRole('radiogroup', { name: 'Currency' })).getByRole('radio', { name: 'KRW' }));
    expect(shell.setSelectedCurrency).toHaveBeenCalledWith('KRW');
    unmount();
    wallets = [mixed[0]];
    renderHome();
    expect(screen.getByRole('region', { name: 'Total' })).toBeInTheDocument();
    expect(screen.queryByRole('radiogroup')).not.toBeInTheDocument();
  });

  it('does not query before wallets load', () => {
    wallets = [];
    renderHome();
    expect(txOpts).toHaveBeenLastCalledWith(expect.objectContaining({ enabled: false }));
    expect(statsOpts).toHaveBeenLastCalledWith(expect.objectContaining({ enabled: false }));
  });

  it('scopes Latest, Summary and the total to the selected currency', () => {
    wallets = [
      { id: 'k1', currency: 'KRW', isMain: true, balance: 1000 },
      { id: 'i1', currency: 'IDR', isMain: false, balance: 1500 },
      { id: 'i2', currency: 'IDR', isMain: false, balance: 2500 },
    ];
    renderHome();
    expect(txOpts).toHaveBeenLastCalledWith(expect.objectContaining({ walletIds: ['i1', 'i2'], limit: 5, enabled: true }));
    expect(statsOpts).toHaveBeenLastCalledWith(expect.objectContaining({ walletIds: ['i1', 'i2'], enabled: true }));
    expect(screen.getByText('Rp 4,000')).toBeInTheDocument();
    expect(screen.getByText(/2 wallets/)).toBeInTheDocument();
  });

  it('a Latest row opens the transaction\'s page and hands it the row', () => {
    wallets = mixed;
    const lunch = { id: 't1', description: 'Lunch', amount: 1000, type: 'EXPENSE', date: '2026-10-01T03:00:00.000Z', walletId: 'i1', categoryId: 'c1' };
    txState = { transactions: [lunch] };
    let at!: ReturnType<typeof useLocation>;
    const Probe = () => { at = useLocation(); return null; };
    render(<MemoryRouter><Dashboard /><Probe /></MemoryRouter>);
    fireEvent.click(screen.getByRole('button', { name: /Lunch/ }));
    expect(at.pathname).toBe('/transactions/t1');
    expect(at.state).toMatchObject({ background: { pathname: '/' }, transaction: lunch });
  });

  it('hides leftover Summary figures while stats load', () => {
    wallets = mixed;
    statsState = { loading: true, monthlySummary: { income: 7777, expense: 0, balance: 7777, month: 1, year: 2026 } };
    const { container } = renderHome();
    expect(screen.queryByText('Summary')).not.toBeInTheDocument();
    expect(screen.queryByText(/7,777/)).not.toBeInTheDocument();
    expect(container.querySelectorAll('.animate-pulse').length).toBeGreaterThan(0);
  });

  it('a refresh keeps an empty Latest; another currency gets the skeleton', () => {
    wallets = mixed;
    const { rerender } = renderHome();
    const empty = 'No transactions yet. Tap + to add one.';
    expect(screen.getByText(empty)).toBeInTheDocument();
    txState = { loading: true };
    rerender(<MemoryRouter><Dashboard /></MemoryRouter>);
    expect(screen.getByText(empty)).toBeInTheDocument();
    expect(screen.queryByRole('status', { name: 'Loading' })).not.toBeInTheDocument();

    shell.selectedCurrency = 'KRW';
    rerender(<MemoryRouter><Dashboard /></MemoryRouter>);
    expect(screen.queryByText(empty)).not.toBeInTheDocument();
    expect(screen.getByRole('status', { name: 'Loading' })).toBeInTheDocument();
  });

  it('says that Latest could not load and offers another try, which shows a placeholder', () => {
    wallets = mixed;
    const refetch = vi.fn();
    txState = { error: 'Failed to fetch transactions', refetch };
    const { rerender } = renderHome();
    expect(screen.queryByText(/No transactions yet/)).not.toBeInTheDocument();
    expect(screen.getByText('Failed to fetch transactions')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(refetch).toHaveBeenCalledTimes(1);

    txState = { loading: true, error: null, refetch };
    rerender(<MemoryRouter><Dashboard /></MemoryRouter>);
    expect(screen.getByRole('status', { name: 'Loading' })).toBeInTheDocument();
    expect(screen.queryByText(/No transactions yet/)).not.toBeInTheDocument();
  });

  it('shows the stats error when the query failed with no data', () => {
    wallets = mixed;
    statsState = { error: 'Failed to fetch statistics' };
    renderHome();
    expect(screen.getByText('Failed to fetch statistics')).toBeInTheDocument();
  });

  it('renders no wallet cards while wallets load', () => {
    wallets = [];
    walletsState.loading = true;
    renderHome();
    expect(screen.queryByTestId('wallet-cards')).not.toBeInTheDocument();
  });

  it('shows the wallets error with a Try again that refetches', () => {
    wallets = [];
    walletsState.error = 'Failed to fetch wallets';
    renderHome();
    expect(screen.getByText('Failed to fetch wallets')).toBeInTheDocument();
    expect(screen.queryByTestId('wallet-cards')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(refetchWallets).toHaveBeenCalled();
  });

  it('renders the empty-state wallet cards once loading finished with no wallets', () => {
    wallets = [];
    renderHome();
    expect(screen.getByTestId('wallet-cards')).toBeInTheDocument();
  });

  it('"See all transactions" opens a wallet of the selected currency', () => {
    wallets = mixed;
    shell.selectedWalletId = 'k1'; // KRW wallet while Home shows IDR
    renderHome();
    fireEvent.click(screen.getByRole('button', { name: /See all transactions/ }));
    expect(shell.setSelectedWalletId).toHaveBeenCalledWith('i1');
  });

  it('"See all transactions" keeps the selected wallet when it is in the currency', () => {
    wallets = mixed;
    shell.selectedWalletId = 'i2';
    renderHome();
    fireEvent.click(screen.getByRole('button', { name: /See all transactions/ }));
    expect(shell.setSelectedWalletId).toHaveBeenCalledWith('i2');
  });
});
