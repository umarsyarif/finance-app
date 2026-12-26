import { useState, useEffect, useCallback } from 'react';
import { toast } from 'sonner';
import axios from '@/lib/axios';

// Cached API responses keyed by query (e.g. "transactions?walletId=..&startDate=.."),
// so one view's data is never served for a different query
// ponytail: one entry per distinct query, never evicted; add LRU if the blob grows large
type OfflineData = Record<string, any> & { lastSync?: string };

interface UseOfflineReturn {
  isOnline: boolean;
  offlineData: OfflineData | null;
  saveOfflineData: (key: string, data: any) => void;
  getOfflineData: (key: string) => any;
  clearOfflineData: () => void;
}

export interface PendingChange {
  id: string; // sent along, so that sending it again after a lost answer does not save it twice
  userId: string;
  type: 'CREATE_TRANSACTION';
  payload: Record<string, unknown>;
}

const OFFLINE_STORAGE_KEY = 'finance-app-offline-data';
const PENDING_CHANGES_KEY = 'finance-app-pending-changes';

// Heard on window after queued changes have reached the server: lists loaded before that lack them
export const CHANGES_SYNCED = 'finance-app:changes-synced';

let syncing: Promise<boolean> | undefined;
let owner: string | null = null; // whose changes are queued and sent

function readOfflineStorage(): OfflineData {
  try {
    return JSON.parse(localStorage.getItem(OFFLINE_STORAGE_KEY) || '{}') || {};
  } catch {
    return {};
  }
}

function readQueue(): PendingChange[] {
  try {
    return JSON.parse(localStorage.getItem(PENDING_CHANGES_KEY) || '[]') || [];
  } catch {
    return [];
  }
}

function writeQueue(queue: PendingChange[]) {
  if (queue.length === 0) localStorage.removeItem(PENDING_CHANGES_KEY);
  else localStorage.setItem(PENDING_CHANGES_KEY, JSON.stringify(queue));
}

// Call before the app shows a signed-in user: it starts sending as soon as it mounts
export function setQueueOwner(userId: string | null) {
  owner = userId;
  if (!userId) return;
  // v1.2.0 and older queued changes without an id or a user
  const queue = readQueue();
  if (queue.some((c) => !c.userId)) {
    writeQueue(queue.map((c) => (c.userId ? c : { ...c, id: crypto.randomUUID(), userId })));
  }
}

// Remove everything this device cached for the signed-in user (call on logout, before setQueueOwner(null))
export function clearOfflineStorage() {
  localStorage.removeItem(OFFLINE_STORAGE_KEY);
  // ponytail: unsynced offline writes are dropped too; they belong to the user who is leaving
  writeQueue(readQueue().filter((c) => c.userId !== owner));
}

// Queue a write made while offline; it is replayed by syncPendingChanges when back online
export function queuePendingChange(change: Pick<PendingChange, 'type' | 'payload'>) {
  if (!owner) return;
  writeQueue([...readQueue(), { ...change, id: crypto.randomUUID(), userId: owner }]);
}

// Sends the queue. Several components ask for it; they share one run, or a change would be sent twice.
// True if anything reached the server.
export function syncPendingChanges(): Promise<boolean> {
  syncing ??= sendPendingChanges().finally(() => { syncing = undefined; });
  return syncing;
}

// A change leaves the queue only once the server has it. The queue is read again for every change: while one is on
// its way the app may be closed, the user may sign out, and more may be added.
async function sendPendingChanges(): Promise<boolean> {
  const startedBy = owner;
  const tried = new Set<string>();
  let sent = false;
  for (;;) {
    const change = readQueue().find((c) => c.userId === owner && !tried.has(c.id));
    if (!change) break;
    tried.add(change.id);
    try {
      await axios.post('/api/transactions', { ...change.payload, id: change.id });
      sent = true;
      writeQueue(readQueue().filter((c) => c.id !== change.id));
    } catch {
      // Stays in the queue
    }
  }
  if (tried.size === 0) return false;

  if (owner && owner === startedBy) {
    const failed = readQueue().filter((c) => tried.has(c.id)).length;
    if (failed === 0) toast.success('All changes synced successfully!');
    else toast.error(`Failed to sync ${failed} change(s). Will retry later.`);
  }
  if (sent) window.dispatchEvent(new Event(CHANGES_SYNCED));
  return sent;
}

export function useOffline(): UseOfflineReturn {
  const [isOnline, setIsOnline] = useState(navigator.onLine);
  const [offlineData, setOfflineData] = useState<OfflineData | null>(null);

  useEffect(() => {
    const savedData = localStorage.getItem(OFFLINE_STORAGE_KEY);
    if (savedData) {
      try {
        setOfflineData(JSON.parse(savedData));
      } catch (error) {
        console.error('Failed to parse offline data:', error);
      }
    }

    const handleOnline = () => {
      setIsOnline(true);
      toast.success('Back online! Syncing data...');
      syncPendingChanges();
    };

    const handleOffline = () => {
      setIsOnline(false);
      toast.info("You're offline. Changes will be saved locally.");
    };

    if (navigator.onLine) {
      syncPendingChanges();
    }

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  const saveOfflineData = useCallback((key: string, data: any) => {
    const updatedData = { ...readOfflineStorage(), [key]: data, lastSync: new Date().toISOString() };
    setOfflineData(updatedData);
    localStorage.setItem(OFFLINE_STORAGE_KEY, JSON.stringify(updatedData));
  }, []);

  // Read storage directly so a value saved by another hook instance is visible
  const getOfflineData = useCallback((key: string) => readOfflineStorage()[key], []);

  const clearOfflineData = useCallback(() => {
    setOfflineData(null);
    clearOfflineStorage();
  }, []);

  return {
    isOnline,
    offlineData,
    saveOfflineData,
    getOfflineData,
    clearOfflineData
  };
}

// Utility function to check if data is stale
export function isDataStale(lastSync: string, maxAgeMinutes: number = 30): boolean {
  const lastSyncTime = new Date(lastSync).getTime();
  const now = new Date().getTime();
  const maxAge = maxAgeMinutes * 60 * 1000; // Convert to milliseconds
  
  return (now - lastSyncTime) > maxAge;
}

// Utility function to get cache-first data
export function getCacheFirstData<T>(onlineData: T | null, offlineData: T | null, isOnline: boolean): T | null {
  if (isOnline && onlineData) {
    return onlineData;
  }
  return offlineData || onlineData;
}