import { describe, it, expect, vi, beforeEach } from 'vitest';
import { act, render, renderHook, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import axios from '@/lib/axios';
import { AppLayout } from '@/components/app-layout';
import { WalletCards } from '@/components/finance/wallet-cards';
import { useWallets } from '@/hooks/use-wallets';
import { Wallets } from '@/pages/Wallets';

vi.mock('@/lib/axios', () => ({ default: { get: vi.fn(), post: vi.fn(), patch: vi.fn(), delete: vi.fn(), defaults: {} } }));
vi.mock('@/services/secure-storage.service', () => ({ secureStorage: { getItem: () => null, setItem: vi.fn() } }));
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() } }));

globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} } as never;

let wallets: object[];
let categories: object[];
let down = false;
const requests = (path: string) => vi.mocked(axios.get).mock.calls.filter(([url]) => url === path).length;

beforeEach(() => {
  vi.clearAllMocks();
  down = false;
  wallets = [
    { id: 'w1', name: 'Cash', currency: 'KRW', isMain: true, balance: 1000, color: '#000', displayOrder: 0 },
    { id: 'w2', name: 'Toss', currency: 'KRW', isMain: false, balance: 2000, color: '#000', displayOrder: 1 },
  ];
  categories = [{ id: 'c1', name: 'Food', type: 'EXPENSE', color: '#000' }];
  vi.mocked(axios.get).mockImplementation(async (url) => {
    if (down) throw new Error('down');
    return { data: { data: url === '/api/categories' ? { categories } : url === '/api/wallets/user' ? { wallets } : { transactions: [] } } };
  });
});

const renderPage = () => render(
  <MemoryRouter initialEntries={['/wallets']}>
    <Routes><Route element={<AppLayout />}><Route path="wallets" element={<Wallets />} /></Route></Routes>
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
});
