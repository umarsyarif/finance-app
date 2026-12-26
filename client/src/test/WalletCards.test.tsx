import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { toast } from 'sonner';
import axios from '@/lib/axios';
import { WalletCards } from '@/components/finance/wallet-cards';

vi.mock('@/lib/axios', () => ({ default: { get: vi.fn() } }));
const setMainWallet = vi.fn();
// The same array on every render, as from the hook: a new one makes the cards load again
const { wallets } = vi.hoisted(() => ({
  wallets: [
    { id: 'k1', name: 'Won', currency: 'KRW', isMain: true, balance: 1000, color: '#000', _count: { transactions: 0 } },
    { id: 'i1', name: 'Rupiah', currency: 'IDR', isMain: false, balance: 5, color: '#000', _count: { transactions: 0 } },
  ],
}));
vi.mock('@/hooks/use-wallets', () => ({ useWallets: () => ({ wallets, loading: false, error: null, refetch: vi.fn(), setMainWallet }) }));
const notifyDataChanged = vi.fn();
vi.mock('@/components/app-layout', () => ({ useAppShell: () => ({ notifyDataChanged }) }));
vi.mock('sonner', () => ({ toast: { error: vi.fn() } }));

const renderCards = (props: Parameters<typeof WalletCards>[0]) =>
  render(<MemoryRouter><WalletCards {...props} /></MemoryRouter>);

describe('WalletCards', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    (axios.get as any).mockResolvedValue({ data: { data: { transactions: [] } } });
  });

  it('shows only the given wallets and does not change the selection without onSelect', () => {
    const onOpen = vi.fn();
    renderCards({ walletIds: ['i1'], onOpen, selectedWalletId: 'k1' });
    expect(screen.queryByLabelText('Won', { selector: 'article' })).not.toBeInTheDocument();
    expect(screen.getByLabelText('Rupiah', { selector: 'article' })).toBeInTheDocument();
    expect(onOpen).not.toHaveBeenCalled();
  });

  it('tap opens; long-press makes main without opening; Manage does not open', () => {
    vi.useFakeTimers();
    const onOpen = vi.fn();
    renderCards({ onOpen });
    const card = screen.getByLabelText('Rupiah', { selector: 'article' });

    fireEvent.click(card);
    expect(onOpen).toHaveBeenCalledWith('i1');

    onOpen.mockClear();
    fireEvent.pointerDown(card);
    act(() => { vi.advanceTimersByTime(600); });
    fireEvent.pointerUp(card);
    fireEvent.click(card);
    expect(setMainWallet).toHaveBeenCalledWith('i1');
    expect(onOpen).not.toHaveBeenCalled();

    fireEvent.click(screen.getByLabelText('Manage Rupiah'));
    expect(onOpen).not.toHaveBeenCalled();
    vi.useRealTimers();
  });

  const longPress = async (name: string) => {
    vi.useFakeTimers();
    fireEvent.pointerDown(screen.getByLabelText(name, { selector: 'article' }));
    act(() => { vi.advanceTimersByTime(600); });
    vi.useRealTimers();
    await act(async () => {});
  };

  it('a long press updates every page, once the server has it', async () => {
    let done = () => {};
    setMainWallet.mockReturnValueOnce(new Promise<void>((r) => { done = r; }));
    renderCards({});
    await longPress('Rupiah');
    expect(notifyDataChanged).not.toHaveBeenCalled();
    await act(async () => done());
    expect(notifyDataChanged).toHaveBeenCalledTimes(1);
  });

  it('says so when the main wallet could not be changed', async () => {
    setMainWallet.mockRejectedValueOnce(new Error('Failed to set main wallet'));
    renderCards({});
    await longPress('Rupiah');
    expect(toast.error).toHaveBeenCalledWith('Failed to set main wallet');
    expect(notifyDataChanged).not.toHaveBeenCalled();
  });

  it('Enter on Manage does not open; Enter on the card does', () => {
    const onOpen = vi.fn();
    renderCards({ onOpen });
    fireEvent.keyDown(screen.getByLabelText('Manage Rupiah'), { key: 'Enter' });
    expect(onOpen).not.toHaveBeenCalled();
    fireEvent.keyDown(screen.getByLabelText('Rupiah', { selector: 'article' }), { key: 'Enter' });
    expect(onOpen).toHaveBeenCalledWith('i1');
  });

  it('fetches in/out for the given month', () => {
    renderCards({ month: new Date(2026, 8, 15) });
    const params = (axios.get as any).mock.calls[0][1].params;
    expect(new Date(params.startDate).getMonth()).toBe(8);
  });
});
