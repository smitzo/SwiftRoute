import { useCallback, useEffect, useState } from 'react';
import { ArrowDown, ArrowUp, Check, MapPin } from 'lucide-react';
import { BrandMark } from '../components/Brand';
import ConnectionStatus from '../components/ConnectionStatus';
import RoleBar from '../components/RoleBar';
import { useCachedRecord } from '../hooks/useCachedRecord';
import { api, errorText, windowLabel } from '../lib/api';
import type { DriverRoute, DriverStop } from '../types/delivery';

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
      {canWrite &&
        (confirming ? (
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
              <button
                className="btn btn-ghost"
                disabled={busy}
                onClick={() => setConfirming(false)}
              >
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
                disabled={busy || index === 0}
                onClick={() => onMove('up')}
                aria-label={`Move ${stop.customer_name} earlier`}
              >
                <ArrowUp size={16} />
              </button>
              <button
                className="icon-button"
                disabled={busy || last}
                onClick={() => onMove('down')}
                aria-label={`Move ${stop.customer_name} later`}
              >
                <ArrowDown size={16} />
              </button>
            </span>
          </div>
        ))}
    </li>
  );
}

export default function Driver({ token }: { token: string }) {
  const { data, savedAt, online, readyToWrite, saveFresh, markStale } =
    useCachedRecord<DriverRoute>(`swiftroute:driver:${token}`);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const refresh = useCallback(async () => {
    try {
      saveFresh(await api<DriverRoute>('/api/driver', token));
      setError('');
    } catch (e) {
      markStale();
      setError(errorText(e));
    }
  }, [token, saveFresh, markStale]);
  useEffect(() => {
    if (online) void refresh();
    const timer = setInterval(() => {
      if (navigator.onLine && !document.hidden) void refresh();
    }, 15000);
    return () => clearInterval(timer);
  }, [refresh, online]);
  async function act(path: string, body: object) {
    setBusy(true);
    setError('');
    try {
      saveFresh(await api<DriverRoute>(path, token, body));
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
        />
        {error && (
          <div className="notice notice-error" role="alert">
            {error}
          </div>
        )}
        {!data && !error && <p className="loading">Loading your stops…</p>}
        {data && (
          <>
            <div className="d-summary">
              <span>
                {data.stops.length
                  ? `${data.stops.length} stop${data.stops.length === 1 ? '' : 's'} left`
                  : 'All stops done'}
              </span>
              {readyToWrite && data.stops.length > 1 && (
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
              {data.stops.map((stop, i) => (
                <Stop
                  key={stop.id}
                  stop={stop}
                  index={i}
                  last={i === data.stops.length - 1}
                  busy={busy}
                  canWrite={readyToWrite}
                  onMove={(action) =>
                    void act('/api/driver/order', { action, delivery_id: stop.id })
                  }
                  onDelivered={(note) =>
                    void act(`/api/driver/deliveries/${stop.id}/delivered`, { note })
                  }
                />
              ))}
            </ol>
            {data.completed.length > 0 && (
              <details className="d-done">
                <summary>Done · {data.completed.length}</summary>
                <ul>
                  {data.completed.map((s) => (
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
