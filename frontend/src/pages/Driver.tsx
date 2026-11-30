import { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowDown, ArrowUp, Check, MapPin } from 'lucide-react';
import { BrandMark } from '../components/Brand';
import ConnectionStatus from '../components/ConnectionStatus';
import RoleBar from '../components/RoleBar';
import { useCachedRecord } from '../hooks/useCachedRecord';
import { usePoll } from '../hooks/usePoll';
import { api, ApiError, errorText, windowLabel } from '../lib/api';
import { readLocal, writeLocal } from '../lib/storage';
import type { DriverRoute, DriverStop } from '../types/delivery';

type Queued = { id: string; note: string; at: string };

/**
 * Whether a failed send may still succeed later. Only a definite refusal (an invalid link, a stop
 * not on this route) drops a queued delivery; no connection, a timeout, rate limiting or a server
 * error (a sleeping free host answers 502/503 while it wakes) keep it on the phone.
 */
const worthRetrying = (e: unknown) =>
  e instanceof ApiError &&
  (e.status === 0 || e.status === 408 || e.status === 429 || e.status >= 500);

function Stop({
  stop,
  index,
  last,
  busy,
  canWrite,
  onMove,
  onDelivered,
}: {
  stop: DriverStop;
  index: number;
  last: boolean;
  busy: boolean;
  canWrite: boolean;
  onMove: (action: 'up' | 'down') => void;
  onDelivered: (note: string) => void;
}) {
  const [confirming, setConfirming] = useState(false);
  const [note, setNote] = useState('');
  const notes = stop.driver_note ? stop.driver_note.split(' · ') : [];
  return (
    <li className={`d-stop ${index === 0 ? 'next' : ''}`}>
      <div className="d-stop-head">
        <span className="d-n num">{index + 1}</span>
        <strong className="d-time num">
          {stop.accepted_start === null
            ? 'Any time'
            : windowLabel(stop.accepted_start, stop.accepted_end)}
        </strong>
        {index === 0 && <span className="chip chip-accent">Next</span>}
        {stop.late && <span className="chip chip-bad">Running late</span>}
      </div>
      <div className="d-stop-body">
        <strong className="d-name">{stop.customer_name}</strong>
        <span className="d-address">
          <MapPin size={14} />
          {stop.address}, {stop.neighborhood}
        </span>
        {notes.length > 0 && (
          <ul className="d-notes">
            {notes.map((n) => (
              <li key={n}>{n}</li>
            ))}
          </ul>
        )}
      </div>
      {confirming ? (
        <div className="d-confirm">
          <label>
            Note <small>optional, e.g. who received it</small>
            <input
              maxLength={500}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Handed to reception"
            />
          </label>
          <div className="d-actions">
            <button className="btn btn-primary" disabled={busy} onClick={() => onDelivered(note)}>
              <Check size={16} />
              Confirm delivered
            </button>
            <button className="btn btn-ghost" disabled={busy} onClick={() => setConfirming(false)}>
              Cancel
            </button>
          </div>
        </div>
      ) : (
        <div className="d-actions">
          <button
            className={`btn d-deliver ${index === 0 ? 'btn-primary' : ''}`}
            disabled={busy}
            onClick={() => setConfirming(true)}
          >
            Delivered
          </button>
          <span className="d-move">
            <button
              className="icon-button"
              disabled={busy || !canWrite || index === 0}
              onClick={() => onMove('up')}
              aria-label={`Move ${stop.customer_name} earlier`}
            >
              <ArrowUp size={16} />
            </button>
            <button
              className="icon-button"
              disabled={busy || !canWrite || last}
              onClick={() => onMove('down')}
              aria-label={`Move ${stop.customer_name} later`}
            >
              <ArrowDown size={16} />
            </button>
          </span>
        </div>
      )}
    </li>
  );
}

export default function Driver({ token }: { token: string }) {
  const { data, savedAt, online, readyToWrite, saveFresh, markStale } =
    useCachedRecord<DriverRoute>(`swiftroute:driver:${token}`);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  // Deliveries recorded while offline wait on this phone and are sent on reconnect.
  const queueKey = `swiftroute:driver-queue:${token}`;
  const [queue, setQueue] = useState<Queued[]>(() => readLocal<Queued[]>(queueKey, []));
  const saveQueue = useCallback(
    (next: Queued[]) => {
      setQueue(next);
      writeLocal(queueKey, next);
    },
    [queueKey],
  );
  // Answers to Delivered and moves are applied with `settle`, so a poll already in flight
  // cannot show the route as it was before them.
  const { reload: refresh, settle } = usePoll({
    load: async () => {
      const route = await api<DriverRoute>('/api/driver', token);
      setError('');
      return route;
    },
    apply: (route) => saveFresh(route),
    fail: (e) => {
      markStale();
      setError(errorText(e));
    },
    ms: 15000,
    enabled: online,
  });
  // Always work on the stored queue, never a snapshot: a delivery queued while another is
  // being sent must survive that send.
  const latest = useCallback(() => readLocal<Queued[]>(queueKey, []), [queueKey]);
  const enqueue = useCallback(
    (item: Queued) => saveQueue([...latest().filter((q) => q.id !== item.id), item]),
    [latest, saveQueue],
  );
  const dequeue = useCallback(
    (id: string) => saveQueue(latest().filter((q) => q.id !== id)),
    [latest, saveQueue],
  );
  const syncing = useRef(false);
  const flush = useCallback(async () => {
    if (syncing.current) return; // one sync at a time
    syncing.current = true;
    try {
      const tried = new Set<string>();
      for (;;) {
        const item = latest().find((q) => !tried.has(q.id));
        if (!item) break;
        tried.add(item.id);
        try {
          settle(
            await api<DriverRoute>(`/api/driver/deliveries/${item.id}/delivered`, token, {
              note: item.note,
              delivered_at: item.at,
            }),
          );
          dequeue(item.id);
        } catch (e) {
          if (worthRetrying(e)) break; // not accepted yet; keep everything and retry later
          dequeue(item.id);
          setError(errorText(e));
        }
      }
    } finally {
      syncing.current = false;
    }
  }, [latest, dequeue, settle, token]);
  useEffect(() => {
    if (online && queue.length) void flush();
  }, [online, queue.length, flush]);
  useEffect(() => {
    // A server that was briefly unavailable gets another try without waiting for a reconnect.
    const timer = setInterval(() => {
      if (navigator.onLine && readLocal<Queued[]>(queueKey, []).length) void flush();
    }, 15000);
    return () => clearInterval(timer);
  }, [flush, queueKey]);
  async function delivered(stop: DriverStop, note: string) {
    const item = { id: stop.id, note, at: new Date().toISOString() };
    if (!navigator.onLine) {
      enqueue(item);
      return;
    }
    setBusy(true);
    setError('');
    try {
      settle(
        await api<DriverRoute>(`/api/driver/deliveries/${stop.id}/delivered`, token, {
          note,
          delivered_at: item.at,
        }),
      );
    } catch (e) {
      if (worthRetrying(e)) enqueue(item);
      else setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }
  const queued = new Set(queue.map((q) => q.id));
  const open = data ? data.stops.filter((s) => !queued.has(s.id)) : [];
  const waiting = data ? data.stops.filter((s) => queued.has(s.id)) : [];
  const done = data ? data.completed : [];
  async function act(path: string, body: object) {
    setBusy(true);
    setError('');
    try {
      settle(await api<DriverRoute>(path, token, body));
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="driver-page">
      <RoleBar role="driver" token={token} />
      <header className="d-header">
        <BrandMark size={20} />
        {data ? (
          <div>
            <strong>{data.driver.name}</strong>
            <span className="num">
              {new Date(data.service_date + 'T12:00:00').toLocaleDateString(undefined, {
                weekday: 'short',
                day: 'numeric',
                month: 'short',
              })}{' '}
              · shift {windowLabel(data.driver.shift_start, data.driver.shift_end)}
            </span>
          </div>
        ) : (
          <strong>SwiftRoute driver</strong>
        )}
      </header>
      <main className="d-main">
        <ConnectionStatus
          ready={readyToWrite}
          online={online}
          savedAt={savedAt}
          onRefresh={() => void refresh()}
          offlineText="You can still mark deliveries; they are sent when you reconnect. Moving stops needs a connection."
        />
        {error && (
          <div className="notice notice-error" role="alert">
            {error}
          </div>
        )}
        {!data && !error && online && <p className="loading">Loading your stops…</p>}
        {data && (
          <>
            <div className="d-summary">
              <span>
                {open.length
                  ? `${open.length} stop${open.length === 1 ? '' : 's'} left`
                  : 'All stops done'}
              </span>
              {readyToWrite && open.length > 1 && (
                <button
                  className="text-button"
                  disabled={busy}
                  onClick={() => void act('/api/driver/order', { action: 'time' })}
                >
                  Sort by time
                </button>
              )}
            </div>
            <ol className="d-stops">
              {open.map((stop, i) => (
                <Stop
                  key={stop.id}
                  stop={stop}
                  index={i}
                  last={i === open.length - 1}
                  busy={busy}
                  canWrite={readyToWrite}
                  onMove={(action) =>
                    void act('/api/driver/order', { action, delivery_id: stop.id })
                  }
                  onDelivered={(note) => void delivered(stop, note)}
                />
              ))}
            </ol>
            {waiting.length > 0 && (
              <div className="d-waiting" role="status">
                <strong>Waiting to send · {waiting.length}</strong>
                <ul>
                  {waiting.map((s) => (
                    <li key={s.id}>
                      {s.customer_name}, {s.neighborhood}: delivered, will be sent when you’re back
                      online
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {done.length > 0 && (
              <details className="d-done">
                <summary>Done · {done.length}</summary>
                <ul>
                  {done.map((s) => (
                    <li key={s.id}>
                      <Check size={14} />
                      {s.customer_name}, {s.neighborhood}
                    </li>
                  ))}
                </ul>
              </details>
            )}
            <p className="fine-print">
              Only instructions confirmed by the office appear here. Your order is yours: new
              customer replies never move your stops.
            </p>
          </>
        )}
      </main>
    </div>
  );
}
