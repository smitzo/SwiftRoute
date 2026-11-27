import { useCallback, useEffect, useState } from 'react';
import { WifiOff } from 'lucide-react';
import { readLocal, writeLocal } from './storage';
import type { Delivery } from './types';

type Snapshot<T> = { data: T | null; saved_at: number | null };

export function confirmedSnapshot(delivery: Delivery): Delivery {
  return { ...delivery, clarification: null, offered_windows: [], window_requests: [] };
}

export function useCachedRecord<T>(key: string) {
  const [snapshot, setSnapshot] = useState<Snapshot<T>>(() =>
    readLocal(key, { data: null, saved_at: null }),
  );
  const [online, setOnline] = useState(navigator.onLine);
  const [fresh, setFresh] = useState(false);
  useEffect(() => {
    const changed = () => {
      setOnline(navigator.onLine);
      setFresh(false);
    };
    window.addEventListener('online', changed);
    window.addEventListener('offline', changed);
    return () => {
      window.removeEventListener('online', changed);
      window.removeEventListener('offline', changed);
    };
  }, []);
  const saveFresh = useCallback(
    (data: T, cache: T = data) => {
      const saved_at = Date.now();
      setSnapshot({ data, saved_at });
      writeLocal(key, { data: cache, saved_at });
      setFresh(true);
    },
    [key],
  );
  const markStale = useCallback(() => setFresh(false), []);
  return {
    data: snapshot.data,
    savedAt: snapshot.saved_at,
    online,
    readyToWrite: online && fresh,
    saveFresh,
    markStale,
  };
}

export function ConnectionStatus({
  ready,
  online,
  savedAt,
  onRefresh,
}: {
  ready: boolean;
  online: boolean;
  savedAt: number | null;
  onRefresh: () => void;
}) {
  if (ready)
    return (
      <p className="last-loaded">
        Last loaded {savedAt ? new Date(savedAt).toLocaleTimeString() : 'just now'} · changes
        refresh periodically
      </p>
    );
  return (
    <div className="notice notice-warning connection-status" role="status">
      <WifiOff size={18} />
      <div>
        <strong>
          {online ? 'Refresh before making changes' : 'Offline · saved records are read only'}
        </strong>
        <p>
          {savedAt
            ? `Last loaded ${new Date(savedAt).toLocaleString()}. Confirmed details may be out of date.`
            : 'An internet connection is needed to load the shared record.'}{' '}
          Text drafts stay on this device. Reconnect, refresh, then submit explicitly.
        </p>
        <button className="text-button" onClick={onRefresh} disabled={!online}>
          Refresh shared record
        </button>
      </div>
    </div>
  );
}
