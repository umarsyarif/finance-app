import { describe, it, expect, vi, beforeEach } from 'vitest';
import { act, render, renderHook, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import axios from '@/lib/axios';
import { AppLayout } from '@/components/app-layout';
import { WalletCards } from '@/components/finance/wallet-cards';
import { useCategories } from '@/hooks/use-categories';
import { useWallets } from '@/hooks/use-wallets';
import { Wallets } from '@/pages/Wallets';

vi.mock('@/lib/axios', () => ({ default: { get: vi.fn(), post: vi.fn(), patch: vi.fn(), delete: vi.fn(), defaults: {} } }));
vi.mock('@/services/secure-storage.service', () => ({ secureStorage: { getItem: () => null, setItem: vi.fn() } }));
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() } }));

globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} } as never;

let wallets: { id: string; name: string; currency: string; isMain: boolean; balance: number; color: string; displayOrder: number }[];
let categories: object[];
let down = false;
let hold = false; // requests stay unanswered
const loadingStatus = () => screen.queryByRole('status', { name: 'Loading' });
const requests = (path: string) => vi.mocked(axios.get).mock.calls.filter(([url]) => url === path).length;

beforeEach(() => {
  vi.clearAllMocks();
  down = false;
  hold = false;
  wallets = [
    { id: 'w1', name: 'Cash', currency: 'KRW', isMain: true, balance: 1000, color: '#000', displayOrder: 0 },
    { id: 'w2', name: 'Toss', currency: 'KRW', isMain: false, balance: 2000, color: '#000', displayOrder: 1 },
  ];
  categories = [{ id: 'c1', name: 'Food', type: 'EXPENSE', color: '#000' }];
  vi.mocked(axios.get).mockImplementation(async (url) => {
    if (down) throw new Error('down');
    if (hold) return new Promise(() => {});
    return { data: { data: url === '/api/categories' ? { categories } : url === '/api/wallets/user' ? { wallets } : { transactions: [] } } };
  });
});

const renderPage = () => render(
  <MemoryRouter initialEntries={['/wallets']}>
    <Routes><Route path="*" element={<AppLayout tabs={null} pushed={<Route path="wallets" element={<Wallets />} />} />} /></Routes>
  </MemoryRouter>
);
const confirmDelete = async (name: string) => {
  fireEvent.click(await screen.findByRole('button', { name: `Delete ${name}` }));
  const button = within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Delete' });
  await act(async () => { fireEvent.click(button); });
};

describe('Wallets page', () => {
  it('deleting a wallet refreshes through the shell, once', async () => {
    vi.mocked(axios.delete).mockImplementation(async () => { wallets = wallets.slice(0, 1); return {}; });
    renderPage();
    await confirmDelete('Toss');
    await waitFor(() => expect(screen.queryByLabelText('Toss', { selector: 'article' })).not.toBeInTheDocument());
    expect(screen.getByLabelText('Cash', { selector: 'article' })).toBeInTheDocument();
    expect(requests('/api/wallets/user')).toBe(2);
    expect(requests('/api/categories')).toBe(2);
  });

  it('deleting a category refreshes through the shell, once', async () => {
    vi.mocked(axios.delete).mockImplementation(async () => { categories = []; return {}; });
    renderPage();
    fireEvent.click(await screen.findByRole('radio', { name: /Categories/ }));
    await confirmDelete('Food');
    expect(await screen.findByText(/No categories yet/)).toBeInTheDocument();
    expect(requests('/api/categories')).toBe(2);
  });

  it('a failed refresh keeps the wallets on screen and says so', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.mocked(axios.delete).mockImplementation(async () => { down = true; return {}; });
    renderPage();
    await confirmDelete('Toss');
    expect(await screen.findByText('Failed to fetch wallets')).toBeInTheDocument();
    expect(screen.getByLabelText('Cash', { selector: 'article' })).toBeInTheDocument();
    vi.mocked(console.error).mockRestore();
  });
});

describe('refreshing an empty list', () => {
  it('saving a wallet keeps the wallets on screen when there are no categories', async () => {
    categories = [];
    vi.mocked(axios.delete).mockImplementation(async () => { hold = true; return {}; });
    renderPage();
    await confirmDelete('Toss');
    expect(requests('/api/categories')).toBe(2);
    expect(loadingStatus()).not.toBeInTheDocument();
    expect(screen.getByLabelText('Cash', { selector: 'article' })).toBeInTheDocument();
  });

  it('WalletCards without wallets stays; Try again after a failed first load shows the skeleton', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    wallets = [];
    const cards = (refreshKey: number) => <MemoryRouter><WalletCards refreshKey={refreshKey} /></MemoryRouter>;
    const { rerender, unmount } = render(cards(0));
    expect(await screen.findByText(/No wallets found/)).toBeInTheDocument();
    hold = true;
    rerender(cards(1));
    expect(requests('/api/wallets/user')).toBe(2);
    expect(screen.getByText(/No wallets found/)).toBeInTheDocument();
    expect(loadingStatus()).not.toBeInTheDocument();
    unmount();

    hold = false;
    down = true;
    render(cards(0));
    const retry = await screen.findByRole('button', { name: 'Try again' });
    down = false;
    hold = true;
    fireEvent.click(retry);
    expect(loadingStatus()).toBeInTheDocument();
    vi.mocked(console.error).mockRestore();
  });
});

describe('useCategories', () => {
  it('a slow older refresh does not bring back old categories', async () => {
    const { result, rerender } = renderHook(({ k }) => useCategories(k), { initialProps: { k: 0 } });
    await waitFor(() => expect(result.current.loading).toBe(false));
    const old = { data: { data: { categories } } };
    let release: () => void = () => {};
    vi.mocked(axios.get).mockReturnValueOnce(new Promise((r) => { release = () => r(old as never); }));
    rerender({ k: 1 });
    categories = [];
    rerender({ k: 2 });
    await waitFor(() => expect(result.current.categories).toEqual([]));
    await act(async () => release());
    expect(result.current.categories).toEqual([]);
  });
});

describe('useWallets', () => {
  it('a slow older refresh does not bring back old balances', async () => {
    const { result, rerender } = renderHook(({ k }) => useWallets(k), { initialProps: { k: 0 } });
    await waitFor(() => expect(result.current.loading).toBe(false));
    const old = { data: { data: { wallets } } };
    let release: () => void = () => {};
    vi.mocked(axios.get).mockReturnValueOnce(new Promise((r) => { release = () => r(old as never); }));
    rerender({ k: 1 });
    wallets = [{ ...wallets[0], balance: 5 }];
    rerender({ k: 2 });
    await waitFor(() => expect(result.current.wallets[0].balance).toBe(5));
    await act(async () => release());
    expect(result.current.wallets.map((w) => w.balance)).toEqual([5]);
    expect(result.current.loading).toBe(false);
  });
});

describe('WalletCards', () => {
  it('refetches when refreshKey changes and keeps the cards when that fails', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const cards = (refreshKey: number) => <MemoryRouter><WalletCards refreshKey={refreshKey} /></MemoryRouter>;
    const { rerender } = render(cards(3));
    expect(await screen.findByLabelText('Cash', { selector: 'article' })).toBeInTheDocument();
    expect(requests('/api/wallets/user')).toBe(1);

    down = true;
    rerender(cards(4));
    await waitFor(() => expect(console.error).toHaveBeenCalled());
    expect(requests('/api/wallets/user')).toBe(2);
    expect(screen.getByLabelText('Cash', { selector: 'article' })).toBeInTheDocument();
    expect(screen.queryByText('Failed to fetch wallets')).not.toBeInTheDocument();
    vi.mocked(console.error).mockRestore();
  });

  it('a refresh leaves the carousel where it was swiped to; another selection or wallet moves it', async () => {
    // jsdom has no layout: cards sit 300px apart
    const offsetLeft = vi.spyOn(HTMLElement.prototype, 'offsetLeft', 'get').mockImplementation(function (this: HTMLElement) {
      return this.tagName === 'ARTICLE' ? 24 + 300 * [...this.parentElement!.children].indexOf(this) : 0;
    });
    const cards = (refreshKey: number, selectedWalletId: string) =>
      <MemoryRouter><WalletCards refreshKey={refreshKey} selectedWalletId={selectedWalletId} onOpen={() => {}} /></MemoryRouter>;
    const { rerender } = render(cards(0, 'w1'));
    const row = (await screen.findByLabelText('Cash')).parentElement!;
    row.scrollLeft = 300; // browse to Toss

    wallets = wallets.map((w) => ({ ...w, balance: 9 }));
    rerender(cards(1, 'w1'));
    await waitFor(() => expect(screen.getAllByText('₩9')).toHaveLength(2));
    expect(row.scrollLeft).toBe(300);

    rerender(cards(1, 'w2'));
    row.scrollLeft = 0;
    rerender(cards(1, 'w1'));
    rerender(cards(1, 'w2'));
    expect(row.scrollLeft).toBe(300);

    wallets = [{ ...wallets[0], id: 'w0', name: 'New' }, ...wallets];
    rerender(cards(2, 'w2'));
    await screen.findByLabelText('New');
    expect(row.scrollLeft).toBe(600);
    offsetLeft.mockRestore();
  });

  it('swiping to a wallet selects it once the finger is up and the row has stopped, without moving the row', async () => {
    vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(288);
    const onSelect = vi.fn();
    const cards = (selectedWalletId: string) => <MemoryRouter><WalletCards selectedWalletId={selectedWalletId} onSelect={onSelect} /></MemoryRouter>;
    const { rerender } = render(cards('w1'));
    const row = (await screen.findByLabelText('Cash')).parentElement!;
    row.scrollLeft = 170; // past the middle, still moving
    vi.useFakeTimers();
    fireEvent.touchStart(row);
    fireEvent.scroll(row);
    vi.advanceTimersByTime(1000);
    fireEvent.touchEnd(row);
    vi.advanceTimersByTime(100);
    fireEvent.scroll(row); // it glides on
    vi.advanceTimersByTime(100);
    expect(onSelect).not.toHaveBeenCalled(); // changing the page now would stop the swipe
    vi.advanceTimersByTime(100);
    expect(onSelect).toHaveBeenCalledExactlyOnceWith('w2');
    vi.useRealTimers();
    rerender(cards('w2'));
    expect(row.scrollLeft).toBe(170);
    vi.restoreAllMocks();
  });
});
