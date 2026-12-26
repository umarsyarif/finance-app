import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, act, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { toast } from 'sonner';
import axios from '@/lib/axios';
import { WalletCards } from '@/components/finance/wallet-cards';

vi.mock('@/lib/axios', () => ({ default: { get: vi.fn() } }));
const setMainWallet = vi.fn();
// The same array on every render, as from the hook: a new one makes the cards load again
const { list } = vi.hoisted(() => ({
  list: { current: [
    { id: 'k1', name: 'Won', currency: 'KRW', isMain: true, balance: 1000, color: '#000', _count: { transactions: 0 } },
    { id: 'i1', name: 'Rupiah', currency: 'IDR', isMain: false, balance: 5, color: '#000', _count: { transactions: 0 } },
  ] },
}));
vi.mock('@/hooks/use-wallets', () => ({ useWallets: () => ({ wallets: list.current, loading: false, error: null, refetch: vi.fn(), setMainWallet }) }));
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

  describe('the numbers of the month', () => {
    const now = new Date();
    const other = new Date(now.getFullYear(), now.getMonth() - 1, 15);
    const otherName = other.toLocaleDateString('en-US', { month: 'long' });
    const spent = (amount: number) => ({ data: { data: { transactions: [{ amount: 1000, category: { type: 'INCOME' } }, { amount, category: { type: 'EXPENSE' } }] } } });
    const card = (name: string) => within(screen.getByLabelText(name, { selector: 'article' }));
    const bar = (name: string) => card(name).getByRole('progressbar');
    // Each request waits until the test answers it
    type Ask = { walletId: string; month: number; resolve: (v: unknown) => void; reject: (e: Error) => void };
    let asks: Ask[];
    const hold = () => {
      asks = [];
      vi.mocked(axios.get).mockImplementation((_, config) => new Promise((resolve, reject) => {
        asks.push({ walletId: config!.params.walletId, month: new Date(config!.params.startDate).getMonth(), resolve, reject });
      }));
    };
    const cards = (props: Parameters<typeof WalletCards>[0]) => <MemoryRouter><WalletCards {...props} /></MemoryRouter>;

    it('before the answer: no caption and no amounts, never "No activity"', async () => {
      hold();
      renderCards({});
      await act(async () => {});
      expect(screen.queryByText(/No activity/)).toBeNull();
      expect(card('Won').queryByText('₩0', { exact: false })).toBeNull();
      expect(bar('Won')).not.toHaveAttribute('aria-valuenow');
    });

    it('a failed request says so without amounts; the other wallet shows its own numbers', async () => {
      hold();
      renderCards({});
      await act(async () => asks.forEach((a) => (a.walletId === 'k1' ? a.reject(new Error('x')) : a.resolve(spent(250)))));
      expect(card('Won').getByText("Couldn't load this month")).toBeInTheDocument();
      expect(card('Won').queryByText('₩0', { exact: false })).toBeNull();
      expect(bar('Won')).not.toHaveAttribute('aria-valuenow');
      expect(card('Rupiah').getByText('25% of income spent')).toBeInTheDocument();
      expect(bar('Rupiah')).toHaveAttribute('aria-valuenow', '25');
    });

    it('for another month the failure names it', async () => {
      vi.mocked(axios.get).mockRejectedValue(new Error('x'));
      renderCards({ month: other });
      expect(await screen.findAllByText(`Couldn't load ${otherName}`)).toHaveLength(2);
    });

    it('a failed refresh of the same month keeps the numbers', async () => {
      vi.mocked(axios.get).mockResolvedValue(spent(250));
      const { rerender } = render(cards({}));
      expect(await screen.findAllByText('25% of income spent')).toHaveLength(2);
      const before = list.current;
      list.current = [...before]; // what a refresh of the wallets gives
      vi.mocked(axios.get).mockRejectedValue(new Error('x'));
      rerender(cards({}));
      await act(async () => {});
      expect(vi.mocked(axios.get)).toHaveBeenCalledTimes(4);
      expect(screen.getAllByText('25% of income spent')).toHaveLength(2);
      list.current = before;
    });

    it("another month does not show the previous month's numbers while it loads", async () => {
      vi.mocked(axios.get).mockResolvedValue(spent(250));
      const { rerender } = render(cards({}));
      expect(await screen.findAllByText('25% of income spent')).toHaveLength(2);
      hold();
      rerender(cards({ month: other }));
      expect(screen.queryByText('25% of income spent')).toBeNull();
      await act(async () => asks.forEach((a) => a.resolve(spent(500))));
      expect(screen.getAllByText('50% of income spent')).toHaveLength(2);
    });

    it('a slow answer for a month that was left does not replace the shown one', async () => {
      hold();
      const { rerender } = render(cards({}));
      rerender(cards({ month: other }));
      const [left, shown] = [asks.filter((a) => a.month === now.getMonth()), asks.filter((a) => a.month === other.getMonth())];
      await act(async () => shown.forEach((a) => a.resolve(spent(500))));
      await act(async () => left.forEach((a) => a.resolve(spent(250))));
      expect(screen.getAllByText('50% of income spent')).toHaveLength(2);
    });

    it('loaded and empty: "No activity this month"', async () => {
      renderCards({});
      expect(await screen.findAllByText('No activity this month')).toHaveLength(2);
      expect(bar('Won')).toHaveAttribute('aria-valuenow', '0');
    });

    it('compact: name, Main, balance, bar, caption and both amounts; no Manage link', async () => {
      vi.mocked(axios.get).mockResolvedValue(spent(250));
      renderCards({ compact: true });
      expect(await card('Won').findByText('25% of income spent')).toBeInTheDocument();
      for (const text of ['Won', 'Main', '₩1,000', '+₩1,000', '-₩250']) expect(card('Won').getByText(text)).toBeInTheDocument();
      expect(bar('Won')).toHaveAttribute('aria-valuenow', '25');
      expect(screen.queryByRole('link')).toBeNull();
      expect(card('Won').queryByText('Balance')).toBeNull();
    });
  });
});
