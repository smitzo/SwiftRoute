import { useCallback, useEffect, useState } from 'react';
import { ArrowUpRight } from 'lucide-react';
import { BrandMark } from '../components/Brand';
import ConnectionStatus from '../components/ConnectionStatus';
import CasePanel from '../features/review/CasePanel';
import Board from '../features/board/Board';
import { api, driverLink, errorText } from '../lib/api';
import type { Health, Stops } from '../types/delivery';
import { confirmedSnapshot, useCachedRecord } from '../hooks/useCachedRecord';

export default function Operations({ token }: { token: string }) {
  const { data, savedAt, online, readyToWrite, saveFresh, markStale } = useCachedRecord<Stops>(
    `swiftroute:stops:${token}`,
  );
  const [health, setHealth] = useState<Health | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [demoBusy, setDemoBusy] = useState(false);
  const [demoNote, setDemoNote] = useState('');
  const refresh = useCallback(async () => {
    setError('');
    try {
      const next = await api<Stops>('/api/operations/stops', token);
      saveFresh(next, {
        ...next,
        stops: next.stops.map(confirmedSnapshot),
        completed: next.completed.map(confirmedSnapshot),
      });
    } catch (e) {
      markStale();
      setError(errorText(e));
    }
  }, [token, saveFresh, markStale]);
  useEffect(() => {
    if (online) {
      void refresh();
      void api<Health>('/health')
        .then(setHealth)
        .catch(() => {});
    }
  }, [refresh, online]);
  useEffect(() => {
    const timer = setInterval(() => {
      if (navigator.onLine && !document.hidden) void refresh();
    }, 8000);
    return () => clearInterval(timer);
  }, [refresh]);
  async function testDemo() {
    setDemoBusy(true);
    setDemoNote('');
    try {
      const result = await api<{ loaded: number }>('/api/operations/demo-replies', token, {});
      setDemoNote(
        result.loaded
          ? `Added ${result.loaded} sample replies. They appear under To approve as they are read.`
          : 'The sample replies are already here.',
      );
      await refresh();
    } catch (e) {
      setDemoNote(errorText(e));
    } finally {
      setDemoBusy(false);
    }
  }
  const all = [...(data?.stops || []), ...(data?.completed || [])];
  const current = all.find((d) => d.id === open);
  return (
    <div className="office-app">
      <header className="navbar">
        <a className="nav-brand" href="/" aria-label="SwiftRoute home">
          <BrandMark size={20} />
          SwiftRoute
        </a>
        <nav aria-label="Menu">
          <button className="nav-item on" onClick={() => setOpen(null)}>
            Deliveries
          </button>
        </nav>
        <div className="nav-end">
          <span
            className="ai-status"
            title={
              health?.ai_configured
                ? 'Replies are read automatically. Staff approve every line.'
                : 'Automatic reading is off. Write the driver note yourself.'
            }
          >
            <span className={`dot ${health?.ai_configured ? 'dot-on' : ''}`} aria-hidden="true" />
            {health?.ai_configured ? 'Auto-reading on' : 'Auto-reading off'}
          </span>
          <ConnectionStatus
            ready={readyToWrite}
            online={online}
            savedAt={savedAt}
            onRefresh={() => void refresh()}
          />
          <button
            className="btn btn-primary btn-small"
            disabled={demoBusy || !readyToWrite}
            onClick={() => void testDemo()}
            title="Adds six fictional customer replies to this day's deliveries"
          >
            {demoBusy ? 'Adding…' : 'Test demo'}
          </button>
          {data?.driver_token && (
            <a
              className="btn btn-small"
              href={driverLink(data.driver_token)}
              target="_blank"
              rel="noreferrer"
            >
              Driver page
              <ArrowUpRight size={14} />
            </a>
          )}
          <a className="btn btn-ghost btn-small" href="/">
            New example
          </a>
        </div>
      </header>

      <div className="control-panel">
        <div className="crumbs">
          {current ? (
            <>
              <button className="crumb-link" onClick={() => setOpen(null)}>
                Deliveries
              </button>
              <span aria-hidden="true">/</span>
              <strong>
                {current.reference} {current.customer_name}
              </strong>
            </>
          ) : (
            <strong>Deliveries</strong>
          )}
        </div>
        {data && !current && (
          <span className="cp-meta">
            {data.driver.city} · {data.driver.name} · {all.length} deliveries
          </span>
        )}
      </div>

      <main className="view">
        {demoNote && (
          <p className="demo-note" role="status">
            {demoNote}
          </p>
        )}
        {error && (
          <div className="notice notice-error" role="alert">
            {error}
          </div>
        )}
        {!data && !error && (
          <p className="loading" role="status">
            Opening today’s deliveries…
          </p>
        )}
        {data &&
          (current ? (
            readyToWrite ? (
              <CasePanel
                key={current.id}
                token={token}
                deliveryId={current.id}
                onChanged={refresh}
              />
            ) : (
              <p className="notice notice-warning">
                Reconnect and refresh to work on this delivery.
              </p>
            )
          ) : (
            <Board deliveries={all} driver={data.driver.name} onOpen={setOpen} />
          ))}
      </main>
    </div>
  );
}
