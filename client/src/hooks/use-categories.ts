import { useState, useEffect, useRef } from 'react';
import axios from '@/lib/axios';

interface Category {
  id: string;
  name: string;
  type: 'INCOME' | 'EXPENSE';
  color: string;
  icon?: string | null;
}

interface UseCategoriesReturn {
  categories: Category[];
  loading: boolean;
  error: string | null;
  refetch: () => void;
}

// refreshKey: change to refetch; the categories already loaded stay meanwhile
export function useCategories(refreshKey = 0): UseCategoriesReturn {
  const [categories, setCategories] = useState<Category[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const latestRequest = useRef(0);
  const loaded = useRef(false); // a refresh is quiet: loading is only for the first load

  const fetchCategories = async () => {
    // Only the newest request may write state
    const request = ++latestRequest.current;
    const stale = () => request !== latestRequest.current;
    try {
      if (!loaded.current) setLoading(true);
      setError(null);
      const response = await axios.get('/api/categories', { params: { limit: 500 } });
      if (stale()) return;
      setCategories(response.data.data.categories || []);
      loaded.current = true;
    } catch (err: any) {
      if (stale()) return;
      console.error('Failed to fetch categories:', err);
      setError(err.response?.data?.message || 'Failed to fetch categories');
    } finally {
      if (!stale()) setLoading(false);
    }
  };

  useEffect(() => {
    fetchCategories();
  }, [refreshKey]);

  return {
    categories,
    loading,
    error,
    refetch: fetchCategories,
  };
}