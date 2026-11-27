import { useCallback, useEffect, useState } from 'react';
import { readLocal, writeLocal } from '../lib/storage';
import type { Delivery } from '../types/delivery';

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
