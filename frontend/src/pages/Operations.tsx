import ConnectionStatus from '../components/ConnectionStatus';
import { useCallback, useEffect, useState } from 'react';
import { ArrowUpRight } from 'lucide-react';
import Brand from '../components/Brand';
import Empty from '../components/Empty';
import CasePanel from '../features/review/CasePanel';
import StopList from '../features/stops/StopList';
import { api, driverLink, errorText, windowLabel } from '../lib/api';
import type { Health, Stops } from '../types/delivery';
import { confirmedSnapshot, useCachedRecord } from '../hooks/useCachedRecord';

function TopBar({
  data,
  health,
  status,
  demo,
}: {
  data: Stops | null;
  health: Health | null;
  status: React.ReactNode;
  demo: React.ReactNode;
}) {
  return (
    <header className="top-bar">
      <Brand />
      {data && (
        <p className="top-day">
          {data.driver.city} ·{' '}
          <span className="num">
            {new Date(data.service_date + 'T12:00:00').toLocaleDateString(undefined, {
              weekday: 'short',
              day: 'numeric',
              month: 'short',
            })}
          </span>{' '}
          · {data.driver.name}{' '}
          <span className="num muted">
            {windowLabel(data.driver.shift_start, data.driver.shift_end)}
          </span>
        </p>
      )}
      <div className="top-end">
        <span
          className="ai-status"
          title={
            health?.ai_configured
              ? 'Replies are read automatically. Staff confirm every fact.'
              : 'Automatic reading is off. Add facts from replies yourself.'
          }
        >
          <span className={`dot ${health?.ai_configured ? 'dot-on' : ''}`} aria-hidden="true" />
          {health?.ai_configured ? 'Auto-reading on' : 'Auto-reading off'}
        </span>
        {status}
        {demo}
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
  );
}

export default function Operations({ token }: { token: string }) {
  const { data, savedAt, online, readyToWrite, saveFresh, markStale } = useCachedRecord<Stops>(
    `swiftroute:stops:${token}`,
  );
  const [health, setHealth] = useState<Health | null>(null);
  const [selected, setSelected] = useState('');
  const [error, setError] = useState('');
  const [demoBusy, setDemoBusy] = useState(false);
  const [demoNote, setDemoNote] = useState('');
  async function testDemo() {
    setDemoBusy(true);
    setDemoNote('');
    try {
      const result = await api<{ loaded: number; already_loaded: number }>(
        '/api/operations/demo-replies',
        token,
        {},
      );
      setDemoNote(
        result.loaded
          ? `Added ${result.loaded} sample replies. Each one is read as it arrives.`
          : 'The sample replies are already on this desk.',
      );
      setSelected('');
      await refresh();
    } catch (e) {
      setDemoNote(errorText(e));
    } finally {
      setDemoBusy(false);
    }
  }
  const refresh = useCallback(async () => {
    setError('');
    try {
      const next = await api<Stops>('/api/operations/stops', token);
      saveFresh(next, {
        ...next,
        stops: next.stops.map(confirmedSnapshot),
        completed: next.completed.map(confirmedSnapshot),
      });
      setSelected(
        (old) =>
          old ||
          next.stops.find((d) => d.pending)?.id ||
          next.stops[0]?.id ||
          next.completed[0]?.id ||
          '',
      );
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
    }, 10000);
    return () => clearInterval(timer);
  }, [refresh]);
  const all = [...(data?.stops || []), ...(data?.completed || [])];
  const delivery = all.find((d) => d.id === selected);
  useEffect(() => {
    if (!selected && all.length) setSelected(all[0].id);
  }, [selected, all]);
  return (
    <div className="ops">
      <TopBar
        data={data}
        health={health}
        demo={
          <button
            className="btn btn-primary btn-small"
            disabled={demoBusy || !readyToWrite}
            onClick={() => void testDemo()}
            title="Adds six fictional customer replies to this day's stops"
          >
            {demoBusy ? 'Adding replies…' : 'Test demo'}
          </button>
        }
        status={
          <ConnectionStatus
            ready={readyToWrite}
            online={online}
            savedAt={savedAt}
            onRefresh={() => void refresh()}
          />
        }
      />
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
        <div className="loading" role="status">
          Opening the shared delivery records…
        </div>
      )}
      {data && (
        <div className="desk">
          <StopList data={data} selected={selected} onSelect={setSelected} />
          <div className="case-area">
            {delivery ? (
              readyToWrite ? (
                <CasePanel key={selected} token={token} deliveryId={selected} onChanged={refresh} />
              ) : (
                <div className="panel section-body">
                  <span className="label">Saved confirmed record</span>
                  <h2>
                    {delivery.reference} · {delivery.customer_name}
                  </h2>
                  <p>{delivery.address}</p>
                  <strong className="num">
                    {windowLabel(delivery.accepted_start, delivery.accepted_end)}
                  </strong>
                  <p className="driver-note">
                    {delivery.driver_note || 'No additional instructions confirmed.'}
                  </p>
                  <p className="fine-print">
                    Refresh the shared record before reviewing proposals or making decisions.
                  </p>
                </div>
              )
            ) : (
              <Empty title="Choose a delivery" />
            )}
          </div>
        </div>
      )}
    </div>
  );
}
