import { useState, useEffect, useRef } from 'react';
import axios from '@/lib/axios';

interface Wallet {
  id: string;
  name: string;
  balance: number;
  currency: string;
  color: string;
  icon?: string | null;
  description?: string | null;
  isMain: boolean;
  displayOrder: number;
  _count?: { transactions: number };
}

interface UseWalletsReturn {
  wallets: Wallet[];
  loading: boolean;
  error: string | null;
  refetch: () => void;
  setMainWallet: (walletId: string) => Promise<void>;
  updateWalletOrder: (walletOrders: { id: string; displayOrder: number }[]) => Promise<void>;
  getMainWallet: () => Wallet | undefined;
}

// refreshKey: change to refetch; the wallets already loaded stay meanwhile
export function useWallets(refreshKey = 0): UseWalletsReturn {
  const [wallets, setWallets] = useState<Wallet[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const latestRequest = useRef(0);
  const loaded = useRef(false); // a refresh is quiet: loading is only for the first load

  const fetchWallets = async () => {
    // Only the newest request may write state, so a slow older one can't bring back old balances
    const request = ++latestRequest.current;
    const stale = () => request !== latestRequest.current;
    try {
      if (!loaded.current) setLoading(true);
      setError(null);
      const response = await axios.get('/api/wallets/user', {
        headers: {
          'Cache-Control': 'no-cache',
          'Pragma': 'no-cache'
        },
        params: {
          _t: Date.now() // Cache busting parameter
        }
      });
      if (stale()) return;
      setWallets(response.data.data.wallets || []);
      loaded.current = true;
    } catch (err: any) {
      if (stale()) return;
      console.error('Failed to fetch wallets:', err);
      setError(err.response?.data?.message || 'Failed to fetch wallets');
    } finally {
      if (!stale()) setLoading(false);
    }
  };

  // Refetches nothing itself: call notifyDataChanged, other pages show the main wallet too
  const setMainWallet = async (walletId: string) => {
    try {
      await axios.put(`/api/wallets/${walletId}/main`);
    } catch (err: any) {
      console.error('Failed to set main wallet:', err);
      throw new Error(err.response?.data?.message || 'Failed to set main wallet');
    }
  };

  const updateWalletOrder = async (walletOrders: { id: string; displayOrder: number }[]) => {
    try {
      await axios.put('/api/wallets/order', { walletOrders });
      await fetchWallets(); // Refetch to get updated data
    } catch (err: any) {
      console.error('Failed to update wallet order:', err);
      throw new Error(err.response?.data?.message || 'Failed to update wallet order');
    }
  };

  const getMainWallet = () => {
    return wallets.find(wallet => wallet.isMain);
  };

  useEffect(() => {
    fetchWallets();
  }, [refreshKey]);

  return {
    wallets,
    loading,
    error,
    refetch: fetchWallets,
    setMainWallet,
    updateWalletOrder,
    getMainWallet,
  };
}